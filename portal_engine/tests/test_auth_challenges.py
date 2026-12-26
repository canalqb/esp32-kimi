"""Testes de desafios de autenticacao (2FA/OAuth/PIN/codigo/link/CAPTCHA) e
descoberta automatica de novos portais pelo worker/API."""
from __future__ import annotations

import json
import shutil
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from portal_engine.config import Config
from portal_engine.core.engine import PortalEngine
from portal_engine.memory.google_drive import FakeDriveClient
from portal_engine.service import AutoSettings, AutoState, AutoWorker

TEST_USER = "tester@example.com"
TEST_PW = "SenhaTeste123"


def _login_form_html(action: str, error: str = "") -> str:
    msg = f"<p>{error}</p>" if error else ""
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Login</title></head><body>
<h1>Entrar no portal</h1>{msg}
<form action="{action}" method="post">
<label for="email">Email</label><input id="email" name="email" type="email" placeholder="Email">
<label for="senha">Senha</label><input id="senha" name="password" type="password" placeholder="Senha">
<button type="submit">Entrar</button></form></body></html>"""


def _2fa_html(error: str = "") -> str:
    msg = f"<p>{error}</p>" if error else ""
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Verificacao em duas etapas</title></head><body>
<h1>Verificacao em duas etapas</h1><p>Digite o codigo do aplicativo autenticador.</p>{msg}
<form action="/2fa" method="post">
<label for="codigo">Codigo</label><input id="codigo" name="codigo" type="text" placeholder="Codigo de verificacao" autocomplete="one-time-code">
<button type="submit">Verificar codigo</button></form></body></html>"""


def _pin_html(error: str = "") -> str:
    msg = f"<p>{error}</p>" if error else ""
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>PIN de acesso</title></head><body>
<h1>Digite seu PIN</h1><p>Informe o PIN de acesso para continuar.</p>{msg}
<form action="/pin" method="post">
<label for="pin">PIN</label><input id="pin" name="pin" type="text" inputmode="numeric" placeholder="PIN de acesso">
<button type="submit">Confirmar PIN</button></form></body></html>"""


def _oauth_html() -> str:
    return """<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Login OAuth</title></head><body>
<h1>Acesse com sua conta</h1>
<button type="button" onclick="window.location.href='/oauth-mock'">Entrar com Google</button>
</body></html>"""


def _email_code_html(error: str = "") -> str:
    msg = f"<p>{error}</p>" if error else ""
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Codigo por e-mail</title></head><body>
<h1>Verificacao de e-mail</h1><p>Enviamos um codigo para seu e-mail. Digite o codigo de verificacao.</p>{msg}
<form action="/email-code" method="post">
<label for="email_code">Codigo por e-mail</label><input id="email_code" name="email_code" type="text" placeholder="Codigo recebido por e-mail">
<button type="submit">Confirmar codigo</button></form></body></html>"""


def _sms_code_html(error: str = "") -> str:
    msg = f"<p>{error}</p>" if error else ""
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Codigo por SMS</title></head><body>
<h1>Verificacao por SMS</h1><p>Enviamos um SMS para seu celular. Informe o codigo enviado.</p>{msg}
<form action="/sms-code" method="post">
<label for="sms_code">Codigo SMS</label><input id="sms_code" name="sms_code" type="tel" placeholder="Codigo SMS">
<button type="submit">Validar codigo</button></form></body></html>"""


def _email_link_html() -> str:
    return """<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Link por e-mail</title></head><body>
<h1>Acesso por link</h1><p>Enviamos um link de acesso para seu e-mail. Clique no link para entrar.</p>
</body></html>"""


def _captcha_html() -> str:
    return """<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Verificacao CAPTCHA</title></head><body>
<h1>Verificacao de seguranca</h1>
<div class="captcha">Nao sou um robo</div>
<input id="cap" name="captcha_resposta" placeholder="Resposta captcha">
<button type="button">Verificar</button></body></html>"""


def _painel_html() -> str:
    return """<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Painel Protegido</title></head><body>
<h1>Painel protegido</h1><p>Conteudo autenticado com sucesso.</p>
<table><thead><tr><th>Relatorio</th><th>Status</th></tr></thead><tbody><tr><td>Mensal</td><td>OK</td></tr></tbody></table>
</body></html>"""


def _public_html() -> str:
    return """<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Pagina Publica</title></head><body>
