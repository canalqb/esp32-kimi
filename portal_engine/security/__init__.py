"""Camada de seguranca do Portal Engine."""
from .credential_vault import CredentialVault, VaultError
from .permission_manager import PermissionManager
from .action_validator import ActionValidator, classify_click_text, classify_action
from .audit_logger import AuditLogger

__all__ = [
    "CredentialVault",
    "VaultError",
    "PermissionManager",
    "ActionValidator",
    "classify_click_text",
    "classify_action",
    "AuditLogger",
]
