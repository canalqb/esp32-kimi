"""Camada de traducao Bluetooth -> SNMP (NET-SNMP-EXTEND-MIB, sem inventar OIDs de fabricante)."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any


class BluetoothSnmpBridge:
    """Exporta leituras Bluetooth com timestamp para consumo por extend/SNMP Proxy.

    Nao inventa OIDs para fabricantes: expoe valores em arquivo de estado estruturado
    consumivel via NET-SNMP-EXTEND-MIB::nsExtendOutputFull."bt_<metrica>", marcando
    leituras vencidas como UNAVAILABLE.
    """

    def __init__(self, state_dir: Path | str | None = None, max_age_seconds: int = 90) -> None:
        self.state_dir = Path(state_dir) if state_dir else Path(__file__).resolve().parent.parent / "data" / "snmp_bridge"
        self.state_dir.mkdir(parents=True, exist_ok=True)
        self.max_age_seconds = max_age_seconds

    def _state_file(self, device_id: str) -> Path:
        safe = device_id.strip().upper().replace(":", "_")
        return self.state_dir / f"{safe}.json"

    def write_snapshot(self, device_id: str, metrics: dict[str, Any], *, ts: float | None = None) -> Path:
        now = ts if ts is not None else time.time()
        payload = {
            "device_id": device_id.strip().upper(),
            "timestamp": now,
            "metrics": dict(metrics),
        }
        path = self._state_file(device_id)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        tmp.replace(path)
        return path

    def read_metric_for_snmp(
        self,
        device_id: str,
        metric: str,
        *,
        max_age_seconds: int | None = None,
        now_ts: float | None = None,
    ) -> str:
        path = self._state_file(device_id)
        if not path.is_file():
            return "UNAVAILABLE"
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            return "UNAVAILABLE"
        ts = float(data.get("timestamp") or 0)
        now = now_ts if now_ts is not None else time.time()
        ttl = self.max_age_seconds if max_age_seconds is None else max_age_seconds
        if ts <= 0 or (now - ts) > ttl:
            return "UNAVAILABLE"
        val = (data.get("metrics") or {}).get(metric)
        if val is None or val == "":
            return "UNAVAILABLE"
        return str(val)
