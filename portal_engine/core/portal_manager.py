"""Cadastro, resolucao e atualizacao de portais (credenciais somente no cofre)."""
from __future__ import annotations

import difflib
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

from ..config import Config
from ..security.action_validator import validate_url
from ..security.credential_vault import CredentialVault
from ..security.permission_manager import normalize_permissions


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def slugify(text: str) -> str:
    raw = re.sub(r"[^a-zA-Z0-9]+", "-", (text or "").strip().lower()).strip("-")
    return (raw or "portal")[:48]


class PortalManager:
    def __init__(self, db: Any, vault: CredentialVault, config: Config):
        self.db = db
        self.vault = vault
        self.config = config

    def _next_id(self) -> str:
        max_num = 0
        for portal in self.db.list_portals():
            m = re.match(r"portal_(\d+)$", portal.get("id") or "")
            if m:
                max_num = max(max_num, int(m.group(1)))
        return f"portal_{max_num + 1:03d}"

    def _unique_slug(self, base: str, exclude_id: Optional[str] = None) -> str:
        slug = slugify(base)
        existing = {p["slug"] for p in self.db.list_portals() if p["id"] != exclude_id}
        if slug not in existing:
            return slug
        for i in range(2, 1000):
            candidate = f"{slug}-{i}"
            if candidate not in existing:
                return candidate
        return f"{slug}-{int(datetime.now().timestamp())}"

    def sanitize_portal(self, portal: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        if not portal:
            return None
        out = dict(portal)
        meta = dict(out.get("metadata") or {})
        for key in list(meta.keys()):
            if any(k in key.lower() for k in ("password", "senha", "secret", "token", "cookie", "credential", "storage")):
                meta.pop(key, None)
        meta["has_credentials"] = bool(self.vault.get_portal_credentials(portal["id"]))
        out["metadata"] = meta
        out["has_credentials"] = meta["has_credentials"]
        out["permissions"] = normalize_permissions(out.get("permissions"))
        return out

    def register(
        self,
        name: str,
        url: str,
        *,
        username: Optional[str] = None,
        password: Optional[str] = None,
        kind: str = "auto",
        description: str = "",
        allow_self_signed: bool = False,
        permissions: Optional[Dict[str, Any]] = None,
        login_url: Optional[str] = None,
        selectors: Optional[Dict[str, Any]] = None,
        slug: Optional[str] = None,
    ) -> Dict[str, Any]:
        clean_name = (name or "").strip()
        if not clean_name:
            raise ValueError("Nome do portal obrigatorio")
        clean_url = validate_url(url)
        if login_url:
            login_url = validate_url(login_url, clean_url)
        portal_id = self._next_id()
        now = now_iso()
        metadata: Dict[str, Any] = {
            "login_url": login_url or "",
            "selectors": selectors or {},
            "has_credentials": False,
            "username_hint": "",
            "auth_mode": "form" if (username or password) else "none",
        }
        if username:
            metadata["username_hint"] = username[:2] + "***" if len(username) > 2 else "***"
        portal = {
            "id": portal_id,
            "name": clean_name,
            "slug": self._unique_slug(slug or clean_name),
            "url": clean_url,
            "kind": (kind or "auto").strip().lower(),
            "description": description or "",
            "allow_self_signed": bool(allow_self_signed),
            "permissions": normalize_permissions(permissions),
            "status": "registered",
            "confidence": 0.0,
            "created_at": now,
            "updated_at": now,
            "last_discovered_at": None,
            "last_verified_at": None,
            "metadata": metadata,
        }
        self.db.upsert_portal(portal)
        if username or password:
            self.set_credentials(portal_id, username or "", password or "", login_url=login_url or "", selectors=selectors or {})
        self.db.add_history(portal_id, "portal", portal_id, "registered", f"Portal registrado: {clean_name}", after={"url": clean_url, "permissions": portal["permissions"]}, created_at=now)
        return self.sanitize_portal(self.db.get_portal(portal_id)) or {}

    def set_credentials(
        self,
        portal_id: str,
        username: str,
        password: str,
        *,
        login_url: str = "",
        selectors: Optional[Dict[str, Any]] = None,
    ) -> None:
        portal = self.db.get_portal(portal_id)
        if not portal:
            raise ValueError(f"Portal nao encontrado: {portal_id}")
        existing = self.vault.get_portal_credentials(portal_id) or {}
        data = dict(existing)
        if username:
            data["username"] = username
        if password:
            data["password"] = password
        if login_url:
            data["login_url"] = login_url
        if selectors:
            data["selectors"] = selectors
        self.vault.set_portal_credentials(portal_id, data)
        meta = dict(portal.get("metadata") or {})
        meta["has_credentials"] = True
        meta["auth_mode"] = "form"
        if username:
            meta["username_hint"] = username[:2] + "***" if len(username) > 2 else "***"
        if login_url:
            meta["login_url"] = login_url
        if selectors:
            meta["selectors"] = selectors
        self.db.update_portal(portal_id, metadata=meta, updated_at=now_iso())

    def get_credentials(self, portal_id: str) -> Dict[str, Any]:
        creds = self.vault.get_portal_credentials(portal_id) or {}
        portal = self.db.get_portal(portal_id)
        if portal:
            meta = portal.get("metadata") or {}
            if not creds.get("login_url") and meta.get("login_url"):
                creds["login_url"] = meta["login_url"]
            if not creds.get("selectors") and meta.get("selectors"):
                creds["selectors"] = meta["selectors"]
        return creds

    def list(self) -> List[Dict[str, Any]]:
        return [self.sanitize_portal(p) for p in self.db.list_portals()]

    def resolve(self, query: str) -> Optional[Dict[str, Any]]:
        q = (query or "").strip()
        if not q:
            return None
        portal = self.db.get_portal(q)
        if portal:
            return portal
        portal = self.db.get_portal_by_slug(q.lower())
        if portal:
            return portal
        portals = self.db.list_portals()
        low = q.lower()
        for p in portals:
            if (p.get("name") or "").lower() == low or (p.get("slug") or "").lower() == low:
                return p
        for p in portals:
            host = (urlparse(p.get("url") or "").hostname or "").lower()
            if low in host or host in low:
                return p
        scored = []
        for p in portals:
            name = (p.get("name") or "").lower()
            score = difflib.SequenceMatcher(None, low, name).ratio()
            if low in name or name in low:
                score = max(score, 0.85)
            scored.append((score, p))
        scored.sort(key=lambda x: x[0], reverse=True)
        if scored and scored[0][0] >= 0.55:
            return scored[0][1]
        return None

    def get(self, ref: str) -> Dict[str, Any]:
        portal = self.resolve(ref)
        if not portal:
            raise ValueError(f"Portal nao encontrado: {ref}")
        return portal

    def update(self, ref: str, **fields: Any) -> Dict[str, Any]:
        portal = self.get(ref)
        portal_id = portal["id"]
        updates: Dict[str, Any] = {}
        if fields.get("name"):
            updates["name"] = str(fields["name"]).strip()
        if fields.get("url"):
            updates["url"] = validate_url(str(fields["url"]))
        if fields.get("slug"):
            updates["slug"] = self._unique_slug(str(fields["slug"]), exclude_id=portal_id)
        if fields.get("kind"):
            updates["kind"] = str(fields["kind"]).strip().lower()
        if "description" in fields:
            updates["description"] = str(fields.get("description") or "")
        if "allow_self_signed" in fields:
            updates["allow_self_signed"] = bool(fields["allow_self_signed"])
        if fields.get("permissions") is not None:
            updates["permissions"] = normalize_permissions(fields["permissions"])
        if fields.get("status"):
            updates["status"] = str(fields["status"])
        meta = dict(portal.get("metadata") or {})
        if fields.get("login_url"):
            meta["login_url"] = validate_url(str(fields["login_url"]), updates.get("url") or portal.get("url"))
        if fields.get("selectors") is not None:
            meta["selectors"] = fields["selectors"]
        updates["metadata"] = meta
        updates["updated_at"] = now_iso()
        updated = self.db.update_portal(portal_id, **updates)
        if fields.get("username") or fields.get("password"):
            self.set_credentials(
                portal_id,
                str(fields.get("username") or ""),
                str(fields.get("password") or ""),
                login_url=str(fields.get("login_url") or meta.get("login_url") or ""),
                selectors=fields.get("selectors") or meta.get("selectors") or {},
            )
        self.db.add_history(portal_id, "portal", portal_id, "updated", "Portal atualizado", before={"permissions": portal.get("permissions")}, after={"permissions": updates.get("permissions", portal.get("permissions"))})
        return self.sanitize_portal(updated) or {}

    def set_permissions(self, ref: str, permissions: Dict[str, Any]) -> Dict[str, Any]:
        portal = self.get(ref)
        updated = self.db.update_portal(portal["id"], permissions=normalize_permissions(permissions), updated_at=now_iso())
        self.db.add_history(portal["id"], "portal", portal["id"], "permissions_updated", "Permissoes atualizadas", before={"permissions": portal.get("permissions")}, after={"permissions": updated.get("permissions") if updated else {}})
        return self.sanitize_portal(updated) or {}

    def delete(self, ref: str) -> Dict[str, Any]:
        portal = self.get(ref)
        portal_id = portal["id"]
        self.vault.delete_portal_credentials(portal_id)
        self.vault.delete_storage_state(portal_id)
        try:
            self.vault.delete_auth_secret(portal_id)
        except Exception:
            pass
        for table in ("pages", "elements", "workflows", "rules", "tests", "auth_challenges"):
            try:
                self.db.execute(f"DELETE FROM {table} WHERE portal_id=?", (portal_id,))
            except Exception:
                pass
        self.db.delete_portal(portal_id)
        return {"ok": True, "deleted": portal_id}
