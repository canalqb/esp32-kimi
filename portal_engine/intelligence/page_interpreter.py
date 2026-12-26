"""Interpretacao de paginas: heuristica deterministica + modelo instalado (quando disponivel)."""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional

from ..security.action_validator import classify_click_text
from .model_router import ModelRouter
from .prompt_builder import SYSTEM_ANALYST, build_page_analysis_prompt

PURPOSE_HINTS = [
    ("search", ["pesquisar", "buscar", "search", "procurar", "filtro", "filtrar"], "read"),
    ("login", ["entrar", "login", "acessar", "sign in", "autenticar"], "interact"),
    ("logout", ["sair", "logout", "sign out", "encerrar sessao"], "critical"),
    ("download", ["baixar", "download", "exportar", "csv", "pdf"], "read"),
    ("upload", ["upload", "anexar", "enviar arquivo", "importar"], "change"),
    ("submit", ["enviar", "salvar", "confirmar", "submeter", "submit", "gravar"], "change"),
    ("delete", ["excluir", "remover", "apagar", "delete", "deletar"], "critical"),
    ("navigation", ["inicio", "home", "voltar", "menu", "produtos", "sobre", "painel", "dashboard", "configuracoes"], "interact"),
    ("modal", ["modal", "abrir", "detalhes", "ver", "visualizar"], "interact"),
]


def _norm(text: Any) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip().lower()


def _detect_purpose(name: str, kind: str, href: str = "") -> tuple[str, str]:
    low = _norm(name)
    for purpose, keys, risk in PURPOSE_HINTS:
        if any(k in low for k in keys):
            if kind == "link" and purpose in {"login", "logout", "download", "upload", "submit", "delete"}:
                return purpose, risk
            return purpose, risk
    if kind == "link":
        return "navigation", "interact"
    if kind in {"input", "search", "textarea", "select", "combobox", "listbox", "checkbox", "radio", "switch", "range", "color", "date", "contenteditable"}:
        if any(k in low for k in ("senha", "password")):
            return "credential", "interact"
        if kind == "search":
            return "search", "read"
        return "form_field", "interact"
    if kind == "file":
        return "upload", "change"
    if kind == "form":
        return "form", "change"
    if kind == "table":
        return "data_display", "read"
    if kind in {"tab", "menuitem", "menuitemcheckbox", "menuitemradio", "pagination"}:
        return "navigation", "interact"
    if kind == "dialog":
        return "modal", "interact"
    if kind == "cookies_banner":
        return "consent", "interact"
    if kind in {"iframe", "shadow_host"}:
        return "embedded", "read"
    if kind in {"validation", "alert", "status"}:
        return "feedback", "read"
    if kind in {"custom", "element", "clickable"}:
        risk, _ = classify_click_text(name, kind="button", href=href)
        return "action", risk
    risk, _ = classify_click_text(name, kind=kind, href=href)
    return "action", risk


