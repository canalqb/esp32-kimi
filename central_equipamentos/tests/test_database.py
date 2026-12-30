"""Testes do banco SQLite: deduplicacao, servicos, SNMP, auditorias e cofre."""

from __future__ import annotations

import sqlite3
import tempfile
import unittest
from pathlib import Path

from central_equipamentos.crypto import CredentialVault
from central_equipamentos.database import Database
from central_equipamentos.models import (
    AuditResult,
    Device,
    InterfaceInfo,
    MibEntry,
    ProtocolInfo,
    ServiceInfo,
    SnmpValue,
)


class DatabaseTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)
        self.db = Database(self.tmp / "inv.db")
        self.vault = CredentialVault(key_path=self.tmp / "vault.key")

    def tearDown(self) -> None:
        self.db.close()
        self._tmp.cleanup()

    def test_upsert_and_dedup_by_mac(self) -> None:
        d1 = Device(
            name="Impressora A",
            mac="00:07:4D:11:22:33",
            ip="192.168.0.50",
            connection_type="lan",
            manufacturer="Zebra Technologies",
            protocols=["http"],
            evidence=[{"source": "oui", "detail": "MAC", "weight": 30}],
        )
        uid1 = self.db.upsert_device(d1)
        d2 = Device(
            name="Impressora A",
            mac="00-07-4d-11-22-33",
            ip="192.168.0.51",
            connection_type="lan",
            model="ZT411",
            protocols=["snmp_v2c"],
            evidence=[{"source": "snmp", "detail": "sysDescr", "weight": 38}],
        )
        uid2 = self.db.upsert_device(d2)
        self.assertEqual(uid1, uid2)
        self.assertEqual(len(self.db.list_devices()), 1)
        dev = self.db.get_device(uid1)
        self.assertIsNotNone(dev)
        self.assertEqual(dev.mac, "00:07:4D:11:22:33")
        self.assertEqual(dev.model, "ZT411")
        self.assertEqual(dev.ip, "192.168.0.51")
        self.assertEqual(sorted(dev.protocols), ["http", "snmp_v2c"])
        self.assertEqual(len(dev.evidence), 2)

    def test_dedup_by_serial(self) -> None:
        d1 = Device(
            serial_number="99A1B2C3D4E5",
            mac="00:07:4D:AA:BB:01",
            ip="10.0.0.10",
            connection_type="lan",
        )
        d2 = Device(
            serial_number="99A1B2C3D4E5",
            mac="00:07:4D:AA:BB:02",
            ip="10.0.0.11",
            connection_type="lan",
        )
        self.assertEqual(self.db.upsert_device(d1), self.db.upsert_device(d2))
        self.assertEqual(len(self.db.list_devices()), 1)

    def test_dedup_by_ip(self) -> None:
        d1 = Device(ip="192.168.0.60", connection_type="lan", name="Host A")
        d2 = Device(ip="192.168.0.60", connection_type="lan", hostname="host-a")
        self.assertEqual(self.db.upsert_device(d1), self.db.upsert_device(d2))
        self.assertEqual(len(self.db.list_devices()), 1)

    def test_dedup_by_address_and_connection_type(self) -> None:
        usb1 = Device(address="usb:303A:1001:ABC", connection_type="usb")
        usb2 = Device(address="usb:303A:1001:ABC", connection_type="usb", model="ESP32")
        uid_usb = self.db.upsert_device(usb1)
        self.assertEqual(uid_usb, self.db.upsert_device(usb2))
        serial1 = Device(address="usb:303A:1001:ABC", connection_type="serial")
        uid_serial = self.db.upsert_device(serial1)
        self.assertNotEqual(uid_usb, uid_serial)
        self.assertEqual(len(self.db.list_devices()), 2)

    def test_random_mac_not_used_for_dedup(self) -> None:
        d1 = Device(mac="02:AA:BB:CC:DD:01", ip="192.168.0.70", connection_type="lan")
        d2 = Device(mac="02:AA:BB:CC:DD:01", ip="192.168.0.71", connection_type="lan")
        uid1 = self.db.upsert_device(d1)
        uid2 = self.db.upsert_device(d2)
        self.assertNotEqual(uid1, uid2)
        self.assertEqual(len(self.db.list_devices()), 2)

    def test_services_and_snmp_data(self) -> None:
        uid = self.db.upsert_device(Device(name="Teste", ip="127.0.0.1", connection_type="lan"))
        count = self.db.replace_services(
            uid,
            [
                ServiceInfo(port=9100, name="printer-raw", protocol="tcp"),
                ServiceInfo(port=80, name="http", protocol="tcp"),
            ],
        )
        self.assertEqual(count, 2)
        services = self.db.list_services(uid)
        self.assertEqual([s.port for s in services], [80, 9100])
        self.db.replace_services(uid, [ServiceInfo(port=443, name="https")])
        self.assertEqual([s.port for s in self.db.list_services(uid)], [443])

        snmp_count = self.db.replace_snmp_data(
            uid,
            [
                SnmpValue(oid="1.3.6.1.2.1.1.1.0", value="Zebra", snmp_type="OCTET STRING", label="sysDescr"),
                SnmpValue(oid="1.3.6.1.2.1.1.5.0", value="ZT411", snmp_type="OCTET STRING", label="sysName"),
            ],
        )
        self.assertEqual(snmp_count, 2)
        self.db.replace_snmp_data(
            uid,
            [SnmpValue(oid="1.3.6.1.2.1.1.5.0", value="ZT411-NOVO", snmp_type="OCTET STRING")],
        )
        data = self.db.list_snmp_data(uid)
        self.assertEqual(len(data), 2)
        by_oid = {v.oid: v for v in data}
        self.assertEqual(by_oid["1.3.6.1.2.1.1.5.0"].value, "ZT411-NOVO")
        self.assertEqual(by_oid["1.3.6.1.2.1.1.1.0"].value, "Zebra")

    def test_interfaces_and_protocols(self) -> None:
        iface = InterfaceInfo(
            id="Wi-Fi",
            name="Wi-Fi",
            kind="wifi",
            mac="e8:bf:e1:88:c7:50",
            ipv4="192.168.0.2",
            netmask="255.255.255.0",
            gateway="192.168.0.1",
            status="up",
            speed_mbps=866,
            is_up=True,
            protocols=["tcp/ip", "wifi"],
        )
        self.db.upsert_interface(iface)
        items = self.db.list_interfaces()
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0].mac, "E8:BF:E1:88:C7:50")
        self.assertEqual(items[0].speed_mbps, 866)

        proto = ProtocolInfo(
            id="snmp",
            name="SNMP",
            description="SNMP v1/v2c/v3",
            library="stdlib",
            supports_discovery=True,
            supports_read=True,
            supports_write=True,
            status="available",
        )
        self.db.upsert_protocol(proto)
        protos = self.db.list_protocols()
        self.assertEqual(len(protos), 1)
        self.assertEqual(protos[0].id, "snmp")
        self.assertTrue(protos[0].supports_discovery)
        self.assertEqual(self.db.get_protocol("snmp").name, "SNMP")
        self.assertIsNone(self.db.get_protocol("inexistente"))

    def test_audits(self) -> None:
        audit_id = self.db.add_audit(AuditResult(target="127.0.0.1", status="running"))
        self.assertGreater(audit_id, 0)
        self.db.update_audit(
            audit_id,
            AuditResult(
                target="127.0.0.1",
                status="complete",
                summary="ok",
                steps=[{"step": "validar_escopo", "status": "ok"}],
            ),
        )
        got = self.db.get_audit(audit_id)
        self.assertIsNotNone(got)
        self.assertEqual(got.status, "complete")
        self.assertEqual(got.summary, "ok")
        self.assertEqual(len(got.steps), 1)
        self.assertEqual(len(self.db.list_audits()), 1)
        self.assertIsNone(self.db.get_audit(99999))

    def test_credentials_encrypted(self) -> None:
        secret = {"community": "comunidade-lab", "auth_password": "segredo-auth"}
        cred_id = self.db.save_credential(
            "lab-snmp",
            "snmp_v3",
            secret,
            self.vault,
            username="monitor",
            auth_protocol="SHA",
            priv_protocol="AES",
            security_level="authPriv",
        )
        self.assertGreater(cred_id, 0)
        conn = sqlite3.connect(str(self.tmp / "inv.db"))
        try:
            row = conn.execute(
                "SELECT secret_ref FROM credentials WHERE name = ?", ("lab-snmp",)
            ).fetchone()
        finally:
            conn.close()
        self.assertIsNotNone(row)
        self.assertNotIn("comunidade-lab", row[0])
        self.assertNotIn("segredo-auth", row[0])
        listed = self.db.list_credentials()
        self.assertEqual(len(listed), 1)
        self.assertTrue(listed[0].has_secret)
        self.assertFalse(hasattr(listed[0], "secret"))
        self.assertNotIn("comunidade-lab", str(listed[0].to_dict()))
        loaded = self.db.get_credential_secret("lab-snmp", self.vault)
        self.assertIsNotNone(loaded)
        self.assertEqual(loaded["secret"]["community"], "comunidade-lab")
        self.assertEqual(loaded["username"], "monitor")
        self.assertTrue(self.db.delete_credential("lab-snmp"))
        self.assertFalse(self.db.delete_credential("lab-snmp"))
        self.assertIsNone(self.db.get_credential_secret("lab-snmp", self.vault))

    def test_monitoring_and_remote_targets(self) -> None:
        uid = self.db.upsert_device(Device(name="Monitorado", ip="127.0.0.1", connection_type="lan"))
        self.db.upsert_monitoring(uid, interval_seconds=120, enabled=True)
        rows = self.db.list_monitoring()
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["interval_seconds"], 120)
        self.db.update_monitoring_run(uid, status="complete", error="", next_run_at="2030-01-01T00:00:00+00:00")
        row = self.db.list_monitoring()[0]
        self.assertEqual(row["last_status"], "complete")
        self.assertTrue(self.db.delete_monitoring(uid))
        self.assertFalse(self.db.delete_monitoring(uid))

        self.db.add_remote_target("8.8.8.8", note="DNS publico autorizado")
        targets = self.db.list_remote_targets()
        self.assertEqual(len(targets), 1)
        self.assertEqual(targets[0]["target"], "8.8.8.8")
        self.assertTrue(self.db.remove_remote_target("8.8.8.8"))
        self.assertFalse(self.db.remove_remote_target("8.8.8.8"))

    def test_mib_entries_and_stats_and_cascade(self) -> None:
        self.db.upsert_mib_entry(
            MibEntry(module="TEST-MIB", name="testObj", oid="1.3.6.1.4.1.99999.1", syntax="Integer32")
        )
        self.assertEqual(self.db.count_mib_entries(), 1)
        self.assertEqual(self.db.get_mib_entry_by_oid("1.3.6.1.4.1.99999.1").name, "testObj")
        self.assertEqual(self.db.clear_mib_by_source("builtin"), 0)

        uid = self.db.upsert_device(Device(name="Cascata", ip="127.0.0.1", connection_type="lan"))
        self.db.replace_services(uid, [ServiceInfo(port=80, name="http")])
        self.db.replace_snmp_data(uid, [SnmpValue(oid="1.3.6.1.2.1.1.1.0", value="x")])
        self.db.upsert_monitoring(uid, interval_seconds=60)
        stats = self.db.get_stats()
        self.assertEqual(stats["devices"], 1)
        self.assertEqual(stats["services"], 1)
        self.assertEqual(stats["snmp_data"], 1)
        self.assertEqual(stats["monitoring"], 1)
        self.assertEqual(stats["mib_entries"], 1)
        self.assertTrue(self.db.delete_device(uid))
        stats_after = self.db.get_stats()
        self.assertEqual(stats_after["devices"], 0)
        self.assertEqual(stats_after["services"], 0)
        self.assertEqual(stats_after["snmp_data"], 0)
        self.assertEqual(stats_after["monitoring"], 0)


if __name__ == "__main__":
    unittest.main()
