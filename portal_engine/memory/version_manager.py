"""Versionamento do conhecimento: snapshot, checksum e diff resumido."""
from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from .knowledge_manager import KnowledgeManager, sanitize_knowledge


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _digest(data: Any) -> str:
    raw = json.dumps(sanitize_knowledge(data), ensure_ascii=False, sort_keys=True, default=str).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


class VersionManager:
    def __init__(self, db: Any, knowledge: KnowledgeManager):
        self.db = db
        self.knowledge = knowledge

    def snapshot(self, portal_id: str, summary: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
        exported = self.knowledge.export_portal(portal_id)
        pages = self.db.list_pages(portal_id)
        elements = self.db.list_elements(portal_id)
        workflows = self.db.list_workflows(portal_id)
        rules = self.db.list_rules(portal_id)
        payload = {
            "pages": [(p["id"], p.get("content_hash"), p.get("title")) for p in pages],
            "elements": [(e["id"], e.get("selector"), e.get("risk")) for e in elements],
            "workflows": [(w["id"], w.get("steps"), w.get("risk")) for w in workflows],
            "rules": [(r["id"], r.get("description")) for r in rules],
        }
        checksum = _digest(payload)
        existing = self.db.list_versions(portal_id, limit=1)
        version_number = 1
        if existing:
            try:
                version_number = int(str(existing[0].get("version") or "0").lstrip("v")) + 1
            except ValueError:
                version_number = len(self.db.list_versions(portal_id, limit=500)) + 1
        version = f"v{version_number:04d}"
        snapshot_dir = self.knowledge.portal_dir(portal_id) / "history" / "versions" / version
        snapshot_dir.mkdir(parents=True, exist_ok=True)
        (snapshot_dir / "summary.json").write_text(
            json.dumps(sanitize_knowledge({"version": version, "checksum": checksum, "summary": summary or {}, "payload": payload}), ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        record = {
            "id": f"ver_{uuid.uuid4().hex[:12]}",
            "portal_id": portal_id,
            "version": version,
            "snapshot_path": str(snapshot_dir),
            "checksum": checksum,
            "summary": summary or {"counts": exported.get("counts", {})},
            "created_at": _now(),
        }
        self.db.add_version(record)
        return record

    def latest(self, portal_id: str) -> Optional[Dict[str, Any]]:
        rows = self.db.list_versions(portal_id, limit=1)
        return rows[0] if rows else None

    def diff_summary(self, before: Dict[str, Any], after: Dict[str, Any]) -> Dict[str, Any]:
        changes: List[str] = []
        for key in ("title", "content_hash", "summary", "page_type"):
            if before.get(key) != after.get(key):
                changes.append(key)
        return {"changed": bool(changes), "fields": changes}
