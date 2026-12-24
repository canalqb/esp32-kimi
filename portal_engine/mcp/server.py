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
        version="0.1.0",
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

    @server.tool(name="portal_discover", description="Abre o portal com Playwright, autentica se houver credenciais e coleta paginas, elementos, screenshots e conhecimento.")
    def portal_discover(
        portal_id: str,
        max_pages: int = 25,
        max_depth: int = 2,
        include_screenshots: bool = True,
        allow_safe_clicks: bool = False,
        login: bool = True,
        sync_drive: bool = False,
        refresh: bool = False,
    ) -> Dict[str, Any]:
        return safe(lambda: eng.discover_portal(
            portal_id, max_pages=max_pages, max_depth=max_depth, include_screenshots=include_screenshots,
            allow_safe_clicks=allow_safe_clicks, login=login, sync_drive=sync_drive, refresh=refresh,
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
