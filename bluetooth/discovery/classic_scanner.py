"""Descoberta Bluetooth Classic, pareados e adaptadores (Windows PnP / Linux RFCOMM)."""

from __future__ import annotations

import json
import platform
import re
import subprocess
from pathlib import Path
from typing import Any

MAC_RE = re.compile(r"([0-9A-Fa-f]{12})")


def _format_mac_12(hex12: str) -> str:
    h = hex12.upper()
    return ":".join(h[i : i + 2] for i in range(0, 12, 2))


def _run_powershell_json(cmd: str, timeout: float = 8.0) -> list[dict[str, Any]]:
    try:
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-Command", cmd],
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
        raw = (proc.stdout or "").strip()
        if not raw:
            return []
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            return [parsed]
        return parsed if isinstance(parsed, list) else []
    except Exception:
        return []


def detect_bluetooth_adapters() -> list[dict[str, Any]]:
    """Detecta adaptadores Bluetooth reais disponiveis no sistema operacional."""
    if platform.system().lower() == "windows":
        rows = _run_powershell_json(
            "Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue | "
            "Where-Object { $_.InstanceId -like 'USB\\*' -or $_.InstanceId -like 'PCI\\*' -or $_.InstanceId -like 'BTH\\MS_BTH*' } | "
            "Select-Object Status, FriendlyName, InstanceId, Manufacturer | ConvertTo-Json -Compress"
        )
        adapters = []
        for r in rows:
            adapters.append(
                {
                    "name": str(r.get("FriendlyName") or "Bluetooth Adapter"),
                    "status": str(r.get("Status") or "Unknown"),
                    "instance_id": str(r.get("InstanceId") or ""),
                    "manufacturer": str(r.get("Manufacturer") or ""),
                    "platform": "windows",
                }
            )
        return adapters
    # Linux fallback via /sys/class/bluetooth
    bt_dir = Path("/sys/class/bluetooth")
    if bt_dir.is_dir():
        return [
            {"name": p.name, "status": "OK", "instance_id": str(p), "manufacturer": "", "platform": "linux"}
            for p in sorted(bt_dir.iterdir())
        ]
    return []


def scan_classic_and_paired() -> list[dict[str, Any]]:
    """Lista dispositivos Bluetooth Classic e pareados via APIs nativas do SO (sem BlueZ no Windows)."""
    items: list[dict[str, Any]] = []
    if platform.system().lower() == "windows":
        rows = _run_powershell_json(
            "Get-PnpDevice -Class Bluetooth -ErrorAction SilentlyContinue | "
            "Select-Object Status, FriendlyName, InstanceId, Present | ConvertTo-Json -Compress"
        )
        seen: set[str] = set()
        for r in rows:
            inst = str(r.get("InstanceId") or "")
            name = str(r.get("FriendlyName") or "")
            if inst.startswith(("USB\\", "PCI\\", "BTH\\MS_BTH", "BTH\\MS_RFCOMM")):
                continue
            m = MAC_RE.search(inst.split("\\")[-1] if "\\" in inst else inst)
            if not m:
                continue
            addr = _format_mac_12(m.group(1))
            if addr in seen:
                continue
            seen.add(addr)
            is_ble = inst.upper().startswith(("BTHLE\\", "BTHLEDEVICE\\"))
            items.append(
                {
                    "address": addr,
                    "name": name or f"BT {addr}",
                    "bt_type": "ble" if is_ble else "classic",
                    "paired": True,
                    "connected": bool(r.get("Present")) and str(r.get("Status") or "").upper() == "OK",
                    "connectable": True,
                    "pnp_info": f"{name} {inst}",
                    "source": "windows_pnp",
                }
            )
        return items

    # Linux: listar portas /dev/rfcomm*
    for dev in sorted(Path("/dev").glob("rfcomm*")):
        items.append(
            {
                "address": str(dev),
                "name": dev.name,
                "bt_type": "classic",
                "paired": True,
                "connected": True,
                "connectable": True,
                "pnp_info": "rfcomm",
                "source": "linux_rfcomm",
            }
        )
    return items
