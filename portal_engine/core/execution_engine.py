"""Motor de execucao: navega, le, pesquisa, clica, preenche, baixa, envia, executa workflows e comprova resultados."""
from __future__ import annotations

import re
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from ..browser.dom_analyzer import analyze_page
from ..browser.interaction_handler import click_element, fill_element, resolve_locator, select_option, wait_settled
from ..browser.playwright_driver import BrowserSession
from ..config import Config
from ..intelligence.confidence_manager import update_confidence
from ..security.action_validator import classify_action, classify_click_text, is_allowed_url, validate_url
from ..security.audit_logger import redact_value
from ..security.credential_vault import CredentialVault
from ..security.permission_manager import PermissionManager, normalize_permissions
from .discovery_engine import DiscoveryEngine
from .intelligence_engine import IntelligenceEngine
from .self_repair_engine import SelfRepairEngine
from .verification_engine import VerificationEngine


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _slug(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9]+", "-", str(text or "").lower()).strip("-")[:50] or "arquivo"


class ExecutionEngine:
    def __init__(
        self,
        db: Any,
        vault: CredentialVault,
        config: Config,
        audit: Any,
        verification: VerificationEngine,
        self_repair: SelfRepairEngine,
        discovery: Optional[DiscoveryEngine] = None,
        intelligence: Optional[IntelligenceEngine] = None,
    ):
        self.db = db
        self.vault = vault
        self.config = config
        self.audit = audit
        self.verification = verification
        self.self_repair = self_repair
        self.discovery = discovery
        self.intelligence = intelligence

    # -- helpers ----------------------------------------------------------
    def _finish(
        self,
        *,
        execution_id: str,
        portal: Dict[str, Any],
        action: str,
        params: Dict[str, Any],
        risk: str,
        confirm: bool,
        status: str,
        result: Dict[str, Any],
        error: str = "",
        started_at: str,
        t0: float,
        via: str,
        actor: str,
        request: str = "",
    ) -> Dict[str, Any]:
        duration_ms = int((time.perf_counter() - t0) * 1000)
        ok = bool(result.get("ok"))
        safe_result = redact_value(result)
        safe_params = redact_value(params)
        self.db.add_execution({
            "id": execution_id, "portal_id": portal["id"], "request": request, "action": action,
            "params": safe_params, "status": status, "risk": risk, "confirmed": bool(confirm),
            "result": safe_result, "error": error[:500], "started_at": started_at,
            "finished_at": now_iso(), "duration_ms": duration_ms, "model_used": result.get("model_used", ""), "via": via,
        })
        self.audit.log(
            portal["id"], action, risk=risk, allowed=status != "blocked", confirmed=bool(confirm),
            ok=ok, detail={"status": status, "error": error[:300], "url": result.get("url"), "execution_id": execution_id, "via": via},
            actor=actor, via=via,
        )
        out = dict(result)
        out.update({
            "execution_id": execution_id, "portal_id": portal["id"], "action": action,
            "risk": risk, "confirmed": bool(confirm), "status": status, "duration_ms": duration_ms,
        })
        if error:
            out["error"] = error
        return out

    def _blocked(
        self, portal: Dict[str, Any], action: str, params: Dict[str, Any], risk: str, confirm: bool,
        reason: str, requires_confirmation: bool, started_at: str, t0: float, via: str, actor: str, request: str = "",
    ) -> Dict[str, Any]:
        execution_id = f"exec_{uuid.uuid4().hex[:12]}"
        result = {
            "ok": False, "blocked": not requires_confirmation, "requires_confirmation": requires_confirmation,
            "reason": reason, "message": reason, "portal_id": portal["id"], "action": action,
            "risk": risk, "confirmed": bool(confirm),
        }
        return self._finish(
            execution_id=execution_id, portal=portal, action=action, params=params, risk=risk, confirm=confirm,
            status="needs_confirmation" if requires_confirmation else "blocked", result=result, error=reason,
            started_at=started_at, t0=t0, via=via, actor=actor, request=request,
        )

    def _element_by_name(self, portal_id: str, name: str, kind: Optional[str] = None) -> Optional[Dict[str, Any]]:
        target = (name or "").strip().lower()
        if not target:
            return None
        elements = self.db.list_elements(portal_id, kind=kind)
        for el in elements:
            if (el.get("name") or "").strip().lower() == target:
                return el
        for el in elements:
            n = (el.get("name") or "").strip().lower()
            if n and (target in n or n in target):
                return el
        return None

    def _precheck_click(self, portal: Dict[str, Any], params: Dict[str, Any]) -> Tuple[str, str, Optional[Dict[str, Any]]]:
        name = params.get("name") or params.get("text") or params.get("label") or ""
        if not name and params.get("selector"):
            sel = params.get("selector")
            for el in self.db.list_elements(portal["id"]):
                if el.get("selector") == sel or (isinstance(sel, str) and (el.get("selector") or {}).get("css") == sel):
                    return el.get("risk") or "interact", f"risco do elemento '{el.get('name')}'", el
            return "interact", "seletor direto", None
        el = self._element_by_name(portal["id"], name)
        if el:
            risk = el.get("risk") or classify_click_text(name, kind=el.get("kind") or "button")[0]
            return risk, f"elemento conhecido '{el.get('name')}'", el
        risk, reason = classify_click_text(name, kind="button")
        return risk, reason, None

    def _substitute(self, value: Any, params: Dict[str, Any]) -> Any:
        if not isinstance(value, str):
            return value
        fields = params.get("fields") if isinstance(params.get("fields"), dict) else {}
        field_list = params.get("fields") if isinstance(params.get("fields"), list) else []
        lookup: Dict[str, Any] = {}
        for k, v in params.items():
            if k not in {"fields", "confirm", "workflow", "name", "steps"}:
                lookup[str(k)] = v
        for k, v in fields.items():
            lookup[str(k)] = v
        for item in field_list:
            if isinstance(item, dict) and item.get("name"):
                lookup[str(item["name"])] = item.get("value", "")

        def repl(match: re.Match) -> str:
            key = match.group(1).strip()
            if key in lookup and lookup[key] is not None:
                return str(lookup[key])
            norm = re.sub(r"[^a-z0-9]+", "_", key.lower()).strip("_")
            for k, v in lookup.items():
                if re.sub(r"[^a-z0-9]+", "_", k.lower()).strip("_") == norm and v is not None:
                    return str(v)
            return match.group(0)

        return re.sub(r"\{([^{}]+)\}", repl, value)

    def _goto_authed(self, session: BrowserSession, portal: Dict[str, Any], target: str) -> Dict[str, Any]:
        nav = session.goto(target)
        if session.is_login_page():
            creds = self.vault.get_portal_credentials(portal["id"]) or {}
            if creds.get("username") or creds.get("password"):
                meta = portal.get("metadata") or {}
                res = session.login(portal, creds, selectors=meta.get("selectors") or creds.get("selectors") or {})
                if res.storage_state:
                    self.vault.set_storage_state(portal["id"], res.storage_state)
                if res.captcha:
                    raise RuntimeError(f"Portal exige captcha/MFA: {res.message}")
                if not res.ok:
                    raise RuntimeError(f"Login falhou: {res.message}")
                if (session.page.url or "").split("#")[0].rstrip("/") != target.split("#")[0].rstrip("/"):
                    nav = session.goto(target)
        return nav

    def _find_search_input(self, session: BrowserSession, portal_id: str, params: Dict[str, Any], snap: Dict[str, Any]) -> Any:
        if params.get("selector"):
            return params.get("selector")
        for el in self.db.list_elements(portal_id, kind="input"):
            purpose = (el.get("purpose") or "").lower()
            name = (el.get("name") or "").lower()
            if "search" in purpose or any(k in name for k in ("pesquis", "buscar", "search")):
                return el.get("selector")
        for inp in snap.get("inputs") or []:
            name = (inp.get("name") or inp.get("label") or "").lower()
            if inp.get("type") == "search" or any(k in name for k in ("pesquis", "buscar", "search", "busca")):
                return inp.get("selector")
        return 'input[type="search"], input[name="q"], input[name*="pesquisa" i], input[name*="busca" i], input[placeholder*="pesquis" i], input[placeholder*="buscar" i]'

    def _find_submit_selector(self, snap: Dict[str, Any], params: Dict[str, Any]) -> Any:
        if params.get("submit_selector"):
            return params.get("submit_selector")
        for form in snap.get("forms") or []:
            if form.get("submit_selector"):
                return form.get("submit_selector")
        for b in snap.get("buttons") or []:
            text = (b.get("text") or "").lower()
            if any(k in text for k in ("pesquisar", "buscar", "search", "enviar", "salvar", "submit", "confirmar")):
                return b.get("selector")
        return None

    def _find_input_selector(self, session: BrowserSession, portal_id: str, ref: str, snap: Dict[str, Any]) -> Any:
        low = (ref or "").strip().lower()
        if not low:
            return None
        for el in self.db.list_elements(portal_id, kind="input"):
            if (el.get("name") or "").strip().lower() == low or low in (el.get("name") or "").strip().lower():
                return el.get("selector")
        for inp in snap.get("inputs") or []:
            name = (inp.get("name") or "").lower()
            label = (inp.get("label") or "").lower()
            ph = (inp.get("placeholder") or "").lower()
            if low == name or low == label or low in name or low in label or low in ph:
                return inp.get("selector")
        return None

    def _resolve_click_selector(self, session: BrowserSession, portal: Dict[str, Any], params: Dict[str, Any], snap: Dict[str, Any]) -> Tuple[Any, Optional[Dict[str, Any]], str, str]:
        name = params.get("name") or params.get("text") or params.get("label") or ""
        selector = params.get("selector")
        element = None
        if name:
            element = self._element_by_name(portal["id"], name)
            if element and not selector:
                selector = element.get("selector")
        if not selector and name:
            low = name.strip().lower()
            for b in snap.get("buttons") or []:
                if low == (b.get("text") or "").strip().lower() or low in (b.get("text") or "").strip().lower():
                    selector = b.get("selector")
                    break
            if not selector:
                for l in snap.get("links") or []:
                    if low == (l.get("text") or "").strip().lower() or low in (l.get("text") or "").strip().lower():
                        selector = l.get("selector")
                        break
        if not selector:
            raise LookupError(f"Elemento nao encontrado: {name or params}")
        kind = (element or {}).get("kind") or "button"
        return selector, element, name, kind

    def _repair_or_fail(self, session: BrowserSession, portal_id: str, selector: Any, element: Optional[Dict[str, Any]], name: str, kind: str) -> Tuple[Any, Optional[Dict[str, Any]]]:
        if element:
            res = self.self_repair.repair_element(session.page, element)
            if res.get("repaired"):
                return res["selector"], res
            if res.get("found") and not res.get("repaired"):
                return selector, None
        else:
            res = self.self_repair.repair_selector(session.page, selector, hint_name=name, kind=kind)
            if res.get("repaired"):
                return res["selector"], res
        return selector, None

    # -- execucao ---------------------------------------------------------
    def execute(
        self,
        portal_id: str,
        action: str,
        params: Optional[Dict[str, Any]] = None,
        *,
        confirm: bool = False,
        via: str = "api",
        actor: str = "agent",
        request: str = "",
    ) -> Dict[str, Any]:
        portal = self.db.get_portal(portal_id)
        if not portal:
            raise ValueError(f"Portal nao encontrado: {portal_id}")
        params = dict(params or {})
        action = (action or "").strip().lower()
        started_at = now_iso()
        t0 = time.perf_counter()
        execution_id = f"exec_{uuid.uuid4().hex[:12]}"

        # acoes de conhecimento (sem navegador)
        if action in {"refresh_knowledge", "discover"}:
            if not self.discovery:
                return self._finish(execution_id=execution_id, portal=portal, action=action, params=params, risk="read", confirm=confirm, status="error", result={"ok": False}, error="Discovery indisponivel", started_at=started_at, t0=t0, via=via, actor=actor, request=request)
            res = self.discovery.discover(portal_id, sync_drive=bool(params.get("sync_drive")), refresh=True)
            return self._finish(execution_id=execution_id, portal=portal, action=action, params=params, risk="read", confirm=confirm, status="ok" if res.get("ok") else "error", result=res, error="" if res.get("ok") else res.get("message", ""), started_at=started_at, t0=t0, via=via, actor=actor, request=request)
        if action == "analyze":
            if not self.intelligence:
                return self._finish(execution_id=execution_id, portal=portal, action=action, params=params, risk="read", confirm=confirm, status="error", result={"ok": False}, error="Intelligence indisponivel", started_at=started_at, t0=t0, via=via, actor=actor, request=request)
            res = self.intelligence.analyze_portal(portal_id, use_model=bool(params.get("use_model", True)))
            return self._finish(execution_id=execution_id, portal=portal, action=action, params=params, risk="read", confirm=confirm, status="ok", result=res, started_at=started_at, t0=t0, via=via, actor=actor, request=request)

        workflow = None
        if action in {"execute_workflow", "workflow"}:
            ref = params.get("workflow") or params.get("workflow_name") or params.get("name") or ""
            workflow = self.db.find_workflow(portal_id, ref) if ref else None
            if not workflow:
                return self._finish(execution_id=execution_id, portal=portal, action=action, params=params, risk="read", confirm=confirm, status="error", result={"ok": False}, error=f"Workflow nao encontrado: {ref}", started_at=started_at, t0=t0, via=via, actor=actor, request=request)
            params["_workflow"] = workflow
            risk, reason = classify_action("execute_workflow", {"steps": workflow.get("steps") or []})
            if workflow.get("risk") in {"change", "critical"} and risk not in {"change", "critical"}:
                risk = workflow["risk"]
        elif action == "click":
            risk, reason, click_element_row = self._precheck_click(portal, params)
            if click_element_row:
                params["_element"] = click_element_row
        else:
            risk, reason = classify_action(action, params)

        perms = normalize_permissions(portal.get("permissions"))
        allowed, requires_conf, perm_reason = PermissionManager.check(perms, risk, action, confirm)
        if allowed and action == "download" and not PermissionManager.can_download(perms):
            allowed, requires_conf, perm_reason = False, False, "Download desativado para este portal"
        if not allowed:
            return self._blocked(portal, action, params, risk, confirm, perm_reason, requires_conf, started_at, t0, via, actor, request)

        creds = self.vault.get_portal_credentials(portal_id) or {}
        meta = portal.get("metadata") or {}
        storage_state = self.vault.get_storage_state(portal_id)
        base_url = portal["url"]
        result: Dict[str, Any] = {"ok": False}
        error = ""
        status = "error"
        try:
            with BrowserSession(self.config, self.vault, portal_id, storage_state, ignore_https_errors=bool(portal.get("allow_self_signed"))) as session:
                if action == "navigate":
                    target = validate_url(params.get("url") or base_url, base_url)
                    if not is_allowed_url(target, base_url, perms.get("allowed_origins")):
                        raise ValueError("URL fora do dominio permitido do portal")
                    nav = self._goto_authed(session, portal, target)
                    snap = session.snapshot()
                    checks = self.verification.verify_page(session.page, params.get("checks"), snapshot=snap)
                    result = {
                        "ok": True, "url": session.page.url, "title": snap.get("title") or "",
                        "status_code": nav.get("status") or 0, "summary": (snap.get("text") or "")[:500],
                        "headings": (snap.get("headings") or [])[:20], "checks": checks["checks"], "evidence": checks["evidence"],
                    }
                    status = "ok" if checks["passed"] else "partial"

                elif action == "read":
                    target = validate_url(params.get("url") or base_url, base_url)
                    if not is_allowed_url(target, base_url, perms.get("allowed_origins")):
                        raise ValueError("URL fora do dominio permitido do portal")
                    self._goto_authed(session, portal, target)
                    snap = session.snapshot()
                    selector_text = ""
                    if params.get("selector"):
                        loc, _, count = resolve_locator(session.page, params.get("selector"), 5000)
                        if count:
                            selector_text = (loc.inner_text(timeout=5000) or "")[:8000]
                    checks = self.verification.verify_page(session.page, params.get("checks"), snapshot=snap)
                    page_row = self.db.get_page_by_url(portal_id, (session.page.url or target).split("#")[0].rstrip("/"))
                    page_changed = False
                    if page_row:
                        change = self.verification.detect_change(page_row, snap)
                        page_changed = bool(change["changed"])
                        self.db.update_page(page_row["id"], last_verified_at=now_iso(), confidence=update_confidence(page_row.get("confidence") or 0.6, True, 0.03))
                        if page_changed:
                            self.db.add_history(portal_id, "page", page_row["id"], "content_changed", f"Conteudo diferente do conhecido em {page_row.get('title') or page_row.get('url')}", before={"content_hash": page_row.get("content_hash")}, after={"content_hash": snap.get("content_hash"), "similarity": change["similarity"]}, created_at=now_iso())
                    result = {
                        "ok": bool(checks["passed"] or selector_text), "url": session.page.url, "title": snap.get("title") or "",
                        "text": selector_text or (snap.get("text") or "")[:8000],
                        "headings": (snap.get("headings") or [])[:30], "tables": (snap.get("tables") or [])[:10],
                        "links": [{"text": l.get("text"), "href": l.get("href")} for l in (snap.get("links") or [])[:50]],
                        "forms": [{"name": f.get("name"), "action": f.get("action"), "fields": [x.get("name") for x in (f.get("fields") or [])]} for f in (snap.get("forms") or [])[:10]],
                        "page_changed": page_changed, "checks": checks["checks"], "evidence": checks["evidence"],
                    }
                    status = "ok" if result["ok"] else "partial"

                elif action == "search":
                    query = str(params.get("query") or params.get("q") or "").strip()
                    if not query:
                        raise ValueError("Informe o termo de pesquisa (query)")
                    target = validate_url(params.get("url") or base_url, base_url)
                    if not is_allowed_url(target, base_url, perms.get("allowed_origins")):
                        raise ValueError("URL fora do dominio permitido do portal")
                    self._goto_authed(session, portal, target)
                    snap = session.snapshot()
                    search_sel = self._find_search_input(session, portal_id, params, snap)
                    loc, _, count = resolve_locator(session.page, search_sel, 5000)
                    if not count:
                        raise LookupError("Campo de pesquisa nao encontrado")
                    loc.fill(query, timeout=5000)
                    submit_sel = self._find_submit_selector(snap, params)
                    if submit_sel:
                        sloc, _, scount = resolve_locator(session.page, submit_sel, 4000)
                        if scount:
                            sloc.click(timeout=5000)
                        else:
                            loc.press("Enter")
                    else:
                        loc.press("Enter")
                    wait_settled(session.page)
                    snap2 = session.snapshot()
                    checks = self.verification.verify_page(session.page, params.get("checks"), snapshot=snap2)
                    result = {
                        "ok": bool(checks["passed"]), "query": query, "url": session.page.url, "title": snap2.get("title") or "",
                        "text": (snap2.get("text") or "")[:6000],
                        "results": [{"text": l.get("text"), "href": l.get("href")} for l in (snap2.get("links") or [])[:40]],
                        "tables": (snap2.get("tables") or [])[:8], "checks": checks["checks"], "evidence": checks["evidence"],
                    }
                    status = "ok" if result["ok"] else "partial"

                elif action == "click":
                    element = params.get("_element")
                    target = params.get("url") or (element or {}).get("url") or base_url
                    target = validate_url(target, base_url)
                    if not is_allowed_url(target, base_url, perms.get("allowed_origins")):
                        raise ValueError("URL fora do dominio permitido do portal")
                    self._goto_authed(session, portal, target)
                    snap = session.snapshot()
                    selector, element2, name, kind = self._resolve_click_selector(session, portal, params, snap)
                    element = element or element2
                    repaired_info = None
                    loc, strategy, count = resolve_locator(session.page, selector, 4000)
                    if not count:
                        selector, repaired_info = self._repair_or_fail(session, portal_id, selector, element, name, kind)
                        loc, strategy, count = resolve_locator(session.page, selector, 4000)
                    if not count:
                        raise LookupError(f"Elemento nao encontrado: {name or selector}")
                    # revalida risco pelo texto real do elemento antes de clicar
                    try:
                        real_text = (loc.inner_text(timeout=2000) or "").strip()
                    except Exception:
                        real_text = name
                    real_risk, real_reason = classify_click_text(real_text or name, kind=kind)
                    if element and element.get("risk") in {"change", "critical"}:
                        real_risk = element["risk"]
                    if {"read": 1, "interact": 2, "change": 3, "critical": 4}.get(real_risk, 2) > {"read": 1, "interact": 2, "change": 3, "critical": 4}.get(risk, 1):
                        allowed2, req2, perm_reason2 = PermissionManager.check(perms, real_risk, action, confirm)
                        if not allowed2:
                            return self._blocked(portal, action, params, real_risk, confirm, perm_reason2, req2, started_at, t0, via, actor, request)
                        risk = real_risk
                        reason = real_reason
                    before_url = session.page.url
                    click_element(session.page, selector, timeout=8000)
                    session.page.wait_for_timeout(250)
                    snap2 = session.snapshot()
                    checks = self.verification.verify_page(session.page, params.get("checks"), snapshot=snap2)
                    if element:
                        self.db.update_element(
                            element["id"], success_count=int(element.get("success_count") or 0) + 1,
                            last_verified_at=now_iso(), confidence=update_confidence(element.get("confidence") or 0.6, True, 0.04),
                            updated_at=now_iso(),
                        )
                    result = {
                        "ok": bool(checks["passed"]), "clicked": name or selector,
                        "before_url": before_url, "url": session.page.url, "after_url": session.page.url,
                        "title": snap2.get("title") or "", "text": (snap2.get("text") or "")[:5000],
                        "dialogs": session.dialogs[-5:], "repaired": repaired_info,
                        "checks": checks["checks"], "evidence": checks["evidence"],
                    }
                    status = "ok" if result["ok"] else "partial"

                elif action in {"fill_form", "fill"}:
                    fields = params.get("fields")
                    if isinstance(fields, dict):
                        fields = [{"name": k, "value": v} for k, v in fields.items()]
                    if not isinstance(fields, list) or not fields:
                        raise ValueError("Informe os campos em 'fields'")
                    target = validate_url(params.get("url") or base_url, base_url)
                    if not is_allowed_url(target, base_url, perms.get("allowed_origins")):
                        raise ValueError("URL fora do dominio permitido do portal")
                    self._goto_authed(session, portal, target)
                    snap = session.snapshot()
                    filled: List[Dict[str, Any]] = []
                    for item in fields:
                        if not isinstance(item, dict):
                            continue
                        ref = item.get("selector") or item.get("name") or item.get("label") or item.get("field") or ""
                        value = item.get("value", "")
                        if isinstance(ref, dict):
                            sel = ref
                        elif isinstance(ref, str) and ref.startswith(("#", ".", "[", "role=")):
                            sel = ref
                        else:
                            sel = self._find_input_selector(session, portal_id, str(ref), snap)
                        if not sel:
                            raise LookupError(f"Campo nao encontrado: {ref}")
                        inp_type = ""
                        for inp in snap.get("inputs") or []:
                            if inp.get("selector") == sel:
                                inp_type = (inp.get("type") or "").lower()
                                break
                        if inp_type == "select":
                            select_option(session.page, sel, str(value), 6000)
                        else:
                            fill_element(session.page, sel, str(value), 6000)
                        filled.append({"name": item.get("name") or ref, "filled": True, "sensitive": inp_type == "password"})
                    submitted = False
                    if action == "fill_form" and params.get("submit"):
                        submit_sel = params.get("submit_selector") or self._find_submit_selector(snap, params)
                        if not submit_sel:
                            raise LookupError("Botao de envio nao encontrado")
                        sloc, _, scount = resolve_locator(session.page, submit_sel, 5000)
                        if not scount:
                            raise LookupError("Botao de envio nao encontrado")
                        sloc.click(timeout=6000)
                        wait_settled(session.page)
                        submitted = True
                    snap2 = session.snapshot()
                    checks = self.verification.verify_page(session.page, params.get("checks"), snapshot=snap2)
                    result = {
                        "ok": bool(checks["passed"]), "filled": filled, "submitted": submitted,
                        "url": session.page.url, "title": snap2.get("title") or "",
                        "text": (snap2.get("text") or "")[:5000], "dialogs": session.dialogs[-5:],
                        "checks": checks["checks"], "evidence": checks["evidence"],
                    }
                    status = "ok" if result["ok"] else "partial"

                elif action == "download":
                    selector = params.get("selector")
                    if not selector and params.get("name"):
                        el = self._element_by_name(portal_id, params["name"])
                        if el:
                            selector = el.get("selector")
                    if selector:
                        target = validate_url(params.get("url") or base_url, base_url)
                        self._goto_authed(session, portal, target)
                    url = params.get("url") if not selector else None
                    if url:
                        url = validate_url(url, base_url)
                        if not is_allowed_url(url, base_url, perms.get("allowed_origins")):
                            raise ValueError("URL fora do dominio permitido do portal")
                    dl = session.download(self.config.downloads_dir / portal_id, selector=selector, url=url)
                    checks = [{"type": "file_exists", "passed": Path(dl["path"]).is_file(), "detail": dl["path"]}]
                    result = {"ok": Path(dl["path"]).is_file(), **dl, "checks": checks, "evidence": {"url": dl.get("url"), "filename": dl.get("filename"), "size": dl.get("size")}}
                    status = "ok" if result["ok"] else "error"

                elif action == "upload":
                    file_path = params.get("file_path") or params.get("path") or ""
                    if not file_path or not Path(file_path).is_file():
                        raise FileNotFoundError(f"Arquivo nao encontrado: {file_path}")
                    target = validate_url(params.get("url") or base_url, base_url)
                    if not is_allowed_url(target, base_url, perms.get("allowed_origins")):
                        raise ValueError("URL fora do dominio permitido do portal")
                    self._goto_authed(session, portal, target)
                    snap = session.snapshot()
                    selector = params.get("selector")
                    if not selector:
                        for inp in snap.get("inputs") or []:
                            if (inp.get("type") or "").lower() == "file":
                                selector = inp.get("selector")
                                break
                    if not selector:
                        selector = 'input[type="file"]'
                    up = session.upload(selector, file_path)
                    submitted = False
                    if params.get("submit"):
                        submit_sel = params.get("submit_selector") or self._find_submit_selector(snap, params)
                        if submit_sel:
                            sloc, _, scount = resolve_locator(session.page, submit_sel, 5000)
                            if scount:
                                sloc.click(timeout=6000)
                                wait_settled(session.page)
                                submitted = True
                    snap2 = session.snapshot()
                    checks = self.verification.verify_page(session.page, params.get("checks"), snapshot=snap2)
                    result = {"ok": bool(checks["passed"]), **up, "submitted": submitted, "url": session.page.url, "text": (snap2.get("text") or "")[:4000], "checks": checks["checks"], "evidence": checks["evidence"]}
                    status = "ok" if result["ok"] else "partial"

                elif action in {"execute_workflow", "workflow"}:
                    assert workflow is not None
                    steps = workflow.get("steps") or []
                    step_results: List[Dict[str, Any]] = []
                    repaired_any: List[Dict[str, Any]] = []
                    all_ok = True
                    for idx, step in enumerate(steps):
                        step_res = self._run_step(session, portal, step, params, perms, confirm, step_results, repaired_any)
                        step_results.append({"index": idx, "action": step.get("action"), **step_res})
                        if not step_res.get("ok"):
                            all_ok = False
                            break
                    snap = session.snapshot()
                    checks = self.verification.verify_page(session.page, params.get("checks"), snapshot=snap)
                    ok = all_ok and checks["passed"]
                    wf_conf = update_confidence(workflow.get("confidence") or 0.6, ok, 0.06)
                    self.db.update_workflow(workflow["id"], confidence=wf_conf, status="tested" if ok else workflow.get("status"), updated_at=now_iso())
                    self.db.add_history(portal_id, "workflow", workflow["id"], "executed", f"Workflow '{workflow.get('name')}' {'concluido' if ok else 'falhou'}", after={"ok": ok, "steps": len(step_results)}, created_at=now_iso())
                    result = {
                        "ok": ok, "workflow": workflow.get("name"), "steps": step_results,
                        "url": session.page.url, "title": snap.get("title") or "",
                        "text": (snap.get("text") or "")[:6000], "repaired": repaired_any,
                        "checks": checks["checks"], "evidence": checks["evidence"],
                    }
                    status = "ok" if ok else "partial"

                elif action == "verify":
                    target = validate_url(params.get("url") or base_url, base_url)
                    if not is_allowed_url(target, base_url, perms.get("allowed_origins")):
                        raise ValueError("URL fora do dominio permitido do portal")
                    self._goto_authed(session, portal, target)
                    snap = session.snapshot()
                    ver = self.verification.verify_page(session.page, params.get("checks"), snapshot=snap)
                    result = {"ok": ver["passed"], "passed": ver["passed"], "checks": ver["checks"], "evidence": ver["evidence"], "url": session.page.url}
                    status = "ok" if ver["passed"] else "partial"

                else:
                    raise ValueError(f"Acao nao suportada: {action}")

                try:
                    session.save_storage_state()
                except Exception:
                    pass
        except Exception as exc:
            error = f"{type(exc).__name__}: {exc}"[:500]
            result = {"ok": False, "error": error}
            status = "error"

        return self._finish(
            execution_id=execution_id, portal=portal, action=action, params=params, risk=risk,
            confirm=confirm, status=status, result=result, error=error, started_at=started_at,
            t0=t0, via=via, actor=actor, request=request,
        )

    def _run_step(self, session: BrowserSession, portal: Dict[str, Any], step: Dict[str, Any], params: Dict[str, Any], perms: Dict[str, Any], confirm: bool, prior: List[Dict[str, Any]], repaired_any: List[Dict[str, Any]]) -> Dict[str, Any]:
        act = (step.get("action") or "").strip().lower()
        base_url = portal["url"]
        try:
            if act == "navigate":
                url = self._substitute(step.get("url") or base_url, params)
                target = validate_url(str(url), base_url)
                if not is_allowed_url(target, base_url, perms.get("allowed_origins")):
                    return {"ok": False, "error": "URL fora do dominio permitido"}
                nav = self._goto_authed(session, portal, target)
                return {"ok": True, "url": session.page.url, "status": nav.get("status") or 0}
            if act == "read":
                snap = session.snapshot()
                return {"ok": True, "url": session.page.url, "title": snap.get("title") or "", "text": (snap.get("text") or "")[:4000]}
            if act == "search":
                query = str(self._substitute(step.get("value") or params.get("query") or params.get("q") or "", params)).strip()
                if not query or query == "{query}":
                    return {"ok": False, "error": "Termo de pesquisa ausente"}
                snap = session.snapshot()
                sel = self._find_search_input(session, portal["id"], {}, snap)
                loc, _, count = resolve_locator(session.page, sel, 5000)
                if not count:
                    return {"ok": False, "error": "Campo de pesquisa nao encontrado"}
                loc.fill(query, timeout=5000)
                submit_sel = self._find_submit_selector(snap, {})
                if submit_sel:
                    sloc, _, scount = resolve_locator(session.page, submit_sel, 4000)
                    if scount:
                        sloc.click(timeout=5000)
                    else:
                        loc.press("Enter")
                else:
                    loc.press("Enter")
                wait_settled(session.page)
                snap2 = session.snapshot()
                return {"ok": True, "query": query, "url": session.page.url, "text": (snap2.get("text") or "")[:4000]}
            if act == "click":
                snap = session.snapshot()
                selector, element, name, kind = self._resolve_click_selector(session, portal, step, snap)
                loc, _, count = resolve_locator(session.page, selector, 4000)
                if not count:
                    selector, rep = self._repair_or_fail(session, portal["id"], selector, element, name, kind)
                    if rep:
                        repaired_any.append({"element": name, **rep})
                    loc, _, count = resolve_locator(session.page, selector, 4000)
                if not count:
                    return {"ok": False, "error": f"Elemento nao encontrado: {name or selector}"}
                click_element(session.page, selector, timeout=8000)
                session.page.wait_for_timeout(200)
                snap2 = session.snapshot()
                return {"ok": True, "clicked": name or selector, "url": session.page.url, "title": snap2.get("title") or "", "text": (snap2.get("text") or "")[:3000]}
            if act == "fill":
                value = self._substitute(step.get("value", ""), params)
                if isinstance(value, str) and re.fullmatch(r"\{[^{}]+\}", value.strip()):
                    return {"ok": False, "error": f"Valor ausente para campo '{step.get('field') or step.get('selector')}'"}
                snap = session.snapshot()
                sel = step.get("selector")
                if not sel and step.get("field"):
                    sel = self._find_input_selector(session, portal["id"], str(step.get("field")), snap)
                if not sel:
                    return {"ok": False, "error": f"Campo nao encontrado: {step.get('field')}"}
                fill_element(session.page, sel, str(value), 6000)
                return {"ok": True, "field": step.get("field") or step.get("selector"), "filled": True}
            if act == "select":
                value = self._substitute(step.get("value", ""), params)
                snap = session.snapshot()
                sel = step.get("selector") or self._find_input_selector(session, portal["id"], str(step.get("field") or ""), snap)
                if not sel:
                    return {"ok": False, "error": "Select nao encontrado"}
                select_option(session.page, sel, str(value), 6000)
                return {"ok": True, "selected": True}
            if act == "wait":
                ms = int(step.get("ms") or step.get("value") or 500)
                session.page.wait_for_timeout(min(ms, 10000))
                return {"ok": True}
            if act == "verify":
                snap = session.snapshot()
                ver = self.verification.verify_page(session.page, step.get("checks") or params.get("checks"), snapshot=snap)
                return {"ok": ver["passed"], "checks": ver["checks"]}
            if act == "download":
                selector = step.get("selector")
                url = self._substitute(step.get("url") or "", params) if step.get("url") else None
                dl = session.download(self.config.downloads_dir / portal["id"], selector=selector, url=url or None)
                return {"ok": True, **dl}
            if act == "upload":
                file_path = self._substitute(step.get("file_path") or params.get("file_path") or "", params)
                selector = step.get("selector") or 'input[type="file"]'
                up = session.upload(selector, file_path)
                return {"ok": True, **up}
            return {"ok": False, "error": f"Etapa desconhecida: {act}"}
        except Exception as exc:
            return {"ok": False, "error": f"{type(exc).__name__}: {exc}"[:300]}
