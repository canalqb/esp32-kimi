"""Contabilidade de orcamento e anti-loop (absorvido de google-research/harness2/core/ledger.py)."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


class BudgetError(AssertionError):
    """Violacao de identidade de orcamento ou label duplicado em estagios."""


@dataclass
class LedgerEntry:
    kind: str  # "rollout" | "session" | "tool"
    label: str
    usd: float = 0.0
    tokens: int = 0
    cached: bool = False
    attempts: int = 1


@dataclass
class ExecutionLedger:
    """Registra rollouts, sessoes e chamadas de ferramentas com deteccao de duplicidade e custo."""

    mode: str
    task_id: str
    k: int = 1
    max_tool_calls: int = 24
    entries: list[LedgerEntry] = field(default_factory=list)

    def rollout(self, label: str, usd: float = 0.0, *, tokens: int = 0, cached: bool = False) -> None:
        self.entries.append(LedgerEntry("rollout", label, usd, tokens, cached))

    def session(
        self, label: str, usd: float = 0.0, *, tokens: int = 0, cached: bool = False, attempts: int = 1
    ) -> None:
        self.entries.append(LedgerEntry("session", label, usd, tokens, cached, attempts=attempts))

    def tool(self, label: str, *, tokens: int = 0, cached: bool = False) -> None:
        if self.tool_calls >= self.max_tool_calls:
            raise BudgetError(
                f"Limite de chamadas de ferramentas excedido ({self.max_tool_calls}) em {self.task_id}"
            )
        self.entries.append(LedgerEntry("tool", label, 0.0, tokens, cached))

    @property
    def rollouts_count(self) -> int:
        return sum(1 for e in self.entries if e.kind == "rollout")

    @property
    def sessions_count(self) -> int:
        return sum(1 for e in self.entries if e.kind == "session")

    @property
    def tool_calls(self) -> int:
        return sum(1 for e in self.entries if e.kind == "tool")

    @property
    def total_usd(self) -> float:
        return round(sum(e.usd for e in self.entries), 6)

    @property
    def total_tokens(self) -> int:
        return sum(e.tokens for e in self.entries)

    def labels(self, kind: str) -> list[str]:
        return [e.label for e in self.entries if e.kind == kind]

    def assert_no_duplicate_stages(self) -> None:
        rl = self.labels("rollout")
        sl = self.labels("session")
        dupes = sorted(
            {lbl for lbl in rl if rl.count(lbl) > 1}
            | {lbl for lbl in sl if sl.count(lbl) > 1}
        )
        if dupes:
            raise BudgetError(
                f"{self.mode}-{self.k} {self.task_id}: labels duplicados detectados: {dupes}"
            )

    def to_dict(self) -> dict[str, Any]:
        return {
            "mode": self.mode,
            "task_id": self.task_id,
            "k": self.k,
            "rollouts": self.rollouts_count,
            "sessions": self.sessions_count,
            "tool_calls": self.tool_calls,
            "total_tokens": self.total_tokens,
            "total_usd": self.total_usd,
        }
