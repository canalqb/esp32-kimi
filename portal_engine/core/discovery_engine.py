"""Motor de descoberta universal: navega, autentica, explora elementos dinamicos,
coleta DOM/ARIA/screenshots e salva conhecimento completo do portal.
"""
from __future__ import annotations

import hashlib
import json
import re
import time
from collections import deque
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List, Optional
from urllib.parse import urlparse

from ..browser.interaction_handler import click_element
from ..browser.playwright_driver import BrowserSession
from ..config import Config
from ..intelligence.model_router import ModelRouter
from ..intelligence.page_interpreter import _detect_purpose
from ..memory.knowledge_manager import KnowledgeManager
from ..memory.version_manager import VersionManager
from ..security.action_validator import (
    classify_click_text,
    is_allowed_url,
    should_skip_url,
    validate_url,
)
from ..security.credential_vault import CredentialVault
from ..security.permission_manager import normalize_permissions
from .auth_challenge_manager import AuthChallengeManager
from .intelligence_engine import IntelligenceEngine

INPUT_LIKE_KINDS = {
    "input", "select", "textarea", "checkbox", "radio", "switch", "combobox", "listbox",
    "contenteditable", "search", "range", "color", "date", "file", "hidden_input",
}
CLICKABLE_KINDS = {"button", "link", "clickable", "menuitem", "menuitemcheckbox", "menuitemradio", "tab", "summary", "option"}
READ_KINDS = {
    "heading", "label", "nav", "landmark", "table", "row", "cell", "dialog", "alert", "status",
    "image", "video", "audio", "canvas", "svg", "iframe", "tabpanel", "menu", "listbox", "tree",
    "treeitem", "progress", "tooltip", "scroll_container", "pagination", "cookies_banner",
    "validation", "form", "details", "element",
}


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _norm_url(url: str) -> str:
    raw = url or ""
    if "#/" in raw:
        return raw.split("#")[0].rstrip("/") + "#/" + raw.split("#/", 1)[1].rstrip("/")
    return raw.split("#")[0].rstrip("/") or raw.split("#")[0]


def _slug(text: str, max_len: int = 40) -> str:
    raw = re.sub(r"[^a-zA-Z0-9]+", "-", (text or "").strip().lower()).strip("-")
    return (raw or "home")[:max_len]


def _sel_key(sel: Any) -> str:
    if not isinstance(sel, dict):
        return str(sel or "")
    return str(sel.get("primary") or sel.get("css") or sel.get("xpath") or sel.get("id") or sel.get("name") or "")


def _element_key(el: Dict[str, Any]) -> str:
    sel = el.get("selector") or {}
    return "|".join([
        str(el.get("kind") or ""),
        str(el.get("name") or el.get("label") or el.get("text") or "").strip().lower(),
        _sel_key(sel),
        ",".join(str(x) for x in (el.get("frame_path") or sel.get("frame_path") or [])),
        ",".join(str(x) for x in (el.get("shadow_path") or sel.get("shadow_path") or [])),
    ])


def _legacy_key(item: Dict[str, Any]) -> str:
    sel = item.get("selector") if isinstance(item, dict) else None
    return "|".join([
        str((item or {}).get("text") or (item or {}).get("name") or (item or {}).get("href") or (item or {}).get("caption") or "").strip().lower(),
        _sel_key(sel),
    ])


def _merge_lists(base: List[Any], extra: List[Any], key_fn: Callable[[Any], str]) -> List[Any]:
    out = list(base or [])
    seen = {key_fn(x) for x in out}
    for item in extra or []:
        try:
            k = key_fn(item)
        except Exception:
            k = str(item)
        if k in seen:
            continue
        seen.add(k)
        out.append(item)
    return out


