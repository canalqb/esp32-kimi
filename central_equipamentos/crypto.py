"""Cofre criptografado para credenciais, comunidades SNMP e segredos.

Usa ``cryptography.fernet`` (AES-128-CBC + HMAC-SHA256). A chave e obtida da
variavel de ambiente ``CENTRAL_EQUIP_VAULT_KEY`` ou gerada em
``data/vault.key`` com permissao restrita. Nunca grava segredos em texto claro
no banco de dados nem no repositorio.
"""

from __future__ import annotations

import json
import os
import stat
from pathlib import Path
from typing import Any

from .config import VAULT_KEY_FILE, ensure_dirs

try:
    from cryptography.fernet import Fernet, InvalidToken
except Exception:  # pragma: no cover - dependencia opcional/obrigatoria
    Fernet = None  # type: ignore[assignment]
    InvalidToken = Exception  # type: ignore[assignment,misc]


class VaultError(RuntimeError):
    """Erro de configuracao ou operacao do cofre."""


SENSITIVE_KEYS = {
    "password",
    "passwd",
    "community",
    "community_string",
    "auth_key",
    "auth_password",
    "priv_key",
    "priv_password",
    "secret",
    "token",
    "api_key",
    "passphrase",
    "private_key",
}


def mask_secret(value: Any) -> str:
    """Mascara um segredo para exibicao segura em APIs e logs."""
    if value is None:
        return ""
    text = str(value)
    if not text:
        return ""
    if len(text) <= 2:
        return "***"
    return "***" + text[-2:]


def redact_dict(data: dict[str, Any]) -> dict[str, Any]:
    """Retorna copia do dicionario com chaves sensiveis mascaradas."""
    out: dict[str, Any] = {}
    for key, value in (data or {}).items():
        if key.lower() in SENSITIVE_KEYS:
            out[key] = mask_secret(value)
        elif isinstance(value, dict):
            out[key] = redact_dict(value)
        else:
            out[key] = value
    return out


class CredentialVault:
    """Criptografa e descriptografa segredos usando Fernet."""

    def __init__(self, key_path: Path | None = None) -> None:
        if Fernet is None:
            raise VaultError(
                "Biblioteca 'cryptography' nao instalada. Instale com: "
                "pip install cryptography"
            )
        self.key_path = key_path or VAULT_KEY_FILE
        self._fernet = Fernet(self._load_or_create_key())

    def _load_or_create_key(self) -> bytes:
        env_key = os.environ.get("CENTRAL_EQUIP_VAULT_KEY", "").strip()
        if env_key:
            return env_key.encode("ascii")
        ensure_dirs()
        if self.key_path.is_file():
            raw = self.key_path.read_bytes().strip()
            if raw:
                return raw
        key = Fernet.generate_key()
        self.key_path.write_bytes(key)
        try:
            os.chmod(self.key_path, stat.S_IRUSR | stat.S_IWUSR)
        except Exception:
            pass
        return key

    def encrypt(self, payload: dict[str, Any] | str) -> str:
        if isinstance(payload, str):
            raw = payload.encode("utf-8")
        else:
            raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        return self._fernet.encrypt(raw).decode("ascii")

    def decrypt(self, token: str) -> dict[str, Any] | str:
        try:
            raw = self._fernet.decrypt(token.encode("ascii"))
        except InvalidToken as exc:
            raise VaultError("Token invalido ou chave do cofre incorreta") from exc
        text = raw.decode("utf-8")
        try:
            return json.loads(text)
        except Exception:
            return text

    def decrypt_dict(self, token: str) -> dict[str, Any]:
        value = self.decrypt(token)
        if not isinstance(value, dict):
            return {"value": value}
        return value

    def rotate_key(self, new_key: bytes | None = None) -> bytes:
        """Gera nova chave e regrava o arquivo (nao reencripta tokens antigos)."""
        new_key = new_key or Fernet.generate_key()
        self.key_path.write_bytes(new_key)
        self._fernet = Fernet(new_key)
        return new_key
