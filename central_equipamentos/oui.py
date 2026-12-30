"""Resolucao de fabricante por OUI/MAC com reutilizacao do agente de rede.

Carrega a tabela OUI existente em ``ferramentas/network-local-agent.py`` via
``importlib`` (sem duplicar codigo) e complementa com prefixos de impressoras,
virtualizacao e equipamentos industriais. Tambem aceita ``data/oui.csv`` ou
``ferramentas/oui.csv`` no formato ``PREFIXO,Fabricante``.
"""

from __future__ import annotations

import csv
import importlib.util
import re
import sys
from pathlib import Path
from typing import Any

from .config import DATA_DIR, PROJECT_ROOT

EXTRA_OUIS: dict[str, str] = {
    # Impressoras e multifuncionais
    "00:07:4D": "Zebra Technologies",
    "00:15:70": "Zebra Technologies",
    "00:1D:BB": "Zebra Technologies",
    "00:22:58": "Zebra Technologies",
    "AC:3F:A4": "Zebra Technologies",
    "00:04:00": "Lexmark",
    "00:21:B7": "Lexmark",
    "00:24:04": "Lexmark",
    "00:25:7E": "Lexmark",
    "00:00:AA": "Xerox",
    "00:15:99": "Xerox",
    "9C:93:4E": "Xerox",
    "00:00:85": "Canon",
    "00:17:A4": "Canon",
    "00:1E:8F": "Canon",
    "00:80:77": "Brother",
    "00:1B:A9": "Brother",
    "00:00:48": "Epson",
    "00:26:AB": "Epson",
    "00:00:74": "Ricoh",
    "00:14:8C": "Ricoh",
    # Virtualizacao e servidores
    "00:50:56": "VMware",
    "00:0C:29": "VMware",
    "00:05:69": "VMware",
    "08:00:27": "VirtualBox",
    "00:15:5D": "Microsoft (Hyper-V)",
    # Redes e servidores
    "00:1A:A1": "Cisco",
    "00:1E:13": "Cisco",
    "00:1B:0C": "Cisco",
    "00:1C:0E": "Cisco",
    "00:25:45": "Cisco",
    "00:14:22": "Dell",
    "00:1E:C9": "Dell",
    "B8:2A:72": "Dell",
    "00:1F:29": "HP",
    "3C:D9:2B": "HP",
    "94:57:A5": "Aruba/HPE",
    "00:0C:42": "MikroTik",
    "6C:3B:6B": "MikroTik",
    "D4:CA:6D": "MikroTik",
    "24:A4:3C": "Ubiquiti",
    "78:8A:20": "Ubiquiti",
    "F0:9F:C2": "Ubiquiti",
    "50:C7:BF": "TP-Link",
    "EC:08:6B": "TP-Link",
    "00:1E:58": "D-Link",
    "00:09:AB": "Netgear",
    "20:4E:7F": "Netgear",
    "00:13:49": "Zyxel",
    "00:18:82": "Huawei",
    "00:E0:FC": "Huawei",
    "00:1C:10": "Cisco",
    # IoT / embarcados
    "24:0A:C4": "Espressif",
    "30:AE:A4": "Espressif",
    "64:E8:33": "Espressif",
    "B8:27:EB": "Raspberry Pi",
    "DC:A6:32": "Raspberry Pi",
    "E4:5F:01": "Raspberry Pi",
    "00:E0:4C": "Realtek",
    "00:1B:21": "Intel",
    "3C:97:0E": "Intel",
    "A0:36:9F": "Intel",
    "00:1C:B3": "Apple",
    "F0:18:98": "Apple",
    "A4:83:E7": "Apple",
}

_OUI_CACHE: dict[str, str] | None = None
_LEGACY_MODULE: Any = None


def _load_legacy_network_agent() -> Any:
    global _LEGACY_MODULE
    if _LEGACY_MODULE is not None:
        return _LEGACY_MODULE
    path = PROJECT_ROOT / "ferramentas" / "network-local-agent.py"
    if not path.is_file():
        return None
    try:
        spec = importlib.util.spec_from_file_location("legacy_network_local_agent", str(path))
        if spec is None or spec.loader is None:
            return None
        module = importlib.util.module_from_spec(spec)
        sys.modules.setdefault("legacy_network_local_agent", module)
        spec.loader.exec_module(module)
        _LEGACY_MODULE = module
        return module
    except Exception:
        return None


def normalize_mac(mac: str) -> str:
    """Normaliza MAC para formato AA:BB:CC:DD:EE:FF (maiusculo)."""
    if not mac:
        return ""
    hex_only = re.sub(r"[^0-9A-Fa-f]", "", str(mac)).upper()
    if len(hex_only) != 12:
        return str(mac).strip().upper().replace("-", ":")
    return ":".join(hex_only[i : i + 2] for i in range(0, 12, 2))


def mac_prefix(mac: str) -> str:
    norm = normalize_mac(mac)
    parts = norm.split(":")
    if len(parts) >= 3 and all(len(p) == 2 for p in parts[:3]):
        return ":".join(parts[:3]).upper()
    return ""


def is_random_mac(mac: str) -> bool:
    """Detecta MAC localmente administrado (possivel aleatorizacao)."""
    norm = normalize_mac(mac)
    if len(norm) < 2:
        return False
    try:
        first_octet = int(norm[:2], 16)
    except ValueError:
        return False
    return bool(first_octet & 0x02)


def is_multicast_mac(mac: str) -> bool:
    norm = normalize_mac(mac)
    if len(norm) < 2:
        return False
    try:
        return bool(int(norm[:2], 16) & 0x01)
    except ValueError:
        return False


def _load_oui_csv() -> dict[str, str]:
    mapping: dict[str, str] = {}
    candidates = [
        DATA_DIR / "oui.csv",
        PROJECT_ROOT / "ferramentas" / "oui.csv",
        PROJECT_ROOT / "ferramentas" / "oui.txt",
    ]
    for path in candidates:
        if not path.is_file():
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except Exception:
            continue
        for line in text.splitlines():
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = re.split(r"[\t,;]", line, maxsplit=1)
            if len(parts) < 2:
                continue
            prefix = mac_prefix(parts[0])
            if prefix:
                mapping[prefix] = parts[1].strip()
    return mapping


def _build_cache() -> dict[str, str]:
    mapping: dict[str, str] = {}
    legacy = _load_legacy_network_agent()
    if legacy is not None:
        raw = getattr(legacy, "OUIS", {}) or {}
        for prefix, vendor in raw.items():
            key = mac_prefix(prefix)
            if key and vendor:
                mapping[key] = str(vendor)
        try:
            extra = legacy._load_oui_file()
            if isinstance(extra, dict):
                for prefix, vendor in extra.items():
                    key = mac_prefix(prefix)
                    if key and vendor:
                        mapping[key] = str(vendor)
        except Exception:
            pass
    mapping.update(EXTRA_OUIS)
    mapping.update(_load_oui_csv())
    return mapping


def lookup_vendor(mac: str) -> tuple[str, str]:
    """Retorna (fabricante, fonte). Fonte: oui, oui_local ou random_mac."""
    global _OUI_CACHE
    if not mac:
        return "", ""
    if _OUI_CACHE is None:
        _OUI_CACHE = _build_cache()
    prefix = mac_prefix(mac)
    if prefix and prefix in _OUI_CACHE:
        return _OUI_CACHE[prefix], "oui"
    if is_random_mac(mac):
        return "", "random_mac"
    return "", ""


def reload_oui_cache() -> None:
    global _OUI_CACHE
    _OUI_CACHE = None
