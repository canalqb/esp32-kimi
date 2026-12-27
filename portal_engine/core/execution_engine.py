"""Motor de execucao universal: navega, le, pesquisa, clica, preenche, baixa, envia,
executa workflows, interage com qualquer elemento (shadow DOM/iframes/ARIA/custom),
inspeciona catalogo completo, extrai dados, avalia JS seguro e gerencia desafios de auth.
"""
from __future__ import annotations

import hashlib
import re
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from ..browser.dom_analyzer import analyze_page
from ..browser.interaction_handler import (
    check_element,
    click_element,
    drag_and_drop,
    evaluate_safe,
    extract_attributes,
    extract_table,
    extract_text,
    fill_element,
    hover_element,
    hotkey,
    press_key,
    resolve_locator,
    screenshot_element,
    scroll_page,
    select_option,
    set_contenteditable,
    wait_for,
    wait_settled,
)
from ..browser.playwright_driver import BrowserSession
from ..config import Config
from ..intelligence.confidence_manager import update_confidence
from ..security.action_validator import classify_action, classify_click_text, is_allowed_url, validate_url
from ..security.audit_logger import redact_value
from ..security.credential_vault import CredentialVault
from ..security.permission_manager import PermissionManager, normalize_permissions
from .auth_challenge_manager import AuthChallengeManager
from .discovery_engine import CLICKABLE_KINDS, INPUT_LIKE_KINDS, DiscoveryEngine
from .intelligence_engine import IntelligenceEngine
from .self_repair_engine import SelfRepairEngine
from .verification_engine import VerificationEngine


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _slug(text: str) -> str:
    return re.sub(r"[^a-zA-Z0-9]+", "-", str(text or "").lower()).strip("-")[:50] or "arquivo"


