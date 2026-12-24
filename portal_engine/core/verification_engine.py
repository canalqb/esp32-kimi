"""Motor de verificacao: comprova resultado de leituras/acoes e detecta mudancas de pagina."""
from __future__ import annotations

import difflib
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from ..browser.dom_analyzer import analyze_page
from ..browser.interaction_handler import resolve_locator
from ..browser.playwright_driver import BrowserSession
from ..config import Config
from ..intelligence.confidence_manager import update_confidence
from ..security.credential_vault import CredentialVault


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class VerificationEngine:
    def __init__(self, db: Any, vault: CredentialVault, config: Config):
        self.db = db
        self.vault = vault
        self.config = config

    def verify_page(self, page: Any, expected: Optional[List[Dict[str, Any]]] = None, snapshot: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        snap = snapshot or analyze_page(page)
        url = snap.get("url") or getattr(page, "url", "")
        title = snap.get("title") or ""
        text = snap.get("text") or ""
        checks_in = expected if expected else [
            {"type": "no_error"},
            {"type": "has_content"},
        ]
        results: List[Dict[str, Any]] = []
        for check in checks_in:
            if not isinstance(check, dict):
                continue
            ctype = str(check.get("type") or "").strip().lower()
            value = check.get("value")
            passed = False
            detail = ""
            if ctype == "url_contains":
                passed = str(value or "").lower() in url.lower()
                detail = f"url={url}"
            elif ctype == "title_contains":
                passed = str(value or "").lower() in title.lower()
                detail = f"title={title}"
            elif ctype == "text_contains":
                passed = str(value or "").lower() in text.lower()
                detail = f"procurado='{value}'"
            elif ctype == "text_not_contains":
                passed = str(value or "").lower() not in text.lower()
                detail = f"proibido='{value}'"
            elif ctype == "selector_visible":
                try:
                    loc, strategy, count = resolve_locator(page, check.get("selector") or value or "", 4000)
                    passed = bool(count) and loc.is_visible()
                    detail = f"strategy={strategy} count={count}"
                except Exception as exc:
                    passed = False
                    detail = f"erro={exc}"
            elif ctype == "table_min_rows":
                min_rows = int(check.get("min_rows") or value or 1)
                tables = snap.get("tables") or []
                max_rows = max([len(t.get("rows") or []) for t in tables] or [0])
                passed = max_rows >= min_rows
                detail = f"rows={max_rows} min={min_rows}"
            elif ctype == "has_content":
                passed = bool(text.strip()) or bool(title.strip())
                detail = f"text_len={len(text)}"
            elif ctype == "no_error":
                low = text.lower()
                bad = any(k in low for k in ("internal server error", "erro 500", "502 bad gateway", "503 service unavailable", "404 not found", "pagina nao encontrada", "página não encontrada"))
                passed = not bad
                detail = "sem erro visivel" if passed else "erro visivel na pagina"
            else:
                detail = f"tipo desconhecido: {ctype}"
            results.append({"type": ctype, "passed": bool(passed), "detail": detail})
        return {
            "passed": all(r["passed"] for r in results) if results else False,
            "checks": results,
            "evidence": {"url": url, "title": title, "text_excerpt": text[:600]},
        }

    def detect_change(self, old_page: Dict[str, Any], snap: Dict[str, Any]) -> Dict[str, Any]:
        fields: List[str] = []
        if (old_page.get("content_hash") or "") != (snap.get("content_hash") or ""):
            fields.append("content_hash")
        if (old_page.get("title") or "") != (snap.get("title") or ""):
            fields.append("title")
        old_text = old_page.get("content_text") or ""
        new_text = snap.get("text") or ""
        similarity = round(difflib.SequenceMatcher(None, old_text[:8000], new_text[:8000]).ratio(), 3) if (old_text or new_text) else 1.0
        if similarity < 0.98:
            fields.append("text")
        return {
            "changed": bool(fields),
            "fields": fields,
            "similarity": similarity,
            "old_hash": old_page.get("content_hash"),
            "new_hash": snap.get("content_hash"),
        }

    def record_test(self, portal_id: str, page_id: str, name: str, expected: Any, result: Any, passed: bool) -> Dict[str, Any]:
        return self.db.add_test({
            "id": f"test_{uuid.uuid4().hex[:12]}", "portal_id": portal_id, "page_id": page_id,
            "name": name, "expected": expected, "result": result, "passed": bool(passed), "created_at": now_iso(),
        })

    def verify_portal(self, portal_id: str, checks: Optional[List[Dict[str, Any]]] = None, url: Optional[str] = None) -> Dict[str, Any]:
        portal = self.db.get_portal(portal_id)
        if not portal:
            raise ValueError(f"Portal nao encontrado: {portal_id}")
        creds = self.vault.get_portal_credentials(portal_id) or {}
        meta = portal.get("metadata") or {}
        storage_state = self.vault.get_storage_state(portal_id)
        target = url or portal["url"]
        with BrowserSession(self.config, self.vault, portal_id, storage_state, ignore_https_errors=bool(portal.get("allow_self_signed"))) as session:
            session.goto(target)
            if session.is_login_page() and (creds.get("username") or creds.get("password")):
                res = session.login(portal, creds, selectors=meta.get("selectors") or {})
                if res.storage_state:
                    self.vault.set_storage_state(portal_id, res.storage_state)
                if res.captcha:
                    return {"ok": False, "passed": False, "captcha": True, "message": res.message}
            snap = session.snapshot()
            result = self.verify_page(session.page, checks, snapshot=snap)
        passed = result["passed"]
        now = now_iso()
        page = self.db.get_page_by_url(portal_id, (snap.get("url") or target).split("#")[0].rstrip("/"))
        self.record_test(portal_id, page["id"] if page else "", "portal_verify", checks or "default", result, passed)
        portal_conf = update_confidence(portal.get("confidence") or 0.5, passed, 0.05)
        self.db.update_portal(portal_id, last_verified_at=now, status="tested" if passed else portal.get("status"), confidence=portal_conf, updated_at=now)
        self.db.add_history(portal_id, "portal", portal_id, "verified", f"Verificacao {'OK' if passed else 'FALHOU'}", after={"passed": passed, "checks": result["checks"]}, created_at=now)
        return {"ok": passed, "portal_id": portal_id, "passed": passed, "checks": result["checks"], "evidence": result["evidence"]}