def heuristic_page_analysis(portal: Dict[str, Any], page: Dict[str, Any]) -> Dict[str, Any]:
    url = page.get("url") or ""
    path = page.get("path") or ""
    title = page.get("title") or portal.get("name") or url
    text = _norm(page.get("content_text") or "")
    inputs = page.get("inputs") or []
    forms = page.get("forms") or []
    tables = page.get("tables") or []
    links = page.get("links") or []
    buttons = page.get("buttons") or []
    headings = page.get("headings") or []
    navs = page.get("navs") or []

    has_password = any((i.get("type") or "").lower() == "password" for i in inputs)
    if has_password or any(k in path.lower() for k in ("login", "signin", "entrar")):
        page_type = "login"
    elif tables:
        page_type = "listing"
    elif forms:
        page_type = "form"
    elif navs and len(links) >= 8:
        page_type = "dashboard"
    else:
        page_type = "content"

    heading_texts = [h.get("text") for h in headings if h.get("text")][:6]
    summary_parts = [title]
    if heading_texts:
        summary_parts.append(" | ".join(heading_texts[:3]))
    if text:
        summary_parts.append(text[:280])
    summary = " - ".join(p for p in summary_parts if p)[:520]

    elements: List[Dict[str, Any]] = []
    seen = set()
    catalog = page.get("elements_catalog") or []
    if catalog:
        for item in catalog[:300]:
            if not isinstance(item, dict):
                continue
            name = item.get("name") or item.get("label") or item.get("text") or item.get("tag") or item.get("kind") or ""
            kind = item.get("kind") or "element"
            key = f"{kind}:{name}"
            if not name or key in seen:
                continue
            seen.add(key)
            purpose, risk = _detect_purpose(name, kind, item.get("href") or "")
            elements.append({
                "name": name, "kind": kind, "purpose": purpose, "risk": risk, "confidence": 0.68,
                "frame_path": item.get("frame_path") or [], "shadow_path": item.get("shadow_path") or [],
            })
    for b in buttons:
        name = b.get("text") or (b.get("selector") or {}).get("name") or ""
        if not name or name in seen:
            continue
        seen.add(name)
        purpose, risk = _detect_purpose(name, "button")
        elements.append({"name": name, "kind": "button", "purpose": purpose, "risk": risk, "confidence": 0.72})
    for l in links:
        name = l.get("text") or l.get("href") or ""
        if not name or name in seen:
            continue
        seen.add(name)
        purpose, risk = _detect_purpose(name, "link", l.get("href") or "")
        elements.append({"name": name, "kind": "link", "purpose": purpose, "risk": risk, "confidence": 0.7})
    for i in inputs:
        name = i.get("name") or i.get("label") or (i.get("selector") or {}).get("name") or ""
        if not name or name in seen:
            continue
        seen.add(name)
        purpose, risk = _detect_purpose(name, "input")
        elements.append({"name": name, "kind": "input", "purpose": f"{purpose} ({i.get('type') or 'text'})", "risk": risk, "confidence": 0.68})

    rules: List[Dict[str, Any]] = []
    if page_type == "login":
        rules.append({"kind": "auth", "description": "Pagina de login exige credenciais; autenticacao e feita no cofre local.", "condition": {"page_type": "login"}, "action": {"requires_auth": True}, "confidence": 0.85})
    if any("pesquis" in _norm(i.get("name")) or "search" in _norm(i.get("name")) or (i.get("type") == "search") for i in inputs):
        rules.append({"kind": "search", "description": "Portal possui campo de pesquisa; usar busca para localizar conteudo.", "condition": {"has_search": True}, "action": {"action": "search"}, "confidence": 0.78})
    if tables:
        rules.append({"kind": "data", "description": "Pagina lista dados em tabela; leitura deve extrair cabecalhos e linhas.", "condition": {"has_table": True}, "action": {"extract": "table"}, "confidence": 0.8})
    if forms:
        rules.append({"kind": "form", "description": "Formularios exigem preenchimento e confirmacao antes de enviar alteracoes.", "condition": {"has_form": True}, "action": {"requires_confirmation": True}, "confidence": 0.82})
    if any(k in path.lower() for k in ("painel", "admin", "dashboard", "app")):
        rules.append({"kind": "permission", "description": "Area autenticada/painel; verificar sessao antes de executar acoes.", "condition": {"path_contains": path}, "action": {"requires_auth": True}, "confidence": 0.75})
    if any("excluir" in _norm(b.get("text")) or "delete" in _norm(b.get("text")) for b in buttons):
        rules.append({"kind": "permission", "description": "Pagina contem acoes destrutivas; exigem permissao critical e confirmacao.", "condition": {"has_destructive": True}, "action": {"risk": "critical", "requires_confirmation": True}, "confidence": 0.9})
    if page.get("frames"):
        rules.append({"kind": "structure", "description": "Pagina contem iframes; elementos internos sao acessados por frame_path.", "condition": {"has_frames": True}, "action": {"supports_frames": True}, "confidence": 0.8})
    if page.get("shadow_hosts"):
        rules.append({"kind": "structure", "description": "Pagina contem Shadow DOM aberto; elementos sao acessiveis por shadow_path.", "condition": {"has_shadow": True}, "action": {"supports_shadow": True}, "confidence": 0.8})
    if page.get("tabs"):
        rules.append({"kind": "interaction", "description": "Pagina contem abas; clicar em cada aba revela paineis adicionais.", "condition": {"has_tabs": True}, "action": {"action": "click", "kind": "tab"}, "confidence": 0.75})
    if page.get("validation"):
        rules.append({"kind": "form", "description": "Pagina possui campos com validacao/obrigatoriedade.", "condition": {"has_validation": True}, "action": {"check_validation": True}, "confidence": 0.8})
    if page.get("cookies_banner"):
        rules.append({"kind": "consent", "description": "Banner de cookies/LGPD detectado; pode exigir aceite antes de interagir.", "condition": {"has_cookies_banner": True}, "action": {"action": "click", "kind": "cookies_banner"}, "confidence": 0.7})
    if page.get("pagination"):
        rules.append({"kind": "navigation", "description": "Paginacao detectada; usar links/botoes de proxima pagina para percorrer resultados.", "condition": {"has_pagination": True}, "action": {"action": "click", "kind": "pagination"}, "confidence": 0.75})

    workflows: List[Dict[str, Any]] = []
    if page_type != "login":
        workflows.append({
            "name": "read_page",
            "description": f"Ler o conteudo da pagina {title}",
            "goal": "obter texto, titulos, tabelas e links da pagina",
            "risk": "read",
            "confidence": 0.75,
            "steps": [
                {"action": "navigate", "url": url, "description": "abrir a pagina"},
                {"action": "read", "description": "extrair conteudo visivel"},
            ],
        })
    for form in forms:
        if any((f.get("type") or "") == "password" for f in (form.get("fields") or [])):
            continue
        wf_name = "form_" + re.sub(r"[^a-z0-9]+", "_", _norm(form.get("name") or "contato")).strip("_")[:30]
        steps = []
        for f in (form.get("fields") or [])[:12]:
            steps.append({"action": "fill", "selector": (f.get("selector") or {}).get("primary") or (f.get("selector") or {}).get("css"), "value": "", "description": f"preencher {f.get('name') or f.get('label') or 'campo'}"})
        steps.append({"action": "click", "selector": (form.get("submit_selector") or {}).get("primary") or (form.get("submit_selector") or {}).get("css") or "", "description": "enviar formulario"})
        steps.append({"action": "verify", "description": "confirmar resposta sem erro"})
        workflows.append({
            "name": wf_name,
            "description": f"Preencher e enviar o formulario '{form.get('name') or 'form'}'",
            "goal": "enviar dados do formulario",
            "risk": "change",
            "confidence": 0.65,
            "steps": steps,
        })

    api_endpoints = [{"url": h.get("url"), "purpose": "endpoint observado no carregamento da pagina"} for h in (page.get("api_hints") or [])[:20]]
    confidence = 0.72 if page_type != "content" else 0.62
    if not text and not headings:
        confidence = 0.4
    return {
        "summary": summary,
        "page_type": page_type,
        "key_content": heading_texts or ([text[:240]] if text else []),
        "element_purposes": elements[:200],
        "rules": rules,
        "workflows": workflows,
        "api_endpoints": api_endpoints,
        "confidence": confidence,
    }


