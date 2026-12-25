# -*- coding: utf-8 -*-
"""Publica releases de firmware/backend do CanalQb no GitHub Releases.

Uso:
  python ferramentas/publicar-github-release.py v0.8.74
  python ferramentas/publicar-github-release.py 0.8.72 0.8.73 0.8.74
  python ferramentas/publicar-github-release.py --all
  python ferramentas/publicar-github-release.py --all --dry-run

Token: variavel de ambiente GITHUB_TOKEN/GH_TOKEN, ou github_pat em
leitura/dados_faltantes.txt, ou credencial https://github.com em ~/.git-credentials.
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSET_TYPES = {
    ".bin": "application/octet-stream",
    ".json": "application/json",
    ".txt": "text/plain; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
}
ASSET_ORDER = ["bootloader.bin", "partitions.bin", "firmware.bin", "manifest.json", "SHA256SUMS.txt", "RELEASE_NOTES.md"]


def git(*args):
    return subprocess.check_output(["git"] + list(args), cwd=ROOT, text=True, encoding="utf-8", errors="replace").strip()


def load_tokens():
    out = []
    for k in ("GITHUB_TOKEN", "GH_TOKEN"):
        v = (os.environ.get(k) or "").strip()
        if v:
            out.append(v)
    p = os.path.join(ROOT, "leitura", "dados_faltantes.txt")
    if os.path.exists(p):
        for line in open(p, encoding="utf-8", errors="replace"):
            s = line.strip()
            if s.startswith("github_pat="):
                v = s.split("=", 1)[1].strip().strip('"').strip("'")
                if v:
                    out.append(v)
    p = os.path.join(os.path.expanduser("~"), ".git-credentials")
    if os.path.exists(p):
        cands = []
        for line in open(p, encoding="utf-8", errors="replace"):
            line = line.strip()
            if "github.com" in line and "@" in line:
                cred = line.split("://", 1)[1].split("@", 1)[0]
                if ":" in cred:
                    user, pw = cred.split(":", 1)
                    cands.append((0 if user == "x-access-token" else 1, pw))
        cands.sort(key=lambda x: x[0])
        for _, pw in cands:
            out.append(pw)
    seen = set()
    uniq = []
    for t in out:
        if t not in seen:
            seen.add(t)
            uniq.append(t)
    return uniq


def api(method, url, token, data=None, headers=None, timeout=60):
    h = {"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json", "User-Agent": "canalqb-release-publisher"}
    if headers:
        h.update(headers)
    body = None
    if data is not None:
        if isinstance(data, (dict, list)):
            body = json.dumps(data).encode("utf-8")
            h.setdefault("Content-Type", "application/json")
        else:
            body = data
    for attempt in range(5):
        req = urllib.request.Request(url, data=body, headers=h, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read().decode("utf-8", "replace")
                return r.status, (json.loads(raw) if raw else {})
        except urllib.error.HTTPError as e:
            raw = e.read().decode("utf-8", "replace")
            if e.code in (403, 429) and attempt < 4:
                wait = 5 * (attempt + 1)
                print(f"  HTTP {e.code}; aguardando {wait}s...")
                time.sleep(wait)
                continue
            try:
                return e.code, json.loads(raw)
            except Exception:
                return e.code, raw
    return 0, "falha de rede"


def repo_slug():
    env = (os.environ.get("GITHUB_REPO") or "").strip()
    if env:
        return env
    url = git("remote", "get-url", "origin")
    m = re.search(r"github\.com[:/]([^/]+)/([^/.]+?)(?:\.git)?$", url)
    if not m:
        raise SystemExit("Nao foi possivel detectar owner/repo do remoto origin")
    return f"{m.group(1)}/{m.group(2)}"


def version_key(v):
    return [int(x) for x in v.lstrip("v").split(".")]


def find_commit(version, tag):
    # 1) commit que introduziu a versao em firmware/platformio.ini
    cache = find_commit.cache
    if cache is None:
        cache = {}
        shas = git("log", "--format=%H", "--", "firmware/platformio.ini").splitlines()
        for sha in shas:
            try:
                content = git("show", sha + ":firmware/platformio.ini")
            except Exception:
                continue
            m = re.search(r'FW_VERSION=\\"([0-9]+\.[0-9]+\.[0-9]+)\\"', content)
            if m:
                cache.setdefault(m.group(1), []).append(sha)
        find_commit.cache = cache
    lst = cache.get(version)
    if lst:
        return lst[-1]
    # 2) commit que adicionou a pasta releases/vX.Y.Z
    try:
        out = git("log", "--format=%H", "--", "releases/" + tag).splitlines()
        if out:
            return out[-1]
    except Exception:
        pass
    return git("rev-parse", "HEAD")


find_commit.cache = None


def changelog_body(version):
    p = os.path.join(ROOT, "CHANGELOG.md")
    if not os.path.exists(p):
        return ""
    s = open(p, encoding="utf-8", errors="replace").read()
    m = re.search(r"^## \[" + re.escape(version) + r"\].*?(?=^## \[|\Z)", s, flags=re.M | re.S)
    return m.group(0).strip() if m else ""


def release_body(version, tag):
    p = os.path.join(ROOT, "releases", tag, "RELEASE_NOTES.md")
    if os.path.exists(p):
        return open(p, encoding="utf-8", errors="replace").read().strip()
    body = changelog_body(version)
    if body:
        return body
    return f"Atualizacao {tag} do CanalQb."


def publish(version, token, repo, dry_run=False):
    tag = "v" + version.lstrip("v")
    ver = tag[1:]
    body = release_body(ver, tag)
    commit = find_commit(ver, tag)
    folder = os.path.join(ROOT, "releases", tag)
    assets = [f for f in ASSET_ORDER if os.path.exists(os.path.join(folder, f))]
    print(f"[{tag}] commit={commit[:10]} assets={len(assets)} body={len(body)}ch")
    if dry_run:
        return True

    st, rel = api("GET", f"https://api.github.com/repos/{repo}/releases/tags/{tag}", token)
    if st == 404:
        st, rel = api("POST", f"https://api.github.com/repos/{repo}/releases", token, {
            "tag_name": tag,
            "target_commitish": commit,
            "name": tag,
            "body": body,
            "draft": False,
            "prerelease": False,
        })
        if st not in (200, 201):
            print(f"  ERRO ao criar release: HTTP {st} {str(rel)[:300]}")
            return False
        print(f"  release criada id={rel.get('id')} url={rel.get('html_url')}")
        time.sleep(0.8)
    elif st == 200:
        print(f"  release ja existe id={rel.get('id')}")
    else:
        print(f"  ERRO ao consultar release: HTTP {st} {str(rel)[:300]}")
        return False

    rel_id = rel.get("id")
    existing = {a.get("name") for a in (rel.get("assets") or [])}
    for name in assets:
        if name in existing:
            print(f"  asset {name}: ja existe")
            continue
        path = os.path.join(folder, name)
        data = open(path, "rb").read()
        ext = os.path.splitext(name)[1].lower()
        ctype = ASSET_TYPES.get(ext, "application/octet-stream")
        q = urllib.parse.quote(name)
        st, res = api("POST", f"https://uploads.github.com/repos/{repo}/releases/{rel_id}/assets?name={q}", token, data, {
            "Content-Type": ctype,
            "Content-Length": str(len(data)),
        }, timeout=300)
        if st in (200, 201):
            print(f"  asset {name}: OK ({len(data)} bytes)")
        else:
            print(f"  ERRO asset {name}: HTTP {st} {str(res)[:300]}")
            return False
        time.sleep(0.6)
    return True


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    dry_run = "--dry-run" in sys.argv
    all_versions = "--all" in sys.argv
    if all_versions:
        rel_dir = os.path.join(ROOT, "releases")
        versions = sorted([d for d in os.listdir(rel_dir) if re.match(r"^v\d+\.\d+\.\d+$", d)], key=version_key)
        extra = [v for v in ("0.8.72", "0.8.73") if not os.path.exists(os.path.join(rel_dir, "v" + v))]
        versions = sorted(set([v.lstrip("v") for v in versions] + extra), key=version_key)
    else:
        versions = [a.lstrip("v") for a in args]
    if not versions:
        print(__doc__)
        sys.exit(1)

    tokens = load_tokens()
    if not tokens:
        raise SystemExit("Token GitHub nao encontrado (GITHUB_TOKEN, leitura/dados_faltantes.txt ou ~/.git-credentials)")
    repo = repo_slug()
    token = ""
    last = ""
    for t in tokens:
        st, me = api("GET", f"https://api.github.com/repos/{repo}", t)
        if st == 200:
            token = t
            break
        last = f"HTTP {st} {str(me)[:120]}"
    if not token:
        raise SystemExit(f"Nenhum token GitHub valido/sem acesso a {repo}: {last}")
    print(f"Repositorio: {repo} | releases a publicar: {len(versions)} | dry_run={dry_run}")

    ok = 0
    fail = []
    for v in versions:
        try:
            if publish(v, token, repo, dry_run):
                ok += 1
            else:
                fail.append(v)
        except Exception as e:
            print(f"  EXCECAO em {v}: {type(e).__name__}: {e}")
            fail.append(v)
        time.sleep(0.5)
    print(f"Concluido: {ok}/{len(versions)} publicadas; falhas={fail}")
    sys.exit(0 if not fail else 1)


if __name__ == "__main__":
    main()
