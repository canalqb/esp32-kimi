"""Protocolo binario (dados brutos ou estruturados com CRC opcional)."""

from __future__ import annotations

from typing import Any

from ..classic.stream_handler import crc16_modbus


def parse_binary_payload(raw: bytes, *, verify_crc16: bool = False) -> dict[str, Any]:
    data: dict[str, Any] = {
        "raw_hex": raw.hex(),
        "length": len(raw),
    }
    if verify_crc16 and len(raw) >= 3:
        expected = crc16_modbus(raw[:-2])
        actual = int.from_bytes(raw[-2:], "little")
        data["crc16_valid"] = expected == actual
        data["crc16_expected"] = f"0x{expected:04x}"
        data["crc16_actual"] = f"0x{actual:04x}"
    return {
        "protocol": "uninterpreted_binary",
        "interpreted": False,
        "data": data,
    }
