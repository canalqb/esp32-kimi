"""Recuperacao (rollback) de alteracoes de configuracao Bluetooth."""

from __future__ import annotations

from typing import Any

from ..inventory.history import HistoryStore
from .config_writer import ConfigWriter


class ConfigRollbackManager:
    """Restaura o valor anterior de um parametro quando suportado pelo equipamento."""

    def __init__(self, *, history: HistoryStore, writer: ConfigWriter) -> None:
        self.history = history
        self.writer = writer

    async def rollback_last(
        self,
        device_id: str,
        characteristic_uuid: str,
        *,
        authorized: bool = False,
        authorized_by: str = "user",
        client_factory: Any = None,
    ) -> dict[str, Any]:
        entries = self.history.list_config_history(device_id, limit=20)
        target = None
        for entry in entries:
            if entry.get("rollback_available") and entry.get("old_value") is not None:
                target = entry
                break
        if target is None:
            raise ValueError(f"Nenhuma alteracao com rollback disponivel para {device_id}")

        res = await self.writer.apply_ble_parameter(
            device_id,
            characteristic_uuid,
            target["old_value"],
            authorized=authorized,
            authorized_by=f"rollback:{authorized_by}",
            client_factory=client_factory,
        )
        res["rolled_back_from_change_id"] = target["id"]
        return res
