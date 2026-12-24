"""Sincronizacao com Google Drive via OAuth 2.0 (refresh token no cofre local).

Escopo padrao: drive.file (somente arquivos criados/abertos pelo app).
Os segredos nunca vao para o Drive: apenas arquivos de conhecimento permitidos.
"""
from __future__ import annotations

import hashlib
import json
import mimetypes
import secrets
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qs, urlencode, urlparse

import requests

from ..config import Config
from ..security.credential_vault import CredentialVault
from .knowledge_manager import ALLOWED_DRIVE_SUFFIXES, sanitize_knowledge

TOKEN_URL = "https://oauth2.googleapis.com/token"
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
DRIVE_API = "https://www.googleapis.com/drive/v3"
DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3"


class DriveSyncError(RuntimeError):
    pass


def _file_md5(path: Path) -> str:
    digest = hashlib.md5()
    with Path(path).open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _is_sensitive_path(rel: str) -> bool:
    low = rel.replace("\\", "/").lower()
    parts = low.split("/")
    if any(p in {"vault", "vault.json", "vault.key", "credentials", "secrets"} for p in parts):
        return True
    if any(word in low for word in ("password", "senha", "storage_state", "credential", "secret", "token")):
        return True
    return False


class GoogleDriveClient:
    def __init__(self, config: Config, vault: CredentialVault, session: Optional[requests.Session] = None):
        self.config = config
        self.vault = vault
        self.session = session or requests.Session()
        self.oauth = config.google_oauth_client()
        self.token = vault.get_drive_token() or {}
        self._access = self.token.get("access_token") or ""
        self._expires_at = float(self.token.get("expires_at") or 0)
        self._lock = threading.Lock()
        self._folder_cache: Dict[str, str] = {}

    @property
    def configured(self) -> bool:
        return bool(self.oauth.get("client_id") and self.oauth.get("client_secret") and self.token.get("refresh_token"))

    def _access_token(self, force: bool = False) -> str:
        with self._lock:
            if not force and self._access and time.time() < self._expires_at - 60:
                return self._access
            refresh = self.token.get("refresh_token")
            if not refresh:
                raise DriveSyncError("Drive nao autorizado: execute 'auth-drive' para gerar o refresh token")
            if not (self.oauth.get("client_id") and self.oauth.get("client_secret")):
                raise DriveSyncError("Client OAuth do Google nao configurado")
            resp = self.session.post(
                TOKEN_URL,
                data={
                    "client_id": self.oauth["client_id"],
                    "client_secret": self.oauth["client_secret"],
                    "refresh_token": refresh,
                    "grant_type": "refresh_token",
                },
                timeout=30,
            )
            if resp.status_code >= 400:
                raise DriveSyncError(f"Falha ao renovar token do Drive (HTTP {resp.status_code})")
            data = resp.json()
            self._access = data.get("access_token") or ""
            expires_in = int(data.get("expires_in") or 3600)
            self._expires_at = time.time() + expires_in
            self.token["access_token"] = self._access
            self.token["expires_at"] = self._expires_at
            if data.get("refresh_token"):
                self.token["refresh_token"] = data["refresh_token"]
            self.vault.set_drive_token(self.token)
            return self._access

    def _headers(self) -> Dict[str, str]:
        return {"Authorization": f"Bearer {self._access_token()}"}

    def _esc(self, value: str) -> str:
        return value.replace("\\", "\\\\").replace("'", "\\'")

    def ensure_folder(self, name: str, parent_id: Optional[str] = None) -> str:
        cache_key = f"{parent_id or 'root'}/{name}"
        if cache_key in self._folder_cache:
            return self._folder_cache[cache_key]
        q = f"name='{self._esc(name)}' and mimeType='application/vnd.google-apps.folder' and trashed=false"
        if parent_id:
            q += f" and '{parent_id}' in parents"
        resp = self.session.get(
            f"{DRIVE_API}/files",
            headers=self._headers(),
            params={"q": q, "fields": "files(id,name)", "pageSize": 10},
            timeout=30,
        )
        if resp.status_code >= 400:
            raise DriveSyncError(f"Falha ao consultar pastas no Drive (HTTP {resp.status_code})")
        files = resp.json().get("files", [])
        if files:
            folder_id = files[0]["id"]
        else:
            meta: Dict[str, Any] = {"name": name, "mimeType": "application/vnd.google-apps.folder"}
            if parent_id:
                meta["parents"] = [parent_id]
            created = self.session.post(f"{DRIVE_API}/files", headers=self._headers(), json=meta, timeout=30)
            if created.status_code >= 400:
                raise DriveSyncError(f"Falha ao criar pasta no Drive (HTTP {created.status_code})")
            folder_id = created.json()["id"]
        self._folder_cache[cache_key] = folder_id
        return folder_id

    def _find_file(self, name: str, parent_id: str) -> Optional[str]:
        q = f"name='{self._esc(name)}' and '{parent_id}' in parents and trashed=false"
        resp = self.session.get(
            f"{DRIVE_API}/files",
            headers=self._headers(),
            params={"q": q, "fields": "files(id,name)", "pageSize": 10},
            timeout=30,
        )
        if resp.status_code >= 400:
            raise DriveSyncError(f"Falha ao consultar arquivo no Drive (HTTP {resp.status_code})")
        files = resp.json().get("files", [])
        return files[0]["id"] if files else None

    def upload_file(self, local_path: Path, remote_name: str, parent_id: str, mime_type: Optional[str] = None) -> Dict[str, Any]:
        local_path = Path(local_path)
        mime = mime_type or mimetypes.guess_type(remote_name)[0] or "application/octet-stream"
        file_id = self._find_file(remote_name, parent_id)
        if not file_id:
            # Cria primeiro os metadados (nome/pasta); uploadType=media sozinho
            # ignora o nome e envia o arquivo como "Untitled" na raiz.
            meta = {"name": remote_name, "parents": [parent_id]}
            created = self.session.post(f"{DRIVE_API}/files", headers=self._headers(), json=meta, timeout=30)
            if created.status_code >= 400:
                raise DriveSyncError(f"Falha ao criar '{remote_name}' no Drive (HTTP {created.status_code})")
            file_id = created.json()["id"]
        resp = self.session.patch(
            f"{DRIVE_UPLOAD}/files/{file_id}",
            headers={**self._headers(), "Content-Type": mime},
            params={"uploadType": "media"},
            data=local_path.read_bytes(),
            timeout=120,
        )
        if resp.status_code >= 400:
            raise DriveSyncError(f"Falha ao enviar '{remote_name}' ao Drive (HTTP {resp.status_code})")
        data = resp.json()
        return {"id": data.get("id") or file_id, "name": remote_name, "parent_id": parent_id, "size": local_path.stat().st_size}

    def list_files(self, parent_id: str) -> List[Dict[str, Any]]:
        resp = self.session.get(
            f"{DRIVE_API}/files",
            headers=self._headers(),
            params={"q": f"'{parent_id}' in parents and trashed=false", "fields": "files(id,name,mimeType,size,modifiedTime,md5Checksum)", "pageSize": 1000},
            timeout=30,
        )
        if resp.status_code >= 400:
            raise DriveSyncError(f"Falha ao listar arquivos no Drive (HTTP {resp.status_code})")
        return resp.json().get("files", [])

    def download_file(self, file_id: str) -> bytes:
        resp = self.session.get(f"{DRIVE_API}/files/{file_id}", headers=self._headers(), params={"alt": "media"}, timeout=60)
        if resp.status_code >= 400:
            raise DriveSyncError(f"Falha ao baixar arquivo do Drive (HTTP {resp.status_code})")
        return resp.content

    def sync_directory(self, local_dir: Path, remote_root_id: Optional[str] = None) -> Dict[str, Any]:
        local_dir = Path(local_dir)
        if not local_dir.is_dir():
            raise DriveSyncError(f"Diretorio local inexistente: {local_dir}")
        root_id = remote_root_id or self.ensure_folder(self.config.drive_folder)
        uploaded: List[Dict[str, Any]] = []
        skipped: List[str] = []
        unchanged: List[str] = []
        folder_ids: Dict[Path, str] = {local_dir: root_id}
        remote_cache: Dict[str, Dict[str, Dict[str, Any]]] = {}
        for path in sorted(local_dir.rglob("*")):
            if not path.is_file():
                continue
            rel = path.relative_to(local_dir).as_posix()
            if _is_sensitive_path(rel) or path.suffix.lower() not in ALLOWED_DRIVE_SUFFIXES:
                skipped.append(rel)
                continue
            parent_local = path.parent
            chain: List[Path] = []
            cur = parent_local
            while cur != local_dir and cur != cur.parent:
                chain.append(cur)
                cur = cur.parent
            parent_id = root_id
            for folder in reversed(chain):
                if folder not in folder_ids:
                    folder_ids[folder] = self.ensure_folder(folder.name, parent_id)
                parent_id = folder_ids[folder]
            if parent_id not in remote_cache:
                remote_cache[parent_id] = {
                    str(item.get("name") or ""): item for item in self.list_files(parent_id)
                }
            remote = remote_cache[parent_id].get(path.name)
            if remote and remote.get("md5Checksum") and remote.get("md5Checksum") == _file_md5(path):
                unchanged.append(rel)
                continue
            uploaded.append(self.upload_file(path, path.name, parent_id))
        return {
            "ok": True, "root_folder_id": root_id, "uploaded": uploaded,
            "skipped": skipped, "unchanged": unchanged, "count": len(uploaded),
        }

    def sync_portal(self, portal_id: str) -> Dict[str, Any]:
        local = self.config.portals_knowledge_dir / portal_id
        root_id = self.ensure_folder(self.config.drive_folder)
        portals_id = self.ensure_folder("portals", root_id)
        portal_folder = self.ensure_folder(portal_id, portals_id)
        result = self.sync_directory(local, portal_folder)
        result["portal_id"] = portal_id
        result["drive_folder"] = self.config.drive_folder
        return result


