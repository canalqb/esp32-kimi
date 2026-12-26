"""Servidor MCP do Portal Engine (stdio, SSE ou Streamable HTTP)."""
from __future__ import annotations

import argparse
import json
from typing import Any, Dict, List, Optional

from mcp.server.mcpserver import MCPServer

from ..core.engine import PortalEngine


def build_server(engine: Optional[PortalEngine] = None) -> MCPServer:
    eng = engine or PortalEngine()
    server = MCPServer(
        name="portal-engine",
        title="CanalQb Portal Engine",
        description="Motor Inteligente de Aprendizado e Automacao de Portais (CanalQb)",
        instructions=(
            "Use as ferramentas portal_* para cadastrar, descobrir, analisar e operar portais cadastrados. "
            "Acoes de alteracao (change) e criticas (critical) exigem confirm=true e permissao adequada. "
            "Nunca tente contornar CAPTCHA, MFA ou controles de acesso."
        ),
        version="0.3.0",
    )

    def safe(fn):
        try:
            return fn()
        except Exception as exc:
            return {"ok": False, "error": f"{type(exc).__name__}: {exc}"[:500]}

    @server.tool(name="portal_register", description="Cadastra um portal (URL, credenciais opcionais no cofre local, permissoes).")
    def portal_register(
        name: str,
        url: str,
        username: Optional[str] = None,
        password: Optional[str] = None,
        kind: str = "auto",
        description: str = "",
        allow_self_signed: bool = False,
        permissions: Optional[Dict[str, Any]] = None,
        login_url: Optional[str] = None,
        selectors: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        return safe(lambda: {"ok": True, "portal": eng.register_portal(
            name, url, username=username, password=password, kind=kind, description=description,
            allow_self_signed=allow_self_signed, permissions=permissions, login_url=login_url, selectors=selectors,
        )})

    @server.tool(name="portal_list", description="Lista os portais cadastrados (sem segredos).")
    def portal_list() -> Dict[str, Any]:
        return safe(lambda: {"ok": True, "portals": eng.list_portals()})

    @server.tool(name="portal_discover", description="Abre o portal com Playwright, autentica se houver credenciais e coleta paginas, todos os elementos (shadow DOM/iframes/ARIA), screenshots e conhecimento. Se houver 2FA/OAuth/PIN/codigo/link/CAPTCHA, cria um desafio para aprovacao do admin.")
    def portal_discover(
        portal_id: str,
        max_pages: int = 25,
        max_depth: int = 2,
        include_screenshots: bool = True,
        allow_safe_clicks: bool = False,
        explore_dynamic: bool = True,
        max_safe_clicks: int = 3,
        login: bool = True,
        sync_drive: bool = False,
        refresh: bool = False,
    ) -> Dict[str, Any]:
        return safe(lambda: eng.discover_portal(
            portal_id, max_pages=max_pages, max_depth=max_depth, include_screenshots=include_screenshots,
            allow_safe_clicks=allow_safe_clicks, explore_dynamic=explore_dynamic, max_safe_clicks=max_safe_clicks,
            login=login, sync_drive=sync_drive, refresh=refresh,
        ))

    @server.tool(name="portal_analyze", description="Analisa paginas descobertas com o modelo instalado (ou heuristica) e gera resumos, regras e workflows.")
    def portal_analyze(portal_id: str, use_model: bool = True) -> Dict[str, Any]:
        return safe(lambda: eng.analyze_portal(portal_id, use_model=use_model))

    @server.tool(name="portal_get_knowledge", description="Retorna o conhecimento completo do portal (paginas, elementos, workflows, regras, testes, historico).")
    def portal_get_knowledge(portal_id: str) -> Dict[str, Any]:
        return safe(lambda: {"ok": True, **eng.get_knowledge(portal_id)})

    @server.tool(name="portal_search", description="Pesquisa no conhecimento dos portais (portal_id='all' para todos).")
    def portal_search(portal_id: str, query: str, limit: int = 20) -> Dict[str, Any]:
        return safe(lambda: {"ok": True, "query": query, "results": eng.search_knowledge(portal_id, query, limit=limit)})

    @server.tool(name="portal_navigate", description="Navega para uma URL do portal (somente leitura).")
    def portal_navigate(portal_id: str, url: Optional[str] = None, confirm: bool = False) -> Dict[str, Any]:
        return safe(lambda: eng.execute(portal_id, "navigate", {"url": url} if url else {}, confirm=confirm, via="mcp"))

    @server.tool(name="portal_read", description="Le o conteudo de uma pagina do portal (texto, titulos, tabelas, links).")
    def portal_read(portal_id: str, url: Optional[str] = None, selector: Optional[str] = None) -> Dict[str, Any]:
        params: Dict[str, Any] = {}
        if url:
            params["url"] = url
        if selector:
            params["selector"] = selector
        return safe(lambda: eng.execute(portal_id, "read", params, via="mcp"))

    @server.tool(name="portal_click", description="Clica em um elemento por seletor ou nome. Acoes de alteracao/criticas exigem confirm=true e permissao.")
    def portal_click(portal_id: str, selector: Optional[str] = None, name: Optional[str] = None, url: Optional[str] = None, confirm: bool = False) -> Dict[str, Any]:
        params: Dict[str, Any] = {}
        if selector:
            params["selector"] = selector
        if name:
            params["name"] = name
        if url:
            params["url"] = url
        return safe(lambda: eng.execute(portal_id, "click", params, confirm=confirm, via="mcp"))

    @server.tool(name="portal_fill_form", description="Preenche campos de um formulario. submit=true envia o formulario e exige confirm=true e permissao change.")
    def portal_fill_form(portal_id: str, fields: List[Dict[str, Any]], url: Optional[str] = None, submit: bool = False, submit_selector: Optional[str] = None, confirm: bool = False) -> Dict[str, Any]:
        params: Dict[str, Any] = {"fields": fields, "submit": submit}
        if url:
            params["url"] = url
        if submit_selector:
            params["submit_selector"] = submit_selector
        return safe(lambda: eng.execute(portal_id, "fill_form", params, confirm=confirm, via="mcp"))

    @server.tool(name="portal_execute_workflow", description="Executa um workflow aprendido do portal. Workflows change/critical exigem confirm=true e permissao.")
    def portal_execute_workflow(portal_id: str, workflow: str, params: Optional[Dict[str, Any]] = None, confirm: bool = False) -> Dict[str, Any]:
        payload = dict(params or {})
        payload["workflow"] = workflow
        return safe(lambda: eng.execute(portal_id, "execute_workflow", payload, confirm=confirm, via="mcp"))

    @server.tool(name="portal_download", description="Baixa um arquivo do portal por URL ou elemento.")
    def portal_download(portal_id: str, url: Optional[str] = None, selector: Optional[str] = None, name: Optional[str] = None) -> Dict[str, Any]:
        params: Dict[str, Any] = {}
        if url:
            params["url"] = url
        if selector:
            params["selector"] = selector
        if name:
            params["name"] = name
        return safe(lambda: eng.execute(portal_id, "download", params, via="mcp"))

    @server.tool(name="portal_upload", description="Envia um arquivo local para o portal (exige permissao change e confirm=true).")
    def portal_upload(portal_id: str, selector: str, file_path: str, submit: bool = False, confirm: bool = False) -> Dict[str, Any]:
        return safe(lambda: eng.execute(portal_id, "upload", {"selector": selector, "file_path": file_path, "submit": submit}, confirm=confirm, via="mcp"))

    @server.tool(name="portal_verify", description="Verifica o portal/pagina com checagens (url_contains, title_contains, text_contains, selector_visible, table_min_rows, no_error).")
    def portal_verify(portal_id: str, checks: Optional[List[Dict[str, Any]]] = None, url: Optional[str] = None) -> Dict[str, Any]:
        return safe(lambda: eng.verify_portal(portal_id, checks=checks, url=url))

    @server.tool(name="portal_refresh_knowledge", description="Redescobre o portal, detecta mudancas e atualiza o conhecimento sem apagar o historico.")
    def portal_refresh_knowledge(portal_id: str, sync_drive: bool = False) -> Dict[str, Any]:
        return safe(lambda: eng.refresh_knowledge(portal_id, sync_drive=sync_drive))

    @server.tool(name="portal_history", description="Retorna o historico de mudancas e execucoes do portal.")
    def portal_history(portal_id: str, limit: int = 50) -> Dict[str, Any]:
        return safe(lambda: {"ok": True, "history": eng.history(portal_id, limit=limit), "executions": eng.executions(portal_id, limit=limit)})

    @server.tool(name="portal_repair", description="Revalida elementos e repara seletores que mudaram no site.")
    def portal_repair(portal_id: str, element: Optional[str] = None, url: Optional[str] = None) -> Dict[str, Any]:
        return safe(lambda: eng.repair_portal(portal_id, element=element, url=url))

    @server.tool(name="portal_execute_request", description="Interpreta um pedido em linguagem natural e executa no portal (com confirmacao para alteracoes).")
    def portal_execute_request(portal_id: str, request: str, confirm: bool = False) -> Dict[str, Any]:
        return safe(lambda: eng.execute_request(portal_id, request, confirm=confirm, via="mcp"))

    @server.tool(name="portal_sync_drive", description="Sincroniza o conhecimento (sem segredos) com o Google Drive.")
    def portal_sync_drive(portal_id: Optional[str] = None) -> Dict[str, Any]:
        return safe(lambda: eng.sync_drive(portal_id))

    @server.tool(name="portal_status", description="Mostra status do Portal Engine, modelo, Drive e contagens.")
    def portal_status() -> Dict[str, Any]:
        return safe(lambda: eng.status())

    # -- catalogo universal / acoes ampliadas ----------------------------
    @server.tool(name="portal_inspect", description="Inspeciona uma pagina ao vivo e retorna o catalogo universal de elementos (shadow DOM, iframes, ARIA, tabelas, menus, midia, canvas, etc). save=true atualiza o banco.")
    def portal_inspect(portal_id: str, url: Optional[str] = None, limit: int = 500, save: bool = False) -> Dict[str, Any]:
        params: Dict[str, Any] = {"limit": limit, "save": save}
        if url:
            params["url"] = url
        return safe(lambda: eng.inspect_portal(portal_id, params))

    @server.tool(name="portal_elements", description="Lista/filtra o catalogo universal de elementos aprendidos do portal.")
    def portal_elements(portal_id: str, kind: Optional[str] = None, query: Optional[str] = None, page_id: Optional[str] = None, limit: int = 200, offset: int = 0) -> Dict[str, Any]:
        return safe(lambda: eng.elements(portal_id, kind=kind, q=query, page_id=page_id, limit=limit, offset=offset))

    @server.tool(name="portal_act", description="Executa uma acao universal (click, fill, select, check, uncheck, radio, hover, press_key, scroll, wait, drag_and_drop, dialog, tab, extract, screenshot, evaluate, inspect) em qualquer elemento.")
    def portal_act(portal_id: str, action: str, params: Optional[Dict[str, Any]] = None, confirm: bool = False) -> Dict[str, Any]:
        payload = dict(params or {})
        payload["action"] = action
        return safe(lambda: eng.execute(portal_id, "act", payload, confirm=confirm, via="mcp"))

    @server.tool(name="portal_check", description="Marca/desmarca checkbox, radio ou switch (checked=true/false).")
    def portal_check(portal_id: str, selector: Optional[str] = None, name: Optional[str] = None, checked: bool = True, url: Optional[str] = None, confirm: bool = False) -> Dict[str, Any]:
        params: Dict[str, Any] = {"checked": checked}
        if selector:
            params["selector"] = selector
        if name:
            params["name"] = name
        if url:
            params["url"] = url
        return safe(lambda: eng.execute(portal_id, "check", params, confirm=confirm, via="mcp"))

    @server.tool(name="portal_hover", description="Passa o mouse sobre um elemento (menus, tooltips).")
    def portal_hover(portal_id: str, selector: Optional[str] = None, name: Optional[str] = None, url: Optional[str] = None) -> Dict[str, Any]:
        params: Dict[str, Any] = {}
        if selector:
            params["selector"] = selector
        if name:
            params["name"] = name
        if url:
            params["url"] = url
        return safe(lambda: eng.execute(portal_id, "hover", params, via="mcp"))

    @server.tool(name="portal_press_key", description="Pressiona uma tecla ou atalho (ex.: Enter, Escape, Control+A).")
    def portal_press_key(portal_id: str, key: str, selector: Optional[str] = None, url: Optional[str] = None) -> Dict[str, Any]:
        params: Dict[str, Any] = {"key": key}
        if selector:
            params["selector"] = selector
        if url:
            params["url"] = url
        return safe(lambda: eng.execute(portal_id, "press_key", params, via="mcp"))

    @server.tool(name="portal_scroll", description="Rola a pagina ou um container (direction=down/up/top/bottom, amount em pixels).")
    def portal_scroll(portal_id: str, direction: str = "down", amount: int = 600, selector: Optional[str] = None, url: Optional[str] = None) -> Dict[str, Any]:
        params: Dict[str, Any] = {"direction": direction, "amount": amount}
        if selector:
            params["selector"] = selector
        if url:
            params["url"] = url
        return safe(lambda: eng.execute(portal_id, "scroll", params, via="mcp"))

    @server.tool(name="portal_wait", description="Aguarda um seletor, texto, URL ou tempo (ms).")
    def portal_wait(portal_id: str, selector: Optional[str] = None, text: Optional[str] = None, url_contains: Optional[str] = None, ms: int = 0, url: Optional[str] = None) -> Dict[str, Any]:
        params: Dict[str, Any] = {"ms": ms}
        if selector:
            params["selector"] = selector
        if text:
            params["text"] = text
        if url_contains:
            params["url_contains"] = url_contains
        if url:
            params["url"] = url
        return safe(lambda: eng.execute(portal_id, "wait", params, via="mcp"))

    @server.tool(name="portal_drag", description="Arrasta um elemento de origem para um destino (drag and drop).")
    def portal_drag(portal_id: str, source_selector: str, target_selector: str, url: Optional[str] = None, confirm: bool = False) -> Dict[str, Any]:
        params: Dict[str, Any] = {"source_selector": source_selector, "target_selector": target_selector}
        if url:
            params["url"] = url
        return safe(lambda: eng.execute(portal_id, "drag_and_drop", params, confirm=confirm, via="mcp"))

    @server.tool(name="portal_dialog", description="Define aceitar/cancelar alert/confirm/prompt e opcionalmente dispara um elemento que abre o dialogo.")
    def portal_dialog(portal_id: str, accept: bool = True, prompt_text: Optional[str] = None, trigger_selector: Optional[str] = None, trigger_name: Optional[str] = None, url: Optional[str] = None, confirm: bool = False) -> Dict[str, Any]:
        params: Dict[str, Any] = {"accept": accept}
        if prompt_text is not None:
            params["prompt_text"] = prompt_text
        if trigger_selector:
            params["selector"] = trigger_selector
        if trigger_name:
            params["name"] = trigger_name
        if url:
            params["url"] = url
        return safe(lambda: eng.execute(portal_id, "dialog", params, confirm=confirm, via="mcp"))

    @server.tool(name="portal_tab", description="Lista, troca ou fecha abas/popups do navegador (action=list/switch/close).")
    def portal_tab(portal_id: str, action: str = "list", target: Optional[str] = None, index: Optional[int] = None) -> Dict[str, Any]:
        params: Dict[str, Any] = {"op": action}
        if index is not None:
            params["index"] = index
        elif target is not None:
            params["target"] = target
        return safe(lambda: eng.execute(portal_id, "tab", params, confirm=(action == "close"), via="mcp"))

    @server.tool(name="portal_extract", description="Extrai dados da pagina: table, text ou attributes.")
    def portal_extract(portal_id: str, type: str = "text", selector: Optional[str] = None, url: Optional[str] = None) -> Dict[str, Any]:
        params: Dict[str, Any] = {"type": type}
        if selector:
            params["selector"] = selector
        if url:
            params["url"] = url
        return safe(lambda: eng.execute(portal_id, "extract", params, via="mcp"))

    @server.tool(name="portal_screenshot", description="Captura screenshot da pagina ou de um elemento.")
    def portal_screenshot(portal_id: str, selector: Optional[str] = None, url: Optional[str] = None) -> Dict[str, Any]:
        params: Dict[str, Any] = {}
        if selector:
            params["selector"] = selector
        if url:
            params["url"] = url
        return safe(lambda: eng.execute(portal_id, "screenshot", params, via="mcp"))

    @server.tool(name="portal_evaluate", description="Avalia uma expressao JavaScript segura (somente leitura; sem rede/storage/cookie/eval).")
    def portal_evaluate(portal_id: str, script: str, url: Optional[str] = None) -> Dict[str, Any]:
        params: Dict[str, Any] = {"script": script}
        if url:
            params["url"] = url
        return safe(lambda: eng.execute(portal_id, "evaluate", params, via="mcp"))

    @server.tool(name="portal_sequence", description="Executa uma sequencia de etapas universais em uma unica sessao.")
    def portal_sequence(portal_id: str, steps: List[Dict[str, Any]], url: Optional[str] = None, confirm: bool = False) -> Dict[str, Any]:
        params: Dict[str, Any] = {"steps": steps}
        if url:
            params["url"] = url
        return safe(lambda: eng.execute(portal_id, "sequence", params, confirm=confirm, via="mcp"))

    # -- desafios de autenticacao (admin) --------------------------------
    @server.tool(name="portal_auth_challenges", description="Lista desafios de autenticacao (2FA/OAuth/PIN/codigo/link/CAPTCHA) pendentes ou historicos.")
    def portal_auth_challenges(portal_id: Optional[str] = None, status: Optional[str] = None, limit: int = 100) -> Dict[str, Any]:
        return safe(lambda: {"ok": True, "challenges": eng.auth_challenges(portal_id, status=status, limit=limit)})

    @server.tool(name="portal_auth_approve", description="Admin aprova um desafio informando codigo/PIN/token/link/cookies e revalida o acesso.")
    def portal_auth_approve(challenge_id: str, code: Optional[str] = None, pin: Optional[str] = None, token: Optional[str] = None, link: Optional[str] = None, note: Optional[str] = None, revalidate: bool = True) -> Dict[str, Any]:
        params: Dict[str, Any] = {"revalidate": revalidate}
        for k, v in (("code", code), ("pin", pin), ("token", token), ("link", link), ("note", note)):
            if v:
                params[k] = v
        return safe(lambda: eng.approve_auth_challenge(challenge_id, params, via="mcp", actor="admin"))

    @server.tool(name="portal_auth_reject", description="Admin rejeita um desafio de autenticacao.")
    def portal_auth_reject(challenge_id: str, note: str = "") -> Dict[str, Any]:
        return safe(lambda: eng.reject_auth_challenge(challenge_id, note=note, via="mcp", actor="admin"))

    return server


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Servidor MCP do Portal Engine")
    parser.add_argument("--transport", choices=["stdio", "sse", "streamable-http"], default="stdio")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8788)
    args = parser.parse_args(argv)
    server = build_server()
    if args.transport == "stdio":
        server.run(transport="stdio")
    else:
        server.run(transport=args.transport, host=args.host, port=args.port)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
