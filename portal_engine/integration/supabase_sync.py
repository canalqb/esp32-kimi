"""Sincronizacao automatica com o backend CanalQb (Supabase).

Importa os portais cadastrados no CanalQb (com senha descriptografada em memoria
pela Edge Function `portal-engine-sync`) e o refresh token do Google Drive ja
autorizado no dispositivo. Nada disso e gravado em texto puro: senhas e tokens
vao direto para o cofre local criptografado do Portal Engine.
"""
from __future__ import annotations

import os
import secrets
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse

import requests

from ..config import Config
from ..memory.google_drive import build_drive_client
from ..security.permission_manager import normalize_permissions

MANAGEMENT_API = "https://api.supabase.com/v1"
SYNC_FUNCTION = "portal-engine-sync"
SYNC_TOKEN_SECRET = "PORTAL_ENGINE_SYNC_TOKEN"
SYNC_TOKEN_FILE = "portal_engine_sync_token.txt"


class SupabaseSyncError(RuntimeError):
    """Erro de sincronizacao sem expor segredos."""


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _norm_url(url: str) -> str:
    return (url or "").strip().rstrip("/").lower()


def _parse_iso_epoch(value: Any) -> float:
    raw = str(value or "").strip()
    if not raw:
        return 0.0
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()
    except ValueError:
        return 0.0


def _map_kind(raw: Any) -> str:
    kind = str(raw or "auto").strip().lower()
    if kind in {"auto", "nextcloud", "generic"}:
        return kind
    return "auto"


