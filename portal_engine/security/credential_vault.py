"""Cofre local criptografado (Fernet/AES-128-CBC+HMAC) para credenciais.

Nada aqui e enviado ao Google Drive ou gravado em JSON de conhecimento.
A chave fica em portal_engine/vault/vault.key (ignorada pelo Git) ou em
PORTAL_ENGINE_VAULT_KEY.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os
import threading
from pathlib import Path
from typing import Any, Dict, Optional

from cryptography.fernet import Fernet, InvalidToken


class VaultError(RuntimeError):
    pass


class CredentialVault:
    def __init__(self, vault_dir: Path):
        self.vault_dir = Path(vault_dir)
        self.vault_dir.mkdir(parents=True, exist_ok=True)
        self.key_path = self.vault_dir / "vault.key"
        self.store_path = self.vault_dir / "vault.json"
        self._lock = threading.RLock()
        self._fernet = Fernet(self._load_or_create_key())

    def _load_or_create_key(self) -> bytes:
        env_key = os.environ.get("PORTAL_ENGINE_VAULT_KEY")
        if env_key:
            raw = env_key.strip().encode("utf-8")
            try:
                Fernet(raw)
                return raw
            except Exception:
                digest = hashlib.sha256(raw).digest()
                return base64.urlsafe_b64encode(digest)
        if self.key_path.exists():
            try:
                key = self.key_path.read_bytes().strip()
                Fernet(key)
                return key
            except Exception as exc:
                raise VaultError("Chave do cofre invalida; remova o cofre ou defina PORTAL_ENGINE_VAULT_KEY") from exc
        key = Fernet.generate_key()
        self.key_path.write_bytes(key)
        try:
            os.chmod(self.key_path, 0o600)
        except OSError:
            pass
        return key

    def _read_store(self) -> Dict[str, str]:
        if not self.store_path.exists():
            return {}
        try:
            data = json.loads(self.store_path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise VaultError("Cofre local corrompido") from exc
        return data if isinstance(data, dict) else {}

    def _write_store(self, data: Dict[str, str]) -> None:
        tmp = self.store_path.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        os.replace(tmp, self.store_path)
        try:
            os.chmod(self.store_path, 0o600)
        except OSError:
            pass

    def set_secret(self, key: str, value: Any) -> None:
        with self._lock:
            store = self._read_store()
            payload = json.dumps(value, ensure_ascii=False).encode("utf-8")
            store[key] = self._fernet.encrypt(payload).decode("ascii")
            self._write_store(store)

    def get_secret(self, key: str) -> Optional[Any]:
        with self._lock:
            store = self._read_store()
            token = store.get(key)
            if not token:
                return None
            try:
                raw = self._fernet.decrypt(token.encode("ascii"))
            except InvalidToken as exc:
                raise VaultError("Falha ao descriptografar item do cofre") from exc
            return json.loads(raw.decode("utf-8"))

    def delete_secret(self, key: str) -> bool:
        with self._lock:
            store = self._read_store()
            if key not in store:
                return False
            store.pop(key, None)
            self._write_store(store)
            return True

    def has_secret(self, key: str) -> bool:
        with self._lock:
            return key in self._read_store()

    def keys(self) -> list[str]:
        with self._lock:
            return sorted(self._read_store().keys())

    # -- atalhos ----------------------------------------------------------
    def set_portal_credentials(self, portal_id: str, data: Dict[str, Any]) -> None:
        self.set_secret(f"portal:{portal_id}", data)

    def get_portal_credentials(self, portal_id: str) -> Optional[Dict[str, Any]]:
        value = self.get_secret(f"portal:{portal_id}")
        return value if isinstance(value, dict) else None

    def delete_portal_credentials(self, portal_id: str) -> bool:
        return self.delete_secret(f"portal:{portal_id}")

    def set_storage_state(self, portal_id: str, state: Dict[str, Any]) -> None:
        self.set_secret(f"storage:{portal_id}", state)

    def get_storage_state(self, portal_id: str) -> Optional[Dict[str, Any]]:
        value = self.get_secret(f"storage:{portal_id}")
        return value if isinstance(value, dict) else None

    def delete_storage_state(self, portal_id: str) -> bool:
        return self.delete_secret(f"storage:{portal_id}")

    def set_drive_token(self, data: Dict[str, Any]) -> None:
        self.set_secret("drive:oauth", data)

    def get_drive_token(self) -> Optional[Dict[str, Any]]:
        value = self.get_secret("drive:oauth")
        return value if isinstance(value, dict) else None

    def delete_drive_token(self) -> bool:
        return self.delete_secret("drive:oauth")

    # -- aprovacao de desafio de autenticacao (2FA/OAuth/PIN/codigo/link) --
    def set_auth_secret(self, portal_id: str, data: Dict[str, Any], expires_at: Optional[float] = None) -> None:
        payload = {"value": dict(data or {}), "expires_at": expires_at}
        self.set_secret(f"auth:{portal_id}", payload)

    def get_auth_secret(self, portal_id: str, now: Optional[float] = None) -> Optional[Dict[str, Any]]:
        raw = self.get_secret(f"auth:{portal_id}")
        if not isinstance(raw, dict):
            return None
        if "value" in raw and isinstance(raw.get("value"), dict):
            exp = raw.get("expires_at")
            if exp is not None:
                import time as _time
                if (now if now is not None else _time.time()) > float(exp):
                    self.delete_secret(f"auth:{portal_id}")
                    return None
            return raw.get("value") or {}
        return raw

    def delete_auth_secret(self, portal_id: str) -> bool:
        return self.delete_secret(f"auth:{portal_id}")

    def has_auth_secret(self, portal_id: str) -> bool:
        return self.get_auth_secret(portal_id) is not None
