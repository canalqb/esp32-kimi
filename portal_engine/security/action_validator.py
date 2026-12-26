"""Validacao de URLs, classificacao de risco e protecao contra acoes destrutivas."""
from __future__ import annotations

import ipaddress
import re
import unicodedata
from typing import Any, Dict, Iterable, List, Optional, Tuple
from urllib.parse import urljoin, urlparse

ALLOWED_SCHEMES = {"http", "https"}
BLOCKED_HOSTS = {"metadata.google.internal", "169.254.169.254", "0.0.0.0"}
SKIP_URL_PATTERNS = re.compile(
    r"(logout|signout|sign-out|sair|delete|excluir|remover|apagar|download|\.pdf($|\?)|\.zip($|\?)|\.rar($|\?)|\.exe($|\?)|mailto:|tel:|javascript:|whatsapp:)",
    re.IGNORECASE,
)

CRITICAL_KEYWORDS = [
    "excluir", "delete", "remover", "apagar", "pagar", "pagamento", "comprar", "finalizar compra",
    "cancelar conta", "desativar conta", "encerrar conta", "resetar", "reset", "transferir", "sacar",
    "assinar", "contratar", "aprovar pagamento", "deletar", "destroy", "drop", "wipe", "revogar",
    "cancelar assinatura", "excluir conta", "encerrar sessao de todos", "limpar dados",
]
CHANGE_KEYWORDS = [
    "salvar", "save", "enviar", "submit", "confirmar", "confirm", "criar", "create", "editar", "edit",
    "alterar", "atualizar", "update", "upload", "anexar", "importar", "publicar", "postar", "aprovar",
    "rejeitar", "abrir chamado", "solicitar", "cadastrar", "registrar", "adicionar", "inserir", "gravar",
    "finalizar", "concluir", "responder", "comentar", "agendar", "marcar", "assinar documento",
]
INTERACT_KEYWORDS = [
    "abrir", "open", "ver", "visualizar", "detalhes", "detalhar", "proximo", "anterior", "voltar",
    "fechar", "close", "cancelar", "expandir", "recolher", "filtrar", "ordenar", "selecionar",
    "pesquisar", "buscar", "search", "menu", "aba", "tab", "modal", "play", "pausar",
]
READ_KEYWORDS = ["ler", "read", "listar", "consultar", "baixar", "download", "acessar", "navegar"]


def _norm(text: Any) -> str:
    raw = unicodedata.normalize("NFKD", str(text or ""))
    raw = "".join(ch for ch in raw if not unicodedata.combining(ch))
    return re.sub(r"\s+", " ", raw).strip().lower()


def validate_url(url: str, base_url: Optional[str] = None) -> str:
    """Valida e normaliza URL http(s); bloqueia esquemas perigosos e metadata."""
    raw = (url or "").strip()
    if not raw:
        raise ValueError("URL vazia")
    if base_url and not urlparse(raw).scheme:
        raw = urljoin(base_url, raw)
    parsed = urlparse(raw)
    scheme = (parsed.scheme or "").lower()
    if scheme not in ALLOWED_SCHEMES:
        raise ValueError(f"Esquema de URL nao permitido: {scheme or '(vazio)'}")
    if parsed.username or parsed.password:
        raise ValueError("Credenciais embutidas na URL nao sao permitidas")
    host = (parsed.hostname or "").lower()
    if not host:
        raise ValueError("URL sem host")
    if host in BLOCKED_HOSTS:
        raise ValueError("Host bloqueado (metadata/endereco reservado)")
    try:
        ip = ipaddress.ip_address(host)
        if ip.is_link_local or ip.is_multicast or ip.is_unspecified:
            raise ValueError("IP bloqueado")
    except ValueError as exc:
        if "bloqueado" in str(exc):
            raise
    return raw


def origin_of(url: str) -> str:
    parsed = urlparse(url)
    port = parsed.port
    host = (parsed.hostname or "").lower()
    if port and not ((parsed.scheme == "http" and port == 80) or (parsed.scheme == "https" and port == 443)):
        return f"{parsed.scheme}://{host}:{port}"
    return f"{parsed.scheme}://{host}"


def same_origin(url: str, base_url: str) -> bool:
    try:
        return origin_of(url) == origin_of(base_url)
    except Exception:
        return False


def is_allowed_url(url: str, base_url: str, allowed_origins: Optional[Iterable[str]] = None) -> bool:
    try:
        validate_url(url)
    except ValueError:
        return False
    if same_origin(url, base_url):
        return True
    allowed = {origin_of(o) for o in (allowed_origins or []) if o}
    return origin_of(url) in allowed


