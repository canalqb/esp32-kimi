"""Motor de autorreparo: reencontra elementos quando o seletor muda e atualiza o conhecimento."""
from __future__ import annotations

import difflib
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from ..browser.dom_analyzer import analyze_page
from ..browser.interaction_handler import resolve_locator
from ..browser.playwright_driver import BrowserSession
from ..config import Config
from ..intelligence.confidence_manager import update_confidence
from ..security.credential_vault import CredentialVault
from .auth_challenge_manager import AuthChallengeManager


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _norm(text: Any) -> str:
    return " ".join(str(text or "").lower().split())


class SelfRepairEngine:
    def __init__(self, db: Any, vault: CredentialVault, config: Config, auth_manager: Optional[AuthChallengeManager] = None):
        self.db = db
        self.vault = vault
        self.config = config
        self.auth_manager = auth_manager or AuthChallengeManager(db, vault)

    def _candidates(self, snap: Dict[str, Any]) -> List[Dict[str, Any]]:
        items: List[Dict[str, Any]] = []
        universal = snap.get("elements") or []
        if universal:
            for el in universal:
                if not isinstance(el, dict):
                    continue
                name = el.get("name") or el.get("label") or el.get("text") or el.get("placeholder") or el.get("title") or el.get("tag") or ""
                items.append({
                    "kind": el.get("kind") or "element", "name": name,
                    "selector": el.get("selector") or {}, "href": el.get("href") or "",
                })
            return items
        for b in snap.get("buttons") or []:
            items.append({"kind": "button", "name": b.get("text") or (b.get("selector") or {}).get("name") or "", "selector": b.get("selector") or {}})
        for l in snap.get("links") or []:
            items.append({"kind": "link", "name": l.get("text") or l.get("href") or "", "selector": l.get("selector") or {}, "href": l.get("href") or ""})
        for i in snap.get("inputs") or []:
            items.append({"kind": "input", "name": i.get("name") or i.get("label") or (i.get("selector") or {}).get("name") or "", "selector": i.get("selector") or {}})
        for f in snap.get("forms") or []:
            items.append({"kind": "form", "name": f.get("name") or "", "selector": f.get("selector") or {}})
        for t in snap.get("tables") or []:
            items.append({"kind": "table", "name": t.get("caption") or "", "selector": t.get("selector") or {}})
        return items

    def find_replacement(self, snap: Dict[str, Any], name: str, role: str = "", kind: str = "") -> Optional[Dict[str, Any]]:
        target = _norm(name)
        if not target:
            return None
        best: Optional[Dict[str, Any]] = None
        best_score = 0.0
        for item in self._candidates(snap):
            cand_name = _norm(item.get("name"))
            if not cand_name:
                continue
            ratio = difflib.SequenceMatcher(None, target, cand_name).ratio()
            score = ratio * 3.0
            if cand_name == target:
                score += 3.0
            elif target in cand_name or cand_name in target:
                score += 1.5
            if kind and item.get("kind") == kind:
                score += 1.0
            cand_role = (item.get("selector") or {}).get("role") or ""
            if role and cand_role == role:
                score += 0.8
            if score > best_score:
                best_score = score
                best = {**item, "score": round(score, 3), "similarity": round(ratio, 3)}
        if best and (best["similarity"] >= 0.55 or best["score"] >= 4.0):
            return best
        return None

    def repair_selector(self, page: Any, selector: Any, hint_name: str = "", hint_role: str = "", kind: str = "") -> Dict[str, Any]:
        loc, strategy, count = resolve_locator(page, selector, 4000)
        if count:
            return {"repaired": False, "found": True, "selector": selector, "strategy": strategy, "confidence": 1.0}
        snap = analyze_page(page)
        name = hint_name
        if not name and isinstance(selector, dict):
            name = selector.get("name") or selector.get("text") or ""
        replacement = self.find_replacement(snap, name, hint_role, kind)
        if not replacement:
            return {"repaired": False, "found": False, "selector": selector, "strategy": "missing", "confidence": 0.0}
        new_selector = replacement["selector"]
        loc2, strategy2, count2 = resolve_locator(page, new_selector, 4000)
        if not count2:
            return {"repaired": False, "found": False, "selector": selector, "strategy": "missing", "confidence": 0.0}
        return {
            "repaired": True, "found": True, "selector": new_selector, "strategy": strategy2,
            "confidence": replacement.get("similarity", 0.6), "matched_name": replacement.get("name"),
        }

    def repair_element(self, page: Any, element: Dict[str, Any]) -> Dict[str, Any]:
        result = self.repair_selector(
            page, element.get("selector") or {}, hint_name=element.get("name") or "",
            hint_role=element.get("role") or "", kind=element.get("kind") or "",
        )
        now = now_iso()
        if result.get("repaired"):
            old_conf = float(element.get("confidence") or 0.6)
            new_conf = max(0.35, min(0.9, old_conf - 0.1))
            self.db.update_element(
                element["id"], selector=result["selector"], confidence=round(new_conf, 3),
                failure_count=int(element.get("failure_count") or 0) + 1, updated_at=now, last_verified_at=now,
                metadata={**(element.get("metadata") or {}), "last_repair": {"at": now, "strategy": result.get("strategy"), "matched_name": result.get("matched_name")}},
            )
            self.db.add_history(
                element.get("portal_id") or "", "element", element["id"], "repaired",
                f"Seletor reparado para '{element.get('name')}'",
                before={"selector": element.get("selector")}, after={"selector": result["selector"], "strategy": result.get("strategy")},
                created_at=now,
            )
            result["element_id"] = element["id"]
            result["confidence"] = new_conf
            return result
        self.db.update_element(element["id"], failure_count=int(element.get("failure_count") or 0) + 1, updated_at=now)
        self.db.add_history(element.get("portal_id") or "", "element", element["id"], "repair_failed", f"Nao foi possivel reparar '{element.get('name')}'", before={"selector": element.get("selector")}, created_at=now)
        return result

    def mark_outdated(self, portal_id: str, reason: str = "") -> None:
        portal = self.db.get_portal(portal_id)
        if not portal:
            return
        meta = dict(portal.get("metadata") or {})
        meta["outdated_reason"] = reason[:300]
        self.db.update_portal(portal_id, status="outdated", metadata=meta, updated_at=now_iso())
        self.db.add_history(portal_id, "portal", portal_id, "outdated", f"Portal marcado como desatualizado: {reason[:160]}", created_at=now_iso())

    def repair_portal(self, portal_id: str, element_ref: Optional[str] = None, url: Optional[str] = None) -> Dict[str, Any]:
        portal = self.db.get_portal(portal_id)
        if not portal:
            raise ValueError(f"Portal nao encontrado: {portal_id}")
        creds = self.vault.get_portal_credentials(portal_id) or {}
        meta = portal.get("metadata") or {}
        storage_state = self.vault.get_storage_state(portal_id)
        target = url or portal["url"]
        repaired: List[Dict[str, Any]] = []
        with BrowserSession(self.config, self.vault, portal_id, storage_state, ignore_https_errors=bool(portal.get("allow_self_signed"))) as session:
            session.goto(target)
            if session.is_login_page() and (creds.get("username") or creds.get("password")):
                res = session.login(portal, creds, selectors=meta.get("selectors") or {})
                if res.storage_state and res.ok:
                    self.vault.set_storage_state(portal_id, res.storage_state)
                if res.requires_admin or res.captcha or res.challenge:
                    ch = res.challenge or {"kind": res.challenge_kind or ("captcha" if res.captcha else "mfa"), "message": res.message, "url": res.url, "title": res.title}
                    saved = self.auth_manager.create_or_update(portal_id, ch, requested_by="self_repair", message=res.message)
                    meta["auth_challenge"] = {"id": saved.get("id"), "kind": saved.get("kind"), "status": saved.get("status"), "message": saved.get("message"), "url": saved.get("url")}
                    meta["needs_discovery"] = True
                    self.db.update_portal(portal_id, status="needs_admin_auth", metadata=meta, updated_at=now_iso())
                    return {"ok": False, "captcha": bool(res.captcha), "requires_admin": True, "auth_challenge": saved, "message": res.message}
            if element_ref:
                elements = [e for e in self.db.list_elements(portal_id) if e["id"] == element_ref or (e.get("name") or "").lower() == element_ref.lower()]
                if not elements:
                    return {"ok": False, "error": f"Elemento nao encontrado: {element_ref}"}
            else:
                page = self.db.get_page_by_url(portal_id, (session.page.url or target).split("#")[0].rstrip("/"))
                elements = self.db.list_elements(portal_id, page_id=page["id"]) if page else self.db.list_elements(portal_id)
            for el in elements:
                loc, strategy, count = resolve_locator(session.page, el.get("selector") or {}, 3000)
                if count:
                    continue
                res = self.repair_element(session.page, el)
                repaired.append({"element_id": el["id"], "name": el.get("name"), **res})
        if repaired:
            self.db.add_history(portal_id, "portal", portal_id, "repaired", f"{len(repaired)} elemento(s) reparado(s)", after={"repaired": [r.get("element_id") for r in repaired]}, created_at=now_iso())
        return {"ok": True, "portal_id": portal_id, "checked": len(elements), "repaired": repaired, "repaired_count": len([r for r in repaired if r.get("repaired")])}
