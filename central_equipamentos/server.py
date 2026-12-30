"""Servidor FastAPI da Central Universal de Equipamentos."""

from __future__ import annotations

import hmac
import json
from pathlib import Path
from typing import Any

from . import __version__
from .audit_engine import AuditEngine
from .config import MIBS_DIR, REPORTS_DIR, STATIC_DIR, Settings, get_settings
from .database import Database
from .discovery.modbus import ModbusError, read_modbus_rtu, read_modbus_tcp
from .models import AuditResult, utc_now
from .oui import lookup_vendor
from .reports import list_reports
from .scheduler import MonitoringScheduler
from .security import validate_target
from .snmp_client import SnmpClient, SnmpError

try:
    from fastapi import Body, Depends, FastAPI, HTTPException, Query, Request
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, PlainTextResponse
except Exception as exc:  # pragma: no cover
    raise RuntimeError(
        "FastAPI nao instalado. Instale com: pip install fastapi uvicorn"
    ) from exc


def _snmp_client_for(engine: AuditEngine, payload: dict[str, Any]) -> SnmpClient:
    return SnmpClient(
        timeout=float(payload.get("timeout", engine.settings.snmp_timeout)),
        retries=int(payload.get("retries", engine.settings.snmp_retries)),
        settings=engine.settings,
    )


def _resolve_credential_for_request(
    engine: AuditEngine, payload: dict[str, Any]
) -> tuple[str, str, list[dict[str, Any]]]:
    """Retorna (version, community, v3_creds) a partir de payload/credencial."""
    version = str(payload.get("version") or "2c")
    community = str(payload.get("community") or "")
    v3_creds: list[dict[str, Any]] = []
    if payload.get("v3_credentials"):
        v3_creds = list(payload["v3_credentials"])
    cred_name = str(payload.get("credential_name") or "").strip()
    if cred_name:
        try:
            cred = engine.db.get_credential_secret(cred_name, engine.vault)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Falha ao abrir credencial: {exc}")
        if cred is None:
            raise HTTPException(status_code=404, detail=f"Credencial nao encontrada: {cred_name}")
        kind = cred.get("kind", "")
        secret = cred.get("secret") or {}
        if kind in ("snmp_v1", "snmp_v2c"):
            version = "1" if kind == "snmp_v1" else "2c"
            community = str(secret.get("community") or community)
        elif kind == "snmp_v3":
            version = "3"
            v3_creds.insert(
                0,
                {
                    "username": cred.get("username") or secret.get("username", ""),
                    "security_level": cred.get("security_level") or secret.get("security_level", "authPriv"),
                    "auth_protocol": cred.get("auth_protocol") or secret.get("auth_protocol", "SHA"),
                    "auth_password": secret.get("auth_password") or secret.get("password", ""),
                    "priv_protocol": cred.get("priv_protocol") or secret.get("priv_protocol", "AES"),
                    "priv_password": secret.get("priv_password") or secret.get("password", ""),
                },
            )
    if version != "3" and not community:
        community = "public"
    return version, community, v3_creds


