"""Camada Bluetooth Classic SPP / Serial."""

from .pairing import get_pairing_status, request_pairing_authorization
from .port_manager import PYSERIAL_AVAILABLE, list_bluetooth_serial_ports
from .serial_connection import BluetoothSerialConnection, SerialConfig
from .stream_handler import SPP_EQUIPMENT_PROFILES, StreamFrameHandler, can_send_at_commands, crc16_modbus, crc32_hex

__all__ = [
    "BluetoothSerialConnection",
    "PYSERIAL_AVAILABLE",
    "SPP_EQUIPMENT_PROFILES",
    "SerialConfig",
    "StreamFrameHandler",
    "can_send_at_commands",
    "crc16_modbus",
    "crc32_hex",
    "get_pairing_status",
    "list_bluetooth_serial_ports",
    "request_pairing_authorization",
]
