"""Armazenamento seguro de metadados de pareamento e credenciais Bluetooth."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
from typing import Any


class CredentialStore:
    """Protege chaves/PINs de pareamento localmente sem expor segredos em logs."""

    def __init__(self, path: Path | str | None = None, secret_key: bytes | None = None) -> None:
        self.path = Path(path) if path else Path(__file__).resolve().parent.parent / "data" / "credentials.json"
        self._key = secret_key or self._load_or_create_key()

    def _load_or_create_key(self) -> bytes:
        key_file = self.path.parent / ".bt_vault.key"
        self.path.parent.mkdir(parents=True, exist_ok=True)
        if key_file.is_file():
            return key_file.read_bytes()
        key = os.urandom(32)
        key_file.write_bytes(key)
        return key

    def _xor_stream(self, data: bytes, nonce: bytes) -> bytes:
        out = bytearray()
        counter = 0
        while len(out) < len(data):
            block = hashlib.sha256(self._key + nonce + counter.to_bytes(4, "big")).digest()
            out.extend(block)
            counter += 1
        return bytes(a ^ b for a, b in zip(data, out[: len(data)]))

    def _seal(self, plaintext: str) -> str:
        nonce = os.urandom(16)
        raw = plaintext.encode("utf-8")
        cipher = self._xor_stream(raw, nonce)
        tag = hmac.new(self._key, nonce + cipher, hashlib.sha256).digest()
        return base64.b64encode(nonce + tag + cipher).decode("ascii")

    def _unseal(self, token: str) -> str:
        blob = base64.b64decode(token.encode("ascii"))
        nonce, tag, cipher = blob[:16], blob[16:48], blob[48:]
        expected = hmac.new(self._key, nonce + cipher, hashlib.sha256).digest()
        if not hmac.compare_digest(tag, expected):
            raise ValueError("Assinatura de credencial Bluetooth invalida")
        return self._xor_stream(cipher, nonce).decode("utf-8")

    def _read_all(self) -> dict[str, Any]:
        if not self.path.is_file():
            return {}
        try:
            return json.loads(self.path.read_text(encoding="utf-8"))
        except Exception:
            return {}

    def _write_all(self, data: dict[str, Any]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")

    def save_pairing_metadata(
        self,
        device_id: str,
        *,
        auth_method: str = "os_managed",
        pin_or_key: str | None = None,
        notes: str = "",
    ) -> dict[str, Any]:
        data = self._read_all()
        key = device_id.strip().upper()
        entry: dict[str, Any] = {
            "device_id": key,
            "auth_method": auth_method,
            "has_secret": bool(pin_or_key),
            "notes": notes,
        }
        if pin_or_key:
            entry["sealed_secret"] = self._seal(pin_or_key)
        data[key] = entry
        self._write_all(data)
        return self.get_public_metadata(key)

    def get_public_metadata(self, device_id: str) -> dict[str, Any]:
        data = self._read_all()
        entry = data.get(device_id.strip().upper())
        if not entry:
            return {}
        return {k: v for k, v in entry.items() if k != "sealed_secret"}

    def get_secret(self, device_id: str) -> str | None:
        data = self._read_all()
        entry = data.get(device_id.strip().upper())
        if not entry or "sealed_secret" not in entry:
            return None
        return self._unseal(entry["sealed_secret"])

    def delete(self, device_id: str) -> bool:
        data = self._read_all()
        key = device_id.strip().upper()
        if key in data:
            del data[key]
            self._write_all(data)
            return True
        return False
