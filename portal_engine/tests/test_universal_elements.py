"""Testes do motor universal: catalogo 100% elementos, shadow DOM, iframes, ARIA,
interacoes universais, API/MCP e planejamento em linguagem natural."""
from __future__ import annotations

import asyncio
import json
import shutil
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from portal_engine.config import Config
from portal_engine.core.engine import PortalEngine
from portal_engine.intelligence.workflow_planner import plan_request
from portal_engine.memory.google_drive import FakeDriveClient


def _frame_html(title: str = "Frame interno") -> str:
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>{title}</title></head>
<body><h1>{title}</h1><p>Conteudo dentro do frame.</p>
<label for="fi">Campo frame</label><input id="fi" name="frame_input" placeholder="Campo no frame">
<button type="button" id="fb" onclick="document.getElementById('fout').textContent='Botao frame clicado'">Botao frame</button>
<span id="fout">Frame inicial</span></body></html>"""


def _popup_html() -> str:
    return """<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Popup Universal</title></head>
<body><h1>Janela popup</h1><p>Conteudo da nova aba.</p></body></html>"""


def _universal_html(port2: int) -> str:
    return f"""<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Portal Universal</title>
<meta name="description" content="Portal universal de elementos para testes"></head><body>
<header id="top"><nav aria-label="Principal"><a href="#/rota1">Rota 1</a><a href="#/rota2">Rota 2</a><a href="/download">Baixar relatorio</a></nav></header>
<main>
<h1>Portal Universal</h1><h2>Secao de testes</h2><h3>Subsecao</h3>
<p>Bem-vindo ao portal universal de elementos.</p>
<div id="statusMsg" role="status">Pronto</div>
<div id="alertBox" role="alert">Aviso importante</div>
<button type="button" id="btnNormal" data-testid="btn-normal" onclick="document.getElementById('statusMsg').textContent='Botao clicado'">Botao normal</button>
<button type="button" id="btnDisabled" disabled>Desabilitado</button>
<button type="button" id="btnHidden" style="display:none">Oculto botao</button>
<div style="display:none"><input id="hiddenDivInput" name="oculto"></div>

<form id="formUniversal" action="/universal" method="post">
<label for="txt">Nome completo</label><input id="txt" name="nome" type="text" placeholder="Digite seu nome" required>
<label for="email">Email</label><input id="email" name="email" type="email">
<label for="pw">Senha</label><input id="pw" name="senha" type="password">
<input id="hid" name="token_hidden" type="hidden" value="abc123">
<label for="busca">Buscar termo</label><input id="busca" name="q" type="search" placeholder="Buscar">
<label for="tel">Telefone</label><input id="tel" name="tel" type="tel">
<label for="num">Quantidade</label><input id="num" name="num" type="number" min="1" max="10" value="2">
<label for="dt">Data</label><input id="dt" name="dt" type="date">
<label for="hr">Hora</label><input id="hr" name="hr" type="time">
<label for="rng">Nivel</label><input id="rng" name="rng" type="range" min="0" max="100" value="50">
<label for="cor">Cor</label><input id="cor" name="cor" type="color" value="#ff0000">
<label for="arq">Arquivo</label><input id="arq" name="arquivo" type="file">
<label for="des">Desativado</label><input id="des" name="des" type="text" disabled>
<label for="ro">Somente leitura</label><input id="ro" name="ro" type="text" readonly value="fixo">
<label for="pat">Codigo postal</label><input id="pat" name="cep" type="text" pattern="[0-9]{{5}}" required>
<label for="chk">Aceito os termos</label><input id="chk" name="aceite" type="checkbox" checked>
<label for="r1">Opcao 1</label><input id="r1" name="opcao" type="radio" value="1">
<label for="r2">Opcao 2</label><input id="r2" name="opcao" type="radio" value="2">
<label for="sel">Categoria</label>
<select id="sel" name="categoria"><optgroup label="Grupo A"><option value="a">Categoria A</option><option value="b">Categoria B</option></optgroup><option value="c">Categoria C</option></select>
<label for="obs">Observacoes</label><textarea id="obs" name="obs" placeholder="Escreva aqui"></textarea>
<button type="submit" id="btnSubmit">Enviar formulario</button>
</form>
<button type="button" id="chooseFile" onclick="document.getElementById('arq').click()">Escolher arquivo</button>

