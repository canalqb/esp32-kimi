"""Arquitetura Harness2 (google-research/harness2) adaptada ao CanalQb."""

from .components import DOMAIN_EDITORS, INVARIANT_GUARDRAILS, HarnessSpec
from .improvement_library import ImprovementLibrary
from .ledger import BudgetError, ExecutionLedger
from .middleware import ToolLoopMiddleware
from .recursive_engine import RecursiveHarnessEngine
from .selection import SelectionDecision, assign_anonymous_ids, select_best_candidate
from .validator import ValidationResult, validate_harness_proposal

__all__ = [
    "BudgetError",
    "DOMAIN_EDITORS",
    "ExecutionLedger",
    "HarnessSpec",
    "INVARIANT_GUARDRAILS",
    "ImprovementLibrary",
    "RecursiveHarnessEngine",
    "SelectionDecision",
    "ToolLoopMiddleware",
    "ValidationResult",
    "assign_anonymous_ids",
    "select_best_candidate",
    "validate_harness_proposal",
]
