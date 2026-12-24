"""Testes de ponta a ponta do Portal Engine com portal mock local e Playwright/Chrome."""
from __future__ import annotations

import asyncio
import json
import os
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

TEST_PW = "SenhaTeste123"
TEST_USER = "tester@example.com"


class MockState:
    def __init__(self) -> None:
        self.version = "1"
        self.items = [("Produto A", "10,00"), ("Produto B", "20,00")]
        self.contacts = []
        self.uploads = []
        self.requests = []


STATE = MockState()


def _home_html() -> str:
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Portal Teste</title>
<meta name="description" content="Portal de testes do Portal Engine"></head><body>
<header><nav><a href="/">Inicio</a><a href="/produtos">Produtos</a><a href="/sobre">Sobre</a><a href="/login">Entrar</a><a href="/painel">Painel</a><a href="/upload">Upload</a></nav></header>
<main><h1>Portal Teste v{STATE.version}</h1><p>Bem-vindo ao portal de testes v{STATE.version}.</p>
<form action="/produtos" method="get"><label for="q">Pesquisar produtos</label><input id="q" type="search" name="q" placeholder="Pesquisar produtos"><button type="submit">Pesquisar</button></form>
<button type="button" id="btnModal" onclick="document.getElementById('modal').style.display='block'">Abrir modal</button>
<div id="modal" role="dialog" style="display:none"><h2>Modal aberto com sucesso</h2><button type="button" onclick="document.getElementById('modal').style.display='none'">Fechar</button></div>
<button type="button" id="btnExcluir" onclick="alert('Item excluido')">Excluir item</button>
</main></body></html>"""


def _produtos_html(query: str = "") -> str:
    items = STATE.items
    if query:
        low = query.lower()
        items = [i for i in items if low in i[0].lower() or low in i[1].lower()]
    rows = "".join(f"<tr><td>{n}</td><td>{p}</td></tr>" for n, p in items)
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Produtos - Portal Teste</title></head><body>
<nav><a href="/">Inicio</a><a href="/sobre">Sobre</a><a href="/upload">Enviar arquivo</a></nav>
<h1>Produtos</h1><p>Catalogo de produtos v{STATE.version}.</p>
<table id="tabelaProdutos"><caption>Catalogo de produtos</caption><thead><tr><th>Produto</th><th>Preco</th></tr></thead><tbody>{rows}</tbody></table>
<h2>Contato</h2>
<form action="/contato" method="post">
<label for="nome">Nome</label><input id="nome" name="nome" placeholder="Nome" required>
<label for="email">Email</label><input id="email" name="email" type="email">
<label for="mensagem">Mensagem</label><textarea id="mensagem" name="mensagem"></textarea>
<button type="submit">Enviar</button></form>
</body></html>"""


def _sobre_html() -> str:
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Sobre - Portal Teste</title></head><body>
<nav><a href="/">Inicio</a><a href="/produtos">Produtos</a></nav>
<h1>Sobre o portal</h1><p>Este portal existe para validar o motor de aprendizado de portais. Versao {STATE.version}.</p>
</body></html>"""


def _login_html(error: str = "") -> str:
    msg = f"<p>{error}</p>" if error else ""
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Login - Portal Teste</title></head><body>
<h1>Entrar no portal</h1>{msg}
<form action="/login" method="post">
<label for="email">Email</label><input id="email" name="email" type="email" placeholder="Email">
<label for="senha">Senha</label><input id="senha" name="password" type="password" placeholder="Senha">
<button type="submit">Entrar</button></form></body></html>"""


def _painel_html() -> str:
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Painel - Portal Teste</title></head><body>
<nav><a href="/">Inicio</a><a href="/produtos">Produtos</a><a href="/sobre">Sobre</a></nav>
<h1>Painel administrativo</h1><p>Conteudo restrito do painel v{STATE.version}.</p>
<button type="button" onclick="alert('Painel atualizado')">Atualizar painel</button>
<a href="/logout">Sair</a></body></html>"""


def _upload_html() -> str:
    return """<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Upload - Portal Teste</title></head><body>
