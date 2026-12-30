"""Descoberta Bluetooth/BLE (anuncios, dispositivos conhecidos e GATT read-only)."""

from __future__ import annotations

import asyncio
import threading
from typing import Any

from ..identification import identify_device
from ..models import Device, DiscoveryResult, utc_now
from ..oui import normalize_mac
from .base import AdapterMetadata, DiscoveryAdapter
from .legacy import load_bt_agent

try:
    import bleak  # noqa: F401
    BLEAK_AVAILABLE = True
except Exception:  # pragma: no cover
    BLEAK_AVAILABLE = False

try:
    from bluetooth import BluetoothManager
    BT_MODULE_AVAILABLE = True
except Exception:  # pragma: no cover
    BluetoothManager = None  # type: ignore[assignment]
    BT_MODULE_AVAILABLE = False


def _run_coro(coro: Any) -> Any:
    """Executa corrotina mesmo se houver event loop ativo na thread atual."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)
    outcome: dict[str, Any] = {}

    def runner() -> None:
        try:
            outcome["value"] = asyncio.run(coro)
        except Exception as exc:
            outcome["error"] = exc

    thread = threading.Thread(target=runner, daemon=True)
    thread.start()
    thread.join()
    if "error" in outcome:
        raise outcome["error"]
    return outcome.get("value")


class BluetoothDiscoveryAdapter(DiscoveryAdapter):
    metadata = AdapterMetadata(
        id="bluetooth",
        name="Bluetooth / BLE",
        description="Escaneia anuncios BLE, lista dispositivos Bluetooth conhecidos/pareados e le GATT (somente leitura).",
        category="discovery",
        library="bleak + bt-local-agent.py + PowerShell Get-PnpDevice (Windows)",
        dependencies=["bleak"],
        compatible_interfaces=["bluetooth"],
        supports_discovery=True,
        supports_read=True,
        supports_write=False,
        auth_modes=["none (anuncios)", "pareamento autorizado (manual)"],
        permissions="somente leitura; nao forca desconexao nem intercepta trafego",
        limitations=[
            "Anuncio BLE nao comprova conexao real; GATT so e lido quando solicitado explicitamente",
            "Bluetooth Classico no Windows lista apenas dispositivos conhecidos/pareados via PnP",
            "Requer adaptador Bluetooth e permissao do SO",
        ],
    )

    def is_available(self) -> tuple[bool, str]:
        legacy = load_bt_agent()
        if BLEAK_AVAILABLE:
            return True, "bleak disponivel" + (" + bt-local-agent.py" if legacy else "")
        if legacy is None and BT_MODULE_AVAILABLE and BluetoothManager is not None:
            try:
                mgr = BluetoothManager()
                disc = _run_coro(mgr.discover(timeout=timeout, include_registered=False))
                for d in disc.get("devices") or []:
                    meta = d.get("metadata") or {}
                    ctype = "ble" if d.get("bt_type") == "ble" else "bluetooth"
                    dev = Device(
                        name=d.get("name") or f"BT {d.get('address')}",
                        mac=d.get("address", "") if ":" in str(d.get("address", "")) else "",
                        address=str(d.get("address") or ""),
                        connection_type=ctype,
                        protocols=[ctype] + list(d.get("profiles") or []),
                        status="online",
                        extra={
                            "rssi": d.get("rssi"),
                            "paired": d.get("paired", False),
                            "service_uuids": meta.get("service_uuids") or [],
                            "serial_port": meta.get("serial_port", ""),
                            "advertised_only": bool(meta.get("advertised_only", False)),
                            "source": "bluetooth_module",
                        },
                    )
                    identify_device(
                        dev,
                        bt_info={
                            "name": dev.name,
                            "company_ids": meta.get("company_ids") or [],
                            "service_uuids": meta.get("service_uuids") or [],
                            "connection_type": ctype,
                        },
                    )
                    result.items.append(dev)
                result.stats = dict(disc.get("stats") or {"count": len(result.items)})
                result.finished_at = utc_now()
                return result
            except Exception as exc:
                result.errors.append(f"Modulo bluetooth falhou: {exc}")

        if legacy is not None:
            return True, "bt-local-agent.py (limitado sem bleak)"
        return False, "bleak nao instalado e bt-local-agent.py indisponivel"

    def discover(self, context: dict[str, Any] | None = None) -> DiscoveryResult:
        ctx = context or {}
        result = DiscoveryResult(adapter_id="bluetooth", started_at=utc_now())
        legacy = load_bt_agent()
        timeout = float(ctx.get("timeout", 6.0))
        ble_items: list[dict[str, Any]] = []
        known_items: list[dict[str, Any]] = []

        if legacy is None and BT_MODULE_AVAILABLE and BluetoothManager is not None:
            try:
                mgr = BluetoothManager()
                disc = _run_coro(mgr.discover(timeout=timeout, include_registered=False))
                for d in disc.get("devices") or []:
                    meta = d.get("metadata") or {}
                    ctype = "ble" if d.get("bt_type") == "ble" else "bluetooth"
                    dev = Device(
                        name=d.get("name") or f"BT {d.get('address')}",
                        mac=d.get("address", "") if ":" in str(d.get("address", "")) else "",
                        address=str(d.get("address") or ""),
                        connection_type=ctype,
                        protocols=[ctype] + list(d.get("profiles") or []),
                        status="online",
                        extra={
                            "rssi": d.get("rssi"),
                            "paired": d.get("paired", False),
                            "service_uuids": meta.get("service_uuids") or [],
                            "serial_port": meta.get("serial_port", ""),
                            "advertised_only": bool(meta.get("advertised_only", False)),
                            "source": "bluetooth_module",
                        },
                    )
                    identify_device(
                        dev,
                        bt_info={
                            "name": dev.name,
                            "company_ids": meta.get("company_ids") or [],
                            "service_uuids": meta.get("service_uuids") or [],
                            "connection_type": ctype,
                        },
                    )
                    result.items.append(dev)
                result.stats = dict(disc.get("stats") or {"count": len(result.items)})
                result.finished_at = utc_now()
                return result
            except Exception as exc:
                result.errors.append(f"Modulo bluetooth falhou: {exc}")

        if legacy is not None:
            if BLEAK_AVAILABLE and hasattr(legacy, "_ble_scan"):
                try:
                    ble_items = _run_coro(legacy._ble_scan(timeout)) or []
                except Exception as exc:
                    result.errors.append(f"Scan BLE falhou: {exc}")
            elif not BLEAK_AVAILABLE:
                result.limitations.append("bleak nao instalado: scan BLE ativo indisponivel")
            if hasattr(legacy, "_windows_known_bluetooth"):
                try:
                    known_items = legacy._windows_known_bluetooth() or []
                except Exception as exc:
                    result.limitations.append(f"Bluetooth conhecido indisponivel: {exc}")
        else:
            result.errors.append("bt-local-agent.py nao encontrado")

        seen: set[str] = set()
        for item in ble_items:
            addr = normalize_mac(str(item.get("address") or "")) or str(item.get("address") or "")
            if not addr:
                continue
            seen.add(addr)
            mfg_data = item.get("manufacturer_data") or {}
            company_ids: list[int] = []
            for key in mfg_data.keys():
                try:
                    company_ids.append(int(str(key)))
                except Exception:
                    pass
            name = str(item.get("name") or item.get("local_name") or "")
            dev = Device(
                name=name or f"BLE {addr}",
                mac=addr if ":" in addr else "",
                address=addr,
                connection_type="ble",
                protocols=["ble"],
                status="online",
                extra={
                    "rssi": item.get("rssi"),
                    "tx_power": item.get("tx_power"),
                    "manufacturer_data": mfg_data,
                    "company_ids": company_ids,
                    "service_uuids": item.get("service_uuids") or [],
                    "service_data": item.get("service_data") or {},
                    "source": item.get("source", "bleak"),
                    "advertised_only": True,
                },
            )
            identify_device(dev, bt_info={"name": name, "company_ids": company_ids, "service_uuids": item.get("service_uuids") or [], "connection_type": "ble"})
            result.items.append(dev)

        for item in known_items:
            addr = normalize_mac(str(item.get("address") or "")) or str(item.get("address") or "")
            if not addr or addr in seen:
                continue
            seen.add(addr)
            ctype = "ble" if str(item.get("type", "")).lower() == "ble" else "bluetooth"
            name = str(item.get("name") or f"BT {addr}")
            dev = Device(
                name=name,
                mac=addr if ":" in addr else "",
                address=addr,
                connection_type=ctype,
                protocols=[ctype],
                status="online",
                extra={
                    "paired": bool(item.get("paired")),
                    "source": item.get("source", "windows_pnp"),
                    "note": item.get("note", ""),
                    "advertised_only": False,
                },
            )
            identify_device(dev, bt_info={"name": name, "connection_type": ctype})
            result.items.append(dev)

        # GATT read-only opcional para endereco especifico
        gatt_addr = str(ctx.get("gatt_address") or "").strip()
        if gatt_addr and legacy is not None and BLEAK_AVAILABLE and hasattr(legacy, "_ble_device"):
            try:
                gatt = _run_coro(legacy._ble_device(gatt_addr))
                dev = Device(
                    name=f"BLE {gatt_addr}",
                    mac=normalize_mac(gatt_addr),
                    address=normalize_mac(gatt_addr),
                    connection_type="ble",
                    protocols=["ble", "gatt"],
                    status="online",
                    extra={"gatt": gatt, "advertised_only": False},
                )
                identify_device(dev, bt_info={"name": dev.name, "connection_type": "ble"})
                result.items.append(dev)
            except Exception as exc:
                result.errors.append(f"Leitura GATT {gatt_addr} falhou: {exc}")

        result.limitations.append(
            "Anuncios BLE sao distinguidos de conexao real (advertised_only=true); GATT somente sob solicitacao."
        )
        result.stats = {
            "ble_advertised": len(ble_items),
            "known_bluetooth": len(known_items),
            "count": len(result.items),
        }
        result.finished_at = utc_now()
        return result
