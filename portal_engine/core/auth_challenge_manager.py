"""Gerenciamento de desafios de autenticacao (CAPTCHA, MFA, PIN, OAuth, codigo/link).

O motor nunca burla o desafio: ele detecta, registra a solicitacao ao admin,
guarda a aprovacao explicita no cofre criptografado e revalida o acesso.
"""
from __future__ import annotations

import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from ..security.credential_vault import CredentialVault


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def future_iso(hours: float = 24.0) -> str:
    return (datetime.now(timezone.utc) + timedelta(hours=float(hours))).isoformat()


def _parse_iso(value: Any) -> Optional[datetime]:
    if not value:
        return None
    try:
        text = str(value).replace("Z", "+00:00")
        dt = datetime.fromisoformat(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


class AuthChallengeManager:
    def __init__(self, db: Any, vault: CredentialVault):
        self.db = db
        self.vault = vault

    def _sanitize_challenge(self, challenge: Dict[str, Any]) -> Dict[str, Any]:
        ch = challenge or {}
        details = dict(ch.get("details") or {})
        fields = []
        for f in ch.get("fields") or details.get("fields") or []:
            if not isinstance(f, dict):
                continue
            fields.append({
                "tag": f.get("tag", "input"),
                "type": f.get("type", "text"),
                "name": f.get("name", ""),
                "id": f.get("id", ""),
                "placeholder": f.get("placeholder", ""),
                "autocomplete": f.get("autocomplete", ""),
                "aria_label": f.get("aria_label", ""),
                "label": f.get("label", ""),
                "maxlength": f.get("maxlength", ""),
            })
        details["fields"] = fields
        details["buttons"] = [
            {"tag": b.get("tag", "button"), "text": b.get("text", ""), "type": b.get("type", ""), "href": b.get("href", ""), "id": b.get("id", "")}
            for b in (ch.get("buttons") or details.get("buttons") or [])
            if isinstance(b, dict)
        ]
        details["links"] = [
            {"text": l.get("text", ""), "href": l.get("href", ""), "id": l.get("id", "")}
            for l in (ch.get("links") or details.get("links") or [])
            if isinstance(l, dict)
        ]
        if "body_excerpt" in details:
            details["body_excerpt"] = str(details.get("body_excerpt") or "")[:1200]
        return {
            "kind": str(ch.get("kind") or "mfa"),
            "message": str(ch.get("message") or "Desafio de autenticacao requerido"),
            "url": str(ch.get("url") or ""),
            "title": str(ch.get("title") or ""),
            "details": details,
        }

    def create_or_update(
        self,
        portal_id: str,
        challenge: Dict[str, Any],
        *,
        requested_by: str = "portal_engine",
        message: Optional[str] = None,
        expires_hours: float = 24.0,
    ) -> Dict[str, Any]:
        clean = self._sanitize_challenge(challenge)
        if message:
            clean["message"] = message
        now = now_iso()
        existing = None
        for ch in self.db.list_auth_challenges(portal_id=portal_id, limit=30):
            if ch.get("status") in ("pending", "approved") and ch.get("kind") == clean["kind"]:
                existing = ch
                break
        if existing:
            updated = self.db.update_auth_challenge(
                existing["id"],
                status="pending",
                message=clean["message"],
                url=clean["url"],
                details=clean["details"],
                requested_by=requested_by,
                updated_at=now,
                expires_at=future_iso(expires_hours),
            )
            return updated or existing
        challenge_id = f"chal_{uuid.uuid4().hex[:10]}"
        data = {
            "id": challenge_id,
            "portal_id": portal_id,
            "kind": clean["kind"],
            "status": "pending",
            "message": clean["message"],
            "url": clean["url"],
            "details": clean["details"],
            "requested_by": requested_by,
            "resolved_by": "",
            "resolution_note": "",
            "attempts": 0,
            "last_error": "",
            "created_at": now,
            "updated_at": now,
            "expires_at": future_iso(expires_hours),
        }
        return self.db.upsert_auth_challenge(data)

    def list(
        self,
        portal_id: Optional[str] = None,
        status: Optional[str] = None,
        limit: int = 100,
    ) -> List[Dict[str, Any]]:
        self.expire_stale()
        return self.db.list_auth_challenges(portal_id=portal_id, status=status, limit=limit)

    def get(self, challenge_id: str) -> Optional[Dict[str, Any]]:
        return self.db.get_auth_challenge(challenge_id)

    def open_for_portal(self, portal_id: str) -> Optional[Dict[str, Any]]:
        rows = self.db.list_auth_challenges(portal_id=portal_id, limit=20)
        for row in rows:
            if row.get("status") in ("pending", "approved"):
                return row
        return rows[0] if rows else None

    def pending_summary(self, portal_id: Optional[str] = None, limit: int = 50) -> List[Dict[str, Any]]:
        rows = self.list(portal_id=portal_id, status="pending", limit=limit)
        out = []
        for row in rows:
            out.append({
                "id": row.get("id"),
                "portal_id": row.get("portal_id"),
                "kind": row.get("kind"),
                "status": row.get("status"),
                "message": row.get("message"),
                "url": row.get("url"),
                "created_at": row.get("created_at"),
                "updated_at": row.get("updated_at"),
                "expires_at": row.get("expires_at"),
                "details": row.get("details") or {},
            })
        return out

    def approve(
        self,
        challenge_id: str,
        secret: Dict[str, Any],
        *,
        approved_by: str = "admin",
        note: str = "",
        expires_hours: float = 24.0,
    ) -> Optional[Dict[str, Any]]:
        challenge = self.get(challenge_id)
        if not challenge:
            raise ValueError(f"Desafio nao encontrado: {challenge_id}")
        if challenge.get("status") == "completed":
            return challenge
        portal_id = challenge["portal_id"]
        secret = dict(secret or {})
        self.vault.set_auth_secret(portal_id, secret, expires_at=time.time() + float(expires_hours) * 3600)
        now = now_iso()
        updated = self.db.update_auth_challenge(
            challenge_id,
            status="approved",
            resolved_by=approved_by or "admin",
            resolution_note=str(note or "")[:500],
            attempts=int(challenge.get("attempts") or 0) + 1,
            last_error="",
            updated_at=now,
            expires_at=future_iso(expires_hours),
        )
        return updated or challenge

    def reject(self, challenge_id: str, *, rejected_by: str = "admin", note: str = "") -> Optional[Dict[str, Any]]:
        challenge = self.get(challenge_id)
        if not challenge:
            raise ValueError(f"Desafio nao encontrado: {challenge_id}")
        try:
            self.vault.delete_auth_secret(challenge["portal_id"])
        except Exception:
            pass
        updated = self.db.update_auth_challenge(
            challenge_id,
            status="rejected",
            resolved_by=rejected_by or "admin",
            resolution_note=str(note or "")[:500],
            updated_at=now_iso(),
        )
        return updated or challenge

    def complete(self, challenge_id: str, note: str = "") -> Optional[Dict[str, Any]]:
        challenge = self.get(challenge_id)
        if not challenge:
            raise ValueError(f"Desafio nao encontrado: {challenge_id}")
        try:
            self.vault.delete_auth_secret(challenge["portal_id"])
        except Exception:
            pass
        updated = self.db.update_auth_challenge(
            challenge_id,
            status="completed",
            resolution_note=str(note or challenge.get("resolution_note") or "")[:500],
            last_error="",
            updated_at=now_iso(),
        )
        return updated or challenge

    def mark_pending(self, challenge_id: str, *, message: str = "", last_error: str = "") -> Optional[Dict[str, Any]]:
        challenge = self.get(challenge_id)
        if not challenge:
            return None
        fields: Dict[str, Any] = {"status": "pending", "updated_at": now_iso()}
        if message:
            fields["message"] = message[:500]
        if last_error:
            fields["last_error"] = last_error[:500]
        return self.db.update_auth_challenge(challenge_id, **fields)

    def expire_stale(self) -> int:
        now = datetime.now(timezone.utc)
        count = 0
        try:
            rows = self.db.list_auth_challenges(status="pending", limit=500) + self.db.list_auth_challenges(status="approved", limit=500)
        except Exception:
            return 0
        for row in rows:
            exp = _parse_iso(row.get("expires_at"))
            if exp and exp < now:
                try:
                    self.vault.delete_auth_secret(row["portal_id"])
                except Exception:
                    pass
                self.db.update_auth_challenge(row["id"], status="expired", updated_at=now_iso())
                count += 1
        return count
