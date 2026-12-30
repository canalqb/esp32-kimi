"""Camada BLE GATT: conexao, servicos, caracteristicas, notificacoes e operacoes."""

from .characteristics import discover_gatt_profile
from .connection import BLEAK_AVAILABLE, BleConnectionManager
from .gatt_services import STANDARD_CHARACTERISTICS, STANDARD_SERVICES, decode_characteristic_value, describe_service
from .notifications import BleNotificationManager
from .operations import chunk_for_mtu, read_characteristic, write_characteristic

__all__ = [
    "BLEAK_AVAILABLE",
    "BleConnectionManager",
    "BleNotificationManager",
    "STANDARD_CHARACTERISTICS",
    "STANDARD_SERVICES",
    "chunk_for_mtu",
    "decode_characteristic_value",
    "describe_service",
    "discover_gatt_profile",
    "read_characteristic",
    "write_characteristic",
]