def _merge_analysis(heuristic: Dict[str, Any], model_data: Optional[Dict[str, Any]]) -> Dict[str, Any]:
    if not model_data:
        return heuristic
    merged = dict(heuristic)
    for key in ("summary", "page_type"):
        if isinstance(model_data.get(key), str) and model_data[key].strip():
            merged[key] = model_data[key].strip()
    for key in ("key_content", "element_purposes", "rules", "workflows", "api_endpoints"):
        value = model_data.get(key)
        if isinstance(value, list) and value:
            merged[key] = value
    try:
        conf = float(model_data.get("confidence"))
        merged["confidence"] = max(0.0, min(1.0, conf))
    except (TypeError, ValueError):
        pass
    merged["model_used"] = (model_data.get("_meta") or {}).get("provider", "") + ":" + (model_data.get("_meta") or {}).get("model", "")
    return merged


def analyze_page(portal: Dict[str, Any], page: Dict[str, Any], model_router: Optional[ModelRouter] = None) -> Dict[str, Any]:
    heuristic = heuristic_page_analysis(portal, page)
    if model_router and not model_router.heuristic_only:
        prompt = build_page_analysis_prompt(portal, page)
        model_data = model_router.complete_json(SYSTEM_ANALYST, prompt, max_tokens=1500)
        if model_data:
            return _merge_analysis(heuristic, model_data)
    return heuristic