<h1>Pagina publica</h1><p>Conteudo aberto para descoberta automatica.</p>
<button type="button" id="pubBtn">Botao publico</button></body></html>"""


class AuthMockHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        return

    def _send(self, code: int, body: str, ctype: str = "text/html; charset=utf-8", headers=None):
        data = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(data)

    def _redirect(self, location: str, headers=None):
        self.send_response(302)
        self.send_header("Location", location)
        for k, v in (headers or {}).items():
            self.send_header(k, v)
        self.end_headers()

    def _body(self) -> bytes:
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length) if length else b""

    def _authed(self) -> bool:
        return "auth=ok" in (self.headers.get("Cookie") or "")

    def do_GET(self):  # noqa: N802
        path = urlparse(self.path).path
        if path == "/painel":
            if self._authed():
                self._send(200, _painel_html())
            else:
                self._redirect("/login-2fa")
        elif path == "/login-2fa":
            self._send(200, _login_form_html("/login-2fa"))
        elif path == "/2fa":
            if self._authed():
                self._redirect("/painel")
            else:
                self._send(200, _2fa_html())
        elif path == "/login-pin":
            self._send(200, _login_form_html("/login-pin"))
        elif path == "/pin":
            if self._authed():
                self._redirect("/painel")
            else:
                self._send(200, _pin_html())
        elif path == "/login-oauth":
            self._send(200, _oauth_html())
        elif path == "/oauth-mock":
            self._redirect("/painel", {"Set-Cookie": "auth=ok; Path=/"})
        elif path == "/login-email":
            self._send(200, _login_form_html("/login-email"))
        elif path == "/email-code":
            if self._authed():
                self._redirect("/painel")
            else:
                self._send(200, _email_code_html())
        elif path == "/login-sms":
            self._send(200, _login_form_html("/login-sms"))
        elif path == "/sms-code":
            if self._authed():
                self._redirect("/painel")
            else:
                self._send(200, _sms_code_html())
        elif path == "/login-email-link":
            self._send(200, _email_link_html())
        elif path == "/magic":
            self._redirect("/painel", {"Set-Cookie": "auth=ok; Path=/"})
        elif path == "/captcha":
            self._send(200, _captcha_html())
        elif path == "/public":
            self._send(200, _public_html())
        else:
            self._send(404, "<html><head><title>404</title></head><body>404</body></html>")

    def do_POST(self):  # noqa: N802
        path = urlparse(self.path).path
        form = parse_qs(self._body().decode("utf-8", errors="ignore"))
        if path in ("/login-2fa", "/login-pin", "/login-email", "/login-sms"):
            email = (form.get("email") or [""])[0]
            pw = (form.get("password") or [""])[0]
            if email == TEST_USER and pw == TEST_PW:
                target = {
                    "/login-2fa": "/2fa",
                    "/login-pin": "/pin",
                    "/login-email": "/email-code",
                    "/login-sms": "/sms-code",
                }[path]
                self._redirect(target)
            else:
                self._send(401, _login_form_html(path, "Credenciais invalidas"))
        elif path == "/2fa":
            code = (form.get("codigo") or [""])[0]
            if code == "123456":
                self._redirect("/painel", {"Set-Cookie": "auth=ok; Path=/"})
            else:
                self._send(401, _2fa_html("Codigo invalido"))
        elif path == "/pin":
            pin = (form.get("pin") or [""])[0]
            if pin == "4321":
                self._redirect("/painel", {"Set-Cookie": "auth=ok; Path=/"})
            else:
                self._send(401, _pin_html("PIN invalido"))
        elif path == "/email-code":
            code = (form.get("email_code") or [""])[0]
            if code == "654321":
                self._redirect("/painel", {"Set-Cookie": "auth=ok; Path=/"})
            else:
                self._send(401, _email_code_html("Codigo invalido"))
        elif path == "/sms-code":
            code = (form.get("sms_code") or [""])[0]
            if code == "999888":
                self._redirect("/painel", {"Set-Cookie": "auth=ok; Path=/"})
            else:
                self._send(401, _sms_code_html("Codigo invalido"))
        else:
            self._send(404, "404")


class AuthChallengeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), AuthMockHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.port}"
        cls.tmp = tempfile.mkdtemp(prefix="portal_engine_auth_")
        cls.config = Config.from_env(
            data_dir=Path(cls.tmp) / "data",
            vault_dir=Path(cls.tmp) / "vault",
            model_mode="heuristic",
            root_dir=Path(__file__).resolve().parents[2],
        )
        cls.fake_drive = FakeDriveClient(cls.config)
        cls.engine = PortalEngine(cls.config, drive_client=cls.fake_drive)

    @classmethod
    def tearDownClass(cls):
        try:
            cls.engine.close()
        finally:
            cls.server.shutdown()
            cls.server.server_close()
            shutil.rmtree(cls.tmp, ignore_errors=True)

    def _register(self, name: str, login_path: str, url_path: str = "/painel") -> str:
        portal = self.engine.register_portal(
            name, self.base + url_path,
            username=TEST_USER, password=TEST_PW,
            login_url=self.base + login_path,
            permissions={"max_level": "read"},
        )
        return portal["id"]

    def _discover(self, portal_id: str) -> dict:
        return self.engine.discover_portal(
            portal_id, max_pages=2, max_depth=1, include_screenshots=False,
            login=True, sync_drive=False, explore_dynamic=False,
        )

    def test_01_2fa_challenge_approve_and_revalidate(self):
        pid = self._register("Portal 2FA", "/login-2fa")
        res = self._discover(pid)
        self.assertFalse(res["ok"], res)
        self.assertTrue(res["blocked"], res)
        self.assertTrue(res["requires_admin"], res)
        self.assertEqual(res["status"], "needs_admin_auth")
        ch = res["auth_challenge"]
        self.assertTrue(ch["id"].startswith("chal_"), ch)
        self.assertEqual(ch["kind"], "mfa", ch)
        self.assertEqual(res["pages_discovered"], 0)

        portal = self.engine.db.get_portal(pid)
        self.assertEqual(portal["status"], "needs_admin_auth")
        meta = portal["metadata"]
        self.assertEqual(meta["auth_challenge"]["id"], ch["id"])
        self.assertTrue(meta["needs_discovery"])
        pending = self.engine.auth_challenges(pid, status="pending")
        self.assertEqual(len(pending), 1)
        self.assertEqual(pending[0]["id"], ch["id"])

        # worker nao deve tentar redescobrir portal aguardando admin
        worker = AutoWorker(self.engine, AutoState(AutoSettings(auto_discover=True, auto_drive=False)))
        self.assertFalse(worker._portal_needs_discovery(portal))

        ap = self.engine.approve_auth_challenge(
            ch["id"], {"code": "123456", "revalidate": True, "max_pages": 2, "max_depth": 1, "explore_dynamic": False},
        )
        self.assertTrue(ap["ok"], ap)
        self.assertTrue(ap["approved"], ap)
        self.assertTrue(ap["revalidated"], ap)
        self.assertEqual(ap["challenge"]["status"], "completed", ap["challenge"])
        self.assertTrue(ap["discovery"]["ok"], ap["discovery"])
        self.assertGreaterEqual(ap["discovery"]["pages_discovered"], 1)
        self.assertFalse(self.engine.vault.has_auth_secret(pid))
        self.assertEqual(self.engine.auth_challenges(pid, status="pending"), [])
        portal2 = self.engine.db.get_portal(pid)
        self.assertEqual(portal2["status"], "analyzed", portal2["status"])
        self.assertFalse(portal2["metadata"].get("needs_discovery"))
        self.assertNotIn("auth_challenge", portal2["metadata"])

        # segredo/codigo nunca vaza em historico/metadados/desafios/vault
        history = self.engine.history(pid, limit=200)
        challenges = self.engine.auth_challenges(pid, limit=50)
        blob = json.dumps({"history": history, "challenges": challenges, "meta": portal2["metadata"]}, ensure_ascii=False)
        self.assertNotIn("123456", blob)
        vault_text = (self.config.vault_dir / "vault.json").read_text(encoding="utf-8")
        self.assertNotIn("123456", vault_text)

        # sessao autenticada persiste para leituras seguintes
        read = self.engine.execute(pid, "read", {"url": self.base + "/painel"})
        self.assertTrue(read["ok"], read)
        self.assertIn("Painel protegido", read["text"])

    def _run_challenge(self, name: str, login_path: str, expected_kind: str, approve_params: dict):
        pid = self._register(name, login_path)
        res = self._discover(pid)
        self.assertFalse(res["ok"], res)
        self.assertTrue(res["requires_admin"], res)
        self.assertEqual(res["status"], "needs_admin_auth")
        ch = res["auth_challenge"]
        self.assertEqual(ch["kind"], expected_kind, ch)
        params = {"revalidate": True, "max_pages": 1, "max_depth": 0, "explore_dynamic": False}
        params.update(approve_params)
        ap = self.engine.approve_auth_challenge(ch["id"], params)
        self.assertTrue(ap["ok"], ap)
        self.assertTrue(ap["revalidated"], ap)
        self.assertEqual(ap["challenge"]["status"], "completed", ap["challenge"])
        self.assertTrue(ap["discovery"]["ok"], ap["discovery"])
        self.assertGreaterEqual(ap["discovery"]["pages_discovered"], 1)
        self.assertFalse(self.engine.vault.has_auth_secret(pid))
        portal = self.engine.db.get_portal(pid)
        self.assertFalse(portal["metadata"].get("needs_discovery"))
        return pid, ch, ap

    def test_02_pin_oauth_email_sms_and_link_challenges(self):
        self._run_challenge("Portal PIN", "/login-pin", "pin", {"pin": "4321"})
        self._run_challenge("Portal OAuth", "/login-oauth", "oauth", {"link": self.base + "/oauth-mock"})
        self._run_challenge("Portal Email Code", "/login-email", "email_code", {"code": "654321"})
        self._run_challenge("Portal SMS Code", "/login-sms", "sms_code", {"code": "999888"})
        self._run_challenge("Portal Email Link", "/login-email-link", "email_link", {"link": self.base + "/magic?t=abc"})

    def test_03_captcha_and_reject_flow(self):
        pid = self._register("Portal Captcha", "/captcha", url_path="/captcha")
        res = self._discover(pid)
        self.assertFalse(res["ok"], res)
        self.assertTrue(res["requires_admin"], res)
        self.assertTrue(res["captcha"], res)
        ch = res["auth_challenge"]
        self.assertEqual(ch["kind"], "captcha", ch)
        portal = self.engine.db.get_portal(pid)
        self.assertEqual(portal["status"], "needs_admin_auth")

        rej = self.engine.reject_auth_challenge(ch["id"], note="acesso nao autorizado")
        self.assertTrue(rej["ok"], rej)
        self.assertTrue(rej["rejected"], rej)
        self.assertEqual(rej["challenge"]["status"], "rejected")
        portal2 = self.engine.db.get_portal(pid)
        self.assertEqual(portal2["status"], "auth_rejected")
        self.assertFalse(portal2["metadata"].get("needs_discovery"))
        worker = AutoWorker(self.engine, AutoState(AutoSettings(auto_discover=True, auto_drive=False)))
        self.assertFalse(worker._portal_needs_discovery(portal2))

    def test_04_auto_discover_on_new_portal_and_worker_state(self):
        pid = self._register("Portal Auto", "/public", url_path="/public")
        self.engine.db.update_portal(pid, metadata={"needs_discovery": True})
        settings = AutoSettings(
            auto_discover=True, auto_drive=False, max_pages=1, max_depth=0,
            include_screenshots=False, explore_dynamic=False,
        )
        state = AutoState(settings)

        def fake_sync(eng):
            return {
                "ok": True, "at": "2026-12-26T00:00:00+00:00",
                "portals_sync": {
                    "ok": True, "count": 1, "imported": [{"id": pid, "slug": "portal-auto"}],
                    "updated": [], "unchanged": 0, "skipped": 0, "errors": [],
                },
                "drive_sync": {"ok": True, "authorized": False, "updated": False, "account_email": "", "error": ""},
            }

        worker = AutoWorker(self.engine, state, sync_fn=fake_sync)
        res = worker.sync_now()
        self.assertTrue(res["ok"], res)
        self.assertEqual(res.get("discovery_portals"), [pid])
        self.assertEqual(len(res.get("discovery") or []), 1, res)
        disc = res["discovery"][0]
        self.assertTrue(disc["ok"], disc)
        self.assertGreaterEqual(disc["pages_discovered"], 1)
        self.assertGreaterEqual(state.snapshot()["discover_count"], 1)
        meta = self.engine.db.get_portal(pid)["metadata"]
        self.assertFalse(meta.get("needs_discovery"))

        # worker discover_now em portal com 2FA registra desafio no estado
        pid2 = self._register("Portal Worker 2FA", "/login-2fa")
        d2 = worker.discover_now(pid2, max_pages=1, max_depth=0, include_screenshots=False, explore_dynamic=False, sync_drive=False)
        self.assertFalse(d2["ok"], d2)
        self.assertTrue(d2["requires_admin"], d2)
        snap = state.snapshot()
        self.assertTrue(snap["portals"][pid2]["requires_admin"])
        self.assertTrue(any(c["portal_id"] == pid2 for c in snap["auth_challenges"]), snap["auth_challenges"])
        self.assertEqual(self.engine.db.get_portal(pid2)["status"], "needs_admin_auth")
        self.assertFalse(worker._portal_needs_discovery(self.engine.db.get_portal(pid2)))

    def test_05_api_auth_and_inspect_endpoints(self):
        from fastapi.testclient import TestClient

        from portal_engine.api import create_app

        settings = AutoSettings(auto_discover=True, auto_drive=False, max_pages=1, max_depth=0, include_screenshots=False, explore_dynamic=False)
        state = AutoState(settings)
        worker = AutoWorker(self.engine, state, sync_fn=lambda eng: {"ok": True, "portals_sync": {"imported": [], "updated": []}})
        client = TestClient(create_app(self.engine, auto_state=state, worker=worker))
        self.assertEqual(client.get("/health").json()["version"], "0.3.0")

        pid = self._register("Portal API Auth", "/public", url_path="/public")
        r = client.post(f"/portals/{pid}/auth-challenges", json={"kind": "mfa", "message": "Codigo enviado por e-mail", "url": self.base + "/2fa"})
        self.assertEqual(r.status_code, 200)
        ch = r.json()["challenge"]
        self.assertTrue(ch["id"].startswith("chal_"))

        r = client.get("/auth-challenges", params={"status": "pending"})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(any(c["id"] == ch["id"] for c in r.json()["challenges"]))
        r = client.get(f"/portals/{pid}/auth-challenges", params={"status": "pending"})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(any(c["id"] == ch["id"] for c in r.json()["challenges"]))

        r = client.post(f"/auth-challenges/{ch['id']}/approve", json={"code": "123456", "revalidate": False})
        self.assertEqual(r.status_code, 200)
        ap = r.json()
        self.assertTrue(ap["ok"] and ap["approved"] and not ap["revalidated"], ap)
        self.assertEqual(ap["challenge"]["status"], "approved")
        self.assertTrue(self.engine.vault.has_auth_secret(pid))

        r = client.post(f"/auth-challenges/{ch['id']}/reject", json={"note": "teste api"})
        self.assertEqual(r.status_code, 200)
        rej = r.json()
        self.assertTrue(rej["ok"] and rej["rejected"], rej)
        self.assertEqual(rej["challenge"]["status"], "rejected")
        self.assertFalse(self.engine.vault.has_auth_secret(pid))

        r = client.post(f"/portals/{pid}/auth-challenges", json={"kind": "pin", "message": "PIN"})
        ch2 = r.json()["challenge"]
        r = client.post(f"/auth-challenges/{ch2['id']}/complete", json={"note": "concluido"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["challenge"]["status"], "completed")

        r = client.get(f"/portals/{pid}/elements")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["ok"])
        r = client.post(f"/portals/{pid}/inspect", json={"url": self.base + "/public", "limit": 50})
        self.assertEqual(r.status_code, 200)
        ins = r.json()
        self.assertTrue(ins["ok"], ins)
        self.assertGreaterEqual(ins["elements_total"], 1)

        r = client.post("/portals", json={"name": "Portal Auto Queue", "url": self.base + "/public", "permissions": {"max_level": "read"}})
        self.assertEqual(r.status_code, 200)
        reg = r.json()
        self.assertTrue(reg["ok"])
        self.assertTrue(reg["discovery_queued"])
        self.engine.delete_portal(reg["portal"]["id"])

        st = client.get("/auto/status").json()
        self.assertTrue(st["ok"])
        self.assertIn("auth_challenges", st["auto"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
