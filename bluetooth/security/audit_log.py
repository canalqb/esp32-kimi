"""Registro de auditoria de operacoes Bluetooth em SQLite."""

from __future__ import annotations

from contextlib import contextmanager
import datetime as dt
import json
import sqlite3
from pathlib import Path
from typing import Any, Iterator


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


class AuditLog:
    """Registra operacoes de descoberta, leitura, escrita, autorizacao e falhas."""

    def __init__(self, db_path: Path | str | None = None) -> None:
        self.db_path = Path(db_path) if db_path else Path(__file__).resolve().parent.parent / "data" / "bluetooth.db"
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
                CREATE TABLE IF NOT EXISTS bt_audit_log (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    device_id TEXT NOT NULL,
                    operation TEXT NOT NULL,
                    permission_level TEXT NOT NULL,
                    status TEXT NOT NULL,
                    actor TEXT NOT NULL DEFAULT 'agent',
                    details_json TEXT NOT NULL DEFAULT '{}'
                )
                """
            )

    def record(
        self,
        device_id: str,
        operation: str,
        *,
        permission_level: str = "DISCOVERY",
        status: str = "ok",
        actor: str = "agent",
        details: dict[str, Any] | None = None,
    ) -> int:
        safe_details = dict(details or {})
        for secret_key in ("pin", "password", "secret", "passkey", "token"):
            if secret_key in safe_details:
                safe_details[secret_key] = "***REDACTED***"
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO bt_audit_log (timestamp, device_id, operation, permission_level, status, actor, details_json)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    utc_now(),
                    (device_id or "").strip().upper(),
                    operation,
                    permission_level,
                    status,
                    actor,
                    json.dumps(safe_details, ensure_ascii=False),
                ),
            )
            return int(cur.lastrowid or 0)

    def list_entries(self, device_id: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if device_id:
                rows = conn.execute(
                    "SELECT * FROM bt_audit_log WHERE device_id = ? ORDER BY id DESC LIMIT ?",
                    (device_id.strip().upper(), int(limit)),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM bt_audit_log ORDER BY id DESC LIMIT ?",
                    (int(limit),),
                ).fetchall()
        out: list[dict[str, Any]] = []
        for r in rows:
            item = dict(r)
            try:
                item["details"] = json.loads(item.pop("details_json", "{}"))
            except Exception:
                item["details"] = {}
            out.append(item)
        return out
