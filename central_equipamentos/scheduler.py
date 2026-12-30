"""Agendador leve de monitoramento periodico (thread daemon, sem dependencias)."""

from __future__ import annotations

import threading
from datetime import datetime, timedelta, timezone
from typing import Any


def _parse_iso(value: str) -> datetime | None:
    if not value:
        return None
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


class MonitoringScheduler:
    """Executa auditorias periodicas dos dispositivos monitorados."""

    def __init__(self, engine: Any, check_interval: float = 15.0) -> None:
        self.engine = engine
        self.check_interval = max(1.0, float(check_interval))
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None
        self._lock = threading.Lock()

    def start(self) -> None:
        if self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(target=self._loop, name="central-equip-monitor", daemon=True)
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=3.0)

    def is_running(self) -> bool:
        return bool(self._thread and self._thread.is_alive())

    def _loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                self.run_once()
            except Exception:
                pass
            self._stop_event.wait(self.check_interval)

    def run_once(self) -> list[dict[str, Any]]:
        """Verifica e executa monitoramentos vencidos; retorna execucoes."""
        executed: list[dict[str, Any]] = []
        db = self.engine.db
        now = datetime.now(timezone.utc)
        for row in db.list_monitoring():
            if not row.get("enabled"):
                continue
            uid = row.get("device_uid", "")
            if not uid:
                continue
            next_run = _parse_iso(str(row.get("next_run_at") or ""))
            if next_run is not None and next_run > now:
                continue
            if not self._lock.acquire(blocking=False):
                break
            try:
                interval = max(30, int(row.get("interval_seconds") or 300))
                try:
                    result = self.engine.audit_device(uid, options={"monitor": False, "scheduled": True})
                    status = result.status
                    error = "; ".join(result.errors[:3])
                except Exception as exc:
                    status = "error"
                    error = str(exc)
                next_at = (now + timedelta(seconds=interval)).replace(microsecond=0).isoformat()
                db.update_monitoring_run(uid, status=status, error=error, next_run_at=next_at)
                executed.append({"device_uid": uid, "status": status, "error": error, "next_run_at": next_at})
            finally:
                self._lock.release()
        return executed
