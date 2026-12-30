"""Banco de dados SQLite e inventario central da Central de Equipamentos."""

from __future__ import annotations

import json
import sqlite3
import threading
from pathlib import Path
from typing import Any

from .config import DB_FILE, ensure_dirs
from .crypto import CredentialVault
from .models import (
    AuditResult,
    CredentialInfo,
    Device,
    InterfaceInfo,
    MibEntry,
    ProtocolInfo,
    ServiceInfo,
    SnmpValue,
    utc_now,
)
from .oui import is_multicast_mac, is_random_mac, normalize_mac

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS devices (
    uid TEXT PRIMARY KEY,
    name TEXT DEFAULT '',
    hostname TEXT DEFAULT '',
    manufacturer TEXT DEFAULT '',
    model TEXT DEFAULT '',
    family TEXT DEFAULT '',
    device_type TEXT DEFAULT 'unknown',
    serial_number TEXT DEFAULT '',
    firmware TEXT DEFAULT '',
    mac TEXT DEFAULT '',
    ip TEXT DEFAULT '',
    address TEXT DEFAULT '',
    connection_type TEXT DEFAULT 'unknown',
    interface_id TEXT DEFAULT '',
    identification_level TEXT DEFAULT 'unknown',
    confidence INTEGER DEFAULT 0,
    evidence_json TEXT DEFAULT '[]',
    protocols_json TEXT DEFAULT '[]',
    snmp_supported INTEGER,
    snmp_version TEXT DEFAULT '',
    snmp_community_ref TEXT DEFAULT '',
    sys_object_id TEXT DEFAULT '',
    sys_descr TEXT DEFAULT '',
    sys_uptime TEXT DEFAULT '',
    sys_location TEXT DEFAULT '',
    sys_contact TEXT DEFAULT '',
    mib_matched_json TEXT DEFAULT '[]',
    oids_queried_json TEXT DEFAULT '[]',
    sensors_json TEXT DEFAULT '{}',
    metrics_json TEXT DEFAULT '{}',
    status TEXT DEFAULT 'unknown',
    audit_status TEXT DEFAULT 'not_audited',
    notes TEXT DEFAULT '',
    first_seen TEXT DEFAULT '',
    last_seen TEXT DEFAULT '',
    last_audit TEXT DEFAULT '',
    extra_json TEXT DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_devices_mac ON devices(mac);
CREATE INDEX IF NOT EXISTS idx_devices_ip ON devices(ip);
CREATE INDEX IF NOT EXISTS idx_devices_serial ON devices(serial_number);
CREATE INDEX IF NOT EXISTS idx_devices_conn ON devices(connection_type);
CREATE INDEX IF NOT EXISTS idx_devices_mfg ON devices(manufacturer);

CREATE TABLE IF NOT EXISTS interfaces (
    id TEXT PRIMARY KEY,
    name TEXT DEFAULT '',
    description TEXT DEFAULT '',
    kind TEXT DEFAULT 'other',
    mac TEXT DEFAULT '',
    ipv4 TEXT DEFAULT '',
    netmask TEXT DEFAULT '',
    gateway TEXT DEFAULT '',
    status TEXT DEFAULT 'unknown',
    speed_mbps INTEGER,
    is_up INTEGER DEFAULT 0,
    protocols_json TEXT DEFAULT '[]',
    manufacturer TEXT DEFAULT '',
    driver TEXT DEFAULT '',
    extra_json TEXT DEFAULT '{}',
    updated_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS protocols (
    id TEXT PRIMARY KEY,
    name TEXT DEFAULT '',
    description TEXT DEFAULT '',
    library TEXT DEFAULT '',
    dependencies_json TEXT DEFAULT '[]',
    compatible_interfaces_json TEXT DEFAULT '[]',
    supports_discovery INTEGER DEFAULT 0,
    supports_read INTEGER DEFAULT 0,
    supports_write INTEGER DEFAULT 0,
    auth_modes_json TEXT DEFAULT '[]',
    permissions TEXT DEFAULT '',
    limitations_json TEXT DEFAULT '[]',
    status TEXT DEFAULT 'available',
    extra_json TEXT DEFAULT '{}',
    updated_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_uid TEXT NOT NULL REFERENCES devices(uid) ON DELETE CASCADE,
    port INTEGER NOT NULL,
    protocol TEXT DEFAULT 'tcp',
    name TEXT DEFAULT '',
    state TEXT DEFAULT 'open',
    banner TEXT DEFAULT '',
    product TEXT DEFAULT '',
    version TEXT DEFAULT '',
    extra_json TEXT DEFAULT '{}',
    discovered_at TEXT DEFAULT '',
    UNIQUE(device_uid, port, protocol)
);
CREATE INDEX IF NOT EXISTS idx_services_device ON services(device_uid);

CREATE TABLE IF NOT EXISTS snmp_data (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_uid TEXT NOT NULL REFERENCES devices(uid) ON DELETE CASCADE,
    oid TEXT NOT NULL,
    value_json TEXT DEFAULT 'null',
    snmp_type TEXT DEFAULT '',
    label TEXT DEFAULT '',
    unit TEXT DEFAULT '',
    supported INTEGER DEFAULT 1,
    available INTEGER DEFAULT 1,
    error TEXT DEFAULT '',
    collected_at TEXT DEFAULT '',
    UNIQUE(device_uid, oid)
);
CREATE INDEX IF NOT EXISTS idx_snmp_device ON snmp_data(device_uid);
CREATE INDEX IF NOT EXISTS idx_snmp_oid ON snmp_data(oid);

CREATE TABLE IF NOT EXISTS mib_repository (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    module TEXT DEFAULT '',
    name TEXT DEFAULT '',
    oid TEXT DEFAULT '',
    syntax TEXT DEFAULT '',
    max_access TEXT DEFAULT '',
    status TEXT DEFAULT '',
    description TEXT DEFAULT '',
    manufacturer TEXT DEFAULT '',
    device_types_json TEXT DEFAULT '[]',
    source TEXT DEFAULT '',
    doc_url TEXT DEFAULT '',
    unit TEXT DEFAULT '',
    extra_json TEXT DEFAULT '{}',
    updated_at TEXT DEFAULT '',
    UNIQUE(module, name, oid)
);
CREATE INDEX IF NOT EXISTS idx_mib_oid ON mib_repository(oid);
CREATE INDEX IF NOT EXISTS idx_mib_name ON mib_repository(name);
CREATE INDEX IF NOT EXISTS idx_mib_mfg ON mib_repository(manufacturer);

CREATE TABLE IF NOT EXISTS audit_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_uid TEXT DEFAULT '',
    target TEXT DEFAULT '',
    started_at TEXT DEFAULT '',
    finished_at TEXT DEFAULT '',
    status TEXT DEFAULT 'running',
    steps_json TEXT DEFAULT '[]',
    summary TEXT DEFAULT '',
    errors_json TEXT DEFAULT '[]',
    limitations_json TEXT DEFAULT '[]',
    report_path TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_audit_device ON audit_history(device_uid);

CREATE TABLE IF NOT EXISTS credentials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    kind TEXT DEFAULT 'snmp_v2c',
    username TEXT DEFAULT '',
    auth_protocol TEXT DEFAULT '',
    priv_protocol TEXT DEFAULT '',
    security_level TEXT DEFAULT '',
    secret_ref TEXT NOT NULL,
    notes TEXT DEFAULT '',
    created_at TEXT DEFAULT '',
    updated_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS monitoring (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    device_uid TEXT NOT NULL UNIQUE REFERENCES devices(uid) ON DELETE CASCADE,
    enabled INTEGER DEFAULT 1,
    interval_seconds INTEGER DEFAULT 300,
    last_run_at TEXT DEFAULT '',
    next_run_at TEXT DEFAULT '',
    last_status TEXT DEFAULT '',
    last_error TEXT DEFAULT '',
    created_at TEXT DEFAULT '',
    updated_at TEXT DEFAULT ''
);

CREATE TABLE IF NOT EXISTS authorized_remote_targets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    target TEXT NOT NULL UNIQUE,
    note TEXT DEFAULT '',
    created_at TEXT DEFAULT ''
);
"""


def _dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, default=str)


def _loads(raw: Any, default: Any) -> Any:
    if raw in (None, ""):
        return default
    if isinstance(raw, (list, dict)):
        return raw
    try:
        return json.loads(raw)
    except Exception:
        return default


class Database:
    """Camada de persistencia SQLite com deduplicacao e cofre de segredos."""

    def __init__(self, db_path: Path | None = None) -> None:
        ensure_dirs()
        self.db_path = Path(db_path) if db_path else DB_FILE
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(
            str(self.db_path), check_same_thread=False, timeout=30.0
        )
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL")
            self._conn.execute("PRAGMA foreign_keys=ON")
            self._conn.executescript(SCHEMA_SQL)
            self._conn.commit()

    def close(self) -> None:
        with self._lock:
            try:
                self._conn.close()
            except Exception:
                pass

    # ------------------------------------------------------------------
    # Dispositivos
    # ------------------------------------------------------------------
    def _row_to_device(self, row: sqlite3.Row) -> Device:
        data = dict(row)
        return Device(
            uid=data.get("uid", ""),
            name=data.get("name", ""),
            hostname=data.get("hostname", ""),
            manufacturer=data.get("manufacturer", ""),
            model=data.get("model", ""),
            family=data.get("family", ""),
            device_type=data.get("device_type", "unknown"),
            serial_number=data.get("serial_number", ""),
            firmware=data.get("firmware", ""),
            mac=data.get("mac", ""),
            ip=data.get("ip", ""),
            address=data.get("address", ""),
            connection_type=data.get("connection_type", "unknown"),
            interface_id=data.get("interface_id", ""),
            identification_level=data.get("identification_level", "unknown"),
            confidence=int(data.get("confidence") or 0),
            evidence=_loads(data.get("evidence_json"), []),
            protocols=_loads(data.get("protocols_json"), []),
            snmp_supported=(
                None
                if data.get("snmp_supported") is None
                else bool(data.get("snmp_supported"))
            ),
            snmp_version=data.get("snmp_version", ""),
            snmp_community_ref=data.get("snmp_community_ref", ""),
            sys_object_id=data.get("sys_object_id", ""),
            sys_descr=data.get("sys_descr", ""),
            sys_uptime=data.get("sys_uptime", ""),
            sys_location=data.get("sys_location", ""),
            sys_contact=data.get("sys_contact", ""),
            mib_matched=_loads(data.get("mib_matched_json"), []),
            oids_queried=_loads(data.get("oids_queried_json"), []),
            sensors=_loads(data.get("sensors_json"), {}),
            metrics=_loads(data.get("metrics_json"), {}),
            status=data.get("status", "unknown"),
            audit_status=data.get("audit_status", "not_audited"),
            notes=data.get("notes", ""),
            first_seen=data.get("first_seen", ""),
            last_seen=data.get("last_seen", ""),
            last_audit=data.get("last_audit", ""),
            extra=_loads(data.get("extra_json"), {}),
        )

    def _find_existing_device_row(self, device: Device) -> sqlite3.Row | None:
        cur = self._conn.cursor()
        if device.uid:
            row = cur.execute("SELECT * FROM devices WHERE uid = ?", (device.uid,)).fetchone()
            if row:
                return row
        serial = (device.serial_number or "").strip()
        if serial:
            row = cur.execute(
                "SELECT * FROM devices WHERE serial_number = ? AND serial_number != '' LIMIT 1",
                (serial,),
            ).fetchone()
            if row:
                return row
        mac = normalize_mac(device.mac)
        if mac and not is_random_mac(mac) and not is_multicast_mac(mac):
            row = cur.execute(
                "SELECT * FROM devices WHERE mac = ? AND mac != '' LIMIT 1", (mac,)
            ).fetchone()
            if row:
                return row
        ip = (device.ip or "").strip()
        if ip and device.connection_type in {"lan", "wifi", "remote", "unknown"}:
            row = cur.execute(
                "SELECT * FROM devices WHERE ip = ? AND ip != '' LIMIT 1", (ip,)
            ).fetchone()
            if row:
                return row
        address = (device.address or "").strip()
        if address and device.connection_type in {"usb", "serial", "bluetooth", "ble"}:
            row = cur.execute(
                "SELECT * FROM devices WHERE address = ? AND connection_type = ? LIMIT 1",
                (address, device.connection_type),
            ).fetchone()
            if row:
                return row
        return None

    def _merge_device(self, existing: Device, incoming: Device) -> Device:
        merged = Device.from_dict(existing.to_dict())
        now = utc_now()
        overwrite_fields = [
            "name",
            "hostname",
            "manufacturer",
            "model",
            "family",
            "device_type",
            "serial_number",
            "firmware",
            "mac",
            "ip",
            "address",
            "connection_type",
            "interface_id",
            "sys_object_id",
            "sys_descr",
            "sys_uptime",
            "sys_location",
            "sys_contact",
            "status",
            "notes",
        ]
        for field_name in overwrite_fields:
            new_val = getattr(incoming, field_name)
            if new_val not in ("", None, "unknown"):
                setattr(merged, field_name, new_val)
            elif not getattr(merged, field_name):
                setattr(merged, field_name, new_val)
        if incoming.confidence >= merged.confidence and incoming.identification_level != "unknown":
            merged.confidence = incoming.confidence
            merged.identification_level = incoming.identification_level
        if incoming.snmp_supported is not None:
            merged.snmp_supported = incoming.snmp_supported
        if incoming.snmp_version:
            merged.snmp_version = incoming.snmp_version
        if incoming.snmp_community_ref:
            merged.snmp_community_ref = incoming.snmp_community_ref
        if incoming.audit_status not in ("", "not_audited"):
            merged.audit_status = incoming.audit_status
        if incoming.last_audit:
            merged.last_audit = incoming.last_audit
        # listas uniao
        merged.protocols = sorted({*merged.protocols, *incoming.protocols})
        merged.mib_matched = sorted({*merged.mib_matched, *incoming.mib_matched})
        merged.oids_queried = sorted({*merged.oids_queried, *incoming.oids_queried})
        # evidencias deduplicadas
        seen_ev = {
            (e.get("source"), e.get("detail"))
            for e in merged.evidence
            if isinstance(e, dict)
        }
        for ev in incoming.evidence:
            key = (ev.get("source"), ev.get("detail"))
            if key not in seen_ev:
                merged.evidence.append(ev)
                seen_ev.add(key)
        # dicionarios
        merged.sensors = {**merged.sensors, **{k: v for k, v in incoming.sensors.items() if v is not None}}
        merged.metrics = {**merged.metrics, **{k: v for k, v in incoming.metrics.items() if v is not None}}
        merged.extra = {**merged.extra, **{k: v for k, v in incoming.extra.items() if v is not None}}
        merged.first_seen = existing.first_seen or incoming.first_seen or now
        merged.last_seen = incoming.last_seen or now
        return merged

    def upsert_device(self, device: Device) -> str:
        """Insere ou atualiza dispositivo com deduplicacao multi-identificador."""
        with self._lock:
            row = self._find_existing_device_row(device)
            now = utc_now()
            if row is not None:
                existing = self._row_to_device(row)
                merged = self._merge_device(existing, device)
                uid = existing.uid
            else:
                merged = Device.from_dict(device.to_dict())
                uid = device.uid or self._generate_uid(device)
                merged.uid = uid
                if not merged.first_seen:
                    merged.first_seen = now
                if not merged.last_seen:
                    merged.last_seen = now
            merged.mac = normalize_mac(merged.mac) if merged.mac else ""
            self._conn.execute(
                """
                INSERT INTO devices (
                    uid, name, hostname, manufacturer, model, family, device_type,
                    serial_number, firmware, mac, ip, address, connection_type,
                    interface_id, identification_level, confidence, evidence_json,
                    protocols_json, snmp_supported, snmp_version, snmp_community_ref,
                    sys_object_id, sys_descr, sys_uptime, sys_location, sys_contact,
                    mib_matched_json, oids_queried_json, sensors_json, metrics_json,
                    status, audit_status, notes, first_seen, last_seen, last_audit,
                    extra_json
                ) VALUES (
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
                )
                ON CONFLICT(uid) DO UPDATE SET
                    name=excluded.name, hostname=excluded.hostname,
                    manufacturer=excluded.manufacturer, model=excluded.model,
                    family=excluded.family, device_type=excluded.device_type,
                    serial_number=excluded.serial_number, firmware=excluded.firmware,
                    mac=excluded.mac, ip=excluded.ip, address=excluded.address,
                    connection_type=excluded.connection_type,
                    interface_id=excluded.interface_id,
                    identification_level=excluded.identification_level,
                    confidence=excluded.confidence, evidence_json=excluded.evidence_json,
                    protocols_json=excluded.protocols_json,
                    snmp_supported=excluded.snmp_supported,
                    snmp_version=excluded.snmp_version,
                    snmp_community_ref=excluded.snmp_community_ref,
                    sys_object_id=excluded.sys_object_id,
                    sys_descr=excluded.sys_descr, sys_uptime=excluded.sys_uptime,
                    sys_location=excluded.sys_location, sys_contact=excluded.sys_contact,
                    mib_matched_json=excluded.mib_matched_json,
                    oids_queried_json=excluded.oids_queried_json,
                    sensors_json=excluded.sensors_json, metrics_json=excluded.metrics_json,
                    status=excluded.status, audit_status=excluded.audit_status,
                    notes=excluded.notes, first_seen=excluded.first_seen,
                    last_seen=excluded.last_seen, last_audit=excluded.last_audit,
                    extra_json=excluded.extra_json
                """,
                (
                    merged.uid,
                    merged.name,
                    merged.hostname,
                    merged.manufacturer,
                    merged.model,
                    merged.family,
                    merged.device_type,
                    merged.serial_number,
                    merged.firmware,
                    merged.mac,
                    merged.ip,
                    merged.address,
                    merged.connection_type,
                    merged.interface_id,
                    merged.identification_level,
                    int(merged.confidence),
                    _dumps(merged.evidence),
                    _dumps(merged.protocols),
                    None if merged.snmp_supported is None else int(bool(merged.snmp_supported)),
                    merged.snmp_version,
                    merged.snmp_community_ref,
                    merged.sys_object_id,
                    merged.sys_descr,
                    merged.sys_uptime,
                    merged.sys_location,
                    merged.sys_contact,
                    _dumps(merged.mib_matched),
                    _dumps(merged.oids_queried),
                    _dumps(merged.sensors),
                    _dumps(merged.metrics),
                    merged.status,
                    merged.audit_status,
                    merged.notes,
                    merged.first_seen,
                    merged.last_seen,
                    merged.last_audit,
                    _dumps(merged.extra),
                ),
            )
            self._conn.commit()
            return uid

    def _generate_uid(self, device: Device) -> str:
        import hashlib

        basis = "|".join(
            [
                device.connection_type or "unknown",
                device.serial_number or "",
                normalize_mac(device.mac) if device.mac else "",
                device.address or "",
                device.ip or "",
                device.name or "",
            ]
        )
        digest = hashlib.sha1(basis.encode("utf-8")).hexdigest()[:12]
        return f"dev-{digest}"

    def get_device(self, uid: str) -> Device | None:
        with self._lock:
            row = self._conn.execute("SELECT * FROM devices WHERE uid = ?", (uid,)).fetchone()
            return self._row_to_device(row) if row else None

    def get_device_by_mac(self, mac: str) -> Device | None:
        norm = normalize_mac(mac)
        if not norm:
            return None
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM devices WHERE mac = ? LIMIT 1", (norm,)
            ).fetchone()
            return self._row_to_device(row) if row else None

    def get_device_by_ip(self, ip: str) -> Device | None:
        if not ip:
            return None
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM devices WHERE ip = ? LIMIT 1", (ip,)
            ).fetchone()
            return self._row_to_device(row) if row else None

    def list_devices(
        self,
        connection_type: str = "",
        manufacturer: str = "",
        status: str = "",
        query: str = "",
        limit: int = 500,
    ) -> list[Device]:
        sql = "SELECT * FROM devices WHERE 1=1"
        params: list[Any] = []
        if connection_type:
            sql += " AND connection_type = ?"
            params.append(connection_type)
        if manufacturer:
            sql += " AND LOWER(manufacturer) LIKE ?"
            params.append(f"%{manufacturer.lower()}%")
        if status:
            sql += " AND status = ?"
            params.append(status)
        if query:
            like = f"%{query.lower()}%"
            sql += (
                " AND (LOWER(name) LIKE ? OR LOWER(hostname) LIKE ? OR LOWER(ip) LIKE ?"
                " OR LOWER(mac) LIKE ? OR LOWER(manufacturer) LIKE ? OR LOWER(model) LIKE ?"
                " OR LOWER(serial_number) LIKE ? OR LOWER(address) LIKE ?)"
            )
            params.extend([like] * 8)
        sql += " ORDER BY last_seen DESC, name ASC LIMIT ?"
        params.append(max(1, min(int(limit), 2000)))
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
            return [self._row_to_device(r) for r in rows]

    def delete_device(self, uid: str) -> bool:
        with self._lock:
            cur = self._conn.execute("DELETE FROM devices WHERE uid = ?", (uid,))
            self._conn.commit()
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Servicos e dados SNMP
    # ------------------------------------------------------------------
    def replace_services(self, device_uid: str, services: list[ServiceInfo]) -> int:
        with self._lock:
            self._conn.execute("DELETE FROM services WHERE device_uid = ?", (device_uid,))
            count = 0
            for svc in services:
                self._conn.execute(
                    """
                    INSERT OR REPLACE INTO services (
                        device_uid, port, protocol, name, state, banner, product,
                        version, extra_json, discovered_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        device_uid,
                        int(svc.port),
                        svc.protocol or "tcp",
                        svc.name,
                        svc.state,
                        svc.banner,
                        svc.product,
                        svc.version,
                        _dumps(svc.extra),
                        svc.discovered_at or utc_now(),
                    ),
                )
                count += 1
            self._conn.commit()
            return count

    def list_services(self, device_uid: str) -> list[ServiceInfo]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM services WHERE device_uid = ? ORDER BY port ASC",
                (device_uid,),
            ).fetchall()
        return [
            ServiceInfo(
                port=int(r["port"]),
                protocol=r["protocol"],
                name=r["name"],
                state=r["state"],
                banner=r["banner"],
                product=r["product"],
                version=r["version"],
                extra=_loads(r["extra_json"], {}),
                discovered_at=r["discovered_at"],
            )
            for r in rows
        ]

    def replace_snmp_data(self, device_uid: str, values: list[SnmpValue]) -> int:
        with self._lock:
            count = 0
            for item in values:
                self._conn.execute(
                    """
                    INSERT INTO snmp_data (
                        device_uid, oid, value_json, snmp_type, label, unit,
                        supported, available, error, collected_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(device_uid, oid) DO UPDATE SET
                        value_json=excluded.value_json, snmp_type=excluded.snmp_type,
                        label=excluded.label, unit=excluded.unit,
                        supported=excluded.supported, available=excluded.available,
                        error=excluded.error, collected_at=excluded.collected_at
                    """,
                    (
                        device_uid,
                        item.oid,
                        _dumps(item.value),
                        item.snmp_type,
                        item.label,
                        item.unit,
                        int(bool(item.supported)),
                        int(bool(item.available)),
                        item.error,
                        item.collected_at or utc_now(),
                    ),
                )
                count += 1
            self._conn.commit()
            return count

    def list_snmp_data(self, device_uid: str) -> list[SnmpValue]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM snmp_data WHERE device_uid = ? ORDER BY oid ASC",
                (device_uid,),
            ).fetchall()
        return [
            SnmpValue(
                oid=r["oid"],
                value=_loads(r["value_json"], None),
                snmp_type=r["snmp_type"],
                label=r["label"],
                unit=r["unit"],
                supported=bool(r["supported"]),
                available=bool(r["available"]),
                error=r["error"],
                collected_at=r["collected_at"],
            )
            for r in rows
        ]

    # ------------------------------------------------------------------
    # Interfaces e protocolos
    # ------------------------------------------------------------------
    def upsert_interface(self, iface: InterfaceInfo) -> str:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO interfaces (
                    id, name, description, kind, mac, ipv4, netmask, gateway,
                    status, speed_mbps, is_up, protocols_json, manufacturer,
                    driver, extra_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name=excluded.name, description=excluded.description,
                    kind=excluded.kind, mac=excluded.mac, ipv4=excluded.ipv4,
                    netmask=excluded.netmask, gateway=excluded.gateway,
                    status=excluded.status, speed_mbps=excluded.speed_mbps,
                    is_up=excluded.is_up, protocols_json=excluded.protocols_json,
                    manufacturer=excluded.manufacturer, driver=excluded.driver,
                    extra_json=excluded.extra_json, updated_at=excluded.updated_at
                """,
                (
                    iface.id or iface.name,
                    iface.name,
                    iface.description,
                    iface.kind,
                    normalize_mac(iface.mac) if iface.mac else "",
                    iface.ipv4,
                    iface.netmask,
                    iface.gateway,
                    iface.status,
                    iface.speed_mbps,
                    int(bool(iface.is_up)),
                    _dumps(iface.protocols),
                    iface.manufacturer,
                    iface.driver,
                    _dumps(iface.extra),
                    iface.updated_at or utc_now(),
                ),
            )
            self._conn.commit()
            return iface.id or iface.name

    def list_interfaces(self) -> list[InterfaceInfo]:
        with self._lock:
            rows = self._conn.execute("SELECT * FROM interfaces ORDER BY kind, name").fetchall()
        return [
            InterfaceInfo(
                id=r["id"],
                name=r["name"],
                description=r["description"],
                kind=r["kind"],
                mac=r["mac"],
                ipv4=r["ipv4"],
                netmask=r["netmask"],
                gateway=r["gateway"],
                status=r["status"],
                speed_mbps=r["speed_mbps"],
                is_up=bool(r["is_up"]),
                protocols=_loads(r["protocols_json"], []),
                manufacturer=r["manufacturer"],
                driver=r["driver"],
                extra=_loads(r["extra_json"], {}),
                updated_at=r["updated_at"],
            )
            for r in rows
        ]

    def upsert_protocol(self, proto: ProtocolInfo) -> str:
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO protocols (
                    id, name, description, library, dependencies_json,
                    compatible_interfaces_json, supports_discovery, supports_read,
                    supports_write, auth_modes_json, permissions, limitations_json,
                    status, extra_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name=excluded.name, description=excluded.description,
                    library=excluded.library, dependencies_json=excluded.dependencies_json,
                    compatible_interfaces_json=excluded.compatible_interfaces_json,
                    supports_discovery=excluded.supports_discovery,
                    supports_read=excluded.supports_read,
                    supports_write=excluded.supports_write,
                    auth_modes_json=excluded.auth_modes_json,
                    permissions=excluded.permissions,
                    limitations_json=excluded.limitations_json,
                    status=excluded.status, extra_json=excluded.extra_json,
                    updated_at=excluded.updated_at
                """,
                (
                    proto.id,
                    proto.name,
                    proto.description,
                    proto.library,
                    _dumps(proto.dependencies),
                    _dumps(proto.compatible_interfaces),
                    int(bool(proto.supports_discovery)),
                    int(bool(proto.supports_read)),
                    int(bool(proto.supports_write)),
                    _dumps(proto.auth_modes),
                    proto.permissions,
                    _dumps(proto.limitations),
                    proto.status,
                    _dumps(proto.extra),
                    utc_now(),
                ),
            )
            self._conn.commit()
            return proto.id

    def list_protocols(self) -> list[ProtocolInfo]:
        with self._lock:
            rows = self._conn.execute("SELECT * FROM protocols ORDER BY name").fetchall()
        return [
            ProtocolInfo(
                id=r["id"],
                name=r["name"],
                description=r["description"],
                library=r["library"],
                dependencies=_loads(r["dependencies_json"], []),
                compatible_interfaces=_loads(r["compatible_interfaces_json"], []),
                supports_discovery=bool(r["supports_discovery"]),
                supports_read=bool(r["supports_read"]),
                supports_write=bool(r["supports_write"]),
                auth_modes=_loads(r["auth_modes_json"], []),
                permissions=r["permissions"],
                limitations=_loads(r["limitations_json"], []),
                status=r["status"],
                extra=_loads(r["extra_json"], {}),
            )
            for r in rows
        ]

    def get_protocol(self, proto_id: str) -> ProtocolInfo | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM protocols WHERE id = ?", (proto_id,)
            ).fetchone()
        if not row:
            return None
        return ProtocolInfo(
            id=row["id"],
            name=row["name"],
            description=row["description"],
            library=row["library"],
            dependencies=_loads(row["dependencies_json"], []),
            compatible_interfaces=_loads(row["compatible_interfaces_json"], []),
            supports_discovery=bool(row["supports_discovery"]),
            supports_read=bool(row["supports_read"]),
            supports_write=bool(row["supports_write"]),
            auth_modes=_loads(row["auth_modes_json"], []),
            permissions=row["permissions"],
            limitations=_loads(row["limitations_json"], []),
            status=row["status"],
            extra=_loads(row["extra_json"], {}),
        )

    # ------------------------------------------------------------------
    # Repositorio MIB
    # ------------------------------------------------------------------
    def upsert_mib_entry(self, entry: MibEntry) -> bool:
        with self._lock:
            cur = self._conn.execute(
                """
                INSERT INTO mib_repository (
                    module, name, oid, syntax, max_access, status, description,
                    manufacturer, device_types_json, source, doc_url, unit,
                    extra_json, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(module, name, oid) DO UPDATE SET
                    syntax=excluded.syntax, max_access=excluded.max_access,
                    status=excluded.status, description=excluded.description,
                    manufacturer=excluded.manufacturer,
                    device_types_json=excluded.device_types_json,
                    source=excluded.source, doc_url=excluded.doc_url,
                    unit=excluded.unit, extra_json=excluded.extra_json,
                    updated_at=excluded.updated_at
                """,
                (
                    entry.module,
                    entry.name,
                    entry.oid,
                    entry.syntax,
                    entry.max_access,
                    entry.status,
                    entry.description,
                    entry.manufacturer,
                    _dumps(entry.device_types),
                    entry.source,
                    entry.doc_url,
                    entry.unit,
                    _dumps(entry.extra),
                    utc_now(),
                ),
            )
            self._conn.commit()
            return cur.rowcount > 0

    def bulk_upsert_mib_entries(self, entries: list[MibEntry]) -> int:
        count = 0
        with self._lock:
            for entry in entries:
                if self.upsert_mib_entry(entry):
                    count += 1
        return count

    def _row_to_mib(self, row: sqlite3.Row) -> MibEntry:
        return MibEntry(
            module=row["module"],
            name=row["name"],
            oid=row["oid"],
            syntax=row["syntax"],
            max_access=row["max_access"],
            status=row["status"],
            description=row["description"],
            manufacturer=row["manufacturer"],
            device_types=_loads(row["device_types_json"], []),
            source=row["source"],
            doc_url=row["doc_url"],
            unit=row["unit"],
            extra=_loads(row["extra_json"], {}),
        )

    def search_mib_entries(
        self,
        query: str = "",
        manufacturer: str = "",
        model: str = "",
        oid: str = "",
        limit: int = 200,
    ) -> list[MibEntry]:
        sql = "SELECT * FROM mib_repository WHERE 1=1"
        params: list[Any] = []
        if query:
            like = f"%{query.lower()}%"
            sql += (
                " AND (LOWER(name) LIKE ? OR LOWER(module) LIKE ? OR LOWER(description) LIKE ?"
                " OR LOWER(oid) LIKE ? OR LOWER(manufacturer) LIKE ?)"
            )
            params.extend([like] * 5)
        if manufacturer:
            like = f"%{manufacturer.lower()}%"
            sql += " AND LOWER(manufacturer) LIKE ?"
            params.append(like)
        if model:
            like = f"%{model.lower()}%"
            sql += " AND (LOWER(device_types_json) LIKE ? OR LOWER(description) LIKE ? OR LOWER(name) LIKE ?)"
            params.extend([like, like, like])
        if oid:
            sql += " AND (oid = ? OR oid LIKE ?)"
            params.extend([oid, f"{oid}.%"])
        sql += " ORDER BY module, oid LIMIT ?"
        params.append(max(1, min(int(limit), 2000)))
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
        return [self._row_to_mib(r) for r in rows]

    def get_mib_entry_by_oid(self, oid: str) -> MibEntry | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM mib_repository WHERE oid = ? ORDER BY id LIMIT 1", (oid,)
            ).fetchone()
        return self._row_to_mib(row) if row else None

    def clear_mib_by_source(self, source: str) -> int:
        with self._lock:
            cur = self._conn.execute("DELETE FROM mib_repository WHERE source = ?", (source,))
            self._conn.commit()
            return cur.rowcount

    def count_mib_entries(self) -> int:
        with self._lock:
            row = self._conn.execute("SELECT COUNT(*) AS c FROM mib_repository").fetchone()
        return int(row["c"]) if row else 0

    # ------------------------------------------------------------------
    # Auditorias
    # ------------------------------------------------------------------
    def add_audit(self, result: AuditResult) -> int:
        with self._lock:
            cur = self._conn.execute(
                """
                INSERT INTO audit_history (
                    device_uid, target, started_at, finished_at, status,
                    steps_json, summary, errors_json, limitations_json, report_path
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    result.device_uid,
                    result.target,
                    result.started_at,
                    result.finished_at,
                    result.status,
                    _dumps(result.steps),
                    result.summary,
                    _dumps(result.errors),
                    _dumps(result.limitations),
                    result.report_path,
                ),
            )
            self._conn.commit()
            return int(cur.lastrowid or 0)

    def update_audit(self, audit_id: int, result: AuditResult) -> None:
        with self._lock:
            self._conn.execute(
                """
                UPDATE audit_history SET
                    device_uid=?, target=?, started_at=?, finished_at=?, status=?,
                    steps_json=?, summary=?, errors_json=?, limitations_json=?, report_path=?
                WHERE id=?
                """,
                (
                    result.device_uid,
                    result.target,
                    result.started_at,
                    result.finished_at,
                    result.status,
                    _dumps(result.steps),
                    result.summary,
                    _dumps(result.errors),
                    _dumps(result.limitations),
                    result.report_path,
                    audit_id,
                ),
            )
            self._conn.commit()

    def _row_to_audit(self, row: sqlite3.Row) -> AuditResult:
        return AuditResult(
            id=int(row["id"]),
            device_uid=row["device_uid"],
            target=row["target"],
            started_at=row["started_at"],
            finished_at=row["finished_at"],
            status=row["status"],
            steps=_loads(row["steps_json"], []),
            summary=row["summary"],
            errors=_loads(row["errors_json"], []),
            limitations=_loads(row["limitations_json"], []),
            report_path=row["report_path"],
        )

    def list_audits(self, limit: int = 100, device_uid: str = "") -> list[AuditResult]:
        sql = "SELECT * FROM audit_history"
        params: list[Any] = []
        if device_uid:
            sql += " WHERE device_uid = ?"
            params.append(device_uid)
        sql += " ORDER BY id DESC LIMIT ?"
        params.append(max(1, min(int(limit), 500)))
        with self._lock:
            rows = self._conn.execute(sql, params).fetchall()
        return [self._row_to_audit(r) for r in rows]

    def get_audit(self, audit_id: int) -> AuditResult | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM audit_history WHERE id = ?", (audit_id,)
            ).fetchone()
        return self._row_to_audit(row) if row else None

    # ------------------------------------------------------------------
    # Credenciais (cofre criptografado)
    # ------------------------------------------------------------------
    def save_credential(
        self,
        name: str,
        kind: str,
        secret_payload: dict[str, Any],
        vault: CredentialVault,
        username: str = "",
        auth_protocol: str = "",
        priv_protocol: str = "",
        security_level: str = "",
        notes: str = "",
    ) -> int:
        token = vault.encrypt(secret_payload)
        now = utc_now()
        with self._lock:
            cur = self._conn.execute(
                """
                INSERT INTO credentials (
                    name, kind, username, auth_protocol, priv_protocol,
                    security_level, secret_ref, notes, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(name) DO UPDATE SET
                    kind=excluded.kind, username=excluded.username,
                    auth_protocol=excluded.auth_protocol,
                    priv_protocol=excluded.priv_protocol,
                    security_level=excluded.security_level,
                    secret_ref=excluded.secret_ref, notes=excluded.notes,
                    updated_at=excluded.updated_at
                """,
                (
                    name,
                    kind,
                    username,
                    auth_protocol,
                    priv_protocol,
                    security_level,
                    token,
                    notes,
                    now,
                    now,
                ),
            )
            self._conn.commit()
            row = self._conn.execute(
                "SELECT id FROM credentials WHERE name = ?", (name,)
            ).fetchone()
            return int(row["id"]) if row else int(cur.lastrowid or 0)

    def get_credential_secret(self, name: str, vault: CredentialVault) -> dict[str, Any] | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM credentials WHERE name = ?", (name,)
            ).fetchone()
        if not row:
            return None
        payload = vault.decrypt_dict(row["secret_ref"])
        return {
            "name": row["name"],
            "kind": row["kind"],
            "username": row["username"],
            "auth_protocol": row["auth_protocol"],
            "priv_protocol": row["priv_protocol"],
            "security_level": row["security_level"],
            "notes": row["notes"],
            "secret": payload,
        }

    def list_credentials(self) -> list[CredentialInfo]:
        with self._lock:
            rows = self._conn.execute("SELECT * FROM credentials ORDER BY name").fetchall()
        return [
            CredentialInfo(
                id=int(r["id"]),
                name=r["name"],
                kind=r["kind"],
                username=r["username"],
                auth_protocol=r["auth_protocol"],
                priv_protocol=r["priv_protocol"],
                security_level=r["security_level"],
                has_secret=bool(r["secret_ref"]),
                notes=r["notes"],
                created_at=r["created_at"],
                updated_at=r["updated_at"],
            )
            for r in rows
        ]

    def delete_credential(self, name: str) -> bool:
        with self._lock:
            cur = self._conn.execute("DELETE FROM credentials WHERE name = ?", (name,))
            self._conn.commit()
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Monitoramento e alvos remotos
    # ------------------------------------------------------------------
    def upsert_monitoring(
        self, device_uid: str, interval_seconds: int = 300, enabled: bool = True
    ) -> None:
        now = utc_now()
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO monitoring (
                    device_uid, enabled, interval_seconds, next_run_at,
                    created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(device_uid) DO UPDATE SET
                    enabled=excluded.enabled,
                    interval_seconds=excluded.interval_seconds,
                    updated_at=excluded.updated_at
                """,
                (device_uid, int(bool(enabled)), max(30, int(interval_seconds)), now, now, now),
            )
            self._conn.commit()

    def list_monitoring(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM monitoring ORDER BY updated_at DESC"
            ).fetchall()
        return [dict(r) for r in rows]

    def update_monitoring_run(
        self, device_uid: str, status: str, error: str = "", next_run_at: str = ""
    ) -> None:
        now = utc_now()
        with self._lock:
            self._conn.execute(
                """
                UPDATE monitoring SET last_run_at=?, next_run_at=?, last_status=?,
                    last_error=?, updated_at=? WHERE device_uid=?
                """,
                (now, next_run_at, status, error, now, device_uid),
            )
            self._conn.commit()

    def delete_monitoring(self, device_uid: str) -> bool:
        with self._lock:
            cur = self._conn.execute(
                "DELETE FROM monitoring WHERE device_uid = ?", (device_uid,)
            )
            self._conn.commit()
            return cur.rowcount > 0

    def add_remote_target(self, target: str, note: str = "") -> None:
        target = target.strip().lower()
        if not target:
            return
        with self._lock:
            self._conn.execute(
                """
                INSERT INTO authorized_remote_targets (target, note, created_at)
                VALUES (?, ?, ?)
                ON CONFLICT(target) DO UPDATE SET note=excluded.note
                """,
                (target, note, utc_now()),
            )
            self._conn.commit()

    def list_remote_targets(self) -> list[dict[str, Any]]:
        with self._lock:
            rows = self._conn.execute(
                "SELECT * FROM authorized_remote_targets ORDER BY target"
            ).fetchall()
        return [dict(r) for r in rows]

    def remove_remote_target(self, target: str) -> bool:
        with self._lock:
            cur = self._conn.execute(
                "DELETE FROM authorized_remote_targets WHERE target = ?",
                (target.strip().lower(),),
            )
            self._conn.commit()
            return cur.rowcount > 0

    # ------------------------------------------------------------------
    # Estatisticas
    # ------------------------------------------------------------------
    def get_stats(self) -> dict[str, Any]:
        with self._lock:
            def scalar(sql: str) -> int:
                row = self._conn.execute(sql).fetchone()
                return int(row[0]) if row and row[0] is not None else 0

            by_conn = {
                r["connection_type"]: int(r["c"])
                for r in self._conn.execute(
                    "SELECT connection_type, COUNT(*) AS c FROM devices GROUP BY connection_type"
                ).fetchall()
            }
            by_mfg = {
                (r["manufacturer"] or "Desconhecido"): int(r["c"])
                for r in self._conn.execute(
                    "SELECT manufacturer, COUNT(*) AS c FROM devices GROUP BY manufacturer ORDER BY c DESC LIMIT 15"
                ).fetchall()
            }
            by_status = {
                r["status"]: int(r["c"])
                for r in self._conn.execute(
                    "SELECT status, COUNT(*) AS c FROM devices GROUP BY status"
                ).fetchall()
            }
            return {
                "devices": scalar("SELECT COUNT(*) FROM devices"),
                "interfaces": scalar("SELECT COUNT(*) FROM interfaces"),
                "protocols": scalar("SELECT COUNT(*) FROM protocols"),
                "services": scalar("SELECT COUNT(*) FROM services"),
                "snmp_data": scalar("SELECT COUNT(*) FROM snmp_data"),
                "mib_entries": scalar("SELECT COUNT(*) FROM mib_repository"),
                "audits": scalar("SELECT COUNT(*) FROM audit_history"),
                "credentials": scalar("SELECT COUNT(*) FROM credentials"),
                "monitoring": scalar("SELECT COUNT(*) FROM monitoring"),
                "remote_targets": scalar("SELECT COUNT(*) FROM authorized_remote_targets"),
                "snmp_supported_devices": scalar(
                    "SELECT COUNT(*) FROM devices WHERE snmp_supported = 1"
                ),
                "by_connection": by_conn,
                "by_manufacturer": by_mfg,
                "by_status": by_status,
            }
