"""Testes do motor de auditoria, descoberta integrada, relatorios e agendador."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from central_equipamentos.audit_engine import AuditEngine
from central_equipamentos.config import MIBS_DIR, Settings
from central_equipamentos.crypto import CredentialVault
from central_equipamentos.database import Database
from central_equipamentos.mib_repository import MibRepository
from central_equipamentos.models import Device
from central_equipamentos.scheduler import MonitoringScheduler
from central_equipamentos.tests.helpers import LocalHttpServer
from central_equipamentos.tests.mock_snmp import MockSnmpAgent

V3_USER = "monitor"
V3_AUTH_PW = "auth" + "pass123"
V3_PRIV_PW = "priv" + "pass123"


class AuditEngineTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp.name)
        self.db = Database(self.tmp_path / "inv.db")
        self.vault = CredentialVault(key_path=self.tmp_path / "vault.key")
        self.settings = Settings(
            snmp_timeout=0.5,
            snmp_retries=0,
            snmp_rate_limit_per_sec=0,
            read_only=True,
            allow_set=False,
        )
        self.mib_repo = MibRepository(self.db, mibs_dir=MIBS_DIR)
        self.reports_dir = self.tmp_path / "reports"
        self.engine = AuditEngine(
            db=self.db,
            mib_repo=self.mib_repo,
            settings=self.settings,
            vault=self.vault,
            reports_dir=self.reports_dir,
        )

    def tearDown(self) -> None:
        self.db.close()
        self.tmp.cleanup()

    def _create_usb_device(self) -> str:
        dev = Device(
            name="USB JTAG/serial debug unit",
            manufacturer="Espressif",
            model="USB JTAG/serial debug unit",
            address="usb:303A:1001:64E833726DC0",
            connection_type="usb",
            protocols=["usb"],
            status="online",
            extra={
                "vid": "303A",
                "pid": "1001",
                "manufacturer": "Espressif",
                "product": "USB JTAG/serial debug unit",
                "device_class": "Ports (COM & LPT)",
                "serial": "64E833726DC0",
            },
        )
        return self.db.upsert_device(dev)

    def test_detect_interfaces_real(self) -> None:
        items = self.engine.detect_interfaces(save=True)
        ids = {i.id for i in items}
        self.assertIn("usb0", ids)
        self.assertIn("bluetooth0", ids)
        self.assertGreaterEqual(len(items), 3)
        kinds = {i.kind for i in items}
        self.assertTrue(kinds & {"loopback", "wifi", "ethernet", "virtual"})
        stored = self.db.list_interfaces()
        self.assertEqual(len(stored), len(items))

    def test_discover_usb_serial_real(self) -> None:
        usb_res = self.engine.discover("usb")
        self.assertEqual(usb_res.adapter_id, "usb")
        self.assertEqual(usb_res.errors, [])
        serial_res = self.engine.discover("serial")
        self.assertEqual(serial_res.adapter_id, "serial")
        self.assertEqual(serial_res.errors, [])
        stored = self.db.list_devices(connection_type="serial")
        self.assertEqual(len(stored), len(serial_res.items))

    def test_discover_wifi_graceful(self) -> None:
        res = self.engine.discover("wifi")
        self.assertEqual(res.adapter_id, "wifi")
        self.assertEqual(res.errors, [])
        self.assertTrue(res.limitations)

    def test_discover_unknown_adapter(self) -> None:
        res = self.engine.discover("inexistente")
        self.assertTrue(any("desconhecido" in e for e in res.errors))

    def test_audit_target_blocked_public(self) -> None:
        audit = self.engine.audit_target("8.8.8.8", {"do_snmp": False})
        self.assertEqual(audit.status, "error")
        self.assertTrue(any("Escopo bloqueado" in e for e in audit.errors), audit.errors)
        self.assertIsNotNone(audit.id)
        stored = self.db.get_audit(int(audit.id))
        self.assertIsNotNone(stored)
        self.assertEqual(stored.status, "error")

    def test_audit_target_local_mock_snmp_http(self) -> None:
        with MockSnmpAgent() as agent, LocalHttpServer() as http_srv:
            opts = {
                "ports": {http_srv.port: "http"},
                "http_port": http_srv.port,
                "do_snmp": True,
                "snmp_port": agent.port,
                "snmp_timeout": 0.5,
                "snmp_retries": 0,
                "timeout": 0.5,
                "max_rows_per_walk": 100,
            }
            audit = self.engine.audit_target("127.0.0.1", opts)

        self.assertTrue(audit.device_uid)
        self.assertIn(audit.status, ("complete", "partial"))
        dev = self.db.get_device(audit.device_uid)
        self.assertIsNotNone(dev)
        assert dev is not None
        self.assertEqual(dev.manufacturer, "Zebra Technologies")
        self.assertEqual(dev.model, "ZT411")
        self.assertEqual(dev.serial_number, "99A1B2C3D4E5")
        self.assertTrue(dev.snmp_supported)
        self.assertEqual(dev.snmp_version, "2c")
        self.assertEqual(dev.identification_level, "identified")
        self.assertEqual(dev.device_type, "printer")
        self.assertIn("Printer-MIB", dev.mib_matched)
        self.assertGreater(len(self.db.list_snmp_data(dev.uid)), 40)
        self.assertGreaterEqual(len(self.db.list_services(dev.uid)), 1)
        self.assertEqual(dev.metrics.get("cpu_load_avg_percent"), 30.0)
        self.assertEqual(dev.sensors["sensor_1_celsius"]["value"], 42.5)

        self.assertTrue(audit.report_path)
        report_file = Path(audit.report_path)
        self.assertTrue(report_file.is_file())
        self.assertEqual(report_file.parent.resolve(), self.reports_dir.resolve())
        report_text = report_file.read_text(encoding="utf-8")
        self.assertIn("Relatorio de Auditoria", report_text)
        self.assertIn("Zebra", report_text)

        step_names = {s["step"] for s in audit.steps}
        for expected in (
            "validar_escopo",
            "portas_tcp",
            "http_https",
            "snmp_probe",
            "snmp_coleta",
            "identificacao",
            "persistencia",
            "relatorio",
        ):
            self.assertIn(expected, step_names)

    def test_audit_target_v3_credential(self) -> None:
        self.db.save_credential(
            name="lab-v3",
            kind="snmp_v3",
            secret_payload={"auth_password": V3_AUTH_PW, "priv_password": V3_PRIV_PW},
            vault=self.vault,
            username=V3_USER,
            auth_protocol="SHA",
            priv_protocol="AES",
            security_level="authPriv",
        )
        with MockSnmpAgent() as agent:
            audit = self.engine.audit_target(
                "127.0.0.1",
                {
                    "do_snmp": True,
                    "credential_name": "lab-v3",
                    "snmp_port": agent.port,
                    "snmp_timeout": 0.5,
                    "snmp_retries": 0,
                    "timeout": 0.2,
                    "max_rows_per_walk": 50,
                },
            )
        dev = self.db.get_device(audit.device_uid)
        self.assertIsNotNone(dev)
        assert dev is not None
        self.assertEqual(dev.snmp_version, "3")
        self.assertEqual(dev.snmp_community_ref, "lab-v3")
        self.assertEqual(dev.manufacturer, "Zebra Technologies")
        self.assertEqual(dev.model, "ZT411")

    def test_audit_device_local_usb(self) -> None:
        uid = self._create_usb_device()
        audit = self.engine.audit_device(uid)
        self.assertEqual(audit.status, "partial")
        self.assertTrue(any("sem endereco IP" in lim for lim in audit.limitations), audit.limitations)
        self.assertTrue(audit.report_path)
        self.assertTrue(Path(audit.report_path).is_file())
        dev = self.db.get_device(uid)
        self.assertIsNotNone(dev)
        assert dev is not None
        self.assertEqual(dev.identification_level, "identified")
        self.assertEqual(dev.manufacturer, "Espressif")
        self.assertEqual(dev.device_type, "serial_adapter")

    def test_audit_device_not_found(self) -> None:
        audit = self.engine.audit_device("dev-inexistente")
        self.assertEqual(audit.status, "error")
        self.assertTrue(any("nao encontrado" in e for e in audit.errors))

    def test_audit_network_blocked(self) -> None:
        res = self.engine.audit_network("8.8.8.0/24")
        self.assertFalse(res["ok"])
        self.assertIn("publicas", res["error"])

    def test_generate_reports(self) -> None:
        uid = self._create_usb_device()
        general = self.engine.generate_report(None)
        self.assertIn("Relatorio Geral", general["markdown"])
        self.assertTrue(Path(general["markdown_path"]).is_file())
        device_report = self.engine.generate_report(uid)
        self.assertIn("Relatorio de Auditoria", device_report["markdown"])
        self.assertTrue(Path(device_report["markdown_path"]).is_file())
        missing = self.engine.generate_report("dev-nao-existe")
        self.assertIn("error", missing)

    def test_monitoring_scheduler_run_once(self) -> None:
        uid = self._create_usb_device()
        self.db.upsert_monitoring(uid, interval_seconds=60, enabled=True)
        scheduler = MonitoringScheduler(self.engine)
        executed = scheduler.run_once()
        self.assertEqual(len(executed), 1)
        self.assertEqual(executed[0]["device_uid"], uid)
        self.assertEqual(executed[0]["status"], "partial")
        rows = self.db.list_monitoring()
        self.assertEqual(rows[0]["last_status"], "partial")
        self.assertTrue(rows[0]["next_run_at"])


if __name__ == "__main__":
    unittest.main()
