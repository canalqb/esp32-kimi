"""Historico de telemetria, eventos e alteracoes de configuracao Bluetooth."""

from __future__ import annotations

from contextlib import contextmanager
import datetime as dt
import json
import sqlite3
from pathlib import Path
from typing import Any, Iterator


def _utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


class HistoryStore:
    """Armazena telemetria, eventos e historico de configuracoes em SQLite."""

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
                CREATE TABLE IF NOT EXISTS bt_telemetry (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    device_id TEXT NOT NULL,
                    protocol TEXT NOT NULL DEFAULT '',
                    payload_json TEXT NOT NULL
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS bt_events (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    device_id TEXT NOT NULL,
                    event_type TEXT NOT NULL,
                    severity TEXT NOT NULL DEFAULT 'info',
                    message TEXT NOT NULL DEFAULT '',
                    details_json TEXT NOT NULL DEFAULT '{}'
                )
                """
            )
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS bt_config_history (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    timestamp TEXT NOT NULL,
                    device_id TEXT NOT NULL,
                    parameter TEXT NOT NULL,
                    old_value TEXT,
                    new_value TEXT,
                    verified_value TEXT,
                    status TEXT NOT NULL,
                    authorized_by TEXT NOT NULL DEFAULT 'user',
                    rollback_available INTEGER NOT NULL DEFAULT 0
                )
                """
            )

    def add_telemetry(self, device_id: str, payload: dict[str, Any], protocol: str = "") -> int:
        with self._connect() as conn:
            cur = conn.execute(
                "INSERT INTO bt_telemetry (timestamp, device_id, protocol, payload_json) VALUES (?, ?, ?, ?)",
                (_utc_now(), device_id.strip().upper(), protocol, json.dumps(payload, ensure_ascii=False)),
            )
            return int(cur.lastrowid or 0)

    def list_telemetry(self, device_id: str, limit: int = 50) -> list[dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT * FROM bt_telemetry WHERE device_id = ? ORDER BY id DESC LIMIT ?",
                (device_id.strip().upper(), int(limit)),
            ).fetchall()
        out = []
        for r in rows:
            item = dict(r)
            item["payload"] = json.loads(item.pop("payload_json", "{}"))
            out.append(item)
        return out

    def add_event(
        self,
        device_id: str,
        event_type: str,
        message: str = "",
        *,
        severity: str = "info",
        details: dict[str, Any] | None = None,
    ) -> int:
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO bt_events (timestamp, device_id, event_type, severity, message, details_json)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    _utc_now(),
                    device_id.strip().upper(),
                    event_type,
                    severity,
                    message,
                    json.dumps(details or {}, ensure_ascii=False),
                ),
            )
            return int(cur.lastrowid or 0)

    def list_events(self, device_id: str | None = None, limit: int = 100) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if device_id:
                rows = conn.execute(
                    "SELECT * FROM bt_events WHERE device_id = ? ORDER BY id DESC LIMIT ?",
                    (device_id.strip().upper(), int(limit)),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM bt_events ORDER BY id DESC LIMIT ?", (int(limit),)).fetchall()
        out = []
        for r in rows:
            item = dict(r)
            item["details"] = json.loads(item.pop("details_json", "{}"))
            out.append(item)
        return out

    def add_config_change(
        self,
        device_id: str,
        parameter: str,
        *,
        old_value: Any,
        new_value: Any,
        verified_value: Any,
        status: str,
        authorized_by: str = "user",
        rollback_available: bool = False,
    ) -> int:
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO bt_config_history (
                    timestamp, device_id, parameter, old_value, new_value,
                    verified_value, status, authorized_by, rollback_available
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    _utc_now(),
                    device_id.strip().upper(),
                    parameter,
                    json.dumps(old_value, ensure_ascii=False),
                    json.dumps(new_value, ensure_ascii=False),
                    json.dumps(verified_value, ensure_ascii=False),
                    status,
                    authorized_by,
                    1 if rollback_available else 0,
                ),
            )
            return int(cur.lastrowid or 0)

    def list_config_history(self, device_id: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
        with self._connect() as conn:
            if device_id:
                rows = conn.execute(
                    "SELECT * FROM bt_config_history WHERE device_id = ? ORDER BY id DESC LIMIT ?",
                    (device_id.strip().upper(), int(limit)),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM bt_config_history ORDER BY id DESC LIMIT ?", (int(limit),)).fetchall()
        out = []
        for r in rows:
            item = dict(r)
            for col in ("old_value", "new_value", "verified_value"):
                try:
                    item[col] = json.loads(item[col]) if item[col] is not None else None
                except Exception:
                    pass
            item["rollback_available"] = bool(item["rollback_available"])
            out.append(item)
        return out
