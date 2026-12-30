"""API REST FastAPI do Gateway Bluetooth (montavel na Central ou standalone)."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, FastAPI, HTTPException, Query

from ..monitor import MonitorJobConfig
from ..security.permissions import PermissionDeniedError, PermissionLevel


def create_bluetooth_router(manager: Any, *, dependencies: list[Any] | None = None) -> APIRouter:
    router = APIRouter(prefix="/api/bluetooth", tags=["Bluetooth"], dependencies=dependencies or [])

    @router.get("/audit")
    async def bt_audit() -> dict[str, Any]:
        return await manager.audit_environment()

    @router.post("/discover")
    async def bt_discover(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        return await manager.discover(
            timeout=float(body.get("timeout", 5.0)),
            include_ble=bool(body.get("include_ble", True)),
            include_classic=bool(body.get("include_classic", True)),
            include_registered=bool(body.get("include_registered", True)),
        )

    @router.get("/devices")
    def bt_list_devices(
        bt_type: str | None = Query(default=None),
        category: str | None = Query(default=None),
    ) -> dict[str, Any]:
        items = manager.registry.list_devices(bt_type=bt_type, category=category)
        return {"devices": items, "count": len(items)}

    @router.get("/devices/{device_id}")
    def bt_get_device(device_id: str) -> dict[str, Any]:
        dev = manager.registry.get(device_id)
        if not dev:
            raise HTTPException(status_code=404, detail="Dispositivo Bluetooth nao encontrado")
        return {
            "device": dev,
            "permission_level": manager.permissions.get_level(dev["address"]).name,
            "configurable_parameters": manager.config_reader.list_configurable_parameters(dev["address"]),
        }

    @router.post("/devices/{device_id}/permission")
    def bt_set_permission(device_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
        level = int(payload.get("level", PermissionLevel.READ))
        lvl = manager.permissions.set_level(device_id, level)
        dev = manager.registry.get(device_id)
        if dev:
            manager.registry.upsert({"address": dev["address"], "permission_level": int(lvl)})
        manager.audit_log.record(device_id, "set_permission", permission_level="ADMIN", details={"new_level": lvl.name})
        return {"device_id": device_id.upper(), "permission_level": lvl.name, "level": int(lvl)}

    @router.post("/devices/{device_id}/services")
    async def bt_inspect_services(device_id: str, payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        try:
            return await manager.reader.inspect_ble_device(
                device_id,
                read_readable=bool(body.get("read_readable", True)),
            )
        except PermissionDeniedError as exc:
            raise HTTPException(status_code=403, detail=str(exc))
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc))

    @router.post("/devices/{device_id}/read")
    async def bt_read_characteristic(device_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
        char_uuid = str(payload.get("characteristic_uuid") or "").strip()
        if not char_uuid:
            raise HTTPException(status_code=400, detail="characteristic_uuid obrigatorio")
        try:
            return await manager.reader.read_ble_characteristic(device_id, char_uuid)
        except PermissionDeniedError as exc:
            raise HTTPException(status_code=403, detail=str(exc))
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc))

    @router.get("/devices/{device_id}/telemetry")
    def bt_telemetry(device_id: str, limit: int = Query(default=50, ge=1, le=500)) -> dict[str, Any]:
        return {"device_id": device_id.upper(), "telemetry": manager.history.list_telemetry(device_id, limit=limit)}

    @router.get("/devices/{device_id}/configuration")
    def bt_get_config(device_id: str) -> dict[str, Any]:
        return {
            "device_id": device_id.upper(),
            "parameters": manager.config_reader.list_configurable_parameters(device_id),
            "history": manager.history.list_config_history(device_id, limit=30),
        }

    @router.post("/devices/{device_id}/configuration")
    async def bt_apply_config(device_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
        char_uuid = str(payload.get("characteristic_uuid") or "").strip()
        if not char_uuid or "new_value" not in payload:
            raise HTTPException(status_code=400, detail="characteristic_uuid e new_value obrigatorios")
        try:
            return await manager.config_writer.apply_ble_parameter(
                device_id,
                char_uuid,
                payload["new_value"],
                authorized=bool(payload.get("authorized", False)),
                authorized_by=str(payload.get("authorized_by") or "user"),
                min_value=payload.get("min_value"),
                max_value=payload.get("max_value"),
                with_response=bool(payload.get("with_response", True)),
                irreversible=bool(payload.get("irreversible", False)),
                confirm_irreversible=bool(payload.get("confirm_irreversible", False)),
            )
        except PermissionDeniedError as exc:
            raise HTTPException(status_code=403, detail=str(exc))
        except (ValueError, PermissionError) as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc))

    @router.post("/devices/{device_id}/configuration/rollback")
    async def bt_rollback_config(device_id: str, payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
        char_uuid = str(payload.get("characteristic_uuid") or "").strip()
        if not char_uuid:
            raise HTTPException(status_code=400, detail="characteristic_uuid obrigatorio")
        try:
            return await manager.rollback.rollback_last(
                device_id,
                char_uuid,
                authorized=bool(payload.get("authorized", False)),
                authorized_by=str(payload.get("authorized_by") or "user"),
            )
        except PermissionDeniedError as exc:
            raise HTTPException(status_code=403, detail=str(exc))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc))

    @router.get("/devices/{device_id}/history")
    def bt_device_history(device_id: str, limit: int = Query(default=50, ge=1, le=200)) -> dict[str, Any]:
        return {
            "device_id": device_id.upper(),
            "telemetry": manager.history.list_telemetry(device_id, limit=limit),
            "events": manager.history.list_events(device_id, limit=limit),
            "config_changes": manager.history.list_config_history(device_id, limit=limit),
            "audit_log": manager.audit_log.list_entries(device_id, limit=limit),
        }

    @router.get("/monitor")
    def bt_monitor_status() -> dict[str, Any]:
        return {"jobs": manager.monitor.status()}

    @router.post("/monitor/start")
    def bt_monitor_start(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
        device_id = str(payload.get("device_id") or "").strip()
        if not device_id:
            raise HTTPException(status_code=400, detail="device_id obrigatorio")
        try:
            cfg = MonitorJobConfig(
                device_id=device_id,
                interval_seconds=float(payload.get("interval_seconds", 30.0)),
                characteristic_uuids=payload.get("characteristic_uuids"),
                max_reconnect_attempts=int(payload.get("max_reconnect_attempts", 5)),
            )
            return manager.monitor.start(cfg)
        except PermissionDeniedError as exc:
            raise HTTPException(status_code=403, detail=str(exc))

    @router.post("/monitor/stop")
    def bt_monitor_stop(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
        device_id = str(payload.get("device_id") or "").strip()
        return {"device_id": device_id.upper(), "stopped": manager.monitor.stop(device_id)}

    @router.get("/diagnostics")
    async def bt_diagnostics() -> dict[str, Any]:
        return await manager.diagnostics()

    @router.post("/diagnostics/connection")
    async def bt_diag_conn(payload: dict[str, Any] = Body(...)) -> dict[str, Any]:
        address = str(payload.get("address") or "").strip()
        if not address:
            raise HTTPException(status_code=400, detail="address obrigatorio")
        return await manager.test_connection(address)

    @router.get("/logs")
    def bt_logs(limit: int = Query(default=100, ge=1, le=500)) -> dict[str, Any]:
        return {
            "audit_log": manager.audit_log.list_entries(limit=limit),
            "events": manager.history.list_events(limit=limit),
        }

    return router


def create_standalone_app(manager: Any | None = None) -> FastAPI:
    from .. import BluetoothManager

    mgr = manager or BluetoothManager()
    app = FastAPI(title="Bluetooth Gateway API", version="1.0.0")
    app.state.bt_manager = mgr
    app.include_router(create_bluetooth_router(mgr))
    return app