def create_app(
    db: Database | None = None,
    settings: Settings | None = None,
    engine: AuditEngine | None = None,
    start_scheduler: bool = True,
) -> FastAPI:
    cfg = settings or get_settings()
    eng = engine or AuditEngine(db=db, settings=cfg)
    scheduler = MonitoringScheduler(eng)
    if start_scheduler:
        scheduler.start()

    app = FastAPI(
        title="Central Universal de Equipamentos",
        version=__version__,
        description="Descoberta, identificacao, auditoria e gerenciamento local de equipamentos.",
    )
    app.state.engine = eng
    app.state.scheduler = scheduler
    bt_manager = None
    try:
        from bluetooth import BluetoothManager
        from bluetooth.gateway.rest_api import create_bluetooth_router

        bt_manager = BluetoothManager()
        app.state.bluetooth = bt_manager
    except Exception:
        app.state.bluetooth = None

    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["*"],
    )

    def verify_token(request: Request) -> None:
        token = (eng.settings.api_token or "").strip()
        if not token:
            return
        provided = request.headers.get("x-api-token", "")
        auth = request.headers.get("authorization", "")
        if not provided and auth.lower().startswith("bearer "):
            provided = auth[7:].strip()
        if not provided or not hmac.compare_digest(provided, token):
            raise HTTPException(status_code=401, detail="Token de API invalido ou ausente")

    @app.on_event("shutdown")
    def _shutdown() -> None:
        scheduler.stop()
        if bt_manager is not None:
            try:
                bt_manager.monitor.stop_all()
            except Exception:
                pass

    # ------------------------------------------------------------------
    # Raiz e saude
    # ------------------------------------------------------------------
    @app.get("/", include_in_schema=False)
    def index() -> Any:
        html_path = STATIC_DIR / "index.html"
        if html_path.is_file():
            return FileResponse(str(html_path), media_type="text/html; charset=utf-8")
        return HTMLResponse("<h1>Central de Equipamentos</h1><p>UI nao encontrada em static/index.html</p>")

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        return {"status": "ok", "version": __version__, "time": utc_now()}

    @app.get("/api/status", dependencies=[Depends(verify_token)])
    def status() -> dict[str, Any]:
        data = eng.status()
        data["scheduler_running"] = scheduler.is_running()
        data["version"] = __version__
        return data

    # ------------------------------------------------------------------
    # Interfaces e descoberta
    # ------------------------------------------------------------------
    @app.get("/api/interfaces", dependencies=[Depends(verify_token)])
    def get_interfaces(refresh: bool = Query(default=True)) -> dict[str, Any]:
        if refresh:
            items = eng.detect_interfaces(save=True)
        else:
            items = eng.db.list_interfaces()
        return {"interfaces": [i.to_dict() for i in items], "count": len(items)}

    @app.post("/api/discover", dependencies=[Depends(verify_token)])
    def post_discover(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        adapter_id = str(body.get("adapter_id") or "lan")
        ctx = {k: v for k, v in body.items() if k != "adapter_id"}
        result = eng.discover(adapter_id, ctx)
        return result.to_dict()

    @app.get("/api/protocols", dependencies=[Depends(verify_token)])
    def get_protocols() -> dict[str, Any]:
        return {
            "discovery": eng.registry.list_discovery(),
            "protocols": eng.registry.list_protocols(),
            "stored": [p.to_dict() for p in eng.db.list_protocols()],
        }

    @app.post("/api/protocols/{proto_id}/probe", dependencies=[Depends(verify_token)])
    def probe_protocol(proto_id: str, payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        adapter = eng.registry.get_protocol(proto_id)
        if adapter is None:
            raise HTTPException(status_code=404, detail=f"Protocolo desconhecido: {proto_id}")
        target = str(body.get("target") or "")
        if not target:
            raise HTTPException(status_code=400, detail="Campo 'target' obrigatorio")
        opts = dict(body.get("options") or {})
        opts.setdefault("db", eng.db)
        return adapter.probe(target, opts)

    # ------------------------------------------------------------------
    # Dispositivos
    # ------------------------------------------------------------------
    @app.get("/api/devices", dependencies=[Depends(verify_token)])
    def list_devices(
        connection_type: str = Query(default=""),
        manufacturer: str = Query(default=""),
        status: str = Query(default=""),
        q: str = Query(default=""),
        limit: int = Query(default=500, ge=1, le=2000),
    ) -> dict[str, Any]:
        devices = eng.db.list_devices(
            connection_type=connection_type,
            manufacturer=manufacturer,
            status=status,
            query=q,
            limit=limit,
        )
        return {"devices": [d.to_dict(include_services=False) for d in devices], "count": len(devices)}

    @app.get("/api/devices/{uid}", dependencies=[Depends(verify_token)])
    def get_device(uid: str) -> dict[str, Any]:
        dev = eng.db.get_device(uid)
        if dev is None:
            raise HTTPException(status_code=404, detail=f"Dispositivo nao encontrado: {uid}")
        services = eng.db.list_services(uid)
        snmp_data = eng.db.list_snmp_data(uid)
        audits = eng.db.list_audits(limit=20, device_uid=uid)
        monitoring = [m for m in eng.db.list_monitoring() if m.get("device_uid") == uid]
        mib_matches = eng.mib_repo.match_device(
            manufacturer=dev.manufacturer,
            model=dev.model,
            sys_object_id=dev.sys_object_id,
            sys_descr=dev.sys_descr,
        )
        return {
            "device": dev.to_dict(),
            "services": [s.to_dict() for s in services],
            "snmp_data": [v.to_dict() for v in snmp_data],
            "audits": [a.to_dict() for a in audits],
            "monitoring": monitoring,
            "mib_matches": mib_matches,
        }

    @app.delete("/api/devices/{uid}", dependencies=[Depends(verify_token)])
    def delete_device(uid: str) -> dict[str, Any]:
        ok = eng.db.delete_device(uid)
        if not ok:
            raise HTTPException(status_code=404, detail=f"Dispositivo nao encontrado: {uid}")
        return {"deleted": True, "uid": uid}

    @app.post("/api/devices/{uid}/audit", dependencies=[Depends(verify_token)])
    def audit_device(uid: str, payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        opts = dict(body.get("options") or {})
        for key in ("do_snmp", "communities", "v3_credentials", "credential_name", "monitor", "monitor_interval", "probe_modbus", "snmp_timeout"):
            if key in body and key not in opts:
                opts[key] = body[key]
        result = eng.audit_device(uid, opts)
        return result.to_dict()

    @app.post("/api/audit", dependencies=[Depends(verify_token)])
    def audit_target(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        target = str(body.get("target") or "").strip()
        if not target:
            raise HTTPException(status_code=400, detail="Campo 'target' obrigatorio")
        opts = dict(body.get("options") or {})
        for key in ("do_snmp", "communities", "v3_credentials", "credential_name", "monitor", "monitor_interval", "probe_modbus", "snmp_timeout", "timeout"):
            if key in body and key not in opts:
                opts[key] = body[key]
        result = eng.audit_target(target, opts)
        return result.to_dict()

    @app.post("/api/audit/network", dependencies=[Depends(verify_token)])
    def audit_network(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        cidr = str(body.get("cidr") or "").strip()
        if not cidr:
            raise HTTPException(status_code=400, detail="Campo 'cidr' obrigatorio")
        opts = dict(body.get("options") or {})
        for key in ("do_snmp", "communities", "v3_credentials", "monitor", "monitor_interval", "probe_modbus"):
            if key in body and key not in opts:
                opts[key] = body[key]
        return eng.audit_network(cidr, opts)

    # ------------------------------------------------------------------
    # SNMP
    # ------------------------------------------------------------------
    @app.post("/api/devices/{uid}/snmp/get", dependencies=[Depends(verify_token)])
    def snmp_get_device(uid: str, payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        dev = eng.db.get_device(uid)
        if dev is None:
            raise HTTPException(status_code=404, detail=f"Dispositivo nao encontrado: {uid}")
        host = dev.ip or dev.address
        if not host:
            raise HTTPException(status_code=400, detail="Dispositivo sem endereco IP para SNMP")
        oids = body.get("oids") or ["1.3.6.1.2.1.1.1.0"]
        if isinstance(oids, str):
            oids = [oids]
        version, community, v3_creds = _resolve_credential_for_request(eng, body)
        client = _snmp_client_for(eng, body)
        try:
            values = client.get(
                host,
                [str(o) for o in oids],
                version=version,
                community=community,
                port=int(body.get("port", 161)),
                v3_creds=v3_creds[0] if version == "3" and v3_creds else None,
            )
        except SnmpError as exc:
            status_code = 403 if exc.kind == "security_blocked" else 502
            raise HTTPException(status_code=status_code, detail=str(exc))
        eng.db.replace_snmp_data(uid, values)
        return {"values": [v.to_dict() for v in values], "count": len(values)}

    @app.post("/api/devices/{uid}/snmp/walk", dependencies=[Depends(verify_token)])
    def snmp_walk_device(uid: str, payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        dev = eng.db.get_device(uid)
        if dev is None:
            raise HTTPException(status_code=404, detail=f"Dispositivo nao encontrado: {uid}")
        host = dev.ip or dev.address
        if not host:
            raise HTTPException(status_code=400, detail="Dispositivo sem endereco IP para SNMP")
        root = str(body.get("root_oid") or body.get("oid") or "1.3.6.1.2.1.1")
        version, community, v3_creds = _resolve_credential_for_request(eng, body)
        client = _snmp_client_for(eng, body)
        try:
            values = client.walk(
                host,
                root,
                version=version,
                community=community,
                port=int(body.get("port", 161)),
                max_rows=int(body.get("max_rows", 200)),
                v3_creds=v3_creds[0] if version == "3" and v3_creds else None,
            )
        except SnmpError as exc:
            raise HTTPException(status_code=502, detail=str(exc))
        eng.db.replace_snmp_data(uid, values)
        return {"values": [v.to_dict() for v in values], "count": len(values)}

    @app.post("/api/devices/{uid}/snmp/set", dependencies=[Depends(verify_token)])
    def snmp_set_device(uid: str, payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        dev = eng.db.get_device(uid)
        if dev is None:
            raise HTTPException(status_code=404, detail=f"Dispositivo nao encontrado: {uid}")
        host = dev.ip or dev.address
        if not host:
            raise HTTPException(status_code=400, detail="Dispositivo sem endereco IP para SNMP")
        oid = str(body.get("oid") or "")
        if not oid:
            raise HTTPException(status_code=400, detail="Campo 'oid' obrigatorio")
        version, community, v3_creds = _resolve_credential_for_request(eng, body)
        client = _snmp_client_for(eng, body)
        try:
            value = client.set(
                host,
                oid,
                body.get("value"),
                value_type=str(body.get("value_type") or "OCTET STRING"),
                version=version,
                community=community,
                port=int(body.get("port", 161)),
                v3_creds=v3_creds[0] if version == "3" and v3_creds else None,
                confirm=bool(body.get("confirm", False)),
                authorization=str(body.get("authorization") or ""),
            )
        except SnmpError as exc:
            status_code = 403 if exc.kind == "security_blocked" else 502
            raise HTTPException(status_code=status_code, detail=str(exc))
        return {"ok": True, "value": value.to_dict()}

    @app.post("/api/snmp/get", dependencies=[Depends(verify_token)])
    def snmp_get_target(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        target = str(body.get("target") or "").strip()
        if not target:
            raise HTTPException(status_code=400, detail="Campo 'target' obrigatorio")
        check = validate_target(target, settings=eng.settings, db=eng.db)
        if not check["allowed"]:
            raise HTTPException(status_code=403, detail=check["reason"])
        host = check["ip"] or check["host"]
        oids = body.get("oids") or ["1.3.6.1.2.1.1.1.0"]
        if isinstance(oids, str):
            oids = [oids]
        version, community, v3_creds = _resolve_credential_for_request(eng, body)
        client = _snmp_client_for(eng, body)
        try:
            values = client.get(
                host,
                [str(o) for o in oids],
                version=version,
                community=community,
                port=int(body.get("port", 161)),
                v3_creds=v3_creds[0] if version == "3" and v3_creds else None,
            )
        except SnmpError as exc:
            raise HTTPException(status_code=502, detail=str(exc))
        return {"values": [v.to_dict() for v in values], "count": len(values)}

    @app.post("/api/snmp/walk", dependencies=[Depends(verify_token)])
    def snmp_walk_target(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        target = str(body.get("target") or "").strip()
        if not target:
            raise HTTPException(status_code=400, detail="Campo 'target' obrigatorio")
        check = validate_target(target, settings=eng.settings, db=eng.db)
        if not check["allowed"]:
            raise HTTPException(status_code=403, detail=check["reason"])
        host = check["ip"] or check["host"]
        root = str(body.get("root_oid") or body.get("oid") or "1.3.6.1.2.1.1")
        version, community, v3_creds = _resolve_credential_for_request(eng, body)
        client = _snmp_client_for(eng, body)
        try:
            values = client.walk(
                host,
                root,
                version=version,
                community=community,
                port=int(body.get("port", 161)),
                max_rows=int(body.get("max_rows", 200)),
                v3_creds=v3_creds[0] if version == "3" and v3_creds else None,
            )
        except SnmpError as exc:
            raise HTTPException(status_code=502, detail=str(exc))
        return {"values": [v.to_dict() for v in values], "count": len(values)}

    # ------------------------------------------------------------------
    # MIB / OID
    # ------------------------------------------------------------------
    @app.get("/api/mib/search", dependencies=[Depends(verify_token)])
    def mib_search(
        q: str = Query(default=""),
        manufacturer: str = Query(default=""),
        model: str = Query(default=""),
        oid: str = Query(default=""),
        limit: int = Query(default=200, ge=1, le=2000),
    ) -> dict[str, Any]:
        entries = eng.mib_repo.search(query=q, manufacturer=manufacturer, model=model, oid=oid, limit=limit)
        return {"entries": [e.to_dict() for e in entries], "count": len(entries)}

    @app.get("/api/mib/stats", dependencies=[Depends(verify_token)])
    def mib_stats() -> dict[str, Any]:
        return eng.mib_repo.stats()

    @app.post("/api/mib/import", dependencies=[Depends(verify_token)])
    def mib_import(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        if body.get("text"):
            entries = eng.mib_repo.import_mib_text(str(body["text"]), name=str(body.get("name") or "custom"))
            return {"imported": len(entries), "entries": [e.to_dict() for e in entries[:100]]}
        raw_path = str(body.get("path") or "").strip()
        if not raw_path:
            raise HTTPException(status_code=400, detail="Informe 'text' ou 'path' de um arquivo MIB")
        path = Path(raw_path).expanduser().resolve()
        try:
            path.relative_to(MIBS_DIR.resolve())
        except Exception:
            raise HTTPException(status_code=400, detail=f"Arquivo MIB deve estar em {MIBS_DIR}")
        if not path.is_file():
            raise HTTPException(status_code=404, detail=f"Arquivo nao encontrado: {path}")
        entries = eng.mib_repo.import_mib_file(path)
        return {"imported": len(entries), "file": path.name, "entries": [e.to_dict() for e in entries[:100]]}

    @app.post("/api/mib/import-dir", dependencies=[Depends(verify_token)])
    def mib_import_dir() -> dict[str, Any]:
        return eng.mib_repo.import_directory()

    # ------------------------------------------------------------------
    # Auditorias e relatorios
    # ------------------------------------------------------------------
    @app.get("/api/audits", dependencies=[Depends(verify_token)])
    def get_audits(limit: int = Query(default=100, ge=1, le=500), device_uid: str = Query(default="")) -> dict[str, Any]:
        audits = eng.db.list_audits(limit=limit, device_uid=device_uid)
        return {"audits": [a.to_dict() for a in audits], "count": len(audits)}

    @app.get("/api/history", dependencies=[Depends(verify_token)])
    def get_history(limit: int = Query(default=100, ge=1, le=500)) -> dict[str, Any]:
        audits = eng.db.list_audits(limit=limit)
        return {"history": [a.to_dict() for a in audits], "count": len(audits)}

    @app.get("/api/audits/{audit_id}", dependencies=[Depends(verify_token)])
    def get_audit(audit_id: int) -> dict[str, Any]:
        audit = eng.db.get_audit(audit_id)
        if audit is None:
            raise HTTPException(status_code=404, detail=f"Auditoria nao encontrada: {audit_id}")
        return audit.to_dict()

    @app.get("/api/devices/{uid}/report", dependencies=[Depends(verify_token)])
    def device_report(uid: str, format: str = Query(default="json")) -> Any:
        report = eng.generate_report(uid)
        if "error" in report:
            raise HTTPException(status_code=404, detail=report["error"])
        fmt = (format or "json").lower()
        if fmt == "md":
            return PlainTextResponse(report["markdown"], media_type="text/markdown; charset=utf-8")
        if fmt == "html":
            return HTMLResponse(report["html"])
        return JSONResponse(report)

    @app.get("/api/reports", dependencies=[Depends(verify_token)])
    def get_reports() -> dict[str, Any]:
        items = list_reports(eng.reports_dir or REPORTS_DIR)
        return {"reports": items, "count": len(items)}

    @app.get("/api/reports/general", dependencies=[Depends(verify_token)])
    def general_report(format: str = Query(default="json")) -> Any:
        report = eng.generate_report(None)
        fmt = (format or "json").lower()
        if fmt == "md":
            return PlainTextResponse(report["markdown"], media_type="text/markdown; charset=utf-8")
        if fmt == "html":
            return HTMLResponse(report["html"])
        return JSONResponse(report)

    @app.get("/api/reports/{filename}", dependencies=[Depends(verify_token)])
    def get_report_file(filename: str) -> Any:
        safe = Path(filename).name
        base_dir = Path(eng.reports_dir) if eng.reports_dir else REPORTS_DIR
        path = (base_dir / safe).resolve()
        if not path.is_file():
            raise HTTPException(status_code=404, detail=f"Relatorio nao encontrado: {safe}")
        if path.suffix.lower() == ".md":
            return PlainTextResponse(path.read_text(encoding="utf-8"), media_type="text/markdown; charset=utf-8")
        if path.suffix.lower() == ".json":
            return JSONResponse(json.loads(path.read_text(encoding="utf-8")))
        return FileResponse(str(path))

    # ------------------------------------------------------------------
    # Monitoramento
    # ------------------------------------------------------------------
    @app.get("/api/monitoring", dependencies=[Depends(verify_token)])
    def list_monitoring() -> dict[str, Any]:
        items = eng.db.list_monitoring()
        return {"monitoring": items, "count": len(items), "scheduler_running": scheduler.is_running()}

    @app.post("/api/monitoring", dependencies=[Depends(verify_token)])
    def add_monitoring(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        uid = str(body.get("device_uid") or "").strip()
        if not uid:
            raise HTTPException(status_code=400, detail="Campo 'device_uid' obrigatorio")
        if eng.db.get_device(uid) is None:
            raise HTTPException(status_code=404, detail=f"Dispositivo nao encontrado: {uid}")
        interval = int(body.get("interval_seconds") or eng.settings.monitoring_interval_default)
        enabled = bool(body.get("enabled", True))
        eng.db.upsert_monitoring(uid, interval_seconds=interval, enabled=enabled)
        return {"ok": True, "device_uid": uid, "interval_seconds": interval, "enabled": enabled}

    @app.delete("/api/monitoring/{uid}", dependencies=[Depends(verify_token)])
    def remove_monitoring(uid: str) -> dict[str, Any]:
        ok = eng.db.delete_monitoring(uid)
        return {"deleted": ok, "device_uid": uid}

    # ------------------------------------------------------------------
    # Credenciais (cofre criptografado)
    # ------------------------------------------------------------------
    @app.get("/api/credentials", dependencies=[Depends(verify_token)])
    def list_credentials() -> dict[str, Any]:
        items = eng.db.list_credentials()
        return {"credentials": [c.to_dict() for c in items], "count": len(items)}

    @app.post("/api/credentials", dependencies=[Depends(verify_token)])
    def save_credential(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        name = str(body.get("name") or "").strip()
        if not name:
            raise HTTPException(status_code=400, detail="Campo 'name' obrigatorio")
        kind = str(body.get("kind") or "snmp_v2c")
        secret = body.get("secret")
        if not isinstance(secret, dict) or not secret:
            raise HTTPException(status_code=400, detail="Campo 'secret' (objeto) obrigatorio")
        try:
            cred_id = eng.db.save_credential(
                name=name,
                kind=kind,
                secret_payload=secret,
                vault=eng.vault,
                username=str(body.get("username") or ""),
                auth_protocol=str(body.get("auth_protocol") or ""),
                priv_protocol=str(body.get("priv_protocol") or ""),
                security_level=str(body.get("security_level") or ""),
                notes=str(body.get("notes") or ""),
            )
        except Exception as exc:
            raise HTTPException(status_code=500, detail=f"Falha ao salvar credencial: {exc}")
        return {"ok": True, "id": cred_id, "name": name, "kind": kind, "secret_stored_encrypted": True}

    @app.delete("/api/credentials/{name}", dependencies=[Depends(verify_token)])
    def delete_credential(name: str) -> dict[str, Any]:
        ok = eng.db.delete_credential(name)
        if not ok:
            raise HTTPException(status_code=404, detail=f"Credencial nao encontrada: {name}")
        return {"deleted": True, "name": name}

    # ------------------------------------------------------------------
    # Alvos remotos autorizados
    # ------------------------------------------------------------------
    @app.get("/api/remote-targets", dependencies=[Depends(verify_token)])
    def list_remote_targets() -> dict[str, Any]:
        db_items = eng.db.list_remote_targets()
        cfg_items = [t for t in (eng.settings.authorized_remote_targets or []) if t not in {i["target"] for i in db_items}]
        return {"targets": db_items, "config_targets": cfg_items}

    @app.post("/api/remote-targets", dependencies=[Depends(verify_token)])
    def add_remote_target(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        target = str(body.get("target") or "").strip().lower()
        if not target or "/" in target or " " in target:
            raise HTTPException(status_code=400, detail="Informe um hostname ou IP unico (sem faixa CIDR)")
        eng.db.add_remote_target(target, note=str(body.get("note") or ""))
        if target not in (eng.settings.authorized_remote_targets or []):
            eng.settings.authorized_remote_targets.append(target)
            eng.settings.save()
        return {"ok": True, "target": target}

    @app.delete("/api/remote-targets/{target:path}", dependencies=[Depends(verify_token)])
    def remove_remote_target(target: str) -> dict[str, Any]:
        t = target.strip().lower()
        removed_db = eng.db.remove_remote_target(t)
        removed_cfg = False
        if t in (eng.settings.authorized_remote_targets or []):
            eng.settings.authorized_remote_targets = [x for x in eng.settings.authorized_remote_targets if x != t]
            eng.settings.save()
            removed_cfg = True
        return {"deleted": removed_db or removed_cfg, "target": t}

    # ------------------------------------------------------------------
    # Configuracao
    # ------------------------------------------------------------------
    @app.get("/api/config", dependencies=[Depends(verify_token)])
    def get_config() -> dict[str, Any]:
        return eng.settings.to_dict(mask_secrets=True)

    @app.put("/api/config", dependencies=[Depends(verify_token)])
    def put_config(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        allowed = {
            "host", "port", "read_only", "allow_set", "snmp_timeout", "snmp_retries",
            "snmp_rate_limit_per_sec", "http_timeout", "max_concurrency", "max_scan_hosts",
            "monitoring_interval_default", "log_level", "authorized_remote_targets",
            "allowed_private_networks", "allowed_local_ports", "api_token",
        }
        for key, value in body.items():
            if key not in allowed:
                continue
            if key == "api_token" and value == "***":
                continue
            if key in ("port", "snmp_retries", "max_concurrency", "max_scan_hosts", "monitoring_interval_default"):
                try:
                    value = int(value)
                except Exception:
                    raise HTTPException(status_code=400, detail=f"Valor invalido para {key}")
            elif key in ("snmp_timeout", "snmp_rate_limit_per_sec", "http_timeout"):
                try:
                    value = float(value)
                except Exception:
                    raise HTTPException(status_code=400, detail=f"Valor invalido para {key}")
            elif key in ("read_only", "allow_set"):
                value = bool(value)
            setattr(eng.settings, key, value)
        eng.settings.save()
        return eng.settings.to_dict(mask_secrets=True)

    # ------------------------------------------------------------------
    # Modbus e utilitarios
    # ------------------------------------------------------------------
    @app.post("/api/modbus/read", dependencies=[Depends(verify_token)])
    def modbus_read(payload: dict[str, Any] | None = Body(default=None)) -> dict[str, Any]:
        body = payload or {}
        target = str(body.get("target") or "").strip()
        if not target:
            raise HTTPException(status_code=400, detail="Campo 'target' obrigatorio")
        transport = str(body.get("transport") or ("rtu" if target.lower().startswith(("com", "/dev/")) else "tcp")).lower()
        try:
            if transport == "rtu":
                data = read_modbus_rtu(
                    target,
                    baudrate=int(body.get("baudrate", 9600)),
                    parity=str(body.get("parity", "N")),
                    bytesize=int(body.get("bytesize", 8)),
                    stopbits=int(body.get("stopbits", 1)),
                    slave=int(body.get("slave", 1)),
                    function=int(body.get("function", 3)),
                    address=int(body.get("address", 0)),
                    quantity=int(body.get("quantity", 10)),
                    timeout=float(body.get("timeout", 1.0)),
                )
            else:
                check = validate_target(target, settings=eng.settings, db=eng.db)
                if not check["allowed"]:
                    raise HTTPException(status_code=403, detail=check["reason"])
                host = check["ip"] or check["host"]
                data = read_modbus_tcp(
                    host,
                    port=int(body.get("port", 502)),
                    unit_id=int(body.get("unit_id", 1)),
                    function=int(body.get("function", 3)),
                    address=int(body.get("address", 0)),
                    quantity=int(body.get("quantity", 10)),
                    timeout=float(body.get("timeout", 3.0)),
                )
            return {"ok": True, **data}
        except HTTPException:
            raise
        except ModbusError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        except Exception as exc:
            raise HTTPException(status_code=502, detail=str(exc))

    @app.get("/api/oui/lookup", dependencies=[Depends(verify_token)])
    def oui_lookup(mac: str = Query(default="")) -> dict[str, Any]:
        vendor, source = lookup_vendor(mac)
        return {"mac": mac, "vendor": vendor, "source": source}

    if bt_manager is not None:
        from bluetooth.gateway.rest_api import create_bluetooth_router

        app.include_router(create_bluetooth_router(bt_manager, dependencies=[Depends(verify_token)]))

    return app


def run_server(host: str | None = None, port: int | None = None) -> None:
    import uvicorn

    cfg = get_settings(reload=True)
    bind_host = host or cfg.host
    bind_port = int(port or cfg.port)
    app = create_app(settings=cfg, start_scheduler=True)
    uvicorn.run(app, host=bind_host, port=bind_port, log_level=cfg.log_level.lower())
