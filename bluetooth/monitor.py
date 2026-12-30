"""Monitoramento continuo de dispositivos Bluetooth com reconexao controlada."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from typing import Any, Callable

from .data.reader import BluetoothDataReader
from .inventory.history import HistoryStore
from .security.permissions import PermissionLevel, PermissionManager


@dataclass
class MonitorJobConfig:
    device_id: str
    interval_seconds: float = 30.0
    characteristic_uuids: list[str] | None = None
    max_reconnect_attempts: int = 5


class BluetoothMonitor:
    """Executa coleta periodica individualizada sem conexoes concorrentes incompativeis."""

    def __init__(
        self,
        *,
        reader: BluetoothDataReader,
        history: HistoryStore,
        permissions: PermissionManager,
        on_telemetry: Callable[[dict[str, Any]], Any] | None = None,
    ) -> None:
        self.reader = reader
        self.history = history
        self.permissions = permissions
        self.on_telemetry = on_telemetry
        self._tasks: dict[str, asyncio.Task[Any]] = {}
        self._configs: dict[str, MonitorJobConfig] = {}
        self._failures: dict[str, int] = {}

    def start(self, config: MonitorJobConfig, *, client_factory: Any = None) -> dict[str, Any]:
        key = config.device_id.strip().upper()
        self.permissions.require(key, PermissionLevel.MONITOR, operation="start_monitor")
        self.stop(key)
        self._configs[key] = config
        self._failures[key] = 0
        self._tasks[key] = asyncio.create_task(self._loop(config, client_factory=client_factory))
        self.history.add_event(key, "monitor_started", f"Intervalo {config.interval_seconds}s")
        return {"device_id": key, "running": True, "interval_seconds": config.interval_seconds}

    def stop(self, device_id: str) -> bool:
        key = device_id.strip().upper()
        task = self._tasks.pop(key, None)
        if task is not None:
            task.cancel()
            self.history.add_event(key, "monitor_stopped", "Monitoramento encerrado")
            return True
        return False

    def stop_all(self) -> None:
        for k in list(self._tasks.keys()):
            self.stop(k)

    def status(self) -> list[dict[str, Any]]:
        out = []
        for k, cfg in self._configs.items():
            t = self._tasks.get(k)
            out.append(
                {
                    "device_id": k,
                    "running": bool(t and not t.done()),
                    "interval_seconds": cfg.interval_seconds,
                    "consecutive_failures": self._failures.get(k, 0),
                    "max_reconnect_attempts": cfg.max_reconnect_attempts,
                }
            )
        return out

    async def _loop(self, cfg: MonitorJobConfig, *, client_factory: Any = None) -> None:
        key = cfg.device_id.strip().upper()
        while True:
            try:
                if cfg.characteristic_uuids:
                    for uuid in cfg.characteristic_uuids:
                        reading = await self.reader.read_ble_characteristic(key, uuid, client_factory=client_factory)
                        if self.on_telemetry:
                            res = self.on_telemetry(reading)
                            if asyncio.iscoroutine(res):
                                await res
                else:
                    info = await self.reader.inspect_ble_device(key, read_readable=True, client_factory=client_factory)
                    if self.on_telemetry:
                        res = self.on_telemetry(info["reading"])
                        if asyncio.iscoroutine(res):
                            await res
                self._failures[key] = 0
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self._failures[key] = self._failures.get(key, 0) + 1
                self.history.add_event(
                    key,
                    "monitor_error",
                    str(exc),
                    severity="warning",
                    details={"attempt": self._failures[key], "max": cfg.max_reconnect_attempts},
                )
                if self._failures[key] >= cfg.max_reconnect_attempts:
                    self.history.add_event(
                        key,
                        "monitor_paused_max_failures",
                        f"Limite de {cfg.max_reconnect_attempts} falhas atingido",
                        severity="error",
                    )
                    return
            await asyncio.sleep(max(1.0, float(cfg.interval_seconds)))
