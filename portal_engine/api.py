"""API HTTP local (FastAPI) do Portal Engine."""
from __future__ import annotations

from typing import Any, Dict, Optional

from fastapi import Body, FastAPI, HTTPException, Query

from .core.engine import PortalEngine


def create_app(engine: Optional[PortalEngine] = None) -> FastAPI:
    eng = engine or PortalEngine()
    app = FastAPI(title="CanalQb Portal Engine", version="0.1.0")
    app.state.engine = eng

    def run(fn):
        try:
            return fn()
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"{type(exc).__name__}: {exc}") from exc

    @app.get("/health")
    def health() -> Dict[str, Any]:
        return {"ok": True, "service": "portal-engine", "version": "0.1.0"}

    @app.get("/status")
    def status() -> Dict[str, Any]:
        return run(eng.status)

    @app.get("/portals")
    def list_portals() -> Dict[str, Any]:
        return {"ok": True, "portals": eng.list_portals()}

    @app.post("/portals")
    def register_portal(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
        return run(lambda: {"ok": True, "portal": eng.register_portal(
            payload.get("name", ""), payload.get("url", ""),
            username=payload.get("username"), password=payload.get("password"),
            kind=payload.get("kind", "auto"), description=payload.get("description", ""),
            allow_self_signed=bool(payload.get("allow_self_signed")),
            permissions=payload.get("permissions"), login_url=payload.get("login_url"),
            selectors=payload.get("selectors"),
        )})

    @app.get("/portals/{portal_id}")
    def get_portal(portal_id: str) -> Dict[str, Any]:
        return run(lambda: {"ok": True, "portal": eng.get_portal(portal_id)})

    @app.patch("/portals/{portal_id}")
    def update_portal(portal_id: str, payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
        return run(lambda: {"ok": True, "portal": eng.update_portal(portal_id, **payload)})

    @app.delete("/portals/{portal_id}")
    def delete_portal(portal_id: str) -> Dict[str, Any]:
        return run(lambda: eng.delete_portal(portal_id))

    @app.post("/portals/{portal_id}/permissions")
    def set_permissions(portal_id: str, payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
        return run(lambda: {"ok": True, "portal": eng.set_permissions(portal_id, payload)})

    @app.post("/portals/{portal_id}/discover")
    def discover(portal_id: str, payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        return run(lambda: eng.discover_portal(
            portal_id, max_pages=data.get("max_pages"), max_depth=data.get("max_depth"),
            include_screenshots=bool(data.get("include_screenshots", True)),
            allow_safe_clicks=bool(data.get("allow_safe_clicks", False)),
            login=bool(data.get("login", True)), sync_drive=bool(data.get("sync_drive", False)),
            refresh=bool(data.get("refresh", False)),
        ))

    @app.post("/portals/{portal_id}/analyze")
    def analyze(portal_id: str, payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        return run(lambda: eng.analyze_portal(portal_id, use_model=bool(data.get("use_model", True))))

    @app.get("/portals/{portal_id}/knowledge")
    def knowledge(portal_id: str) -> Dict[str, Any]:
        return run(lambda: {"ok": True, **eng.get_knowledge(portal_id)})

    @app.get("/search")
    def search(portal_id: str = Query("all"), q: str = Query("")) -> Dict[str, Any]:
        return run(lambda: {"ok": True, "results": eng.search_knowledge(portal_id, q)})

    @app.post("/portals/{portal_id}/execute")
    def execute(portal_id: str, payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
        return run(lambda: eng.execute(
            portal_id, payload.get("action", "read"), payload.get("params") or {},
            confirm=bool(payload.get("confirm")), via="api",
        ))

    @app.post("/portals/{portal_id}/request")
    def execute_request(portal_id: str, payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
        return run(lambda: eng.execute_request(portal_id, payload.get("request", ""), confirm=bool(payload.get("confirm")), via="api"))

    @app.post("/portals/{portal_id}/verify")
    def verify(portal_id: str, payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        return run(lambda: eng.verify_portal(portal_id, checks=data.get("checks"), url=data.get("url")))

    @app.post("/portals/{portal_id}/repair")
    def repair(portal_id: str, payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        return run(lambda: eng.repair_portal(portal_id, element=data.get("element"), url=data.get("url")))

    @app.post("/portals/{portal_id}/refresh")
    def refresh(portal_id: str, payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        return run(lambda: eng.refresh_knowledge(portal_id, sync_drive=bool(data.get("sync_drive", False))))

    @app.get("/portals/{portal_id}/history")
    def history(portal_id: str, limit: int = 100) -> Dict[str, Any]:
        return run(lambda: {"ok": True, "history": eng.history(portal_id, limit=limit), "executions": eng.executions(portal_id, limit=limit)})

    @app.post("/portals/{portal_id}/sync-drive")
    def sync_drive_portal(portal_id: str) -> Dict[str, Any]:
        return run(lambda: eng.sync_drive(portal_id))

    @app.post("/sync-drive")
    def sync_drive() -> Dict[str, Any]:
        return run(lambda: eng.sync_drive())

    @app.get("/drive/status")
    def drive_status() -> Dict[str, Any]:
        return run(eng.drive_status)

    @app.post("/auth-drive")
    def auth_drive(payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        return run(lambda: eng.auth_drive(port=int(data.get("port", 8765)), open_browser=bool(data.get("open_browser", True)), timeout=int(data.get("timeout", 300))))

    return app