<div id="ce" contenteditable="true" aria-label="Editor livre">Texto inicial</div>
<div id="sw" role="switch" aria-checked="false" tabindex="0" onclick="this.setAttribute('aria-checked', this.getAttribute('aria-checked')==='true'?'false':'true')">Notificacoes</div>
<div id="cbox" role="checkbox" aria-checked="false" tabindex="0" onclick="this.setAttribute('aria-checked', this.getAttribute('aria-checked')==='true'?'false':'true')">Aceitar newsletter</div>
<div id="combo" role="combobox" aria-expanded="false" aria-controls="comboList" tabindex="0" onclick="document.getElementById('comboList').style.display='block'; this.setAttribute('aria-expanded','true')">Escolher cidade</div>
<ul id="comboList" role="listbox" style="display:none"><li role="option" id="opt1">Sao Paulo</li><li role="option" id="opt2">Rio de Janeiro</li></ul>
<div id="ddBtn" role="button" tabindex="0" onclick="document.getElementById('ddMenu').style.display='block'">Abrir dropdown custom</div>
<ul id="ddMenu" style="display:none"><li data-value="x">Item X</li><li data-value="y">Item Y</li></ul>

<div role="tablist">
<button role="tab" id="tab1" aria-selected="true" aria-controls="panel1" onclick="showTab(1)">Aba 1</button>
<button role="tab" id="tab2" aria-selected="false" aria-controls="panel2" onclick="showTab(2)">Aba 2</button>
</div>
<div role="tabpanel" id="panel1">Conteudo da aba 1</div>
<div role="tabpanel" id="panel2" style="display:none">Conteudo da aba 2</div>

<details id="det"><summary>Detalhes do produto</summary><p>Informacao expandida do acordeao.</p></details>

<button type="button" id="menuBtn" aria-haspopup="menu" aria-expanded="false" onclick="toggleMenu()">Abrir menu</button>
<div id="menuBox" role="menu" style="display:none"><button role="menuitem" id="mi1">Item menu 1</button><button role="menuitem" id="mi2">Item menu 2</button></div>

<button type="button" id="openModal" onclick="document.getElementById('modalBox').style.display='block'">Abrir modal universal</button>
<div id="modalBox" role="dialog" aria-modal="true" aria-label="Modal universal" style="display:none"><h2>Modal universal aberto</h2><button type="button" id="closeModal" onclick="document.getElementById('modalBox').style.display='none'">Fechar modal</button></div>

<div id="hoverTarget" onmouseenter="document.getElementById('hoverMenu').style.display='block'">Passe o mouse aqui</div>
<div id="hoverMenu" style="display:none">Menu hover visivel</div>

<div id="dragItem" draggable="true" ondragstart="event.dataTransfer.setData('text/plain','item-arrastado')">Arraste este item</div>
<div id="dropZone" ondragover="event.preventDefault()" ondrop="event.preventDefault(); document.getElementById('dropResult').textContent='Soltou: '+event.dataTransfer.getData('text/plain')">Solte aqui</div>
<div id="dropResult">Nada solto</div>

<div id="scrollBox" style="height:60px;overflow:auto;border:1px solid #ccc"><div style="height:400px">Conteudo rolavel</div></div>

<table id="tbl"><caption>Inventario universal</caption><thead><tr><th>Item</th><th>Valor</th><th>Acoes</th></tr></thead>
<tbody><tr><td>Item 1</td><td>10</td><td><button type="button">Ver</button></td></tr><tr><td>Item 2</td><td>20</td><td><button type="button">Ver</button></td></tr></tbody></table>
<div id="pager" class="pagination" aria-label="Paginacao"><a href="/universal?page=1">1</a><a href="/universal?page=2">2</a><a href="/universal?page=3">Proxima</a></div>

