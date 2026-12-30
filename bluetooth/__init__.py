"""Modulo independente de descoberta, leitura, monitoramento e configuracao Bluetooth.

Contempla BLE GATT, Bluetooth Classic SPP, protocolos modulares, controle de permissoes
em 5 niveis, inventario SQLite, gateway REST/MQTT/SNMP e diagnostico.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from .ble.connection import BleConnectionManager
from .ble.notifications import BleNotificationManager
from .configuration.config_reader import ConfigReader
from .configuration.config_writer import ConfigWriter
from .configuration.rollback import ConfigRollbackManager
from .data.decoder import DataDecoder
from .data.reader import BluetoothDataReader
from .diagnostics.connection_test import run_environment_audit, test_ble_connection
from .diagnostics.protocol_test import test_protocol_samples
from .discovery.device_discovery import DeviceDiscovery
from .gateway.mqtt_gateway import BluetoothMqttGateway
from .gateway.snmp_bridge import BluetoothSnmpBridge
from .inventory.device_registry import DeviceRegistry
from .inventory.history import HistoryStore
from .monitor import BluetoothMonitor
from .protocols.protocol_registry import ProtocolRegistry
from .security.audit_log import AuditLog
from .security.credentials import CredentialStore
from .security.permissions import PermissionLevel, PermissionManager


class BluetoothManager:
    """Fachada unificada de todos os 12 modulos Bluetooth para o agente principal."""

    def __init__(
        self,
        *,
        db_path: Path | str | None = None,
        default_permission: PermissionLevel = PermissionLevel.READ,
    ) -> None:
        base_dir = Path(db_path).parent if db_path else Path(__file__).resolve().parent / "data"
        resolved_db = Path(db_path) if db_path else base_dir / "bluetooth.db"

        self.permissions = PermissionManager(default_level=default_permission)
        self.credentials = CredentialStore(base_dir / "credentials.json")
        self.audit_log = AuditLog(resolved_db)
        self.registry = DeviceRegistry(resolved_db)
        self.history = HistoryStore(resolved_db)
        self.protocols = ProtocolRegistry()
        self.decoder = DataDecoder(self.protocols)
        self.ble_connections = BleConnectionManager()
        self.ble_notifications = BleNotificationManager()
        self.discovery = DeviceDiscovery(self.registry, self.audit_log)
        self.reader = BluetoothDataReader(
            registry=self.registry,
            history=self.history,
            permissions=self.permissions,
            audit_log=self.audit_log,
            ble_connections=self.ble_connections,
            decoder=self.decoder,
        )
        self.config_reader = ConfigReader(
            registry=self.registry,
            permissions=self.permissions,
            ble_connections=self.ble_connections,
        )
        self.config_writer = ConfigWriter(
            registry=self.registry,
            history=self.history,
            permissions=self.permissions,
            audit_log=self.audit_log,
            ble_connections=self.ble_connections,
        )
        self.rollback = ConfigRollbackManager(history=self.history, writer=self.config_writer)
        self.mqtt = BluetoothMqttGateway()
        self.snmp_bridge = BluetoothSnmpBridge(base_dir / "snmp_bridge")
        self.monitor = BluetoothMonitor(
            reader=self.reader,
            history=self.history,
            permissions=self.permissions,
            on_telemetry=self._on_monitor_telemetry,
        )

    def _on_monitor_telemetry(self, reading: dict[str, Any]) -> None:
        addr = (reading.get("device") or {}).get("address") or ""
        data = reading.get("data") or {}
        if addr and data:
            self.snmp_bridge.write_snapshot(addr, data)

    async def audit_environment(self) -> dict[str, Any]:
        return await run_environment_audit()

    async def discover(
        self,
        *,
        timeout: float = 5.0,
        include_ble: bool = True,
        include_classic: bool = True,
        include_registered: bool = True,
    ) -> dict[str, Any]:
        return await self.discovery.discover(
            timeout=timeout,
            include_ble=include_ble,
            include_classic=include_classic,
            include_registered=include_registered,
        )

    async def test_connection(self, address: str) -> dict[str, Any]:
        return await test_ble_connection(address, self.ble_connections)

    async def diagnostics(self) -> dict[str, Any]:
        env = await run_environment_audit()
        return {
            "environment": env,
            "protocols": test_protocol_samples(self.protocols),
            "permissions": self.permissions.summary(),
            "active_monitors": self.monitor.status(),
            "active_notifications": self.ble_notifications.active_subscriptions(),
            "recent_events": self.history.list_events(limit=20),
            "recent_audit": self.audit_log.list_entries(limit=20),
        }


__all__ = ["BluetoothManager", "PermissionLevel"]
