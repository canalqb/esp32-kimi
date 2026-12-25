# -*- coding: utf-8 -*-
"""Controle de consumo e limites da integracao Google Maps."""
from __future__ import annotations

import json
import os
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

DEFAULT_DAILY_LIMIT = 300
DEFAULT_HOURLY_LIMIT = 60


def _env_int(name: str, default: int) -> int:
    try:
        n = int(str(os.environ.get(name, "")).strip())
        return n if n > 0 else default
    except (TypeError, ValueError):
        return default


class UsageTracker:
    """Controla requisicoes por dispositivo/cliente com limite horario e diario.

    O armazenamento e apenas de metadados (sem enderecos, sem chave). Pode ser
    mantido em memoria (padrao) ou persistido em JSON local no Python.
    """

    def __init__(
        self,
        daily_limit: Optional[int] = None,
        hourly_limit: Optional[int] = None,
        store_path: Optional[str] = None,
    ) -> None:
        self.daily_limit = daily_limit or _env_int("MAPS_DAILY_LIMIT_PER_DEVICE", DEFAULT_DAILY_LIMIT)
        self.hourly_limit = hourly_limit or _env_int("MAPS_HOURLY_LIMIT_PER_DEVICE", DEFAULT_HOURLY_LIMIT)
        self.store_path = Path(store_path) if store_path else None
        self._lock = threading.Lock()
        self._events: List[Dict[str, Any]] = []
        self._load()

    def _load(self) -> None:
        if not self.store_path or not self.store_path.exists():
            return
        try:
            data = json.loads(self.store_path.read_text(encoding="utf-8"))
            if isinstance(data, list):
                self._events = [e for e in data if isinstance(e, dict)]
        except Exception:
            self._events = []

    def _save(self) -> None:
        if not self.store_path:
            return
        try:
            self.store_path.parent.mkdir(parents=True, exist_ok=True)
            self.store_path.write_text(
                json.dumps(self._events[-2000:], ensure_ascii=False),
                encoding="utf-8",
            )
        except Exception:
            pass

    def _prune_locked(self, now: float) -> None:
        cutoff = now - 86400
        self._events = [e for e in self._events if float(e.get("ts", 0)) >= cutoff]

    def _counts_locked(self, device_id: str, now: float) -> Dict[str, int]:
        hour_cut = now - 3600
        day_cut = now - 86400
        hourly = 0
        daily = 0
        for e in self._events:
            if str(e.get("device_id", "")) != str(device_id):
                continue
            if e.get("cached"):
                continue
            ts = float(e.get("ts", 0))
            if ts >= day_cut:
                daily += 1
            if ts >= hour_cut:
                hourly += 1
        return {"hourly": hourly, "daily": daily}

    def check(self, device_id: str, action: str = "") -> Dict[str, Any]:
        now = time.time()
        with self._lock:
            self._prune_locked(now)
            counts = self._counts_locked(str(device_id), now)
        allowed = counts["hourly"] < self.hourly_limit and counts["daily"] < self.daily_limit
        reason = ""
        if not allowed:
            if counts["hourly"] >= self.hourly_limit:
                reason = "limite horario de consultas ao Google Maps atingido"
            else:
                reason = "limite diario de consultas ao Google Maps atingido"
        return {
            "allowed": allowed,
            "reason": reason,
            "action": action,
            "hourly": counts["hourly"],
            "daily": counts["daily"],
            "hourly_limit": self.hourly_limit,
            "daily_limit": self.daily_limit,
        }

    def record(
        self,
        device_id: str,
        action: str,
        ok: bool = True,
        cached: bool = False,
        units: int = 1,
        error: str = "",
    ) -> Dict[str, Any]:
        now = time.time()
        entry = {
            "ts": now,
            "device_id": str(device_id),
            "action": str(action),
            "ok": bool(ok),
            "cached": bool(cached),
            "units": int(units) if not cached else 0,
            "error": str(error or "")[:200],
        }
        with self._lock:
            self._prune_locked(now)
            self._events.append(entry)
            if len(self._events) > 2000:
                self._events = self._events[-2000:]
            self._save()
            counts = self._counts_locked(str(device_id), now)
        return {
            "ok": bool(ok),
            "cached": bool(cached),
            "hourly": counts["hourly"],
            "daily": counts["daily"],
            "hourly_limit": self.hourly_limit,
            "daily_limit": self.daily_limit,
        }

    def summary(self, device_id: str) -> Dict[str, Any]:
        now = time.time()
        with self._lock:
            counts = self._counts_locked(str(device_id), now)
        return {
            "hourly": counts["hourly"],
            "daily": counts["daily"],
            "hourly_limit": self.hourly_limit,
            "daily_limit": self.daily_limit,
            "remaining_daily": max(0, self.daily_limit - counts["daily"]),
            "remaining_hourly": max(0, self.hourly_limit - counts["hourly"]),
        }