class FakeDriveClient:
    """Cliente em memoria para testes (sem rede)."""

    def __init__(self, config: Optional[Config] = None):
        self.config = config
        self.folders: Dict[str, str] = {"root": "root"}
        self.files: Dict[str, bytes] = {}
        self.uploads: List[Dict[str, Any]] = []

    def ensure_folder(self, name: str, parent_id: Optional[str] = None) -> str:
        key = f"{parent_id or 'root'}/{name}"
        if key not in self.folders:
            self.folders[key] = key
        return self.folders[key]

    def upload_file(self, local_path: Path, remote_name: str, parent_id: str, mime_type: Optional[str] = None) -> Dict[str, Any]:
        data = Path(local_path).read_bytes()
        remote_path = f"{parent_id}/{remote_name}"
        self.files[remote_path] = data
        entry = {"id": remote_path, "name": remote_name, "parent_id": parent_id, "size": len(data), "path": remote_path}
        self.uploads.append(entry)
        return entry

    def sync_directory(self, local_dir: Path, remote_root_id: Optional[str] = None) -> Dict[str, Any]:
        local_dir = Path(local_dir)
        root_id = remote_root_id or self.ensure_folder("CanalQb_PortalEngine")
        uploaded, skipped = [], []
        for path in sorted(local_dir.rglob("*")):
            if not path.is_file():
                continue
            rel = path.relative_to(local_dir).as_posix()
            if _is_sensitive_path(rel) or path.suffix.lower() not in ALLOWED_DRIVE_SUFFIXES:
                skipped.append(rel)
                continue
            parent_id = root_id
            for part in Path(rel).parent.parts:
                parent_id = self.ensure_folder(part, parent_id)
            uploaded.append(self.upload_file(path, path.name, parent_id))
        return {"ok": True, "root_folder_id": root_id, "uploaded": uploaded, "skipped": skipped, "count": len(uploaded)}

    def sync_portal(self, portal_id: str) -> Dict[str, Any]:
        root_id = self.ensure_folder("CanalQb_PortalEngine")
        portals_id = self.ensure_folder("portals", root_id)
        portal_folder = self.ensure_folder(portal_id, portals_id)
        local = self.config.portals_knowledge_dir / portal_id if self.config else Path(".")
        result = self.sync_directory(local, portal_folder)
        result["portal_id"] = portal_id
        return result

    def list_files(self) -> List[str]:
        return sorted(self.files.keys())