<video id="vid" controls poster="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="40" height="30"></video>
<audio id="aud" controls></audio>
<canvas id="cv" width="40" height="40"></canvas>
<svg id="svg1" width="20" height="20"><circle cx="10" cy="10" r="8" fill="red"/></svg>
<x-widget id="cw" data-role="custom-widget">Widget customizado</x-widget>
<div data-route="/spa/dashboard">Dashboard SPA</div>
<a href="#/rota1">Rota 1</a>
<div id="cookieBanner" class="cookie-banner">Usamos cookies para melhorar sua experiencia <button type="button" id="acceptCookies" onclick="document.getElementById('cookieBanner').style.display='none'">Aceitar cookies</button></div>
<button type="button" id="btnAlert" onclick="alert('Alerta universal')">Disparar alerta</button>
<button type="button" id="btnConfirm" onclick="confirm('Confirmar acao?')">Disparar confirm</button>
<button type="button" id="btnPrompt" onclick="prompt('Seu nome?','padrao')">Disparar prompt</button>
<button type="button" id="btnPopup" onclick="window.open('/popup','_blank')">Abrir popup</button>
<button type="button" id="btnLazy" onclick="document.getElementById('lazyArea').innerHTML='<p id=lazyLoaded>Conteudo carregado dinamicamente</p>'">Carregar mais</button>
<div id="lazyArea"></div>

