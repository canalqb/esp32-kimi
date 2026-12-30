"""Testes de escopo, autorizacao de escrita e cofre criptografado."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from central_equipamentos.config import Settings
from central_equipamentos.crypto import (
    CredentialVault,
    VaultError,
    mask_secret,
    redact_dict,
)
from central_equipamentos.database import Database
from central_equipamentos.security import (
    is_private_or_loopback,
    require_write_authorization,
    validate_scan_range,
    validate_target,
)


class SecurityTests(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)
        self.db = Database(self.tmp / "inv.db")
        self.settings = Settings()

    def tearDown(self) -> None:
        self.db.close()
        self._tmp.cleanup()

    def test_validate_target_private_and_loopback(self) -> None:
        for target in ("127.0.0.1", "192.168.0.10", "10.0.0.5", "169.254.1.1", "localhost"):
            result = validate_target(target, settings=self.settings, db=self.db)
            self.assertTrue(result["allowed"], f"{target}: {result['reason']}")
        self.assertTrue(is_private_or_loopback("192.168.1.1"))
        self.assertTrue(is_private_or_loopback("127.0.0.1"))
        self.assertFalse(is_private_or_loopback("8.8.8.8"))
        self.assertFalse(is_private_or_loopback("invalido"))

    def test_validate_target_public_blocked_and_authorized(self) -> None:
        blocked = validate_target("8.8.8.8", settings=self.settings, db=self.db)
        self.assertFalse(blocked["allowed"])
        self.assertIn("nao autorizado", blocked["reason"])
        self.db.add_remote_target("8.8.8.8")
        allowed = validate_target("8.8.8.8", settings=self.settings, db=self.db)
        self.assertTrue(allowed["allowed"])
        self.assertTrue(allowed["authorized_remote"])

    def test_validate_target_hostname_authorized(self) -> None:
        self.db.add_remote_target("esp32.example.test")
        allowed = validate_target("esp32.example.test", settings=self.settings, db=self.db)
        self.assertTrue(allowed["allowed"])
        self.assertTrue(allowed["authorized_remote"])
        blocked = validate_target("nao-existe.invalid", settings=self.settings, db=self.db)
        self.assertFalse(blocked["allowed"])

    def test_validate_target_invalid(self) -> None:
        self.assertFalse(validate_target("", settings=self.settings, db=self.db)["allowed"])
        self.assertFalse(validate_target("   ", settings=self.settings, db=self.db)["allowed"])

    def test_validate_scan_range(self) -> None:
        ok = validate_scan_range("192.168.1.0/24", settings=self.settings)
        self.assertTrue(ok["allowed"])
        self.assertEqual(len(ok["hosts"]), 254)
        self.assertFalse(ok["truncated"])

        public = validate_scan_range("8.8.8.0/24", settings=self.settings)
        self.assertFalse(public["allowed"])
        self.assertIn("publicas", public["reason"])

        too_wide = validate_scan_range("10.0.0.0/16", settings=self.settings)
        self.assertFalse(too_wide["allowed"])
        self.assertIn("/24", too_wide["reason"])

        small = validate_scan_range("192.168.1.0/28", settings=self.settings)
        self.assertTrue(small["allowed"])
        self.assertEqual(len(small["hosts"]), 14)

        truncated = validate_scan_range("192.168.1.0/24", settings=self.settings, max_hosts=10)
        self.assertTrue(truncated["allowed"])
        self.assertEqual(len(truncated["hosts"]), 10)
        self.assertTrue(truncated["truncated"])

        self.assertFalse(validate_scan_range("invalido", settings=self.settings)["allowed"])
        self.assertFalse(validate_scan_range("fe80::/64", settings=self.settings)["allowed"])

    def test_require_write_authorization(self) -> None:
        ok, reason = require_write_authorization(Settings(), confirm=True, authorization="ok")
        self.assertFalse(ok)
        self.assertIn("somente leitura", reason)
        ok, _ = require_write_authorization(
            Settings(read_only=False, allow_set=False), confirm=True, authorization="ok"
        )
        self.assertFalse(ok)
        cfg = Settings(read_only=False, allow_set=True)
        ok, reason = require_write_authorization(cfg, confirm=False, authorization="ok")
        self.assertFalse(ok)
        self.assertIn("Confirmacao", reason)
        ok, reason = require_write_authorization(cfg, confirm=True, authorization="  ")
        self.assertFalse(ok)
        self.assertIn("authorization", reason)
        ok, reason = require_write_authorization(cfg, confirm=True, authorization="autorizado")
        self.assertTrue(ok)

    def test_credential_vault(self) -> None:
        vault = CredentialVault(key_path=self.tmp / "vault.key")
        payload = {"community": "abc123", "token": "xyz987"}
        token = vault.encrypt(payload)
        self.assertIsInstance(token, str)
        self.assertNotIn("abc123", token)
        self.assertEqual(vault.decrypt_dict(token), payload)
        simple = vault.encrypt("texto-simples")
        self.assertEqual(vault.decrypt(simple), "texto-simples")
        # Persistencia: nova instancia com o mesmo arquivo decifra o token
        vault2 = CredentialVault(key_path=self.tmp / "vault.key")
        self.assertEqual(vault2.decrypt_dict(token), payload)
        with self.assertRaises(VaultError):
            vault.decrypt("token-invalido")

    def test_mask_and_redact(self) -> None:
        self.assertEqual(mask_secret("segredo123"), "***23")
        self.assertEqual(mask_secret(""), "")
        self.assertEqual(mask_secret(None), "")
        self.assertEqual(mask_secret("ab"), "***")
        data = {
            "community": "segredo123",
            "nested": {"password": "outrovalor"},
            "host": "127.0.0.1",
        }
        redacted = redact_dict(data)
        self.assertEqual(redacted["community"], "***23")
        self.assertEqual(redacted["nested"]["password"], "***or")
        self.assertEqual(redacted["host"], "127.0.0.1")


if __name__ == "__main__":
    unittest.main()
