"""Biblioteca de servicos e caracteristicas GATT padronizados (Bluetooth SIG)."""

from __future__ import annotations

import struct
from typing import Any

STANDARD_SERVICES: dict[str, str] = {
    "00001800-0000-1000-8000-00805f9b34fb": "Generic Access",
    "00001801-0000-1000-8000-00805f9b34fb": "Generic Attribute",
    "0000180a-0000-1000-8000-00805f9b34fb": "Device Information Service",
    "0000180f-0000-1000-8000-00805f9b34fb": "Battery Service",
    "0000181a-0000-1000-8000-00805f9b34fb": "Environmental Sensing",
    "0000180d-0000-1000-8000-00805f9b34fb": "Heart Rate",
    "6e400001-b5a3-f393-e0a9-e50e24dcca9e": "Nordic UART Service",
}

STANDARD_CHARACTERISTICS: dict[str, dict[str, str]] = {
    "00002a00-0000-1000-8000-00805f9b34fb": {"name": "device_name", "type": "utf8", "unit": ""},
    "00002a29-0000-1000-8000-00805f9b34fb": {"name": "manufacturer", "type": "utf8", "unit": ""},
    "00002a24-0000-1000-8000-00805f9b34fb": {"name": "model", "type": "utf8", "unit": ""},
    "00002a25-0000-1000-8000-00805f9b34fb": {"name": "serial_number", "type": "utf8", "unit": ""},
    "00002a26-0000-1000-8000-00805f9b34fb": {"name": "firmware_version", "type": "utf8", "unit": ""},
    "00002a27-0000-1000-8000-00805f9b34fb": {"name": "hardware_version", "type": "utf8", "unit": ""},
    "00002a19-0000-1000-8000-00805f9b34fb": {"name": "battery", "type": "uint8", "unit": "%"},
    "00002a6e-0000-1000-8000-00805f9b34fb": {"name": "temperature", "type": "sint16_100", "unit": "C"},
    "00002a6f-0000-1000-8000-00805f9b34fb": {"name": "humidity", "type": "uint16_100", "unit": "%"},
    "00002a6d-0000-1000-8000-00805f9b34fb": {"name": "pressure", "type": "uint32_10", "unit": "Pa"},
    "00002a37-0000-1000-8000-00805f9b34fb": {"name": "heart_rate", "type": "heart_rate", "unit": "bpm"},
    "6e400002-b5a3-f393-e0a9-e50e24dcca9e": {"name": "nus_rx", "type": "utf8", "unit": ""},
    "6e400003-b5a3-f393-e0a9-e50e24dcca9e": {"name": "nus_tx", "type": "utf8", "unit": ""},
}


def describe_service(uuid: str) -> str:
    return STANDARD_SERVICES.get((uuid or "").lower(), "Proprietary Service")


def decode_characteristic_value(uuid: str, raw: bytes) -> dict[str, Any]:
    """Decodifica valor binario de caracteristica GATT conhecida ou retorna bruto."""
    u = (uuid or "").lower()
    spec = STANDARD_CHARACTERISTICS.get(u)
    if not spec:
        return {
            "name": u,
            "value": raw.hex(),
            "raw_hex": raw.hex(),
            "unit": "",
            "data_type": "bytes",
            "interpretation_source": "uninterpreted_raw",
        }
    dtype = spec["type"]
    val: Any = raw.hex()
    try:
        if dtype == "utf8":
            val = raw.decode("utf-8", errors="replace").strip("\x00").strip()
        elif dtype == "uint8" and len(raw) >= 1:
            val = int(raw[0])
        elif dtype == "sint16_100" and len(raw) >= 2:
            val = round(struct.unpack("<h", raw[:2])[0] / 100.0, 2)
        elif dtype == "uint16_100" and len(raw) >= 2:
            val = round(struct.unpack("<H", raw[:2])[0] / 100.0, 2)
        elif dtype == "uint32_10" and len(raw) >= 4:
            val = round(struct.unpack("<I", raw[:4])[0] / 10.0, 1)
        elif dtype == "heart_rate" and len(raw) >= 2:
            flags = raw[0]
            val = struct.unpack("<H", raw[1:3])[0] if (flags & 0x01) and len(raw) >= 3 else int(raw[1])
    except Exception:
        val = raw.hex()

    return {
        "name": spec["name"],
        "value": val,
        "raw_hex": raw.hex(),
        "unit": spec["unit"],
        "data_type": dtype,
        "interpretation_source": "bluetooth_sig_standard",
    }
