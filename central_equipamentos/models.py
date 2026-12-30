"""Modelos de dados da Central Universal de Equipamentos."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any


def utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


@dataclass
class InterfaceInfo:
    id: str = ""
    name: str = ""
    description: str = ""
    kind: str = "other"  # ethernet | wifi | bluetooth | usb | serial | virtual | loopback | other
    mac: str = ""
    ipv4: str = ""
    netmask: str = ""
    gateway: str = ""
    status: str = "unknown"
    speed_mbps: int | None = None
    is_up: bool = False
    protocols: list[str] = field(default_factory=list)
    manufacturer: str = ""
    driver: str = ""
    extra: dict[str, Any] = field(default_factory=dict)
    updated_at: str = field(default_factory=utc_now)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class ServiceInfo:
    port: int = 0
    protocol: str = "tcp"
    name: str = ""
    state: str = "open"
    banner: str = ""
    product: str = ""
    version: str = ""
    extra: dict[str, Any] = field(default_factory=dict)
    discovered_at: str = field(default_factory=utc_now)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class ProtocolInfo:
    id: str = ""
    name: str = ""
    description: str = ""
    library: str = ""
    dependencies: list[str] = field(default_factory=list)
    compatible_interfaces: list[str] = field(default_factory=list)
    supports_discovery: bool = False
    supports_read: bool = False
    supports_write: bool = False
    auth_modes: list[str] = field(default_factory=list)
    permissions: str = "leitura por padrao"
    limitations: list[str] = field(default_factory=list)
    status: str = "available"  # available | degraded | unavailable
    extra: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class SnmpValue:
    oid: str = ""
    value: Any = None
    snmp_type: str = ""
    label: str = ""
    unit: str = ""
    supported: bool = True
    available: bool = True
    error: str = ""
    collected_at: str = field(default_factory=utc_now)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class Device:
    uid: str = ""
    name: str = ""
    hostname: str = ""
    manufacturer: str = ""
    model: str = ""
    family: str = ""
    device_type: str = "unknown"
    serial_number: str = ""
    firmware: str = ""
    mac: str = ""
    ip: str = ""
    address: str = ""
    connection_type: str = "unknown"  # lan | wifi | bluetooth | ble | usb | serial | remote | unknown
    interface_id: str = ""
    identification_level: str = "unknown"  # identified | partial | unknown
    confidence: int = 0
    evidence: list[dict[str, Any]] = field(default_factory=list)
    protocols: list[str] = field(default_factory=list)
    services: list[ServiceInfo] = field(default_factory=list)
    snmp_supported: bool | None = None
    snmp_version: str = ""
    snmp_community_ref: str = ""
    sys_object_id: str = ""
    sys_descr: str = ""
    sys_uptime: str = ""
    sys_location: str = ""
    sys_contact: str = ""
    mib_matched: list[str] = field(default_factory=list)
    oids_queried: list[str] = field(default_factory=list)
    sensors: dict[str, Any] = field(default_factory=dict)
    metrics: dict[str, Any] = field(default_factory=dict)
    status: str = "unknown"  # online | offline | unknown | unauthorized
    audit_status: str = "not_audited"  # complete | partial | not_audited | error
    notes: str = ""
    first_seen: str = field(default_factory=utc_now)
    last_seen: str = field(default_factory=utc_now)
    last_audit: str = ""
    extra: dict[str, Any] = field(default_factory=dict)

    def to_dict(self, include_services: bool = True) -> dict[str, Any]:
        data = asdict(self)
        if not include_services:
            data.pop("services", None)
        return data

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "Device":
        known = {f for f in cls.__dataclass_fields__}  # type: ignore[attr-defined]
        filtered = {k: v for k, v in (data or {}).items() if k in known}
        services = filtered.get("services")
        if services:
            filtered["services"] = [
                s if isinstance(s, ServiceInfo) else ServiceInfo(**s)
                for s in services
            ]
        return cls(**filtered)


@dataclass
class AuditResult:
    id: int | None = None
    device_uid: str = ""
    target: str = ""
    started_at: str = field(default_factory=utc_now)
    finished_at: str = ""
    status: str = "running"  # running | complete | partial | error
    steps: list[dict[str, Any]] = field(default_factory=list)
    summary: str = ""
    errors: list[str] = field(default_factory=list)
    limitations: list[str] = field(default_factory=list)
    report_path: str = ""

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class DiscoveryResult:
    adapter_id: str = ""
    started_at: str = field(default_factory=utc_now)
    finished_at: str = ""
    items: list[Device] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    limitations: list[str] = field(default_factory=list)
    stats: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return {
            "adapter_id": self.adapter_id,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
            "items": [d.to_dict() for d in self.items],
            "errors": self.errors,
            "limitations": self.limitations,
            "stats": self.stats,
        }


@dataclass
class MibEntry:
    module: str = ""
    name: str = ""
    oid: str = ""
    syntax: str = ""
    max_access: str = ""
    status: str = ""
    description: str = ""
    manufacturer: str = ""
    device_types: list[str] = field(default_factory=list)
    source: str = ""
    doc_url: str = ""
    unit: str = ""
    extra: dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class CredentialInfo:
    id: int | None = None
    name: str = ""
    kind: str = "snmp_v2c"  # snmp_v1 | snmp_v2c | snmp_v3 | http | ssh | mqtt | modbus
    username: str = ""
    auth_protocol: str = ""
    priv_protocol: str = ""
    security_level: str = ""
    has_secret: bool = False
    notes: str = ""
    created_at: str = field(default_factory=utc_now)
    updated_at: str = field(default_factory=utc_now)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
