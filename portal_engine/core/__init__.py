"""Nucleo do Portal Engine: gerenciamento, descoberta, inteligencia, execucao, verificacao e autorreparo."""
from .portal_manager import PortalManager
from .discovery_engine import DiscoveryEngine
from .intelligence_engine import IntelligenceEngine
from .verification_engine import VerificationEngine
from .self_repair_engine import SelfRepairEngine
from .execution_engine import ExecutionEngine
from .engine import PortalEngine

__all__ = [
    "PortalManager",
    "DiscoveryEngine",
    "IntelligenceEngine",
    "VerificationEngine",
    "SelfRepairEngine",
    "ExecutionEngine",
    "PortalEngine",
]
