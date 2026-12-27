"""Persistencia local em SQLite (WAL) para portais, paginas, elementos, workflows, regras, historico e auditoria."""
from __future__ import annotations

import json
import sqlite3
import threading
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional

JSON_FIELDS = {
    "permissions", "metadata", "headings", "links", "buttons", "inputs", "forms", "tables",
    "navs", "dialogs", "api_hints", "selector", "steps", "condition", "action", "before",
    "after", "params", "result", "expected", "signals",
    "elements_catalog", "frames", "shadow_hosts", "network", "console", "tabs", "menus",
    "media", "custom_elements", "landmarks", "scroll_containers", "pagination", "validation",
    "cookies_banner", "alerts", "route_hints", "element_counts", "dom_counts", "details",
}

PAGE_LIST_FIELDS = {
    "headings", "links", "buttons", "inputs", "forms", "tables", "navs", "dialogs", "api_hints",
    "elements_catalog", "frames", "shadow_hosts", "tabs", "menus", "media", "custom_elements",
    "landmarks", "scroll_containers", "pagination", "validation", "cookies_banner", "alerts",
    "route_hints",
}

PAGE_EXTRA_COLUMNS = [
    ("elements_catalog", "TEXT DEFAULT '[]'"),
    ("frames", "TEXT DEFAULT '[]'"),
    ("shadow_hosts", "TEXT DEFAULT '[]'"),
    ("network", "TEXT DEFAULT '{}'"),
    ("console", "TEXT DEFAULT '{}'"),
    ("tabs", "TEXT DEFAULT '[]'"),
    ("menus", "TEXT DEFAULT '[]'"),
    ("media", "TEXT DEFAULT '[]'"),
    ("custom_elements", "TEXT DEFAULT '[]'"),
    ("landmarks", "TEXT DEFAULT '[]'"),
    ("scroll_containers", "TEXT DEFAULT '[]'"),
    ("pagination", "TEXT DEFAULT '[]'"),
    ("validation", "TEXT DEFAULT '[]'"),
    ("cookies_banner", "TEXT DEFAULT '[]'"),
    ("alerts", "TEXT DEFAULT '[]'"),
    ("route_hints", "TEXT DEFAULT '[]'"),
    ("element_counts", "TEXT DEFAULT '{}'"),
    ("dom_counts", "TEXT DEFAULT '{}'"),
]


def _dumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, default=str)


