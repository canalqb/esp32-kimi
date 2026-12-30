"""Gerenciamento de portas seriais Bluetooth (COM no Windows / RFCOMM no Linux)."""

from __future__ import annotations

import platform
import re
from pathlib import Path
from typing import Any

try:
    from serial.tools import list_ports
    PYSERIAL_AVAILABLE = True
except Exception:  # pragma: no cover
    list_ports = None  # type: ignore[assignment]
    PYSERIAL_AVAILABLE = False

BTH_ADDR_RE = re.compile(r"&([0-9A-Fa-f]{12})_")


def _extract_bt_mac(hwid: str) -> str:
    m = BTH_ADDR_RE.search(hwid or "")
    if not m:
        return ""
    h = m.group(1).upper()
    return ":".join(h[i : i + 2] for i in range(0, 12, 2))


def list_bluetooth_serial_ports() -> list[dict[str, Any]]:
    """Lista portas COM (Windows) ou /dev/rfcomm* (Linux) associadas a Bluetooth."""
    ports: list[dict[str, Any]] = []
    if PYSERIAL_AVAILABLE and list_ports is not None:
        for p in list_ports.comports():
            hwid = str(getattr(p, "hwid", "") or "")
            desc = str(getattr(p, "description", "") or "")
            is_bt = "BTHENUM" in hwid.upper() or "BLUETOOTH" in desc.upper() or "RFCOMM" in desc.upper()
            if not is_bt:
                continue
            ports.append(
                {
                    "port": p.device,
                    "description": desc,
                    "hwid": hwid,
                    "bluetooth_address": _extract_bt_mac(hwid),
                    "baudrate": None,  # Nao presumir 9600 ou 115200
                    "bytesize": 8,
                    "parity": "N",
                    "stopbits": 1,
                    "flow_control": "none",
                    "status": "available",
                    "platform": platform.system().lower(),
                }
            )
    if platform.system().lower() == "linux":
        seen = {p["port"] for p in ports}
        for dev in sorted(Path("/dev").glob("rfcomm*")):
            if str(dev) not in seen:
                ports.append(
                    {
                        "port": str(dev),
                        "description": "Linux RFCOMM Bluetooth Serial",
                        "hwid": "RFCOMM",
                        "bluetooth_address": "",
                        "baudrate": None,
                        "bytesize": 8,
                        "parity": "N",
                        "stopbits": 1,
                        "flow_control": "none",
                        "status": "available",
                        "platform": "linux",
                    }
                )
    return ports
