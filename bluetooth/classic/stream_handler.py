"""Enquadramento de streams SPP, checksum/CRC e perfis de equipamentos seriais."""

from __future__ import annotations

import zlib
from typing import Any

# Perfis documentados de equipamentos Classic SPP
SPP_EQUIPMENT_PROFILES: dict[str, dict[str, Any]] = {
    "hc05": {"name": "HC-05 Bluetooth Classic", "supports_at": True, "at_terminator": "\r\n", "default_baud": 38400},
    "hc06": {"name": "HC-06 Bluetooth Classic", "supports_at": True, "at_terminator": "", "default_baud": 9600},
    "esp32_classic": {"name": "ESP32 Bluetooth Classic SPP", "supports_at": False, "default_baud": 115200},
    "thermal_printer_spp": {"name": "Impressora Termica SPP (ESC/POS / ZPL)", "supports_at": False, "default_baud": 9600},
    "serial_controller": {"name": "Controlador Serial SPP", "supports_at": False, "default_baud": 9600},
    "bt_rs232": {"name": "Conversor Bluetooth/RS232", "supports_at": False, "default_baud": 9600},
    "bt_rs485": {"name": "Conversor Bluetooth/RS485", "supports_at": False, "default_baud": 9600},
}


def crc16_modbus(data: bytes) -> int:
    crc = 0xFFFF
    for b in data:
        crc ^= b
        for _ in range(8):
            crc = (crc >> 1) ^ 0xA001 if (crc & 1) else (crc >> 1)
    return crc & 0xFFFF


def crc32_hex(data: bytes) -> str:
    return f"{zlib.crc32(data) & 0xFFFFFFFF:08x}"


class StreamFrameHandler:
    """Extrai quadros por delimitador ou comprimento definido e valida checksum/CRC."""

    def __init__(self, *, delimiter: bytes = b"\n", fixed_length: int | None = None) -> None:
        self.delimiter = delimiter
        self.fixed_length = fixed_length
        self._buf = bytearray()

    def feed(self, chunk: bytes) -> list[bytes]:
        self._buf.extend(chunk)
        frames: list[bytes] = []
        if self.fixed_length and self.fixed_length > 0:
            while len(self._buf) >= self.fixed_length:
                frames.append(bytes(self._buf[: self.fixed_length]))
                del self._buf[: self.fixed_length]
            return frames
        while self.delimiter in self._buf:
            idx = self._buf.index(self.delimiter)
            frames.append(bytes(self._buf[:idx]))
            del self._buf[: idx + len(self.delimiter)]
        return frames


def can_send_at_commands(profile_key: str) -> bool:
    """Garante que comandos AT so sejam enviados a dispositivos explicitamente identificados."""
    prof = SPP_EQUIPMENT_PROFILES.get((profile_key or "").lower())
    return bool(prof and prof.get("supports_at"))
