"""Configuracao persistente da Central Universal de Equipamentos."""

from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

PACKAGE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = PACKAGE_DIR.parent


def _env_path(name: str, default: Path) -> Path:
    raw = os.environ.get(name, "").strip()
    return Path(raw).expanduser().resolve() if raw else default


DATA_DIR = _env_path("CENTRAL_EQUIP_DATA_DIR", PACKAGE_DIR / "data")
MIBS_DIR = _env_path("CENTRAL_EQUIP_MIBS_DIR", PACKAGE_DIR / "mibs")
STATIC_DIR = PACKAGE_DIR / "static"
REPORTS_DIR = DATA_DIR / "reports"
CONFIG_FILE = DATA_DIR / "config.json"
DB_FILE = DATA_DIR / "inventory.db"
VAULT_KEY_FILE = DATA_DIR / "vault.key"


@dataclass
class Settings:
    """Configuracoes da central.

    Os valores podem ser alterados via ``data/config.json`` ou variaveis de
    ambiente (``CENTRAL_EQUIP_*``). Por padrao opera em modo somente leitura.
    """

    host: str = "127.0.0.1"
    port: int = 8795
    api_token: str = ""
    read_only: bool = True
    allow_set: bool = False
    snmp_timeout: float = 2.0
    snmp_retries: int = 1
    snmp_rate_limit_per_sec: float = 5.0
    http_timeout: float = 4.0
    max_concurrency: int = 16
    max_scan_hosts: int = 254
    monitoring_interval_default: int = 300
    log_level: str = "INFO"
    allowed_private_networks: list[str] = field(
        default_factory=lambda: [
            "127.0.0.0/8",
            "10.0.0.0/8",
            "172.16.0.0/12",
            "192.168.0.0/16",
            "169.254.0.0/16",
            "::1/128",
            "fc00::/7",
            "fe80::/10",
        ]
    )
    authorized_remote_targets: list[str] = field(default_factory=list)
    allowed_local_ports: list[int] = field(default_factory=list)

    def to_dict(self, mask_secrets: bool = True) -> dict[str, Any]:
        data = asdict(self)
        if mask_secrets and data.get("api_token"):
            data["api_token"] = "***"
        return data

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "Settings":
        known = {f for f in cls.__dataclass_fields__}  # type: ignore[attr-defined]
        filtered = {k: v for k, v in (data or {}).items() if k in known}
        return cls(**filtered)

    def load(self) -> "Settings":
        """Recarrega valores de data/config.json e variaveis de ambiente."""
        ensure_dirs()
        if CONFIG_FILE.is_file():
            try:
                raw = json.loads(CONFIG_FILE.read_text(encoding="utf-8"))
                loaded = Settings.from_dict(raw)
                for name in self.__dataclass_fields__:  # type: ignore[attr-defined]
                    setattr(self, name, getattr(loaded, name))
            except Exception:
                pass
        env_map = {
            "CENTRAL_EQUIP_HOST": ("host", str),
            "CENTRAL_EQUIP_PORT": ("port", int),
            "CENTRAL_EQUIP_TOKEN": ("api_token", str),
            "CENTRAL_EQUIP_READ_ONLY": ("read_only", _parse_bool),
            "CENTRAL_EQUIP_ALLOW_SET": ("allow_set", _parse_bool),
            "CENTRAL_EQUIP_SNMP_TIMEOUT": ("snmp_timeout", float),
            "CENTRAL_EQUIP_LOG_LEVEL": ("log_level", str),
        }
        for env_name, (attr, caster) in env_map.items():
            raw = os.environ.get(env_name)
            if raw is None or raw == "":
                continue
            try:
                setattr(self, attr, caster(raw))
            except Exception:
                pass
        return self

    def save(self) -> None:
        ensure_dirs()
        CONFIG_FILE.write_text(
            json.dumps(asdict(self), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )


def _parse_bool(value: str) -> bool:
    return str(value).strip().lower() in {"1", "true", "yes", "on", "sim"}


def ensure_dirs() -> None:
    for folder in (DATA_DIR, MIBS_DIR, REPORTS_DIR):
        folder.mkdir(parents=True, exist_ok=True)


_settings_singleton: Settings | None = None


def get_settings(reload: bool = False) -> Settings:
    global _settings_singleton
    if _settings_singleton is None or reload:
        _settings_singleton = Settings().load()
    return _settings_singleton