def build_drive_client(config: Config, vault: CredentialVault) -> Optional[GoogleDriveClient]:
    oauth = config.google_oauth_client()
    token = vault.get_drive_token() or {}
    if not (oauth.get("client_id") and oauth.get("client_secret") and token.get("refresh_token")):
        return None
    return GoogleDriveClient(config, vault)


def authorize_drive_interactive(config: Config, vault: CredentialVault, port: int = 8765, open_browser: bool = True, timeout: int = 300) -> Dict[str, Any]:
    """Fluxo OAuth loopback (127.0.0.1) para obter refresh token e guardar no cofre."""
    oauth = config.google_oauth_client()
    if not (oauth.get("client_id") and oauth.get("client_secret")):
        raise DriveSyncError("Client OAuth do Google nao encontrado (config ou leitura/client_secret*.json)")
    state = secrets.token_urlsafe(24)
    redirect_uri = f"http://127.0.0.1:{port}/oauth2callback"
    result: Dict[str, Any] = {}
    event = threading.Event()

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):  # noqa: N802
            parsed = urlparse(self.path)
            if parsed.path != "/oauth2callback":
                self.send_response(404)
                self.end_headers()
                return
            params = parse_qs(parsed.query)
            got_state = (params.get("state") or [""])[0]
            code = (params.get("code") or [""])[0]
            error = (params.get("error") or [""])[0]
            if error:
                result.update({"ok": False, "error": error})
            elif got_state != state:
                result.update({"ok": False, "error": "state_invalido"})
            elif not code:
                result.update({"ok": False, "error": "codigo_ausente"})
            else:
                result.update({"ok": True, "code": code})
            body = "<html><body><h3>Portal Engine - autorizacao recebida.</h3><p>Pode fechar esta janela.</p></body></html>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(body.encode("utf-8"))
            event.set()

        def log_message(self, *args):
            return

    server = HTTPServer(("127.0.0.1", port), Handler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        query = urlencode({
            "client_id": oauth["client_id"],
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": config.drive_scope,
            "access_type": "offline",
            "prompt": "consent",
            "state": state,
        })
        auth_url = f"{AUTH_URL}?{query}"
        if open_browser:
            try:
                webbrowser.open(auth_url)
            except Exception:
                pass
        if not event.wait(timeout):
            raise DriveSyncError("Tempo esgotado aguardando autorizacao OAuth")
    finally:
        server.shutdown()
        server.server_close()

    if not result.get("ok"):
        raise DriveSyncError(f"Autorizacao OAuth falhou: {result.get('error')}")
    resp = requests.post(
        TOKEN_URL,
        data={
            "client_id": oauth["client_id"],
            "client_secret": oauth["client_secret"],
            "code": result["code"],
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code",
        },
        timeout=30,
    )
    if resp.status_code >= 400:
        raise DriveSyncError(f"Falha ao trocar codigo OAuth (HTTP {resp.status_code})")
    data = resp.json()
    refresh = data.get("refresh_token")
    if not refresh:
        raise DriveSyncError("Google nao retornou refresh_token; revogue o acesso e tente novamente com prompt=consent")
    token_data = {
        "refresh_token": refresh,
        "access_token": data.get("access_token") or "",
        "expires_at": time.time() + int(data.get("expires_in") or 3600),
        "scope": data.get("scope") or config.drive_scope,
        "account_email": oauth.get("account_email") or "",
        "authorized_at": time.time(),
    }
    vault.set_drive_token(token_data)
    return {
        "ok": True,
        "account_email": token_data["account_email"],
        "scope": token_data["scope"],
        "expires_in": data.get("expires_in"),
        "auth_url": auth_url,
    }


def drive_status(config: Config, vault: CredentialVault) -> Dict[str, Any]:
    oauth = config.google_oauth_client()
    token = vault.get_drive_token() or {}
    return {
        "configured": bool(oauth.get("client_id") and oauth.get("client_secret")),
        "authorized": bool(token.get("refresh_token")),
        "account_email": token.get("account_email") or oauth.get("account_email") or "",
        "scope": token.get("scope") or config.drive_scope,
        "folder": config.drive_folder,
        "oauth_source": oauth.get("source") or "",
    }
