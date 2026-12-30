"""Leitura de parametros configuraveis de equipamentos Bluetooth."""

from __future__ import annotations

from typing import Any

from ..ble.connection import BleConnectionManager
from ..ble.operations import read_characteristic
from ..inventory.device_registry import DeviceRegistry
from ..security.permissions import PermissionLevel, PermissionManager


class ConfigReader:
    """Identifica e consulta parametros configuraveis suportados pelo equipamento."""

    def __init__(
        self,
        *,
        registry: DeviceRegistry,
        permissions: PermissionManager,
        ble_connections: BleConnectionManager,
    ) -> None:
        self.registry = registry
        self.permissions = permissions
        self.ble_connections = ble_connections

    def list_configurable_parameters(self, device_id: str) -> list[dict[str, Any]]:
        dev = self.registry.get(device_id)
        if not dev:
            return []
        params: list[dict[str, Any]] = []
        for ch in dev.get("characteristics") or []:
            props = {str(p).lower() for p in (ch.get("properties") or [])}
            if "write" in props or "write-without-response" in props:
                params.append(
                    {
                        "parameter": ch.get("name") or ch.get("uuid"),
                        "characteristic_uuid": ch.get("uuid"),
                        "service_uuid": ch.get("service_uuid"),
                        "current_value": ch.get("value"),
                        "data_type": ch.get("data_type", "bytes"),
                        "unit": ch.get("unit", ""),
                        "write_methods": [p for p in ("write", "write-without-response") if p in props],
                        "readable": "read" in props,
                        "documented": ch.get("interpretation_source") != "uninterpreted_raw",
                    }
                )
        # Parametros documentados extras em metadata (ex.: SPP)
        for p in (dev.get("metadata") or {}).get("documented_parameters") or []:
            params.append(dict(p))
        return params

    async def read_parameter(
        self,
        device_id: str,
        characteristic_uuid: str,
        *,
        client_factory: Any = None,
    ) -> dict[str, Any]:
        dev = self.registry.get(device_id)
        addr = dev["address"] if dev else device_id.strip().upper()
        self.permissions.require(addr, PermissionLevel.READ, operation="read_parameter")
        client = await self.ble_connections.connect(addr, client_factory=client_factory)
        return await read_characteristic(client, characteristic_uuid)
