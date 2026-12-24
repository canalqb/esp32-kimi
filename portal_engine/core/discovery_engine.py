"""Motor de descoberta: navega, autentica, coleta DOM/ARIA/screenshots e salva conhecimento."""
from __future__ import annotations

import hashlib
import re
from collections import deque
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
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
from .intelligence_engine import IntelligenceEngine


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
    ):
        self.db = db
        self.knowledge = knowledge
        self.versions = versions
        self.vault = vault
        self.config = config
        self.model_router = model_router
        self.intelligence = intelligence or IntelligenceEngine(db, knowledge, versions, model_router)
        self.drive_client = drive_client

    def _element_records(self, portal_id: str, page_id: str, url: str, snap: Dict[str, Any], existing: Dict[str, Dict[str, Any]]) -> List[Dict[str, Any]]:
        now = now_iso()
        records: List[Dict[str, Any]] = []
        seen = set()

        def add(kind: str, name: str, selector: Dict[str, Any], risk: str, purpose: str, confidence: float = 0.65, extra: Optional[Dict[str, Any]] = None) -> None:
            name = (name or "").strip()
            if not name:
                return
            key = f"{kind}:{name.lower()}:{selector.get('css') or selector.get('primary') or ''}"
            if key in seen:
                return
            seen.add(key)
            digest = hashlib.sha1(key.encode("utf-8")).hexdigest()[:10]
            eid = f"el_{portal_id}_{page_id.split('_')[-1][:8]}_{digest}"
            prev = existing.get(eid) or {}
            records.append({
                "id": eid, "portal_id": portal_id, "page_id": page_id, "url": url, "kind": kind,
                "name": name[:160], "role": selector.get("role") or "", "selector": selector,
                "purpose": purpose, "risk": risk, "confidence": confidence, "visible": True,
                "success_count": prev.get("success_count", 0), "failure_count": prev.get("failure_count", 0),
                "created_at": prev.get("created_at") or now, "updated_at": now,
                "last_verified_at": now, "metadata": extra or {},
            })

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
        for f in snap.get("forms") or []:
            name = f.get("name") or "form"
            sel = f.get("selector") or {}
            add("form", name, sel, "change", "form", extra={"action": f.get("action"), "method": f.get("method"), "fields": f.get("fields") or [], "submit_text": f.get("submit_text", ""), "submit_selector": f.get("submit_selector")})
        for t in snap.get("tables") or []:
            name = t.get("caption") or ("tabela " + " ".join((t.get("headers") or [])[:3])).strip() or "tabela"
            add("table", name, t.get("selector") or {}, "read", "data_display", extra={"headers": t.get("headers") or [], "rows_count": len(t.get("rows") or [])})
        return records

    def discover(
        self,
        portal_id: str,
        *,
        max_pages: Optional[int] = None,
        max_depth: Optional[int] = None,
        include_screenshots: bool = True,
        allow_safe_clicks: bool = False,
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
                login_info.update({"ok": res.ok, "already": res.already, "captcha": res.captcha, "message": res.message, "url": res.url, "title": res.title})
                if res.storage_state:
                    self.vault.set_storage_state(portal_id, res.storage_state)
                    session.storage_state = res.storage_state
                if res.captcha:
                    blocked = True
                    meta["login"] = {k: v for k, v in login_info.items() if k not in {"storage_state"}}
                    self.db.update_portal(portal_id, status="blocked", metadata=meta, updated_at=now_iso())
                    self.db.add_history(portal_id, "portal", portal_id, "blocked", f"Login bloqueado: {res.message}", after={"captcha": True}, created_at=now_iso())
                    return {
                        "ok": False, "blocked": True, "captcha": True, "portal_id": portal_id,
                        "login": login_info, "message": res.message, "pages_discovered": 0,
                    }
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
                changed = bool(existing and existing.get("content_hash") != snap.get("content_hash"))
                page_id = existing["id"] if existing else f"page_{portal_id}_{hashlib.sha1(final_norm.encode('utf-8')).hexdigest()[:10]}"
                old_elements = {e["id"]: e for e in self.db.list_elements(portal_id, page_id=page_id)} if existing else {}
                page_meta = dict(existing.get("metadata") or {}) if existing else {}
                page_meta.update({"source": "discovery", "links_count": len(snap.get("links") or []), "buttons_count": len(snap.get("buttons") or []), "forms_count": len(snap.get("forms") or [])})
                page_record = {
                    "id": page_id, "portal_id": portal_id, "url": final_norm, "path": path,
                    "title": snap.get("title") or path, "status_code": nav.get("status") or 0, "depth": depth,
                    "page_type": existing.get("page_type") if existing else "content",
                    "summary": existing.get("summary") if existing else "",
                    "content_text": snap.get("text") or "", "headings": snap.get("headings") or [],
                    "links": snap.get("links") or [], "buttons": snap.get("buttons") or [],
                    "inputs": snap.get("inputs") or [], "forms": snap.get("forms") or [],
                    "tables": snap.get("tables") or [], "navs": snap.get("navs") or [],
                    "dialogs": snap.get("dialogs") or [], "api_hints": snap.get("api_hints") or [],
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

                # elementos
                records = self._element_records(portal_id, page_id, final_norm, snap, old_elements)
                self.db.execute("DELETE FROM elements WHERE portal_id=? AND page_id=?", (portal_id, page_id))
                for rec in records:
                    self.db.upsert_element(rec)

                # cliques seguros opcionais (somente acoes sem alteracao)
                if allow_safe_clicks and depth < max_depth:
                    interactions = []
                    safe_buttons = [b for b in (snap.get("buttons") or []) if not b.get("disabled") and classify_click_text(b.get("text") or "", kind="button")[0] == "interact"]
                    for b in safe_buttons[:3]:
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
                            interactions.append({
                                "button": b.get("text"), "before_url": before_url, "after_url": after_url,
                                "dialogs": live_dialogs, "text_excerpt": excerpt,
                            })
                            interactions_total += 1
                            if _norm_url(after_url) != _norm_url(before_url):
                                if _norm_url(after_url) not in visited:
                                    queue.append((after_url, depth + 1))
                                break
                            try:
                                session.page.keyboard.press("Escape")
                            except Exception:
                                pass
                            if _norm_url(session.page.url) != _norm_url(before_url):
                                session.goto(before_url)
                        except Exception as exc:
                            interactions.append({"button": b.get("text"), "error": str(exc)[:160]})
                            try:
                                session.goto(before_url)
                            except Exception:
                                pass
                    if interactions:
                        page_meta["interactions"] = interactions
                        self.db.update_page(page_id, metadata=page_meta)

                discovered_order.append(final_norm)

                if depth < max_depth:
                    for link in snap.get("links") or []:
                        href = link.get("href") or ""
                        if not href or should_skip_url(href):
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

        meta["login"] = {k: v for k, v in login_info.items() if k not in {"storage_state"}}
        meta["last_discovery"] = {
            "at": now_iso(), "pages": len(discovered_order), "max_pages": max_pages,
            "max_depth": max_depth, "safe_clicks": bool(allow_safe_clicks), "interactions": interactions_total,
        }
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
        return {
            "ok": bool(discovered_order) and not blocked,
            "portal_id": portal_id,
            "pages_discovered": len(discovered_order),
            "pages_new": pages_new,
            "pages_updated": pages_updated,
            "pages_failed": pages_failed,
            "elements": len(self.db.list_elements(portal_id)),
            "workflows": analysis_summary.get("workflows", len(self.db.list_workflows(portal_id))),
            "rules": analysis_summary.get("rules", len(self.db.list_rules(portal_id))),
            "confidence": analysis_summary.get("confidence"),
            "model_used": analysis_summary.get("model_used", "heuristic"),
            "login": login_info,
            "blocked": blocked,
            "status": status,
            "files": exported.get("files", []),
            "drive_synced": bool(drive_result and drive_result.get("ok")),
            "drive": drive_result,
            "urls": discovered_order,
        }
