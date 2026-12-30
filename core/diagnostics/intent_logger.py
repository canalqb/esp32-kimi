"""Logs de diagnostico de interpretacao e execucao UIUE."""

from __future__ import annotations

import datetime as dt
from typing import Any


class IntentDiagnosticsLogger:
    def __init__(self, max_entries: int = 200) -> None:
        self.max_entries = max_entries
        self.interpretations: list[dict[str, Any]] = []
        self.executions: list[dict[str, Any]] = []
        self.unrecognized: list[dict[str, Any]] = []

    def log_interpretation(self, interp: dict[str, Any]) -> None:
        rec = {"at": dt.datetime.now(dt.timezone.utc).isoformat(), **interp}
        self.interpretations.append(rec)
        if len(self.interpretations) > self.max_entries:
            self.interpretations.pop(0)
        if interp.get("confidence", 0) < 40:
            self.unrecognized.append(rec)
            if len(self.unrecognized) > self.max_entries:
                self.unrecognized.pop(0)

    def log_execution(self, exec_res: dict[str, Any]) -> None:
        self.executions.append({"at": dt.datetime.now(dt.timezone.utc).isoformat(), **exec_res})
        if len(self.executions) > self.max_entries:
            self.executions.pop(0)
