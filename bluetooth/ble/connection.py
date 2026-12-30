"""Gerenciador de conexao BLE GATT com timeout, lock e deteccao de desconexao."""

from __future__ import annotations

import asyncio
from typing import Any, Callable

try:
    from bleak import BleakClient
    BLEAK_AVAILABLE = True
except Exception:  # pragma: no cover
    BleakClient = None  # type: ignore[assignment]
    BLEAK_AVAILABLE = False


class BleConnectionManager:
    """Mantem conexoes BLE controladas sem operacoes simultaneas incompativeis."""

    def __init__(self, timeout: float = 10.0) -> None:
        self.timeout = timeout
        self._clients: dict[str, Any] = {}
        self._locks: dict[str, asyncio.Lock] = {}
        self._disconnect_callbacks: list[Callable[[str], None]] = []

    @staticmethod
    def _norm(address: str) -> str:
        return (address or "").strip().upper()

    def on_disconnect(self, cb: Callable[[str], None]) -> None:
        self._disconnect_callbacks.append(cb)

    def _lock(self, address: str) -> asyncio.Lock:
        k = self._norm(address)
        if k not in self._locks:
            self._locks[k] = asyncio.Lock()
        return self._locks[k]

    def is_connected(self, address: str) -> bool:
        cli = self._clients.get(self._norm(address))
        return bool(cli and getattr(cli, "is_connected", False))

    async def connect(self, address: str, *, client_factory: Callable[..., Any] | None = None) -> Any:
        addr = self._norm(address)
        async with self._lock(addr):
            existing = self._clients.get(addr)
            if existing and getattr(existing, "is_connected", False):
                return existing
            factory = client_factory or BleakClient
            if factory is None:
                raise RuntimeError("bleak nao instalado")

            def _handle_disc(_client: Any) -> None:
                self._clients.pop(addr, None)
                for cb in self._disconnect_callbacks:
                    try:
                        cb(addr)
                    except Exception:
                        pass

            client = factory(addr, disconnected_callback=_handle_disc, timeout=self.timeout)
            await asyncio.wait_for(client.connect(), timeout=self.timeout)
            self._clients[addr] = client
            return client

    async def disconnect(self, address: str) -> bool:
        addr = self._norm(address)
        async with self._lock(addr):
            cli = self._clients.pop(addr, None)
            if cli is not None:
                try:
                    await cli.disconnect()
                except Exception:
                    pass
                return True
            return False

    async def disconnect_all(self) -> None:
        for addr in list(self._clients.keys()):
            await self.disconnect(addr)
