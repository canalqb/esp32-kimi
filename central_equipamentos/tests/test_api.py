"""Testes da API REST e da UI da Central de Equipamentos usando banco temporario."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from central_equipamentos.audit_engine import AuditEngine
from central_equipamentos.config import MIBS_DIR, Settings
from central_equipamentos.crypto import CredentialVault
from central_equipamentos.database import Database
from central_equipamentos.mib_repository import MibRepository
from central_equipamentos.server import create_app
from central_equipamentos.tests.helpers import LocalHttpServer, MockModbusTcpServer
from central_equipamentos.tests.mock_snmp import MockSnmpAgent

SAMPLE_MIB_TEXT = """
TEST-API-MIB DEFINITIONS ::= BEGIN

testApiObjects OBJECT IDENTIFIER ::= { enterprises 55555 }

testApiSerial OBJECT-TYPE
    SYNTAX DisplayString
    MAX-ACCESS read-only
    STATUS current
    DESCRIPTION "Numero de serie de teste"
    ::= { testApiObjects 1 }

testApiModel OBJECT-TYPE
    SYNTAX DisplayString
    MAX-ACCESS read-only
    STATUS current
    DESCRIPTION "Modelo de teste"
    ::= { testApiObjects 2 }

END
"""


class ApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.tmp_path = Path(self.tmp.name)
        self.db = Database(self.tmp_path / "inv.db")
        self.vault = CredentialVault(key_path=self.tmp_path / "vault.key")
        self.settings = Settings(
            snmp_timeout=0.4,
            snmp_retries=0,
            snmp_rate_limit_per_sec=0,
            read_only=True,
            allow_set=False,
        )
        self.settings.save = lambda: None  # type: ignore[method-assign]
        self.mib_repo = MibRepository(self.db, mibs_dir=MIBS_DIR)
        self.engine = AuditEngine(
            db=self.db,
            mib_repo=self.mib_repo,
            settings=self.settings,
            vault=self.vault,
            reports_dir=self.tmp_path / "reports",
        )
        self.app = create_app(
            db=self.db, settings=self.settings, engine=self.engine, start_scheduler=False
        )
        self.client = TestClient(self.app)

    def tearDown(self) -> None:
        self.client.close()
        self.db.close()
        self.tmp.cleanup()

    def test_index_and_health(self) -> None:
        root = self.client.get("/")
        self.assertEqual(root.status_code, 200)
        self.assertIn("Central de Equipamentos", root.text)
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["status"], "ok")

    def test_status_interfaces_protocols(self) -> None:
        status = self.client.get("/api/status")
        self.assertEqual(status.status_code, 200)
        data = status.json()
        self.assertIn("stats", data)
        self.assertIn("settings", data)
        self.assertFalse(data["scheduler_running"])
        self.assertTrue(data["discovery_adapters"])
        self.assertTrue(data["protocol_adapters"])

        ifaces = self.client.get("/api/interfaces")
        self.assertEqual(ifaces.status_code, 200)
        body = ifaces.json()
        self.assertGreaterEqual(body["count"], 3)
        ids = {i["id"] for i in body["interfaces"]}
        self.assertIn("usb0", ids)
        self.assertIn("bluetooth0", ids)

        protos = self.client.get("/api/protocols")
        self.assertEqual(protos.status_code, 200)
        pbody = protos.json()
        self.assertTrue(pbody["discovery"])
        self.assertTrue(pbody["protocols"])
        self.assertTrue(pbody["stored"])

    def test_mib_endpoints(self) -> None:
        search = self.client.get("/api/mib/search", params={"q": "prtGeneralSerialNumber"})
        self.assertEqual(search.status_code, 200)
        self.assertGreaterEqual(search.json()["count"], 1)

        stats = self.client.get("/api/mib/stats")
        self.assertEqual(stats.status_code, 200)
        self.assertGreater(stats.json()["total"], 0)

        imported = self.client.post(
            "/api/mib/import", json={"text": SAMPLE_MIB_TEXT, "name": "test-api"}
        )
        self.assertEqual(imported.status_code, 200)
        self.assertGreaterEqual(imported.json()["imported"], 2)

        outside = self.client.post(
            "/api/mib/import", json={"path": str(self.tmp_path / "fora.mib")}
        )
        self.assertEqual(outside.status_code, 400)

        missing = self.client.post("/api/mib/import", json={})
        self.assertEqual(missing.status_code, 400)

    def test_credentials_and_remote_targets_and_config(self) -> None:
        secret_value = "comunidade" + "lab"
        created = self.client.post(
            "/api/credentials",
            json={
                "name": "lab-v2c",
                "kind": "snmp_v2c",
                "secret": {"community": secret_value},
                "notes": "teste",
            },
        )
        self.assertEqual(created.status_code, 200)
        self.assertTrue(created.json()["secret_stored_encrypted"])

        listed = self.client.get("/api/credentials")
        self.assertEqual(listed.status_code, 200)
        self.assertNotIn(secret_value, listed.text)
        self.assertEqual(listed.json()["count"], 1)
        self.assertTrue(listed.json()["credentials"][0]["has_secret"])

        deleted = self.client.delete("/api/credentials/lab-v2c")
        self.assertEqual(deleted.status_code, 200)
        self.assertTrue(deleted.json()["deleted"])

        added = self.client.post(
            "/api/remote-targets", json={"target": "exemplo.com.br", "note": "teste"}
        )
        self.assertEqual(added.status_code, 200)
        targets = self.client.get("/api/remote-targets")
        self.assertEqual(targets.status_code, 200)
        self.assertIn("exemplo.com.br", targets.text)
        removed = self.client.delete("/api/remote-targets/exemplo.com.br")
        self.assertEqual(removed.status_code, 200)
        self.assertTrue(removed.json()["deleted"])

        cfg = self.client.put("/api/config", json={"snmp_timeout": 1.25})
        self.assertEqual(cfg.status_code, 200)
        self.assertEqual(cfg.json()["snmp_timeout"], 1.25)
        got = self.client.get("/api/config")
        self.assertEqual(got.status_code, 200)
        self.assertEqual(got.json()["snmp_timeout"], 1.25)

        oui = self.client.get("/api/oui/lookup", params={"mac": "00:07:4D:11:22:33"})
        self.assertEqual(oui.status_code, 200)
        self.assertEqual(oui.json()["vendor"], "Zebra Technologies")

    def test_audit_local_flow_and_reports(self) -> None:
        with MockSnmpAgent() as agent, LocalHttpServer() as http_srv:
            resp = self.client.post(
                "/api/audit",
                json={
                    "target": "127.0.0.1",
                    "options": {
                        "ports": {str(http_srv.port): "http"},
                        "http_port": http_srv.port,
                        "do_snmp": True,
                        "snmp_port": agent.port,
                        "snmp_timeout": 0.5,
                        "snmp_retries": 0,
                        "timeout": 0.5,
                        "max_rows_per_walk": 100,
                    },
                },
            )
            self.assertEqual(resp.status_code, 200)
            audit = resp.json()
            uid = audit["device_uid"]
            self.assertTrue(uid)

            devices = self.client.get("/api/devices")
            self.assertEqual(devices.status_code, 200)
            self.assertGreaterEqual(devices.json()["count"], 1)

            detail = self.client.get(f"/api/devices/{uid}")
            self.assertEqual(detail.status_code, 200)
            dbody = detail.json()
            self.assertEqual(dbody["device"]["manufacturer"], "Zebra Technologies")
            self.assertEqual(dbody["device"]["model"], "ZT411")
            self.assertTrue(dbody["services"])
            self.assertGreater(len(dbody["snmp_data"]), 40)
            self.assertTrue(dbody["audits"])

            report_md = self.client.get(f"/api/devices/{uid}/report", params={"format": "md"})
            self.assertEqual(report_md.status_code, 200)
            self.assertIn("Relatorio de Auditoria", report_md.text)
            report_json = self.client.get(f"/api/devices/{uid}/report", params={"format": "json"})
            self.assertEqual(report_json.status_code, 200)
            self.assertIn("markdown", report_json.json())
            self.assertIn(uid, report_json.json()["filename_md"])
            report_html = self.client.get(f"/api/devices/{uid}/report", params={"format": "html"})
            self.assertEqual(report_html.status_code, 200)
            self.assertIn("<html", report_html.text)

            general = self.client.get("/api/reports/general", params={"format": "json"})
            self.assertEqual(general.status_code, 200)
            self.assertIn("markdown", general.json())
            reports = self.client.get("/api/reports")
            self.assertEqual(reports.status_code, 200)
            self.assertGreaterEqual(reports.json()["count"], 1)

            set_blocked = self.client.post(
                f"/api/devices/{uid}/snmp/set",
                json={"oid": "1.3.6.1.2.1.1.6.0", "value": "Sala", "port": agent.port},
            )
            self.assertEqual(set_blocked.status_code, 403)

            get_resp = self.client.post(
                "/api/snmp/get",
                json={
                    "target": "127.0.0.1",
                    "port": agent.port,
                    "community": "public",
                    "oids": ["1.3.6.1.2.1.1.5.0"],
                },
            )
            self.assertEqual(get_resp.status_code, 200)
            self.assertEqual(get_resp.json()["values"][0]["value"], "ZT411-LAB")

            walk_resp = self.client.post(
                "/api/snmp/walk",
                json={
                    "target": "127.0.0.1",
                    "port": agent.port,
                    "community": "public",
                    "root_oid": "1.3.6.1.2.1.1",
                },
            )
            self.assertEqual(walk_resp.status_code, 200)
            self.assertEqual(walk_resp.json()["count"], 6)

        audits = self.client.get("/api/audits")
        self.assertEqual(audits.status_code, 200)
        self.assertGreaterEqual(audits.json()["count"], 1)
        history = self.client.get("/api/history")
        self.assertEqual(history.status_code, 200)
        self.assertGreaterEqual(history.json()["count"], 1)

        mon_add = self.client.post(
            "/api/monitoring", json={"device_uid": uid, "interval_seconds": 60}
        )
        self.assertEqual(mon_add.status_code, 200)
        mon_list = self.client.get("/api/monitoring")
        self.assertEqual(mon_list.status_code, 200)
        self.assertEqual(mon_list.json()["count"], 1)
        mon_del = self.client.delete(f"/api/monitoring/{uid}")
        self.assertEqual(mon_del.status_code, 200)
        self.assertTrue(mon_del.json()["deleted"])

        dev_del = self.client.delete(f"/api/devices/{uid}")
        self.assertEqual(dev_del.status_code, 200)
        self.assertTrue(dev_del.json()["deleted"])

    def test_audit_blocked_and_snmp_blocked(self) -> None:
        resp = self.client.post(
            "/api/audit", json={"target": "8.8.8.8", "options": {"do_snmp": False}}
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["status"], "error")
        self.assertTrue(any("Escopo bloqueado" in e for e in resp.json()["errors"]))

        snmp_blocked = self.client.post("/api/snmp/get", json={"target": "8.8.8.8"})
        self.assertEqual(snmp_blocked.status_code, 403)
        walk_blocked = self.client.post("/api/snmp/walk", json={"target": "8.8.8.8"})
        self.assertEqual(walk_blocked.status_code, 403)

        missing_target = self.client.post("/api/audit", json={})
        self.assertEqual(missing_target.status_code, 400)

    def test_protocol_probes_and_modbus(self) -> None:
        with LocalHttpServer() as srv:
            http_probe = self.client.post(
                "/api/protocols/http/probe",
                json={"target": "127.0.0.1", "options": {"port": srv.port, "scheme": "http"}},
            )
        self.assertEqual(http_probe.status_code, 200)
        self.assertTrue(http_probe.json()["ok"])
        self.assertEqual(http_probe.json()["title"], "Lexmark XM3350 Web")

        unknown = self.client.post(
            "/api/protocols/desconhecido/probe", json={"target": "127.0.0.1"}
        )
        self.assertEqual(unknown.status_code, 404)

        with MockModbusTcpServer((0x1234, 0x5678)) as modbus:
            ok = self.client.post(
                "/api/modbus/read",
                json={
                    "target": "127.0.0.1",
                    "port": modbus.port,
                    "function": 3,
                    "address": 0,
                    "quantity": 2,
                    "timeout": 2.0,
                },
            )
        self.assertEqual(ok.status_code, 200)
        self.assertTrue(ok.json()["ok"])
        self.assertEqual(ok.json()["values"], [4660, 22136])

        blocked = self.client.post(
            "/api/modbus/read", json={"target": "8.8.8.8", "quantity": 1}
        )
        self.assertEqual(blocked.status_code, 403)

    def test_api_token_auth(self) -> None:
        token = "tok" + "12345"
        tmp2 = tempfile.TemporaryDirectory()
        try:
            tmp_path = Path(tmp2.name)
            db2 = Database(tmp_path / "inv2.db")
            cfg2 = Settings(
                api_token=token,
                snmp_timeout=0.4,
                snmp_retries=0,
                snmp_rate_limit_per_sec=0,
            )
            cfg2.save = lambda: None  # type: ignore[method-assign]
            vault2 = CredentialVault(key_path=tmp_path / "vault2.key")
            repo2 = MibRepository(db2, mibs_dir=MIBS_DIR)
            eng2 = AuditEngine(
                db=db2,
                mib_repo=repo2,
                settings=cfg2,
                vault=vault2,
                reports_dir=tmp_path / "reports",
            )
            app2 = create_app(db=db2, settings=cfg2, engine=eng2, start_scheduler=False)
            client2 = TestClient(app2)
            try:
                self.assertEqual(client2.get("/api/health").status_code, 200)
                self.assertEqual(client2.get("/api/status").status_code, 401)
                self.assertEqual(
                    client2.get("/api/status", headers={"X-API-Token": "errado"}).status_code,
                    401,
                )
                ok_header = client2.get("/api/status", headers={"X-API-Token": token})
                self.assertEqual(ok_header.status_code, 200)
                ok_bearer = client2.get(
                    "/api/status", headers={"Authorization": f"Bearer {token}"}
                )
                self.assertEqual(ok_bearer.status_code, 200)
            finally:
                client2.close()
                db2.close()
        finally:
            tmp2.cleanup()


if __name__ == "__main__":
    unittest.main()
