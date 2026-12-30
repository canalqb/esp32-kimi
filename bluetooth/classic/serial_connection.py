"""Comunicacao serial bidirecional Bluetooth Classic SPP via PySerial."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from typing import Any, Callable

try:
    import serial
    PYSERIAL_AVAILABLE = True
except Exception:  # pragma: no cover
    serial = None  # type: ignore[assignment]
    PYSERIAL_AVAILABLE = False


@dataclass
class SerialConfig:
    port: str
    baudrate: int = 9600
    bytesize: int = 8
    parity: str = "N"
    stopbits: float = 1
    timeout: float = 2.0
    xonxoff: bool = False
    rtscts: bool = False
    dsrdtr: bool = False


class BluetoothSerialConnection:
    """Conexao serial SPP com timeout, buffer de recepcao e reconexao controlada."""

    def __init__(self, config: SerialConfig, *, serial_factory: Callable[..., Any] | None = None) -> None:
        self.config = config
        self._factory = serial_factory or (serial.Serial if serial is not None else None)
        self._handle: Any = None
        self._rx_buffer = bytearray()
        self._lock = asyncio.Lock()

    @property
    def is_open(self) -> bool:
        return bool(self._handle and getattr(self._handle, "is_open", False))

    async def open(self) -> None:
        async with self._lock:
            if self.is_open:
                return
            if self._factory is None:
                raise RuntimeError("pyserial nao instalado")

            def _open() -> Any:
                return self._factory(
                    port=self.config.port,
                    baudrate=self.config.baudrate,
                    bytesize=self.config.bytesize,
                    parity=self.config.parity,
                    stopbits=self.config.stopbits,
                    timeout=self.config.timeout,
                    xonxoff=self.config.xonxoff,
                    rtscts=self.config.rtscts,
                    dsrdtr=self.config.dsrdtr,
                )

            self._handle = await asyncio.to_thread(_open)

    async def close(self) -> None:
        async with self._lock:
            if self._handle is not None:
                try:
                    await asyncio.to_thread(self._handle.close)
                finally:
                    self._handle = None

    async def write(self, data: bytes) -> int:
        if not self.is_open:
            raise ConnectionError(f"Porta serial {self.config.port} fechada")
        async with self._lock:
            written = await asyncio.to_thread(self._handle.write, data)
            if hasattr(self._handle, "flush"):
                await asyncio.to_thread(self._handle.flush)
            return int(written or 0)

    async def read_line(self, delimiter: bytes = b"\n", max_bytes: int = 4096) -> bytes:
        if not self.is_open:
            raise ConnectionError(f"Porta serial {self.config.port} fechada")
        async with self._lock:
            if hasattr(self._handle, "read_until"):
                chunk = await asyncio.to_thread(self._handle.read_until, delimiter, max_bytes)
            else:
                chunk = await asyncio.to_thread(self._handle.read, max_bytes)
            data = bytes(chunk or b"")
            self._rx_buffer.extend(data)
            if len(self._rx_buffer) > 65536:
                del self._rx_buffer[:-32768]
            return data

    async def send_and_receive(self, payload: bytes, *, delimiter: bytes = b"\n") -> bytes:
        await self.write(payload)
        return await self.read_line(delimiter=delimiter)
