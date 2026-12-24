"""Motor de inteligencia: transforma paginas/elementos em conhecimento, regras e workflows."""
from __future__ import annotations

import hashlib
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from ..intelligence.model_router import ModelRouter
from ..intelligence.page_interpreter import analyze_page
from ..intelligence.workflow_planner import build_workflows
from ..memory.knowledge_manager import KnowledgeManager
from ..memory.version_manager import VersionManager
from ..security.action_validator import classify_click_text


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", str(text or "").lower()).strip("_")[:40] or "item"


def _stable_id(prefix: str, portal_id: str, key: str) -> str:
    digest = hashlib.sha1(f"{portal_id}:{key}".encode("utf-8")).hexdigest()[:10]
    return f"{prefix}_{portal_id}_{digest}"


class IntelligenceEngine:
    def __init__(self, db: Any, knowledge: KnowledgeManager, versions: VersionManager, model_router: ModelRouter):
        self.db = db
        self.knowledge = knowledge
        self.versions = versions
        self.model_router = model_router

    def _update_elements(self, portal_id: str, page: Dict[str, Any], analysis: Dict[str, Any]) -> int:
        purposes = {}
        for item in analysis.get("element_purposes") or []:
            if isinstance(item, dict) and item.get("name"):
                purposes[str(item["name"]).strip().lower()] = item
        updated = 0
        for el in self.db.list_elements(portal_id, page_id=page["id"]):
            key = (el.get("name") or "").strip().lower()
            match = purposes.get(key)
            if not match:
                for pname, pdata in purposes.items():
                    if pname and (pname in key or key in pname) and len(pname) >= 3:
                        match = pdata
                        break
            if match:
                purpose = match.get("purpose") or el.get("purpose") or ""
                risk = match.get("risk") or el.get("risk") or "interact"
                conf = float(match.get("confidence") or analysis.get("confidence") or 0.65)
            else:
                purpose = el.get("purpose") or el.get("kind") or ""
                risk, _ = classify_click_text(el.get("name") or "", kind=el.get("kind") or "button")
                conf = float(analysis.get("confidence") or 0.6)
            self.db.update_element(el["id"], purpose=purpose, risk=risk, confidence=round(max(0.0, min(1.0, conf)), 3), updated_at=now_iso(), last_verified_at=now_iso())
            updated += 1
        return updated

    def _upsert_rules(self, portal_id: str, page: Dict[str, Any], analysis: Dict[str, Any], model_used: str) -> int:
        count = 0
        for rule in analysis.get("rules") or []:
            if not isinstance(rule, dict):
                continue
            kind = str(rule.get("kind") or "general")
            desc = str(rule.get("description") or "").strip()
            if not desc:
                continue
            rid = _stable_id("rule", portal_id, f"{page['id']}:{kind}:{desc[:80]}")
            existing = self.db.query_one("SELECT * FROM rules WHERE id=?", (rid,))
            now = now_iso()
            self.db.upsert_rule({
                "id": rid, "portal_id": portal_id, "kind": kind, "description": desc,
                "condition": rule.get("condition") or {}, "action": rule.get("action") or {},
                "confidence": float(rule.get("confidence") or analysis.get("confidence") or 0.65),
                "source": model_used or "heuristic",
                "created_at": existing.get("created_at") if existing else now, "updated_at": now,
            })
            if not existing:
                self.db.add_history(portal_id, "rule", rid, "created", f"Regra criada: {desc[:120]}", after=rule, model_used=model_used, created_at=now)
            count += 1
        return count

    def _upsert_workflows(self, portal_id: str, workflows: List[Dict[str, Any]], model_used: str = "") -> int:
        count = 0
        now = now_iso()
        for wf in workflows:
            name = _slug(wf.get("name") or "workflow")
            if not name:
                continue
            wid = _stable_id("wf", portal_id, name)
            existing = self.db.get_workflow(wid)
            steps = wf.get("steps") or []
            risk = wf.get("risk") or "read"
            if risk not in {"read", "interact", "change", "critical"}:
                risk = "read"
            record = {
                "id": wid, "portal_id": portal_id, "name": name,
                "description": wf.get("description") or "", "goal": wf.get("goal") or "",
                "steps": steps, "risk": risk,
                "confidence": float(wf.get("confidence") or 0.65),
                "status": existing.get("status") if existing else "draft",
                "created_at": existing.get("created_at") if existing else now,
                "updated_at": now,
                "metadata": {"model_used": model_used} if model_used else {},
            }
            self.db.upsert_workflow(record)
            if not existing:
                self.db.add_history(portal_id, "workflow", wid, "created", f"Workflow criado: {name}", after={"name": name, "risk": risk, "steps": len(steps)}, model_used=model_used, created_at=now)
            elif existing.get("steps") != steps or existing.get("risk") != risk:
                self.db.add_history(portal_id, "workflow", wid, "updated", f"Workflow atualizado: {name}", before={"risk": existing.get("risk"), "steps": existing.get("steps")}, after={"risk": risk, "steps": steps}, model_used=model_used, created_at=now)
            count += 1
        return count

    def analyze_portal(self, portal_id: str, use_model: bool = True) -> Dict[str, Any]:
        portal = self.db.get_portal(portal_id)
        if not portal:
            raise ValueError(f"Portal nao encontrado: {portal_id}")
        pages = self.db.list_pages(portal_id)
        if not pages:
            raise ValueError("Nenhuma pagina descoberta; execute portal_discover antes de analisar")
        router = self.model_router if use_model else None
        analyses: List[Dict[str, Any]] = []
        elements_updated = 0
        rules_count = 0
        model_used = "heuristic"
        confidences: List[float] = []
        for page in pages:
            analysis = analyze_page(portal, page, router)
            analyses.append(analysis)
            if analysis.get("model_used"):
                model_used = analysis["model_used"]
            conf = float(analysis.get("confidence") or 0.6)
            confidences.append(conf)
            self.db.update_page(
                page["id"],
                summary=analysis.get("summary") or page.get("summary") or "",
                page_type=analysis.get("page_type") or page.get("page_type") or "content",
                confidence=round(conf, 3),
                updated_at=now_iso(),
            )
            elements_updated += self._update_elements(portal_id, page, analysis)
            rules_count += self._upsert_rules(portal_id, page, analysis, analysis.get("model_used") or "heuristic")
            self.db.add_history(
                portal_id, "page", page["id"], "analyzed",
                f"Pagina analisada: {page.get('title') or page.get('url')}",
                before={"summary": page.get("summary"), "page_type": page.get("page_type")},
                after={"summary": analysis.get("summary"), "page_type": analysis.get("page_type"), "confidence": conf},
                model_used=analysis.get("model_used") or "heuristic", created_at=now_iso(),
            )

        workflows = build_workflows(portal, pages, analyses)
        workflows_count = self._upsert_workflows(portal_id, workflows, model_used)
        avg_conf = round(sum(confidences) / len(confidences), 3) if confidences else 0.0
        new_status = "tested" if portal.get("status") == "tested" else "analyzed"
        self.db.update_portal(portal_id, confidence=avg_conf, status=new_status, updated_at=now_iso())
        exported = self.knowledge.export_portal(portal_id)
        version = self.versions.snapshot(portal_id, {"pages": len(pages), "elements": elements_updated, "workflows": workflows_count, "rules": rules_count, "confidence": avg_conf})
        return {
            "ok": True,
            "portal_id": portal_id,
            "pages_analyzed": len(pages),
            "elements_updated": elements_updated,
            "rules": rules_count,
            "workflows": workflows_count,
            "confidence": avg_conf,
            "model_used": model_used,
            "version": version.get("version"),
            "files": exported.get("files", []),
        }

    def analyze_page(self, portal_id: str, page_id: str, use_model: bool = True) -> Dict[str, Any]:
        portal = self.db.get_portal(portal_id)
        page = self.db.get_page(page_id)
        if not portal or not page or page.get("portal_id") != portal_id:
            raise ValueError("Pagina nao encontrada")
        router = self.model_router if use_model else None
        analysis = analyze_page(portal, page, router)
        conf = float(analysis.get("confidence") or 0.6)
        self.db.update_page(page_id, summary=analysis.get("summary"), page_type=analysis.get("page_type"), confidence=conf, updated_at=now_iso())
        elements_updated = self._update_elements(portal_id, page, analysis)
        rules = self._upsert_rules(portal_id, page, analysis, analysis.get("model_used") or "heuristic")
        workflows = self._upsert_workflows(portal_id, analysis.get("workflows") or [], analysis.get("model_used") or "heuristic")
        self.db.add_history(portal_id, "page", page_id, "analyzed", "Pagina analisada individualmente", after={"summary": analysis.get("summary")}, model_used=analysis.get("model_used") or "heuristic", created_at=now_iso())
        self.knowledge.export_portal(portal_id)
        return {"ok": True, "page_id": page_id, "analysis": analysis, "elements_updated": elements_updated, "rules": rules, "workflows": workflows}
