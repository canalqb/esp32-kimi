"""Sonda MQTT 3.1.1 minima (CONNECT/CONNACK) sem publicar mensagens."""

from __future__ import annotations

import os
import socket
import ssl
import struct
from typing import Any

from ..security import validate_target
from .base import AdapterMetadata, ProtocolAdapter


def _encode_remaining_length(length: int) -> bytes:
    out = bytearray()
    while True:
        byte = length % 128
        length //= 128
        if length > 0:
            byte |= 0x80
        out.append(byte)
        if length == 0:
            break
    return bytes(out)


def _encode_string(text: str) -> bytes:
    raw = text.encode("utf-8")
    return struct.pack("!H", len(raw)) + raw


def build_mqtt_connect(client_id: str = "", keepalive: int = 30, username: str = "", password: str = "") -> bytes:
    flags = 0x02  # clean session
    payload = _encode_string(client_id or f"central-equip-{os.getpid()}")
    if username:
        flags |= 0x80
        payload += _encode_string(username)
        if password:
            flags |= 0x40
            payload += _encode_string(password)
    variable_header = _encode_string("MQTT") + bytes([4, flags]) + struct.pack("!H", int(keepalive))
    body = variable_header + payload
    return bytes([0x10]) + _encode_remaining_length(len(body)) + body


def build_mqtt_disconnect() -> bytes:
    return b"\xe0\x00"


def probe_mqtt(
    host: str,
    port: int = 1883,
    timeout: float = 3.0,
    use_tls: bool = False,
    username: str = "",
    password: str = "",
) -> dict[str, Any]:
    result: dict[str, Any] = {
        "open": False,
        "connected": False,
        "connack": None,
        "auth_required": False,
        "tls": bool(use_tls),
        "error": "",
    }
    try:
        sock = socket.create_connection((host, int(port)), timeout=timeout)
        if use_tls:
            ctx = ssl.create_default_context()
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
            sock = ctx.wrap_socket(sock, server_hostname=host)
        with sock:
            sock.settimeout(timeout)
            sock.sendall(build_mqtt_connect(username=username, password=password))
            data = sock.recv(16)
            result["open"] = True
            if len(data) >= 4 and data[0] == 0x20:
                rc = data[3]
                result["connack"] = rc
                result["connected"] = rc == 0
                result["auth_required"] = rc in (4, 5)
                if rc != 0:
                    result["error"] = f"CONNACK retornou codigo {rc}"
                try:
                    sock.sendall(build_mqtt_disconnect())
                except Exception:
                    pass
            elif data:
                result["error"] = "Resposta MQTT inesperada"
            else:
                result["error"] = "Sem resposta CONNACK"
    except socket.timeout:
        result["error"] = "Timeout MQTT"
    except OSError as exc:
        result["error"] = str(exc)
    return result


class MqttProtocolAdapter(ProtocolAdapter):
    metadata = AdapterMetadata(
        id="mqtt",
        name="MQTT",
        description="Sonda broker MQTT 3.1.1 com CONNECT/CONNACK sem publicar ou assinar topicos.",
        category="protocol",
        library="socket (stdlib)",
        dependencies=["paho-mqtt (opcional para operacoes avancadas)"],
        compatible_interfaces=["ethernet", "wifi", "loopback", "remote"],
        supports_discovery=True,
        supports_read=True,
        supports_write=False,
        auth_modes=["none", "username_password", "tls"],
        permissions="somente leitura de metadados (CONNECT/CONNACK); nenhuma publicacao",
        limitations=["Nao lista topicos nem publica mensagens", "TLS sem validacao de CA por padrao"],
    )

    def is_available(self) -> tuple[bool, str]:
        return True, "socket stdlib disponivel"

    def probe(self, target: str, options: dict[str, Any] | None = None) -> dict[str, Any]:
        opts = options or {}
        check = validate_target(target, db=opts.get("db"))
        if not check["allowed"]:
            return {"ok": False, "error": check["reason"], "target": target}
        host = check["ip"] or check["host"]
        port = int(opts.get("port", 1883))
        data = probe_mqtt(
            host,
            port=port,
            timeout=float(opts.get("timeout", 3.0)),
            use_tls=bool(opts.get("use_tls", port in (8883, 8884))),
            username=str(opts.get("username", "")),
            password=str(opts.get("password", "")),
        )
        data["ok"] = bool(data.get("open"))
        data["scope"] = check
        return data
