#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Relay local OAuth para servidores MCP do CanalQb.

Alguns provedores (ex.: Base44) so aceitam redirect_uri em localhost para
clientes fora da lista oficial de ferramentas. Este relay escuta apenas em
127.0.0.1, recebe o retorno OAuth e redireciona para o callback padrao do
CanalQb no Supabase, preservando somente os parametros necessarios.

Uso:
  python ferramentas/mcp_oauth_relay.py
  python ferramentas/mcp_oauth_relay.py --port 8787
  python ferramentas/mcp_oauth_relay.py --callback https://...
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DEFAULT_CALLBACK = "https://ouwaaeiqemiguqdmwnib.supabase.co/functions/v1/mcp/oauth/callback"
ALLOWED_PARAMS = ("state", "code", "error", "error_description", "error_type", "iss")
ALLOWED_PATHS = ("/oauth/callback", "/callback")
LOCAL_HOSTS = ("127.0.0.1", "localhost", "::1")


def validate_callback_url(raw: str) -> str:
    """Valida e normaliza o callback HTTPS de destino."""
    s = str(raw or "").strip()
    u = urllib.parse.urlsplit(s)
    if u.scheme != "https" or not u.netloc:
        raise ValueError("O callback deve ser uma URL HTTPS valida")
    if u.username or u.password or u.fragment:
        raise ValueError("Callback nao pode conter usuario/senha ou fragmento")
    return urllib.parse.urlunsplit((u.scheme, u.netloc, u.path or "/", u.query, ""))


def build_forward_url(callback_url: str, query: str) -> str | None:
    """Monta a URL de destino mantendo apenas parametros OAuth permitidos."""
    qs = urllib.parse.parse_qs(str(query or ""), keep_blank_values=True)
    if not any(k in qs for k in ("code", "error")):
        return None
    params: list[tuple[str, str]] = []
    for key in ALLOWED_PARAMS:
        for value in qs.get(key, []):
            params.append((key, value))
    sep = "&" if "?" in callback_url else "?"
    return callback_url + sep + urllib.parse.urlencode(params)


class RelayHandler(BaseHTTPRequestHandler):
    server_version = "CanalQbMcpRelay/1.0"
    callback_url = DEFAULT_CALLBACK

    def log_message(self, fmt, *args):  # noqa: A003 - assinatura da stdlib
        # Nunca registrar a query string (contem code/state OAuth).
        path = urllib.parse.urlsplit(getattr(self, "path", "") or "").path
        sys.stderr.write("[relay] %s %s\n" % (getattr(self, "command", ""), path))

    def _send_json(self, status: int, obj: dict) -> None:
        body = json.dumps(obj, ensure_ascii=True).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):  # noqa: N802 - assinatura da stdlib
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):  # noqa: N802 - assinatura da stdlib
        u = urllib.parse.urlsplit(self.path)
        if u.path == "/health":
            self._send_json(200, {
                "ok": True,
                "service": "canalqb-mcp-relay",
                "callback": self.callback_url,
            })
            return
        if u.path not in ALLOWED_PATHS:
            self._send_json(404, {"ok": False, "error": "rota nao encontrada"})
            return
        target = build_forward_url(self.callback_url, u.query)
        if not target:
            self._send_json(400, {"ok": False, "error": "retorno OAuth sem code/error"})
            return
        print("[relay] retorno OAuth recebido; redirecionando para o CanalQb...", flush=True)
        self.send_response(302)
        self.send_header("Location", target)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", "0")
        self.end_headers()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Relay local OAuth para MCP do CanalQb")
    parser.add_argument("--host", default="127.0.0.1", help="Host local (padrao: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=int(os.environ.get("MCP_RELAY_PORT", "8787")),
                        help="Porta local (padrao: 8787)")
    parser.add_argument("--callback", default=os.environ.get("CANALQB_MCP_CALLBACK", DEFAULT_CALLBACK),
                        help="Callback HTTPS do CanalQb no Supabase")
    args = parser.parse_args(argv)

    if args.host not in LOCAL_HOSTS:
        print("Erro: por seguranca use apenas host local (127.0.0.1, localhost ou ::1).", file=sys.stderr)
        return 2
    if not (1 <= args.port <= 65535):
        print("Erro: porta invalida.", file=sys.stderr)
        return 2
    try:
        callback = validate_callback_url(args.callback)
    except ValueError as exc:
        print("Erro: %s" % exc, file=sys.stderr)
        return 2

    RelayHandler.callback_url = callback
    try:
        httpd = ThreadingHTTPServer((args.host, args.port), RelayHandler)
    except OSError as exc:
        print("Erro ao abrir %s:%d: %s" % (args.host, args.port, exc), file=sys.stderr)
        print("Feche o outro processo que estiver usando esta porta ou use --port <outra>.", file=sys.stderr)
        return 1
    httpd.daemon_threads = True

    print("Relay local OAuth MCP do CanalQb")
    print("  Escutando: http://%s:%d/oauth/callback" % (args.host, args.port))
    print("  Encaminha para: %s" % callback)
    print("  No CanalQb, use este Redirect URI OAuth: http://127.0.0.1:%d/oauth/callback" % args.port)
    print("  Deixe esta janela aberta durante a autorizacao. Ctrl+C para encerrar.")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nRelay encerrado.")
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
