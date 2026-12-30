"""Descoberta de portas seriais (COM/RS232/RS485/UART/USB-Serial) via pyserial."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from ..config import DATA_DIR
from ..identification import identify_device
from ..models import Device, DiscoveryResult, utc_now
from .base import AdapterMetadata, DiscoveryAdapter

try:
    from serial.tools import list_ports
except Exception:  # pragma: no cover
    list_ports = None  # type: ignore[assignment]


DEFAULT_PROFILES: dict[str, dict[str, Any]] = {
    "default": {"baudrate": 9600, "parity": "N", "bytesize": 8, "stopbits": 1, "protocol": "serial"},
    "modbus_rtu": {"baudrate": 9600, "parity": "E", "bytesize": 8, "stopbits": 1, "protocol": "modbus_rtu", "function": 3, "address": 0, "quantity": 10},
    "console_115200": {"baudrate": 115200, "parity": "N", "bytesize": 8, "stopbits": 1, "protocol": "console"},
}


def load_serial_profiles() -> dict[str, dict[str, Any]]:
    profiles = dict(DEFAULT_PROFILES)
    path = DATA_DIR / "serial_profiles.json"
    if path.is_file():
        try:
            raw = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                profiles.update(raw)
        except Exception:
            pass
    return profiles


def list_serial_port_infos() -> list[dict[str, Any]]:
    if list_ports is None:
        return []
    out: list[dict[str, Any]] = []
    for port in list_ports.comports():
        vid = f"{port.vid:04X}" if getattr(port, "vid", None) else ""
        pid = f"{port.pid:04X}" if getattr(port, "pid", None) else ""
        out.append(
            {
                "device": port.device,
                "name": port.name,
                "description": port.description or "",
                "manufacturer": getattr(port, "manufacturer", "") or "",
                "product": getattr(port, "product", "") or "",
                "serial_number": getattr(port, "serial_number", "") or "",
                "vid": vid,
                "pid": pid,
                "hwid": port.hwid or "",
                "location": getattr(port, "location", "") or "",
                "interface": getattr(port, "interface", "") or "",
            }
        )
    return out


class SerialDiscoveryAdapter(DiscoveryAdapter):
    metadata = AdapterMetadata(
        id="serial",
        name="Portas seriais (COM/RS232/RS485/UART)",
        description="Lista portas seriais e adaptadores USB-Serial com VID/PID, fabricante e perfis configuraveis.",
        category="discovery",
        library="pyserial (serial.tools.list_ports)",
        dependencies=["pyserial"],
        compatible_interfaces=["serial", "usb"],
        supports_discovery=True,
        supports_read=True,
        supports_write=False,
        auth_modes=["none (enumeracao local do SO)"],
        permissions="somente leitura de enumeracao; nenhuma transmissao indiscriminada",
        limitations=[
            "Nao transmite dados sem perfil e autorizacao explicita",
            "RS485 half-duplex e parametros eletricos dependem do adaptador e do equipamento",
        ],
    )

    def is_available(self) -> tuple[bool, str]:
        if list_ports is None:
            return False, "pyserial nao instalado (pip install pyserial)"
        return True, "pyserial disponivel"

    def discover(self, context: dict[str, Any] | None = None) -> DiscoveryResult:
        result = DiscoveryResult(adapter_id="serial", started_at=utc_now())
        if list_ports is None:
            result.errors.append("pyserial nao instalado; instale com: pip install pyserial")
            result.finished_at = utc_now()
            return result
        profiles = load_serial_profiles()
        profile_name = str((context or {}).get("profile") or "default")
        profile = profiles.get(profile_name, profiles["default"])
        try:
            for info in list_serial_port_infos():
                dev = Device(
                    name=f"{info['device']} - {info['description']}".strip(" -"),
                    manufacturer=info.get("manufacturer", ""),
                    model=info.get("product", ""),
                    serial_number=info.get("serial_number", ""),
                    address=f"serial:{info['device']}",
                    connection_type="serial",
                    protocols=["serial"],
                    status="online",
                    extra={
                        "device": info["device"],
                        "description": info.get("description", ""),
                        "hwid": info.get("hwid", ""),
                        "vid": info.get("vid", ""),
                        "pid": info.get("pid", ""),
                        "location": info.get("location", ""),
                        "interface": info.get("interface", ""),
                        "profile": profile_name,
                        "profile_params": profile,
                    },
                )
                identify_device(dev, serial_info=info)
                result.items.append(dev)
            result.stats = {"count": len(result.items), "profile": profile_name}
            result.limitations.append(
                "Listagem de portas nao implica comunicacao ativa; transmissao exige perfil e autorizacao."
            )
        except Exception as exc:
            result.errors.append(f"Falha ao listar portas seriais: {exc}")
        result.finished_at = utc_now()
        return result
