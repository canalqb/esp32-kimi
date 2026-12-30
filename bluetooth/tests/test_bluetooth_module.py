"""Suite de testes do modulo Bluetooth (simulacoes + auditoria real de ambiente)."""

from __future__ import annotations

import asyncio
import struct
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace

from fastapi.testclient import TestClient

from bluetooth import BluetoothManager, PermissionLevel
from bluetooth.ble.operations import chunk_for_mtu
from bluetooth.classic.serial_connection import BluetoothSerialConnection, SerialConfig
from bluetooth.classic.stream_handler import StreamFrameHandler, can_send_at_commands, crc16_modbus
from bluetooth.gateway.rest_api import create_standalone_app
from bluetooth.identification.device_classifier import classify_device
from bluetooth.identification.manufacturer import identify_manufacturer
from bluetooth.identification.protocol_detector import detect_protocol_profile
from bluetooth.security.permissions import PermissionDeniedError


class FakeBleClient:
    """Simula um equipamento BLE GATT com Device Info, Battery, Environmental e parametro gravavel."""

    def __init__(self, address: str, disconnected_callback=None, timeout: float = 10.0) -> None:
        self.address = address
        self.is_connected = False
        self.mtu_size = 23
        self._store: dict[str, bytearray] = {
            "00002a00-0000-1000-8000-00805f9b34fb": bytearray(b"Sensor-ESP32-Lab"),
            "00002a29-0000-1000-8000-00805f9b34fb": bytearray(b"Espressif Inc."),
            "00002a24-0000-1000-8000-00805f9b34fb": bytearray(b"ESP32-S3-N4R2"),
            "00002a26-0000-1000-8000-00805f9b34fb": bytearray(b"0.8.123"),
            "00002a19-0000-1000-8000-00805f9b34fb": bytearray([87]),
            "00002a6e-0000-1000-8000-00805f9b34fb": bytearray(struct.pack("<h", 2850)),  # 28.50 C
            "6e400002-b5a3-f393-e0a9-e50e24dcca9e": bytearray(b"30"),  # intervalo gravavel
        }
        self._notify_cbs: dict[str, object] = {}
        self.services = [
            SimpleNamespace(
                uuid="00001800-0000-1000-8000-00805f9b34fb",
                primary=True,
                characteristics=[
                    SimpleNamespace(uuid="00002a00-0000-1000-8000-00805f9b34fb", properties=["read"], descriptors=[]),
                ],
            ),
            SimpleNamespace(
                uuid="0000180a-0000-1000-8000-00805f9b34fb",
                primary=True,
                characteristics=[
                    SimpleNamespace(uuid="00002a29-0000-1000-8000-00805f9b34fb", properties=["read"], descriptors=[]),
                    SimpleNamespace(uuid="00002a24-0000-1000-8000-00805f9b34fb", properties=["read"], descriptors=[]),
                    SimpleNamespace(uuid="00002a26-0000-1000-8000-00805f9b34fb", properties=["read"], descriptors=[]),
                ],
            ),
            SimpleNamespace(
                uuid="0000180f-0000-1000-8000-00805f9b34fb",
                primary=True,
                characteristics=[
                    SimpleNamespace(uuid="00002a19-0000-1000-8000-00805f9b34fb", properties=["read", "notify"], descriptors=[]),
                ],
            ),
            SimpleNamespace(
                uuid="0000181a-0000-1000-8000-00805f9b34fb",
                primary=True,
                characteristics=[
                    SimpleNamespace(uuid="00002a6e-0000-1000-8000-00805f9b34fb", properties=["read", "notify"], descriptors=[]),
                ],
            ),
            SimpleNamespace(
                uuid="6e400001-b5a3-f393-e0a9-e50e24dcca9e",
                primary=True,
                characteristics=[
                    SimpleNamespace(uuid="6e400002-b5a3-f393-e0a9-e50e24dcca9e", properties=["read", "write"], descriptors=[]),
                ],
            ),
        ]

    async def connect(self) -> None:
        self.is_connected = True

    async def disconnect(self) -> None:
        self.is_connected = False

    async def read_gatt_char(self, uuid: str) -> bytearray:
        return bytearray(self._store[uuid.lower()])

    async def write_gatt_char(self, uuid: str, data: bytes, response: bool = True) -> None:
        self._store[uuid.lower()] = bytearray(data)

    async def start_notify(self, uuid: str, cb) -> None:
        self._notify_cbs[uuid.lower()] = cb
        cb(uuid, self._store[uuid.lower()])

    async def stop_notify(self, uuid: str) -> None:
        self._notify_cbs.pop(uuid.lower(), None)


