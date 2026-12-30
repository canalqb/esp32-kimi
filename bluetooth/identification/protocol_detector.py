"""Identificacao progressiva de protocolo Bluetooth sem escrita exploratoria."""

from __future__ import annotations

from typing import Any

STANDARD_GATT_PREFIXES = {
    "00001800": "generic_access",
    "00001801": "generic_attribute",
    "0000180a": "device_information",
    "0000180f": "battery_service",
    "0000181a": "environmental_sensing",
    "0000180d": "heart_rate",
    "6e400001": "nordic_uart",
}


def detect_protocol_profile(
    *,
    bt_type: str,
    services: list[dict[str, Any]] | None = None,
    serial_port: str = "",
    sample_payload: bytes | str | None = None,
    documented_profile: str = "",
) -> dict[str, Any]:
    """Determina perfil de comunicacao e operacoes permitidas sem enviar comandos aleatorios."""
    if documented_profile:
        return {
            "protocol_profile": documented_profile,
            "interpreted": True,
            "allowed_operations": ["read", "monitor", "configure_with_auth"],
            "reason": "perfil documentado informado",
        }

    svcs = services or []
    recognized_services: list[str] = []
    readable_chars = 0
    writable_chars = 0
    notifiable_chars = 0

    for s in svcs:
        u = str(s.get("uuid") or "").lower().replace("-", "")[:8]
        if u in STANDARD_GATT_PREFIXES:
            recognized_services.append(STANDARD_GATT_PREFIXES[u])
        for c in s.get("characteristics") or []:
            props = {str(p).lower() for p in (c.get("properties") or [])}
            if "read" in props:
                readable_chars += 1
            if "write" in props or "write-without-response" in props:
                writable_chars += 1
            if "notify" in props or "indicate" in props:
                notifiable_chars += 1

    if bt_type in ("ble", "dual_mode") and svcs:
        ops = []
        if readable_chars:
            ops.append("read")
        if notifiable_chars:
            ops.append("monitor")
        if writable_chars and recognized_services:
            ops.append("write_with_auth")
        if recognized_services:
            return {
                "protocol_profile": f"ble_gatt:{','.join(sorted(set(recognized_services)))}",
                "interpreted": True,
                "recognized_services": sorted(set(recognized_services)),
                "allowed_operations": ops or ["discover_only"],
                "reason": "servicos GATT padronizados identificados",
            }
        return {
            "protocol_profile": "uninterpreted",
            "interpreted": False,
            "recognized_services": [],
            "allowed_operations": ["read_raw"] if readable_chars else ["discover_only"],
            "reason": "somente servicos proprietarios; requer documentacao antes de interpretar ou escrever",
        }

    if serial_port:
        if sample_payload is not None:
            raw_text = sample_payload.decode("utf-8", errors="ignore").strip() if isinstance(sample_payload, (bytes, bytearray)) else str(sample_payload).strip()
            if (raw_text.startswith("{") and raw_text.endswith("}")) or (raw_text.startswith("[") and raw_text.endswith("]")):
                return {
                    "protocol_profile": "spp_json",
                    "interpreted": True,
                    "allowed_operations": ["read", "monitor", "write_with_auth"],
                    "reason": "payload serial identificado como JSON",
                }
            if "," in raw_text and "\n" not in raw_text and len(raw_text.split(",")) >= 2:
                return {
                    "protocol_profile": "spp_csv",
                    "interpreted": True,
                    "allowed_operations": ["read", "monitor"],
                    "reason": "payload serial identificado como CSV",
                }
            if raw_text and all(32 <= ord(ch) < 127 or ch in "\r\n\t" for ch in raw_text):
                return {
                    "protocol_profile": "spp_ascii",
                    "interpreted": True,
                    "allowed_operations": ["read", "monitor"],
                    "reason": "payload serial identificado como ASCII",
                }
            return {
                "protocol_profile": "uninterpreted",
                "interpreted": False,
                "allowed_operations": ["read_raw"],
                "reason": "stream binario proprietario; sem envio exploratorio de comandos AT",
            }
        return {
            "protocol_profile": "spp_pending_observation",
            "interpreted": False,
            "allowed_operations": ["read_raw"],
            "reason": "porta serial SPP identificada; aguardando leitura passiva ou perfil documentado",
        }

    return {
        "protocol_profile": "uninterpreted",
        "interpreted": False,
        "allowed_operations": ["discover_only"],
        "reason": "protocolo ainda nao identificado; nenhuma escrita exploratoria executada",
    }