<h1>Upload de arquivos</h1>
<form action="/upload" method="post" enctype="multipart/form-data">
<label for="arquivo">Arquivo</label><input id="arquivo" type="file" name="arquivo">
<button type="submit">Enviar arquivo</button></form></body></html>"""


class MockHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        return

    def _send(self, code: int, body: str, content_type: str = "text/html; charset=utf-8", headers=None):
        data = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", content_type)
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
        return "session=ok" in (self.headers.get("Cookie") or "")

    def do_GET(self):  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path
        qs = parse_qs(parsed.query)
        STATE.requests.append(("GET", self.path))
        if path == "/":
            self._send(200, _home_html())
        elif path == "/produtos":
            self._send(200, _produtos_html((qs.get("q") or [""])[0]))
        elif path == "/sobre":
            self._send(200, _sobre_html())
        elif path == "/login":
            self._send(200, _login_html())
        elif path == "/painel":
            if self._authed():
                self._send(200, _painel_html())
            else:
                self._redirect("/login")
        elif path == "/upload":
            self._send(200, _upload_html())
        elif path == "/logout":
            self._redirect("/", {"Set-Cookie": "session=; Path=/; Max-Age=0"})
        elif path == "/download":
            body = f"relatorio de teste v{STATE.version}\n".encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Disposition", 'attachment; filename="relatorio.txt"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif path == "/api/items":
            self._send(200, json.dumps({"items": [{"nome": n, "preco": p} for n, p in STATE.items]}), "application/json")
        elif path == "/mudou":
            self._send(200, f"<html><head><title>Mudou</title></head><body><h1>Versao {STATE.version}</h1></body></html>")
        else:
            self._send(404, "<html><head><title>404</title></head><body>404 not found</body></html>")

    def do_POST(self):  # noqa: N802
        parsed = urlparse(self.path)
        path = parsed.path
        raw = self._body()
        STATE.requests.append(("POST", self.path))
        if path == "/login":
            form = parse_qs(raw.decode("utf-8", errors="ignore"))
            email = (form.get("email") or [""])[0]
            pw = (form.get("password") or [""])[0]
            if email == TEST_USER and pw == TEST_PW:
                self._redirect("/painel", {"Set-Cookie": "session=ok; Path=/"})
            else:
                self._send(401, _login_html("Credenciais invalidas"))
        elif path == "/contato":
            form = parse_qs(raw.decode("utf-8", errors="ignore"))
            STATE.contacts.append({k: v[0] for k, v in form.items()})
            self._send(200, "<html><head><title>Contato</title></head><body><h1>Mensagem enviada com sucesso</h1><p>Obrigado pelo contato.</p></body></html>")
        elif path == "/upload":
            STATE.uploads.append(len(raw))
            self._send(200, "<html><head><title>Upload</title></head><body><h1>Upload recebido com sucesso</h1></body></html>")
        else:
            self._send(404, "404 not found")


class PortalEngineTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), MockHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.port}"
        cls.tmp = tempfile.mkdtemp(prefix="portal_engine_test_")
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
            permissions={"max_level": "interact", "allow_change": False, "allow_upload": False, "allow_critical": False, "require_confirmation": True},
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

    def test_01_discover_saves_knowledge(self):
        res = self.engine.discover_portal(self.portal_id, max_pages=10, max_depth=2, include_screenshots=True, login=True)
        self.assertTrue(res["ok"], res)
        self.assertTrue(res["login"]["ok"], res["login"])
        self.assertGreaterEqual(res["pages_discovered"], 4, res)
        self.assertGreater(res["elements"], 10, res)
        self.assertGreaterEqual(res["workflows"], 2, res)
        self.assertGreaterEqual(res["rules"], 2, res)
        self.assertEqual(res["status"], "analyzed")
        for fname in ("portal.json", "structure.json", "rules/rules.json", "api_documentation/api_hints.json"):
            self.assertIn(fname, res["files"])
        self.assertTrue(any(f.startswith("pages/") for f in res["files"]))
        self.assertTrue(any(f.startswith("elements/") for f in res["files"]))
        self.assertTrue(any(f.startswith("workflows/") for f in res["files"]))
        self.assertTrue(any(f.startswith("screenshots/") for f in res["files"]))

        kn = self.engine.get_knowledge(self.portal_id)
        self.assertGreaterEqual(len(kn["pages"]), 4)
        self.assertTrue(any(p["url"].endswith("/produtos") for p in kn["pages"]))
        self.assertTrue(any(p["url"].endswith("/painel") for p in kn["pages"]))
        self.assertTrue(any(e["name"] == "Excluir item" and e["risk"] == "critical" for e in kn["elements"]))
        self.assertTrue(any(e["name"] == "Abrir modal" for e in kn["elements"]))
        self.assertTrue(any(w["name"] == "read_portal" for w in kn["workflows"]))
        self.assertTrue(any(w["name"] == "search_portal" for w in kn["workflows"]))
        self.assertTrue(any("auth" == r["kind"] for r in kn["rules"]))
        results = self.engine.search_knowledge(self.portal_id, "produtos")
        self.assertTrue(results)
        self.assertTrue(any(r["type"] in {"page", "element", "workflow"} for r in results))

    def test_02_read_search_and_verify(self):
        read = self.engine.execute(self.portal_id, "read", {"url": self.base + "/produtos"})
        self.assertTrue(read["ok"], read)
        self.assertIn("Produto A", read["text"])
        self.assertTrue(read["tables"])
        self.assertEqual(read["tables"][0]["headers"][:2], ["Produto", "Preco"])

        search = self.engine.execute(self.portal_id, "search", {"query": "Produto B"})
        self.assertTrue(search["ok"], search)
        self.assertIn("Produto B", search["text"])
        self.assertNotIn("Produto A", search["text"])

        ver = self.engine.verify_portal(self.portal_id, checks=[{"type": "title_contains", "value": "Portal Teste"}, {"type": "text_contains", "value": "Bem-vindo"}])
        self.assertTrue(ver["passed"], ver)
        kn = self.engine.get_knowledge(self.portal_id)
        self.assertEqual(kn["portal"]["status"], "tested")

    def test_03_permissions_confirmation_and_actions(self):
        modal = self.engine.execute(self.portal_id, "click", {"name": "Abrir modal"})
        self.assertTrue(modal["ok"], modal)
        self.assertIn("Modal aberto com sucesso", modal["text"])

        critical = self.engine.execute(self.portal_id, "click", {"name": "Excluir item"}, confirm=True)
        self.assertFalse(critical["ok"])
        self.assertTrue(critical["blocked"])
        self.assertEqual(critical["risk"], "critical")

        blocked_change = self.engine.execute(
            self.portal_id, "fill_form",
            {"fields": [{"name": "nome", "value": "Joao"}, {"name": "email", "value": "joao@example.com"}], "submit": True},
            confirm=True,
        )
        self.assertFalse(blocked_change["ok"])
        self.assertTrue(blocked_change["blocked"])

        self.engine.set_permissions(self.portal_id, {"max_level": "change", "allow_change": True, "allow_upload": True, "allow_critical": False, "require_confirmation": True})
        need_confirm = self.engine.execute(
            self.portal_id, "fill_form",
            {"fields": [{"name": "nome", "value": "Joao"}, {"name": "email", "value": "joao@example.com"}], "submit": True},
            confirm=False,
        )
        self.assertFalse(need_confirm["ok"])
        self.assertTrue(need_confirm["requires_confirmation"])
        self.assertEqual(need_confirm["status"], "needs_confirmation")

        sent = self.engine.execute(
            self.portal_id, "fill_form",
            {"url": self.base + "/produtos", "fields": [{"name": "nome", "value": "Joao"}, {"name": "email", "value": "joao@example.com"}], "submit": True},
            confirm=True,
        )
        self.assertTrue(sent["ok"], sent)
        self.assertTrue(sent["submitted"])
        self.assertIn("Mensagem enviada com sucesso", sent["text"])
        self.assertTrue(any(c.get("nome") == "Joao" for c in STATE.contacts))

        dl = self.engine.execute(self.portal_id, "download", {"url": self.base + "/download"})
        self.assertTrue(dl["ok"], dl)
        self.assertTrue(Path(dl["path"]).is_file())
        self.assertIn("relatorio de teste", Path(dl["path"]).read_text(encoding="utf-8"))

        upload_file = Path(self.tmp) / "anexo.txt"
        upload_file.write_text("conteudo de upload de teste", encoding="utf-8")
        up = self.engine.execute(self.portal_id, "upload", {"url": self.base + "/upload", "file_path": str(upload_file), "submit": True}, confirm=True)
        self.assertTrue(up["ok"], up)
        self.assertTrue(up["submitted"])
        self.assertIn("Upload recebido com sucesso", up["text"])
        self.assertTrue(STATE.uploads)

    def test_04_self_repair_updates_selector_and_history(self):
        elements = [e for e in self.engine.list_elements(self.portal_id) if e["name"] == "Abrir modal"]
        self.assertTrue(elements)
        el = elements[0]
        bad_selector = {"role": "", "name": "Abrir modal", "css": "#nao-existe-123", "primary": "#nao-existe-123", "alternatives": ["#nao-existe-123"], "tag": "button", "kind": "button"}
        self.engine.db.update_element(el["id"], selector=bad_selector)
        res = self.engine.execute(self.portal_id, "click", {"name": "Abrir modal"})
        self.assertTrue(res["ok"], res)
        self.assertTrue(res.get("repaired"), res)
        self.assertTrue(res["repaired"].get("repaired"))
        updated = self.engine.db.get_element(el["id"])
        self.assertNotEqual(updated["selector"].get("css"), "#nao-existe-123")
        history = self.engine.history(self.portal_id, limit=200)
        self.assertTrue(any(h["action"] == "repaired" for h in history))

    def test_05_refresh_detects_change_and_preserves_history(self):
        before = self.engine.get_knowledge(self.portal_id)
        old_page = next(p for p in before["pages"] if p["url"].endswith("/produtos"))
        old_hash = old_page["content_hash"]
        hist_before = len(self.engine.history(self.portal_id, limit=500))
        STATE.version = "2"
        STATE.items.append(("Produto C", "30,00"))
        res = self.engine.refresh_knowledge(self.portal_id)
        self.assertTrue(res["ok"], res)
        self.assertGreaterEqual(res["pages_updated"], 1, res)
        after = self.engine.get_knowledge(self.portal_id)
        new_page = next(p for p in after["pages"] if p["url"].endswith("/produtos"))
        self.assertNotEqual(old_hash, new_page["content_hash"])
        self.assertIn("Produto C", new_page["content_text"])
        history = self.engine.history(self.portal_id, limit=500)
        self.assertGreater(len(history), hist_before)
        self.assertTrue(any(h["action"] == "content_changed" for h in history))
        self.assertTrue(any(h["action"] == "discovered" for h in history))

    def test_06_vault_and_drive_never_store_secrets(self):
        vault_text = (self.config.vault_dir / "vault.json").read_text(encoding="utf-8")
        self.assertNotIn(TEST_PW, vault_text)
        creds = self.engine.portals.get_credentials(self.portal_id)
        self.assertEqual(creds.get("username"), TEST_USER)
        self.assertEqual(creds.get("password"), TEST_PW)
        for path in (self.config.portals_knowledge_dir / self.portal_id).rglob("*"):
            if path.is_file() and path.suffix.lower() in {".json", ".md", ".txt"}:
                text = path.read_text(encoding="utf-8", errors="ignore")
                self.assertNotIn(TEST_PW, text, f"segredo vazou em {path}")
        sync = self.engine.sync_drive(self.portal_id)
        self.assertTrue(sync["ok"], sync)
        self.assertGreater(self.fake_drive.uploads and len(self.fake_drive.uploads), 0)
        for remote_path, data in self.fake_drive.files.items():
            self.assertNotIn("vault", remote_path.lower())
            self.assertNotIn("credential", remote_path.lower())
            self.assertNotIn(TEST_PW.encode("utf-8"), data, f"segredo vazou no Drive em {remote_path}")
        self.assertTrue(any(p.endswith("portal.json") for p in self.fake_drive.files))

    def test_07_execute_request_natural_language(self):
        res = self.engine.execute_request(self.portal_id, "ler o conteudo do portal")
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["plan"]["action"], "execute_workflow")
        self.assertEqual(res["plan"]["workflow_name"], "read_portal")
        res2 = self.engine.execute_request(self.portal_id, "pesquisar Produto C")
        self.assertTrue(res2["ok"], res2)
        self.assertIn("Produto C", res2["text"])

    def test_08_readonly_portal_blocks_interactions(self):
        ro = self.engine.register_portal("Portal Leitura", self.base, permissions={"max_level": "read"})
        try:
            res = self.engine.execute(ro["id"], "click", {"name": "Abrir modal"})
            self.assertFalse(res["ok"])
            self.assertTrue(res["blocked"])
            self.assertIn("Permissao insuficiente", res["reason"])
            res2 = self.engine.execute(ro["id"], "fill_form", {"fields": [{"name": "nome", "value": "X"}], "submit": True}, confirm=True)
            self.assertFalse(res2["ok"])
            self.assertTrue(res2["blocked"])
        finally:
            self.engine.delete_portal(ro["id"])

    def test_09_mcp_tools(self):
        from portal_engine.mcp.server import build_server

        server = build_server(self.engine)

        async def run():
            tools = await server.list_tools()
            names = {t.name for t in tools}
            expected = {
                "portal_register", "portal_discover", "portal_analyze", "portal_list",
                "portal_get_knowledge", "portal_search", "portal_navigate", "portal_read",
                "portal_click", "portal_fill_form", "portal_execute_workflow", "portal_download",
                "portal_upload", "portal_verify", "portal_refresh_knowledge", "portal_history",
                "portal_repair",
            }
            assert expected.issubset(names), expected - names

            async def call(name, args):
                result = await server.call_tool(name, args)
                return json.loads(result.content[0].text)

            listed = await call("portal_list", {})
            assert listed["ok"] and any(p["id"] == self.portal_id for p in listed["portals"])
            kn = await call("portal_get_knowledge", {"portal_id": self.portal_id})
            assert kn["ok"] and len(kn["pages"]) >= 4
            srch = await call("portal_search", {"portal_id": self.portal_id, "query": "produtos"})
            assert srch["ok"] and srch["results"]
            read = await call("portal_read", {"portal_id": self.portal_id, "url": self.base + "/sobre"})
            assert read["ok"] and "Sobre o portal" in read["text"]
            blocked = await call("portal_click", {"portal_id": self.portal_id, "name": "Excluir item", "confirm": True})
            assert blocked["ok"] is False and blocked.get("blocked") is True
            hist = await call("portal_history", {"portal_id": self.portal_id, "limit": 10})
            assert hist["ok"] and hist["history"]
            st = await call("portal_status", {})
            assert st["ok"] and st["portals_count"] >= 1
            return True

        self.assertTrue(asyncio.run(run()))

    def test_10_api_endpoints(self):
        from fastapi.testclient import TestClient
        from portal_engine.api import create_app

        client = TestClient(create_app(self.engine))
        r = client.get("/health")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["ok"])
        r = client.get("/portals")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(any(p["id"] == self.portal_id for p in r.json()["portals"]))
        r = client.get(f"/portals/{self.portal_id}/knowledge")
        self.assertEqual(r.status_code, 200)
        self.assertGreaterEqual(len(r.json()["pages"]), 4)
        r = client.post(f"/portals/{self.portal_id}/execute", json={"action": "read", "params": {"url": self.base + "/sobre"}})
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.json()["ok"])
        r = client.post(f"/portals/{self.portal_id}/request", json={"request": "pesquisar Produto C"})
        self.assertEqual(r.status_code, 200)
        self.assertIn("Produto C", r.json().get("text", ""))


if __name__ == "__main__":
    unittest.main(verbosity=2)
