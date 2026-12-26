"""Construcao de workflows e planejamento de pedidos do usuario."""
from __future__ import annotations

import re
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from ..security.action_validator import classify_action, classify_click_text
from .model_router import ModelRouter
from .prompt_builder import SYSTEM_PLANNER, build_plan_prompt


def _slug(text: str) -> str:
    raw = re.sub(r"[^a-z0-9]+", "_", str(text or "").lower()).strip("_")[:40]
    return raw or "home"


def _norm(text: Any) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip().lower()


def build_workflows(portal: Dict[str, Any], pages: List[Dict[str, Any]], analyses: Optional[List[Dict[str, Any]]] = None) -> List[Dict[str, Any]]:
    base_url = portal.get("url") or ""
    workflows: Dict[str, Dict[str, Any]] = {}
    workflows["read_portal"] = {
        "name": "read_portal",
        "description": "Ler a pagina inicial do portal e resumir o conteudo disponivel",
        "goal": "obter visao geral do portal",
        "risk": "read",
        "confidence": 0.8,
        "steps": [
            {"action": "navigate", "url": base_url, "description": "abrir pagina inicial"},
            {"action": "read", "description": "extrair conteudo, titulos e links"},
        ],
    }
    has_search = False
    for page in pages:
        inputs = page.get("inputs") or []
        if any((i.get("type") == "search") or any(k in _norm(i.get("name")) for k in ("pesquis", "buscar", "search", "q")) for i in inputs):
            has_search = True
            break
    if has_search:
        workflows["search_portal"] = {
            "name": "search_portal",
            "description": "Pesquisar um termo no portal e listar resultados",
            "goal": "encontrar informacoes por palavra-chave",
            "risk": "read",
            "confidence": 0.75,
            "steps": [
                {"action": "navigate", "url": base_url, "description": "abrir portal"},
                {"action": "search", "value": "{query}", "description": "pesquisar termo informado"},
                {"action": "read", "description": "ler resultados"},
            ],
        }
    for page in pages:
        url = page.get("url") or ""
        path = page.get("path") or urlparse(url).path or "home"
        if any(k in path.lower() for k in ("login", "signin", "logout")):
            continue
        name = "read_page_" + _slug(path)
        workflows[name] = {
            "name": name,
            "description": f"Ler a pagina {page.get('title') or path}",
            "goal": "extrair conteudo da pagina",
            "risk": "read",
            "confidence": 0.72,
            "steps": [
                {"action": "navigate", "url": url, "description": "abrir pagina"},
                {"action": "read", "description": "extrair conteudo"},
            ],
        }
        for form in (page.get("forms") or [])[:5]:
            fields = form.get("fields") or []
            if any((f.get("type") or "") == "password" for f in fields):
                continue
            if not fields:
                continue
            wf_name = "form_" + _slug((form.get("name") or "form") + "_" + path)
            steps: List[Dict[str, Any]] = [{"action": "navigate", "url": url, "description": "abrir pagina do formulario"}]
            for field in fields[:12]:
                sel = (field.get("selector") or {}).get("primary") or (field.get("selector") or {}).get("css") or ""
                steps.append({
                    "action": "fill", "selector": sel, "field": field.get("name") or field.get("label") or "",
                    "value": "{" + _slug(field.get("name") or field.get("label") or "campo") + "}",
                    "description": f"preencher {field.get('name') or field.get('label') or 'campo'}",
                })
            submit_sel = (form.get("submit_selector") or {}).get("primary") or (form.get("submit_selector") or {}).get("css") or ""
            steps.append({"action": "click", "selector": submit_sel, "description": f"enviar formulario ({form.get('submit_text') or 'submit'})"})
            steps.append({"action": "verify", "description": "verificar resposta sem erro"})
            workflows[wf_name] = {
                "name": wf_name,
                "description": f"Preencher e enviar o formulario '{form.get('name') or 'form'}' em {path}",
                "goal": "enviar dados do formulario",
                "risk": "change",
                "confidence": 0.65,
                "steps": steps,
            }
    # workflows sugeridos pelo modelo/heuristica por pagina
    for analysis in analyses or []:
        for wf in analysis.get("workflows") or []:
            name = _slug(wf.get("name") or "workflow")
            if name in {"read_page", "form"}:
                continue
            if name not in workflows:
                workflows[name] = {
                    "name": name,
                    "description": wf.get("description") or "",
                    "goal": wf.get("goal") or "",
                    "risk": wf.get("risk") or "read",
                    "confidence": float(wf.get("confidence") or 0.6),
                    "steps": wf.get("steps") or [],
                }
    return list(workflows.values())


