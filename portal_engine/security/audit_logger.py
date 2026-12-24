"""Auditoria de acoes (SQLite + JSONL) com redacao de segredos."""
from __future__ import annotations

import json
import re
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

SENSITIVE_KEY_RE = re.compile(r"(password|passwd|senha|secret|token|cookie|authorization|credential|storage_state|api[_-]?key|refresh)", re.IGNORECASE)
JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b")
BEARER_RE = re.compile(r"(?i)bearer\s+[A-Za-z0-9._\-]{12,}")


def redact_value(value: Any) -> Any:
    if isinstance(value, dict):
        out: Dict[str, Any] = {}
        for key, item in value.items():
            if SENSITIVE_KEY_RE.search(str(key)):
                out[key] = "***"
            else:
                out[key] = redact_value(item)
        return out
    if isinstance(value, list):
        return [redact_value(v) for v in value]
    if isinstance(value, str):
        text = JWT_RE.sub("eyJ***", value)
        text = BEARER_RE.sub("Bearer ***", text)
        return text
    return value


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class AuditLogger:
    def __init__(self, db: Any, logs_dir: Path):
        self.db = db
        self.logs_dir = Path(logs_dir)
        self.logs_dir.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()

    def log(
        self,
        portal_id: str,
        action: str,
        *,
        risk: str = "read",
        allowed: bool = True,
        confirmed: bool = False,
        ok: bool = True,
        detail: Any = None,
        actor: str = "agent",
        via: str = "api",
    ) -> int:
        safe_detail = redact_value(detail)
        detail_text = json.dumps(safe_detail, ensure_ascii=False)[:4000] if not isinstance(safe_detail, str) else safe_detail[:4000]
        created = now_iso()
        entry_id = self.db.add_audit(
            portal_id=portal_id,
            action=action,
            risk=risk,
            allowed=allowed,
            confirmed=confirmed,
            ok=ok,
            detail=detail_text,
            actor=actor,
            created_at=created,
        )
        record = {
            "id": entry_id,
            "at": created,
            "portal_id": portal_id,
            "action": action,
            "risk": risk,
            "allowed": allowed,
            "confirmed": confirmed,
            "ok": ok,
            "actor": actor,
            "via": via,
            "detail": safe_detail,
        }
        day = created[:10]
        path = self.logs_dir / f"audit-{day}.jsonl"
        with self._lock:
            with path.open("a", encoding="utf-8") as fh:
                fh.write(json.dumps(record, ensure_ascii=False) + "\n")
        return entry_id

    def list(self, portal_id: Optional[str] = None, limit: int = 50) -> List[Dict[str, Any]]:
        return self.db.list_audit(portal_id=portal_id, limit=limit)
