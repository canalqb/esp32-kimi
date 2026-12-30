"""Descoberta assincrona de dispositivos Bluetooth Low Energy (BLE) via Bleak."""

from __future__ import annotations

from typing import Any

try:
    from bleak import BleakScanner
    BLEAK_AVAILABLE = True
except Exception:  # pragma: no cover
    BleakScanner = None  # type: ignore[assignment]
    BLEAK_AVAILABLE = False


async def scan_ble_devices(timeout: float = 5.0) -> list[dict[str, Any]]:
    """Escaneia anuncios BLE proximos sem estabelecer conexao."""
    if not BLEAK_AVAILABLE or BleakScanner is None:
        return []
    discovered = await BleakScanner.discover(timeout=timeout, return_adv=True)
    items: list[dict[str, Any]] = []
    for addr, (dev, adv) in discovered.items():
        mfg_raw = getattr(adv, "manufacturer_data", None) or {}
        company_ids: list[int] = []
        mfg_hex: dict[str, str] = {}
        for cid, payload in mfg_raw.items():
            try:
                company_ids.append(int(cid))
            except Exception:
                pass
            mfg_hex[str(cid)] = bytes(payload).hex()
        svc_data_raw = getattr(adv, "service_data", None) or {}
        svc_data = {str(k): bytes(v).hex() for k, v in svc_data_raw.items()}
        items.append(
            {
                "address": str(getattr(dev, "address", addr)).upper(),
                "name": str(getattr(dev, "name", "") or getattr(adv, "local_name", "") or ""),
                "bt_type": "ble",
                "rssi": getattr(adv, "rssi", None),
                "tx_power": getattr(adv, "tx_power", None),
                "company_ids": company_ids,
                "manufacturer_data": mfg_hex,
                "service_uuids": [str(u).lower() for u in (getattr(adv, "service_uuids", None) or [])],
                "service_data": svc_data,
                "connectable": True,
                "paired": False,
                "connected": False,
                "advertised_only": True,
                "source": "bleak",
            }
        )
    return items
