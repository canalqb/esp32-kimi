"""Diagnostico de adaptadores e testes de conexao Bluetooth."""

from __future__ import annotations

import asyncio
import platform
import time
from typing import Any

from ..ble.connection import BLEAK_AVAILABLE, BleConnectionManager
from ..classic.port_manager import PYSERIAL_AVAILABLE, list_bluetooth_serial_ports
from ..discovery.classic_scanner import detect_bluetooth_adapters


async def run_environment_audit() -> dict[str, Any]:
    """Audita adaptadores Bluetooth reais, bibliotecas e portas COM/RFCOMM."""
    adapters = await asyncio.to_thread(detect_bluetooth_adapters)
    ports = await asyncio.to_thread(list_bluetooth_serial_ports)
    return {
        "platform": platform.system(),
        "platform_release": platform.release(),
        "libraries": {
            "bleak": BLEAK_AVAILABLE,
            "pyserial": PYSERIAL_AVAILABLE,
        },
        "adapters": adapters,
        "bluetooth_serial_ports": ports,
        "ready": bool(adapters) and (BLEAK_AVAILABLE or PYSERIAL_AVAILABLE),
    }


async def test_ble_connection(
    address: str,
    ble_connections: BleConnectionManager,
    *,
    client_factory: Any = None,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    try:
        client = await ble_connections.connect(address, client_factory=client_factory)
        mtu = getattr(client, "mtu_size", 23)
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
        return {
            "address": address.strip().upper(),
            "ok": True,
            "connected": bool(getattr(client, "is_connected", True)),
            "mtu_size": mtu,
            "latency_ms": elapsed_ms,
        }
    except Exception as exc:
        elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
        return {
            "address": address.strip().upper(),
            "ok": False,
            "connected": False,
            "error": str(exc),
            "latency_ms": elapsed_ms,
        }
