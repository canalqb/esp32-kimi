"""Parser ASN.1 SMIv1/SMIv2 simplificado para arquivos MIB locais.

Suporta MODULE-IDENTITY, OBJECT-TYPE, OBJECT IDENTIFIER, OBJECT-IDENTITY,
NOTIFICATION-TYPE e TRAP-TYPE, resolvendo OIDs simbolicos com os simbolos
padrao (iso, org, dod, internet, mgmt, mib-2, enterprises...) e os simbolos
definidos no proprio arquivo. Nao executa codigo externo nem depende de
bibliotecas proprietarias.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from .mib_catalog import builtin_mib_entries
from .models import MibEntry

BUILTIN_SYMBOLS: dict[str, str] = {
    "ccitt": "0",
    "iso": "1",
    "joint-iso-ccitt": "2",
    "org": "1.3",
    "dod": "1.3.6",
    "internet": "1.3.6.1",
    "directory": "1.3.6.1.1",
    "mgmt": "1.3.6.1.2",
    "mib-2": "1.3.6.1.2.1",
    "transmission": "1.3.6.1.2.1.10",
    "experimental": "1.3.6.1.3",
    "private": "1.3.6.1.4",
    "enterprises": "1.3.6.1.4.1",
    "security": "1.3.6.1.5",
    "snmpV2": "1.3.6.1.6",
    "snmpDomains": "1.3.6.1.6.1",
    "snmpProxys": "1.3.6.1.6.2",
    "snmpModules": "1.3.6.1.6.3",
    "zeroDotZero": "0.0",
}

_STR_RE = re.compile(r'"((?:[^"\\]|\\.|"")*)"', re.S)


def _strip_comments(text: str) -> str:
    """Remove comentarios '--' preservando strings entre aspas."""
    out: list[str] = []
    i = 0
    in_str = False
    n = len(text)
    while i < n:
        ch = text[i]
        if in_str:
            out.append(ch)
            if ch == '"':
                if i + 1 < n and text[i + 1] == '"':
                    out.append('"')
                    i += 2
                    continue
                in_str = False
            i += 1
            continue
        if ch == '"':
            in_str = True
            out.append(ch)
            i += 1
            continue
        if ch == "-" and i + 1 < n and text[i + 1] == "-":
            while i < n and text[i] != "\n":
                i += 1
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def _unescape_description(raw: str) -> str:
    parts = _STR_RE.findall(raw or "")
    if not parts:
        return " ".join((raw or "").split())
    joined = "".join(parts)
    joined = joined.replace('""', '"').replace("\\n", " ").replace("\\t", " ")
    return " ".join(joined.split())


def _extract_field(body: str, names: tuple[str, ...]) -> str:
    for name in names:
        pattern = re.compile(
            rf"\b{name}\s+(.*?)(?=\n\s*(?:SYNTAX|MAX-ACCESS|ACCESS|STATUS|DESCRIPTION|"
            r"UNITS|INDEX|AUGMENTS|DEFVAL|REFERENCE|NOTIFICATIONS|OBJECTS|"
            r"LAST-UPDATED|ORGANIZATION|CONTACT-INFO|REVISION|::=)|\Z)",
            re.S,
        )
        m = pattern.search(body)
        if m:
            return " ".join(m.group(1).split())
    return ""


def _extract_description(body: str) -> str:
    pattern = re.compile(
        r"\bDESCRIPTION\s+(.*?)(?=\n\s*(?:SYNTAX|MAX-ACCESS|ACCESS|STATUS|UNITS|"
        r"INDEX|AUGMENTS|DEFVAL|REFERENCE|REVISION|::=)|\Z)",
        re.S,
    )
    m = pattern.search(body)
    if not m:
        return ""
    return _unescape_description(m.group(1))


def _extract_syntax(body: str) -> str:
    pattern = re.compile(
        r"\bSYNTAX\s+(.*?)(?=\n\s*(?:MAX-ACCESS|ACCESS|STATUS|DESCRIPTION|UNITS|"
        r"INDEX|AUGMENTS|DEFVAL|REFERENCE|::=)|\Z)",
        re.S,
    )
    m = pattern.search(body)
    if not m:
        return ""
    return " ".join(m.group(1).split())


def _parse_oid_expr(expr: str) -> tuple[str | None, str]:
    """Interpreta expressao entre chaves de '::= { ... }'.

    Retorna (parent_name, subid_str) ou (None, oid_numerico_completo).
    """
    tokens = [t.strip() for t in re.split(r"[\s,]+", expr.strip()) if t.strip()]
    if not tokens:
        return None, ""
    # Caso: iso(1) org(3) dod(6) internet(1) ...
    numbered = re.findall(r"([A-Za-z][\w-]*)\s*\(\s*(\d+)\s*\)", expr)
    if numbered and len(numbered) == len(tokens):
        return None, ".".join(num for _, num in numbered)
    # Caso: parent(1) ou parent 1
    m = re.match(r"^([A-Za-z][\w-]*)(?:\s*\(\s*(\d+)\s*\))?\s+(\d+)$", expr.strip())
    if m:
        return m.group(1), m.group(3)
    m = re.match(r"^([A-Za-z][\w-]*)\s*\(\s*(\d+)\s*\)$", expr.strip())
    if m:
        return m.group(1), m.group(2)
    # Caso numerico puro: 1 3 6 1
    if all(re.fullmatch(r"\d+", t) for t in tokens):
        return None, ".".join(tokens)
    # Caso: parent subid onde subid pode ser simbolo (raro)
    if len(tokens) == 2 and re.fullmatch(r"\d+", tokens[1]):
        return tokens[0], tokens[1]
    return None, ""


class _SymbolTable:
    def __init__(self, module: str = "") -> None:
        self.module = module
        self.symbols: dict[str, tuple[str | None, str]] = {}
        self.cache: dict[str, str | None] = {}
        for name, oid in BUILTIN_SYMBOLS.items():
            self.symbols[name] = (None, oid)
        for entry in builtin_mib_entries():
            if entry.name and entry.oid and entry.name not in self.symbols:
                self.symbols[entry.name] = (None, entry.oid)

    def add(self, name: str, parent: str | None, subid: str) -> None:
        self.symbols[name] = (parent, subid)
        self.cache.pop(name, None)

    def resolve(self, name: str, _stack: set[str] | None = None) -> str | None:
        if name in self.cache:
            return self.cache[name]
        if name not in self.symbols:
            return None
        stack = _stack or set()
        if name in stack:
            return None
        stack.add(name)
        parent, subid = self.symbols[name]
        if parent is None:
            result = subid or None
        else:
            parent_oid = self.resolve(parent, stack)
            if parent_oid is None:
                result = None
            elif subid:
                result = f"{parent_oid}.{subid}"
            else:
                result = parent_oid
        stack.discard(name)
        self.cache[name] = result
        return result


def parse_mib_text(text: str, module_hint: str = "") -> list[MibEntry]:
    """Converte texto de MIB ASN.1 em lista de MibEntry."""
    cleaned = _strip_comments(text or "")
    if not cleaned.strip():
        return []

    modules: list[tuple[str, str]] = []
    mod_re = re.compile(
        r"([A-Za-z][\w-]*)\s+DEFINITIONS\s*(?:AUTOMATIC\s+TAGS\s*)?::=\s*BEGIN(.*?)END",
        re.S,
    )
    for m in mod_re.finditer(cleaned):
        modules.append((m.group(1), m.group(2)))
    if not modules:
        modules.append((module_hint or "CUSTOM-MIB", cleaned))

    all_entries: list[MibEntry] = []
    for module_name, body in modules:
        table = _SymbolTable(module_name)
        entries: list[MibEntry] = []

        # MODULE-IDENTITY
        for m in re.finditer(
            r"^[ \t]*([A-Za-z][\w-]*)[ \t]+MODULE-IDENTITY\b(.*?)::=\s*\{([^}]+)\}",
            body,
            re.S | re.M,
        ):
            name, block, oid_expr = m.group(1), m.group(2), m.group(3)
            parent, subid = _parse_oid_expr(oid_expr)
            table.add(name, parent, subid)
            entries.append(
                MibEntry(
                    module=module_name,
                    name=name,
                    oid="",
                    syntax="MODULE-IDENTITY",
                    max_access="not-accessible",
                    status="current",
                    description=_extract_description(block),
                    extra={"kind": "module-identity", "_parent": parent, "_subid": subid},
                )
            )

        # OBJECT-IDENTITY
        for m in re.finditer(
            r"^[ \t]*([A-Za-z][\w-]*)[ \t]+OBJECT-IDENTITY\b(.*?)::=\s*\{([^}]+)\}",
            body,
            re.S | re.M,
        ):
            name, block, oid_expr = m.group(1), m.group(2), m.group(3)
            parent, subid = _parse_oid_expr(oid_expr)
            table.add(name, parent, subid)
            entries.append(
                MibEntry(
                    module=module_name,
                    name=name,
                    oid="",
                    syntax="OBJECT-IDENTITY",
                    max_access="not-accessible",
                    status=_extract_field(block, ("STATUS",)) or "current",
                    description=_extract_description(block),
                    extra={"kind": "object-identity", "_parent": parent, "_subid": subid},
                )
            )

        # OBJECT IDENTIFIER
        for m in re.finditer(
            r"^[ \t]*([A-Za-z][\w-]*)[ \t]+OBJECT[ \t]+IDENTIFIER[ \t]*::=\s*\{([^}]+)\}",
            body,
            re.S | re.M,
        ):
            name, oid_expr = m.group(1), m.group(2)
            parent, subid = _parse_oid_expr(oid_expr)
            table.add(name, parent, subid)
            entries.append(
                MibEntry(
                    module=module_name,
                    name=name,
                    oid="",
                    syntax="OBJECT IDENTIFIER",
                    max_access="not-accessible",
                    status="current",
                    description="",
                    extra={"kind": "oid-node", "_parent": parent, "_subid": subid},
                )
            )

        # OBJECT-TYPE
        for m in re.finditer(
            r"^[ \t]*([A-Za-z][\w-]*)[ \t]+OBJECT-TYPE\b(.*?)::=\s*\{([^}]+)\}",
            body,
            re.S | re.M,
        ):
            name, block, oid_expr = m.group(1), m.group(2), m.group(3)
            parent, subid = _parse_oid_expr(oid_expr)
            table.add(name, parent, subid)
            syntax = _extract_syntax(block)
            access = _extract_field(block, ("MAX-ACCESS", "ACCESS"))
            status = _extract_field(block, ("STATUS",)) or "current"
            units = _extract_field(block, ("UNITS",)).strip().strip('"')
            descr = _extract_description(block)
            index = _extract_field(block, ("INDEX", "AUGMENTS"))
            entries.append(
                MibEntry(
                    module=module_name,
                    name=name,
                    oid="",
                    syntax=syntax,
                    max_access=access,
                    status=status,
                    description=descr,
                    unit=units,
                    extra={
                        "kind": "object-type",
                        "index": index,
                        "_parent": parent,
                        "_subid": subid,
                    },
                )
            )

        # NOTIFICATION-TYPE / TRAP-TYPE
        for m in re.finditer(
            r"^[ \t]*([A-Za-z][\w-]*)[ \t]+(NOTIFICATION-TYPE|TRAP-TYPE)\b(.*?)::=\s*\{([^}]+)\}",
            body,
            re.S | re.M,
        ):
            name, kind, block, oid_expr = m.group(1), m.group(2), m.group(3), m.group(4)
            parent, subid = _parse_oid_expr(oid_expr)
            table.add(name, parent, subid)
            entries.append(
                MibEntry(
                    module=module_name,
                    name=name,
                    oid="",
                    syntax=kind,
                    max_access="not-accessible",
                    status=_extract_field(block, ("STATUS",)) or "current",
                    description=_extract_description(block),
                    extra={"kind": kind.lower(), "_parent": parent, "_subid": subid},
                )
            )

        # Resolve OIDs
        for entry in entries:
            extra = entry.extra
            parent = extra.pop("_parent", None)
            subid = extra.pop("_subid", "")
            if parent is None:
                entry.oid = subid or ""
            else:
                parent_oid = table.resolve(parent)
                if parent_oid is not None:
                    entry.oid = f"{parent_oid}.{subid}" if subid else parent_oid
                else:
                    entry.oid = ""
                    extra["unresolved_parent"] = parent
                    extra["subid"] = subid
        all_entries.extend(entries)
    return all_entries


def parse_mib_file(path: Path | str) -> list[MibEntry]:
    file_path = Path(path)
    text = file_path.read_text(encoding="utf-8", errors="replace")
    entries = parse_mib_text(text, module_hint=file_path.stem.upper())
    for entry in entries:
        if not entry.source:
            entry.source = f"file:{file_path.name}"
    return entries


def resolve_oid_symbol(symbol: str, extra_symbols: dict[str, str] | None = None) -> str | None:
    table = _SymbolTable()
    for name, oid in (extra_symbols or {}).items():
        table.symbols[name] = (None, oid)
    return table.resolve(symbol)