def should_skip_url(url: str) -> bool:
    if not url:
        return True
    low = url.strip().lower()
    if low.startswith(("#", "mailto:", "tel:", "javascript:", "data:", "whatsapp:")):
        return True
    if low.endswith((".pdf", ".zip", ".rar", ".7z", ".exe", ".msi", ".png", ".jpg", ".jpeg", ".gif", ".mp4", ".mp3", ".doc", ".docx", ".xls", ".xlsx")):
        return True
    parsed = urlparse(url)
    if parsed.fragment and parsed.fragment.lower() in {"", "/"}:
        pass
    return bool(SKIP_URL_PATTERNS.search(low))


def classify_click_text(text: str, kind: str = "button", href: str = "") -> Tuple[str, str]:
    """Classifica o risco de clicar em um elemento. Retorna (risco, motivo)."""
    norm = _norm(text)
    href_low = (href or "").lower()
    if kind == "link" and href_low.startswith(("mailto:", "tel:", "javascript:")):
        return "interact", "link externo/neutro"
    if any(k in norm for k in CRITICAL_KEYWORDS):
        return "critical", f"texto contem termo critico: {next(k for k in CRITICAL_KEYWORDS if k in norm)}"
    if any(k in href_low for k in ("delete", "excluir", "remover", "apagar", "logout", "signout", "sair")):
        return "critical", "URL contem acao destrutiva/saida"
    if any(k in norm for k in CHANGE_KEYWORDS):
        return "change", f"texto indica alteracao: {next(k for k in CHANGE_KEYWORDS if k in norm)}"
    if kind in {"button", "submit"} and any(k in norm for k in ("entrar", "login", "acessar")):
        return "interact", "autenticacao"
    if any(k in norm for k in INTERACT_KEYWORDS) or kind == "link":
        return "interact", "navegacao/interacao"
    return "interact", "interacao sem alteracao aparente"


def classify_action(action: str, params: Optional[Dict[str, Any]] = None) -> Tuple[str, str]:
    """Classifica o risco de uma acao de execucao."""
    params = params or {}
    act = (action or "").strip().lower()
    if act in {
        "navigate", "read", "search", "verify", "history", "knowledge", "list",
        "inspect", "elements", "list_elements", "extract", "screenshot", "evaluate",
        "auth_list", "auth_status", "auth_challenges", "wait", "scroll",
    }:
        return "read", "acao de leitura/navegacao"
    if act == "tab":
        op = str(params.get("op") or params.get("operation") or params.get("do") or "list").lower()
        if op in ("close", "fechar"):
            return "interact", "fechamento de aba"
        return "read", "gerenciamento de abas"
    if act == "download":
        return "read", "download de arquivo"
    if act in ("act", "perform"):
        inner = str(params.get("action") or params.get("do") or params.get("operation") or "click").strip().lower()
        if inner in ("act", "perform"):
            return "interact", "acao generica"
        return classify_action(inner, params)
    if act == "click":
        text = " ".join(str(params.get(k) or "") for k in ("name", "text", "label", "selector"))
        return classify_click_text(text, kind="button")
    if act == "fill_form":
        if params.get("submit") or params.get("submit_selector"):
            return "change", "envio de formulario"
        return "interact", "preenchimento sem envio"
    if act in ("fill", "type", "clear", "set_value", "contenteditable", "select", "check", "uncheck", "radio", "hover", "press_key", "dialog"):
        return "interact", "interacao com elemento"
    if act == "drag_and_drop":
        if params.get("submit"):
            return "change", "arrastar e soltar com envio"
        return "interact", "arrastar e soltar"
    if act == "upload":
        if params.get("submit"):
            return "change", "upload com envio"
        return "change", "upload de arquivo"
    if act in ("auth_approve", "approve_auth", "auth_reject", "reject_auth"):
        return "change", "aprovacao/rejeicao de desafio de autenticacao pelo admin"
    if act in {"execute_workflow", "workflow", "sequence", "run_steps"}:
        steps = params.get("steps") or []
        risks = [classify_action(s.get("action", ""), s)[0] for s in steps if isinstance(s, dict)]
        for level in ("critical", "change", "interact", "read"):
            if level in risks:
                return level, f"workflow contem etapa {level}"
        return "read", "workflow somente leitura"
    if act in {"delete", "remove", "purchase", "pay", "submit"}:
        return "critical", "acao destrutiva/financeira"
    return "interact", "acao generica"


class ActionValidator:
    @staticmethod
    def validate_url(url: str, base_url: Optional[str] = None) -> str:
        return validate_url(url, base_url)

    @staticmethod
    def is_allowed_url(url: str, base_url: str, allowed_origins: Optional[Iterable[str]] = None) -> bool:
        return is_allowed_url(url, base_url, allowed_origins)

    @staticmethod
    def classify_click(text: str, kind: str = "button", href: str = "") -> Tuple[str, str]:
        return classify_click_text(text, kind, href)

    @staticmethod
    def classify_action(action: str, params: Optional[Dict[str, Any]] = None) -> Tuple[str, str]:
        return classify_action(action, params)