<div id="shadowHost"></div>
<iframe id="sameFrame" title="Frame interno" src="/frame"></iframe>
<iframe id="crossFrame" title="Frame externo" src="http://127.0.0.1:{port2}/frame"></iframe>
</main>
<footer>Rodape universal</footer>
<script>
function showTab(n) {{
  document.getElementById('panel1').style.display = n === 1 ? 'block' : 'none';
  document.getElementById('panel2').style.display = n === 2 ? 'block' : 'none';
  document.getElementById('tab1').setAttribute('aria-selected', n === 1 ? 'true' : 'false');
  document.getElementById('tab2').setAttribute('aria-selected', n === 2 ? 'true' : 'false');
}}
function toggleMenu() {{
  var m = document.getElementById('menuBox');
  var open = m.style.display === 'block';
  m.style.display = open ? 'none' : 'block';
  document.getElementById('menuBtn').setAttribute('aria-expanded', open ? 'false' : 'true');
}}
document.addEventListener('keydown', function(e) {{
  if (e.key === 'Escape') {{
    document.getElementById('modalBox').style.display = 'none';
    document.getElementById('menuBox').style.display = 'none';
  }}
}});
(function() {{
  const host = document.getElementById('shadowHost');
  const root = host.attachShadow({{mode: 'open'}});
  root.innerHTML = '<div><label for="si">Nome shadow</label><input id="si" name="shadow_nome" placeholder="Shadow input"><button id="sb" type="button">Botao shadow</button><span id="shadowOut">Shadow inicial</span></div>';
  root.getElementById('sb').addEventListener('click', function() {{
    root.getElementById('shadowOut').textContent = 'Shadow clicado';
  }});
}})();
</script>
</body></html>"""


class UniversalHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        return

    def _send(self, code: int, body: str, ctype: str = "text/html; charset=utf-8"):
        data = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):  # noqa: N802
        path = urlparse(self.path).path
        if path == "/universal":
            self._send(200, _universal_html(UniversalElementsTests.port2))
        elif path == "/frame":
            self._send(200, _frame_html("Frame interno"))
        elif path == "/popup":
            self._send(200, _popup_html())
        elif path == "/download":
            body = b"relatorio universal\n"
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Disposition", 'attachment; filename="universal.txt"')
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        elif path == "/api/items":
            self._send(200, json.dumps({"items": [{"nome": "Item 1"}]}), "application/json")
        else:
            self._send(404, "<html><head><title>404</title></head><body>404</body></html>")

    def do_POST(self):  # noqa: N802
        length = int(self.headers.get("Content-Length") or 0)
        if length:
            self.rfile.read(length)
        self._send(200, "<html><head><title>Enviado</title></head><body><h1>Formulario recebido</h1></body></html>")


class Frame2Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        return

    def do_GET(self):  # noqa: N802
        body = _frame_html("Frame externo").encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


class UniversalElementsTests(unittest.TestCase):
    port2 = 0

    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), UniversalHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.server2 = ThreadingHTTPServer(("127.0.0.1", 0), Frame2Handler)
        cls.port2 = cls.server2.server_address[1]
        cls.thread2 = threading.Thread(target=cls.server2.serve_forever, daemon=True)
        cls.thread2.start()
        cls.base = f"http://127.0.0.1:{cls.port}"
        cls.tmp = tempfile.mkdtemp(prefix="portal_engine_universal_")
        cls.config = Config.from_env(
            data_dir=Path(cls.tmp) / "data",
            vault_dir=Path(cls.tmp) / "vault",
            model_mode="heuristic",
            root_dir=Path(__file__).resolve().parents[2],
        )
        cls.fake_drive = FakeDriveClient(cls.config)
        cls.engine = PortalEngine(cls.config, drive_client=cls.fake_drive)
        cls.portal = cls.engine.register_portal(
            "Portal Universal", cls.base + "/universal",
            permissions={
                "max_level": "critical", "allow_change": True, "allow_upload": True,
                "allow_critical": True, "require_confirmation": False,
            },
        )
        cls.portal_id = cls.portal["id"]

    @classmethod
    def tearDownClass(cls):
        try:
            cls.engine.close()
        finally:
            for srv in (cls.server, cls.server2):
                srv.shutdown()
                srv.server_close()
            shutil.rmtree(cls.tmp, ignore_errors=True)

    def test_01_discover_universal_catalog(self):
        res = self.engine.discover_portal(
            self.portal_id, max_pages=2, max_depth=1, include_screenshots=False,
            explore_dynamic=True, max_safe_clicks=6, login=False,
        )
        self.assertTrue(res["ok"], res)
        self.assertGreaterEqual(res["elements_catalog"], 40, res)
        self.assertGreaterEqual(res["elements"], 40, res)
        self.assertGreaterEqual(res["pages_discovered"], 1, res)

        kn = self.engine.get_knowledge(self.portal_id)
        page = next(p for p in kn["pages"] if p["url"].endswith("/universal"))
        catalog = page.get("elements_catalog") or []
        self.assertGreaterEqual(len(catalog), 40)
        kinds = {e.get("kind") for e in catalog}
        expected_kinds = {
            "heading", "nav", "link", "input", "hidden_input", "checkbox", "radio", "range",
            "color", "date", "file", "select", "textarea", "button", "form", "label",
            "switch", "combobox", "listbox", "option", "tab", "tabpanel", "menu", "menuitem",
            "details", "summary", "table", "dialog", "cookies_banner", "scroll_container",
            "pagination", "video", "canvas", "svg", "custom", "iframe", "contenteditable",
        }
        missing = expected_kinds - kinds
        self.assertFalse(missing, f"kinds ausentes no catalogo universal: {missing}")
        self.assertGreaterEqual(len(page.get("frames") or []), 2, page.get("frames"))
        self.assertGreaterEqual(len(page.get("shadow_hosts") or []), 1, page.get("shadow_hosts"))
        self.assertGreaterEqual(len(page.get("tabs") or []), 2, page.get("tabs"))
        self.assertGreaterEqual(len(page.get("menus") or []), 1, page.get("menus"))
        self.assertGreaterEqual(len(page.get("media") or []), 1, page.get("media"))
        self.assertGreaterEqual(len(page.get("custom_elements") or []), 1, page.get("custom_elements"))
        self.assertGreaterEqual(len(page.get("landmarks") or []), 1, page.get("landmarks"))
        self.assertGreaterEqual(len(page.get("scroll_containers") or []), 1, page.get("scroll_containers"))
        self.assertGreaterEqual(len(page.get("pagination") or []), 1, page.get("pagination"))
        self.assertGreaterEqual(len(page.get("validation") or []), 1, page.get("validation"))
        self.assertGreaterEqual(len(page.get("cookies_banner") or []), 1, page.get("cookies_banner"))
        self.assertGreaterEqual(len(page.get("route_hints") or []), 1, page.get("route_hints"))
        self.assertTrue(page.get("element_counts") or {})
        self.assertTrue(page.get("dom_counts") or {})
        self.assertGreater((page.get("metadata") or {}).get("total_dom_elements") or 0, 100)

        # elementos em shadow DOM e iframe preservam caminhos
        shadow_els = [e for e in catalog if e.get("shadow_path")]
        frame_els = [e for e in catalog if e.get("frame_path")]
        self.assertTrue(shadow_els, "nenhum elemento com shadow_path")
        self.assertTrue(frame_els, "nenhum elemento com frame_path")
        self.assertTrue(any(e.get("name") == "Botao shadow" for e in shadow_els))
        self.assertTrue(any(e.get("name") == "Campo frame" for e in frame_els))

        # exploracao dinamica revelou abas, acordeao, combobox, modal, menu e dropdown
        interactions = (page.get("metadata") or {}).get("interactions") or []
        reasons = {i.get("reason") for i in interactions if i.get("type") == "reveal"}
        self.assertTrue(reasons & {"tab", "accordion", "combobox", "reveal_button"}, interactions)
        merged_text = page.get("content_text") or ""
        self.assertIn("Conteudo da aba 2", merged_text)
        self.assertIn("Informacao expandida do acordeao", merged_text)
        self.assertIn("Sao Paulo", merged_text)
        self.assertIn("Modal universal aberto", merged_text)

        # catalogo no banco: filtros e busca
        switches = self.engine.elements(self.portal_id, kind="switch")
        self.assertTrue(switches["ok"])
        self.assertGreaterEqual(switches["total"], 1, switches)
        shadow_q = self.engine.elements(self.portal_id, q="shadow")
        self.assertTrue(shadow_q["ok"])
        self.assertGreaterEqual(shadow_q["total"], 1, shadow_q)
        self.assertTrue(any("shadow" in json.dumps(e, ensure_ascii=False).lower() for e in shadow_q["elements"]))

    def test_02_inspect_and_api_elements(self):
        from fastapi.testclient import TestClient

        from portal_engine.api import create_app

        client = TestClient(create_app(self.engine))
        r = client.post(f"/portals/{self.portal_id}/inspect", json={"url": self.base + "/universal", "limit": 120, "save": True})
        self.assertEqual(r.status_code, 200)
        data = r.json()
        self.assertTrue(data["ok"], data)
        self.assertGreaterEqual(data["elements_total"], 40, data)
        self.assertGreaterEqual(len(data["elements"]), 40, data)
        self.assertGreaterEqual(len(data["frames"]), 2, data["frames"])
        self.assertGreaterEqual(len(data["shadow_hosts"]), 1, data["shadow_hosts"])
        self.assertTrue(data.get("element_counts"))
        self.assertIn("network", data)
        self.assertIn("console", data)
        self.assertTrue(data.get("saved"), data)
        self.assertGreaterEqual(data.get("saved_elements") or 0, 40)

        r2 = client.get(f"/portals/{self.portal_id}/elements", params={"kind": "button", "limit": 5})
        self.assertEqual(r2.status_code, 200)
        el = r2.json()
        self.assertTrue(el["ok"], el)
        self.assertGreaterEqual(el["total"], 1)
        self.assertLessEqual(el["count"], 5)
        self.assertIn("button", el["by_kind"])
        self.assertTrue(all(e["kind"] == "button" for e in el["elements"]))

        r3 = client.get(f"/portals/{self.portal_id}/elements", params={"q": "Modal universal", "limit": 20})
        self.assertEqual(r3.status_code, 200)
        self.assertGreaterEqual(r3.json()["total"], 1)

        # inspecao via linguagem natural
        req = self.engine.execute_request(self.portal_id, "inspecionar elementos do portal")
        self.assertTrue(req["ok"], req)
        self.assertEqual(req["plan"]["action"], "inspect")
        self.assertGreaterEqual(req.get("elements_total") or 0, 40)

    def test_03_universal_interactions_sequence(self):
        steps = [
            {"action": "fill", "selector": "#txt", "value": "Maria Silva"},
            {"action": "fill", "selector": "#obs", "value": "Observacao universal"},
            {"action": "fill", "selector": "#ce", "value": "Editavel atualizado"},
            {"action": "select", "selector": "#sel", "value": "b"},
            {"action": "check", "selector": "#chk"},
            {"action": "check", "selector": "#sw"},
            {"action": "check", "selector": "#cbox"},
            {"action": "radio", "selector": "#r2"},
            {"action": "hover", "selector": "#hoverTarget"},
            {"action": "click", "selector": "#tab2"},
            {"action": "click", "selector": "#openModal"},
            {"action": "wait", "text": "Modal universal aberto"},
            {"action": "press_key", "key": "Escape"},
            {"action": "scroll", "direction": "down", "amount": 300},
            {"action": "wait", "ms": 50},
            {"action": "screenshot", "selector": "#tbl"},
            {"action": "evaluate", "script": "() => ({nome: document.querySelector('#txt').value, obs: document.querySelector('#obs').value, ce: document.querySelector('#ce').innerText.trim(), sel: document.querySelector('#sel').value, chk: document.querySelector('#chk').checked, sw: document.querySelector('#sw').getAttribute('aria-checked'), cbox: document.querySelector('#cbox').getAttribute('aria-checked'), r2: document.querySelector('#r2').checked, tab2: document.querySelector('#panel2').style.display, modal: document.querySelector('#modalBox').style.display})"},
            {"action": "uncheck", "selector": "#chk"},
            {"action": "evaluate", "script": "() => document.querySelector('#chk').checked"},
        ]
        res = self.engine.execute(self.portal_id, "sequence", {"url": self.base + "/universal", "steps": steps})
        self.assertTrue(res["ok"], json.dumps(res, ensure_ascii=False)[:3000])
        step_results = res["steps"]
        self.assertEqual(len(step_results), len(steps))
        for sr in step_results:
            self.assertTrue(sr.get("ok"), sr)

        state_step = next(s for s in step_results if s.get("action") == "evaluate" and isinstance(s.get("result"), dict))
        state = state_step["result"]
        self.assertEqual(state["nome"], "Maria Silva")
        self.assertEqual(state["obs"], "Observacao universal")
        self.assertEqual(state["ce"], "Editavel atualizado")
        self.assertEqual(state["sel"], "b")
        self.assertTrue(state["chk"])
        self.assertEqual(state["sw"], "true")
        self.assertEqual(state["cbox"], "true")
        self.assertTrue(state["r2"])
        self.assertEqual(state["tab2"], "block")
        self.assertEqual(state["modal"], "none")
        self.assertIn("Menu hover visivel", res.get("text") or "")
        shot_step = next(s for s in step_results if s.get("action") == "screenshot")
        self.assertTrue(Path(shot_step["path"]).is_file(), shot_step)
        uncheck_step = next(s for s in step_results if s.get("action") == "evaluate" and s.get("result") is False)
        self.assertIs(uncheck_step["result"], False)

    def test_04_iframe_shadow_extract_and_attributes(self):
        steps = [
            {"action": "fill", "selector": {"frame_path": ["#sameFrame"], "id": "fi", "tag": "input"}, "value": "Dentro do frame"},
            {"action": "click", "selector": {"shadow_path": ["#shadowHost"], "id": "sb", "tag": "button"}},
            {"action": "extract", "type": "table", "selector": "#tbl"},
            {"action": "extract", "type": "attributes", "selector": "#btnNormal", "attrs": ["data-testid", "id"]},
            {"action": "evaluate", "script": "() => document.querySelector('#shadowHost').shadowRoot.querySelector('#shadowOut').textContent"},
            {"action": "evaluate", "script": "() => document.querySelector('#sameFrame').contentDocument.querySelector('#fi').value"},
        ]
        res = self.engine.execute(self.portal_id, "sequence", {"url": self.base + "/universal", "steps": steps})
        self.assertTrue(res["ok"], json.dumps(res, ensure_ascii=False)[:3000])
        sr = res["steps"]
        table_step = next(s for s in sr if s.get("action") == "extract" and s.get("type") == "table")
        self.assertEqual(table_step["data"]["headers"], ["Item", "Valor", "Acoes"])
        self.assertEqual(table_step["data"]["count"], 2)
        self.assertEqual(table_step["data"]["rows"][0][0], "Item 1")
        attr_step = next(s for s in sr if s.get("action") == "extract" and s.get("type") == "attributes")
        self.assertEqual(attr_step["data"]["attributes"].get("data-testid"), "btn-normal")
        evals = [s for s in sr if s.get("action") == "evaluate"]
        self.assertEqual(evals[0]["result"], "Shadow clicado")
        self.assertEqual(evals[1]["result"], "Dentro do frame")

    def test_05_dialog_popup_tab_drag_and_upload_chooser(self):
        steps = [
            {"action": "dialog", "accept": True, "trigger": "Disparar confirm"},
            {"action": "dialog", "accept": True, "prompt_text": "Ana", "trigger": "Disparar prompt"},
            {"action": "click", "selector": "#btnPopup"},
            {"action": "wait", "ms": 300},
            {"action": "tab", "op": "list"},
            {"action": "tab", "op": "switch", "target": "popup"},
            {"action": "evaluate", "script": "() => location.pathname"},
            {"action": "tab", "op": "close", "target": "popup"},
            {"action": "tab", "op": "list"},
            {"action": "drag_and_drop", "source_selector": "#dragItem", "target_selector": "#dropZone"},
            {"action": "extract", "type": "text", "selector": "#dropResult"},
        ]
        res = self.engine.execute(self.portal_id, "sequence", {"url": self.base + "/universal", "steps": steps})
        self.assertTrue(res["ok"], json.dumps(res, ensure_ascii=False)[:3000])
        sr = res["steps"]
        dialogs = [d for s in sr if s.get("action") == "dialog" for d in (s.get("dialogs") or [])]
        self.assertTrue(any(d.get("type") == "confirm" and d.get("accepted") for d in dialogs), dialogs)
        self.assertTrue(any(d.get("type") == "prompt" and d.get("prompt_text") == "Ana" for d in dialogs), dialogs)
        tab_lists = [s for s in sr if s.get("action") == "tab" and s.get("tabs") is not None]
        self.assertGreaterEqual(tab_lists[0]["count"], 2, tab_lists[0])
        self.assertGreaterEqual(tab_lists[-1]["count"], 1)
        eval_step = next(s for s in sr if s.get("action") == "evaluate")
        self.assertEqual(eval_step["result"], "/popup")
        drop_step = next(s for s in sr if s.get("action") == "extract" and s.get("type") == "text")
        self.assertIn("Soltou: item-arrastado", drop_step["data"]["text"])

        # upload via file chooser (botao que abre input file)
        tmp_file = Path(self.tmp) / "universal_upload.txt"
        tmp_file.write_text("arquivo universal", encoding="utf-8")
        up = self.engine.execute(
            self.portal_id, "upload",
            {"url": self.base + "/universal", "selector": "#chooseFile", "file_path": str(tmp_file)},
        )
        self.assertTrue(up["ok"], up)
        self.assertEqual(up.get("mode"), "filechooser")
        self.assertTrue(up.get("uploaded"))

        # evaluate seguro bloqueia rede/storage
        blocked = self.engine.execute(self.portal_id, "evaluate", {"url": self.base + "/universal", "script": "() => fetch('/api/items')"})
        self.assertFalse(blocked["ok"])
        self.assertIn("Script bloqueado", blocked.get("error") or "")
        safe = self.engine.execute(self.portal_id, "evaluate", {"url": self.base + "/universal", "script": "() => document.title"})
        self.assertTrue(safe["ok"], safe)
        self.assertEqual(safe["result"], "Portal Universal")

    def test_06_planner_natural_language(self):
        portal = self.engine.db.get_portal(self.portal_id)
        knowledge = self.engine.get_knowledge(self.portal_id)
        cases = [
            ("inspecionar elementos do portal", "inspect", "read"),
            ("listar elementos aprendidos", "elements", "read"),
            ("extrair a tabela de produtos", "extract", "read"),
            ("tirar screenshot da pagina", "screenshot", "read"),
            ("listar abas abertas", "tab", "read"),
            ("aceitar o dialogo", "dialog", "interact"),
            ("rolar a pagina 300 px", "scroll", "read"),
            ("aguardar 2 segundos", "wait", "read"),
            ("pressionar Enter", "press_key", "interact"),
            ("selecionar Categoria B em Categoria", "select", "interact"),
            ("marcar Aceito os termos", "check", "interact"),
            ("desmarcar Aceito os termos", "uncheck", "interact"),
            ("passar o mouse em Menu", "hover", "interact"),
            ("arrastar Item 1 para Area", "drag_and_drop", "interact"),
            ("aprovar acesso chal_abc codigo 123456", "auth_approve", "change"),
            ("rejeitar acesso chal_abc", "auth_reject", "change"),
            ("listar desafios de autenticacao", "auth_list", "read"),
            ("executar script () => document.title", "evaluate", "read"),
        ]
        for text, expected_action, expected_risk in cases:
            plan = plan_request(portal, knowledge, text, None)
            self.assertEqual(plan["action"], expected_action, f"{text!r} -> {plan}")
            self.assertEqual(plan["risk"], expected_risk, f"{text!r} -> {plan}")
        p = plan_request(portal, knowledge, "aprovar acesso chal_abc codigo 123456", None)
        self.assertEqual(p["params"].get("challenge_id"), "chal_abc")
        self.assertEqual(p["params"].get("code"), "123456")
        p2 = plan_request(portal, knowledge, "extrair a tabela de produtos", None)
        self.assertEqual(p2["params"].get("type"), "table")
        p3 = plan_request(portal, knowledge, "aguardar 2 segundos", None)
        self.assertEqual(p3["params"].get("ms"), 2000)
        p4 = plan_request(portal, knowledge, "rolar a pagina 300 px", None)
        self.assertEqual(p4["params"].get("amount"), 300)

    def test_07_mcp_universal_tools(self):
        from portal_engine.mcp.server import build_server

        server = build_server(self.engine)

        async def run():
            tools = await server.list_tools()
            names = {t.name for t in tools}
            expected = {
                "portal_inspect", "portal_elements", "portal_act", "portal_check", "portal_hover",
                "portal_press_key", "portal_scroll", "portal_wait", "portal_drag", "portal_dialog",
                "portal_tab", "portal_extract", "portal_screenshot", "portal_evaluate", "portal_sequence",
                "portal_auth_challenges", "portal_auth_approve", "portal_auth_reject",
            }
            missing = expected - names
            assert not missing, missing

            async def call(name, args):
                result = await server.call_tool(name, args)
                return json.loads(result.content[0].text)

            els = await call("portal_elements", {"portal_id": self.portal_id, "limit": 10})
            assert els["ok"] and els["count"] <= 10 and els["total"] >= 40, els
            ev = await call("portal_evaluate", {"portal_id": self.portal_id, "url": self.base + "/universal", "script": "() => document.title"})
            assert ev["ok"] and ev["result"] == "Portal Universal", ev
            ex = await call("portal_extract", {"portal_id": self.portal_id, "url": self.base + "/universal", "type": "table", "selector": "#tbl"})
            assert ex["ok"] and ex["data"]["count"] == 2, ex
            tabs = await call("portal_tab", {"portal_id": self.portal_id, "action": "list"})
            assert tabs["ok"] and tabs["count"] >= 1, tabs
            return True

        self.assertTrue(asyncio.run(run()))


if __name__ == "__main__":
    unittest.main(verbosity=2)
