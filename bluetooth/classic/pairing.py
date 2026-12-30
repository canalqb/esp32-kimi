"""Consulta e controle de pareamento Bluetooth sem contornar autenticacao do SO."""

from __future__ import annotations

from typing import Any

from ..discovery.classic_scanner import scan_classic_and_paired
from ..security.audit_log import AuditLog


def get_pairing_status(address: str) -> dict[str, Any]:
    target = (address or "").strip().upper()
    for item in scan_classic_and_paired():
        if item.get("address", "").upper() == target:
            return {
                "address": target,
                "paired": bool(item.get("paired")),
                "connected": bool(item.get("connected")),
                "source": item.get("source", ""),
            }
    return {"address": target, "paired": False, "connected": False, "source": "not_found"}


def request_pairing_authorization(
    address: str,
    *,
    user_confirmed: bool = False,
    audit_log: AuditLog | None = None,
) -> dict[str, Any]:
    """Valida autorizacao para pareamento; o pareamento real sempre respeita o SO e PIN."""
    target = (address or "").strip().upper()
    if not user_confirmed:
        return {
            "address": target,
            "authorized": False,
            "status": "authorization_required",
            "message": "Autorizacao explicita do usuario necessaria antes de parear no sistema operacional.",
        }
    if audit_log:
        audit_log.record(target, "pairing_authorized", permission_level="CONFIGURE", status="ok")
    return {
        "address": target,
        "authorized": True,
        "status": "os_pairing_required",
        "message": "Autorizacao registrada. Conclua a confirmacao de PIN/pareamento pelas Configuracoes Bluetooth do SO.",
    }
