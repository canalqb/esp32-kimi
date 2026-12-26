"""Servico local automatico do Portal Engine (CanalQb).

O que ele faz sozinho:
- importa periodicamente os portais cadastrados no CanalQb (Supabase) e o
  refresh token do Google Drive ja autorizado no dispositivo;
- aprende/atualiza automaticamente os portais ativos (Playwright + modelo);
- sincroniza o conhecimento com o Google Drive;
- sobe a API HTTP local (porta 8790) e o servidor MCP Streamable HTTP (8788);
- pode ser instalado no autostart do Windows.

Segredos nunca sao gravados em logs: senhas e tokens ficam somente no cofre
local criptografado (`portal_engine/vault/`).
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import signal
import socket
import subprocess
import sys
import threading
import time
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

from .config import Config
from .core.engine import PortalEngine
from .integration.supabase_sync import SupabaseSync
from .security.permission_manager import normalize_permissions

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8790
DEFAULT_MCP_PORT = 8788
DEFAULT_MCP_RELAY_PORT = 8787
DEFAULT_SYNC_INTERVAL = 300
DEFAULT_DISCOVER_INTERVAL_HOURS = 24.0
AUTOSTART_NAME = "CanalQbPortalEngine.vbs"
LOGGER_NAME = "portal_engine.service"


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _parse_iso_epoch(value: Any) -> float:
    raw = str(value or "").strip()
    if not raw:
        return 0.0
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.timestamp()
    except ValueError:
        return 0.0


def _safe_error(exc: BaseException) -> str:
    return f"{type(exc).__name__}: {str(exc)[:240]}"


@dataclass
class AutoSettings:
    sync_interval: int = DEFAULT_SYNC_INTERVAL
    discover_interval_hours: float = DEFAULT_DISCOVER_INTERVAL_HOURS
    auto_discover: bool = True
    auto_drive: bool = True
    max_pages: Optional[int] = None
    max_depth: Optional[int] = None
    include_screenshots: bool = True
    allow_safe_clicks: bool = False
    explore_dynamic: bool = True
    max_safe_clicks: int = 3

    def public(self) -> Dict[str, Any]:
        return asdict(self)


class AutoState:
    """Estado observavel do servico automatico (sem segredos)."""

    def __init__(self, settings: AutoSettings):
        self.settings = settings
        self._lock = threading.RLock()
        self.started_at = now_iso()
        self.last_sync_at: Optional[str] = None
        self.last_sync: Optional[Dict[str, Any]] = None
        self.last_discover_at: Optional[str] = None
        self.last_discover: Optional[Dict[str, Any]] = None
        self.last_drive_at: Optional[str] = None
        self.last_drive: Optional[Dict[str, Any]] = None
        self.discovering = False
        self.current_portal: Optional[str] = None
        self.current_stage = ""
        self.sync_count = 0
        self.discover_count = 0
        self.next_sync_at: Optional[str] = None
        self.next_discover_at: Optional[str] = None
        self.errors: List[Dict[str, Any]] = []
        self.portals: Dict[str, Dict[str, Any]] = {}
        self.auth_challenges: List[Dict[str, Any]] = []

    def add_error(self, where: str, message: str) -> None:
        with self._lock:
            self.errors.append({"at": now_iso(), "where": where, "error": str(message)[:300]})
            self.errors = self.errors[-20:]

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "running": True,
                "started_at": self.started_at,
                "settings": self.settings.public(),
                "last_sync_at": self.last_sync_at,
                "last_sync": self.last_sync,
                "last_discover_at": self.last_discover_at,
                "last_discover": self.last_discover,
                "last_drive_at": self.last_drive_at,
                "last_drive": self.last_drive,
                "discovering": self.discovering,
                "current_portal": self.current_portal,
                "current_stage": self.current_stage,
                "sync_count": self.sync_count,
                "discover_count": self.discover_count,
                "next_sync_at": self.next_sync_at,
                "next_discover_at": self.next_discover_at,
                "errors": list(self.errors),
                "portals": dict(self.portals),
                "auth_challenges": list(self.auth_challenges),
            }


class AutoWorker:
    """Loop em segundo plano: sync com Supabase, descoberta automatica e Drive."""

    def __init__(
        self,
        engine: PortalEngine,
        state: AutoState,
        sync_fn: Optional[Callable[[PortalEngine], Dict[str, Any]]] = None,
        logger: Optional[logging.Logger] = None,
    ):
        self.engine = engine
        self.state = state
        self.log = logger or logging.getLogger(LOGGER_NAME)
        self.sync_fn = sync_fn or (lambda eng: SupabaseSync(eng.config).sync_all(eng))
        self._sync_lock = threading.Lock()
        self._discover_lock = threading.Lock()
        self._drive_lock = threading.Lock()
        self._stop = threading.Event()
        self._wake = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._pending_sync = False
        self._pending_discover = False
        self._pending_portal: Optional[str] = None

    # -- ciclo de vida ----------------------------------------------------
    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop.clear()
        self._thread = threading.Thread(target=self._loop, name="portal-engine-auto", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        self._wake.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=5)

    def trigger_sync(self) -> None:
        self._pending_sync = True
        self._wake.set()

    def trigger_discover(self, portal_id: Optional[str] = None) -> None:
        self._pending_portal = portal_id
        self._pending_discover = True
        self._wake.set()

    def trigger_cycle(self) -> None:
        self._pending_sync = True
        self._pending_discover = True
        self._wake.set()

    def _loop(self) -> None:
        settings = self.state.settings
        next_sync = 0.0
        next_discover = 0.0
        while not self._stop.is_set():
            try:
                now = time.time()
                if self._pending_sync or now >= next_sync:
                    self._pending_sync = False
                    self.sync_now()
                    next_sync = time.time() + max(30, int(settings.sync_interval))
                    with self.state._lock:
                        self.state.next_sync_at = datetime.fromtimestamp(next_sync, timezone.utc).isoformat()
                    if settings.auto_discover and not self._pending_discover:
                        self.discover_pending()
                        next_discover = time.time() + max(60.0, float(settings.discover_interval_hours) * 3600.0)
                        with self.state._lock:
                            self.state.next_discover_at = datetime.fromtimestamp(next_discover, timezone.utc).isoformat()
                    if settings.auto_drive and self.engine.drive_client:
                        self.sync_drive_now()
                if self._pending_discover:
                    pid = self._pending_portal
                    self._pending_portal = None
                    self._pending_discover = False
                    if pid:
                        self.discover_now(pid, refresh=True, sync_drive=settings.auto_drive, trigger="manual")
                    else:
                        self.discover_pending()
                        if settings.auto_drive and self.engine.drive_client:
                            self.sync_drive_now()
                    next_discover = time.time() + max(60.0, float(settings.discover_interval_hours) * 3600.0)
                    with self.state._lock:
                        self.state.next_discover_at = datetime.fromtimestamp(next_discover, timezone.utc).isoformat()
                elif settings.auto_discover and time.time() >= next_discover:
                    self.discover_pending()
                    if settings.auto_drive and self.engine.drive_client:
                        self.sync_drive_now()
                    next_discover = time.time() + max(60.0, float(settings.discover_interval_hours) * 3600.0)
                    with self.state._lock:
                        self.state.next_discover_at = datetime.fromtimestamp(next_discover, timezone.utc).isoformat()
                now = time.time()
                waits = [next_sync]
                if settings.auto_discover:
                    waits.append(next_discover)
                wait = max(1.0, min(30.0, min(waits) - now))
            except Exception as exc:  # loop nunca morre
                self.state.add_error("worker", _safe_error(exc))
                self.log.exception("erro no ciclo automatico")
                wait = 15.0
            self._wake.wait(timeout=wait)
            self._wake.clear()

    # -- operacoes --------------------------------------------------------
    def sync_now(self) -> Dict[str, Any]:
        if not self._sync_lock.acquire(blocking=False):
            return {"ok": False, "busy": True, "error": "sincronizacao ja em andamento"}
        try:
            with self.state._lock:
                self.state.current_stage = "sincronizando CanalQb"
            res = self.sync_fn(self.engine)
            if not isinstance(res, dict):
                res = {"ok": False, "error": "resposta invalida da sincronizacao"}
            with self.state._lock:
                self.state.last_sync_at = now_iso()
                self.state.last_sync = self._summarize_sync(res)
                self.state.sync_count += 1
            if not res.get("ok"):
                self.state.add_error("sync", str(res.get("error") or "sincronizacao parcial"))
            self._refresh_auth_challenges()
            self.log.info(
                "sync concluido: portals_imported=%s portals_updated=%s drive_authorized=%s",
                len(((res.get("portals_sync") or {}).get("imported") or [])),
                len(((res.get("portals_sync") or {}).get("updated") or [])),
                bool((res.get("drive_sync") or {}).get("authorized")),
            )
            if self.state.settings.auto_discover and res.get("ok"):
                ps = res.get("portals_sync") or {}
                pending_ids: List[str] = []
                for raw in list(ps.get("imported") or []) + list(ps.get("updated") or []):
                    pid = raw.get("id") if isinstance(raw, dict) else str(raw)
                    if not pid or pid in pending_ids:
                        continue
                    portal = self.engine.db.get_portal(pid)
                    if portal and (portal.get("metadata") or {}).get("needs_discovery"):
                        pending_ids.append(pid)
                if pending_ids:
                    res["discovery_portals"] = pending_ids
                    thread_alive = bool(self._thread and self._thread.is_alive())
                    if thread_alive:
                        self.trigger_discover(pending_ids[0] if len(pending_ids) == 1 else None)
                        res["discovery_queued"] = True
                    else:
                        summaries = []
                        for pid in pending_ids:
                            d = self.discover_now(
                                pid, refresh=bool(self.engine.db.list_pages(pid)),
                                sync_drive=False, trigger="sync",
                            )
                            summaries.append({
                                k: d.get(k) for k in (
                                    "ok", "portal_id", "pages_discovered", "blocked",
                                    "requires_admin", "status", "auth_challenge", "error",
                                )
                            })
                        res["discovery"] = summaries
            return res
        except Exception as exc:
            res = {"ok": False, "error": _safe_error(exc)}
            with self.state._lock:
                self.state.last_sync_at = now_iso()
                self.state.last_sync = self._summarize_sync(res)
                self.state.sync_count += 1
            self.state.add_error("sync", res["error"])
            self.log.warning("sync falhou: %s", res["error"])
            return res
        finally:
            with self.state._lock:
                self.state.current_stage = ""
            self._sync_lock.release()

    def _summarize_sync(self, res: Dict[str, Any]) -> Dict[str, Any]:
        ps = res.get("portals_sync") or {}
        ds = res.get("drive_sync") or {}

        def _names(value: Any) -> List[Any]:
            if isinstance(value, list):
                return [x.get("slug") or x.get("name") if isinstance(x, dict) else x for x in value]
            return []

        def _count(value: Any) -> int:
            if isinstance(value, int):
                return value
            return len(value or [])

        return {
            "ok": bool(res.get("ok")),
            "at": res.get("at") or now_iso(),
            "error": res.get("error") or "",
            "portals": {
                "ok": bool(ps.get("ok")),
                "error": ps.get("error") or "",
                "count": ps.get("count", 0),
                "imported": _names(ps.get("imported")),
                "updated": _names(ps.get("updated")),
                "unchanged": _count(ps.get("unchanged")),
                "skipped": _count(ps.get("skipped")),
                "errors": ps.get("errors") or [],
            },
            "drive": {
                "ok": bool(ds.get("ok")),
                "authorized": bool(ds.get("authorized")),
                "updated": bool(ds.get("updated")),
                "account_email": ds.get("account_email") or "",
                "error": ds.get("error") or "",
            },
        }

    def sync_drive_now(self) -> Dict[str, Any]:
        if not self._drive_lock.acquire(blocking=False):
            return {"ok": False, "busy": True, "error": "sincronizacao com Drive ja em andamento"}
        try:
            if not self.engine.drive_client:
                res = {"ok": False, "error": "Google Drive nao autorizado"}
                with self.state._lock:
                    self.state.last_drive_at = now_iso()
                    self.state.last_drive = res
                return res
            with self.state._lock:
                self.state.current_stage = "sincronizando Google Drive"
            raw = self.engine.sync_drive()
            portals = []
            for item in raw.get("portals") or []:
                portals.append({
                    "portal_id": item.get("portal_id"),
                    "ok": bool(item.get("ok")),
                    "count": item.get("count", 0),
                    "error": item.get("error") or "",
                })
            res = {
                "ok": bool(raw.get("ok")),
                "count": raw.get("count", len(portals)),
                "folder": raw.get("folder") or self.engine.config.drive_folder,
                "portals": portals,
                "error": raw.get("error") or "",
            }
            with self.state._lock:
                self.state.last_drive_at = now_iso()
                self.state.last_drive = res
            if not res["ok"]:
                self.state.add_error("drive", res["error"] or "falha ao sincronizar Drive")
            self.log.info("drive sync: ok=%s count=%s folder=%s", res["ok"], res["count"], res["folder"])
            return res
        except Exception as exc:
            res = {"ok": False, "error": _safe_error(exc)}
            with self.state._lock:
                self.state.last_drive_at = now_iso()
                self.state.last_drive = res
            self.state.add_error("drive", res["error"])
            self.log.warning("drive sync falhou: %s", res["error"])
            return res
        finally:
            with self.state._lock:
                self.state.current_stage = ""
            self._drive_lock.release()

    def _refresh_auth_challenges(self) -> List[Dict[str, Any]]:
        try:
            items = self.engine.auth.list(status="pending", limit=200)
        except Exception:
            items = []
        safe_items = [{
            "id": c.get("id"), "portal_id": c.get("portal_id"), "kind": c.get("kind"),
            "status": c.get("status"), "message": c.get("message"), "url": c.get("url"),
            "created_at": c.get("created_at"), "expires_at": c.get("expires_at"),
        } for c in items]
        with self.state._lock:
            self.state.auth_challenges = safe_items
        return safe_items

    def _portal_needs_discovery(self, portal: Dict[str, Any], force: bool = False) -> bool:
        if force:
            return True
        meta = portal.get("metadata") or {}
        if meta.get("supabase_active") is False:
            return False
        perms = normalize_permissions(portal.get("permissions"))
        if perms.get("max_level") == "none":
            return False
        if portal.get("status") in {"blocked", "needs_admin_auth", "auth_rejected"}:
            return False
        pages = self.engine.db.list_pages(portal["id"])
        if meta.get("needs_discovery") or not pages:
            return True
        last = _parse_iso_epoch(portal.get("last_discovered_at"))
        interval = max(60.0, float(self.state.settings.discover_interval_hours) * 3600.0)
        return not last or (time.time() - last) > interval

    def discover_pending(self, force: bool = False) -> List[Dict[str, Any]]:
        results: List[Dict[str, Any]] = []
        for portal in self.engine.db.list_portals():
            if self._stop.is_set():
                break
            if not self._portal_needs_discovery(portal, force=force):
                continue
            results.append(self.discover_now(
                portal["id"], refresh=bool(self.engine.db.list_pages(portal["id"])),
                sync_drive=False, trigger="auto",
            ))
        return results

    def discover_now(
        self,
        portal_id: str,
        *,
        refresh: bool = False,
        sync_drive: Optional[bool] = None,
        max_pages: Optional[int] = None,
        max_depth: Optional[int] = None,
        include_screenshots: Optional[bool] = None,
        allow_safe_clicks: Optional[bool] = None,
        explore_dynamic: Optional[bool] = None,
        max_safe_clicks: Optional[int] = None,
        login: bool = True,
        trigger: str = "manual",
    ) -> Dict[str, Any]:
        if not self._discover_lock.acquire(blocking=False):
            return {"ok": False, "busy": True, "error": "Outra descoberta ja esta em andamento"}
        settings = self.state.settings
        try:
            portal = self.engine.db.get_portal(portal_id)
            if not portal:
                raise ValueError(f"Portal nao encontrado: {portal_id}")
            with self.state._lock:
                self.state.discovering = True
                self.state.current_portal = portal_id
                self.state.current_stage = "descobrindo portal"
            res = self.engine.discover_portal(
                portal_id,
                max_pages=max_pages if max_pages is not None else settings.max_pages,
                max_depth=max_depth if max_depth is not None else settings.max_depth,
                include_screenshots=settings.include_screenshots if include_screenshots is None else bool(include_screenshots),
                allow_safe_clicks=settings.allow_safe_clicks if allow_safe_clicks is None else bool(allow_safe_clicks),
                explore_dynamic=settings.explore_dynamic if explore_dynamic is None else bool(explore_dynamic),
                max_safe_clicks=settings.max_safe_clicks if max_safe_clicks is None else int(max_safe_clicks),
                login=login,
                sync_drive=False,
                refresh=refresh,
            )
            fresh = self.engine.db.get_portal(portal_id) or portal
            meta = dict(fresh.get("metadata") or {})
            ok = bool(res.get("ok"))
            blocked = bool(res.get("blocked"))
            requires_admin = bool(res.get("requires_admin"))
            challenge = res.get("auth_challenge")
            meta["needs_discovery"] = not (ok or blocked or requires_admin)
            if requires_admin or challenge:
                meta["auth_challenge"] = challenge
            else:
                meta.pop("auth_challenge", None)
            meta["last_auto_discovery"] = {
                "at": now_iso(), "ok": ok, "blocked": blocked,
                "requires_admin": requires_admin,
                "pages": res.get("pages_discovered", 0), "trigger": trigger,
                "auth_challenge_id": (challenge or {}).get("id") if isinstance(challenge, dict) else None,
            }
            self.engine.db.update_portal(portal_id, metadata=meta, updated_at=now_iso())

            drive_res = None
            if (settings.auto_drive if sync_drive is None else bool(sync_drive)) and self.engine.drive_client:
                with self.state._lock:
                    self.state.current_stage = "sincronizando Google Drive"
                drive_res = self.sync_drive_now()
                res["drive_after_discovery"] = drive_res

            login_info = res.get("login") or {}
            summary = {
                "ok": ok,
                "portal_id": portal_id,
                "pages_discovered": res.get("pages_discovered", 0),
                "pages_new": res.get("pages_new", 0),
                "pages_updated": res.get("pages_updated", 0),
                "elements": res.get("elements", 0),
                "workflows": res.get("workflows", 0),
                "rules": res.get("rules", 0),
                "confidence": res.get("confidence"),
                "model_used": res.get("model_used") or "",
                "blocked": blocked,
                "requires_admin": requires_admin,
                "auth_challenge": challenge,
                "status": res.get("status") or "",
                "login_ok": bool(login_info.get("ok")),
                "login_message": str(login_info.get("message") or "")[:200],
                "error": str(res.get("error") or res.get("message") or "")[:240],
            }
            with self.state._lock:
                self.state.last_discover_at = now_iso()
                self.state.last_discover = summary
                self.state.discover_count += 1
                self.state.portals[portal_id] = {
                    "last_discover_at": self.state.last_discover_at,
                    "last_result": summary,
                    "requires_admin": requires_admin,
                    "auth_challenge": challenge,
                    "error": summary["error"],
                }
            self._refresh_auth_challenges()
            if requires_admin:
                self.state.add_error(f"discover:{portal_id}", summary["error"] or "aprovacao do admin necessaria")
            elif not ok:
                self.state.add_error(f"discover:{portal_id}", summary["error"] or ("login bloqueado" if blocked else "descoberta falhou"))
            self.log.info(
                "descoberta portal=%s ok=%s pages=%s new=%s updated=%s blocked=%s requires_admin=%s",
                portal_id, ok, summary["pages_discovered"], summary["pages_new"], summary["pages_updated"], blocked, requires_admin,
            )
            return res
        except Exception as exc:
            err = _safe_error(exc)
            self.state.add_error(f"discover:{portal_id}", err)
            with self.state._lock:
                self.state.last_discover_at = now_iso()
                self.state.last_discover = {"ok": False, "portal_id": portal_id, "error": err}
                self.state.portals[portal_id] = {"last_discover_at": self.state.last_discover_at, "last_discover": {"ok": False, "error": err}, "error": err}
            self.log.warning("descoberta portal=%s falhou: %s", portal_id, err)
            return {"ok": False, "portal_id": portal_id, "error": err}
        finally:
            self._refresh_auth_challenges()
            with self.state._lock:
                self.state.discovering = False
                self.state.current_portal = None
                self.state.current_stage = ""
            self._discover_lock.release()

    def run_once(self, discover: bool = False) -> Dict[str, Any]:
        sync_res = self.sync_now()
        discovered: List[Dict[str, Any]] = []
        if discover and self.state.settings.auto_discover:
            discovered = self.discover_pending(force=False)
        drive_res = None
        if self.state.settings.auto_drive and self.engine.drive_client:
            drive_res = self.sync_drive_now()
        return {
            "ok": bool(sync_res.get("ok")) and all(bool(d.get("ok")) for d in discovered),
            "at": now_iso(),
            "sync": self.state.snapshot().get("last_sync"),
            "discovered": [
                {k: d.get(k) for k in ("ok", "portal_id", "pages_discovered", "pages_new", "pages_updated", "blocked", "requires_admin", "auth_challenge", "status", "error")}
                for d in discovered
            ],
            "drive": drive_res,
            "auth_challenges": self._refresh_auth_challenges(),
            "status": self.engine.status(),
        }


# -- servico / autostart ---------------------------------------------------

def _setup_logging(config: Config) -> logging.Logger:
    logger = logging.getLogger(LOGGER_NAME)
    logger.setLevel(logging.INFO)
    if logger.handlers:
        return logger
    try:
        config.logs_dir.mkdir(parents=True, exist_ok=True)
        handler: logging.Handler = RotatingFileHandler(
            config.logs_dir / "service.log", maxBytes=2_000_000, backupCount=3, encoding="utf-8"
        )
    except OSError:
        handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    logger.addHandler(handler)
    logger.propagate = False
    return logger


def _pid_path(config: Config) -> Path:
    return config.data_dir / "service.pid"


def _pid_alive(pid: int) -> bool:
    if pid <= 0:
        return False
    if os.name == "nt":
        try:
            import ctypes

            PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
            handle = ctypes.windll.kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))
            if not handle:
                return False
            ctypes.windll.kernel32.CloseHandle(handle)
            return True
        except Exception:
            return False
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def _read_pid(config: Config) -> int:
    try:
        return int(_pid_path(config).read_text(encoding="utf-8").strip())
    except (OSError, ValueError):
        return 0


def _write_pid(config: Config, pid: int) -> None:
    path = _pid_path(config)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(str(pid), encoding="utf-8")


def _remove_pid(config: Config) -> None:
    try:
        _pid_path(config).unlink()
    except OSError:
        pass


def _port_in_use(host: str, port: int) -> bool:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.settimeout(0.5)
            return s.connect_ex((host, port)) == 0
    except OSError:
        return False


def _startup_dir() -> Path:
    appdata = os.environ.get("APPDATA")
    if appdata:
        return Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup"
    return Path.home() / ".config" / "autostart"


def _pythonw_executable() -> str:
    exe = Path(sys.executable)
    if os.name == "nt" and exe.name.lower() == "python.exe":
        cand = exe.with_name("pythonw.exe")
        if cand.exists():
            return str(cand)
    return str(exe)


def install_autostart(config: Config, host: str = DEFAULT_HOST, port: int = DEFAULT_PORT) -> Dict[str, Any]:
    if os.name != "nt":
        return {"ok": False, "error": "autostart automatico implementado apenas para Windows"}
    startup = _startup_dir()
    startup.mkdir(parents=True, exist_ok=True)
    target = startup / AUTOSTART_NAME
    python_exe = _pythonw_executable()
    root = str(config.root_dir)
    cmd = f'"{python_exe}" -m portal_engine service --host {host} --port {int(port)}'
    cmd_vbs = cmd.replace('"', '""')
    vbs = (
        'Set WshShell = CreateObject("WScript.Shell")\r\n'
        f'WshShell.CurrentDirectory = "{root}"\r\n'
        f'WshShell.Run "{cmd_vbs}", 0, False\r\n'
    )
    # newline="\n" evita a traducao automatica do Windows para \r\r\n
    target.write_text(vbs, encoding="utf-8", newline="\n")
    return {"ok": True, "installed": True, "path": str(target), "python": python_exe, "root": root, "host": host, "port": int(port)}


def uninstall_autostart() -> Dict[str, Any]:
    target = _startup_dir() / AUTOSTART_NAME
    removed = False
    try:
        if target.exists():
            target.unlink()
            removed = True
    except OSError as exc:
        return {"ok": False, "error": _safe_error(exc)}
    return {"ok": True, "removed": removed, "path": str(target)}


def stop_service(config: Config) -> Dict[str, Any]:
    pid = _read_pid(config)
    if not pid or not _pid_alive(pid):
        _remove_pid(config)
        return {"ok": True, "running": False, "stopped": False}
    try:
        if os.name == "nt":
            subprocess.run(
                ["taskkill", "/PID", str(pid), "/T", "/F"],
                capture_output=True, timeout=15,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        else:
            os.kill(pid, signal.SIGTERM)
    except Exception as exc:
        return {"ok": False, "running": True, "pid": pid, "error": _safe_error(exc)}
    _remove_pid(config)
    return {"ok": True, "running": False, "stopped": True, "pid": pid}


def service_status(config: Config, host: str = DEFAULT_HOST, port: int = DEFAULT_PORT) -> Dict[str, Any]:
    pid = _read_pid(config)
    alive = bool(pid and _pid_alive(pid))
    out: Dict[str, Any] = {"ok": True, "running": alive, "pid": pid if alive else 0, "host": host, "port": int(port)}
    if alive:
        try:
            import requests

            resp = requests.get(f"http://{host}:{int(port)}/auto/status", timeout=4)
            if resp.status_code == 200:
                out["api"] = True
                out["status"] = resp.json()
            else:
                out["api"] = False
                out["http_status"] = resp.status_code
        except Exception as exc:
            out["api"] = False
            out["error"] = _safe_error(exc)
    return out


class _McpSupervisor:
    """Mantem o servidor MCP Streamable HTTP rodando junto ao servico."""

    def __init__(self, config: Config, host: str, port: int, logger: logging.Logger):
        self.config = config
        self.host = host
        self.port = int(port)
        self.log = logger
        self._stop = threading.Event()
        self._proc: Optional[subprocess.Popen] = None
        self._thread: Optional[threading.Thread] = None
        self._log_fh = None

    def start(self) -> None:
        if _port_in_use(self.host, self.port):
            self.log.warning("MCP: porta %s:%s ja esta em uso; MCP nao sera iniciado pelo servico", self.host, self.port)
            return
        self._thread = threading.Thread(target=self._run, name="portal-engine-mcp", daemon=True)
        self._thread.start()

    def _run(self) -> None:
        restarts = 0
        log_path = self.config.logs_dir / "mcp.log"
        try:
            self._log_fh = open(log_path, "a", encoding="utf-8", errors="ignore")
        except OSError:
            self._log_fh = None
        while not self._stop.is_set():
            cmd = [
                sys.executable, "-m", "portal_engine",
                "--data-dir", str(self.config.data_dir),
                "--vault-dir", str(self.config.vault_dir),
                "--model", self.config.model_mode,
                "mcp", "--transport", "streamable-http", "--host", self.host, "--port", str(self.port),
            ]
            try:
                self._proc = subprocess.Popen(
                    cmd, cwd=str(self.config.root_dir),
                    stdout=self._log_fh or subprocess.DEVNULL,
                    stderr=subprocess.STDOUT,
                    creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0,
                )
                self.log.info("MCP iniciado em http://%s:%s/mcp (pid=%s)", self.host, self.port, self._proc.pid)
            except Exception as exc:
                self.log.warning("MCP falhou ao iniciar: %s", _safe_error(exc))
                return
            while not self._stop.is_set() and self._proc.poll() is None:
                self._stop.wait(1.0)
            if self._stop.is_set():
                break
            restarts += 1
            self.log.warning("MCP encerrou inesperadamente (code=%s); reinicio %s/5", self._proc.returncode, restarts)
            if restarts >= 5:
                break
            self._stop.wait(5.0)

    def stop(self) -> None:
        self._stop.set()
        proc = self._proc
        if proc and proc.poll() is None:
            try:
                proc.terminate()
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
            except Exception:
                pass
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=3)
        if self._log_fh:
            try:
                self._log_fh.close()
            except OSError:
                pass
            self._log_fh = None


class _McpOAuthRelay:
    """Relay local 127.0.0.1:8787 para provedores que exigem retorno em localhost (ex.: Base44)."""

    def __init__(self, host: str, port: int, logger: logging.Logger):
        self.host = host
        self.port = int(port)
        self.log = logger
        self._httpd = None
        self._thread: Optional[threading.Thread] = None

    def start(self) -> None:
        if _port_in_use(self.host, self.port):
            self.log.info("MCP OAuth relay: porta %s:%s ja em uso; usando o relay existente", self.host, self.port)
            return
        try:
            import importlib.util

            relay_path = Path(__file__).resolve().parent.parent / "ferramentas" / "mcp_oauth_relay.py"
            spec = importlib.util.spec_from_file_location("canalqb_mcp_oauth_relay", str(relay_path))
            if spec is None or spec.loader is None:
                raise RuntimeError("modulo do relay nao encontrado")
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            mod.RelayHandler.callback_url = os.environ.get("CANALQB_MCP_CALLBACK", mod.DEFAULT_CALLBACK)
            self._httpd = mod.ThreadingHTTPServer((self.host, self.port), mod.RelayHandler)
            self._httpd.daemon_threads = True
            self._thread = threading.Thread(target=self._httpd.serve_forever, name="mcp-oauth-relay", daemon=True)
            self._thread.start()
            self.log.info("MCP OAuth relay iniciado em http://%s:%s/oauth/callback", self.host, self.port)
        except Exception as exc:
            self.log.warning("MCP OAuth relay falhou: %s", _safe_error(exc))
            self._httpd = None

    def stop(self) -> None:
        httpd = self._httpd
        if httpd is not None:
            try:
                httpd.shutdown()
                httpd.server_close()
            except Exception:
                pass
            self._httpd = None
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=3)


def run_service(config: Config, args: argparse.Namespace) -> int:
    host = getattr(args, "host", DEFAULT_HOST) or DEFAULT_HOST
    port = int(getattr(args, "port", DEFAULT_PORT) or DEFAULT_PORT)

    if getattr(args, "install_autostart", False) or getattr(args, "install_only", False):
        res = install_autostart(config, host=host, port=port)
        print(json.dumps(res, ensure_ascii=False, indent=2))
        if not res.get("ok") or getattr(args, "install_only", False):
            return 0 if res.get("ok") else 1
    if getattr(args, "uninstall_autostart", False):
        print(json.dumps(uninstall_autostart(), ensure_ascii=False, indent=2))
        return 0
    if getattr(args, "status", False):
        print(json.dumps(service_status(config, host=host, port=port), ensure_ascii=False, indent=2, default=str))
        return 0
    if getattr(args, "stop", False):
        print(json.dumps(stop_service(config), ensure_ascii=False, indent=2))
        return 0

    settings = AutoSettings(
        sync_interval=max(30, int(getattr(args, "sync_interval", DEFAULT_SYNC_INTERVAL) or DEFAULT_SYNC_INTERVAL)),
        discover_interval_hours=max(0.05, float(getattr(args, "discover_interval_hours", DEFAULT_DISCOVER_INTERVAL_HOURS) or DEFAULT_DISCOVER_INTERVAL_HOURS)),
        auto_discover=not getattr(args, "no_auto_discover", False),
        auto_drive=not getattr(args, "no_auto_drive", False),
        max_pages=getattr(args, "max_pages", None),
        max_depth=getattr(args, "max_depth", None),
        include_screenshots=not getattr(args, "no_screenshots", False),
        allow_safe_clicks=bool(getattr(args, "safe_clicks", False)),
        explore_dynamic=not getattr(args, "no_explore_dynamic", False),
        max_safe_clicks=int(getattr(args, "max_safe_clicks", 3) or 3),
    )
    logger = _setup_logging(config)
    engine = PortalEngine(config)
    state = AutoState(settings)
    worker = AutoWorker(engine, state, logger=logger)

    if getattr(args, "once", False):
        try:
            res = worker.run_once(discover=bool(getattr(args, "discover", False)))
            print(json.dumps(res, ensure_ascii=False, indent=2, default=str))
            return 0 if res.get("ok") else 1
        finally:
            engine.close()

    existing_pid = _read_pid(config)
    if existing_pid and existing_pid != os.getpid() and _pid_alive(existing_pid):
        print(json.dumps({"ok": False, "error": f"Servico ja em execucao (pid {existing_pid})", "pid": existing_pid}, ensure_ascii=False))
        engine.close()
        return 1
    _write_pid(config, os.getpid())

    mcp = None
    if not getattr(args, "no_mcp", False):
        mcp = _McpSupervisor(config, "127.0.0.1", int(getattr(args, "mcp_port", DEFAULT_MCP_PORT) or DEFAULT_MCP_PORT), logger)
        mcp.start()
    mcp_relay = None
    if not getattr(args, "no_mcp_relay", False):
        mcp_relay = _McpOAuthRelay(
            "127.0.0.1",
            int(getattr(args, "mcp_relay_port", DEFAULT_MCP_RELAY_PORT) or DEFAULT_MCP_RELAY_PORT),
            logger,
        )
        mcp_relay.start()
    worker.start()
    logger.info("Portal Engine service iniciado em http://%s:%s (pid=%s)", host, port, os.getpid())
    try:
        import uvicorn

        from .api import create_app

        app = create_app(engine, auto_state=state, worker=worker)
        uvicorn.run(app, host=host, port=port, log_config=None, access_log=False)
    except Exception as exc:
        logger.exception("servico encerrado com erro: %s", _safe_error(exc))
        return 1
    finally:
        worker.stop()
        if mcp:
            mcp.stop()
        if mcp_relay:
            mcp_relay.stop()
        if _read_pid(config) == os.getpid():
            _remove_pid(config)
        engine.close()
        logger.info("Portal Engine service encerrado")
    return 0


def add_arguments(parser: argparse.ArgumentParser) -> argparse.ArgumentParser:
    parser.add_argument("--host", default=DEFAULT_HOST)
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--mcp", dest="no_mcp", action="store_false", default=False, help="Inicia MCP Streamable HTTP junto ao servico (padrao)")
    parser.add_argument("--no-mcp", dest="no_mcp", action="store_true", help="Nao inicia o MCP")
    parser.add_argument("--mcp-port", type=int, default=DEFAULT_MCP_PORT)
    parser.add_argument("--no-mcp-relay", dest="no_mcp_relay", action="store_true", help="Nao inicia o relay OAuth MCP em 127.0.0.1:8787")
    parser.add_argument("--mcp-relay-port", type=int, default=DEFAULT_MCP_RELAY_PORT)
    parser.add_argument("--sync-interval", type=int, default=DEFAULT_SYNC_INTERVAL, help="Intervalo de sincronizacao com o CanalQb (segundos)")
    parser.add_argument("--discover-interval-hours", type=float, default=DEFAULT_DISCOVER_INTERVAL_HOURS)
    parser.add_argument("--no-auto-discover", action="store_true")
    parser.add_argument("--no-auto-drive", action="store_true")
    parser.add_argument("--max-pages", type=int, default=None)
    parser.add_argument("--max-depth", type=int, default=None)
    parser.add_argument("--no-screenshots", action="store_true")
    parser.add_argument("--safe-clicks", action="store_true")
    parser.add_argument("--no-explore-dynamic", action="store_true", help="Desativa exploracao dinamica (abas, acordeoes, comboboxes, scroll)")
    parser.add_argument("--max-safe-clicks", type=int, default=3, help="Maximo de cliques seguros por pagina na exploracao dinamica")
    parser.add_argument("--once", action="store_true", help="Executa sync (e descoberta com --discover) e sai")
    parser.add_argument("--discover", action="store_true", help="Com --once: tambem aprende portais pendentes")
    parser.add_argument("--install-autostart", action="store_true")
    parser.add_argument("--install-only", action="store_true")
    parser.add_argument("--uninstall-autostart", action="store_true")
    parser.add_argument("--status", action="store_true")
    parser.add_argument("--stop", action="store_true")
    return parser


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="portal_engine service", description="Servico automatico do Portal Engine")
    return add_arguments(parser)


def main(argv: Optional[List[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    config = Config.from_env()
    return run_service(config, args)


if __name__ == "__main__":
    raise SystemExit(main())
