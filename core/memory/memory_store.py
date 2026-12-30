"""M06: Memoria persistente estruturada local (SQLite) com filtro anti-segredos."""

from __future__ import annotations

from contextlib import contextmanager
import datetime as dt
import re
import sqlite3
from pathlib import Path
from typing import Any, Iterator

SECRET_RE = re.compile(
    r"(sbp_[a-z0-9]{10,}|github_pat_[a-z0-9_]{10,}|aiza[0-9a-z\-_]{20,}|sk-[a-z0-9\-_]{16,}|bearer\s+[a-z0-9._\-]{16,}|senha\s*[:=]\s*\S+)",
    re.I,
)


def contains_sensitive_secret(text: str) -> bool:
    return bool(SECRET_RE.search(str(text or "")))


class PersistentMemoryStore:
    """Armazena fatos, preferencias, projetos e procedimentos isolados por usuario."""

    def __init__(self, db_path: Path | str) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    @contextmanager
    def _connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path))
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS agent_memory (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    owner_email TEXT NOT NULL,
                    category TEXT NOT NULL DEFAULT 'fact',
                    mem_key TEXT NOT NULL,
                    mem_value TEXT NOT NULL,
                    source_channel TEXT NOT NULL DEFAULT 'chat',
                    confidence INTEGER NOT NULL DEFAULT 90,
                    updated_at TEXT NOT NULL,
                    UNIQUE(owner_email, category, mem_key)
                )
                """
            )

    def upsert(
        self,
        owner_email: str,
        category: str,
        mem_key: str,
        mem_value: str,
        *,
        source_channel: str = "chat",
        confidence: int = 90,
    ) -> dict[str, Any]:
        if contains_sensitive_secret(mem_key) or contains_sensitive_secret(mem_value):
            raise ValueError("Segredo/senha/token nao pode ser salvo na memoria persistente.")
        now = dt.datetime.now(dt.timezone.utc).isoformat()
        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO agent_memory (owner_email, category, mem_key, mem_value, source_channel, confidence, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(owner_email, category, mem_key) DO UPDATE SET
                    mem_value=excluded.mem_value,
                    source_channel=excluded.source_channel,
                    confidence=excluded.confidence,
                    updated_at=excluded.updated_at
                """,
                (owner_email.strip().lower(), category, mem_key.strip(), mem_value.strip(), source_channel, int(confidence), now),
            )
        return {"owner_email": owner_email.strip().lower(), "category": category, "mem_key": mem_key.strip(), "mem_value": mem_value.strip()}

    def list_for_user(self, owner_email: str, *, category: str | None = None, limit: int = 20) -> list[dict[str, Any]]:
        sql = "SELECT * FROM agent_memory WHERE owner_email = ?"
        params: list[Any] = [owner_email.strip().lower()]
        if category:
            sql += " AND category = ?"
            params.append(category)
        sql += " ORDER BY updated_at DESC LIMIT ?"
        params.append(int(limit))
        with self._connect() as conn:
            rows = conn.execute(sql, params).fetchall()
        return [dict(r) for r in rows]

    def delete(self, owner_email: str, mem_key: str) -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM agent_memory WHERE owner_email = ? AND mem_key = ?",
                (owner_email.strip().lower(), mem_key.strip()),
            )
            return cur.rowcount > 0
