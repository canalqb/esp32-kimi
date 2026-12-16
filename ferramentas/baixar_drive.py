"""Baixa recursivamente a pasta publica do Google Drive usada como referencia do projeto."""
import html as H
import os
import re
import sys
import time
import urllib.request

BASE = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "referencias", "drive")
RAIZ = "1U5U9QNx__hVio5GTKSVflZP9-b_E0OLm"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}


def get(url, timeout=40):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout).read()


def listar(fid):
    s = get(f"https://drive.google.com/drive/folders/{fid}").decode("utf-8", "ignore")
    out = []
    for r in re.split(r"<tr data-selectable", s)[1:]:
        m = re.search(r'data-id="([A-Za-z0-9_-]{20,})"', r)
        n = re.search(r'<strong class="DNoYtb">([^<]+)</strong>', r)
        t = re.search(r'data-tooltip="([^"]+)"', r)
        if not m:
            continue
        nome = H.unescape(n.group(1)).strip() if n else m.group(1)
        pasta = bool(t and "Shared folder" in H.unescape(t.group(1)))
        if (m.group(1), nome) not in [(x[0], x[1]) for x in out]:
            out.append((m.group(1), nome, pasta))
    return out


def baixar(fid, destino):
    data = get(f"https://drive.google.com/uc?export=download&id={fid}", timeout=90)
    if data[:200].lower().startswith(b"<!doctype html") and b"confirm" in data[:6000].lower():
        m = re.search(rb"confirm=([0-9A-Za-z_-]+)", data)
        u = re.search(rb'action="([^"]+)"', data)
        if u:
            url = H.unescape(u.group(1).decode())
            if m:
                url += "&confirm=" + m.group(1).decode()
            data = get(url, timeout=180)
    with open(destino, "wb") as f:
        f.write(data)
    return len(data)


def andar(fid, pasta, nivel=0):
    for cid, nome, eh_pasta in listar(fid):
        seguro = re.sub(r'[\\/:*?"<>|]', "_", nome)
        if eh_pasta:
            sub = os.path.join(pasta, seguro)
            os.makedirs(sub, exist_ok=True)
            print("  " * nivel + f"[pasta] {nome}", flush=True)
            andar(cid, sub, nivel + 1)
        else:
            destino = os.path.join(pasta, seguro)
            if os.path.exists(destino) and os.path.getsize(destino) > 0:
                print("  " * nivel + f"[ok] {nome} (ja existe)", flush=True)
                continue
            try:
                n = baixar(cid, destino)
                print("  " * nivel + f"[arq] {nome} ({n} bytes)", flush=True)
            except Exception as e:  # noqa: BLE001
                print("  " * nivel + f"[ERRO] {nome}: {e}", flush=True)


if __name__ == "__main__":
    os.makedirs(BASE, exist_ok=True)
    andar(RAIZ, BASE)
    print("FIM", flush=True)
