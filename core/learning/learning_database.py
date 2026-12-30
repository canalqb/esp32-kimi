"""Base de aprendizado de expressoes com validacao, revisao, exclusao e backup."""

from __future__ import annotations

import datetime as dt
import json
from pathlib import Path
from typing import Any


class ExpressionLearningDB:
    """Armazena expressoes aprendidas sem alterar definicoes originais das ferramentas."""

    def __init__(self, path: Path | str | None = None) -> None:
        self.path = Path(path) if path else Path(__file__).resolve().parent / "learned_expressions.json"
        self._entries: dict[str, dict[str, Any]] = {}
        self._history: list[dict[str, Any]] = []
        if self.path.is_file():
            self.load()

    def load(self) -> None:
        data = json.loads(self.path.read_text(encoding="utf-8"))
        self._entries = data.get("entries") or {}
        self._history = data.get("history") or []

    def save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(
            json.dumps({"entries": self._entries, "history": self._history}, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )

    def register_expression(
        self,
        capability: str,
        expression: str,
        *,
        language: str = "pt-BR",
        source: str = "user_interaction",
        validated: bool = False,
    ) -> dict[str, Any]:
        expr = expression.strip()
        if not expr:
            raise ValueError("Expressao vazia")
        entry = self._entries.setdefault(
            capability,
            {"capability": capability, "expressions": [], "language": language, "source": source, "validated": validated},
        )
        if expr.lower() not in [e.lower() for e in entry["expressions"]]:
            entry["expressions"].append(expr)
            if validated:
                entry["validated"] = True
            self._history.append(
                {
                    "at": dt.datetime.now(dt.timezone.utc).isoformat(),
                    "action": "add",
                    "capability": capability,
                    "expression": expr,
                    "validated": validated,
                }
            )
            self.save()
        return entry

    def remove_expression(self, capability: str, expression: str) -> bool:
        entry = self._entries.get(capability)
        if not entry:
            return False
        before = len(entry["expressions"])
        entry["expressions"] = [e for e in entry["expressions"] if e.lower() != expression.strip().lower()]
        if len(entry["expressions"]) != before:
            self._history.append(
                {"at": dt.datetime.now(dt.timezone.utc).isoformat(), "action": "remove", "capability": capability, "expression": expression}
            )
            self.save()
            return True
        return False

    def export_backup(self) -> dict[str, Any]:
        return {"entries": dict(self._entries), "history": list(self._history)}
