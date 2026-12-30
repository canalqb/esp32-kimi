"""Fachada unificada do Universal Intent Understanding Engine (UIUE)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from .capability_registry.registry import Capability, CapabilityRegistry
from .diagnostics.intent_logger import IntentDiagnosticsLogger
from .execution_engine.executor import ExecutionEngine
from .intent_engine.interpreter import ContextMemory, UniversalIntentInterpreter
from .learning.learning_database import ExpressionLearningDB
from .task_planner.planner import TaskPlanner


class UniversalIntentSystem:
    def __init__(self, learning_path: Path | str | None = None) -> None:
        self.registry = CapabilityRegistry()
        self.interpreter = UniversalIntentInterpreter(self.registry)
        self.planner = TaskPlanner(self.registry)
        self.executor = ExecutionEngine(self.registry)
        self.learning = ExpressionLearningDB(learning_path) if learning_path else None
        self.diagnostics = IntentDiagnosticsLogger()

    def simulate(self, text: str, *, context: ContextMemory | None = None) -> dict[str, Any]:
        """Simula interpretacao e planejamento sem executar nenhuma acao."""
        interp = self.interpreter.interpret(text, context=context)
        plan = self.planner.build_plan(interp)
        self.diagnostics.log_interpretation(interp)
        return {"interpretation": interp, "plan": plan}


__all__ = [
    "Capability",
    "CapabilityRegistry",
    "ContextMemory",
    "ExecutionEngine",
    "ExpressionLearningDB",
    "IntentDiagnosticsLogger",
    "TaskPlanner",
    "UniversalIntentInterpreter",
    "UniversalIntentSystem",
]
