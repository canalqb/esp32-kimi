"""Descoberta de dispositivos USB (Windows/Linux/macOS) sem dependencias obrigatorias."""

from __future__ import annotations

import json
import os
import platform
import re
import subprocess
from pathlib import Path
from typing import Any

from ..identification import identify_device
from ..models import Device, DiscoveryResult, utc_now
from .base import AdapterMetadata, DiscoveryAdapter


def _run_powershell(script: str, timeout: int = 15) -> str:
    try:
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", script],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
        )
        return proc.stdout or ""
    except Exception:
        return ""


def _parse_windows_usb() -> list[dict[str, Any]]:
    ps = r"""
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$ErrorActionPreference='SilentlyContinue'
$items = Get-CimInstance Win32_PnPEntity | Where-Object {
  $_.PNPDeviceID -like 'USB*' -and $_.Status -eq 'OK'
} | Select-Object Name,Manufacturer,PNPDeviceID,PNPClass,Service,Status
if ($items) { $items | ConvertTo-Json -Compress } else { '[]' }
"""
    raw = _run_powershell(ps).strip()
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except Exception:
        return []
    if isinstance(data, dict):
        data = [data]
    out: list[dict[str, Any]] = []
    for item in data:
        if not isinstance(item, dict):
            continue
        pnp = str(item.get("PNPDeviceID") or "")
        vid = pid = serial = ""
        m = re.search(r"VID_([0-9A-Fa-f]{4})&PID_([0-9A-Fa-f]{4})(?:\\([^\\]+))?", pnp)
        if m:
            vid, pid = m.group(1).upper(), m.group(2).upper()
            serial = (m.group(3) or "").strip()
        if not vid:
            continue
        out.append(
            {
                "name": str(item.get("Name") or ""),
                "manufacturer": str(item.get("Manufacturer") or ""),
                "product": str(item.get("Name") or ""),
                "serial": serial,
                "vid": vid,
                "pid": pid,
                "device_class": str(item.get("PNPClass") or ""),
                "driver": str(item.get("Service") or ""),
                "status": str(item.get("Status") or ""),
                "pnp_id": pnp,
            }
        )
    return out


def _parse_linux_usb() -> list[dict[str, Any]]:
    base = Path("/sys/bus/usb/devices")
    if not base.is_dir():
        return []
    out: list[dict[str, Any]] = []
    for entry in base.iterdir():
        try:
            vid = (entry / "idVendor").read_text().strip().upper()
            pid = (entry / "idProduct").read_text().strip().upper()
            if not vid or not pid:
                continue
            mfg = (entry / "manufacturer").read_text(errors="replace").strip() if (entry / "manufacturer").is_file() else ""
            prod = (entry / "product").read_text(errors="replace").strip() if (entry / "product").is_file() else ""
            serial = (entry / "serial").read_text(errors="replace").strip() if (entry / "serial").is_file() else ""
            dclass = (entry / "bDeviceClass").read_text().strip() if (entry / "bDeviceClass").is_file() else ""
            out.append(
                {
                    "name": prod or entry.name,
                    "manufacturer": mfg,
                    "product": prod,
                    "serial": serial,
                    "vid": vid,
                    "pid": pid,
                    "device_class": dclass,
                    "driver": "",
                    "status": "ok",
                    "pnp_id": str(entry),
                }
            )
        except Exception:
            continue
    return out


def _parse_macos_usb() -> list[dict[str, Any]]:
    try:
        proc = subprocess.run(
            ["system_profiler", "SPUSBDataType", "-json"],
            capture_output=True, text=True, timeout=15,
        )
        data = json.loads(proc.stdout or "{}")
    except Exception:
        return []
    out: list[dict[str, Any]] = []

    def walk(items: list[dict[str, Any]]) -> None:
        for item in items or []:
            vid = str(item.get("vendor_id") or "")
            pid = str(item.get("product_id") or "")
            m_vid = re.search(r"0x([0-9a-fA-F]{4})", vid)
            m_pid = re.search(r"0x([0-9a-fA-F]{4})", pid)
            if m_vid and m_pid:
                out.append(
                    {
                        "name": str(item.get("_name") or ""),
                        "manufacturer": str(item.get("manufacturer") or ""),
                        "product": str(item.get("_name") or ""),
                        "serial": str(item.get("serial_num") or ""),
                        "vid": m_vid.group(1).upper(),
                        "pid": m_pid.group(1).upper(),
                        "device_class": "",
                        "driver": "",
                        "status": "ok",
                        "pnp_id": "",
                    }
                )
            walk(item.get("_items") or [])

    for key, value in (data.get("SPUSBDataType") or {}).items() if isinstance(data.get("SPUSBDataType"), dict) else []:
        if isinstance(value, list):
            walk(value)
    if isinstance(data.get("SPUSBDataType"), list):
        walk(data["SPUSBDataType"])
    return out


def list_usb_devices() -> tuple[list[dict[str, Any]], str]:
    system = platform.system().lower()
    if system == "windows":
        return _parse_windows_usb(), ""
    if system == "linux":
        return _parse_linux_usb(), ""
    if system == "darwin":
        return _parse_macos_usb(), ""
    return [], f"Sistema operacional nao suportado para USB: {platform.system()}"


class UsbDiscoveryAdapter(DiscoveryAdapter):
    metadata = AdapterMetadata(
        id="usb",
        name="USB",
        description="Lista dispositivos USB conectados com VID/PID, fabricante, modelo, serial e classe.",
        category="discovery",
        library="PowerShell/CIM (Windows), sysfs (Linux), system_profiler (macOS)",
        dependencies=["pyusb (opcional)"],
        compatible_interfaces=["usb"],
        supports_discovery=True,
        supports_read=True,
        supports_write=False,
        auth_modes=["none (enumeracao local do SO)"],
        permissions="somente leitura de descritores USB",
        limitations=["Requer permissao do SO para enumerar dispositivos", "Nao acessa endpoints nem envia comandos ao dispositivo"],
    )

    def is_available(self) -> tuple[bool, str]:
        system = platform.system().lower()
        if system in ("windows", "linux", "darwin"):
            return True, f"enumeracao USB via {system}"
        return False, f"Sistema nao suportado: {platform.system()}"

    def discover(self, context: dict[str, Any] | None = None) -> DiscoveryResult:
        result = DiscoveryResult(adapter_id="usb", started_at=utc_now())
        try:
            raw_items, err = list_usb_devices()
            if err:
                result.errors.append(err)
            for item in raw_items:
                addr = f"usb:{item['vid']}:{item['pid']}:{item.get('serial') or ''}"
                dev = Device(
                    name=item.get("product") or item.get("name") or f"USB {item['vid']}:{item['pid']}",
                    manufacturer=item.get("manufacturer", ""),
                    model=item.get("product", ""),
                    serial_number=item.get("serial", ""),
                    address=addr,
                    connection_type="usb",
                    protocols=["usb"],
                    status="online",
                    extra={
                        "vid": item.get("vid", ""),
                        "pid": item.get("pid", ""),
                        "device_class": item.get("device_class", ""),
                        "driver": item.get("driver", ""),
                        "pnp_id": item.get("pnp_id", ""),
                    },
                )
                identify_device(dev, usb_info=item)
                result.items.append(dev)
            result.stats = {"count": len(result.items)}
        except Exception as exc:
            result.errors.append(f"Falha na descoberta USB: {exc}")
        result.finished_at = utc_now()
        return result
