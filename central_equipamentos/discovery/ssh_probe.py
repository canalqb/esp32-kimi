"""Sonda de banner SSH (somente leitura) e adaptador de protocolo."""

from __future__ import annotations

import re
import socket
from typing import Any

from ..security import validate_target
from .base import AdapterMetadata, ProtocolAdapter


def probe_ssh_banner(host: str, port: int = 22, timeout: float = 3.0) -> dict[str, Any]:
    result: dict[str, Any] = {
        "open": False,
        "banner": "",
        "product": "",
        "version": "",
        "error": "",
    }
    try:
        with socket.create_connection((host, int(port)), timeout=timeout) as sock:
            sock.settimeout(timeout)
            data = sock.recv(512)
            banner = data.decode("utf-8", errors="replace").strip()
            result["open"] = True
            result["banner"] = banner
            m = re.search(r"SSH-\d+\.\d+-([^\s]+)", banner)
            if m:
                software = m.group(1)
                result["product"] = software.split("_", 1)[0]
                if "_" in software:
                    result["version"] = software.split("_", 1)[1]
    except socket.timeout:
        result["error"] = "Timeout ao conectar SSH"
    except OSError as exc:
        result["error"] = str(exc)
    return result


class SshProtocolAdapter(ProtocolAdapter):
    metadata = AdapterMetadata(
        id="ssh",
        name="SSH",
        description="Le banner SSH-2.0 para identificar servidor/equipamento sem autenticar.",
        category="protocol",
        library="socket (stdlib)",
        dependencies=["paramiko (opcional para autenticacao futura)"],
        compatible_interfaces=["ethernet", "wifi", "loopback", "remote"],
        supports_discovery=True,
        supports_read=True,
        supports_write=False,
        auth_modes=["none (banner)", "publickey/password (nao executado por padrao)"],
        permissions="somente leitura de banner; comandos nao sao executados",
        limitations=[
            "Nao executa comandos arbitrarios",
            "Autenticacao SSH completa requer Paramiko e comando documentado/autorizado",
        ],
    )

    def is_available(self) -> tuple[bool, str]:
        return True, "socket stdlib disponivel"

    def probe(self, target: str, options: dict[str, Any] | None = None) -> dict[str, Any]:
        opts = options or {}
        check = validate_target(target, db=opts.get("db"))
        if not check["allowed"]:
            return {"ok": False, "error": check["reason"], "target": target}
        host = check["ip"] or check["host"]
        port = int(opts.get("port", 22))
        data = probe_ssh_banner(host, port=port, timeout=float(opts.get("timeout", 3.0)))
        data["ok"] = bool(data.get("open"))
        data["scope"] = check
        return data
