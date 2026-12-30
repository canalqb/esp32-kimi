"""Sonda HTTP/HTTPS (headers, titulo, certificado TLS) e adaptador de protocolo."""

from __future__ import annotations

import re
import socket
import ssl
import urllib.error
import urllib.request
from typing import Any

from ..config import get_settings
from ..security import validate_target
from .base import AdapterMetadata, ProtocolAdapter

try:
    import httpx
except Exception:  # pragma: no cover
    httpx = None  # type: ignore[assignment]

PRINTER_HINTS = (
    "printer", "impressora", "lexmark", "xerox", "zebra", "laserjet", "officejet",
    "brother", "canon", "epson", "kyocera", "ricoh", "workcentre", "versalink",
    "printer-mib", "ipp", "cups", "zpl", "pcl",
)


def _extract_title(html: str) -> str:
    if not html:
        return ""
    m = re.search(r"<title[^>]*>(.*?)</title>", html, re.I | re.S)
    if not m:
        return ""
    return " ".join(re.sub(r"<[^>]+>", " ", m.group(1)).split())[:200]


def _tls_info(host: str, port: int, timeout: float) -> dict[str, Any]:
    info: dict[str, Any] = {"enabled": True, "error": ""}
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    try:
        with socket.create_connection((host, port), timeout=timeout) as sock:
            with ctx.wrap_socket(sock, server_hostname=host) as tls:
                cert = tls.getpeercert() or {}
                info["version"] = tls.version()
                info["cipher"] = (tls.cipher() or ("", "", ""))[0]
                if cert:
                    info["subject"] = dict(x[0] for x in cert.get("subject", ()) if x)
                    info["issuer"] = dict(x[0] for x in cert.get("issuer", ()) if x)
                    info["not_after"] = cert.get("notAfter", "")
                    info["san"] = [v for k, v in cert.get("subjectAltName", ()) if k == "DNS"][:10]
    except Exception as exc:
        info["error"] = str(exc)
    return info


def probe_http(
    host: str,
    port: int = 80,
    scheme: str = "http",
    timeout: float | None = None,
    path: str = "/",
) -> dict[str, Any]:
    """Consulta HTTP/HTTPS e retorna metadados sem alterar o equipamento."""
    cfg = get_settings()
    timeout = float(timeout or cfg.http_timeout)
    url = f"{scheme}://{host}:{port}{path}" if port not in (80, 443) else f"{scheme}://{host}{path}"
    result: dict[str, Any] = {
        "url": url,
        "scheme": scheme,
        "port": port,
        "status_code": None,
        "server": "",
        "x_powered_by": "",
        "title": "",
        "www_authenticate": "",
        "headers": {},
        "tls": {},
        "printer_hint": False,
        "error": "",
    }
    if scheme == "https":
        result["tls"] = _tls_info(host, port, timeout)
    try:
        if httpx is not None:
            with httpx.Client(timeout=timeout, verify=False, follow_redirects=False) as client:
                resp = client.get(url, headers={"User-Agent": "CentralEquipamentos/1.0"})
                headers = {k.lower(): v for k, v in resp.headers.items()}
                body = resp.text[:50000] if "text" in headers.get("content-type", "") or "html" in headers.get("content-type", "") or not headers.get("content-type") else ""
                result["status_code"] = resp.status_code
        else:
            req = urllib.request.Request(url, headers={"User-Agent": "CentralEquipamentos/1.0"})
            ctx = ssl._create_unverified_context() if scheme == "https" else None
            try:
                with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
                    headers = {k.lower(): v for k, v in resp.headers.items()}
                    raw = resp.read(50000)
                    body = raw.decode("utf-8", errors="replace")
                    result["status_code"] = resp.status
            except urllib.error.HTTPError as exc:
                headers = {k.lower(): v for k, v in exc.headers.items()} if exc.headers else {}
                body = exc.read(50000).decode("utf-8", errors="replace") if exc.fp else ""
                result["status_code"] = exc.code
        result["headers"] = {
            k: v
            for k, v in headers.items()
            if k in ("server", "x-powered-by", "www-authenticate", "location", "content-type", "x-frame-options", "x-generator", "via", "x-aspnet-version", "set-cookie")
        }
        # remove set-cookie do retorno (pode conter sessao)
        result["headers"].pop("set-cookie", None)
        result["server"] = headers.get("server", "")
        result["x_powered_by"] = headers.get("x-powered-by", "")
        result["www_authenticate"] = headers.get("www-authenticate", "")
        result["title"] = _extract_title(body)
        combined = " ".join(
            [result["server"], result["x_powered_by"], result["title"], result["www_authenticate"]]
        ).lower()
        result["printer_hint"] = any(h in combined for h in PRINTER_HINTS) or port in (631, 9100)
    except Exception as exc:
        result["error"] = str(exc)
    return result


class HttpProtocolAdapter(ProtocolAdapter):
    metadata = AdapterMetadata(
        id="http",
        name="HTTP/HTTPS",
        description="Sonda HTTP/HTTPS para identificar servidor, titulo, autenticacao e certificado TLS.",
        category="protocol",
        library="httpx (opcional) / urllib (stdlib)",
        dependencies=["httpx (opcional)"],
        compatible_interfaces=["ethernet", "wifi", "loopback", "remote"],
        supports_discovery=True,
        supports_read=True,
        supports_write=False,
        auth_modes=["none", "basic", "digest", "form"],
        permissions="somente leitura (GET/HEAD)",
        limitations=["Nao realiza autenticacao nem alteracoes", "Certificado TLS e inspecionado sem validacao de confianca"],
    )

    def is_available(self) -> tuple[bool, str]:
        return True, "stdlib urllib disponivel" + (" + httpx" if httpx is not None else "")

    def probe(self, target: str, options: dict[str, Any] | None = None) -> dict[str, Any]:
        opts = options or {}
        check = validate_target(target, db=opts.get("db"))
        if not check["allowed"]:
            return {"ok": False, "error": check["reason"], "target": target}
        host = check["ip"] or check["host"]
        port = int(opts.get("port", 443 if opts.get("scheme") == "https" else 80))
        scheme = opts.get("scheme", "https" if port == 443 else "http")
        data = probe_http(host, port=port, scheme=scheme, timeout=opts.get("timeout"))
        data["ok"] = not data.get("error")
        data["scope"] = check
        return data