class FakeSerialHandle:
    def __init__(self, **kwargs) -> None:
        self.is_open = True
        self.written: list[bytes] = []
        self._rx = [b'{"temp":27.3,"battery":91}\n', b"27.3,91,OK\n", b"\xaa\x55\x00\xff\n"]

    def write(self, data: bytes) -> int:
        self.written.append(data)
        return len(data)

    def flush(self) -> None:
        pass

    def read_until(self, delimiter: bytes = b"\n", size: int = 4096) -> bytes:
        return self._rx.pop(0) if self._rx else b""

    def close(self) -> None:
        self.is_open = False


class TestBluetoothModule(unittest.TestCase):
    def test_identification_and_classification(self):
        mfg, ev = identify_manufacturer(company_ids=[0x02E5], address="24:0A:C4:11:22:33")
        self.assertEqual(mfg, "Espressif Inc.")
        self.assertIn("0x02E5", ev)

        cls = classify_device(
            service_uuids=["0000181a-0000-1000-8000-00805f9b34fb"],
            manufacturer="Zebra Technologies",
            bt_type="ble",
            name="ZQ630",
        )
        self.assertEqual(cls["category"], "thermal_printer")
        self.assertIn("BLE_GATT", cls["profiles"])

        # Protocolo desconhecido nao tenta escrita exploratoria
        unk = detect_protocol_profile(bt_type="ble", services=[{"uuid": "12345678-0000-1000-8000-00805f9b34fb", "characteristics": []}])
        self.assertFalse(unk["interpreted"])
        self.assertEqual(unk["protocol_profile"], "uninterpreted")

    def test_ble_gatt_read_notifications_config_11_steps_and_rollback(self):
        with tempfile.TemporaryDirectory() as tmp:
            mgr = BluetoothManager(db_path=Path(tmp) / "bt.db")
            addr = "24:0A:C4:AA:BB:CC"
            fake = FakeBleClient(addr)
            factory = lambda a, **kw: fake

            # Inspecao GATT + normalizacao
            insp = asyncio.run(mgr.reader.inspect_ble_device(addr, read_readable=True, client_factory=factory))
            self.assertEqual(insp["device"]["manufacturer"], "Espressif Inc.")
            self.assertEqual(insp["device"]["model"], "ESP32-S3-N4R2")
            self.assertEqual(insp["reading"]["data"]["battery"], 87)
            self.assertEqual(insp["reading"]["data"]["temperature"], 28.5)

            # Notificacoes BLE
            received = []
            asyncio.run(mgr.ble_notifications.subscribe(fake, addr, "00002a19-0000-1000-8000-00805f9b34fb", received.append))
            self.assertEqual(len(received), 1)
            self.assertEqual(received[0]["value"], 87)
            self.assertEqual(received[0]["delivery_mode"], "notification")

            # Configuracao: sem autorizacao retorna preview (valor atual x novo valor)
            preview = asyncio.run(
                mgr.config_writer.apply_ble_parameter(
                    addr,
                    "6e400002-b5a3-f393-e0a9-e50e24dcca9e",
                    "60",
                    authorized=False,
                    client_factory=factory,
                )
            )
            self.assertEqual(preview["status"], "authorization_required")
            self.assertEqual(preview["old_value"], "30")
            self.assertEqual(preview["new_value"], "60")

            # Sem permissao CONFIGURE deve bloquear
            with self.assertRaises(PermissionDeniedError):
                asyncio.run(
                    mgr.config_writer.apply_ble_parameter(
                        addr,
                        "6e400002-b5a3-f393-e0a9-e50e24dcca9e",
                        "60",
                        authorized=True,
                        client_factory=factory,
                    )
                )

            # Elevando para CONFIGURE + autorizacao aplica, rele e confirma
            mgr.permissions.set_level(addr, PermissionLevel.CONFIGURE)
            applied = asyncio.run(
                mgr.config_writer.apply_ble_parameter(
                    addr,
                    "6e400002-b5a3-f393-e0a9-e50e24dcca9e",
                    "60",
                    authorized=True,
                    min_value=5,
                    max_value=300,
                    client_factory=factory,
                )
            )
            self.assertEqual(applied["status"], "applied")
            self.assertTrue(applied["confirmed"])
            self.assertEqual(applied["verified_value"], "60")

            # Rollback restaura valor anterior ("30")
            rb = asyncio.run(
                mgr.rollback.rollback_last(
                    addr,
                    "6e400002-b5a3-f393-e0a9-e50e24dcca9e",
                    authorized=True,
                    client_factory=factory,
                )
            )
            self.assertEqual(rb["status"], "applied")
            self.assertEqual(rb["verified_value"], "30")

            # Fragmentacao MTU
            self.assertEqual(len(chunk_for_mtu(b"x" * 50, mtu_size=23)), 3)

    def test_classic_spp_protocols_and_safety(self):
        self.assertTrue(can_send_at_commands("hc05"))
        self.assertFalse(can_send_at_commands("esp32_classic"))
        self.assertEqual(crc16_modbus(b"123456789"), 0x4B37)

        framer = StreamFrameHandler(delimiter=b"\n")
        self.assertEqual(framer.feed(b"a,1\nb,2\n"), [b"a,1", b"b,2"])

        with tempfile.TemporaryDirectory() as tmp:
            mgr = BluetoothManager(db_path=Path(tmp) / "bt.db")
            conn = BluetoothSerialConnection(SerialConfig(port="COM9", baudrate=115200), serial_factory=FakeSerialHandle)
            asyncio.run(conn.open())

            r_json = asyncio.run(mgr.reader.read_spp_frame("98:D3:31:00:11:22", conn))
            self.assertEqual(r_json["source"]["protocol"], "json")
            self.assertEqual(r_json["data"]["temp"], 27.3)

            r_csv = asyncio.run(mgr.reader.read_spp_frame("98:D3:31:00:11:22", conn))
            self.assertEqual(r_csv["source"]["protocol"], "csv")

            r_bin = asyncio.run(mgr.reader.read_spp_frame("98:D3:31:00:11:22", conn))
            self.assertFalse(r_bin["source"]["interpreted"])
            asyncio.run(conn.close())

    def test_gateway_rest_mqtt_snmp_and_environment_audit(self):
        with tempfile.TemporaryDirectory() as tmp:
            mgr = BluetoothManager(db_path=Path(tmp) / "bt.db")
            mgr.registry.upsert({"address": "AA:BB:CC:DD:EE:FF", "name": "ESP32-BLE", "bt_type": "ble", "category": "esp32_esp8266"})
            mgr.registry.link_interface("AA:BB:CC:DD:EE:FF", "wifi", "192.168.0.15")

            # MQTT dry-run
            pub = mgr.mqtt.publish_telemetry("AA:BB:CC:DD:EE:FF", {"temp": 25.0}, dry_run=True)
            self.assertTrue(pub["ok"])
            self.assertEqual(pub["topic"], "bluetooth/device/AA-BB-CC-DD-EE-FF/telemetry")

            # SNMP bridge com TTL
            t0 = time.time()
            mgr.snmp_bridge.write_snapshot("AA:BB:CC:DD:EE:FF", {"temperature": 25.0}, ts=t0)
            self.assertEqual(mgr.snmp_bridge.read_metric_for_snmp("AA:BB:CC:DD:EE:FF", "temperature", now_ts=t0 + 10), "25.0")
            self.assertEqual(mgr.snmp_bridge.read_metric_for_snmp("AA:BB:CC:DD:EE:FF", "temperature", now_ts=t0 + 200), "UNAVAILABLE")

            # REST API
            app = create_standalone_app(mgr)
            client = TestClient(app)
            r = client.get("/api/bluetooth/devices")
            self.assertEqual(r.status_code, 200)
            self.assertEqual(r.json()["count"], 1)

            diag = client.get("/api/bluetooth/diagnostics")
            self.assertEqual(diag.status_code, 200)
            self.assertIn("environment", diag.json())
            self.assertIn("protocols", diag.json())


if __name__ == "__main__":
    unittest.main()
