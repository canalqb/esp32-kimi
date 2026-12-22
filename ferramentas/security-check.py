#!/usr/bin/env python3
"""Verificador de seguranca do repositorio (GitHub).

Uso:
  python ferramentas/security-check.py
  python ferramentas/security-check.py --history

Regras:
  - Nunca imprime segredos completos (sempre redige).
  - Exit code 1 quando encontra achado CRITICO; 0 caso contrario.
  - Por padrao analisa arquivos versionados + nao ignorados
    (git ls-files --cached --others --exclude-standard).
  - --history analisa tambem o conteudo adicionado no historico Git.
"""
from __future__ import annotations

import argparse
import base64
import json
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SELF_REL = "ferramentas/security-check.py"

# Caminhos que nunca devem estar no Git (critico).
FORBIDDEN_PATH_RULES = [
    ("pasta_local_sensivel", re.compile(r"(^|/)(leitura|referencias|manuais|technical-knowledge-data|scratch)(/|$)")),
    ("segredo_local", re.compile(r"(^|/)(secrets\.local\.txt|dados_faltantes\.txt|ler\.pdf|wif_generation_artifact\.md|generate_wifs\.py)$")),
    ("wifs", re.compile(r"(^|/)wifs_[^/]*\.txt$", re.I)),
    ("certificado_dispositivo", re.compile(r"(^|/)firmware/certs/|(^|/)firmware/src/certs\.h$")),
    ("chave_privada_arquivo", re.compile(r"\.(pem|key|crt|csr|p12|pfx|jks|keystore)$", re.I)),
    ("banco_local", re.compile(r"\.(sqlite|sqlite3|db|db-wal|db-shm)$", re.I)),
    ("env_local", re.compile(r"(^|/)\.env(\.|$)")),
    ("chave_ssh", re.compile(r"(^|/)(id_rsa|id_ed25519)(\.pub)?$")),
    ("client_secret", re.compile(r"(^|/)client_secret[^/]*\.json$", re.I)),
    ("binario_fora_de_release", re.compile(r"\.bin$", re.I)),
]