def _match_page(pages: List[Dict[str, Any]], term: str) -> Optional[Dict[str, Any]]:
    low = _norm(term)
    if not low:
        return None
    best = None
    best_score = 0
    for page in pages:
        title = _norm(page.get("title"))
        path = _norm(page.get("path")).strip("/")
        url = _norm(page.get("url"))
        score = 0
        if title and len(title) >= 3 and (low in title or title in low):
            score += 3
        if path and len(path) >= 2 and (low in path or path in low):
            score += 2
        if url and low in url:
            score += 1
        if score > best_score:
            best_score = score
            best = page
    return best if best_score >= 2 else None


def _heuristic_plan(portal: Dict[str, Any], knowledge: Dict[str, Any], request: str) -> Dict[str, Any]:
    text = (request or "").strip()
    low = _norm(text)
    pages = knowledge.get("pages") or []
    workflows = knowledge.get("workflows") or []
    wf_names = {w.get("name"): w for w in workflows}

    m = re.search(r"(?:pesquisar|pesquise|buscar|busque|procurar|procure)\s+(?:por\s+)?(.+)", text, re.IGNORECASE)
    if m:
        query = m.group(1).strip().strip('"').strip("'")
        return {
            "intent": "search", "workflow_name": "search_portal" if "search_portal" in wf_names else "",
            "action": "search", "params": {"query": query}, "risk": "read",
            "requires_confirmation": False, "explanation": f"Pesquisar por '{query}' no portal {portal.get('name')}",
            "source": "heuristic",
        }

    m = re.search(r"(?:baixar|baixe|download|baixar arquivo)\s+(.+)", text, re.IGNORECASE)
    if m:
        target = m.group(1).strip()
        return {
            "intent": "download", "workflow_name": "", "action": "download",
            "params": {"name": target}, "risk": "read", "requires_confirmation": False,
            "explanation": f"Baixar '{target}'", "source": "heuristic",
        }

    # -- desafios de autenticacao (admin) --------------------------------
    if any(k in low for k in ("aprovar acesso", "aprovar desafio", "aprovar 2fa", "aprovar codigo", "aprovar código", "aprovar pin", "aprovar oauth", "approve auth", "aprovar autenticacao", "aprovar autenticação")):
        params: Dict[str, Any] = {}
        cid = re.search(r"(chal_[a-zA-Z0-9]+)", text)
        if cid:
            params["challenge_id"] = cid.group(1)
        code_m = re.search(r"(?:codigo|código|code|pin|token|otp)\s*[:\-]?\s*([A-Za-z0-9\-_.]{3,})", text, re.IGNORECASE)
        if code_m:
            params["code"] = code_m.group(1)
        link_m = re.search(r"(https?://\S+)", text)
        if link_m:
            params["link"] = link_m.group(1)
        return {
            "intent": "auth_approve", "workflow_name": "", "action": "auth_approve", "params": params,
            "risk": "change", "requires_confirmation": True,
            "explanation": "Aprovar desafio de autenticacao com os dados informados pelo admin", "source": "heuristic",
        }
    if any(k in low for k in ("rejeitar acesso", "rejeitar desafio", "recusar acesso", "rejeitar 2fa", "rejeitar autenticacao", "rejeitar autenticação")):
        params = {}
        cid = re.search(r"(chal_[a-zA-Z0-9]+)", text)
        if cid:
            params["challenge_id"] = cid.group(1)
        return {
            "intent": "auth_reject", "workflow_name": "", "action": "auth_reject", "params": params,
            "risk": "change", "requires_confirmation": True,
            "explanation": "Rejeitar desafio de autenticacao", "source": "heuristic",
        }
    if any(k in low for k in ("desafios de autenticacao", "desafios de autenticação", "auth challenges", "pendencias de autenticacao", "pendências de autenticação", "listar desafios", "status do acesso", "desafio de acesso", "precisa de 2fa", "exige 2fa", "exige oauth", "exige pin")):
        return {
            "intent": "auth_list", "workflow_name": "", "action": "auth_list", "params": {"status": "pending"},
            "risk": "read", "requires_confirmation": False,
            "explanation": "Listar desafios de autenticacao pendentes do portal", "source": "heuristic",
        }

    # -- inspecao / catalogo universal -----------------------------------
    if any(k in low for k in ("elementos aprendidos", "elementos cadastrados", "elementos conhecidos", "listar elementos aprendidos", "catalogo aprendido")):
        return {
            "intent": "elements", "workflow_name": "", "action": "elements", "params": {},
            "risk": "read", "requires_confirmation": False,
            "explanation": "Listar elementos aprendidos do portal", "source": "heuristic",
        }
    if any(k in low for k in ("inspecionar", "inspecione", "mapear", "mapeie", "mapeamento", "listar elementos", "todos os elementos", "catalogo de elementos", "catálogo de elementos", "ver elementos", "elementos do portal", "elementos da pagina", "elementos da página", "inspecionar elementos")):
        params = {}
        page = _match_page(pages, text)
        if page:
            params["url"] = page.get("url")
        return {
            "intent": "inspect", "workflow_name": "", "action": "inspect", "params": params,
            "risk": "read", "requires_confirmation": False,
            "explanation": f"Inspecionar todos os elementos do portal {portal.get('name')}", "source": "heuristic",
        }

    # -- extracao / captura / avaliacao ----------------------------------
    if re.search(r"(?:extrair|extraia|obter|pegue|leia|ler)\s+(?:a\s+|os\s+)?(?:dados\s+da\s+)?tabela", text, re.IGNORECASE):
        params = {"type": "table"}
        page = _match_page(pages, text)
        if page:
            params["url"] = page.get("url")
        return {
            "intent": "extract", "workflow_name": "", "action": "extract", "params": params,
            "risk": "read", "requires_confirmation": False,
            "explanation": "Extrair tabela da pagina", "source": "heuristic",
        }
    m = re.search(r"(?:extrair|extraia|obter|pegue)\s+(?:o\s+)?texto\s+(?:de|da|do)\s+(.+)", text, re.IGNORECASE)
    if m:
        return {
            "intent": "extract", "workflow_name": "", "action": "extract",
            "params": {"type": "text", "name": m.group(1).strip()},
            "risk": "read", "requires_confirmation": False,
            "explanation": f"Extrair texto de '{m.group(1).strip()}'", "source": "heuristic",
        }
    if any(k in low for k in ("tirar screenshot", "tire screenshot", "capturar tela", "capture tela", "tirar print", "tire print", "tirar captura", "screenshot", "print da tela")):
        params = {}
        page = _match_page(pages, text)
        if page:
            params["url"] = page.get("url")
        return {
            "intent": "screenshot", "workflow_name": "", "action": "screenshot", "params": params,
            "risk": "read", "requires_confirmation": False,
            "explanation": "Capturar screenshot da pagina", "source": "heuristic",
        }
    m = re.search(r"(?:executar|execute|avaliar|avalie|evaluate)\s+(?:o\s+)?(?:script|js|javascript)\s+(.+)", text, re.IGNORECASE)
    if m:
        return {
            "intent": "evaluate", "workflow_name": "", "action": "evaluate",
            "params": {"script": m.group(1).strip()},
            "risk": "read", "requires_confirmation": False,
            "explanation": "Avaliar script JavaScript seguro na pagina", "source": "heuristic",
        }

    # -- abas / dialogos / drag / rolagem / espera / teclado / hover -----
    if any(k in low for k in ("listar abas", "abas abertas", "quais abas")):
        return {
            "intent": "tab", "workflow_name": "", "action": "tab", "params": {"op": "list"},
            "risk": "read", "requires_confirmation": False,
            "explanation": "Listar abas abertas", "source": "heuristic",
        }
    m = re.search(r"(?:trocar|mudar|ir)\s+(?:para\s+)?(?:a\s+)?aba\s+(.+)", text, re.IGNORECASE)
    if m:
        target = m.group(1).strip()
        params = {"op": "switch", "target": target}
        if target.isdigit():
            params["index"] = int(target)
        return {
            "intent": "tab", "workflow_name": "", "action": "tab", "params": params,
            "risk": "read", "requires_confirmation": False,
            "explanation": f"Trocar para a aba '{target}'", "source": "heuristic",
        }
    m = re.search(r"(?:fechar)\s+(?:a\s+)?aba\s*(.*)", text, re.IGNORECASE)
    if m:
        target = m.group(1).strip()
        params = {"op": "close"}
        if target.isdigit():
            params["index"] = int(target)
        elif target:
            params["target"] = target
        return {
            "intent": "tab", "workflow_name": "", "action": "tab", "params": params,
            "risk": "interact", "requires_confirmation": False,
            "explanation": "Fechar aba", "source": "heuristic",
        }
    if re.search(r"(?:aceitar|aceite|confirmar|confirme)\s+(?:o\s+)?(?:dialogo|diálogo|alerta|popup)", text, re.IGNORECASE):
        return {
            "intent": "dialog", "workflow_name": "", "action": "dialog", "params": {"accept": True},
            "risk": "interact", "requires_confirmation": False,
            "explanation": "Aceitar dialogo/alerta", "source": "heuristic",
        }
    if re.search(r"(?:cancelar|recusar|dispensar|rejeitar)\s+(?:o\s+)?(?:dialogo|diálogo|alerta|popup)", text, re.IGNORECASE):
        return {
            "intent": "dialog", "workflow_name": "", "action": "dialog", "params": {"accept": False},
            "risk": "interact", "requires_confirmation": False,
            "explanation": "Cancelar dialogo/alerta", "source": "heuristic",
        }
    m = re.search(r"(?:arrastar|arraste|drag)\s+(.+?)\s+(?:para|ate|até|sobre)\s+(.+)", text, re.IGNORECASE)
    if m:
        return {
            "intent": "drag_and_drop", "workflow_name": "", "action": "drag_and_drop",
            "params": {"source_name": m.group(1).strip(), "target_name": m.group(2).strip()},
            "risk": "interact", "requires_confirmation": False,
            "explanation": f"Arrastar '{m.group(1).strip()}' para '{m.group(2).strip()}'", "source": "heuristic",
        }
    if re.search(r"(?:rolar|role|scroll|descer a pagina|subir a pagina|descer a página|subir a página)", low):
        direction = "up" if any(k in low for k in ("cima", "subir", "topo", "inicio", "início")) else "down"
        if any(k in low for k in ("topo", "inicio", "início")):
            direction = "top"
        if any(k in low for k in ("fim", "final", "bottom")):
            direction = "bottom"
        amount_m = re.search(r"(\d+)\s*(?:px|pixels)?", low)
        return {
            "intent": "scroll", "workflow_name": "", "action": "scroll",
            "params": {"direction": direction, "amount": int(amount_m.group(1)) if amount_m else 600},
            "risk": "read", "requires_confirmation": False,
            "explanation": f"Rolar pagina ({direction})", "source": "heuristic",
        }
    m = re.search(r"(?:aguardar|aguarde|esperar|espere|wait)\s*(.*)", text, re.IGNORECASE)
    if m:
        rest = m.group(1).strip()
        params = {}
        sec_m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:s|seg|segundos?)?", rest, re.IGNORECASE)
        if sec_m and rest and re.match(r"^\s*\d", rest):
            params["ms"] = int(float(sec_m.group(1).replace(",", ".")) * 1000)
        elif rest:
            params["text"] = re.sub(r"^(?:por|pelo|pela|o|a)\s+", "", rest, flags=re.IGNORECASE).strip()
        else:
            params["ms"] = 1000
        return {
            "intent": "wait", "workflow_name": "", "action": "wait", "params": params,
            "risk": "read", "requires_confirmation": False,
            "explanation": "Aguardar condicao/tempo", "source": "heuristic",
        }
    m = re.search(r"(?:pressionar|pressione|apertar|aperte|tecla)\s+(.+)", text, re.IGNORECASE)
    if m:
        raw_key = m.group(1).strip().strip('"').strip("'")
        key_map = {"enter": "Enter", "entrar": "Enter", "tab": "Tab", "esc": "Escape", "escape": "Escape", "espaco": "Space", "espaço": "Space", "seta para baixo": "ArrowDown", "seta para cima": "ArrowUp", "seta para esquerda": "ArrowLeft", "seta para direita": "ArrowRight", "backspace": "Backspace", "delete": "Delete"}
        key = key_map.get(raw_key.lower(), raw_key)
        params = {"key": key}
        sel_m = re.search(r"\s+(?:em|no|na)\s+(.+)$", raw_key, re.IGNORECASE)
        if sel_m:
            params["key"] = key_map.get(sel_m.group(1).strip().lower(), raw_key.split()[0])
            params["name"] = sel_m.group(1).strip()
        return {
            "intent": "press_key", "workflow_name": "", "action": "press_key", "params": params,
            "risk": "interact", "requires_confirmation": False,
            "explanation": f"Pressionar tecla {params['key']}", "source": "heuristic",
        }
    m = re.search(r"(?:selecionar|selecione|escolher|escolha)\s+(.+?)\s+(?:em|no|na|do|da)\s+(.+)", text, re.IGNORECASE)
    if m:
        return {
            "intent": "select", "workflow_name": "", "action": "select",
            "params": {"value": m.group(1).strip().strip('"').strip("'"), "name": m.group(2).strip()},
            "risk": "interact", "requires_confirmation": False,
            "explanation": f"Selecionar '{m.group(1).strip()}' em '{m.group(2).strip()}'", "source": "heuristic",
        }
    m = re.search(r"(?:desmarcar|desmarque|desativar|desative)\s+(.+)", text, re.IGNORECASE)
    if m:
        return {
            "intent": "uncheck", "workflow_name": "", "action": "uncheck",
            "params": {"name": m.group(1).strip()},
            "risk": "interact", "requires_confirmation": False,
            "explanation": f"Desmarcar '{m.group(1).strip()}'", "source": "heuristic",
        }
    m = re.search(r"(?:marcar|marque|ativar|ative)\s+(.+)", text, re.IGNORECASE)
    if m:
        return {
            "intent": "check", "workflow_name": "", "action": "check",
            "params": {"name": m.group(1).strip()},
            "risk": "interact", "requires_confirmation": False,
            "explanation": f"Marcar '{m.group(1).strip()}'", "source": "heuristic",
        }
    m = re.search(r"(?:passar o mouse|passe o mouse|hover|pairar)\s+(?:em|sobre|no|na)?\s*(.+)", text, re.IGNORECASE)
    if m:
        return {
            "intent": "hover", "workflow_name": "", "action": "hover",
            "params": {"name": m.group(1).strip()},
            "risk": "interact", "requires_confirmation": False,
            "explanation": f"Passar o mouse em '{m.group(1).strip()}'", "source": "heuristic",
        }

    m = re.search(r"(?:preencher|preencha|digitar|digite)\s+(.+?)\s+(?:com|como)\s+(.+)", text, re.IGNORECASE)
    if m:
        field_name = m.group(1).strip()
        value = m.group(2).strip()
        submit = any(k in low for k in ("enviar", "envie", "salvar", "salve", "submeter", "confirmar"))
        return {
            "intent": "fill_form", "workflow_name": "", "action": "fill_form",
            "params": {"fields": [{"name": field_name, "value": value}], "submit": submit},
            "risk": "change" if submit else "interact", "requires_confirmation": submit,
            "explanation": f"Preencher campo '{field_name}'" + (" e enviar" if submit else ""), "source": "heuristic",
        }

    m = re.search(r"(?:clicar|clique|aperte|pressionar)\s+(?:em\s+|no\s+|na\s+|o\s+|a\s+)?(.+)", text, re.IGNORECASE)
    if m:
        target = m.group(1).strip().strip('"').strip("'")
        risk, reason = classify_click_text(target, kind="button")
        return {
            "intent": "click", "workflow_name": "", "action": "click",
            "params": {"name": target}, "risk": risk, "requires_confirmation": risk in {"change", "critical"},
            "explanation": f"Clicar em '{target}' ({reason})", "source": "heuristic",
        }

    m = re.search(r"(?:abrir|abra|acessar|acesse|navegar para|ir para|ver|leia|ler)\s+(.+)", text, re.IGNORECASE)
    if m:
        term = m.group(1).strip()
        page = _match_page(pages, term)
        if page:
            return {
                "intent": "read", "workflow_name": "", "action": "read",
                "params": {"url": page.get("url")}, "risk": "read", "requires_confirmation": False,
                "explanation": f"Ler a pagina '{page.get('title') or page.get('path')}'", "source": "heuristic",
            }

    page = _match_page(pages, text) if len(low) <= 60 else None
    if page and any(k in low for k in ("ler", "conteudo", "informacoes", "dados", "oque", "o que")):
        return {
            "intent": "read", "workflow_name": "", "action": "read", "params": {"url": page.get("url")},
            "risk": "read", "requires_confirmation": False,
            "explanation": f"Ler a pagina '{page.get('title') or page.get('path')}'", "source": "heuristic",
        }

    return {
        "intent": "read", "workflow_name": "read_portal" if "read_portal" in wf_names else "",
        "action": "execute_workflow" if "read_portal" in wf_names else "read",
        "params": {}, "risk": "read", "requires_confirmation": False,
        "explanation": f"Ler o conteudo do portal {portal.get('name')}", "source": "heuristic",
    }


