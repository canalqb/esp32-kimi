"""Niveis de permissao e confirmacao de acoes por portal."""
from __future__ import annotations

from typing import Any, Dict, Optional, Tuple

LEVELS: Dict[str, int] = {"none": 0, "read": 1, "interact": 2, "change": 3, "critical": 4}
RISK_TO_LEVEL = {"read": "read", "interact": "interact", "change": "change", "critical": "critical"}

DEFAULT_PERMISSIONS: Dict[str, Any] = {
    "max_level": "read",
    "allow_download": True,
    "allow_upload": False,
    "allow_change": False,
    "allow_critical": False,
    "allowed_origins": [],
    "require_confirmation": True,
}


def normalize_permissions(raw: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    perms = dict(DEFAULT_PERMISSIONS)
    if isinstance(raw, dict):
        for key, value in raw.items():
            if key in perms:
                perms[key] = value
    level = str(perms.get("max_level") or "read").strip().lower()
    if level not in LEVELS:
        level = "read"
    perms["max_level"] = level
    perms["allow_download"] = bool(perms.get("allow_download", True))
    perms["allow_upload"] = bool(perms.get("allow_upload", False))
    perms["allow_change"] = bool(perms.get("allow_change", False))
    perms["allow_critical"] = bool(perms.get("allow_critical", False))
    perms["require_confirmation"] = bool(perms.get("require_confirmation", True))
    origins = perms.get("allowed_origins") or []
    perms["allowed_origins"] = [str(o).strip() for o in origins if str(o).strip()]
    return perms


class PermissionManager:
    @staticmethod
    def check(
        permissions: Optional[Dict[str, Any]],
        risk: str,
        action: str = "",
        confirm: bool = False,
    ) -> Tuple[bool, bool, str]:
        """Retorna (permitido, precisa_confirmacao, motivo)."""
        perms = normalize_permissions(permissions)
        risk = (risk or "read").strip().lower()
        if risk not in RISK_TO_LEVEL:
            risk = "critical"
        current = LEVELS[perms["max_level"]]
        needed = LEVELS[RISK_TO_LEVEL[risk]]
        if current < needed:
            return False, False, f"Permissao insuficiente: acao '{risk}' exige nivel '{RISK_TO_LEVEL[risk]}' (portal em '{perms['max_level']}')"
        if risk == "change":
            if not perms.get("allow_change") and perms["max_level"] != "critical":
                return False, False, "Alteracoes desativadas para este portal (allow_change=false)"
            if action == "upload" and not perms.get("allow_upload"):
                return False, False, "Upload desativado para este portal (allow_upload=false)"
            if perms.get("require_confirmation") and not confirm:
                return False, True, "Acao de alteracao exige confirmacao explicita (confirm=true)"
        if risk == "critical":
            if not perms.get("allow_critical") or perms["max_level"] != "critical":
                return False, False, "Acao critica bloqueada: habilite allow_critical e nivel critical"
            if not confirm:
                return False, True, "Acao critica exige confirmacao explicita (confirm=true)"
        if risk == "interact" and action == "click":
            # clique simples pode ser permitido com interact; o classificador decide se e change/critical
            pass
        return True, False, "ok"

    @staticmethod
    def can_download(permissions: Optional[Dict[str, Any]]) -> bool:
        perms = normalize_permissions(permissions)
        return bool(perms.get("allow_download", True)) and LEVELS[perms["max_level"]] >= LEVELS["read"]
