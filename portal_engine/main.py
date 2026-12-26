"""CLI do Portal Engine.

Uso:
  python -m portal_engine init
  python -m portal_engine register --name "Meu Portal" --url https://exemplo.com --username usuario --ask-password
  python -m portal_engine discover portal_001
  python -m portal_engine knowledge portal_001
  python -m portal_engine request portal_001 "ler o conteudo do portal"
  python -m portal_engine mcp --transport stdio
  python -m portal_engine serve --port 8787
"""
from __future__ import annotations

import argparse
import getpass
import json
import os
import sys
from typing import Any, Dict, List, Optional

from .config import Config
from .core.engine import PortalEngine


def _print(data: Any) -> None:
    print(json.dumps(data, ensure_ascii=False, indent=2, default=str))


def _permissions_from_args(args: argparse.Namespace) -> Dict[str, Any]:
    level = (getattr(args, "permission", None) or getattr(args, "level", None) or "read").strip().lower()
    perms: Dict[str, Any] = {"max_level": level}
    perms["allow_change"] = bool(getattr(args, "allow_change", False) or level in {"change", "critical"})
    perms["allow_upload"] = bool(getattr(args, "allow_upload", False) or level == "critical")
    perms["allow_critical"] = bool(getattr(args, "allow_critical", False) or level == "critical")
    if getattr(args, "no_confirmation", False):
        perms["require_confirmation"] = False
    return perms


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="portal_engine", description="CanalQb Portal Engine")
    parser.add_argument("--data-dir", default=None, help="Diretorio de dados local")
    parser.add_argument("--vault-dir", default=None, help="Diretorio do cofre local")
    parser.add_argument("--model", default=None, help="auto | heuristic | nome do provedor")
    sub = parser.add_subparsers(dest="cmd", required=True)

    sub.add_parser("init", help="Cria diretorios e banco local")
    sub.add_parser("status", help="Mostra status geral")

    p_reg = sub.add_parser("register", help="Cadastra um portal")
    p_reg.add_argument("--name", required=True)
    p_reg.add_argument("--url", required=True)
    p_reg.add_argument("--username", default=None)
    p_reg.add_argument("--password", default=None, help="Prefira --ask-password ou variavel de ambiente")
    p_reg.add_argument("--ask-password", action="store_true")
    p_reg.add_argument("--kind", default="auto")
    p_reg.add_argument("--description", default="")
    p_reg.add_argument("--self-signed", action="store_true")
    p_reg.add_argument("--login-url", default=None)
    p_reg.add_argument("--permission", default="read", choices=["none", "read", "interact", "change", "critical"])
    p_reg.add_argument("--allow-change", action="store_true")
    p_reg.add_argument("--allow-upload", action="store_true")
    p_reg.add_argument("--allow-critical", action="store_true")
    p_reg.add_argument("--no-confirmation", action="store_true")

    sub.add_parser("list", help="Lista portais")

    p_perm = sub.add_parser("permissions", help="Atualiza permissoes de um portal")
    p_perm.add_argument("portal")
    p_perm.add_argument("--level", default="read", choices=["none", "read", "interact", "change", "critical"])
    p_perm.add_argument("--allow-change", action="store_true")
    p_perm.add_argument("--allow-upload", action="store_true")
    p_perm.add_argument("--allow-critical", action="store_true")
    p_perm.add_argument("--no-confirmation", action="store_true")

    p_del = sub.add_parser("delete", help="Remove um portal")
    p_del.add_argument("portal")

    p_disc = sub.add_parser("discover", help="Descobre e aprende o portal")
    p_disc.add_argument("portal")
    p_disc.add_argument("--max-pages", type=int, default=None)
    p_disc.add_argument("--max-depth", type=int, default=None)
    p_disc.add_argument("--no-screenshots", action="store_true")
    p_disc.add_argument("--safe-clicks", action="store_true")
    p_disc.add_argument("--no-explore-dynamic", action="store_true")
    p_disc.add_argument("--max-safe-clicks", type=int, default=3)
    p_disc.add_argument("--no-login", action="store_true")
    p_disc.add_argument("--sync-drive", action="store_true")
    p_disc.add_argument("--refresh", action="store_true")

    p_an = sub.add_parser("analyze", help="Analisa o conhecimento com o modelo/heuristica")
    p_an.add_argument("portal")
    p_an.add_argument("--no-model", action="store_true")

    p_kn = sub.add_parser("knowledge", help="Mostra o conhecimento do portal")
    p_kn.add_argument("portal")
    p_kn.add_argument("--file", default=None, help="Le um arquivo relativo do diretorio de conhecimento")

    p_s = sub.add_parser("search", help="Pesquisa no conhecimento")
    p_s.add_argument("portal")
    p_s.add_argument("query")
    p_s.add_argument("--limit", type=int, default=20)

    p_ex = sub.add_parser("execute", help="Executa uma acao estruturada")
    p_ex.add_argument("portal")
    p_ex.add_argument("action", choices=[
        "navigate", "read", "search", "click", "fill_form", "fill", "select", "download", "upload",
        "execute_workflow", "verify", "refresh_knowledge", "discover", "analyze", "inspect",
        "elements", "list_elements", "act", "perform", "check", "uncheck", "radio", "hover",
        "press_key", "scroll", "wait", "drag_and_drop", "dialog", "tab", "extract", "screenshot",
        "evaluate", "sequence", "auth_list", "auth_status", "auth_challenges", "auth_approve",
        "auth_reject",
    ])
    p_ex.add_argument("--params", default="{}", help="JSON de parametros")
    p_ex.add_argument("--confirm", action="store_true")

    p_ins = sub.add_parser("inspect", help="Inspeciona ao vivo o catalogo universal de elementos")
    p_ins.add_argument("portal")
    p_ins.add_argument("--url", default=None)
    p_ins.add_argument("--limit", type=int, default=500)
    p_ins.add_argument("--save", action="store_true")

    p_els = sub.add_parser("elements", help="Lista/filtra elementos aprendidos do portal")
    p_els.add_argument("portal")
    p_els.add_argument("--kind", default=None)
    p_els.add_argument("--q", default=None)
    p_els.add_argument("--page-id", default=None)
    p_els.add_argument("--limit", type=int, default=200)
    p_els.add_argument("--offset", type=int, default=0)

    p_ac = sub.add_parser("auth-challenges", help="Lista desafios de autenticacao (admin)")
    p_ac.add_argument("portal", nargs="?", default=None)
    p_ac.add_argument("--status", default=None)
    p_ac.add_argument("--limit", type=int, default=100)

    p_aa = sub.add_parser("auth-approve", help="Admin aprova desafio de autenticacao e revalida")
    p_aa.add_argument("challenge_id")
    p_aa.add_argument("--code", default=None)
    p_aa.add_argument("--pin", default=None)
    p_aa.add_argument("--token", default=None)
    p_aa.add_argument("--link", default=None)
    p_aa.add_argument("--note", default="")
    p_aa.add_argument("--no-revalidate", action="store_true")
    p_aa.add_argument("--max-pages", type=int, default=None)
    p_aa.add_argument("--max-depth", type=int, default=None)

    p_ar = sub.add_parser("auth-reject", help="Admin rejeita desafio de autenticacao")
    p_ar.add_argument("challenge_id")
    p_ar.add_argument("--note", default="")

    p_req = sub.add_parser("request", help="Executa um pedido em linguagem natural")
    p_req.add_argument("portal")
    p_req.add_argument("request")
    p_req.add_argument("--confirm", action="store_true")

    p_ver = sub.add_parser("verify", help="Verifica o portal")
    p_ver.add_argument("portal")
    p_ver.add_argument("--url", default=None)
    p_ver.add_argument("--checks", default=None, help="JSON de checagens")

    p_rep = sub.add_parser("repair", help="Revalida/repara seletores")
    p_rep.add_argument("portal")
    p_rep.add_argument("--element", default=None)
    p_rep.add_argument("--url", default=None)

    p_hist = sub.add_parser("history", help="Historico do portal")
    p_hist.add_argument("portal")
    p_hist.add_argument("--limit", type=int, default=100)

    p_sync = sub.add_parser("sync-drive", help="Sincroniza conhecimento com Google Drive")
    p_sync.add_argument("--portal", default=None)

    p_auth = sub.add_parser("auth-drive", help="Autoriza Google Drive via OAuth loopback")
    p_auth.add_argument("--port", type=int, default=8765)
    p_auth.add_argument("--no-browser", action="store_true")
    p_auth.add_argument("--timeout", type=int, default=300)

    p_mcp = sub.add_parser("mcp", help="Inicia servidor MCP")
    p_mcp.add_argument("--transport", choices=["stdio", "sse", "streamable-http"], default="stdio")
    p_mcp.add_argument("--host", default="127.0.0.1")
    p_mcp.add_argument("--port", type=int, default=8788)

    p_srv = sub.add_parser("serve", help="Inicia API HTTP local")
    p_srv.add_argument("--host", default="127.0.0.1")
    p_srv.add_argument("--port", type=int, default=8787)

    p_svc = sub.add_parser("service", help="Servico automatico (sync CanalQb + descoberta + Drive + API + MCP)")
    from .service import add_arguments as _add_service_arguments

    _add_service_arguments(p_svc)

    p_auto = sub.add_parser("install-autostart", help="Instala o servico no autostart do Windows")
    p_auto.add_argument("--host", default="127.0.0.1")
    p_auto.add_argument("--port", type=int, default=8790)
    sub.add_parser("uninstall-autostart", help="Remove o servico do autostart do Windows")
    return parser