class SupabaseSync:
    """Cliente local da Edge Function `portal-engine-sync`."""

    def __init__(self, config: Config, session: Optional[requests.Session] = None):
        self.config = config
        self.session = session or requests.Session()
        self._token_cache: Optional[str] = None

    # -- configuracao / token --------------------------------------------
    def _flat(self) -> Dict[str, str]:
        return self.config.flat_secrets()

    def _supabase_url(self) -> str:
        return (os.environ.get("SUPABASE_URL") or self._flat().get("supabase_url") or "").strip().rstrip("/")

    def _project_ref(self) -> str:
        ref = (os.environ.get("SUPABASE_PROJECT_REF") or self._flat().get("supabase_project_ref") or "").strip()
        if ref:
            return ref
        host = (urlparse(self._supabase_url()).hostname or "").strip()
        if host.endswith(".supabase.co"):
            return host.split(".", 1)[0]
        return ""

    def _access_token(self) -> str:
        return (os.environ.get("SUPABASE_ACCESS_TOKEN") or self._flat().get("supabase_access_token") or "").strip()

    def _token_file(self) -> Path:
        override = os.environ.get("PORTAL_ENGINE_SYNC_TOKEN_FILE")
        if override:
            return Path(override)
        return self.config.root_dir / "leitura" / SYNC_TOKEN_FILE

    def _read_token_file(self) -> str:
        path = self._token_file()
        try:
            return path.read_text(encoding="utf-8").strip()
        except OSError:
            return ""

    def _write_token_file(self, token: str) -> None:
        path = self._token_file()
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(token, encoding="utf-8")
            try:
                os.chmod(path, 0o600)
            except OSError:
                pass
        except OSError:
            pass

    def _provision_token(self) -> str:
        """Gera um token aleatorio, grava como segredo no Supabase e salva localmente."""
        ref = self._project_ref()
        pat = self._access_token()
        if not ref or not pat:
            raise SupabaseSyncError(
                "Token de sincronizacao ausente e nao foi possivel provisionar "
                "(configure supabase_project_ref e supabase_access_token em leitura/dados_faltantes.txt)"
            )
        token = secrets.token_urlsafe(32)
        try:
            resp = self.session.post(
                f"{MANAGEMENT_API}/projects/{ref}/secrets",
                headers={"Authorization": f"Bearer {pat}", "Content-Type": "application/json"},
                json=[{"name": SYNC_TOKEN_SECRET, "value": token}],
                timeout=30,
            )
        except requests.RequestException as exc:
            raise SupabaseSyncError(f"Falha de rede ao provisionar token de sincronizacao: {type(exc).__name__}") from exc
        if resp.status_code >= 400:
            raise SupabaseSyncError(f"Falha ao provisionar token de sincronizacao (HTTP {resp.status_code})")
        self._write_token_file(token)
        self._token_cache = token
        return token

    def _token(self, force_refresh: bool = False) -> str:
        if not force_refresh:
            env_token = (os.environ.get("PORTAL_ENGINE_SYNC_TOKEN") or "").strip()
            if env_token:
                return env_token
            if self._token_cache:
                return self._token_cache
            file_token = self._read_token_file()
            if file_token:
                self._token_cache = file_token
                return file_token
        return self._provision_token()

    # -- chamada ----------------------------------------------------------
    def export(self, action: str = "all") -> Dict[str, Any]:
        base = self._supabase_url()
        if not base:
            raise SupabaseSyncError("supabase_url nao configurada em leitura/dados_faltantes.txt")
        url = f"{base}/functions/v1/{SYNC_FUNCTION}"
        last_error = ""
        for attempt in range(2):
            token = self._token(force_refresh=attempt > 0)
            try:
                resp = self.session.post(
                    url,
                    headers={
                        "Authorization": f"Bearer {token}",
                        "apikey": token,
                        "Content-Type": "application/json",
                    },
                    json={"action": action},
                    timeout=45,
                )
            except requests.RequestException as exc:
                raise SupabaseSyncError(f"Falha de rede ao consultar sincronizacao: {type(exc).__name__}") from exc
            if resp.status_code == 403:
                last_error = "acesso restrito"
                if attempt == 0:
                    # token local pode ter sido rotacionado/removido: tenta provisionar outro
                    self._token_cache = None
                    continue
                break
            if resp.status_code == 404:
                raise SupabaseSyncError("Edge Function portal-engine-sync nao implantada no Supabase")
            if resp.status_code >= 400:
                raise SupabaseSyncError(f"Falha ao exportar dados do CanalQb (HTTP {resp.status_code})")
            try:
                data = resp.json()
            except ValueError as exc:
                raise SupabaseSyncError("Resposta invalida da sincronizacao") from exc
            if not isinstance(data, dict) or not data.get("ok"):
                raise SupabaseSyncError(str((data or {}).get("error") or "sincronizacao recusada")[:200])
            return data
        raise SupabaseSyncError(f"Falha de autenticacao na sincronizacao ({last_error or 'HTTP 403'})")

    # -- portais ----------------------------------------------------------
    def sync_portals(self, engine: Any) -> Dict[str, Any]:
        data = self.export("portals")
        rows = data.get("portals") or []
        imported: List[Dict[str, Any]] = []
        updated: List[Dict[str, Any]] = []
        unchanged: List[Dict[str, Any]] = []
        skipped: List[Dict[str, Any]] = []
        errors: List[Dict[str, Any]] = []

        for row in rows:
            try:
                summary = self._sync_one_portal(engine, row)
            except Exception as exc:  # nunca deixa um portal derrubar os demais
                errors.append({
                    "supabase_id": str(row.get("id") or ""),
                    "slug": str(row.get("slug") or ""),
                    "error": f"{type(exc).__name__}: {str(exc)[:200]}",
                })
                continue
            action = summary.pop("action")
            if action == "imported":
                imported.append(summary)
            elif action == "updated":
                updated.append(summary)
            elif action == "skipped":
                skipped.append(summary)
            else:
                unchanged.append(summary)

        return {
            "ok": not errors or bool(imported or updated or unchanged),
            "exported_at": data.get("exported_at") or "",
            "count": len(rows),
            "imported": imported,
            "updated": updated,
            "unchanged": unchanged,
            "skipped": skipped,
            "errors": errors,
        }

    def _find_existing(self, engine: Any, supabase_id: str, slug: str, url: str) -> Optional[Dict[str, Any]]:
        portals = engine.db.list_portals()
        if supabase_id:
            for p in portals:
                meta = p.get("metadata") or {}
                if str(meta.get("supabase_id") or "") == supabase_id:
                    return p
        norm = _norm_url(url)
        if norm:
            for p in portals:
                if _norm_url(p.get("url") or "") == norm:
                    return p
        if slug:
            p = engine.db.get_portal_by_slug(slug)
            if p:
                return p
        return None

    def _sync_one_portal(self, engine: Any, row: Dict[str, Any]) -> Dict[str, Any]:
        supabase_id = str(row.get("id") or "").strip()
        slug = str(row.get("slug") or "").strip()
        name = str(row.get("name") or slug or supabase_id).strip()
        url = str(row.get("url") or "").strip()
        username = str(row.get("username") or "")
        password = str(row.get("password") or "")
        password_ok = bool(row.get("password_ok")) and bool(password)
        decrypt_error = str(row.get("decrypt_error") or "")
        active = row.get("is_active") is not False
        allow_self_signed = bool(row.get("allow_self_signed"))
        kind = _map_kind(row.get("kind"))
        supabase_updated_at = str(row.get("updated_at") or "")
        base_summary = {
            "supabase_id": supabase_id,
            "slug": slug,
            "name": name,
            "url": url,
            "active": active,
            "password_ok": password_ok,
            "decrypt_error": decrypt_error,
        }
        if not name or not url:
            return {**base_summary, "action": "skipped", "reason": "nome ou url ausente"}

        existing = self._find_existing(engine, supabase_id, slug, url)
        if not existing:
            portal = engine.register_portal(
                name, url,
                username=username or None,
                password=password if password_ok else None,
                kind=kind,
                description="Importado automaticamente do CanalQb",
                allow_self_signed=allow_self_signed,
                permissions={"max_level": "read" if active else "none"},
                slug=slug or None,
            )
            pid = portal["id"]
            meta = dict(portal.get("metadata") or {})
            meta.pop("password_ok", None)
            meta.update({
                "supabase_id": supabase_id,
                "supabase_slug": slug,
                "supabase_active": active,
                "supabase_updated_at": supabase_updated_at,
                "supabase_kind": str(row.get("kind") or ""),
                "auto_imported": True,
                "needs_discovery": bool(active),
                "auth_ok": password_ok,
                "decrypt_error": decrypt_error,
            })
            engine.db.update_portal(pid, metadata=meta, updated_at=now_iso())
            engine.db.add_history(
                pid, "portal", pid, "supabase_imported",
                f"Portal importado automaticamente do CanalQb: {name}",
                after={"supabase_id": supabase_id, "slug": slug, "active": active, "password_ok": password_ok},
                created_at=now_iso(),
            )
            return {**base_summary, "action": "imported", "id": pid, "needs_discovery": bool(active)}

        pid = existing["id"]
        meta = dict(existing.get("metadata") or {})
        fields: Dict[str, Any] = {}
        changed = False
        url_changed = False
        creds_changed = False

        if name != (existing.get("name") or ""):
            fields["name"] = name
        if _norm_url(url) != _norm_url(existing.get("url") or ""):
            fields["url"] = url
            url_changed = True
        if allow_self_signed != bool(existing.get("allow_self_signed")):
            fields["allow_self_signed"] = allow_self_signed
        if kind != (existing.get("kind") or "auto"):
            fields["kind"] = kind
        if not (existing.get("description") or "").strip():
            fields["description"] = "Importado automaticamente do CanalQb"

        perms = normalize_permissions(existing.get("permissions"))
        new_perms = dict(perms)
        if not active and perms.get("max_level") != "none":
            new_perms["max_level"] = "none"
        elif active and perms.get("max_level") == "none":
            new_perms["max_level"] = "read"
        if new_perms != perms:
            fields["permissions"] = new_perms

        if fields:
            engine.portals.update(pid, **fields)
            changed = True

        # credenciais (nunca sobrescreve senha existente com falha de descriptografia)
        creds = engine.vault.get_portal_credentials(pid) or {}
        old_user = str(creds.get("username") or "")
        old_pass = str(creds.get("password") or "")
        user_changed = bool(username) and username != old_user
        pass_changed = bool(password_ok and password and password != old_pass)
        if user_changed or pass_changed:
            engine.portals.set_credentials(
                pid,
                username if username else old_user,
                password if pass_changed else old_pass,
                login_url=str(meta.get("login_url") or creds.get("login_url") or ""),
                selectors=meta.get("selectors") or creds.get("selectors") or {},
            )
            creds_changed = True
            changed = True

        # relê metadados (set_credentials pode ter atualizado o registro)
        fresh = engine.db.get_portal(pid) or existing
        meta = dict(fresh.get("metadata") or {})
        pages_count = len(engine.db.list_pages(pid))
        needs_discovery = bool(
            meta.get("needs_discovery")
            or url_changed
            or creds_changed
            or not fresh.get("last_discovered_at")
            or pages_count == 0
        )
        if not active:
            needs_discovery = False

        new_meta_values = {
            "supabase_id": supabase_id,
            "supabase_slug": slug,
            "supabase_active": active,
            "supabase_updated_at": supabase_updated_at,
            "supabase_kind": str(row.get("kind") or ""),
            "auto_imported": True,
            "needs_discovery": needs_discovery,
            "auth_ok": password_ok,
            "decrypt_error": decrypt_error,
        }
        had_old_key = "password_ok" in meta
        meta.pop("password_ok", None)
        meta_changed = had_old_key or any(meta.get(k) != v for k, v in new_meta_values.items())
        if meta_changed:
            meta.update(new_meta_values)
            engine.db.update_portal(pid, metadata=meta, updated_at=now_iso())
            changed = True

        if changed:
            engine.db.add_history(
                pid, "portal", pid, "supabase_updated",
                f"Portal sincronizado com o CanalQb: {name}",
                after={"active": active, "url_changed": url_changed, "creds_changed": creds_changed, "needs_discovery": needs_discovery},
                created_at=now_iso(),
            )
        return {
            **base_summary,
            "action": "updated" if changed else "unchanged",
            "id": pid,
            "needs_discovery": needs_discovery,
        }

    # -- Google Drive -----------------------------------------------------
    def sync_drive_auth(self, engine: Any) -> Dict[str, Any]:
        data = self.export("drive")
        rows = [r for r in (data.get("drive") or []) if str(r.get("refresh_token") or "").strip()]
        if not rows:
            return {"ok": False, "error": "Nenhuma conexao Google Drive com refresh token no CanalQb"}
        wanted_client = (os.environ.get("PORTAL_ENGINE_DRIVE_CLIENT_ID") or "").strip()
        if wanted_client:
            rows = [r for r in rows if str(r.get("client_id") or "") == wanted_client] or rows
        rows.sort(key=lambda r: _parse_iso_epoch(r.get("updated_at")), reverse=True)
        row = rows[0]
        refresh = str(row.get("refresh_token") or "").strip()
        access = str(row.get("access_token") or "").strip()
        expires_at = _parse_iso_epoch(row.get("access_expires_at"))
        if expires_at and expires_at < time.time() + 60:
            access = ""
            expires_at = 0.0
        oauth = self.config.google_oauth_client()
        existing = engine.vault.get_drive_token() or {}
        token_data = {
            "refresh_token": refresh,
            "access_token": access,
            "expires_at": expires_at,
            "scope": str(row.get("scope") or self.config.drive_scope),
            "account_email": str(row.get("account_email") or oauth.get("account_email") or ""),
            "authorized_at": existing.get("authorized_at") if existing.get("refresh_token") == refresh else time.time(),
            "source": "supabase",
            "client_id": str(row.get("client_id") or ""),
            "folder_id": str(row.get("folder_id") or ""),
            "root_folder_id": str(row.get("root_folder_id") or ""),
            "config_folder_id": str(row.get("config_folder_id") or ""),
            "updated_at": str(row.get("updated_at") or ""),
        }
        updated = (
            existing.get("refresh_token") != refresh
            or (access and existing.get("access_token") != access)
            or (expires_at and float(existing.get("expires_at") or 0) < time.time() + 60)
        )
        if updated:
            engine.vault.set_drive_token(token_data)
        client = build_drive_client(self.config, engine.vault)
        engine.drive_client = client
        engine.discovery.drive_client = client
        return {
            "ok": bool(client),
            "updated": updated,
            "authorized": bool(client),
            "configured": bool(oauth.get("client_id") and oauth.get("client_secret")),
            "account_email": token_data["account_email"],
            "scope": token_data["scope"],
            "source": "supabase",
            "client_id": token_data["client_id"],
            "updated_at": token_data["updated_at"],
            "error": "" if client else "Client OAuth do Google ausente localmente",
        }

    # -- tudo -------------------------------------------------------------
    def sync_all(self, engine: Any) -> Dict[str, Any]:
        portals_res: Dict[str, Any]
        drive_res: Dict[str, Any]
        try:
            portals_res = self.sync_portals(engine)
        except Exception as exc:
            portals_res = {"ok": False, "error": f"{type(exc).__name__}: {str(exc)[:200]}"}
        try:
            drive_res = self.sync_drive_auth(engine)
        except Exception as exc:
            drive_res = {"ok": False, "error": f"{type(exc).__name__}: {str(exc)[:200]}"}
        return {
            "ok": bool(portals_res.get("ok") or drive_res.get("ok")),
            "at": now_iso(),
            "portals_sync": portals_res,
            "drive_sync": drive_res,
        }


def sync_portals(engine: Any, config: Optional[Config] = None) -> Dict[str, Any]:
    return SupabaseSync(config or engine.config).sync_portals(engine)


def sync_drive_auth(engine: Any, config: Optional[Config] = None) -> Dict[str, Any]:
    return SupabaseSync(config or engine.config).sync_drive_auth(engine)


def sync_all(engine: Any, config: Optional[Config] = None) -> Dict[str, Any]:
    return SupabaseSync(config or engine.config).sync_all(engine)
