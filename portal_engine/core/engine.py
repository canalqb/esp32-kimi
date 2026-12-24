"""Fachada do Portal Engine: integra memoria, seguranca, navegador, inteligencia e execucao."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from .. import __version__
from ..config import Config
from ..intelligence.model_router import ModelRouter
from ..intelligence.workflow_planner import plan_request
from ..memory.google_drive import FakeDriveClient, authorize_drive_interactive, build_drive_client, drive_status
from ..memory.knowledge_manager import KnowledgeManager
from ..memory.sqlite_manager import Database
from ..memory.version_manager import VersionManager
from ..security.audit_logger import AuditLogger
from ..security.credential_vault import CredentialVault
from .discovery_engine import DiscoveryEngine
from .execution_engine import ExecutionEngine
from .intelligence_engine import IntelligenceEngine
from .portal_manager import PortalManager
from .self_repair_engine import SelfRepairEngine
from .verification_engine import VerificationEngine


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class PortalEngine:
    def __init__(self, config: Optional[Config] = None, drive_client: Any = None):
        self.config = config or Config.from_env()
        self.config.ensure_dirs()
        self.db = Database(self.config.db_path)
        self.vault = CredentialVault(self.config.vault_dir)
        self.knowledge = KnowledgeManager(self.db, self.config)
        self.versions = VersionManager(self.db, self.knowledge)
        self.audit = AuditLogger(self.db, self.config.logs_dir)
        self.model_router = ModelRouter(self.config)
        self.drive_client = drive_client if drive_client is not None else build_drive_client(self.config, self.vault)
        self.portals = PortalManager(self.db, self.vault, self.config)
        self.intelligence = IntelligenceEngine(self.db, self.knowledge, self.versions, self.model_router)
        self.verification = VerificationEngine(self.db, self.vault, self.config)
        self.self_repair = SelfRepairEngine(self.db, self.vault, self.config)
        self.discovery = DiscoveryEngine(
            self.db, self.knowledge, self.versions, self.vault, self.config,
            self.model_router, intelligence=self.intelligence, drive_client=self.drive_client,
        )
        self.execution = ExecutionEngine(
            self.db, self.vault, self.config, self.audit, self.verification, self.self_repair,
            discovery=self.discovery, intelligence=self.intelligence,
        )

    def close(self) -> None:
        self.db.close()

    # -- portais ----------------------------------------------------------
    def register_portal(self, name: str, url: str, **kwargs: Any) -> Dict[str, Any]:
        return self.portals.register(name, url, **kwargs)

    def list_portals(self) -> List[Dict[str, Any]]:
        return self.portals.list()

    def get_portal(self, ref: str) -> Dict[str, Any]:
        return self.portals.sanitize_portal(self.portals.get(ref)) or {}

    def update_portal(self, ref: str, **fields: Any) -> Dict[str, Any]:
        return self.portals.update(ref, **fields)

    def delete_portal(self, ref: str) -> Dict[str, Any]:
        return self.portals.delete(ref)

    def set_permissions(self, ref: str, permissions: Dict[str, Any]) -> Dict[str, Any]:
        return self.portals.set_permissions(ref, permissions)

    # -- descoberta / inteligencia ---------------------------------------
    def discover_portal(self, ref: str, **kwargs: Any) -> Dict[str, Any]:
        portal = self.portals.get(ref)
        return self.discovery.discover(portal["id"], **kwargs)

    def analyze_portal(self, ref: str, use_model: bool = True) -> Dict[str, Any]:
        portal = self.portals.get(ref)
        return self.intelligence.analyze_portal(portal["id"], use_model=use_model)

    def get_knowledge(self, ref: str) -> Dict[str, Any]:
        portal = self.portals.get(ref)
        return self.knowledge.get_knowledge(portal["id"])

    def search_knowledge(self, ref: str, query: str, limit: int = 20) -> List[Dict[str, Any]]:
        if ref in {"all", "*", ""}:
            return self.knowledge.search("all", query, limit)
        portal = self.portals.get(ref)
        return self.knowledge.search(portal["id"], query, limit)

    def list_workflows(self, ref: str) -> List[Dict[str, Any]]:
        portal = self.portals.get(ref)
        return self.db.list_workflows(portal["id"])

    def list_elements(self, ref: str, kind: Optional[str] = None) -> List[Dict[str, Any]]:
        portal = self.portals.get(ref)
        return self.db.list_elements(portal["id"], kind=kind)

    def history(self, ref: str, limit: int = 100) -> List[Dict[str, Any]]:
        portal = self.portals.get(ref)
        return self.db.list_history(portal["id"], limit=limit)

    def executions(self, ref: Optional[str] = None, limit: int = 50) -> List[Dict[str, Any]]:
        portal_id = self.portals.get(ref)["id"] if ref else None
        return self.db.list_executions(portal_id, limit=limit)

    def audit_logs(self, ref: Optional[str] = None, limit: int = 50) -> List[Dict[str, Any]]:
        portal_id = self.portals.get(ref)["id"] if ref else None
        return self.audit.list(portal_id, limit=limit)

    # -- execucao ---------------------------------------------------------
    def execute(
        self,
        ref: str,
        action: str,
        params: Optional[Dict[str, Any]] = None,
        *,
        confirm: bool = False,
        via: str = "api",
        actor: str = "agent",
        request: str = "",
    ) -> Dict[str, Any]:
        portal = self.portals.get(ref)
        return self.execution.execute(portal["id"], action, params, confirm=confirm, via=via, actor=actor, request=request)

    def execute_request(self, ref: str, request: str, *, confirm: bool = False, via: str = "api", actor: str = "agent") -> Dict[str, Any]:
        portal = self.portals.get(ref)
        portal_id = portal["id"]
        knowledge = self.knowledge.get_knowledge(portal_id)
        plan = plan_request(portal, knowledge, request, self.model_router)
        action = plan.get("action") or "read"
        params = dict(plan.get("params") or {})
        if action == "execute_workflow":
            wf_name = plan.get("workflow_name") or "read_portal"
            params["workflow"] = wf_name
            result = self.execution.execute(portal_id, "execute_workflow", params, confirm=confirm, via=via, actor=actor, request=request)
        elif action == "search":
            result = self.execution.execute(portal_id, "search", params, confirm=confirm, via=via, actor=actor, request=request)
        elif action == "click":
            result = self.execution.execute(portal_id, "click", params, confirm=confirm, via=via, actor=actor, request=request)
        elif action == "fill_form":
            result = self.execution.execute(portal_id, "fill_form", params, confirm=confirm, via=via, actor=actor, request=request)
        elif action == "download":
            result = self.execution.execute(portal_id, "download", params, confirm=confirm, via=via, actor=actor, request=request)
        elif action == "navigate":
            result = self.execution.execute(portal_id, "navigate", params, confirm=confirm, via=via, actor=actor, request=request)
        else:
            result = self.execution.execute(portal_id, "read", params, confirm=confirm, via=via, actor=actor, request=request)
        result["plan"] = plan
        result["request"] = request
        return result

    def verify_portal(self, ref: str, checks: Optional[List[Dict[str, Any]]] = None, url: Optional[str] = None) -> Dict[str, Any]:
        portal = self.portals.get(ref)
        return self.verification.verify_portal(portal["id"], checks=checks, url=url)

    def repair_portal(self, ref: str, element: Optional[str] = None, url: Optional[str] = None) -> Dict[str, Any]:
        portal = self.portals.get(ref)
        return self.self_repair.repair_portal(portal["id"], element_ref=element, url=url)

    def refresh_knowledge(self, ref: str, sync_drive: bool = False) -> Dict[str, Any]:
        portal = self.portals.get(ref)
        return self.discovery.discover(portal["id"], refresh=True, sync_drive=sync_drive)

    # -- Google Drive -----------------------------------------------------
    def drive_status(self) -> Dict[str, Any]:
        return drive_status(self.config, self.vault)

    def auth_drive(self, port: int = 8765, open_browser: bool = True, timeout: int = 300) -> Dict[str, Any]:
        res = authorize_drive_interactive(self.config, self.vault, port=port, open_browser=open_browser, timeout=timeout)
        self.drive_client = build_drive_client(self.config, self.vault)
        self.discovery.drive_client = self.drive_client
        return res

    def sync_drive(self, ref: Optional[str] = None) -> Dict[str, Any]:
        if not self.drive_client:
            return {"ok": False, "error": "Google Drive nao autorizado. Execute 'auth-drive' (OAuth) para gerar o refresh token no cofre local."}
        results: List[Dict[str, Any]] = []
        try:
            root_id = self.drive_client.ensure_folder(self.config.drive_folder)
            global_dir = self.config.global_knowledge_dir
            if global_dir.is_dir():
                self.drive_client.sync_directory(global_dir, self.drive_client.ensure_folder("global_knowledge", root_id))
            if ref:
                targets = [self.portals.get(ref)]
            else:
                targets = self.db.list_portals()
            for portal in targets:
                pid = portal["id"]
                self.knowledge.export_portal(pid)
                res = self.drive_client.sync_portal(pid)
                meta = dict(portal.get("metadata") or {})
                meta["drive_synced_at"] = now_iso()
                self.db.update_portal(pid, metadata=meta, updated_at=now_iso())
                results.append(res)
            return {"ok": True, "portals": results, "count": len(results), "folder": self.config.drive_folder}
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:300], "portals": results}

    # -- status -----------------------------------------------------------
    def status(self) -> Dict[str, Any]:
        portals = self.db.list_portals()
        return {
            "ok": True,
            "version": __version__,
            "config": self.config.public_summary(),
            "model": self.model_router.status(),
            "drive": self.drive_status(),
            "portals_count": len(portals),
            "pages_count": sum(len(self.db.list_pages(p["id"])) for p in portals),
            "elements_count": sum(len(self.db.list_elements(p["id"])) for p in portals),
            "workflows_count": sum(len(self.db.list_workflows(p["id"])) for p in portals),
            "vault_items": len(self.vault.keys()),
            "db_path": str(self.config.db_path),
        }
