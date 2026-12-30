"""Assinatura de Notifications e Indications BLE GATT."""

from __future__ import annotations

from typing import Any, Callable

from .gatt_services import decode_characteristic_value


class BleNotificationManager:
    """Gerencia recebimento continuo via Notifications e Indications BLE."""

    def __init__(self) -> None:
        self._active: dict[tuple[str, str], Callable[[dict[str, Any]], None]] = {}

    async def subscribe(
        self,
        client: Any,
        address: str,
        characteristic_uuid: str,
        callback: Callable[[dict[str, Any]], None],
        *,
        mode: str = "notification",
    ) -> None:
        key = (address.strip().upper(), characteristic_uuid.strip().lower())

        def _on_data(_sender: Any, data: bytearray) -> None:
            decoded = decode_characteristic_value(characteristic_uuid, bytes(data))
            decoded["delivery_mode"] = mode  # notification | indication
            decoded["device_address"] = key[0]
            decoded["characteristic_uuid"] = key[1]
            callback(decoded)

        await client.start_notify(characteristic_uuid, _on_data)
        self._active[key] = callback

    async def unsubscribe(self, client: Any, address: str, characteristic_uuid: str) -> bool:
        key = (address.strip().upper(), characteristic_uuid.strip().lower())
        if key not in self._active:
            return False
        try:
            await client.stop_notify(characteristic_uuid)
        finally:
            self._active.pop(key, None)
        return True

    def active_subscriptions(self) -> list[dict[str, str]]:
        return [{"address": a, "characteristic_uuid": c} for a, c in self._active.keys()]
