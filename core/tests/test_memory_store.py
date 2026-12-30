"""Testes da memoria persistente estruturada (M06) com isolamento e filtro anti-segredos."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from core.memory import PersistentMemoryStore, contains_sensitive_secret


class TestPersistentMemoryStore(unittest.TestCase):
    def test_isolation_upsert_and_secret_block(self):
        with tempfile.TemporaryDirectory() as tmp:
            store = PersistentMemoryStore(Path(tmp) / "mem.db")
            store.upsert("userA@example.com", "preference", "idioma", "pt-BR", source_channel="chat")
            store.upsert("userA@example.com", "equipment", "impressora_padrao", "Zebra ZT411", source_channel="whatsapp")
            store.upsert("userB@example.com", "fact", "cidade", "Curitiba")

            a_items = store.list_for_user("userA@example.com")
            b_items = store.list_for_user("userB@example.com")
            self.assertEqual(len(a_items), 2)
            self.assertEqual(len(b_items), 1)
            self.assertEqual(b_items[0]["mem_value"], "Curitiba")

            # Bloqueia segredos na memoria
            self.assertTrue(contains_sensitive_secret("senha=123456"))
            with self.assertRaises(ValueError):
                store.upsert("userA@example.com", "fact", "token", "github_pat_1234567890abcdef")

            self.assertTrue(store.delete("userA@example.com", "idioma"))
            self.assertEqual(len(store.list_for_user("userA@example.com")), 1)


if __name__ == "__main__":
    unittest.main()