def main(argv: Optional[List[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    config = Config.from_env(data_dir=args.data_dir, vault_dir=args.vault_dir, model_mode=args.model)
    if args.cmd in {"service", "install-autostart", "uninstall-autostart"}:
        from .service import run_service

        if args.cmd == "install-autostart":
            args.install_autostart = True
        elif args.cmd == "uninstall-autostart":
            args.uninstall_autostart = True
        return run_service(config, args)
    engine = PortalEngine(config)
    try:
        cmd = args.cmd
        if cmd == "init":
            _print({"ok": True, "data_dir": str(config.data_dir), "vault_dir": str(config.vault_dir), "db_path": str(config.db_path)})
        elif cmd == "status":
            _print(engine.status())
        elif cmd == "register":
            pw_value = args.password or os.environ.get("PORTAL_ENGINE_PORTAL_PASSWORD") or ""
            if args.ask_password and not pw_value:
                pw_value = getpass.getpass("Senha do portal (nao sera exibida): ")
            portal = engine.register_portal(
                args.name, args.url, username=args.username, password=pw_value,
                kind=args.kind, description=args.description,
                allow_self_signed=args.self_signed, permissions=_permissions_from_args(args),
                login_url=args.login_url,
            )
            _print({"ok": True, "portal": portal})
        elif cmd == "list":
            _print({"ok": True, "portals": engine.list_portals()})
        elif cmd == "permissions":
            _print({"ok": True, "portal": engine.set_permissions(args.portal, _permissions_from_args(args))})
        elif cmd == "delete":
            _print(engine.delete_portal(args.portal))
        elif cmd == "discover":
            _print(engine.discover_portal(
                args.portal, max_pages=args.max_pages, max_depth=args.max_depth,
                include_screenshots=not args.no_screenshots, allow_safe_clicks=args.safe_clicks,
                explore_dynamic=not args.no_explore_dynamic, max_safe_clicks=args.max_safe_clicks,
                login=not args.no_login, sync_drive=args.sync_drive, refresh=args.refresh,
            ))
        elif cmd == "inspect":
            params: Dict[str, Any] = {"limit": args.limit, "save": bool(args.save)}
            if args.url:
                params["url"] = args.url
            _print(engine.inspect_portal(args.portal, params))
        elif cmd == "elements":
            _print(engine.elements(
                args.portal, kind=args.kind, q=args.q, page_id=args.page_id,
                limit=args.limit, offset=args.offset,
            ))
        elif cmd == "auth-challenges":
            _print({"ok": True, "challenges": engine.auth_challenges(args.portal, status=args.status, limit=args.limit)})
        elif cmd == "auth-approve":
            params = {"revalidate": not args.no_revalidate, "note": args.note}
            for k in ("code", "pin", "token", "link"):
                if getattr(args, k):
                    params[k] = getattr(args, k)
            if args.max_pages is not None:
                params["max_pages"] = args.max_pages
            if args.max_depth is not None:
                params["max_depth"] = args.max_depth
            _print(engine.approve_auth_challenge(args.challenge_id, params, via="cli", actor="admin"))
        elif cmd == "auth-reject":
            _print(engine.reject_auth_challenge(args.challenge_id, note=args.note, via="cli", actor="admin"))
        elif cmd == "analyze":
            _print(engine.analyze_portal(args.portal, use_model=not args.no_model))
        elif cmd == "knowledge":
            if args.file:
                portal = engine.portals.get(args.portal)
                _print({"ok": True, **engine.knowledge.read_file(portal["id"], args.file)})
            else:
                _print({"ok": True, **engine.get_knowledge(args.portal)})
        elif cmd == "search":
            _print({"ok": True, "results": engine.search_knowledge(args.portal, args.query, limit=args.limit)})
        elif cmd == "execute":
            try:
                params = json.loads(args.params)
            except ValueError as exc:
                _print({"ok": False, "error": f"JSON invalido em --params: {exc}"})
                return 2
            _print(engine.execute(args.portal, args.action, params, confirm=args.confirm, via="cli"))
        elif cmd == "request":
            _print(engine.execute_request(args.portal, args.request, confirm=args.confirm, via="cli"))
        elif cmd == "verify":
            checks = json.loads(args.checks) if args.checks else None
            _print(engine.verify_portal(args.portal, checks=checks, url=args.url))
        elif cmd == "repair":
            _print(engine.repair_portal(args.portal, element=args.element, url=args.url))
        elif cmd == "history":
            _print({"ok": True, "history": engine.history(args.portal, limit=args.limit), "executions": engine.executions(args.portal, limit=args.limit)})
        elif cmd == "sync-drive":
            _print(engine.sync_drive(args.portal))
        elif cmd == "auth-drive":
            _print(engine.auth_drive(port=args.port, open_browser=not args.no_browser, timeout=args.timeout))
        elif cmd == "mcp":
            from .mcp.server import build_server

            server = build_server(engine)
            if args.transport == "stdio":
                server.run(transport="stdio")
            else:
                server.run(transport=args.transport, host=args.host, port=args.port)
        elif cmd == "serve":
            import uvicorn
            from .api import create_app

            uvicorn.run(create_app(engine), host=args.host, port=args.port, log_level="info")
        else:
            parser.print_help()
            return 2
        return 0
    finally:
        engine.close()


if __name__ == "__main__":
    raise SystemExit(main())
