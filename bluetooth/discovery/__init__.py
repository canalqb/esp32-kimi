"""Descoberta de dispositivos Bluetooth (BLE, Classic, pareados e adaptadores)."""

from .ble_scanner import BLEAK_AVAILABLE, scan_ble_devices
from .classic_scanner import detect_bluetooth_adapters, scan_classic_and_paired
from .device_discovery import DeviceDiscovery

__all__ = [
    "BLEAK_AVAILABLE",
    "DeviceDiscovery",
    "detect_bluetooth_adapters",
    "scan_ble_devices",
    "scan_classic_and_paired",
]