def _loads(value: Any, default: Any = None) -> Any:
    if value is None or value == "":
        return default
    if isinstance(value, (dict, list)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return default


def _row_dict(row: Optional[sqlite3.Row]) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    out: Dict[str, Any] = {}
    list_fields = {
        "headings", "links", "buttons", "inputs", "forms", "tables", "navs", "dialogs", "api_hints",
        "steps", "signals", "elements_catalog", "frames", "shadow_hosts", "tabs", "menus", "media",
        "custom_elements", "landmarks", "scroll_containers", "pagination", "validation",
        "cookies_banner", "alerts", "route_hints",
    }
    for key in row.keys():
        value = row[key]
        if key in JSON_FIELDS and isinstance(value, str):
            stripped = value.strip()
            if stripped[:1] in "{[":
                out[key] = _loads(value, [] if key in list_fields else {})
            else:
                out[key] = value
        else:
            out[key] = value
    return out


SCHEMA = """
CREATE TABLE IF NOT EXISTS portals (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT UNIQUE NOT NULL,
    url TEXT NOT NULL,
    kind TEXT DEFAULT 'auto',
    description TEXT DEFAULT '',
    allow_self_signed INTEGER DEFAULT 0,
    permissions TEXT DEFAULT '{}',
    status TEXT DEFAULT 'registered',
    confidence REAL DEFAULT 0.0,
    created_at TEXT,
    updated_at TEXT,
    last_discovered_at TEXT,
    last_verified_at TEXT,
    metadata TEXT DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS pages (
    id TEXT PRIMARY KEY,
    portal_id TEXT NOT NULL,
    url TEXT NOT NULL,
    path TEXT DEFAULT '/',
    title TEXT DEFAULT '',
    status_code INTEGER DEFAULT 0,
    depth INTEGER DEFAULT 0,
    page_type TEXT DEFAULT 'content',
    summary TEXT DEFAULT '',
    content_text TEXT DEFAULT '',
    headings TEXT DEFAULT '[]',
    links TEXT DEFAULT '[]',
    buttons TEXT DEFAULT '[]',
    inputs TEXT DEFAULT '[]',
    forms TEXT DEFAULT '[]',
    tables TEXT DEFAULT '[]',
    navs TEXT DEFAULT '[]',
    dialogs TEXT DEFAULT '[]',
    api_hints TEXT DEFAULT '[]',
    elements_catalog TEXT DEFAULT '[]',
    frames TEXT DEFAULT '[]',
    shadow_hosts TEXT DEFAULT '[]',
    network TEXT DEFAULT '{}',
    console TEXT DEFAULT '{}',
    tabs TEXT DEFAULT '[]',
    menus TEXT DEFAULT '[]',
    media TEXT DEFAULT '[]',
    custom_elements TEXT DEFAULT '[]',
    landmarks TEXT DEFAULT '[]',
    scroll_containers TEXT DEFAULT '[]',
    pagination TEXT DEFAULT '[]',
    validation TEXT DEFAULT '[]',
    cookies_banner TEXT DEFAULT '[]',
    alerts TEXT DEFAULT '[]',
    route_hints TEXT DEFAULT '[]',
    element_counts TEXT DEFAULT '{}',
    dom_counts TEXT DEFAULT '{}',
    screenshot_path TEXT DEFAULT '',
    aria_snapshot TEXT DEFAULT '',
    content_hash TEXT DEFAULT '',
    discovered_at TEXT,
    updated_at TEXT,
    last_verified_at TEXT,
    confidence REAL DEFAULT 0.0,
    metadata TEXT DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_pages_portal ON pages(portal_id);
CREATE TABLE IF NOT EXISTS elements (
    id TEXT PRIMARY KEY,
    portal_id TEXT NOT NULL,
    page_id TEXT DEFAULT '',
    url TEXT DEFAULT '',
    kind TEXT DEFAULT 'button',
    name TEXT DEFAULT '',
    role TEXT DEFAULT '',
    selector TEXT DEFAULT '{}',
    purpose TEXT DEFAULT '',
    risk TEXT DEFAULT 'interact',
    confidence REAL DEFAULT 0.0,
    visible INTEGER DEFAULT 1,
    success_count INTEGER DEFAULT 0,
    failure_count INTEGER DEFAULT 0,
    created_at TEXT,
    updated_at TEXT,
    last_verified_at TEXT,
    metadata TEXT DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_elements_portal ON elements(portal_id);
CREATE INDEX IF NOT EXISTS idx_elements_page ON elements(page_id);
CREATE TABLE IF NOT EXISTS workflows (
    id TEXT PRIMARY KEY,
    portal_id TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT DEFAULT '',
    goal TEXT DEFAULT '',
    steps TEXT DEFAULT '[]',
    risk TEXT DEFAULT 'read',
    confidence REAL DEFAULT 0.0,
    status TEXT DEFAULT 'draft',
    created_at TEXT,
    updated_at TEXT,
    metadata TEXT DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_workflows_portal ON workflows(portal_id);
CREATE TABLE IF NOT EXISTS rules (
    id TEXT PRIMARY KEY,
    portal_id TEXT NOT NULL,
    kind TEXT DEFAULT 'general',
    description TEXT DEFAULT '',
    condition TEXT DEFAULT '{}',
    action TEXT DEFAULT '{}',
    confidence REAL DEFAULT 0.0,
    source TEXT DEFAULT 'heuristic',
    created_at TEXT,
    updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_rules_portal ON rules(portal_id);
CREATE TABLE IF NOT EXISTS history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    portal_id TEXT NOT NULL,
    entity_type TEXT DEFAULT '',
    entity_id TEXT DEFAULT '',
    action TEXT DEFAULT '',
    summary TEXT DEFAULT '',
    before TEXT DEFAULT '{}',
    after TEXT DEFAULT '{}',
    model_used TEXT DEFAULT '',
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_history_portal ON history(portal_id);
CREATE TABLE IF NOT EXISTS executions (
    id TEXT PRIMARY KEY,
    portal_id TEXT NOT NULL,
    request TEXT DEFAULT '',
    action TEXT DEFAULT '',
    params TEXT DEFAULT '{}',
    status TEXT DEFAULT '',
    risk TEXT DEFAULT 'read',
    confirmed INTEGER DEFAULT 0,
    result TEXT DEFAULT '{}',
    error TEXT DEFAULT '',
    started_at TEXT,
    finished_at TEXT,
    duration_ms INTEGER DEFAULT 0,
    model_used TEXT DEFAULT '',
    via TEXT DEFAULT 'api'
);
CREATE INDEX IF NOT EXISTS idx_executions_portal ON executions(portal_id);
CREATE TABLE IF NOT EXISTS tests (
    id TEXT PRIMARY KEY,
    portal_id TEXT NOT NULL,
    page_id TEXT DEFAULT '',
    name TEXT DEFAULT '',
    expected TEXT DEFAULT '{}',
    result TEXT DEFAULT '{}',
    passed INTEGER DEFAULT 0,
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_tests_portal ON tests(portal_id);
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT DEFAULT '',
    updated_at TEXT
);
CREATE TABLE IF NOT EXISTS knowledge_versions (
    id TEXT PRIMARY KEY,
    portal_id TEXT NOT NULL,
    version TEXT DEFAULT '',
    snapshot_path TEXT DEFAULT '',
    checksum TEXT DEFAULT '',
    summary TEXT DEFAULT '{}',
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_versions_portal ON knowledge_versions(portal_id);
CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    portal_id TEXT DEFAULT '',
    action TEXT DEFAULT '',
    risk TEXT DEFAULT '',
    allowed INTEGER DEFAULT 1,
    confirmed INTEGER DEFAULT 0,
    ok INTEGER DEFAULT 1,
    detail TEXT DEFAULT '',
    actor TEXT DEFAULT 'agent',
    created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_portal ON audit_logs(portal_id);
CREATE TABLE IF NOT EXISTS auth_challenges (
    id TEXT PRIMARY KEY,
    portal_id TEXT NOT NULL,
    kind TEXT DEFAULT 'mfa',
    status TEXT DEFAULT 'pending',
    message TEXT DEFAULT '',
    url TEXT DEFAULT '',
    details TEXT DEFAULT '{}',
    requested_by TEXT DEFAULT 'portal_engine',
    resolved_by TEXT DEFAULT '',
    resolution_note TEXT DEFAULT '',
    attempts INTEGER DEFAULT 0,
    last_error TEXT DEFAULT '',
    created_at TEXT,
    updated_at TEXT,
    expires_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_auth_challenges_portal ON auth_challenges(portal_id);
CREATE INDEX IF NOT EXISTS idx_auth_challenges_status ON auth_challenges(status);
CREATE TABLE IF NOT EXISTS media_streams (
    id TEXT PRIMARY KEY,
    title TEXT DEFAULT '',
    source_type TEXT DEFAULT 'url',
    url TEXT DEFAULT '',
    portal_id TEXT DEFAULT '',
    mime TEXT DEFAULT '',
    size INTEGER DEFAULT 0,
    file_path TEXT DEFAULT '',
    marker TEXT DEFAULT '',
    drm INTEGER DEFAULT 0,
    metadata TEXT DEFAULT '{}',
    created_at TEXT,
    updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_media_streams_portal ON media_streams(portal_id);
"""


class Database:
    def __init__(self, path: Path | str):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(str(self.path), check_same_thread=False, timeout=30)
        self._conn.row_factory = sqlite3.Row
        with self._lock:
            self._conn.execute("PRAGMA journal_mode=WAL")
            self._conn.execute("PRAGMA foreign_keys=ON")
            self._conn.executescript(SCHEMA)
            self._migrate()
            self._conn.commit()

    def _migrate(self) -> None:
        try:
            cols = {row[1] for row in self._conn.execute("PRAGMA table_info(pages)").fetchall()}
            for name, definition in PAGE_EXTRA_COLUMNS:
                if name not in cols:
                    self._conn.execute(f"ALTER TABLE pages ADD COLUMN {name} {definition}")
        except Exception:
            pass

    def close(self) -> None:
        with self._lock:
            try:
                self._conn.close()
            except Exception:
                pass

    def execute(self, sql: str, params: Iterable[Any] = ()) -> int:
        with self._lock:
            cur = self._conn.execute(sql, tuple(params))
            self._conn.commit()
            return cur.lastrowid

    def query(self, sql: str, params: Iterable[Any] = ()) -> List[Dict[str, Any]]:
        with self._lock:
            cur = self._conn.execute(sql, tuple(params))
            return [_row_dict(r) for r in cur.fetchall()]

    def query_one(self, sql: str, params: Iterable[Any] = ()) -> Optional[Dict[str, Any]]:
        with self._lock:
            cur = self._conn.execute(sql, tuple(params))
            return _row_dict(cur.fetchone())

    # -- portais ----------------------------------------------------------
    def upsert_portal(self, data: Dict[str, Any]) -> Dict[str, Any]:
        fields = [
            "id", "name", "slug", "url", "kind", "description", "allow_self_signed",
            "permissions", "status", "confidence", "created_at", "updated_at",
            "last_discovered_at", "last_verified_at", "metadata",
        ]
        values = []
        for key in fields:
            value = data.get(key)
            if key in JSON_FIELDS and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            if key == "allow_self_signed":
                value = 1 if value else 0
            values.append(value)
        placeholders = ",".join("?" for _ in fields)
        updates = ",".join(f"{k}=excluded.{k}" for k in fields if k != "id")
        self.execute(
            f"INSERT INTO portals ({','.join(fields)}) VALUES ({placeholders}) ON CONFLICT(id) DO UPDATE SET {updates}",
            values,
        )
        return self.get_portal(data["id"]) or {}

    def get_portal(self, portal_id: str) -> Optional[Dict[str, Any]]:
        return self.query_one("SELECT * FROM portals WHERE id=?", (portal_id,))

    def get_portal_by_slug(self, slug: str) -> Optional[Dict[str, Any]]:
        return self.query_one("SELECT * FROM portals WHERE slug=?", (slug,))

    def list_portals(self) -> List[Dict[str, Any]]:
        return self.query("SELECT * FROM portals ORDER BY id")

    def update_portal(self, portal_id: str, **fields: Any) -> Optional[Dict[str, Any]]:
        if not fields:
            return self.get_portal(portal_id)
        allowed = {
            "name", "slug", "url", "kind", "description", "allow_self_signed", "permissions",
            "status", "confidence", "updated_at", "last_discovered_at", "last_verified_at", "metadata",
        }
        sets, values = [], []
        for key, value in fields.items():
            if key not in allowed:
                continue
            if key in JSON_FIELDS and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            if key == "allow_self_signed":
                value = 1 if value else 0
            sets.append(f"{key}=?")
            values.append(value)
        if not sets:
            return self.get_portal(portal_id)
        values.append(portal_id)
        self.execute(f"UPDATE portals SET {','.join(sets)} WHERE id=?", values)
        return self.get_portal(portal_id)

    def delete_portal(self, portal_id: str) -> bool:
        with self._lock:
            self.execute("DELETE FROM portals WHERE id=?", (portal_id,))
            return True

    # -- paginas ----------------------------------------------------------
    def upsert_page(self, data: Dict[str, Any]) -> Dict[str, Any]:
        fields = [
            "id", "portal_id", "url", "path", "title", "status_code", "depth", "page_type",
            "summary", "content_text", "headings", "links", "buttons", "inputs", "forms",
            "tables", "navs", "dialogs", "api_hints", "elements_catalog", "frames", "shadow_hosts",
            "network", "console", "tabs", "menus", "media", "custom_elements", "landmarks",
            "scroll_containers", "pagination", "validation", "cookies_banner", "alerts",
            "route_hints", "element_counts", "dom_counts", "screenshot_path", "aria_snapshot",
            "content_hash", "discovered_at", "updated_at", "last_verified_at", "confidence", "metadata",
        ]
        values = []
        for key in fields:
            value = data.get(key)
            if key in JSON_FIELDS and not isinstance(value, str):
                value = _dumps(value if value is not None else ([] if key in PAGE_LIST_FIELDS else {}))
            values.append(value)
        placeholders = ",".join("?" for _ in fields)
        updates = ",".join(f"{k}=excluded.{k}" for k in fields if k != "id")
        self.execute(
            f"INSERT INTO pages ({','.join(fields)}) VALUES ({placeholders}) ON CONFLICT(id) DO UPDATE SET {updates}",
            values,
        )
        return self.get_page(data["id"]) or {}

    def get_page(self, page_id: str) -> Optional[Dict[str, Any]]:
        return self.query_one("SELECT * FROM pages WHERE id=?", (page_id,))

    def get_page_by_url(self, portal_id: str, url: str) -> Optional[Dict[str, Any]]:
        return self.query_one("SELECT * FROM pages WHERE portal_id=? AND url=?", (portal_id, url))

    def list_pages(self, portal_id: str) -> List[Dict[str, Any]]:
        return self.query("SELECT * FROM pages WHERE portal_id=? ORDER BY depth, url", (portal_id,))

    def update_page(self, page_id: str, **fields: Any) -> Optional[Dict[str, Any]]:
        allowed = {
            "url", "path", "title", "status_code", "depth", "page_type", "summary", "content_text",
            "headings", "links", "buttons", "inputs", "forms", "tables", "navs", "dialogs",
            "api_hints", "elements_catalog", "frames", "shadow_hosts", "network", "console", "tabs",
            "menus", "media", "custom_elements", "landmarks", "scroll_containers", "pagination",
            "validation", "cookies_banner", "alerts", "route_hints", "element_counts", "dom_counts",
            "screenshot_path", "aria_snapshot", "content_hash", "discovered_at",
            "updated_at", "last_verified_at", "confidence", "metadata",
        }
        sets, values = [], []
        for key, value in fields.items():
            if key not in allowed:
                continue
            if key in JSON_FIELDS and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            sets.append(f"{key}=?")
            values.append(value)
        if not sets:
            return self.get_page(page_id)
        values.append(page_id)
        self.execute(f"UPDATE pages SET {','.join(sets)} WHERE id=?", values)
        return self.get_page(page_id)

    def delete_pages(self, portal_id: str) -> None:
        self.execute("DELETE FROM pages WHERE portal_id=?", (portal_id,))

    # -- elementos --------------------------------------------------------
    def upsert_element(self, data: Dict[str, Any]) -> Dict[str, Any]:
        fields = [
            "id", "portal_id", "page_id", "url", "kind", "name", "role", "selector", "purpose",
            "risk", "confidence", "visible", "success_count", "failure_count", "created_at",
            "updated_at", "last_verified_at", "metadata",
        ]
        values = []
        for key in fields:
            value = data.get(key)
            if key in JSON_FIELDS and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            if key == "visible":
                value = 1 if value else 0
            values.append(value)
        placeholders = ",".join("?" for _ in fields)
        updates = ",".join(f"{k}=excluded.{k}" for k in fields if k != "id")
        self.execute(
            f"INSERT INTO elements ({','.join(fields)}) VALUES ({placeholders}) ON CONFLICT(id) DO UPDATE SET {updates}",
            values,
        )
        return self.get_element(data["id"]) or {}

    def get_element(self, element_id: str) -> Optional[Dict[str, Any]]:
        return self.query_one("SELECT * FROM elements WHERE id=?", (element_id,))

    def list_elements(self, portal_id: str, page_id: Optional[str] = None, kind: Optional[str] = None) -> List[Dict[str, Any]]:
        sql = "SELECT * FROM elements WHERE portal_id=?"
        params: List[Any] = [portal_id]
        if page_id:
            sql += " AND page_id=?"
            params.append(page_id)
        if kind:
            sql += " AND kind=?"
            params.append(kind)
        sql += " ORDER BY page_id, kind, name"
        return self.query(sql, params)

    def update_element(self, element_id: str, **fields: Any) -> Optional[Dict[str, Any]]:
        allowed = {
            "page_id", "url", "kind", "name", "role", "selector", "purpose", "risk", "confidence",
            "visible", "success_count", "failure_count", "updated_at", "last_verified_at", "metadata",
        }
        sets, values = [], []
        for key, value in fields.items():
            if key not in allowed:
                continue
            if key in JSON_FIELDS and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            if key == "visible":
                value = 1 if value else 0
            sets.append(f"{key}=?")
            values.append(value)
        if not sets:
            return self.get_element(element_id)
        values.append(element_id)
        self.execute(f"UPDATE elements SET {','.join(sets)} WHERE id=?", values)
        return self.get_element(element_id)

    def delete_elements(self, portal_id: str) -> None:
        self.execute("DELETE FROM elements WHERE portal_id=?", (portal_id,))

    # -- workflows --------------------------------------------------------
    def upsert_workflow(self, data: Dict[str, Any]) -> Dict[str, Any]:
        fields = [
            "id", "portal_id", "name", "description", "goal", "steps", "risk", "confidence",
            "status", "created_at", "updated_at", "metadata",
        ]
        values = []
        for key in fields:
            value = data.get(key)
            if key in JSON_FIELDS and not isinstance(value, str):
                value = _dumps(value if value is not None else ([] if key == "steps" else {}))
            values.append(value)
        placeholders = ",".join("?" for _ in fields)
        updates = ",".join(f"{k}=excluded.{k}" for k in fields if k != "id")
        self.execute(
            f"INSERT INTO workflows ({','.join(fields)}) VALUES ({placeholders}) ON CONFLICT(id) DO UPDATE SET {updates}",
            values,
        )
        return self.get_workflow(data["id"]) or {}

    def get_workflow(self, workflow_id: str) -> Optional[Dict[str, Any]]:
        return self.query_one("SELECT * FROM workflows WHERE id=?", (workflow_id,))

    def list_workflows(self, portal_id: str) -> List[Dict[str, Any]]:
        return self.query("SELECT * FROM workflows WHERE portal_id=? ORDER BY name", (portal_id,))

    def find_workflow(self, portal_id: str, name_or_id: str) -> Optional[Dict[str, Any]]:
        row = self.get_workflow(name_or_id)
        if row and row.get("portal_id") == portal_id:
            return row
        rows = self.query("SELECT * FROM workflows WHERE portal_id=? AND (lower(name)=lower(?) OR lower(id)=lower(?))", (portal_id, name_or_id, name_or_id))
        if rows:
            return rows[0]
        rows = self.query("SELECT * FROM workflows WHERE portal_id=? AND lower(name) LIKE lower(?)", (portal_id, f"%{name_or_id}%"))
        return rows[0] if rows else None

    def update_workflow(self, workflow_id: str, **fields: Any) -> Optional[Dict[str, Any]]:
        allowed = {"name", "description", "goal", "steps", "risk", "confidence", "status", "updated_at", "metadata"}
        sets, values = [], []
        for key, value in fields.items():
            if key not in allowed:
                continue
            if key in JSON_FIELDS and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            sets.append(f"{key}=?")
            values.append(value)
        if not sets:
            return self.get_workflow(workflow_id)
        values.append(workflow_id)
        self.execute(f"UPDATE workflows SET {','.join(sets)} WHERE id=?", values)
        return self.get_workflow(workflow_id)

    def delete_workflows(self, portal_id: str) -> None:
        self.execute("DELETE FROM workflows WHERE portal_id=?", (portal_id,))

    # -- regras -----------------------------------------------------------
    def upsert_rule(self, data: Dict[str, Any]) -> Dict[str, Any]:
        fields = ["id", "portal_id", "kind", "description", "condition", "action", "confidence", "source", "created_at", "updated_at"]
        values = []
        for key in fields:
            value = data.get(key)
            if key in JSON_FIELDS and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            values.append(value)
        placeholders = ",".join("?" for _ in fields)
        updates = ",".join(f"{k}=excluded.{k}" for k in fields if k != "id")
        self.execute(
            f"INSERT INTO rules ({','.join(fields)}) VALUES ({placeholders}) ON CONFLICT(id) DO UPDATE SET {updates}",
            values,
        )
        return self.query_one("SELECT * FROM rules WHERE id=?", (data["id"],)) or {}

    def list_rules(self, portal_id: str) -> List[Dict[str, Any]]:
        return self.query("SELECT * FROM rules WHERE portal_id=? ORDER BY kind, id", (portal_id,))

    def portal_counts(self, portal_id: str) -> Dict[str, int]:
        """Contagens leves por portal (evita carregar milhares de linhas no /portals)."""
        out: Dict[str, int] = {}
        for key, table in (
            ("pages", "pages"),
            ("elements", "elements"),
            ("workflows", "workflows"),
            ("rules", "rules"),
        ):
            row = self.query_one(f"SELECT COUNT(*) AS n FROM {table} WHERE portal_id=?", (portal_id,))
            out[key] = int((row or {}).get("n") or 0)
        return out

    def delete_rules(self, portal_id: str) -> None:
        self.execute("DELETE FROM rules WHERE portal_id=?", (portal_id,))

    # -- historico --------------------------------------------------------
    def add_history(
        self,
        portal_id: str,
        entity_type: str,
        entity_id: str,
        action: str,
        summary: str = "",
        before: Any = None,
        after: Any = None,
        model_used: str = "",
        created_at: Optional[str] = None,
    ) -> int:
        return self.execute(
            "INSERT INTO history (portal_id, entity_type, entity_id, action, summary, before, after, model_used, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
            (portal_id, entity_type, entity_id, action, summary, _dumps(before or {}), _dumps(after or {}), model_used, created_at),
        )

    def list_history(self, portal_id: str, limit: int = 100) -> List[Dict[str, Any]]:
        return self.query("SELECT * FROM history WHERE portal_id=? ORDER BY id DESC LIMIT ?", (portal_id, int(limit)))

    # -- execucoes --------------------------------------------------------
    def add_execution(self, data: Dict[str, Any]) -> Dict[str, Any]:
        fields = [
            "id", "portal_id", "request", "action", "params", "status", "risk", "confirmed",
            "result", "error", "started_at", "finished_at", "duration_ms", "model_used", "via",
        ]
        values = []
        for key in fields:
            value = data.get(key)
            if key in JSON_FIELDS and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            if key == "confirmed":
                value = 1 if value else 0
            values.append(value)
        placeholders = ",".join("?" for _ in fields)
        updates = ",".join(f"{k}=excluded.{k}" for k in fields if k != "id")
        self.execute(
            f"INSERT INTO executions ({','.join(fields)}) VALUES ({placeholders}) ON CONFLICT(id) DO UPDATE SET {updates}",
            values,
        )
        return self.get_execution(data["id"]) or {}

    def get_execution(self, execution_id: str) -> Optional[Dict[str, Any]]:
        return self.query_one("SELECT * FROM executions WHERE id=?", (execution_id,))

    def list_executions(self, portal_id: Optional[str] = None, limit: int = 50) -> List[Dict[str, Any]]:
        if portal_id:
            return self.query("SELECT * FROM executions WHERE portal_id=? ORDER BY started_at DESC LIMIT ?", (portal_id, int(limit)))
        return self.query("SELECT * FROM executions ORDER BY started_at DESC LIMIT ?", (int(limit),))

    # -- testes -----------------------------------------------------------
    def add_test(self, data: Dict[str, Any]) -> Dict[str, Any]:
        fields = ["id", "portal_id", "page_id", "name", "expected", "result", "passed", "created_at"]
        values = []
        for key in fields:
            value = data.get(key)
            if key in JSON_FIELDS and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            if key == "passed":
                value = 1 if value else 0
            values.append(value)
        placeholders = ",".join("?" for _ in fields)
        updates = ",".join(f"{k}=excluded.{k}" for k in fields if k != "id")
        self.execute(
            f"INSERT INTO tests ({','.join(fields)}) VALUES ({placeholders}) ON CONFLICT(id) DO UPDATE SET {updates}",
            values,
        )
        return self.query_one("SELECT * FROM tests WHERE id=?", (data["id"],)) or {}

    def list_tests(self, portal_id: str) -> List[Dict[str, Any]]:
        return self.query("SELECT * FROM tests WHERE portal_id=? ORDER BY created_at DESC", (portal_id,))

    # -- settings ---------------------------------------------------------
    def get_setting(self, key: str, default: Any = None) -> Any:
        row = self.query_one("SELECT value FROM settings WHERE key=?", (key,))
        if not row:
            return default
        return _loads(row["value"], row["value"])

    def set_setting(self, key: str, value: Any, updated_at: Optional[str] = None) -> None:
        raw = value if isinstance(value, str) else _dumps(value)
        self.execute(
            "INSERT INTO settings (key, value, updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
            (key, raw, updated_at),
        )

    # -- versoes ----------------------------------------------------------
    def add_version(self, data: Dict[str, Any]) -> Dict[str, Any]:
        fields = ["id", "portal_id", "version", "snapshot_path", "checksum", "summary", "created_at"]
        values = []
        for key in fields:
            value = data.get(key)
            if key in JSON_FIELDS and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            if key == "summary" and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            values.append(value)
        self.execute(
            f"INSERT INTO knowledge_versions ({','.join(fields)}) VALUES ({','.join('?' for _ in fields)})",
            values,
        )
        return self.query_one("SELECT * FROM knowledge_versions WHERE id=?", (data["id"],)) or {}

    def list_versions(self, portal_id: str, limit: int = 50) -> List[Dict[str, Any]]:
        rows = self.query("SELECT * FROM knowledge_versions WHERE portal_id=? ORDER BY created_at DESC LIMIT ?", (portal_id, int(limit)))
        for row in rows:
            if isinstance(row.get("summary"), str):
                row["summary"] = _loads(row["summary"], {})
        return rows

    # -- auditoria --------------------------------------------------------
    def add_audit(
        self,
        portal_id: str,
        action: str,
        risk: str,
        allowed: bool,
        confirmed: bool,
        ok: bool,
        detail: str,
        actor: str,
        created_at: str,
    ) -> int:
        return self.execute(
            "INSERT INTO audit_logs (portal_id, action, risk, allowed, confirmed, ok, detail, actor, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
            (portal_id, action, risk, 1 if allowed else 0, 1 if confirmed else 0, 1 if ok else 0, detail, actor, created_at),
        )

    def list_audit(self, portal_id: Optional[str] = None, limit: int = 50) -> List[Dict[str, Any]]:
        if portal_id:
            return self.query("SELECT * FROM audit_logs WHERE portal_id=? ORDER BY id DESC LIMIT ?", (portal_id, int(limit)))
        return self.query("SELECT * FROM audit_logs ORDER BY id DESC LIMIT ?", (int(limit),))

    # -- desafios de autenticacao (admin) --------------------------------
    AUTH_CHALLENGE_FIELDS = [
        "id", "portal_id", "kind", "status", "message", "url", "details", "requested_by",
        "resolved_by", "resolution_note", "attempts", "last_error", "created_at", "updated_at", "expires_at",
    ]

    def upsert_auth_challenge(self, data: Dict[str, Any]) -> Dict[str, Any]:
        fields = self.AUTH_CHALLENGE_FIELDS
        values = []
        for key in fields:
            value = data.get(key)
            if key == "details" and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            values.append(value)
        placeholders = ",".join("?" for _ in fields)
        updates = ",".join(f"{k}=excluded.{k}" for k in fields if k != "id")
        self.execute(
            f"INSERT INTO auth_challenges ({','.join(fields)}) VALUES ({placeholders}) ON CONFLICT(id) DO UPDATE SET {updates}",
            values,
        )
        return self.get_auth_challenge(data["id"]) or {}

    def get_auth_challenge(self, challenge_id: str) -> Optional[Dict[str, Any]]:
        return self.query_one("SELECT * FROM auth_challenges WHERE id=?", (challenge_id,))

    def list_auth_challenges(
        self,
        portal_id: Optional[str] = None,
        status: Optional[str] = None,
        limit: int = 100,
    ) -> List[Dict[str, Any]]:
        sql = "SELECT * FROM auth_challenges WHERE 1=1"
        params: List[Any] = []
        if portal_id:
            sql += " AND portal_id=?"
            params.append(portal_id)
        if status:
            sql += " AND status=?"
            params.append(status)
        sql += " ORDER BY created_at DESC LIMIT ?"
        params.append(int(limit))
        return self.query(sql, params)

    def update_auth_challenge(self, challenge_id: str, **fields: Any) -> Optional[Dict[str, Any]]:
        allowed = {
            "kind", "status", "message", "url", "details", "requested_by", "resolved_by",
            "resolution_note", "attempts", "last_error", "updated_at", "expires_at",
        }
        sets, values = [], []
        for key, value in fields.items():
            if key not in allowed:
                continue
            if key == "details" and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            sets.append(f"{key}=?")
            values.append(value)
        if not sets:
            return self.get_auth_challenge(challenge_id)
        values.append(challenge_id)
        self.execute(f"UPDATE auth_challenges SET {','.join(sets)} WHERE id=?", values)
        return self.get_auth_challenge(challenge_id)

    def delete_auth_challenges(self, portal_id: str) -> None:
        self.execute("DELETE FROM auth_challenges WHERE portal_id=?", (portal_id,))

    # -- streams de midia (player/ESP32) ---------------------------------
    MEDIA_STREAM_FIELDS = [
        "id", "title", "source_type", "url", "portal_id", "mime", "size",
        "file_path", "marker", "drm", "metadata", "created_at", "updated_at",
    ]

    def upsert_media_stream(self, data: Dict[str, Any]) -> Dict[str, Any]:
        fields = self.MEDIA_STREAM_FIELDS
        values = []
        for key in fields:
            value = data.get(key)
            if key == "metadata" and not isinstance(value, str):
                value = _dumps(value if value is not None else {})
            if key == "drm":
                value = 1 if value else 0
            values.append(value)
        placeholders = ",".join("?" for _ in fields)
        updates = ",".join(f"{k}=excluded.{k}" for k in fields if k != "id")
        self.execute(
            f"INSERT INTO media_streams ({','.join(fields)}) VALUES ({placeholders}) ON CONFLICT(id) DO UPDATE SET {updates}",
            values,
        )
        return self.get_media_stream(data["id"]) or {}

    def get_media_stream(self, stream_id: str) -> Optional[Dict[str, Any]]:
        row = self.query_one("SELECT * FROM media_streams WHERE id=?", (stream_id,))
        if row and isinstance(row.get("metadata"), str):
            row["metadata"] = _loads(row["metadata"], {})
        if row:
            row["drm"] = bool(row.get("drm"))
        return row

    def list_media_streams(self, limit: int = 200) -> List[Dict[str, Any]]:
        rows = self.query("SELECT * FROM media_streams ORDER BY created_at DESC LIMIT ?", (int(limit),))
        for row in rows:
            if isinstance(row.get("metadata"), str):
                row["metadata"] = _loads(row["metadata"], {})
            row["drm"] = bool(row.get("drm"))
        return rows

    def delete_media_stream(self, stream_id: str) -> bool:
        if not self.get_media_stream(stream_id):
            return False
        self.execute("DELETE FROM media_streams WHERE id=?", (stream_id,))
        return True
