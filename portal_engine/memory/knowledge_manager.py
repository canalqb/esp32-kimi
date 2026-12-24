"""Documentacao e memoria em disco (JSON/Markdown/imagens) por portal.

Estrutura gerada em data/knowledge/CanalQb_PortalEngine/:
  portals/<portal_id>/portal.json
  portals/<portal_id>/structure.json
  portals/<portal_id>/pages/<slug>.json
  portals/<portal_id>/elements/<kind>.json
  portals/<portal_id>/workflows/<name>.json
  portals/<portal_id>/rules/rules.json
  portals/<portal_id>/api_documentation/api_hints.json
  portals/<portal_id>/tests/tests.json
  portals/<portal_id>/history/history.json
  portals/<portal_id>/screenshots/*.png
  global_knowledge/index.json
"""
from __future__ import annotations

import json
import re
import shutil
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..security.audit_logger import redact_value
from ..security.action_validator import should_skip_url
from ..config import Config

SENSITIVE_KEY_RE = re.compile(
    r"(password|passwd|senha|secret|token|cookie|authorization|credential|storage_state|api[_-]?key|refresh_token|access_token|client_secret)",
    re.IGNORECASE,
)
ALLOWED_DRIVE_SUFFIXES = {".json", ".md", ".txt", ".csv", ".png", ".jpg", ".jpeg", ".webp"}


def sanitize_knowledge(value: Any) -> Any:
    """Remove/redige qualquer segredo antes de gravar conhecimento ou enviar ao Drive."""
    if isinstance(value, dict):
        out: Dict[str, Any] = {}
        for key, item in value.items():
            if SENSITIVE_KEY_RE.search(str(key)):
                out[key] = "***"
            else:
                out[key] = sanitize_knowledge(item)
        return out
    if isinstance(value, list):
        return [sanitize_knowledge(v) for v in value]
    if isinstance(value, str):
        return redact_value(value)
    return value


def _slug(text: str, default: str = "item", max_len: int = 60) -> str:
    raw = re.sub(r"[^a-zA-Z0-9]+", "-", (text or "").strip().lower()).strip("-")
    return (raw or default)[:max_len]