# Padroes de segredo em conteudo (critico).
SECRET_PATTERNS = [
    ("provider_key_sk", re.compile(r"\bsk-[A-Za-z0-9_-]{20,}\b")),
    ("google_api_key", re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b")),
    ("github_token", re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b")),
    ("aws_access_key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("slack_token", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}\b")),
    ("supabase_secret", re.compile(r"\bsb_secret_[A-Za-z0-9_-]{10,}\b")),
    ("supabase_pat", re.compile(r"\bsbp_[A-Za-z0-9]{20,}\b")),
    ("private_key_block", re.compile(r"BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY")),
    ("env_secret_hardcoded", re.compile(
        r"(?i)\b(?:SUPABASE_SERVICE_ROLE_KEY|NVIDIA_API_KEY|GEMINI_API_KEY|OLLAMA_CLOUD_KEY|"
        r"TOKENROUTER_API_KEY|DEEPSEEK_API_KEY|OPENROUTER_API_KEY|DEEPINFRA_API_KEY|"
        r"GOOGLE_CLIENT_SECRET|PORTAL_CREDENTIALS_KEY|USER_KEYS_KEY|DEVICE_ENROLL_CODE)"
        r"\s*[:=]\s*[\"'][^\"']{6,}[\"']"
    )),
    ("password_hardcoded", re.compile(
        r"(?i)\b(?:password|passwd|senha|secret|api[_-]?key|access[_-]?token|ap[_-]?pass(?:word)?)\s*[:=]\s*[\"'][^\"']{6,}[\"']"
    )),
]

JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b")
EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@(?:gmail|hotmail|outlook|yahoo|icloud|live|uol|bol)\.com(?:\.br)?\b", re.I)

# Valores permitidos/esperados (nao sao segredos pessoais).
ALLOW_PASSWORD_VALUES = {
    "1234567890Qb",  # senha padrao do AP de provisionamento (documentada)
    "123456",
    "1234",
    "****",
    "******",
    "********",
    "sua_senha",
    "sua-senha",
    "password",
    "example",
    "exemplo",
}

PLACEHOLDER_EMAIL_LOCALS = {
    "usuario", "vizinho", "equipe", "exemplo", "example", "teste", "user",
    "contato", "suporte", "admin", "noreply",
}

# Caminhos onde valores de exemplo/documentacao sao aceitos.
DOC_HINT_RE = re.compile(r"(?i)(placeholder|exemplo|example|sua[_-]|troque|configure|defina|cole|informe)")


def run_git(args: list[str]) -> str:
    return subprocess.check_output(["git", *args], cwd=str(ROOT), text=True, encoding="utf-8", errors="ignore")


def redact(value: str, kind: str = "") -> str:
    v = value.strip()
    if kind == "email":
        local, _, domain = v.partition("@")
        return f"{local[:1]}***@{domain}"
    if kind == "jwt":
        try:
            payload = v.split(".")[1]
            payload += "=" * (-len(payload) % 4)
            data = json.loads(base64.urlsafe_b64decode(payload).decode("utf-8", "ignore"))
            return f"eyJ...<role={data.get('role', '?')}>"
        except Exception:
            return "eyJ...***"
    if len(v) <= 8:
        return "***"
    return f"{v[:4]}...{v[-2:]}"


def decode_jwt_role(token: str) -> str | None:
    try:
        payload = token.split(".")[1]
        payload += "=" * (-len(payload) % 4)
        data = json.loads(base64.urlsafe_b64decode(payload).decode("utf-8", "ignore"))
        role = data.get("role")
        return str(role) if role is not None else None
    except Exception:
        return None


def list_files() -> list[str]:
    out = run_git(["ls-files", "--cached", "--others", "--exclude-standard"])
    files = []
    for line in out.splitlines():
        rel = line.strip().replace("\\", "/")
        if not rel:
            continue
        if rel.startswith(".git/") or "/.git/" in rel:
            continue
        files.append(rel)
    return sorted(set(files))


def check_paths(files: list[str], findings: list[tuple[str, str, str, str]]) -> None:
    for rel in files:
        for rule, rx in FORBIDDEN_PATH_RULES:
            if not rx.search(rel):
                continue
            if rule == "binario_fora_de_release" and rel.startswith("releases/"):
                continue
            findings.append(("CRITICAL", rel, "1", f"{rule}: caminho proibido no Git"))
            break

    # Confere se arquivos locais sensiveis existentes estao realmente ignorados.
    local_sensitive = [
        "wifs_0x1_to_0x5546F.txt",
        "generate_wifs.py",
        "wif_generation_artifact.md",
        "ler.pdf",
        "leitura",
        "referencias",
        "manuais",
        "technical-knowledge-data",
        "firmware/certs",
        "firmware/src/certs.h",
        "scratch",
    ]
    for rel in local_sensitive:
        p = ROOT / rel
        if not p.exists():
            continue
        try:
            subprocess.check_output(["git", "check-ignore", "-q", rel], cwd=str(ROOT), stderr=subprocess.DEVNULL)
        except subprocess.CalledProcessError:
            findings.append(("CRITICAL", rel, "1", "gitignore: arquivo/pasta local sensivel NAO esta ignorado"))


def is_binary(data: bytes) -> bool:
    return b"\x00" in data[:4096]


def scan_text(rel: str, text: str, findings: list[tuple[str, str, str, str]]) -> None:
    lines = text.splitlines()
    for idx, line in enumerate(lines, 1):
        for m in JWT_RE.finditer(line):
            token = m.group(0)
            role = decode_jwt_role(token)
            if role is None:
                findings.append(("WARN", rel, str(idx), f"jwt_ilegivel: {redact(token, 'jwt')}"))
            elif role != "anon":
                findings.append(("CRITICAL", rel, str(idx), f"jwt_nao_anon: {redact(token, 'jwt')}"))
            # role == 'anon' e chave publica de cliente; nao e segredo.

        for rule, rx in SECRET_PATTERNS:
            for m in rx.finditer(line):
                val = m.group(0)
                if rule == "password_hardcoded":
                    # Extrai o valor entre aspas para avaliar allowlist.
                    vm = re.search(r"[\"']([^\"']{6,})[\"']", val)
                    pv = vm.group(1) if vm else ""
                    if any(ch in pv for ch in "+()|?:${}<>;&") or pv.strip() != pv:
                        continue  # expressao de codigo, nao segredo literal
                    if pv in ALLOW_PASSWORD_VALUES:
                        if pv == "1234567890Qb":
                            findings.append(("WARN", rel, str(idx), "senha_padrao_ap: 1234567890Qb (documentada; troque em producao)"))
                        continue
                    if DOC_HINT_RE.search(line):
                        findings.append(("WARN", rel, str(idx), f"{rule}: {redact(pv)} (linha de exemplo/documentacao)"))
                        continue
                findings.append(("CRITICAL", rel, str(idx), f"{rule}: {redact(val)}"))

        for m in EMAIL_RE.finditer(line):
            local = m.group(0).split("@", 1)[0].lower()
            if local in PLACEHOLDER_EMAIL_LOCALS:
                continue
            findings.append(("WARN", rel, str(idx), f"email_pessoal: {redact(m.group(0), 'email')}"))


def scan_files(files: list[str], findings: list[tuple[str, str, str, str]]) -> int:
    scanned = 0
    for rel in files:
        if rel == SELF_REL:
            continue
        p = ROOT / rel
        if not p.is_file():
            continue
        try:
            data = p.read_bytes()
        except Exception:
            continue
        if is_binary(data):
            continue
        scanned += 1
        text = data.decode("utf-8", errors="ignore")
        scan_text(rel, text, findings)
    return scanned


def scan_history(findings: list[tuple[str, str, str, str]]) -> None:
    try:
        out = run_git(["log", "--all", "-p", "--no-color", "--format=COMMIT %H"])
    except Exception as exc:
        findings.append(("WARN", "(git)", "0", f"history: nao foi possivel ler o historico ({exc})"))
        return
    commit = "?"
    for line in out.splitlines():
        if line.startswith("COMMIT "):
            commit = line.split(" ", 1)[1][:12]
            continue
        if not line.startswith("+") or line.startswith("+++"):
            continue
        added = line[1:]
        for rule, rx in SECRET_PATTERNS:
            for m in rx.finditer(added):
                val = m.group(0)
                if rule == "password_hardcoded":
                    vm = re.search(r"[\"']([^\"']{6,})[\"']", val)
                    pv = vm.group(1) if vm else ""
                    if pv in ALLOW_PASSWORD_VALUES:
                        continue
                findings.append(("CRITICAL", f"history@{commit}", "?", f"{rule}: {redact(val)}"))
        for m in JWT_RE.finditer(added):
            role = decode_jwt_role(m.group(0))
            if role and role != "anon":
                findings.append(("CRITICAL", f"history@{commit}", "?", f"jwt_nao_anon: {redact(m.group(0), 'jwt')}"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Verificador de seguranca do repositorio")
    parser.add_argument("--history", action="store_true", help="Analisa tambem o historico Git")
    args = parser.parse_args()

    findings: list[tuple[str, str, str, str]] = []
    files = list_files()
    check_paths(files, findings)
    scanned = scan_files(files, findings)
    if args.history:
        scan_history(findings)

    # Deduplica mantendo ordem.
    seen = set()
    unique = []
    for f in findings:
        if f not in seen:
            seen.add(f)
            unique.append(f)

    critical = [f for f in unique if f[0] == "CRITICAL"]
    warnings = [f for f in unique if f[0] == "WARN"]

    for level, rel, line, msg in unique:
        print(f"[{level}] {rel}:{line}: {msg}")

    print(f"\nResumo: {len(critical)} critico(s), {len(warnings)} aviso(s), {scanned} arquivo(s) de texto analisado(s).")
    if critical:
        print("FALHA: remova os itens criticos antes de commitar/pushar.")
        return 1
    print("OK: nenhum segredo critico encontrado.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
