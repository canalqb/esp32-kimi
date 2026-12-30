"""Reutilizacao dos agentes locais existentes (network-local-agent e bt-local-agent).

Carrega os modulos de ``ferramentas/`` via ``importlib`` sem duplicar codigo e
sem executar o servidor HTTP deles (ambos usam ``if __name__ == "__main__"``).
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from typing import Any

from ..config import PROJECT_ROOT

_NET_CACHE: Any = None
_NET_LOADED = False
_BT_CACHE: Any = None
_BT_LOADED = False


def _load_module(name: str, filename: str) -> Any:
    path = PROJECT_ROOT / "ferramentas" / filename
    if not path.is_file():
        return None
    try:
        spec = importlib.util.spec_from_file_location(name, str(path))
        if spec is None or spec.loader is None:
            return None
        module = importlib.util.module_from_spec(spec)
        sys.modules.setdefault(name, module)
        spec.loader.exec_module(module)
        return module
    except Exception:
        return None


def load_network_agent() -> Any:
    global _NET_CACHE, _NET_LOADED
    if not _NET_LOADED:
        _NET_CACHE = _load_module("legacy_network_local_agent", "network-local-agent.py")
        _NET_LOADED = True
    return _NET_CACHE


def load_bt_agent() -> Any:
    global _BT_CACHE, _BT_LOADED
    if not _BT_LOADED:
        _BT_CACHE = _load_module("legacy_bt_local_agent", "bt-local-agent.py")
        _BT_LOADED = True
    return _BT_CACHE


def legacy_status() -> dict[str, Any]:
    net = load_network_agent()
    bt = load_bt_agent()
    return {
        "network_agent_loaded": net is not None,
        "bt_agent_loaded": bt is not None,
        "network_agent_version": getattr(net, "VERSION", "") if net else "",
        "bt_agent_version": getattr(bt, "VERSION", "") if bt else "",
    }
