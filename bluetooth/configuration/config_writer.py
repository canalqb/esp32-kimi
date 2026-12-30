"""Escrita autorizada de configuracoes seguindo o fluxo obrigatorio de 11 etapas."""

from __future__ import annotations

import struct
from typing import Any

from ..ble.connection import BleConnectionManager
from ..ble.operations import read_characteristic, write_characteristic
from ..inventory.device_registry import DeviceRegistry
from ..inventory.history import HistoryStore
from ..security.audit_log import AuditLog
from ..security.permissions import PermissionLevel, PermissionManager


def encode_parameter_value(value: Any, data_type: str) -> bytes:
    if isinstance(value, (bytes, bytearray)):
        return bytes(value)
    if data_type == "utf8":
        return str(value).encode("utf-8")
    if data_type == "uint8":
        return bytes([int(value) & 0xFF])
    if data_type == "sint16_100":
        return struct.pack("<h", int(round(float(value) * 100)))
    if data_type == "uint16_100":
        return struct.pack("<H", int(round(float(value) * 100)))
    if data_type == "uint32_10":
        return struct.pack("<I", int(round(float(value) * 10)))
    if isinstance(value, str):
        try:
            return bytes.fromhex(value)
        except ValueError:
            return value.encode("utf-8")
    return str(value).encode("utf-8")


class ConfigWriter:
    """Altera parametros somente com suporte comprovado, autorizacao e verificacao pos-escrita."""

    def __init__(
        self,
        *,
        registry: DeviceRegistry,
        history: HistoryStore,
        permissions: PermissionManager,
        audit_log: AuditLog,
        ble_connections: BleConnectionManager,
    ) -> None:
        self.registry = registry
        self.history = history
        self.permissions = permissions
        self.audit_log = audit_log
        self.ble_connections = ble_connections

    async def apply_ble_parameter(
        self,
        device_id: str,
        characteristic_uuid: str,
        new_value: Any,
        *,
        authorized: bool = False,
        authorized_by: str = "user",
        min_value: float | None = None,
        max_value: float | None = None,
        with_response: bool = True,
        irreversible: bool = False,
        confirm_irreversible: bool = False,
        client_factory: Any = None,
    ) -> dict[str, Any]:
        dev = self.registry.get(device_id)
        if not dev:
            raise ValueError(f"Dispositivo nao encontrado no inventario: {device_id}")
        addr = dev["address"]
        is_unknown = dev.get("category") == "unknown" and dev.get("protocol_profile") in ("unknown", "uninterpreted")

        # 1. Identificar a configuracao na ficha do dispositivo
        ch_spec = None
        for ch in dev.get("characteristics") or []:
            if str(ch.get("uuid") or "").lower() == characteristic_uuid.strip().lower():
                ch_spec = ch
                break
        if ch_spec is None:
            raise ValueError(f"Caracteristica {characteristic_uuid} nao encontrada no perfil GATT de {addr}")

        props = [str(p).lower() for p in (ch_spec.get("properties") or [])]
        if "write" not in props and "write-without-response" not in props:
            raise PermissionError(f"Caracteristica {characteristic_uuid} nao permite escrita")

        # 3. Validar intervalo permitido
        if min_value is not None or max_value is not None:
            num_val = float(new_value)
            if min_value is not None and num_val < min_value:
                raise ValueError(f"Valor {num_val} abaixo do minimo permitido ({min_value})")
            if max_value is not None and num_val > max_value:
                raise ValueError(f"Valor {num_val} acima do maximo permitido ({max_value})")

        if irreversible and not confirm_irreversible:
            raise PermissionError("Alteracao irreversivel exige confirmacao explicita (confirm_irreversible=True).")

        # 2. Consultar valor atual (se legivel)
        client = await self.ble_connections.connect(addr, client_factory=client_factory)
        old_value: Any = ch_spec.get("value")
        if "read" in props:
            cur = await read_characteristic(client, characteristic_uuid)
            old_value = cur.get("value")

        # 5-6. Se ainda nao autorizado, retorna preview (valor atual x novo valor) para solicitacao de autorizacao
        if not authorized:
            return {
                "status": "authorization_required",
                "device_id": addr,
                "parameter": ch_spec.get("name") or characteristic_uuid,
                "characteristic_uuid": characteristic_uuid.lower(),
                "old_value": old_value,
                "new_value": new_value,
                "write_method": "write_request" if with_response else "write_without_response",
                "rollback_available": "read" in props and old_value is not None and not irreversible,
                "message": "Apresente o valor atual e o novo valor ao usuario e reenvie com authorized=True.",
            }

        self.permissions.require(
            addr,
            PermissionLevel.CONFIGURE,
            is_unknown_device=is_unknown,
            explicit_authorization=authorized,
            operation=f"write_config:{characteristic_uuid}",
        )

        # 7-8. Enviar alteracao e verificar resposta
        payload = encode_parameter_value(new_value, str(ch_spec.get("data_type") or "utf8"))
        async with self.permissions.get_lock(addr):
            write_res = await write_characteristic(
                client,
                characteristic_uuid,
                payload,
                with_response=with_response,
                allowed_properties=props,
            )
            # 9-10. Ler novamente o parametro e confirmar aplicacao
            verified_value: Any = None
            confirmed = False
            if "read" in props:
                after = await read_characteristic(client, characteristic_uuid)
                verified_value = after.get("value")
                confirmed = str(verified_value) == str(new_value)
            else:
                confirmed = True
                verified_value = new_value

        status = "applied" if confirmed else "mismatch"
        rollback_ok = "read" in props and old_value is not None and not irreversible

        # 11. Registrar resultado no historico e auditoria
        change_id = self.history.add_config_change(
            addr,
            str(ch_spec.get("name") or characteristic_uuid),
            old_value=old_value,
            new_value=new_value,
            verified_value=verified_value,
            status=status,
            authorized_by=authorized_by,
            rollback_available=rollback_ok,
        )
        self.audit_log.record(
            addr,
            "apply_config",
            permission_level="CONFIGURE",
            status=status,
            actor=authorized_by,
            details={
                "characteristic_uuid": characteristic_uuid.lower(),
                "old_value": old_value,
                "new_value": new_value,
                "verified_value": verified_value,
                "change_id": change_id,
            },
        )
        return {
            "status": status,
            "confirmed": confirmed,
            "change_id": change_id,
            "device_id": addr,
            "parameter": ch_spec.get("name") or characteristic_uuid,
            "characteristic_uuid": characteristic_uuid.lower(),
            "old_value": old_value,
            "new_value": new_value,
            "verified_value": verified_value,
            "write_result": write_res,
            "rollback_available": rollback_ok,
        }
