"""Repositorio MIB/OID: sincroniza catalogo embutido e arquivos MIB locais."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from .config import MIBS_DIR, ensure_dirs
from .database import Database
from .mib_catalog import (
    builtin_mib_entries,
    manufacturer_from_oid,
    manufacturer_from_pen,
    pen_for_manufacturer,
)
from .mib_parser import parse_mib_file, parse_mib_text
from .models import MibEntry

MIB_EXTENSIONS = {".mib", ".txt", ".my", ".asn1", ".smi"}


class MibRepository:
    """Gerencia o catalogo de MIBs/OIDs armazenado no SQLite."""

    def __init__(self, db: Database, mibs_dir: Path | None = None) -> None:
        self.db = db
        self.mibs_dir = Path(mibs_dir) if mibs_dir else MIBS_DIR
        ensure_dirs()
        self.mibs_dir.mkdir(parents=True, exist_ok=True)

    def sync_builtin(self) -> int:
        return self.db.bulk_upsert_mib_entries(builtin_mib_entries())

    def import_directory(self, directory: Path | None = None) -> dict[str, Any]:
        target = Path(directory) if directory else self.mibs_dir
        result: dict[str, Any] = {
            "directory": str(target),
            "files": 0,
            "entries": 0,
            "errors": [],
            "imported": [],
        }
        if not target.is_dir():
            result["errors"].append(f"Diretorio nao encontrado: {target}")
            return result
        for path in sorted(target.iterdir()):
            if not path.is_file() or path.suffix.lower() not in MIB_EXTENSIONS:
                continue
            try:
                entries = self.import_mib_file(path)
                result["files"] += 1
                result["entries"] += len(entries)
                result["imported"].append({"file": path.name, "entries": len(entries)})
            except Exception as exc:
                result["errors"].append(f"{path.name}: {exc}")
        return result

    def import_mib_file(self, path: Path | str) -> list[MibEntry]:
        file_path = Path(path)
        entries = parse_mib_file(file_path)
        source = f"file:{file_path.name}"
        for entry in entries:
            entry.source = source
            if not entry.manufacturer:
                entry.manufacturer = self._infer_manufacturer(entry)
        self.db.bulk_upsert_mib_entries(entries)
        return entries

    def import_mib_text(self, text: str, name: str = "custom") -> list[MibEntry]:
        entries = parse_mib_text(text, module_hint=name.upper())
        source = f"text:{name}"
        for entry in entries:
            entry.source = source
            if not entry.manufacturer:
                entry.manufacturer = self._infer_manufacturer(entry)
        self.db.bulk_upsert_mib_entries(entries)
        return entries

    def _infer_manufacturer(self, entry: MibEntry) -> str:
        if entry.oid:
            mfg = manufacturer_from_oid(entry.oid)
            if mfg:
                return mfg
        haystack = f"{entry.module} {entry.name} {entry.description}".lower()
        for name in (
            "zebra",
            "lexmark",
            "xerox",
            "hewlett",
            "aruba",
            "cisco",
            "dell",
            "canon",
            "brother",
            "epson",
            "ricoh",
            "kyocera",
            "samsung",
            "sharp",
            "oki",
            "mikrotik",
            "tp-link",
            "ubiquiti",
            "netgear",
            "d-link",
            "zyxel",
            "huawei",
            "juniper",
            "fortinet",
            "ruckus",
            "vmware",
            "microsoft",
            "apple",
            "intel",
            "intelbras",
        ):
            if name in haystack:
                return {
                    "hewlett": "HP",
                    "aruba": "Aruba/HPE",
                    "tp-link": "TP-Link",
                    "d-link": "D-Link",
                }.get(name, name.title() if name not in {"oki"} else "OKI")
        return ""

    def search(
        self,
        query: str = "",
        manufacturer: str = "",
        model: str = "",
        oid: str = "",
        limit: int = 200,
    ) -> list[MibEntry]:
        return self.db.search_mib_entries(
            query=query, manufacturer=manufacturer, model=model, oid=oid, limit=limit
        )

    def get_oid_info(self, oid: str) -> MibEntry | None:
        entry = self.db.get_mib_entry_by_oid(oid)
        if entry:
            return entry
        # tenta prefixo mais especifico (ex.: scalar .0)
        parts = [p for p in oid.strip(".").split(".") if p]
        while len(parts) > 1:
            parts.pop()
            candidate = ".".join(parts)
            entry = self.db.get_mib_entry_by_oid(candidate)
            if entry:
                return entry
        return None

    def match_device(
        self,
        manufacturer: str = "",
        model: str = "",
        sys_object_id: str = "",
        sys_descr: str = "",
    ) -> dict[str, Any]:
        """Identifica MIBs, PEN e OIDs relevantes para um equipamento."""
        mibs: list[str] = []
        pen: int | None = None
        inferred_mfg = manufacturer

        if sys_object_id:
            parts = [p for p in sys_object_id.strip(".").split(".") if p]
            if len(parts) >= 7 and parts[:6] == ["1", "3", "6", "1", "4", "1"]:
                try:
                    pen = int(parts[6])
                    if not inferred_mfg:
                        inferred_mfg = manufacturer_from_pen(pen)
                except ValueError:
                    pass
        if pen is None and inferred_mfg:
            pen = pen_for_manufacturer(inferred_mfg)

        haystack = f"{inferred_mfg} {model} {sys_descr}".lower()
        if any(k in haystack for k in ("printer", "laserjet", "lexmark", "xerox", "zebra", "zt411", "zq630", "xm3350", "m3350", "canon", "brother", "epson", "ricoh", "kyocera")):
            mibs.append("Printer-MIB")
        if any(k in haystack for k in ("switch", "bridge", "vlan", "aruba", "cisco", "mikrotik", "ubiquiti", "d-link", "tp-link", "netgear", "zyxel")):
            mibs.extend(["BRIDGE-MIB", "LLDP-MIB", "IEEE8021-Q-BRIDGE-MIB"])
        if any(k in haystack for k in ("router", "gateway", "mikrotik", "cisco", "juniper", "fortinet", "huawei", "zyxel")):
            mibs.extend(["IF-MIB", "IP-MIB", "TCP-MIB", "UDP-MIB", "LLDP-MIB"])
        if any(k in haystack for k in ("linux", "windows", "server", "host", "vmware", "synology", "qnap")):
            mibs.extend(["HOST-RESOURCES-MIB", "ENTITY-MIB", "ENTITY-SENSOR-MIB"])
        mibs.extend(["SNMPv2-MIB", "IF-MIB", "ENTITY-MIB", "ENTITY-SENSOR-MIB"])
        # remove duplicatas preservando ordem
        mibs = list(dict.fromkeys(mibs))

        # arquivos MIB importados do fabricante
        imported: list[MibEntry] = []
        if inferred_mfg:
            imported = self.db.search_mib_entries(manufacturer=inferred_mfg, limit=500)
        if not imported and pen is not None:
            imported = self.db.search_mib_entries(oid=f"1.3.6.1.4.1.{pen}", limit=500)
        for entry in imported:
            if entry.module and entry.module not in mibs and entry.source != "builtin-pen":
                mibs.append(entry.module)

        return {
            "manufacturer": inferred_mfg,
            "pen": pen,
            "mibs": mibs,
            "imported_entries": len(imported),
            "vendor_oids": [e.to_dict() for e in imported[:50]],
        }

    def stats(self) -> dict[str, Any]:
        entries = self.db.search_mib_entries(limit=2000)
        by_module: dict[str, int] = {}
        by_source: dict[str, int] = {}
        for e in entries:
            by_module[e.module or "(sem modulo)"] = by_module.get(e.module or "(sem modulo)", 0) + 1
            by_source[e.source or "(desconhecida)"] = by_source.get(e.source or "(desconhecida)", 0) + 1
        return {
            "total": self.db.count_mib_entries(),
            "by_module": by_module,
            "by_source": by_source,
            "mibs_dir": str(self.mibs_dir),
        }