class DiscoveryEngine:
    def __init__(
        self,
        db: Any,
        knowledge: KnowledgeManager,
        versions: VersionManager,
        vault: CredentialVault,
        config: Config,
        model_router: ModelRouter,
        intelligence: Optional[IntelligenceEngine] = None,
        drive_client: Any = None,
        auth_manager: Optional[AuthChallengeManager] = None,
    ):
        self.db = db
        self.knowledge = knowledge
        self.versions = versions
        self.vault = vault
        self.config = config
        self.model_router = model_router
        self.intelligence = intelligence or IntelligenceEngine(db, knowledge, versions, model_router)
        self.drive_client = drive_client
        self.auth_manager = auth_manager or AuthChallengeManager(db, vault)

    # -- elementos --------------------------------------------------------
    def _element_risk_purpose(self, kind: str, name: str, href: str = "") -> tuple[str, str]:
        if kind in CLICKABLE_KINDS:
            click_kind = "link" if kind == "link" else "button"
            risk, _ = classify_click_text(name, kind=click_kind, href=href)
            purpose, _ = _detect_purpose(name, click_kind, href)
            return risk, purpose or kind
        if kind in INPUT_LIKE_KINDS:
            purpose, _ = _detect_purpose(name, "input", href)
            return "interact", purpose or "input"
        if kind == "form":
            return "change", "form"
        if kind == "table":
            return "read", "data_display"
        if kind in READ_KINDS:
            purpose, _ = _detect_purpose(name, kind, href)
            return "read", purpose or kind
        purpose, _ = _detect_purpose(name, kind, href)
        return "read", purpose or kind or "element"

    def _element_records(self, portal_id: str, page_id: str, url: str, snap: Dict[str, Any], existing: Dict[str, Dict[str, Any]]) -> List[Dict[str, Any]]:
        now = now_iso()
        records: List[Dict[str, Any]] = []
        seen = set()

        def add(kind: str, name: str, selector: Dict[str, Any], risk: str, purpose: str, confidence: float = 0.65, visible: bool = True, extra: Optional[Dict[str, Any]] = None) -> None:
            name = (name or "").strip()
            if not name:
                name = kind or "elemento"
            selector = selector if isinstance(selector, dict) else {"primary": str(selector or "")}
            key = "|".join([
                kind, name.lower(), _sel_key(selector),
                ",".join(str(x) for x in (selector.get("frame_path") or [])),
                ",".join(str(x) for x in (selector.get("shadow_path") or [])),
            ])
            if key in seen:
                return
            seen.add(key)
            digest = hashlib.sha1(key.encode("utf-8")).hexdigest()[:10]
            eid = f"el_{portal_id}_{page_id.split('_')[-1][:8]}_{digest}"
            prev = existing.get(eid) or {}
            records.append({
                "id": eid, "portal_id": portal_id, "page_id": page_id, "url": url, "kind": kind,
                "name": name[:160], "role": selector.get("role") or "", "selector": selector,
                "purpose": purpose, "risk": risk, "confidence": confidence, "visible": bool(visible),
                "success_count": prev.get("success_count", 0), "failure_count": prev.get("failure_count", 0),
                "created_at": prev.get("created_at") or now, "updated_at": now,
                "last_verified_at": now, "metadata": extra or {},
            })

        universal = snap.get("elements") or []
        if universal:
            for el in universal:
                if not isinstance(el, dict):
                    continue
                kind = str(el.get("kind") or "element")
                sel = el.get("selector") if isinstance(el.get("selector"), dict) else {}
                if not sel:
                    sel = {
                        "role": el.get("role") or "", "name": el.get("name") or "",
                        "text": el.get("text") or "", "label": el.get("label") or "",
                        "id": el.get("id") or "", "testid": el.get("testid") or "",
                        "name_attr": el.get("name_attr") or "", "placeholder": el.get("placeholder") or "",
                        "href": el.get("href") or "", "tag": el.get("tag") or "",
                        "kind": kind, "css": el.get("css") or "", "xpath": el.get("xpath") or "",
                        "primary": el.get("css") or el.get("xpath") or "",
                        "alternatives": [], "frame_path": el.get("frame_path") or [],
                        "shadow_path": el.get("shadow_path") or [],
                    }
                if el.get("frame_path") and not sel.get("frame_path"):
                    sel = dict(sel)
                    sel["frame_path"] = el.get("frame_path")
                if el.get("shadow_path") and not sel.get("shadow_path"):
                    sel = dict(sel)
                    sel["shadow_path"] = el.get("shadow_path")
                name = (
                    el.get("name") or el.get("label") or el.get("text") or el.get("placeholder")
                    or el.get("alt") or el.get("title") or el.get("id") or el.get("tag") or kind
                )
                href = el.get("href") or sel.get("href") or ""
                risk, purpose = self._element_risk_purpose(kind, str(name), str(href))
                if kind == "hidden_input" or el.get("type") == "hidden":
                    risk, purpose = "read", "hidden"
                extra: Dict[str, Any] = {
                    "tag": el.get("tag") or "", "type": el.get("type") or "",
                    "href": href, "src": el.get("src") or "", "placeholder": el.get("placeholder") or "",
                    "required": bool(el.get("required")), "disabled": bool(el.get("disabled")),
                    "readonly": bool(el.get("readonly")), "visible": bool(el.get("visible", True)),
                    "checked": el.get("checked"), "selected": el.get("selected"),
                    "expanded": el.get("expanded"), "pressed": el.get("pressed"),
                    "options": el.get("options") or [], "frame_path": el.get("frame_path") or [],
                    "shadow_path": el.get("shadow_path") or [], "ref": el.get("ref") or "",
                    "bbox": el.get("bbox"), "aria": el.get("aria") or {}, "data": el.get("data") or {},
                    "events": el.get("events") or [], "form_id": el.get("form_id") or "",
                    "context_text": str(el.get("context_text") or "")[:200],
                    "input_kind": kind if kind in INPUT_LIKE_KINDS else "",
                }
                if kind == "table" and isinstance(el.get("table"), dict):
                    extra["headers"] = el["table"].get("headers") or []
                    extra["rows_count"] = len(el["table"].get("rows") or [])
                if kind == "form":
                    extra["action"] = el.get("form_action") or el.get("action") or ""
                    extra["method"] = el.get("form_method") or el.get("method") or ""
                    extra["fields"] = el.get("fields") or []
                    extra["submit_selector"] = el.get("submit_selector") or {}
                    extra["submit_text"] = el.get("submit_text") or ""
                add(kind, str(name), sel, risk, purpose, visible=bool(el.get("visible", True)), extra=extra)

        # Fallback legado (snapshots antigos) + garantia de forms/tables
        has_kind = {r["kind"] for r in records}
        if not universal or "form" not in has_kind:
            for f in snap.get("forms") or []:
                name = f.get("name") or "form"
                sel = f.get("selector") or {}
                add("form", name, sel, "change", "form", extra={
                    "action": f.get("action"), "method": f.get("method"), "fields": f.get("fields") or [],
                    "submit_text": f.get("submit_text", ""), "submit_selector": f.get("submit_selector"),
                })
        if not universal or "table" not in has_kind:
            for t in snap.get("tables") or []:
                name = t.get("caption") or ("tabela " + " ".join((t.get("headers") or [])[:3])).strip() or "tabela"
                add("table", name, t.get("selector") or {}, "read", "data_display", extra={
                    "headers": t.get("headers") or [], "rows_count": len(t.get("rows") or []),
                })
        if not universal:
            for b in snap.get("buttons") or []:
                text = b.get("text") or (b.get("selector") or {}).get("name") or ""
                sel = b.get("selector") or {}
                risk, _ = classify_click_text(text, kind="button")
                purpose, _ = _detect_purpose(text, "button")
                add("button", text, sel, risk, purpose, extra={"disabled": b.get("disabled", False), "type": b.get("type", "")})
            for l in snap.get("links") or []:
                text = l.get("text") or l.get("href") or ""
                sel = l.get("selector") or {}
                risk, _ = classify_click_text(text, kind="link", href=l.get("href") or "")
                purpose, _ = _detect_purpose(text, "link", l.get("href") or "")
                add("link", text, sel, risk, purpose, extra={"href": l.get("href") or ""})
            for i in snap.get("inputs") or []:
                name = i.get("name") or i.get("label") or (i.get("selector") or {}).get("name") or ""
                sel = i.get("selector") or {}
                purpose, _ = _detect_purpose(name, "input")
                add("input", name, sel, "interact", purpose, extra={"type": i.get("type"), "required": i.get("required", False), "options": i.get("options") or []})
        return records

    # -- merge de snapshots dinamicos ------------------------------------
    def _merge_snapshot(self, base: Dict[str, Any], extra: Dict[str, Any]) -> int:
        before = len(base.get("elements") or [])
        base["elements"] = _merge_lists(base.get("elements") or [], extra.get("elements") or [], _element_key)
        for key in ("headings", "links", "buttons", "inputs", "forms", "tables", "navs", "dialogs", "api_hints", "tabs", "menus", "media", "custom_elements", "landmarks", "scroll_containers", "pagination", "validation", "cookies_banner", "alerts", "route_hints"):
            base[key] = _merge_lists(base.get(key) or [], extra.get(key) or [], _legacy_key)
        base["shadow_hosts"] = _merge_lists(base.get("shadow_hosts") or [], extra.get("shadow_hosts") or [], lambda x: str((x or {}).get("css") or (x or {}).get("host_css") or ""))
        base["frames"] = _merge_lists(base.get("frames") or [], extra.get("frames") or [], lambda x: "|".join(str(v) for v in (x or {}).get("frame_path") or []) + "|" + str((x or {}).get("url") or ""))
        extra_text = (extra.get("text") or "").strip()
        if extra_text and extra_text not in (base.get("text") or ""):
            base["text"] = ((base.get("text") or "") + "\n" + extra_text).strip()
        counts: Dict[str, int] = {}
        for el in base.get("elements") or []:
            k = str((el or {}).get("kind") or "element")
            counts[k] = counts.get(k, 0) + 1
        base["counts"] = counts
        base["element_counts"] = counts
        return max(0, len(base.get("elements") or []) - before)

    def _explore_dynamic(
        self,
        session: BrowserSession,
        snap: Dict[str, Any],
        base_url: str,
        perms: Dict[str, Any],
        depth: int,
        max_depth: int,
        visited: set[str],
        queue: deque,
        page_meta: Dict[str, Any],
        interactions: List[Dict[str, Any]],
        max_candidates: int = 12,
    ) -> int:
        """Interage com abas/acordeoes/dropdowns/botoes seguros para revelar elementos ocultos."""
        total = 0
        page_url = session.page.url
        # Scroll lazy para carregar conteudo
        try:
            before_count = len(snap.get("elements") or [])
            session.page.evaluate("() => { window.scrollTo(0, document.body ? document.body.scrollHeight : 0); }")
            time.sleep(0.25)
            extra = session.snapshot()
            added = self._merge_snapshot(snap, extra)
            if added:
                interactions.append({"type": "scroll_lazy", "url": page_url, "new_elements": added})
                total += 1
            try:
                session.page.evaluate("() => window.scrollTo(0, 0)")
            except Exception:
                pass
        except Exception:
            pass

        elements = snap.get("elements") or []
        candidates: List[Dict[str, Any]] = []
        for el in elements:
            if not isinstance(el, dict) or not el.get("visible") or el.get("disabled"):
                continue
            kind = el.get("kind") or ""
            name = str(el.get("name") or el.get("text") or "")
            sel = el.get("selector") or {}
            if not sel:
                continue
            aria = el.get("aria") or {}
            expanded = el.get("expanded")
            if expanded is None and isinstance(aria, dict):
                expanded = aria.get("aria-expanded")
            if kind == "tab":
                selected = el.get("selected")
                if selected is None and isinstance(aria, dict):
                    selected = aria.get("aria-selected")
                if selected in (True, "true"):
                    continue
                candidates.append({"el": el, "reason": "tab"})
            elif kind in ("summary", "details") or el.get("tag") == "summary":
                candidates.append({"el": el, "reason": "accordion"})
            elif kind == "combobox":
                candidates.append({"el": el, "reason": "combobox"})
            elif kind in ("button", "clickable") and (expanded in (False, "false") or any(k in name.lower() for k in ("abrir", "open", "expandir", "mostrar", "ver mais", "detalhes", "filtro", "menu", "modal"))):
                risk, _ = classify_click_text(name, kind="button")
                if risk == "interact":
                    candidates.append({"el": el, "reason": "reveal_button"})
            if len(candidates) >= max_candidates:
                break

        for cand in candidates[:max_candidates]:
            el = cand["el"]
            sel = el.get("selector") or {}
            name = str(el.get("name") or el.get("text") or el.get("kind") or "")
            before_url = session.page.url
            try:
                click_element(session.page, sel, timeout=5000, no_wait=True)
                time.sleep(0.25)
                try:
                    session.page.wait_for_load_state("domcontentloaded", timeout=3000)
                except Exception:
                    pass
                after_url = session.page.url
                extra = session.snapshot()
                added = self._merge_snapshot(snap, extra)
                # Se um dialogo/modal abriu, tenta fechar para nao bloquear proximos cliques
                try:
                    opened_dialog = any(
                        isinstance(e, dict) and e.get("kind") == "dialog" and e.get("visible")
                        for e in (extra.get("elements") or [])
                    )
                    if opened_dialog:
                        for btn in extra.get("elements") or []:
                            if not isinstance(btn, dict) or btn.get("kind") != "button" or not btn.get("visible"):
                                continue
                            bname = str(btn.get("name") or btn.get("text") or "").lower()
                            if any(k in bname for k in ("fechar", "close", "cancelar", "entendi", "ok")):
                                try:
                                    click_element(session.page, btn.get("selector") or {}, timeout=3000, no_wait=True)
                                    time.sleep(0.15)
                                    break
                                except Exception:
                                    continue
                except Exception:
                    pass
                rec = {
                    "type": "reveal", "reason": cand["reason"], "element": name, "kind": el.get("kind"),
                    "before_url": before_url, "after_url": after_url, "new_elements": added,
                    "dialogs": list(session.dialogs[-2:]),
                }
                interactions.append(rec)
                total += 1
                if _norm_url(after_url) != _norm_url(before_url):
                    try:
                        clean = validate_url(after_url)
                        if is_allowed_url(clean, base_url, perms.get("allowed_origins")) and _norm_url(clean) not in visited and depth < max_depth:
                            queue.append((clean, depth + 1))
                    except Exception:
                        pass
                    try:
                        session.goto(before_url)
                    except Exception:
                        break
                else:
                    try:
                        session.page.keyboard.press("Escape")
                    except Exception:
                        pass
                    if _norm_url(session.page.url) != _norm_url(before_url):
                        try:
                            session.goto(before_url)
                        except Exception:
                            break
            except Exception as exc:
                interactions.append({"type": "reveal", "reason": cand["reason"], "element": name, "error": str(exc)[:160]})
                try:
                    if _norm_url(session.page.url) != _norm_url(before_url):
                        session.goto(before_url)
                except Exception:
                    pass
        return total

    # -- desafios ---------------------------------------------------------
    def _complete_open_challenges(self, portal_id: str, note: str = "Autenticacao concluida na descoberta") -> None:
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

    def discover(
        self,
        portal_id: str,
        *,
        max_pages: Optional[int] = None,
        max_depth: Optional[int] = None,
        include_screenshots: bool = True,
        allow_safe_clicks: bool = False,
        max_safe_clicks: Optional[int] = None,
        explore_dynamic: bool = True,
        login: bool = True,
        sync_drive: bool = False,
        refresh: bool = False,
    ) -> Dict[str, Any]:
        portal = self.db.get_portal(portal_id)
        if not portal:
            raise ValueError(f"Portal nao encontrado: {portal_id}")
        perms = normalize_permissions(portal.get("permissions"))
        max_pages = int(max_pages or self.config.max_pages)
        max_depth = int(self.config.max_depth if max_depth is None else max_depth)
        safe_click_limit = int(max_safe_clicks or 3)
        base_url = portal["url"]
        creds = self.vault.get_portal_credentials(portal_id) or {}
        meta = dict(portal.get("metadata") or {})
        selectors = meta.get("selectors") or creds.get("selectors") or {}
        storage_state = self.vault.get_storage_state(portal_id)
        login_info: Dict[str, Any] = {"attempted": False, "ok": False, "already": False, "captcha": False, "message": ""}
        blocked = False
        pages_new = 0
        pages_updated = 0
        pages_failed: List[Dict[str, str]] = []
        interactions_total = 0

        with BrowserSession(
            self.config, self.vault, portal_id, storage_state,
            ignore_https_errors=bool(portal.get("allow_self_signed")),
        ) as session:
            if login and (creds.get("username") or creds.get("password")):
                login_info["attempted"] = True
                res = session.login(portal, creds, selectors=selectors)
                login_info.update({
                    "ok": res.ok, "already": res.already, "captcha": res.captcha,
                    "message": res.message, "url": res.url, "title": res.title,
                    "requires_admin": bool(res.requires_admin), "challenge_kind": res.challenge_kind,
                })
                if res.storage_state and res.ok:
                    self.vault.set_storage_state(portal_id, res.storage_state)
                    session.storage_state = res.storage_state
                if res.requires_admin or res.captcha or res.challenge:
                    blocked = True
                    challenge = res.challenge or {
                        "kind": res.challenge_kind or ("captcha" if res.captcha else "mfa"),
                        "message": res.message,
                        "url": res.url,
                        "title": res.title,
                    }
                    saved_ch = self.auth_manager.create_or_update(portal_id, challenge, requested_by="discovery_engine", message=res.message)
                    login_info["challenge"] = challenge
                    meta["login"] = {k: v for k, v in login_info.items() if k not in {"storage_state", "challenge"}}
                    meta["auth_challenge"] = {
                        "id": saved_ch.get("id"), "kind": saved_ch.get("kind"), "status": saved_ch.get("status"),
                        "message": saved_ch.get("message"), "url": saved_ch.get("url"),
                        "created_at": saved_ch.get("created_at"), "expires_at": saved_ch.get("expires_at"),
                    }
                    meta["needs_discovery"] = True
                    self.db.update_portal(portal_id, status="needs_admin_auth", metadata=meta, updated_at=now_iso())
                    self.db.add_history(
                        portal_id, "portal", portal_id, "auth_challenge_created",
                        f"Desafio de autenticacao ({saved_ch.get('kind')}): {res.message}",
                        after={"challenge_id": saved_ch.get("id"), "kind": saved_ch.get("kind")},
                        created_at=now_iso(),
                    )
                    return {
                        "ok": False, "blocked": True, "requires_admin": True,
                        "captcha": bool(res.captcha or saved_ch.get("kind") == "captcha"),
                        "auth_challenge": saved_ch, "portal_id": portal_id,
                        "login": login_info, "message": res.message, "pages_discovered": 0,
                        "status": "needs_admin_auth",
                    }
                if res.ok:
                    self._complete_open_challenges(portal_id)
                    meta.pop("auth_challenge", None)
                    meta["needs_discovery"] = False
            elif login and storage_state:
                login_info.update({"attempted": False, "ok": True, "already": True, "message": "Sessao salva reutilizada"})

            queue: deque = deque([(base_url, 0)])
            visited: set[str] = set()
            discovered_order: List[str] = []
            while queue and len(discovered_order) < max_pages:
                url, depth = queue.popleft()
                norm = _norm_url(url)
                if norm in visited:
                    continue
                if url != base_url and should_skip_url(url):
                    continue
                if not is_allowed_url(url, base_url, perms.get("allowed_origins")):
                    continue
                visited.add(norm)
                try:
                    nav = session.goto(url)
                except Exception as exc:
                    pages_failed.append({"url": url, "error": str(exc)[:200]})
                    continue
                final_url = session.page.url
                final_norm = _norm_url(final_url)
                if final_norm != norm and final_norm in visited and url != base_url:
                    continue
                visited.add(final_norm)
                path = urlparse(final_url).path or "/"
                shot_path: Optional[Any] = None
                if include_screenshots:
                    shot_name = _slug(path) + "-" + hashlib.sha1(final_norm.encode("utf-8")).hexdigest()[:8] + ".png"
                    shot_path = self.config.screenshots_dir / portal_id / shot_name
                try:
                    snap = session.snapshot(screenshot_path=shot_path)
                except Exception as exc:
                    pages_failed.append({"url": url, "error": f"snapshot: {exc}"[:200]})
                    continue

                existing = self.db.get_page_by_url(portal_id, final_norm) or self.db.get_page_by_url(portal_id, final_url)
                now = now_iso()
                page_id = existing["id"] if existing else f"page_{portal_id}_{hashlib.sha1(final_norm.encode('utf-8')).hexdigest()[:10]}"
                old_elements = {e["id"]: e for e in self.db.list_elements(portal_id, page_id=page_id)} if existing else {}
                page_meta = dict(existing.get("metadata") or {}) if existing else {}
                page_meta.update({
                    "source": "discovery",
                    "links_count": len(snap.get("links") or []),
                    "buttons_count": len(snap.get("buttons") or []),
                    "forms_count": len(snap.get("forms") or []),
                })
                interactions: List[Dict[str, Any]] = []
                dynamic_count = 0

                # Exploracao dinamica: abas, acordeoes, comboboxes, botoes seguros e scroll lazy
                if explore_dynamic:
                    try:
                        dynamic_count += self._explore_dynamic(
                            session, snap, base_url, perms, depth, max_depth,
                            visited, queue, page_meta, interactions,
                            max_candidates=max(safe_click_limit, 12),
                        )
                    except Exception as exc:
                        interactions.append({"type": "explore_dynamic_error", "error": str(exc)[:200]})
                    interactions_total += dynamic_count

                # Cliques seguros opcionais (somente acoes sem alteracao)
                if allow_safe_clicks and depth < max_depth:
                    safe_buttons = []
                    for el in snap.get("elements") or []:
                        if not isinstance(el, dict):
                            continue
                        if el.get("kind") not in ("button", "clickable") or not el.get("visible") or el.get("disabled"):
                            continue
                        text = el.get("name") or el.get("text") or ""
                        if classify_click_text(text, kind="button")[0] != "interact":
                            continue
                        sel = el.get("selector") or {}
                        if sel:
                            safe_buttons.append({"text": text, "selector": sel})
                    if not safe_buttons:
                        safe_buttons = [
                            b for b in (snap.get("buttons") or [])
                            if not b.get("disabled") and classify_click_text(b.get("text") or "", kind="button")[0] == "interact"
                        ]
                    for b in safe_buttons[:safe_click_limit]:
                        sel = b.get("selector") or {}
                        if not sel:
                            continue
                        before_url = session.page.url
                        try:
                            click_element(session.page, sel, timeout=6000)
                            session.page.wait_for_timeout(200)
                            after_url = session.page.url
                            live_dialogs = list(session.dialogs)[-3:]
                            excerpt = (session.page.locator("body").inner_text(timeout=3000) or "")[:500]
                            extra = session.snapshot()
                            added = self._merge_snapshot(snap, extra)
                            interactions.append({
                                "type": "safe_click", "button": b.get("text"), "before_url": before_url,
                                "after_url": after_url, "dialogs": live_dialogs, "text_excerpt": excerpt,
                                "new_elements": added,
                            })
                            interactions_total += 1
                            if _norm_url(after_url) != _norm_url(before_url):
                                if _norm_url(after_url) not in visited:
                                    try:
                                        clean_after = validate_url(after_url)
                                        if is_allowed_url(clean_after, base_url, perms.get("allowed_origins")):
                                            queue.append((clean_after, depth + 1))
                                    except Exception:
                                        pass
                                break
                            try:
                                session.page.keyboard.press("Escape")
                            except Exception:
                                pass
                            if _norm_url(session.page.url) != _norm_url(before_url):
                                session.goto(before_url)
                        except Exception as exc:
                            interactions.append({"type": "safe_click", "button": b.get("text"), "error": str(exc)[:160]})
                            try:
                                session.goto(before_url)
                            except Exception:
                                pass
                if interactions:
                    page_meta["interactions"] = interactions
                    page_meta["dynamic_interactions"] = dynamic_count

                changed = bool(existing and existing.get("content_hash") != snap.get("content_hash"))
                page_meta.update({
                    "links_count": len(snap.get("links") or []),
                    "buttons_count": len(snap.get("buttons") or []),
                    "forms_count": len(snap.get("forms") or []),
                    "elements_count": len(snap.get("elements") or []),
                    "frames_count": len(snap.get("frames") or []),
                    "shadow_hosts_count": len(snap.get("shadow_hosts") or []),
                    "total_dom_elements": snap.get("total_dom_elements") or 0,
                })
                page_record = {
                    "id": page_id, "portal_id": portal_id, "url": final_norm, "path": path,
                    "title": snap.get("title") or path, "status_code": nav.get("status") or 0, "depth": depth,
                    "page_type": existing.get("page_type") if existing else "content",
                    "summary": existing.get("summary") if existing else "",
                    "content_text": snap.get("text") or "",
                    "headings": snap.get("headings") or [],
                    "links": snap.get("links") or [],
                    "buttons": snap.get("buttons") or [],
                    "inputs": snap.get("inputs") or [],
                    "forms": snap.get("forms") or [],
                    "tables": snap.get("tables") or [],
                    "navs": snap.get("navs") or [],
                    "dialogs": snap.get("dialogs") or [],
                    "api_hints": snap.get("api_hints") or [],
                    "elements_catalog": snap.get("elements") or [],
                    "frames": snap.get("frames") or [],
                    "shadow_hosts": snap.get("shadow_hosts") or [],
                    "network": snap.get("network") or {},
                    "console": snap.get("console") or {},
                    "tabs": snap.get("tabs") or [],
                    "browser_tabs": snap.get("browser_tabs") or [],
                    "menus": snap.get("menus") or [],
                    "media": snap.get("media") or [],
                    "custom_elements": snap.get("custom_elements") or [],
                    "landmarks": snap.get("landmarks") or [],
                    "scroll_containers": snap.get("scroll_containers") or [],
                    "pagination": snap.get("pagination") or [],
                    "validation": snap.get("validation") or [],
                    "cookies_banner": snap.get("cookies_banner") or [],
                    "alerts": snap.get("alerts") or [],
                    "route_hints": snap.get("route_hints") or [],
                    "element_counts": snap.get("element_counts") or snap.get("counts") or {},
                    "dom_counts": snap.get("dom_counts") or {},
                    "screenshot_path": snap.get("screenshot_path") or (existing.get("screenshot_path") if existing else ""),
                    "aria_snapshot": snap.get("aria_snapshot") or "",
                    "content_hash": snap.get("content_hash") or "",
                    "discovered_at": existing.get("discovered_at") if existing else now,
                    "updated_at": now, "last_verified_at": now,
                    "confidence": existing.get("confidence") if existing else 0.5,
                    "metadata": page_meta,
                }
                self.db.upsert_page(page_record)
                if existing:
                    pages_updated += 1
                    if changed:
                        self.db.add_history(
                            portal_id, "page", page_id, "content_changed",
                            f"Conteudo alterado: {page_record['title']}",
                            before={"content_hash": existing.get("content_hash"), "title": existing.get("title")},
                            after={"content_hash": page_record["content_hash"], "title": page_record["title"]},
                            created_at=now,
                        )
                else:
                    pages_new += 1
                    self.db.add_history(portal_id, "page", page_id, "discovered", f"Pagina descoberta: {page_record['title']}", after={"url": final_norm, "title": page_record["title"]}, created_at=now)

                # elementos (catalogo universal)
                records = self._element_records(portal_id, page_id, final_norm, snap, old_elements)
                self.db.execute("DELETE FROM elements WHERE portal_id=? AND page_id=?", (portal_id, page_id))
                for rec in records:
                    self.db.upsert_element(rec)

                discovered_order.append(final_norm)

                if depth < max_depth:
                    for link in snap.get("links") or []:
                        href = link.get("href") or ""
                        if not href:
                            continue
                        if href.startswith(("#/", "#!")):
                            try:
                                clean = validate_url(final_url.split("#")[0].rstrip("/") + "/" + href)
                            except ValueError:
                                continue
                        else:
                            if should_skip_url(href):
                                continue
                            try:
                                clean = validate_url(href, final_url)
                            except ValueError:
                                continue
                        if not is_allowed_url(clean, base_url, perms.get("allowed_origins")):
                            continue
                        if _norm_url(clean) not in visited:
                            queue.append((clean, depth + 1))
                    # dicas de rota SPA (data-route/data-href/etc.)
                    for hint in snap.get("route_hints") or []:
                        href = ""
                        if isinstance(hint, dict):
                            href = hint.get("href") or hint.get("route") or hint.get("url") or hint.get("value") or ""
                        else:
                            href = str(hint or "")
                        if not href:
                            continue
                        if href.startswith(("#/", "#!")):
                            try:
                                clean = validate_url(final_url.split("#")[0].rstrip("/") + "/" + href)
                            except ValueError:
                                continue
                        else:
                            if should_skip_url(href):
                                continue
                            try:
                                clean = validate_url(href, final_url)
                            except ValueError:
                                continue
                        if not is_allowed_url(clean, base_url, perms.get("allowed_origins")):
                            continue
                        if _norm_url(clean) not in visited:
                            queue.append((clean, depth + 1))

            try:
                session.save_storage_state()
            except Exception:
                pass

        # analise + exportacao + versao
        analysis_summary: Dict[str, Any] = {}
        try:
            analysis_summary = self.intelligence.analyze_portal(portal_id, use_model=True)
        except Exception as exc:
            self.knowledge.export_portal(portal_id)
            analysis_summary = {"ok": False, "error": str(exc)[:200]}

        meta["login"] = {k: v for k, v in login_info.items() if k not in {"storage_state", "challenge"}}
        meta["last_discovery"] = {
            "at": now_iso(), "pages": len(discovered_order), "max_pages": max_pages,
            "max_depth": max_depth, "safe_clicks": bool(allow_safe_clicks),
            "interactions": interactions_total, "explore_dynamic": bool(explore_dynamic),
        }
        if login_info.get("ok"):
            meta.pop("auth_challenge", None)
            meta["needs_discovery"] = False
        drive_result: Optional[Dict[str, Any]] = None
        if sync_drive and self.drive_client:
            try:
                drive_result = self.drive_client.sync_portal(portal_id)
                meta["drive_synced_at"] = now_iso()
            except Exception as exc:
                drive_result = {"ok": False, "error": str(exc)[:200]}
        status = "analyzed" if analysis_summary.get("ok", True) else "discovered"
        if pages_new == 0 and pages_updated > 0 and not analysis_summary.get("ok", True):
            status = "outdated"
        self.db.update_portal(portal_id, status=status, metadata=meta, last_discovered_at=now_iso(), updated_at=now_iso())
        self.db.add_history(portal_id, "portal", portal_id, "discovered", f"Descoberta concluida: {len(discovered_order)} pagina(s)", after={"pages": len(discovered_order), "new": pages_new, "updated": pages_updated, "login": login_info.get("ok")}, created_at=now_iso())
        exported = self.knowledge.export_portal(portal_id)
        pages_all = self.db.list_pages(portal_id)
        total_elements_catalog = sum(len(p.get("elements_catalog") or []) for p in pages_all)
        return {
            "ok": bool(discovered_order) and not blocked,
            "portal_id": portal_id,
            "pages_discovered": len(discovered_order),
            "pages_new": pages_new,
            "pages_updated": pages_updated,
            "pages_failed": pages_failed,
            "elements": len(self.db.list_elements(portal_id)),
            "elements_catalog": total_elements_catalog,
            "workflows": analysis_summary.get("workflows", len(self.db.list_workflows(portal_id))),
            "rules": analysis_summary.get("rules", len(self.db.list_rules(portal_id))),
            "confidence": analysis_summary.get("confidence"),
            "model_used": analysis_summary.get("model_used", "heuristic"),
            "login": login_info,
            "blocked": blocked,
            "requires_admin": False,
            "auth_challenge": None,
            "status": status,
            "files": exported.get("files", []),
            "drive_synced": bool(drive_result and drive_result.get("ok")),
            "drive": drive_result,
            "urls": discovered_order,
        }
