"""Inventario persistente (SQLite) de equipamentos Bluetooth."""

from __future__ import annotations

from contextlib import contextmanager
import datetime as dt
import json
import sqlite3
import uuid
from pathlib import Path
from typing import Any, Iterator


def _utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat()


def normalize_bt_address(address: str) -> str:
    raw = (address or "").strip().upper().replace("-", ":")
    return raw


class DeviceRegistry:
    """Cadastro e ficha tecnica completa de dispositivos Bluetooth."""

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
                CREATE TABLE IF NOT EXISTS bt_devices (
                    internal_id TEXT PRIMARY KEY,
                    address TEXT UNIQUE NOT NULL,
                    name TEXT NOT NULL DEFAULT '',
                    manufacturer TEXT NOT NULL DEFAULT '',
                    model TEXT NOT NULL DEFAULT '',
                    category TEXT NOT NULL DEFAULT 'unknown',
                    bt_type TEXT NOT NULL DEFAULT 'unknown',
                    firmware_version TEXT NOT NULL DEFAULT '',
                    serial_number TEXT NOT NULL DEFAULT '',
                    paired INTEGER NOT NULL DEFAULT 0,
                    connected INTEGER NOT NULL DEFAULT 0,
                    connectable INTEGER NOT NULL DEFAULT 1,
                    rssi INTEGER,
                    permission_level INTEGER NOT NULL DEFAULT 2,
                    protocol_profile TEXT NOT NULL DEFAULT 'unknown',
                    services_json TEXT NOT NULL DEFAULT '[]',
                    characteristics_json TEXT NOT NULL DEFAULT '[]',
                    profiles_json TEXT NOT NULL DEFAULT '[]',
                    related_interfaces_json TEXT NOT NULL DEFAULT '{}',
                    metadata_json TEXT NOT NULL DEFAULT '{}',
                    last_seen TEXT NOT NULL,
                    last_connected TEXT DEFAULT '',
                    last_read TEXT DEFAULT ''
                )
                """
            )

    def _row_to_dict(self, row: sqlite3.Row) -> dict[str, Any]:
        d = dict(row)
        d["paired"] = bool(d["paired"])
        d["connected"] = bool(d["connected"])
        d["connectable"] = bool(d["connectable"])
        for col, target in (
            ("services_json", "services"),
            ("characteristics_json", "characteristics"),
            ("profiles_json", "profiles"),
            ("related_interfaces_json", "related_interfaces"),
            ("metadata_json", "metadata"),
        ):
            try:
                d[target] = json.loads(d.pop(col))
            except Exception:
                d[target] = {} if "interfaces" in target or "metadata" in target else []
        return d

    def upsert(self, record: dict[str, Any]) -> dict[str, Any]:
        addr = normalize_bt_address(str(record.get("address") or ""))
        if not addr:
            raise ValueError("Endereco/identificador Bluetooth obrigatorio")
        now = _utc_now()
        existing = self.get_by_address(addr)
        internal_id = existing["internal_id"] if existing else (record.get("internal_id") or f"bt-{uuid.uuid4().hex[:10]}")

        def _pick(key: str, default: Any) -> Any:
            val = record.get(key)
            if val is not None and val != "" and val != [] and val != {}:
                return val
            if existing and existing.get(key) not in (None, "", [], {}):
                return existing[key]
            return default

        services = _pick("services", [])
        characteristics = _pick("characteristics", [])
        profiles = sorted(set((existing.get("profiles") if existing else []) + list(record.get("profiles") or [])))
        related = dict(existing.get("related_interfaces") if existing else {})
        related.update(record.get("related_interfaces") or {})
        meta = dict(existing.get("metadata") if existing else {})
        meta.update(record.get("metadata") or {})

        bt_type = _pick("bt_type", "unknown")
        if existing and existing.get("bt_type") in ("ble", "classic") and record.get("bt_type") in ("ble", "classic"):
            if existing["bt_type"] != record["bt_type"]:
                bt_type = "dual_mode"

        with self._connect() as conn:
            conn.execute(
                """
                INSERT INTO bt_devices (
                    internal_id, address, name, manufacturer, model, category, bt_type,
                    firmware_version, serial_number, paired, connected, connectable, rssi,
                    permission_level, protocol_profile, services_json, characteristics_json,
                    profiles_json, related_interfaces_json, metadata_json,
                    last_seen, last_connected, last_read
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(address) DO UPDATE SET
                    name=excluded.name,
                    manufacturer=excluded.manufacturer,
                    model=excluded.model,
                    category=excluded.category,
                    bt_type=excluded.bt_type,
                    firmware_version=excluded.firmware_version,
                    serial_number=excluded.serial_number,
                    paired=excluded.paired,
                    connected=excluded.connected,
                    connectable=excluded.connectable,
                    rssi=excluded.rssi,
                    permission_level=excluded.permission_level,
                    protocol_profile=excluded.protocol_profile,
                    services_json=excluded.services_json,
                    characteristics_json=excluded.characteristics_json,
                    profiles_json=excluded.profiles_json,
                    related_interfaces_json=excluded.related_interfaces_json,
                    metadata_json=excluded.metadata_json,
                    last_seen=excluded.last_seen,
                    last_connected=excluded.last_connected,
                    last_read=excluded.last_read
                """,
                (
                    internal_id,
                    addr,
                    str(_pick("name", "")),
                    str(_pick("manufacturer", "")),
                    str(_pick("model", "")),
                    str(_pick("category", "unknown")),
                    str(bt_type),
                    str(_pick("firmware_version", "")),
                    str(_pick("serial_number", "")),
                    1 if record.get("paired", existing["paired"] if existing else False) else 0,
                    1 if record.get("connected", existing["connected"] if existing else False) else 0,
                    1 if record.get("connectable", existing["connectable"] if existing else True) else 0,
                    record.get("rssi", existing["rssi"] if existing else None),
                    int(record.get("permission_level", existing["permission_level"] if existing else 2)),
                    str(_pick("protocol_profile", "unknown")),
                    json.dumps(services, ensure_ascii=False),
                    json.dumps(characteristics, ensure_ascii=False),
                    json.dumps(profiles, ensure_ascii=False),
                    json.dumps(related, ensure_ascii=False),
                    json.dumps(meta, ensure_ascii=False),
                    now,
                    str(record.get("last_connected") or (existing["last_connected"] if existing else "")),
                    str(record.get("last_read") or (existing["last_read"] if existing else "")),
                ),
            )
        return self.get_by_address(addr) or {}

    def get_by_address(self, address: str) -> dict[str, Any] | None:
        addr = normalize_bt_address(address)
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM bt_devices WHERE address = ?", (addr,)).fetchone()
        return self._row_to_dict(row) if row else None

    def get(self, identifier: str) -> dict[str, Any] | None:
        ident = (identifier or "").strip()
        if not ident:
            return None
        by_addr = self.get_by_address(ident)
        if by_addr:
            return by_addr
        with self._connect() as conn:
            row = conn.execute("SELECT * FROM bt_devices WHERE internal_id = ?", (ident,)).fetchone()
        return self._row_to_dict(row) if row else None

    def list_devices(self, bt_type: str | None = None, category: str | None = None) -> list[dict[str, Any]]:
        sql = "SELECT * FROM bt_devices WHERE 1=1"
        params: list[Any] = []
        if bt_type:
            sql += " AND bt_type = ?"
            params.append(bt_type)
        if category:
            sql += " AND category = ?"
            params.append(category)
        sql += " ORDER BY last_seen DESC"
        with self._connect() as conn:
            rows = conn.execute(sql, params).fetchall()
        return [self._row_to_dict(r) for r in rows]

    def link_interface(self, address: str, interface_type: str, interface_address: str) -> dict[str, Any] | None:
        """Relaciona interfaces Wi-Fi/Ethernet ao mesmo equipamento sem misturar enderecos."""
        dev = self.get(address)
        if not dev:
            return None
        related = dict(dev.get("related_interfaces") or {})
        related[interface_type] = interface_address
        return self.upsert({"address": dev["address"], "related_interfaces": related})