def _write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(sanitize_knowledge(data), ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    tmp.replace(path)


class KnowledgeManager:
    def __init__(self, db: Any, config: Config):
        self.db = db
        self.config = config
        self.config.ensure_dirs()

    def portal_dir(self, portal_id: str) -> Path:
        return self.config.portals_knowledge_dir / portal_id

    def export_portal(self, portal_id: str) -> Dict[str, Any]:
        portal = self.db.get_portal(portal_id)
        if not portal:
            raise ValueError(f"Portal nao encontrado: {portal_id}")
        pages = self.db.list_pages(portal_id)
        elements = self.db.list_elements(portal_id)
        workflows = self.db.list_workflows(portal_id)
        rules = self.db.list_rules(portal_id)
        tests = self.db.list_tests(portal_id)
        history = self.db.list_history(portal_id, limit=500)
        base = self.portal_dir(portal_id)
        for sub in ("pages", "elements", "workflows", "rules", "api_documentation", "tests", "history", "screenshots"):
            (base / sub).mkdir(parents=True, exist_ok=True)

        _write_json(base / "portal.json", portal)

        structure = {
            "portal_id": portal_id,
            "name": portal.get("name"),
            "url": portal.get("url"),
            "status": portal.get("status"),
            "confidence": portal.get("confidence"),
            "pages": [
                {
                    "id": p["id"], "url": p["url"], "path": p.get("path"), "title": p.get("title"),
                    "page_type": p.get("page_type"), "summary": p.get("summary"),
                    "content_hash": p.get("content_hash"), "depth": p.get("depth"),
                    "screenshot": p.get("screenshot_path"),
                }
                for p in pages
            ],
            "counts": {
                "pages": len(pages),
                "elements": len(elements),
                "workflows": len(workflows),
                "rules": len(rules),
                "tests": len(tests),
            },
            "updated_at": portal.get("updated_at"),
        }
        _write_json(base / "structure.json", structure)

        for page in pages:
            name = _slug(page.get("path") or page.get("title") or page["id"], "pagina") + "-" + page["id"].split("_")[-1][:8]
            _write_json(base / "pages" / f"{name}.json", page)

        by_kind: Dict[str, List[Dict[str, Any]]] = {}
        for el in elements:
            by_kind.setdefault(el.get("kind") or "other", []).append(el)
        for kind, items in by_kind.items():
            _write_json(base / "elements" / f"{_slug(kind)}.json", items)

        for wf in workflows:
            _write_json(base / "workflows" / f"{_slug(wf.get('name'), wf['id'])}.json", wf)

        _write_json(base / "rules" / "rules.json", rules)
        api_hints: Dict[str, Any] = {}
        for page in pages:
            hints = page.get("api_hints") or []
            if hints:
                api_hints[page["url"]] = hints
        _write_json(base / "api_documentation" / "api_hints.json", api_hints)
        _write_json(base / "tests" / "tests.json", tests)
        _write_json(base / "history" / "history.json", history)

        # copia screenshots gerados durante o discovery
        src_shots = self.config.screenshots_dir / portal_id
        if src_shots.is_dir():
            for shot in src_shots.glob("*"):
                if shot.is_file() and shot.suffix.lower() in ALLOWED_DRIVE_SUFFIXES:
                    try:
                        shutil.copy2(shot, base / "screenshots" / shot.name)
                    except OSError:
                        pass

        self._update_global_index(portal, structure["counts"])
        return {
            "portal_dir": str(base),
            "files": self.list_files(portal_id),
            "counts": structure["counts"],
        }

    def _update_global_index(self, portal: Dict[str, Any], counts: Dict[str, int]) -> None:
        index_path = self.config.global_knowledge_dir / "index.json"
        index: Dict[str, Any] = {"schema_version": 1, "portals": []}
        if index_path.exists():
            try:
                index = json.loads(index_path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                pass
        portals = [p for p in index.get("portals", []) if p.get("id") != portal["id"]]
        portals.append({
            "id": portal["id"],
            "name": portal.get("name"),
            "slug": portal.get("slug"),
            "url": portal.get("url"),
            "status": portal.get("status"),
            "confidence": portal.get("confidence"),
            "counts": counts,
            "last_discovered_at": portal.get("last_discovered_at"),
            "updated_at": portal.get("updated_at"),
        })
        portals.sort(key=lambda p: p.get("id", ""))
        index["portals"] = portals
        _write_json(index_path, index)

    def list_files(self, portal_id: str) -> List[str]:
        base = self.portal_dir(portal_id)
        if not base.is_dir():
            return []
        files = []
        for path in sorted(base.rglob("*")):
            if path.is_file() and path.suffix.lower() in ALLOWED_DRIVE_SUFFIXES:
                files.append(path.relative_to(base).as_posix())
        return files

    def read_file(self, portal_id: str, relative_path: str) -> Dict[str, Any]:
        base = self.portal_dir(portal_id).resolve()
        target = (base / relative_path).resolve()
        if not str(target).startswith(str(base)):
            raise ValueError("Caminho invalido")
        if not target.is_file():
            raise FileNotFoundError(relative_path)
        if target.suffix.lower() == ".json":
            return {"path": relative_path, "content": json.loads(target.read_text(encoding="utf-8"))}
        return {"path": relative_path, "content": target.read_text(encoding="utf-8", errors="ignore")}

    def get_knowledge(self, portal_id: str) -> Dict[str, Any]:
        portal = self.db.get_portal(portal_id)
        if not portal:
            raise ValueError(f"Portal nao encontrado: {portal_id}")
        pages = self.db.list_pages(portal_id)
        elements = self.db.list_elements(portal_id)
        workflows = self.db.list_workflows(portal_id)
        rules = self.db.list_rules(portal_id)
        tests = self.db.list_tests(portal_id)
        history = self.db.list_history(portal_id, limit=100)
        versions = self.db.list_versions(portal_id, limit=20)
        api_hints: Dict[str, Any] = {}
        for page in pages:
            if page.get("api_hints"):
                api_hints[page["url"]] = page["api_hints"]
        return sanitize_knowledge({
            "portal": portal,
            "structure": {
                "pages": [
                    {
                        "id": p["id"], "url": p["url"], "title": p.get("title"), "page_type": p.get("page_type"),
                        "summary": p.get("summary"), "content_hash": p.get("content_hash"),
                    }
                    for p in pages
                ],
                "counts": {
                    "pages": len(pages), "elements": len(elements), "workflows": len(workflows),
                    "rules": len(rules), "tests": len(tests),
                },
            },
            "pages": pages,
            "elements": elements,
            "workflows": workflows,
            "rules": rules,
            "api_documentation": api_hints,
            "tests": tests,
            "history": history,
            "versions": versions,
            "files": self.list_files(portal_id),
            "knowledge_dir": str(self.portal_dir(portal_id)),
        })

    def search(self, portal_id: Optional[str], query: str, limit: int = 20) -> List[Dict[str, Any]]:
        terms = [t for t in re.split(r"\s+", (query or "").strip().lower()) if len(t) >= 2]
        if not terms:
            return []
        portal_ids = [portal_id] if portal_id and portal_id != "all" else [p["id"] for p in self.db.list_portals()]
        results: List[Dict[str, Any]] = []

        def score_text(text: str) -> int:
            low = (text or "").lower()
            return sum(low.count(term) for term in terms)

        for pid in portal_ids:
            for page in self.db.list_pages(pid):
                text = " ".join(str(page.get(k) or "") for k in ("title", "summary", "content_text", "path", "url"))
                score = score_text(text)
                if score:
                    snippet = (page.get("content_text") or page.get("summary") or "")[:280]
                    results.append({
                        "type": "page", "portal_id": pid, "id": page["id"], "title": page.get("title") or page.get("url"),
                        "url": page.get("url"), "snippet": snippet, "score": score,
                    })
            for el in self.db.list_elements(pid):
                text = " ".join(str(el.get(k) or "") for k in ("name", "purpose", "kind", "url"))
                score = score_text(text)
                if score:
                    results.append({
                        "type": "element", "portal_id": pid, "id": el["id"], "title": el.get("name"),
                        "kind": el.get("kind"), "url": el.get("url"), "purpose": el.get("purpose"),
                        "risk": el.get("risk"), "selector": el.get("selector"), "score": score,
                    })
            for wf in self.db.list_workflows(pid):
                text = " ".join(str(wf.get(k) or "") for k in ("name", "description", "goal"))
                score = score_text(text)
                if score:
                    results.append({
                        "type": "workflow", "portal_id": pid, "id": wf["id"], "title": wf.get("name"),
                        "description": wf.get("description"), "risk": wf.get("risk"), "score": score,
                    })
            for rule in self.db.list_rules(pid):
                score = score_text(str(rule.get("description") or ""))
                if score:
                    results.append({
                        "type": "rule", "portal_id": pid, "id": rule["id"], "title": rule.get("kind"),
                        "description": rule.get("description"), "score": score,
                    })
        results.sort(key=lambda r: r["score"], reverse=True)
        return sanitize_knowledge(results[:limit])

    def global_index(self) -> Dict[str, Any]:
        index_path = self.config.global_knowledge_dir / "index.json"
        if index_path.exists():
            try:
                return json.loads(index_path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                pass
        return {"schema_version": 1, "portals": []}
