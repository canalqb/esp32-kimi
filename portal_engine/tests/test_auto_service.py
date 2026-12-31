"""Testes da integracao automatica (Supabase sync, worker e API /auto)."""
from __future__ import annotations

import json
import os
import shutil
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest import mock

from portal_engine.config import Config
from portal_engine.core.engine import PortalEngine
from portal_engine.integration.supabase_sync import SupabaseSync
from portal_engine.memory.google_drive import FakeDriveClient
from portal_engine.service import AutoSettings, AutoState, AutoWorker
from portal_engine.tests.test_portal_engine import MockHandler, TEST_PW, TEST_USER

OTHER_PW = "Outra" + "Senha" + "456"
NEW_PW = "Nova" + "Senha" + "789"


class AutoServiceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), MockHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.port}"
        cls.tmp = tempfile.mkdtemp(prefix="portal_engine_auto_")
        cls.config = Config.from_env(
            data_dir=Path(cls.tmp) / "data",
            vault_dir=Path(cls.tmp) / "vault",
            model_mode="heuristic",
            root_dir=Path(__file__).resolve().parents[2],
        )
        cls.fake_drive = FakeDriveClient(cls.config)
        cls.engine = PortalEngine(cls.config, drive_client=cls.fake_drive)
        cls.portal = cls.engine.register_portal(
            "Portal Teste", cls.base,
            username=TEST_USER, password=TEST_PW,
            login_url=cls.base + "/login",
            permissions={"max_level": "read"},
        )
        cls.portal_id = cls.portal["id"]

    @classmethod
    def tearDownClass(cls):
        try:
            cls.engine.close()
        finally:
            cls.server.shutdown()
            cls.server.server_close()
            shutil.rmtree(cls.tmp, ignore_errors=True)

    def _row(self, **overrides):
        row = {
            "id": "sb-1",
            "device_id": "dev-1",
            "name": "Portal Teste",
            "slug": "portal-teste",
            "url": self.base,
            "username": TEST_USER,
            "password": TEST_PW,
            "password_ok": True,
            "decrypt_error": "",
            "kind": "support_portal",
            "allow_self_signed": False,
            "is_active": True,
            "updated_at": "2026-12-24T12:00:00+00:00",
        }
        row.update(overrides)
        return row

    def test_01_sync_portals_import_update_and_toggle(self):
        sync = SupabaseSync(self.config)
        rows = [
            self._row(),
            self._row(id="sb-2", slug="portal-novo", name="Portal Novo", url=self.base + "/sobre", username="novo@example.com", password=OTHER_PW),
        ]
        sync.export = lambda action="all": {"ok": True, "exported_at": "2026-12-24T12:00:00+00:00", "portals": rows}
        res = sync.sync_portals(self.engine)
        self.assertTrue(res["ok"], res)
        self.assertEqual(len(res["updated"]), 1, res)
        self.assertEqual(len(res["imported"]), 1, res)
        self.assertNotIn(TEST_PW, json.dumps(res))
        self.assertNotIn(OTHER_PW, json.dumps(res))

        updated = self.engine.db.get_portal(self.portal_id)
        meta = updated["metadata"]
        self.assertEqual(meta.get("supabase_id"), "sb-1")
        self.assertTrue(meta.get("auth_ok"))
        self.assertTrue(meta.get("needs_discovery"))
        self.assertEqual(self.engine.portals.get_credentials(self.portal_id).get("password"), TEST_PW)

        imported = next(p for p in self.engine.db.list_portals() if (p.get("metadata") or {}).get("supabase_id") == "sb-2")
        self.assertEqual(imported["name"], "Portal Novo")
        self.assertEqual(self.engine.portals.get_credentials(imported["id"]).get("password"), OTHER_PW)

        # desativa no CanalQb -> permissao none; reativa -> read
        sync.export = lambda action="all": {"ok": True, "portals": [self._row(is_active=False, password=NEW_PW)]}
        res2 = sync.sync_portals(self.engine)
        self.assertTrue(res2["ok"], res2)
        updated = self.engine.db.get_portal(self.portal_id)
        self.assertEqual(updated["permissions"]["max_level"], "none")
        self.assertEqual(self.engine.portals.get_credentials(self.portal_id).get("password"), NEW_PW)
        self.assertFalse(updated["metadata"].get("needs_discovery"))

        sync.export = lambda action="all": {"ok": True, "portals": [self._row(is_active=True, password_ok=False, password="", decrypt_error="falha ao descriptografar senha")]}
        res3 = sync.sync_portals(self.engine)
        self.assertTrue(res3["ok"], res3)
        updated = self.engine.db.get_portal(self.portal_id)
        self.assertEqual(updated["permissions"]["max_level"], "read")
        # falha de decrypt nao sobrescreve senha existente
        self.assertEqual(self.engine.portals.get_credentials(self.portal_id).get("password"), NEW_PW)
        self.assertEqual(updated["metadata"].get("decrypt_error"), "falha ao descriptografar senha")

    def test_02_sync_drive_auth_imports_token_to_vault(self):
        sync = SupabaseSync(self.config)
        sync.export = lambda action="all": {"ok": True, "drive": [{
            "device_id": "dev-1", "client_id": "pc-test", "account_email": "teste@example.com",
            "refresh_token": "refresh-token-teste", "access_token": "access-token-teste",
            "access_expires_at": "2099-01-01T00:00:00+00:00",
            "scope": "https://www.googleapis.com/auth/drive.file",
            "folder_id": "", "root_folder_id": "", "config_folder_id": "",
            "updated_at": "2026-12-24T12:00:00+00:00",
        }]}
        with mock.patch.dict(os.environ, {"GOOGLE_CLIENT_ID": "cid-teste", "GOOGLE_CLIENT_SECRET": "csec-teste"}):
            res = sync.sync_drive_auth(self.engine)
            self.assertTrue(res["ok"], res)
            self.assertTrue(res["authorized"], res)
            self.assertNotIn("refresh-token-teste", json.dumps(res))
            token = self.engine.vault.get_drive_token()
            self.assertEqual(token.get("refresh_token"), "refresh-token-teste")
            self.assertEqual(token.get("source"), "supabase")
            self.assertIsNotNone(self.engine.drive_client)
            self.assertIsNotNone(self.engine.discovery.drive_client)
        # restaura o cliente fake para os demais testes
        self.engine.drive_client = self.fake_drive
        self.engine.discovery.drive_client = self.fake_drive

    def test_03_auto_worker_and_api(self):
        from fastapi.testclient import TestClient

        from portal_engine.api import create_app

        settings = AutoSettings(auto_discover=True, auto_drive=False, max_pages=2, max_depth=1)
        state = AutoState(settings)
        sync_calls = {"n": 0}

        def fake_sync(eng):
            sync_calls["n"] += 1
            return {
                "ok": True, "at": "2026-12-24T12:00:00+00:00",
                "portals_sync": {"ok": True, "count": 1, "imported": [], "updated": [], "unchanged": 1, "skipped": 0, "errors": []},
                "drive_sync": {"ok": True, "authorized": True, "updated": False, "account_email": "teste@example.com", "error": ""},
            }

        worker = AutoWorker(self.engine, state, sync_fn=fake_sync)
        res = worker.sync_now()
        self.assertTrue(res["ok"], res)
        self.assertEqual(sync_calls["n"], 1)
        self.assertTrue(state.snapshot()["last_sync_at"])

        disc = worker.discover_now(self.portal_id, max_pages=2, max_depth=1, sync_drive=False)
        self.assertTrue(disc["ok"], disc)
        self.assertGreaterEqual(disc["pages_discovered"], 1, disc)
        meta = self.engine.db.get_portal(self.portal_id)["metadata"]
        self.assertFalse(meta.get("needs_discovery"))
        self.assertTrue(state.snapshot()["discover_count"] >= 1)

        client = TestClient(create_app(self.engine, auto_state=state, worker=worker))
        h = client.get("/health").json()
        self.assertTrue(h["ok"] and h["auto"] and h["worker"])
        st = client.get("/auto/status").json()
        self.assertTrue(st["ok"] and st["auto"]["running"])
        portals = client.get("/portals").json()["portals"]
        mine = next(p for p in portals if p["id"] == self.portal_id)
        self.assertIn("pages_count", mine)
        self.assertGreaterEqual(mine["pages_count"], 1)
        resolved = client.get("/resolve", params={"q": "portal-teste"}).json()
        self.assertTrue(resolved["ok"] and resolved["portal"]["id"] == self.portal_id)
        pst = client.get(f"/portals/{self.portal_id}/status").json()
        self.assertTrue(pst["ok"] and pst["portal"]["id"] == self.portal_id)
        sync_res = client.post("/auto/sync").json()
        self.assertTrue(sync_res["ok"])
        self.assertEqual(sync_calls["n"], 2)
        pre = client.options("/portals", headers={
            "Origin": "https://esp32.canalqb.com.br",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Private-Network": "true",
        })
        self.assertIn(pre.status_code, (200, 204))
        self.assertEqual(pre.headers.get("access-control-allow-origin"), "https://esp32.canalqb.com.br")
        self.assertEqual(pre.headers.get("access-control-allow-private-network"), "true")

    def test_04_discover_portal_without_login_page(self):
        # Regressao: portal cuja URL inicial nao tem formulario de login
        # (ex.: Netflix) deve marcar login "already" sem TypeError.
        portal = self.engine.register_portal(
            "Portal Sem Login", self.base + "/sobre",
            username=TEST_USER, password=TEST_PW,
            permissions={"max_level": "read"},
        )
        try:
            res = self.engine.discover_portal(
                portal["id"], max_pages=1, max_depth=0,
                include_screenshots=False, allow_safe_clicks=False,
                login=True, sync_drive=False,
            )
            self.assertTrue(res["ok"], res)
            self.assertTrue(res["login"]["ok"], res)
            self.assertTrue(res["login"]["already"], res)
            self.assertGreaterEqual(res["pages_discovered"], 1, res)
        finally:
            self.engine.delete_portal(portal["id"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