class AdminAuthRequired(RuntimeError):
    def __init__(self, message: str, challenge: Optional[Dict[str, Any]] = None):
        super().__init__(message or "Aprovacao do admin necessaria")
        self.challenge = challenge or {}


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
        auth_manager: Optional[AuthChallengeManager] = None,
    ):
        self.db = db
        self.vault = vault
        self.config = config
        self.audit = audit
        self.verification = verification
        self.self_repair = self_repair
        self.discovery = discovery
        self.intelligence = intelligence
        self.auth_manager = auth_manager or AuthChallengeManager(db, vault)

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

    def _find_element(self, portal_id: str, ref: str, kind: Optional[str] = None) -> Optional[Dict[str, Any]]:
        target = (ref or "").strip().lower()
        if not target:
            return None
        elements = self.db.list_elements(portal_id, kind=kind)
        if not elements and kind:
            elements = self.db.list_elements(portal_id)
        if not elements:
            return None
        for el in elements:
            if (el.get("id") or "").lower() == target:
                return el
            meta = el.get("metadata") or {}
            if str(meta.get("ref") or "").lower() == target:
                return el
            sel = el.get("selector") or {}
            for key in ("primary", "css", "id", "name_attr", "xpath"):
                if str(sel.get(key) or "").strip().lower() == target:
                    return el
        for el in elements:
            if (el.get("name") or "").strip().lower() == target:
                return el
        for el in elements:
            n = (el.get("name") or "").strip().lower()
            if n and (target in n or n in target):
                return el
        return None

    def _element_by_name(self, portal_id: str, name: str, kind: Optional[str] = None) -> Optional[Dict[str, Any]]:
        return self._find_element(portal_id, name, kind=kind)

    def _precheck_click(self, portal: Dict[str, Any], params: Dict[str, Any]) -> Tuple[str, str, Optional[Dict[str, Any]]]:
        name = params.get("name") or params.get("text") or params.get("label") or params.get("ref") or ""
        if not name and params.get("selector"):
            sel = params.get("selector")
            for el in self.db.list_elements(portal["id"]):
                if el.get("selector") == sel or (isinstance(sel, str) and (el.get("selector") or {}).get("css") == sel):
                    return el.get("risk") or "interact", f"risco do elemento '{el.get('name')}'", el
            return "interact", "seletor direto", None
        el = self._find_element(portal["id"], name)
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

    def _record_challenge(self, portal: Dict[str, Any], session: BrowserSession, challenge: Optional[Dict[str, Any]], message: str) -> Dict[str, Any]:
        ch = challenge or {"kind": "mfa", "message": message, "url": session.page.url if session.page else "", "title": session.page.title() if session.page else ""}
        saved = self.auth_manager.create_or_update(portal["id"], ch, requested_by="execution_engine", message=message)
        meta = dict(portal.get("metadata") or {})
        meta["auth_challenge"] = {
            "id": saved.get("id"), "kind": saved.get("kind"), "status": saved.get("status"),
            "message": saved.get("message"), "url": saved.get("url"),
            "created_at": saved.get("created_at"), "expires_at": saved.get("expires_at"),
        }
        meta["needs_discovery"] = True
        self.db.update_portal(portal["id"], status="needs_admin_auth", metadata=meta, updated_at=now_iso())
        self.db.add_history(
            portal["id"], "portal", portal["id"], "auth_challenge_created",
            f"Desafio de autenticacao ({saved.get('kind')}): {message}",
            after={"challenge_id": saved.get("id"), "kind": saved.get("kind")}, created_at=now_iso(),
        )
        return saved

    def _goto_authed(self, session: BrowserSession, portal: Dict[str, Any], target: str) -> Dict[str, Any]:
        nav = session.goto(target)
        if session.is_login_page():
            creds = self.vault.get_portal_credentials(portal["id"]) or {}
            if creds.get("username") or creds.get("password"):
                meta = portal.get("metadata") or {}
                res = session.login(portal, creds, selectors=meta.get("selectors") or creds.get("selectors") or {})
                if res.requires_admin or res.captcha or res.challenge:
                    saved = self._record_challenge(portal, session, res.challenge, res.message)
                    raise AdminAuthRequired(res.message, saved)
                if res.storage_state:
                    self.vault.set_storage_state(portal["id"], res.storage_state)
                if not res.ok:
                    raise RuntimeError(f"Login falhou: {res.message}")
                self._clear_challenges(portal["id"])
                if (session.page.url or "").split("#")[0].rstrip("/") != target.split("#")[0].rstrip("/"):
                    nav = session.goto(target)
        else:
            # Pagina protegida pode redirecionar direto para desafio (2FA/OAuth/PIN/codigo/link)
            ch = session.detect_auth_challenge()
            if ch:
                done = session._try_auth_secret(ch, session.timeout_ms)
                if done:
                    self._clear_challenges(portal["id"])
                    nav = session.goto(target)
                else:
                    saved = self._record_challenge(portal, session, ch, ch.get("message") or "Desafio de autenticacao requerido")
                    raise AdminAuthRequired(ch.get("message") or "Desafio de autenticacao requerido", saved)
        return nav

    def _clear_challenges(self, portal_id: str, note: str = "Acesso autenticado com sucesso") -> None:
        try:
            for ch in self.db.list_auth_challenges(portal_id=portal_id, limit=20):
                if ch.get("status") in ("pending", "approved"):
                    self.auth_manager.complete(ch["id"], note=note)
        except Exception:
            pass
        try:
            self.vault.delete_auth_secret(portal_id)
        except Exception:
            pass
        portal = self.db.get_portal(portal_id)
        if portal:
            meta = dict(portal.get("metadata") or {})
            if meta.get("auth_challenge") or meta.get("needs_discovery"):
                meta.pop("auth_challenge", None)
                meta["needs_discovery"] = False
                updates: Dict[str, Any] = {"metadata": meta, "updated_at": now_iso()}
                if portal.get("status") == "needs_admin_auth":
                    updates["status"] = "registered"
                self.db.update_portal(portal_id, **updates)

    def _find_search_input(self, session: BrowserSession, portal_id: str, params: Dict[str, Any], snap: Dict[str, Any]) -> Any:
        if params.get("selector"):
            return params.get("selector")
        for el in self.db.list_elements(portal_id):
            if el.get("kind") not in INPUT_LIKE_KINDS:
                continue
            purpose = (el.get("purpose") or "").lower()
            name = (el.get("name") or "").lower()
            meta = el.get("metadata") or {}
            itype = str(meta.get("type") or "").lower()
            if "search" in purpose or itype == "search" or any(k in name for k in ("pesquis", "buscar", "search", "busca")):
                return el.get("selector")
        for el in snap.get("elements") or []:
            if el.get("kind") not in INPUT_LIKE_KINDS:
                continue
            name = (el.get("name") or el.get("label") or el.get("placeholder") or "").lower()
            if el.get("type") == "search" or any(k in name for k in ("pesquis", "buscar", "search", "busca")):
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
                return form["submit_selector"]
        for el in snap.get("elements") or []:
            if el.get("kind") not in ("button", "clickable"):
                continue
            text = (el.get("name") or el.get("text") or "").lower()
            if any(k in text for k in ("pesquisar", "buscar", "search", "enviar", "salvar", "submit", "confirmar", "continuar", "entrar")):
                return el.get("selector")
        for b in snap.get("buttons") or []:
            text = (b.get("text") or "").lower()
            if any(k in text for k in ("pesquisar", "buscar", "search", "enviar", "salvar", "submit", "confirmar")):
                return b.get("selector")
        return None

    def _find_input_selector(self, session: BrowserSession, portal_id: str, ref: str, snap: Dict[str, Any]) -> Any:
        low = (ref or "").strip().lower()
        if not low:
            return None
        for el in self.db.list_elements(portal_id):
            if el.get("kind") not in INPUT_LIKE_KINDS and el.get("kind") not in ("form",):
                continue
            name = (el.get("name") or "").strip().lower()
            sel = el.get("selector") or {}
            if low == name or low in name or low == str(sel.get("name_attr") or "").lower() or low == str(sel.get("id") or "").lower():
                return el.get("selector")
        for el in snap.get("elements") or []:
            if el.get("kind") not in INPUT_LIKE_KINDS:
                continue
            blob = " ".join(str(el.get(k) or "") for k in ("name", "label", "placeholder", "aria_label", "id", "name_attr")).lower()
            if low in blob:
                return el.get("selector")
        for inp in snap.get("inputs") or []:
            name = (inp.get("name") or "").lower()
            label = (inp.get("label") or "").lower()
            ph = (inp.get("placeholder") or "").lower()
            if low == name or low == label or low in name or low in label or low in ph:
                return inp.get("selector")
        return None

    def _resolve_generic_selector(
        self,
        session: BrowserSession,
        portal: Dict[str, Any],
        params: Dict[str, Any],
        snap: Dict[str, Any],
        kinds: Optional[Tuple[str, ...]] = None,
    ) -> Tuple[Any, Optional[Dict[str, Any]], str, str]:
        if params.get("selector"):
            sel = params["selector"]
            name = params.get("name") or params.get("text") or params.get("label") or ""
            return sel, None, str(name), str(params.get("kind") or "")
        ref = params.get("ref") or params.get("element_id") or params.get("name") or params.get("text") or params.get("label") or params.get("field") or ""
        if ref:
            element = self._find_element(portal["id"], str(ref))
            if element and element.get("selector"):
                return element["selector"], element, str(element.get("name") or ref), str(element.get("kind") or "")
            low = str(ref).strip().lower()
            for el in snap.get("elements") or []:
                if kinds and el.get("kind") not in kinds:
                    continue
                blob = " ".join(str(el.get(k) or "") for k in ("name", "text", "label", "placeholder", "aria_label", "id", "name_attr", "ref", "title")).lower()
                if low == str(el.get("name") or el.get("text") or "").strip().lower() or low in blob:
                    return el.get("selector"), el, str(el.get("name") or ref), str(el.get("kind") or "")
            for b in snap.get("buttons") or []:
                if kinds and "button" not in kinds:
                    continue
                if low == (b.get("text") or "").strip().lower() or low in (b.get("text") or "").strip().lower():
                    return b.get("selector"), None, str(b.get("text") or ref), "button"
            for l in snap.get("links") or []:
                if kinds and "link" not in kinds:
                    continue
                if low == (l.get("text") or "").strip().lower() or low in (l.get("text") or "").strip().lower():
                    return l.get("selector"), None, str(l.get("text") or ref), "link"
            for inp in snap.get("inputs") or []:
                if kinds and "input" not in kinds:
                    continue
                blob = " ".join(str(inp.get(k) or "") for k in ("name", "label", "placeholder")).lower()
                if low in blob:
                    return inp.get("selector"), None, str(inp.get("name") or ref), "input"
        raise LookupError(f"Elemento nao encontrado: {ref or params}")

    def _resolve_click_selector(self, session: BrowserSession, portal: Dict[str, Any], params: Dict[str, Any], snap: Dict[str, Any]) -> Tuple[Any, Optional[Dict[str, Any]], str, str]:
        name = params.get("name") or params.get("text") or params.get("label") or params.get("ref") or ""
        selector = params.get("selector")
        element = None
        if name:
            element = self._find_element(portal["id"], name)
            if element and not selector:
                selector = element.get("selector")
        if not selector and name:
            low = name.strip().lower()
            for el in snap.get("elements") or []:
                if el.get("kind") not in CLICKABLE_KINDS and el.get("kind") not in ("custom", "element"):
                    continue
                blob = " ".join(str(el.get(k) or "") for k in ("name", "text", "label", "aria_label", "title")).lower()
                if low == str(el.get("name") or el.get("text") or "").strip().lower() or low in blob:
                    selector = el.get("selector")
                    element = element or {"kind": el.get("kind") or "button", "name": el.get("name") or name}
                    break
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

    # -- resultados sem navegador ----------------------------------------
    def _list_elements_result(self, portal_id: str, params: Dict[str, Any]) -> Dict[str, Any]:
        kind = params.get("kind")
        page_id = params.get("page_id")
        rows = self.db.list_elements(portal_id, page_id=page_id, kind=kind)
        q = str(params.get("q") or params.get("query") or "").strip().lower()
        if q:
            filtered = []
            for el in rows:
                sel = el.get("selector") or {}
                blob = " ".join([
                    str(el.get("name") or ""), str(el.get("kind") or ""), str(el.get("purpose") or ""),
                    str(el.get("url") or ""), str(sel.get("primary") or ""), str(sel.get("css") or ""),
                    str((el.get("metadata") or {}).get("frame_path") or ""),
                ]).lower()
                if q in blob:
                    filtered.append(el)
            rows = filtered
        by_kind: Dict[str, int] = {}
        for el in rows:
            k = str(el.get("kind") or "element")
            by_kind[k] = by_kind.get(k, 0) + 1
        total = len(rows)
        offset = max(0, int(params.get("offset") or 0))
        limit = int(params.get("limit") or 200)
        limit = max(1, min(limit, 2000))
        return {
            "ok": True, "total": total, "count": len(rows[offset:offset + limit]),
            "offset": offset, "limit": limit, "by_kind": by_kind,
            "elements": rows[offset:offset + limit],
        }

    def _auth_list_result(self, portal_id: str, params: Dict[str, Any]) -> Dict[str, Any]:
        status = params.get("status")
        rows = self.auth_manager.list(portal_id=portal_id, status=status, limit=int(params.get("limit") or 100))
        return {"ok": True, "count": len(rows), "challenges": rows}

    def _generic_browser_action(
        self,
        session: BrowserSession,
        portal: Dict[str, Any],
        action: str,
        params: Dict[str, Any],
        perms: Dict[str, Any],
        repaired_any: Optional[List[Dict[str, Any]]] = None,
    ) -> Optional[Dict[str, Any]]:
        base_url = portal["url"]
        target = validate_url(params.get("url") or base_url, base_url)
        if not is_allowed_url(target, base_url, perms.get("allowed_origins")):
            raise ValueError("URL fora do dominio permitido do portal")
        if params.get("url") or not session.page.url or session.page.url == "about:blank":
            self._goto_authed(session, portal, target)
        snap = session.snapshot()

        if action in ("check", "uncheck", "radio"):
            selector, element, name, kind = self._resolve_generic_selector(
                session, portal, params, snap, kinds=("checkbox", "radio", "switch", "input", "clickable", "element"),
            )
            loc, strategy, count = resolve_locator(session.page, selector, 4000)
            if not count:
                raise LookupError(f"Elemento nao encontrado: {name or selector}")
            checked = action != "uncheck"
            res = check_element(session.page, selector, checked=checked, timeout=8000)
            session.page.wait_for_timeout(150)
            snap2 = session.snapshot()
            checks = self.verification.verify_page(session.page, params.get("checks"), snapshot=snap2)
            return {
                "ok": True, "checked": checked, "element": name or selector, "strategy": res.get("strategy"),
                "url": session.page.url, "title": snap2.get("title") or "", "text": (snap2.get("text") or "")[:4000],
                "checks": checks["checks"], "evidence": checks["evidence"],
            }

        if action == "hover":
            selector, element, name, kind = self._resolve_generic_selector(
                session, portal, params, snap, kinds=("button", "link", "clickable", "menuitem", "tab", "custom", "element"),
            )
            res = hover_element(session.page, selector, timeout=8000)
            session.page.wait_for_timeout(200)
            snap2 = session.snapshot()
            return {
                "ok": True, "hovered": name or selector, "strategy": res.get("strategy"),
                "url": session.page.url, "title": snap2.get("title") or "", "text": (snap2.get("text") or "")[:4000],
                "dialogs": session.dialogs[-5:],
            }

        if action == "press_key":
            key = str(params.get("key") or params.get("keys") or "Enter")
            selector = None
            name = ""
            if params.get("selector") or params.get("name") or params.get("ref") or params.get("label"):
                selector, _, name, _ = self._resolve_generic_selector(session, portal, params, snap)
            if "+" in key and not params.get("literal"):
                res = hotkey(session.page, key, selector=selector, timeout=8000)
            else:
                res = press_key(session.page, key, selector=selector, timeout=8000)
            session.page.wait_for_timeout(150)
            snap2 = session.snapshot()
            return {
                "ok": True, "key": key, "element": name or "", "result": res,
                "url": session.page.url, "title": snap2.get("title") or "", "text": (snap2.get("text") or "")[:4000],
                "dialogs": session.dialogs[-5:],
            }

        if action == "scroll":
            direction = str(params.get("direction") or params.get("to") or "down")
            amount = int(params.get("amount") or params.get("pixels") or 600)
            selector = None
            if params.get("selector") or params.get("name") or params.get("ref"):
                selector, _, _, _ = self._resolve_generic_selector(session, portal, params, snap)
            res = scroll_page(session.page, direction=direction, amount=amount, selector=selector, timeout=8000)
            snap2 = session.snapshot()
            return {
                "ok": True, "scrolled": res, "url": session.page.url,
                "title": snap2.get("title") or "", "text": (snap2.get("text") or "")[:4000],
            }

        if action == "wait":
            if params.get("ms") or params.get("milliseconds"):
                ms = max(0, min(int(params.get("ms") or params.get("milliseconds") or 500), 30000))
                session.page.wait_for_timeout(ms)
                res = {"ok": True, "waited_ms": ms}
            else:
                res = wait_for(
                    session.page,
                    selector=params.get("selector"),
                    text=params.get("text"),
                    url_contains=params.get("url_contains"),
                    timeout=int(params.get("timeout") or 8000),
                    state=str(params.get("state") or "visible"),
                )
            snap2 = session.snapshot()
            return {"ok": True, **res, "url": session.page.url, "title": snap2.get("title") or "", "text": (snap2.get("text") or "")[:3000]}

        if action == "drag_and_drop":
            src_params = {"selector": params.get("source_selector") or params.get("source"), "name": params.get("source_name")}
            dst_params = {"selector": params.get("target_selector") or params.get("target"), "name": params.get("target_name")}
            if not src_params["selector"] and not src_params["name"]:
                raise ValueError("Informe source/source_selector")
            if not dst_params["selector"] and not dst_params["name"]:
                raise ValueError("Informe target/target_selector")
            src, _, sname, _ = self._resolve_generic_selector(session, portal, src_params, snap)
            dst, _, tname, _ = self._resolve_generic_selector(session, portal, dst_params, snap)
            res = drag_and_drop(session.page, src, dst, timeout=8000)
            session.page.wait_for_timeout(200)
            snap2 = session.snapshot()
            return {
                "ok": True, "dropped": True, "source": sname or src, "target": tname or dst, "result": res,
                "url": session.page.url, "title": snap2.get("title") or "", "text": (snap2.get("text") or "")[:4000],
            }

        if action == "dialog":
            accept = bool(params.get("accept", True))
            prompt_text = params.get("prompt_text")
            once = bool(params.get("once", True))
            session.set_dialog_response(accept=accept, prompt_text=prompt_text, once=once)
            if params.get("selector") or params.get("name") or params.get("ref") or params.get("trigger"):
                trig_params = dict(params)
                if params.get("trigger"):
                    trig_params["name"] = params.get("trigger")
                selector, element, name, kind = self._resolve_click_selector(session, portal, trig_params, snap)
                click_element(session.page, selector, timeout=8000)
                session.page.wait_for_timeout(250)
            snap2 = session.snapshot()
            return {
                "ok": True, "accepted": accept, "prompt_text": prompt_text,
                "dialogs": session.dialogs[-5:], "url": session.page.url,
                "title": snap2.get("title") or "", "text": (snap2.get("text") or "")[:4000],
            }

        if action == "tab":
            op = str(params.get("op") or params.get("operation") or params.get("do") or "list").lower()
            if op in ("list", "ls", "listar"):
                tabs = session.list_tabs()
                return {"ok": True, "tabs": tabs, "count": len(tabs), "url": session.page.url}
            if op in ("switch", "trocar", "mudar"):
                target_tab = params.get("index") if params.get("index") is not None else params.get("target", 0)
                try:
                    target_tab = int(target_tab)
                except Exception:
                    pass
                res = session.switch_tab(target_tab)
                return {"ok": True, "active": res, "tabs": session.list_tabs(), "url": session.page.url}
            if op in ("close", "fechar"):
                target_tab = params.get("index") if params.get("index") is not None else params.get("target")
                try:
                    target_tab = int(target_tab) if target_tab is not None else None
                except Exception:
                    pass
                res = session.close_tab(target_tab)
                return {"ok": True, "closed": res, "tabs": session.list_tabs(), "url": session.page.url}
            raise ValueError(f"Operacao de aba desconhecida: {op}")

        if action == "extract":
            kind = str(params.get("type") or params.get("extract") or params.get("what") or "text").lower()
            selector = params.get("selector")
            if not selector and (params.get("name") or params.get("ref")):
                selector, _, _, _ = self._resolve_generic_selector(session, portal, params, snap)
            if kind in ("table", "tabela", "tables"):
                data = extract_table(session.page, selector, timeout=8000)
            elif kind in ("attributes", "atributos", "attrs"):
                if not selector:
                    raise ValueError("Informe selector para extrair atributos")
                data = extract_attributes(session.page, selector, attrs=params.get("attrs"), timeout=8000)
            else:
                data = extract_text(session.page, selector, timeout=8000, max_chars=int(params.get("max_chars") or 20000))
            return {"ok": True, "type": kind, "data": data, "url": session.page.url, "title": snap.get("title") or ""}

        if action == "screenshot":
            selector = params.get("selector")
            if not selector and (params.get("name") or params.get("ref")):
                selector, _, _, _ = self._resolve_generic_selector(session, portal, params, snap)
            out_dir = self.config.screenshots_dir / portal["id"]
            out_dir.mkdir(parents=True, exist_ok=True)
            path = params.get("path") or str(out_dir / f"shot_{int(time.time() * 1000)}.png")
            res = screenshot_element(session.page, selector=selector, path=path, timeout=8000)
            return {"ok": True, "path": path, "bytes": res.get("bytes"), "strategy": res.get("strategy"), "url": session.page.url}

        if action == "evaluate":
            script = params.get("script") or params.get("expression") or params.get("code") or ""
            res = evaluate_safe(session.page, str(script), params.get("arg"))
            return {"ok": True, "evaluated": True, "result": res.get("result"), "url": session.page.url, "title": snap.get("title") or ""}

        if action == "inspect":
            limit = int(params.get("limit") or 500)
            limit = max(1, min(limit, 5000))
            elements = snap.get("elements") or []
            out = {
                "ok": True, "url": session.page.url, "title": snap.get("title") or "",
                "counts": snap.get("counts") or {}, "element_counts": snap.get("element_counts") or snap.get("counts") or {},
                "dom_counts": snap.get("dom_counts") or {}, "total_dom_elements": snap.get("total_dom_elements"),
                "truncated": bool(snap.get("truncated")), "elements_total": len(elements),
                "elements": elements[:limit],
                "frames": snap.get("frames") or [], "shadow_hosts": snap.get("shadow_hosts") or [],
                "tabs": snap.get("tabs") or [], "browser_tabs": snap.get("browser_tabs") or [], "menus": snap.get("menus") or [],
                "media": snap.get("media") or [], "custom_elements": snap.get("custom_elements") or [],
                "landmarks": snap.get("landmarks") or [], "scroll_containers": snap.get("scroll_containers") or [],
                "pagination": snap.get("pagination") or [], "validation": snap.get("validation") or [],
                "cookies_banner": snap.get("cookies_banner") or [], "alerts": snap.get("alerts") or [],
                "route_hints": snap.get("route_hints") or [],
                "network": snap.get("network") or {}, "console": snap.get("console") or {},
                "dialogs_live": snap.get("dialogs_live") or [],
                "legacy_counts": {k: len(snap.get(k) or []) for k in ("headings", "links", "buttons", "inputs", "forms", "tables", "navs", "dialogs", "api_hints")},
                "text": (snap.get("text") or "")[:4000],
            }
            if params.get("save") and self.discovery:
                try:
                    clean_url = (session.page.url or target).split("#")[0].rstrip("/")
                    page_row = self.db.get_page_by_url(portal["id"], clean_url)
                    now = now_iso()
                    if not page_row:
                        page_id = f"page_{portal['id']}_{hashlib.sha1(clean_url.encode('utf-8')).hexdigest()[:10]}"
                        page_row = self.db.upsert_page({
                            "id": page_id, "portal_id": portal["id"], "url": clean_url,
                            "path": Path(clean_url).name or "/", "title": snap.get("title") or clean_url,
                            "status_code": 0, "depth": 0, "page_type": "content",
                            "content_text": snap.get("text") or "",
                            "discovered_at": now, "updated_at": now, "confidence": 0.6,
                            "metadata": {"source": "inspect"},
                        })
                    if page_row:
                        page_id = page_row["id"]
                        self.db.update_page(
                            page_id, elements_catalog=elements, frames=out["frames"], shadow_hosts=out["shadow_hosts"],
                            tabs=out["tabs"], menus=out["menus"], media=out["media"], custom_elements=out["custom_elements"],
                            landmarks=out["landmarks"], scroll_containers=out["scroll_containers"], pagination=out["pagination"],
                            validation=out["validation"], cookies_banner=out["cookies_banner"], alerts=out["alerts"],
                            route_hints=out["route_hints"], element_counts=out["element_counts"], dom_counts=out["dom_counts"],
                            content_text=snap.get("text") or page_row.get("content_text") or "",
                            updated_at=now,
                        )
                        old_elements = {e["id"]: e for e in self.db.list_elements(portal["id"], page_id=page_id)}
                        records = self.discovery._element_records(portal["id"], page_id, page_row["url"], snap, old_elements)
                        self.db.execute("DELETE FROM elements WHERE portal_id=? AND page_id=?", (portal["id"], page_id))
                        for rec in records:
                            self.db.upsert_element(rec)
                        out["saved"] = True
                        out["saved_elements"] = len(records)
                    # Se a inspecao funcionou sem desafio/login pendente, limpa desafio falso/expirado
                    if portal.get("status") == "needs_admin_auth" and not session.is_login_page() and not session.detect_auth_challenge():
                        self._clear_challenges(portal["id"], note="Inspecao publica concluida")
                except Exception as exc:
                    out["save_error"] = str(exc)[:200]
            return out

        return None

    # -- aprovacao/rejeicao de desafio (admin) ---------------------------
    def _approve_challenge(self, portal: Dict[str, Any], params: Dict[str, Any]) -> Dict[str, Any]:
        challenge_id = str(params.get("challenge_id") or params.get("id") or "")
        if not challenge_id:
            raise ValueError("Informe challenge_id")
        secret: Dict[str, Any] = {}
        if isinstance(params.get("secret"), dict):
            secret.update(params["secret"])
        for k in ("code", "pin", "token", "otp", "link", "url", "cookies", "storage_state"):
            if params.get(k) not in (None, ""):
                secret[k] = params.get(k)
        if not secret:
            raise ValueError("Informe code/pin/token/link/cookies/storage_state para aprovar o desafio")
        approved = self.auth_manager.approve(
            challenge_id, secret, approved_by=str(params.get("approved_by") or "admin"),
            note=str(params.get("note") or ""), expires_hours=float(params.get("expires_hours") or 24.0),
        )
        assert approved is not None
        meta = dict(portal.get("metadata") or {})
        meta["auth_challenge"] = {
            "id": approved.get("id"), "kind": approved.get("kind"), "status": approved.get("status"),
            "message": approved.get("message"), "url": approved.get("url"),
            "created_at": approved.get("created_at"), "expires_at": approved.get("expires_at"),
        }
        meta["needs_discovery"] = True
        self.db.update_portal(portal["id"], status="registered", metadata=meta, updated_at=now_iso())
        self.db.add_history(portal["id"], "portal", portal["id"], "auth_challenge_approved", f"Desafio {approved.get('kind')} aprovado pelo admin", after={"challenge_id": challenge_id, "kind": approved.get("kind")}, created_at=now_iso())
        if not params.get("revalidate", True) or not self.discovery:
            return {"ok": True, "approved": True, "challenge": approved, "revalidated": False}
        res = self.discovery.discover(
            portal["id"],
            max_pages=int(params.get("max_pages") or 10),
            max_depth=int(params.get("max_depth") or 2),
            include_screenshots=bool(params.get("include_screenshots", False)),
            login=True, sync_drive=False,
            explore_dynamic=bool(params.get("explore_dynamic", True)),
        )
        if res.get("ok"):
            completed = self.auth_manager.complete(challenge_id, note="Revalidado com aprovacao do admin")
            return {"ok": True, "approved": True, "revalidated": True, "challenge": completed, "discovery": res}
        if res.get("requires_admin"):
            updated = self.auth_manager.mark_pending(challenge_id, message=res.get("message") or "Desafio permanece", last_error=res.get("message") or "")
            return {"ok": False, "approved": True, "revalidated": False, "requires_admin": True, "challenge": updated, "discovery": res, "message": res.get("message") or "Desafio permanece"}
        updated = self.auth_manager.mark_pending(challenge_id, last_error=res.get("message") or "Login nao confirmado")
        return {"ok": False, "approved": True, "revalidated": False, "challenge": updated, "discovery": res, "message": res.get("message") or "Login nao confirmado"}

    def _reject_challenge(self, portal: Dict[str, Any], params: Dict[str, Any]) -> Dict[str, Any]:
        challenge_id = str(params.get("challenge_id") or params.get("id") or "")
        if not challenge_id:
            raise ValueError("Informe challenge_id")
        rejected = self.auth_manager.reject(challenge_id, rejected_by=str(params.get("rejected_by") or "admin"), note=str(params.get("note") or ""))
        assert rejected is not None
        meta = dict(portal.get("metadata") or {})
        meta["auth_challenge"] = {
            "id": rejected.get("id"), "kind": rejected.get("kind"), "status": rejected.get("status"),
            "message": rejected.get("message"), "url": rejected.get("url"),
            "created_at": rejected.get("created_at"), "expires_at": rejected.get("expires_at"),
        }
        meta["needs_discovery"] = False
        updates: Dict[str, Any] = {"metadata": meta, "updated_at": now_iso()}
        if portal.get("status") == "needs_admin_auth":
            updates["status"] = "auth_rejected"
        self.db.update_portal(portal["id"], **updates)
        self.db.add_history(portal["id"], "portal", portal["id"], "auth_challenge_rejected", f"Desafio {rejected.get('kind')} rejeitado pelo admin", after={"challenge_id": challenge_id}, created_at=now_iso())
        return {"ok": True, "rejected": True, "challenge": rejected}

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

        # acao generica: act/perform -> delega para acao interna
        if action in ("act", "perform"):
            nested = params.get("params") if isinstance(params.get("params"), dict) else {}
            inner = str(
                params.get("action") or params.get("do") or params.get("operation")
                or nested.get("action") or nested.get("do") or nested.get("operation") or "click"
            ).strip().lower()
            merged = {**nested, **params}
            merged.pop("params", None)
            params = merged
            params["_requested_action"] = action
            action = inner

        # acoes de conhecimento (sem navegador)
        if action in {"refresh_knowledge", "discover"}:
            if not self.discovery:
                return self._finish(execution_id=execution_id, portal=portal, action=action, params=params, risk="read", confirm=confirm, status="error", result={"ok": False}, error="Discovery indisponivel", started_at=started_at, t0=t0, via=via, actor=actor, request=request)
            res = self.discovery.discover(
                portal_id, sync_drive=bool(params.get("sync_drive")), refresh=True,
                max_pages=params.get("max_pages"), max_depth=params.get("max_depth"),
                allow_safe_clicks=bool(params.get("allow_safe_clicks", False)),
                explore_dynamic=bool(params.get("explore_dynamic", True)),
            )
            status = "ok" if res.get("ok") else ("needs_admin_auth" if res.get("requires_admin") else "error")
            return self._finish(execution_id=execution_id, portal=portal, action=action, params=params, risk="read", confirm=confirm, status=status, result=res, error="" if res.get("ok") else res.get("message", ""), started_at=started_at, t0=t0, via=via, actor=actor, request=request)
        if action == "analyze":
            if not self.intelligence:
                return self._finish(execution_id=execution_id, portal=portal, action=action, params=params, risk="read", confirm=confirm, status="error", result={"ok": False}, error="Intelligence indisponivel", started_at=started_at, t0=t0, via=via, actor=actor, request=request)
            res = self.intelligence.analyze_portal(portal_id, use_model=bool(params.get("use_model", True)))
            return self._finish(execution_id=execution_id, portal=portal, action=action, params=params, risk="read", confirm=confirm, status="ok", result=res, started_at=started_at, t0=t0, via=via, actor=actor, request=request)
        if action in {"elements", "list_elements"}:
            res = self._list_elements_result(portal_id, params)
            return self._finish(execution_id=execution_id, portal=portal, action="elements", params=params, risk="read", confirm=confirm, status="ok", result=res, started_at=started_at, t0=t0, via=via, actor=actor, request=request)
        if action in {"auth_list", "auth_status", "auth_challenges"}:
            res = self._auth_list_result(portal_id, params)
            return self._finish(execution_id=execution_id, portal=portal, action="auth_list", params=params, risk="read", confirm=confirm, status="ok", result=res, started_at=started_at, t0=t0, via=via, actor=actor, request=request)
        if action in {"auth_approve", "approve_auth", "auth_reject", "reject_auth"}:
            try:
                if action in {"auth_approve", "approve_auth"}:
                    res = self._approve_challenge(portal, params)
                else:
                    res = self._reject_challenge(portal, params)
                status = "ok" if res.get("ok") else ("needs_admin_auth" if res.get("requires_admin") else "partial")
                return self._finish(execution_id=execution_id, portal=portal, action=action, params=params, risk="change", confirm=confirm, status=status, result=res, error="" if res.get("ok") else res.get("message", ""), started_at=started_at, t0=t0, via=via, actor=actor, request=request)
            except Exception as exc:
                err = f"{type(exc).__name__}: {exc}"[:500]
                return self._finish(execution_id=execution_id, portal=portal, action=action, params=params, risk="change", confirm=confirm, status="error", result={"ok": False, "error": err}, error=err, started_at=started_at, t0=t0, via=via, actor=actor, request=request)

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
                        "elements_count": len(snap.get("elements") or []), "element_counts": snap.get("element_counts") or {},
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
                        "elements_count": len(snap.get("elements") or []), "element_counts": snap.get("element_counts") or {},
                        "frames_count": len(snap.get("frames") or []), "shadow_hosts_count": len(snap.get("shadow_hosts") or []),
                        "tabs": session.list_tabs(), "dialogs_live": session.dialogs[-5:],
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
                    try:
                        real_text = (loc.inner_text(timeout=2000) or "").strip()
                    except Exception:
                        real_text = name
                    real_risk, real_reason = classify_click_text(real_text or name, kind=kind)
                    if element and element.get("risk") in {"change", "critical"}:
                        real_risk = element["risk"]
                    levels = {"read": 1, "interact": 2, "change": 3, "critical": 4}
                    if levels.get(real_risk, 2) > levels.get(risk, 1):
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
                        "tabs": session.list_tabs(),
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
                        elif isinstance(ref, str) and ref.startswith(("#", ".", "[", "role=", "xpath=", "text=")):
                            sel = ref
                        else:
                            sel = self._find_input_selector(session, portal_id, str(ref), snap)
                        if not sel:
                            raise LookupError(f"Campo nao encontrado: {ref}")
                        loc, _, lcount = resolve_locator(session.page, sel, 5000)
                        if not lcount:
                            raise LookupError(f"Campo nao encontrado: {ref}")
                        inp_type = ""
                        try:
                            tag = str(loc.evaluate("el => (el.tagName || '').toUpperCase()"))
                            inp_type = str(loc.evaluate("el => (el.type || '').toLowerCase()"))
                            role = str(loc.get_attribute("role") or "").lower()
                            is_ce = bool(loc.evaluate("el => !!el.isContentEditable"))
                        except Exception:
                            tag, role, is_ce = "", "", False
                        if tag == "SELECT":
                            select_option(session.page, sel, str(value), 6000)
                        elif (tag == "INPUT" and inp_type in ("checkbox", "radio")) or role in ("checkbox", "radio", "switch"):
                            truthy = value if isinstance(value, bool) else str(value).strip().lower() not in ("", "0", "false", "nao", "não", "off", "no")
                            check_element(session.page, sel, checked=bool(truthy), timeout=6000)
                        elif is_ce:
                            set_contenteditable(session.page, sel, str(value), 6000)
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
                        for el in snap.get("elements") or []:
                            if el.get("kind") == "file" or el.get("type") == "file":
                                selector = el.get("selector")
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

                elif action == "sequence":
                    steps = params.get("steps") or []
                    if not isinstance(steps, list) or not steps:
                        raise ValueError("Informe 'steps' para sequence")
                    target = validate_url(params.get("url") or base_url, base_url)
                    if not is_allowed_url(target, base_url, perms.get("allowed_origins")):
                        raise ValueError("URL fora do dominio permitido do portal")
                    if params.get("url"):
                        self._goto_authed(session, portal, target)
                    step_results = []
                    repaired_any = []
                    all_ok = True
                    for idx, step in enumerate(steps):
                        if not isinstance(step, dict):
                            continue
                        step_res = self._run_step(session, portal, step, params, perms, confirm, step_results, repaired_any)
                        step_results.append({"index": idx, "action": step.get("action"), **step_res})
                        if not step_res.get("ok"):
                            all_ok = False
                            break
                    snap = session.snapshot()
                    result = {
                        "ok": all_ok, "steps": step_results, "url": session.page.url,
                        "title": snap.get("title") or "", "text": (snap.get("text") or "")[:5000],
                        "repaired": repaired_any,
                    }
                    status = "ok" if all_ok else "partial"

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
                    generic = self._generic_browser_action(session, portal, action, params, perms)
                    if generic is None:
                        raise ValueError(f"Acao nao suportada: {action}")
                    result = generic
                    status = "ok" if result.get("ok") else "partial"

                try:
                    session.save_storage_state()
                except Exception:
                    pass
        except AdminAuthRequired as exc:
            error = str(exc)[:500]
            result = {
                "ok": False, "requires_admin": True, "blocked": True,
                "auth_challenge": exc.challenge, "message": error,
            }
            status = "needs_admin_auth"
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
            if act in ("act", "perform"):
                nested = step.get("params") if isinstance(step.get("params"), dict) else {}
                inner = str(
                    step.get("action_inner") or step.get("do") or step.get("operation")
                    or step.get("inner_action") or nested.get("action") or nested.get("do")
                    or nested.get("operation") or "click"
                ).strip().lower()
                merged = {**nested, **step}
                merged.pop("params", None)
                merged["action"] = inner
                merged.pop("do", None)
                merged.pop("operation", None)
                return self._run_step(session, portal, merged, params, perms, confirm, prior, repaired_any)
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
                if step.get("selector") or step.get("text") or step.get("url_contains"):
                    res = wait_for(session.page, selector=step.get("selector"), text=step.get("text"), url_contains=step.get("url_contains"), timeout=int(step.get("timeout") or 8000), state=str(step.get("state") or "visible"))
                    return {"ok": True, **res}
                ms = int(step.get("ms") or step.get("value") or 500)
                session.page.wait_for_timeout(min(ms, 10000))
                return {"ok": True, "waited_ms": min(ms, 10000)}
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
            if act in ("check", "uncheck", "radio", "hover", "press_key", "scroll", "drag_and_drop", "dialog", "tab", "extract", "screenshot", "evaluate", "inspect"):
                step_params = dict(step)
                if step.get("value") is not None and not step_params.get("script"):
                    # permite {variaveis} em textos simples
                    for k in ("key", "direction", "text", "selector", "name", "ref"):
                        if isinstance(step_params.get(k), str):
                            step_params[k] = self._substitute(step_params[k], params)
                res = self._generic_browser_action(session, portal, act, step_params, perms, repaired_any)
                return res or {"ok": False, "error": f"Etapa sem resultado: {act}"}
            if act == "sequence":
                steps = step.get("steps") or []
                results = []
                all_ok = True
                for s in steps:
                    if not isinstance(s, dict):
                        continue
                    r = self._run_step(session, portal, s, params, perms, confirm, prior, repaired_any)
                    results.append({"action": s.get("action"), **r})
                    if not r.get("ok"):
                        all_ok = False
                        break
                return {"ok": all_ok, "steps": results}
            if act == "elements":
                return self._list_elements_result(portal["id"], step)
            return {"ok": False, "error": f"Etapa desconhecida: {act}"}
        except AdminAuthRequired:
            raise
        except Exception as exc:
            return {"ok": False, "error": f"{type(exc).__name__}: {exc}"[:300]}
