"""Descoberta unificada Bluetooth (BLE + Classic + Pareados + Cadastrados)."""

from __future__ import annotations

import asyncio
from typing import Any

from ..classic.port_manager import list_bluetooth_serial_ports
from ..identification.device_classifier import classify_device
from ..identification.manufacturer import identify_manufacturer
from ..inventory.device_registry import DeviceRegistry
from ..security.audit_log import AuditLog
from .ble_scanner import BLEAK_AVAILABLE, scan_ble_devices
from .classic_scanner import detect_bluetooth_adapters, scan_classic_and_paired


class DeviceDiscovery:
    """Coordena varredura BLE, Classic, pareados e atualizacao do inventario."""

    def __init__(self, registry: DeviceRegistry, audit_log: AuditLog | None = None) -> None:
        self.registry = registry
        self.audit_log = audit_log

    async def discover(
        self,
        *,
        timeout: float = 5.0,
        include_ble: bool = True,
        include_classic: bool = True,
        include_registered: bool = True,
    ) -> dict[str, Any]:
        adapters = await asyncio.to_thread(detect_bluetooth_adapters)
        serial_ports = await asyncio.to_thread(list_bluetooth_serial_ports)
        serial_by_addr = {p["bluetooth_address"]: p for p in serial_ports if p.get("bluetooth_address")}

        ble_items: list[dict[str, Any]] = []
        classic_items: list[dict[str, Any]] = []
        errors: list[str] = []

        if include_ble:
            if BLEAK_AVAILABLE:
                try:
                    ble_items = await scan_ble_devices(timeout=timeout)
                except Exception as exc:
                    errors.append(f"BLE scan falhou: {exc}")
            else:
                errors.append("bleak nao instalado: varredura BLE indisponivel")

        if include_classic:
            try:
                classic_items = await asyncio.to_thread(scan_classic_and_paired)
            except Exception as exc:
                errors.append(f"Classic/PnP scan falhou: {exc}")

        merged: dict[str, dict[str, Any]] = {}
        for item in ble_items + classic_items:
            addr = item["address"].upper()
            prev = merged.get(addr)
            if prev:
                bt_type = "dual_mode" if prev["bt_type"] != item["bt_type"] else prev["bt_type"]
                merged[addr] = {
                    **prev,
                    **{k: v for k, v in item.items() if v not in (None, "", [], {})},
                    "bt_type": bt_type,
                    "paired": prev.get("paired") or item.get("paired", False),
                    "connected": prev.get("connected") or item.get("connected", False),
                    "service_uuids": sorted(set((prev.get("service_uuids") or []) + (item.get("service_uuids") or []))),
                    "company_ids": sorted(set((prev.get("company_ids") or []) + (item.get("company_ids") or []))),
                }
            else:
                merged[addr] = dict(item)

        saved: list[dict[str, Any]] = []
        for addr, raw in merged.items():
            mfg, mfg_ev = identify_manufacturer(
                company_ids=raw.get("company_ids"),
                address=addr,
                pnp_vendor_id=str(raw.get("pnp_info") or ""),
            )
            port_info = serial_by_addr.get(addr)
            cls = classify_device(
                service_uuids=raw.get("service_uuids"),
                manufacturer=mfg,
                bt_type=raw.get("bt_type", "unknown"),
                name=raw.get("name", ""),
                pnp_info=str(raw.get("pnp_info") or ""),
                has_serial_port=bool(port_info),
            )
            rec = self.registry.upsert(
                {
                    "address": addr,
                    "name": raw.get("name") or f"BT {addr}",
                    "manufacturer": mfg,
                    "category": cls["category"],
                    "bt_type": raw.get("bt_type", "unknown"),
                    "paired": bool(raw.get("paired")),
                    "connected": bool(raw.get("connected")),
                    "connectable": bool(raw.get("connectable", True)),
                    "rssi": raw.get("rssi"),
                    "profiles": cls["profiles"],
                    "metadata": {
                        "manufacturer_evidence": mfg_ev,
                        "classification_evidences": cls["evidences"],
                        "classification_confidence": cls["confidence"],
                        "name_hint": cls["name_hint"],
                        "service_uuids": raw.get("service_uuids") or [],
                        "company_ids": raw.get("company_ids") or [],
                        "manufacturer_data": raw.get("manufacturer_data") or {},
                        "serial_port": port_info["port"] if port_info else "",
                        "advertised_only": bool(raw.get("advertised_only", False)),
                        "source": raw.get("source", ""),
                    },
                }
            )
            saved.append(rec)

        if include_registered:
            seen_addrs = {d["address"] for d in saved}
            for existing in self.registry.list_devices():
                if existing["address"] not in seen_addrs:
                    saved.append(existing)

        if self.audit_log:
            self.audit_log.record(
                "BROADCAST",
                "discover",
                permission_level="DISCOVERY",
                status="ok" if not errors else "partial",
                details={
                    "adapters": len(adapters),
                    "ble_count": len(ble_items),
                    "classic_count": len(classic_items),
                    "serial_ports": len(serial_ports),
                    "errors": errors,
                },
            )

        return {
            "adapters": adapters,
            "serial_ports": serial_ports,
            "devices": saved,
            "stats": {
                "ble_advertised": len(ble_items),
                "classic_or_paired": len(classic_items),
                "serial_ports": len(serial_ports),
                "total_inventory": len(saved),
            },
            "errors": errors,
        }
