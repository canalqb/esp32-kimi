"""API HTTP local (FastAPI) do Portal Engine."""
from __future__ import annotations

from typing import Any, Dict, Iterator, Optional

from fastapi import Body, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response, StreamingResponse

from .core.engine import PortalEngine
from .integration.supabase_sync import SupabaseSync

CORS_ORIGIN_REGEX = r"^https?://(esp32\.canalqb\.com\.br|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|localhost|127\.0\.0\.1)(:\d+)?$"


def create_app(
    engine: Optional[PortalEngine] = None,
    *,
    auto_state: Any = None,
    worker: Any = None,
) -> FastAPI:
    eng = engine or PortalEngine()
    app = FastAPI(title="CanalQb Portal Engine", version="0.3.0")
    app.state.engine = eng
    app.state.auto_state = auto_state
    app.state.worker = worker

    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=CORS_ORIGIN_REGEX,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["*"],
        expose_headers=["*"],
        allow_private_network=True,
    )

    @app.middleware("http")
    async def private_network_header(request, call_next):
        response = await call_next(request)
        if request.headers.get("access-control-request-private-network"):
            response.headers["Access-Control-Allow-Private-Network"] = "true"
        return response

    def run(fn):
        try:
            return fn()
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"{type(exc).__name__}: {exc}") from exc

    def portal_summary(portal: Dict[str, Any]) -> Dict[str, Any]:
        pid = portal["id"]
        meta = dict(portal.get("metadata") or {})
        challenge = meta.get("auth_challenge") if isinstance(meta.get("auth_challenge"), dict) else None
        counts = eng.db.portal_counts(pid)
        return {
            **portal,
            "pages_count": counts["pages"],
            "elements_count": counts["elements"],
            "workflows_count": counts["workflows"],
            "rules_count": counts["rules"],
            "drive_synced_at": meta.get("drive_synced_at") or "",
            "supabase_active": meta.get("supabase_active"),
            "needs_discovery": bool(meta.get("needs_discovery")),
            "auto_imported": bool(meta.get("auto_imported")),
            "auth_ok": meta.get("auth_ok"),
            "decrypt_error": meta.get("decrypt_error") or "",
            "requires_admin": portal.get("status") == "needs_admin_auth",
            "auth_challenge": challenge,
            "auth_pending": bool(challenge and portal.get("status") == "needs_admin_auth"),
        }

    @app.get("/health")
    def health() -> Dict[str, Any]:
        return {
            "ok": True,
            "service": "portal-engine",
            "version": "0.3.0",
            "auto": bool(auto_state is not None),
            "worker": bool(worker is not None),
        }

    @app.get("/status")
    def status() -> Dict[str, Any]:
        return run(eng.status)

    @app.get("/auto/status")
    def auto_status() -> Dict[str, Any]:
        if auto_state is None:
            return {"ok": False, "error": "servico automatico nao iniciado"}
        return {"ok": True, "auto": auto_state.snapshot(), "engine": run(eng.status)}

    def _discover_after_sync(res: Dict[str, Any]) -> Dict[str, Any]:
        if not isinstance(res, dict) or not res.get("ok"):
            return res
        ps = res.get("portals_sync") or {}
        pending_ids = []
        for raw in list(ps.get("imported") or []) + list(ps.get("updated") or []):
            pid = raw.get("id") if isinstance(raw, dict) else str(raw)
            if not pid or pid in pending_ids:
                continue
            portal = eng.db.get_portal(pid)
            if portal and (portal.get("metadata") or {}).get("needs_discovery"):
                pending_ids.append(pid)
        if not pending_ids:
            return res
        summaries = []
        for pid in pending_ids:
            d = eng.discover_portal(pid, login=True, sync_drive=False, refresh=bool(eng.db.list_pages(pid)))
            summaries.append({
                k: d.get(k) for k in (
                    "ok", "portal_id", "pages_discovered", "blocked",
                    "requires_admin", "status", "auth_challenge", "error",
                )
            })
        res["discovery"] = summaries
        res["discovery_portals"] = pending_ids
        return res

    @app.post("/auto/sync")
    def auto_sync() -> Dict[str, Any]:
        if worker is not None:
            return run(worker.sync_now)
        return run(lambda: _discover_after_sync(SupabaseSync(eng.config).sync_all(eng)))

    @app.post("/auto/sync-drive")
    def auto_sync_drive() -> Dict[str, Any]:
        if worker is not None:
            return run(worker.sync_drive_now)
        return run(eng.sync_drive)

    @app.post("/auto/discover")
    def auto_discover(payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        portal_id = data.get("portal_id")
        if portal_id:
            if worker is not None:
                return run(lambda: worker.discover_now(
                    portal_id,
                    refresh=bool(data.get("refresh", False)),
                    sync_drive=bool(data.get("sync_drive", False)),
                    max_pages=data.get("max_pages"),
                    max_depth=data.get("max_depth"),
                    include_screenshots=data.get("include_screenshots"),
                    allow_safe_clicks=data.get("allow_safe_clicks"),
                    explore_dynamic=data.get("explore_dynamic"),
                    max_safe_clicks=data.get("max_safe_clicks"),
                    login=bool(data.get("login", True)),
                    trigger="api",
                ))
            return run(lambda: eng.discover_portal(
                portal_id, max_pages=data.get("max_pages"), max_depth=data.get("max_depth"),
                include_screenshots=bool(data.get("include_screenshots", True)),
                allow_safe_clicks=bool(data.get("allow_safe_clicks", False)),
                explore_dynamic=bool(data.get("explore_dynamic", True)),
                max_safe_clicks=data.get("max_safe_clicks"),
                login=bool(data.get("login", True)), sync_drive=bool(data.get("sync_drive", False)),
                refresh=bool(data.get("refresh", False)),
            ))
        if worker is not None:
            worker.trigger_discover(None)
            return {"ok": True, "queued": True}
        return {"ok": False, "error": "informe portal_id ou inicie o servico automatico"}

    @app.post("/auto/run")
    def auto_run() -> Dict[str, Any]:
        if worker is not None:
            worker.trigger_cycle()
            return {"ok": True, "queued": True}
        return run(lambda: SupabaseSync(eng.config).sync_all(eng))

    @app.get("/portals")
    def list_portals() -> Dict[str, Any]:
        return {"ok": True, "portals": [portal_summary(p) for p in eng.list_portals()]}

    @app.post("/portals")
    def register_portal(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
        def _go():
            portal = eng.register_portal(
                payload.get("name", ""), payload.get("url", ""),
                username=payload.get("username"), password=payload.get("password"),
                kind=payload.get("kind", "auto"), description=payload.get("description", ""),
                allow_self_signed=bool(payload.get("allow_self_signed")),
                permissions=payload.get("permissions"), login_url=payload.get("login_url"),
                selectors=payload.get("selectors"),
            )
            queued = False
            if worker is not None and auto_state is not None and auto_state.settings.auto_discover:
                worker.trigger_discover(portal["id"])
                queued = True
            return {"ok": True, "portal": portal, "discovery_queued": queued}
        return run(_go)

    @app.get("/resolve")
    def resolve(q: str = Query("")) -> Dict[str, Any]:
        def _go():
            portal = eng.portals.resolve(q)
            if not portal:
                raise ValueError(f"Portal nao encontrado: {q}")
            return {"ok": True, "portal": portal_summary(eng.portals.sanitize_portal(portal) or {})}
        return run(_go)

    @app.get("/portals/{portal_id}/status")
    def portal_status(portal_id: str) -> Dict[str, Any]:
        def _go():
            portal = portal_summary(eng.get_portal(portal_id))
            auto_portal = {}
            if auto_state is not None:
                auto_portal = auto_state.snapshot().get("portals", {}).get(portal["id"], {})
            return {"ok": True, "portal": portal, "auto": auto_portal}
        return run(_go)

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
        if worker is not None:
            return run(lambda: worker.discover_now(
                portal_id,
                max_pages=data.get("max_pages"), max_depth=data.get("max_depth"),
                include_screenshots=data.get("include_screenshots"),
                allow_safe_clicks=data.get("allow_safe_clicks"),
                explore_dynamic=data.get("explore_dynamic"),
                max_safe_clicks=data.get("max_safe_clicks"),
                login=bool(data.get("login", True)),
                sync_drive=bool(data.get("sync_drive", False)),
                refresh=bool(data.get("refresh", False)),
                trigger="api",
            ))
        return run(lambda: eng.discover_portal(
            portal_id, max_pages=data.get("max_pages"), max_depth=data.get("max_depth"),
            include_screenshots=bool(data.get("include_screenshots", True)),
            allow_safe_clicks=bool(data.get("allow_safe_clicks", False)),
            explore_dynamic=bool(data.get("explore_dynamic", True)),
            max_safe_clicks=data.get("max_safe_clicks"),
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

    # -- catalogo universal de elementos ---------------------------------
    @app.get("/portals/{portal_id}/elements")
    def portal_elements(
        portal_id: str,
        kind: Optional[str] = Query(default=None),
        q: Optional[str] = Query(default=None),
        page_id: Optional[str] = Query(default=None),
        limit: int = Query(default=200),
        offset: int = Query(default=0),
    ) -> Dict[str, Any]:
        return run(lambda: eng.elements(portal_id, kind=kind, q=q, page_id=page_id, limit=limit, offset=offset))

    @app.post("/portals/{portal_id}/inspect")
    def portal_inspect(portal_id: str, payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        return run(lambda: eng.inspect_portal(portal_id, data))

    # -- desafios de autenticacao (admin) --------------------------------
    @app.get("/auth-challenges")
    def list_auth_challenges(
        status: Optional[str] = Query(default=None),
        portal_id: Optional[str] = Query(default=None),
        limit: int = Query(default=100),
    ) -> Dict[str, Any]:
        return run(lambda: {"ok": True, "challenges": eng.auth_challenges(portal_id, status=status, limit=limit)})

    @app.get("/portals/{portal_id}/auth-challenges")
    def portal_auth_challenges(
        portal_id: str,
        status: Optional[str] = Query(default=None),
        limit: int = Query(default=100),
    ) -> Dict[str, Any]:
        return run(lambda: {"ok": True, "challenges": eng.auth_challenges(portal_id, status=status, limit=limit)})

    @app.post("/portals/{portal_id}/auth-challenges")
    def create_portal_auth_challenge(portal_id: str, payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        challenge = data.get("challenge") if isinstance(data.get("challenge"), dict) else data
        return run(lambda: {"ok": True, "challenge": eng.create_auth_challenge(portal_id, challenge, message=data.get("message"))})

    @app.post("/auth-challenges/{challenge_id}/approve")
    def approve_auth_challenge(challenge_id: str, payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        actor = str(data.get("approved_by") or "admin")
        return run(lambda: eng.approve_auth_challenge(challenge_id, data, via="api", actor=actor))

    @app.post("/auth-challenges/{challenge_id}/reject")
    def reject_auth_challenge(challenge_id: str, payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        actor = str(data.get("rejected_by") or "admin")
        return run(lambda: eng.reject_auth_challenge(challenge_id, note=str(data.get("note") or ""), via="api", actor=actor))

    @app.post("/auth-challenges/{challenge_id}/complete")
    def complete_auth_challenge(challenge_id: str, payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        return run(lambda: eng.complete_auth_challenge(challenge_id, note=str(data.get("note") or "")))

    # -- player / streams (video, Netflix/portal na borda, ESP32) --------
    @app.get("/player/info")
    def player_info() -> Dict[str, Any]:
        return run(eng.player_info)

    @app.get("/player/streams")
    def player_streams(limit: int = Query(default=200)) -> Dict[str, Any]:
        return run(lambda: eng.player_streams(limit=limit))

    @app.post("/player/register")
    def player_register(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
        return run(lambda: eng.player_register(payload))

    @app.post("/player/import")
    def player_import(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
        return run(lambda: eng.player_import(payload))

    @app.post("/player/resolve")
    def player_resolve(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
        ref = str(payload.get("ref") or payload.get("id") or payload.get("url") or "")
        return run(lambda: eng.player_resolve(ref))

    @app.delete("/player/streams/{stream_id}")
    def player_delete(stream_id: str) -> Dict[str, Any]:
        return run(lambda: eng.player_delete(stream_id))

    @app.api_route("/player/stream/{stream_id}", methods=["GET", "HEAD"])
    def player_stream(stream_id: str, request: Request):
        def _go():
            return eng.player.stream_file_info(stream_id, request.headers.get("range"))
        try:
            info = _go()
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"{type(exc).__name__}: {exc}") from exc

        if info.get("kind") == "range_error":
            return Response(status_code=416, headers=info.get("headers") or {})

        if info.get("kind") == "file":
            path = info["path"]
            start = int(info["start"])
            end = int(info["end"])
            length = int(info["length"])
            headers = info["headers"]
            if request.method == "HEAD":
                return Response(status_code=int(info["status"]), headers=headers)
            def _iter_file() -> Iterator[bytes]:
                remaining = length
                with open(path, "rb") as fh:
                    fh.seek(start)
                    while remaining > 0:
                        chunk = fh.read(min(65536, remaining))
                        if not chunk:
                            break
                        remaining -= len(chunk)
                        yield chunk
            return StreamingResponse(_iter_file(), status_code=int(info["status"]), headers=headers, media_type=headers.get("Content-Type"))

        # sem arquivo local: tenta proxy/redirect da URL registrada
        stream = info.get("stream") or {}
        url = stream.get("url") or ""
        if url and url.lower().startswith(("http://", "https://")):
            try:
                prox = eng.player.open_proxy(url, request.headers.get("range"))
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
            except Exception as exc:
                raise HTTPException(status_code=502, detail=f"Proxy falhou: {type(exc).__name__}: {exc}") from exc
            if prox.get("response") is None:
                return Response(content=prox.get("body") or b"", status_code=int(prox.get("status") or 502), headers=prox.get("headers") or {})
            headers = prox.get("headers") or {}
            if request.method == "HEAD":
                try:
                    prox["response"].close()
                except Exception:
                    pass
                return Response(status_code=int(prox.get("status") or 200), headers=headers)
            return StreamingResponse(
                eng.player.iter_proxy_response(prox["response"]),
                status_code=int(prox.get("status") or 200),
                headers=headers,
                media_type=headers.get("Content-Type"),
            )
        return JSONResponse({
            "ok": True,
            "id": stream.get("id") or stream_id,
            "mode": stream.get("kind") or "portal_browser",
            "drm": bool(stream.get("drm")),
            "open_url": stream.get("open_url") or "",
            "embed_url": stream.get("embed_url") or "",
            "play_url": stream.get("play_url") or "",
            "stream": stream,
        })

    @app.api_route("/player/proxy", methods=["GET", "HEAD"])
    def player_proxy(request: Request, url: str = Query(...)):
        try:
            prox = eng.player.open_proxy(url, request.headers.get("range"))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except Exception as exc:
            raise HTTPException(status_code=502, detail=f"Proxy falhou: {type(exc).__name__}: {exc}") from exc
        if prox.get("response") is None:
            return Response(content=prox.get("body") or b"", status_code=int(prox.get("status") or 502), headers=prox.get("headers") or {})
        headers = prox.get("headers") or {}
        if request.method == "HEAD":
            try:
                prox["response"].close()
            except Exception:
                pass
            return Response(status_code=int(prox.get("status") or 200), headers=headers)
        return StreamingResponse(
            eng.player.iter_proxy_response(prox["response"]),
            status_code=int(prox.get("status") or 200),
            headers=headers,
            media_type=headers.get("Content-Type"),
        )

    @app.post("/player/open")
    def player_open(payload: Dict[str, Any] = Body(...)) -> Dict[str, Any]:
        return run(lambda: eng.player_open(payload))

    @app.get("/player/windows")
    def player_windows() -> Dict[str, Any]:
        return run(eng.player_windows)

    @app.post("/player/windows/{window_id}/close")
    def player_window_close(window_id: str) -> Dict[str, Any]:
        return run(lambda: eng.player.close_window(window_id))

    @app.post("/portals/{portal_id}/video")
    def portal_video(portal_id: str, payload: Optional[Dict[str, Any]] = Body(default=None)) -> Dict[str, Any]:
        data = payload or {}
        return run(lambda: eng.portal_video(portal_id, data))

    return app