def _normalize_plan(plan: Dict[str, Any], portal: Dict[str, Any], knowledge: Dict[str, Any]) -> Dict[str, Any]:
    action = str(plan.get("action") or "read").strip().lower()
    allowed = {
        "read", "search", "click", "fill_form", "fill", "select", "download", "upload", "navigate",
        "execute_workflow", "verify", "inspect", "elements", "list_elements", "act", "perform",
        "check", "uncheck", "radio", "hover", "press_key", "scroll", "wait", "drag_and_drop",
        "dialog", "tab", "extract", "screenshot", "evaluate", "sequence", "run_steps",
        "auth_list", "auth_status", "auth_challenges", "auth_approve", "approve_auth", "auth_reject", "reject_auth",
    }
    if action not in allowed:
        action = "read"
    params = plan.get("params") if isinstance(plan.get("params"), dict) else {}
    risk = str(plan.get("risk") or "").strip().lower()
    if risk not in {"read", "interact", "change", "critical"}:
        risk = classify_action(action, params)[0]
    wf_name = str(plan.get("workflow_name") or "").strip()
    if action == "execute_workflow" and not wf_name:
        wf_name = "read_portal"
    return {
        "intent": str(plan.get("intent") or action),
        "workflow_name": wf_name,
        "action": action,
        "params": params,
        "risk": risk,
        "requires_confirmation": bool(plan.get("requires_confirmation")) or risk in {"change", "critical"},
        "explanation": str(plan.get("explanation") or ""),
        "source": str(plan.get("source") or "heuristic"),
    }


def plan_request(portal: Dict[str, Any], knowledge: Dict[str, Any], request: str, model_router: Optional[ModelRouter] = None) -> Dict[str, Any]:
    heuristic = _heuristic_plan(portal, knowledge, request)
    if model_router and not model_router.heuristic_only:
        prompt = build_plan_prompt(portal, knowledge, request)
        model_data = model_router.complete_json(SYSTEM_PLANNER, prompt, max_tokens=900)
        if model_data:
            model_data["source"] = "model"
            plan = _normalize_plan(model_data, portal, knowledge)
            # se o modelo nao reconhecer uma acao de leitura basica, mantem heuristica
            if plan.get("action") or plan.get("workflow_name"):
                return plan
    return _normalize_plan(heuristic, portal, knowledge)
