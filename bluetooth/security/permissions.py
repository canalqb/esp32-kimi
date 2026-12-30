"""Controle de permissoes em 5 niveis, concorrencia e autorizacoes Bluetooth."""

from __future__ import annotations

import asyncio
from enum import IntEnum
from typing import Any


class PermissionLevel(IntEnum):
    DISCOVERY = 1      # Localizar dispositivos e informacoes anunciadas
    READ = 2           # Conectar, consultar servicos e ler informacoes
    MONITOR = 3        # Ativar notificacoes e coletar telemetria continua
    CONFIGURE = 4      # Modificar parametros autorizados
    ADMIN = 5          # Operacoes administrativas documentadas e autorizadas


class PermissionDeniedError(PermissionError):
    """Erro levantado quando uma operacao excede o nivel de permissao autorizado."""


class PermissionManager:
    """Gerencia niveis de permissao por dispositivo e locks anti-concorrencia."""

    def __init__(self, default_level: PermissionLevel = PermissionLevel.READ) -> None:
        self.default_level = default_level
        self._device_levels: dict[str, PermissionLevel] = {}
        self._locks: dict[str, asyncio.Lock] = {}

    @staticmethod
    def _norm(device_id: str) -> str:
        return (device_id or "").strip().upper()

    def get_level(self, device_id: str) -> PermissionLevel:
        key = self._norm(device_id)
        return self._device_levels.get(key, self.default_level)

    def set_level(self, device_id: str, level: PermissionLevel | int) -> PermissionLevel:
        key = self._norm(device_id)
        lvl = PermissionLevel(int(level))
        self._device_levels[key] = lvl
        return lvl

    def require(
        self,
        device_id: str,
        required: PermissionLevel,
        *,
        is_unknown_device: bool = False,
        explicit_authorization: bool = False,
        operation: str = "",
    ) -> None:
        """Valida permissao antes de qualquer operacao Bluetooth."""
        if is_unknown_device and required >= PermissionLevel.CONFIGURE:
            raise PermissionDeniedError(
                f"Operacao '{operation or required.name}' bloqueada: "
                "nao e permitido alterar configuracoes em equipamento desconhecido."
            )
        current = self.get_level(device_id)
        if current < required:
            raise PermissionDeniedError(
                f"Permissao insuficiente para '{operation or required.name}' em {device_id}: "
                f"nivel atual={current.name} ({int(current)}), exigido={required.name} ({int(required)})."
            )
        if required >= PermissionLevel.CONFIGURE and not explicit_authorization:
            raise PermissionDeniedError(
                f"Autorizacao explicita obrigatoria para operacao '{operation or required.name}' em {device_id}."
            )

    def get_lock(self, device_id: str) -> asyncio.Lock:
        """Impede operacoes concorrentes incompativeis no mesmo dispositivo."""
        key = self._norm(device_id)
        lock = self._locks.get(key)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[key] = lock
        return lock

    def summary(self) -> dict[str, Any]:
        return {
            "default_level": self.default_level.name,
            "levels": {k: v.name for k, v in self._device_levels.items()},
        }
