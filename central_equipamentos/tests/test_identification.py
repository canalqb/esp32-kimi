"""Testes do motor de identificacao inteligente e regras de series."""

from __future__ import annotations

import unittest

from central_equipamentos.identification import (
    detect_model_from_text,
    detect_vendor_from_text,
    identify_device,
    identify_from_serial,
)
from central_equipamentos.models import Device
from central_equipamentos.oui import (
    is_multicast_mac,
    is_random_mac,
    lookup_vendor,
    mac_prefix,
    normalize_mac,
)


class IdentificationTests(unittest.TestCase):
    def test_oui_helpers(self) -> None:
        self.assertEqual(normalize_mac("00-07-4d-11-22-33"), "00:07:4D:11:22:33")
        self.assertEqual(mac_prefix("00:07:4D:11:22:33"), "00:07:4D")
        self.assertFalse(is_random_mac("00:07:4D:11:22:33"))
        self.assertTrue(is_random_mac("02:AA:BB:CC:DD:EE"))
        self.assertTrue(is_multicast_mac("01:00:5E:00:00:01"))
        self.assertEqual(lookup_vendor("00:07:4D:11:22:33")[0], "Zebra Technologies")
        self.assertEqual(lookup_vendor("00:04:00:11:22:33")[0], "Lexmark")
        self.assertEqual(lookup_vendor("02:AA:BB:CC:DD:EE"), ("", "random_mac"))
        self.assertEqual(lookup_vendor(""), ("", ""))

    def test_serial_rules(self) -> None:
        zt = identify_from_serial("99A1B2C3D4E5")
        self.assertIsNotNone(zt)
        self.assertEqual(zt["manufacturer"], "Zebra Technologies")
        self.assertEqual(zt["model"], "ZT411")
        self.assertEqual(zt["device_type"], "printer")
        self.assertIsNone(identify_from_serial("99A1B2C3D4E"))
        self.assertIsNone(identify_from_serial("98A1B2C3D4E5"))
        self.assertIsNone(identify_from_serial("99A1B2C3D4E56"))

        xerox = identify_from_serial("Y12345678")
        self.assertIsNotNone(xerox)
        self.assertEqual(xerox["manufacturer"], "Xerox")
        self.assertIsNone(identify_from_serial("Y1234567"))
        self.assertIsNone(identify_from_serial("Y123456789"))

        xm = identify_from_serial("7020123456789")
        self.assertIsNotNone(xm)
        self.assertEqual(xm["manufacturer"], "Lexmark")
        self.assertEqual(xm["model"], "XM3350")
        self.assertIsNone(identify_from_serial("702012345678"))

        m3 = identify_from_serial("4620123456789")
        self.assertIsNotNone(m3)
        self.assertEqual(m3["manufacturer"], "Lexmark")
        self.assertEqual(m3["model"], "M3350")

        for serial in ("XX123456789012", "XZ123456789012"):
            zq = identify_from_serial(serial)
            self.assertIsNotNone(zq)
            self.assertEqual(zq["manufacturer"], "Zebra Technologies")
            self.assertEqual(zq["model"], "ZQ630")
        self.assertIsNone(identify_from_serial("XX12345678901"))
        self.assertIsNone(identify_from_serial("XY123456789012"))
        self.assertIsNone(identify_from_serial(""))
        self.assertEqual(identify_from_serial(" 99a1b2c3d4e5 ")["model"], "ZT411")

    def test_detect_vendor_and_model_text(self) -> None:
        self.assertEqual(detect_vendor_from_text("Zebra ZT411-203dpi"), "Zebra Technologies")
        self.assertEqual(detect_model_from_text("Zebra ZT411-203dpi"), "ZT411")
        self.assertEqual(detect_vendor_from_text("Lexmark XM3350 MFP"), "Lexmark")
        self.assertEqual(detect_model_from_text("Lexmark XM3350 MFP"), "XM3350")
        self.assertEqual(detect_vendor_from_text("Xerox WorkCentre 7845"), "Xerox")
        self.assertEqual(detect_model_from_text("Xerox WorkCentre 7845"), "WorkCentre 7845")
        self.assertEqual(detect_vendor_from_text("Cisco IOS XE Catalyst 2960"), "Cisco")
        self.assertEqual(detect_model_from_text("Cisco IOS XE Catalyst 2960"), "Catalyst 2960")
        self.assertEqual(detect_vendor_from_text("RouterOS 7.14"), "MikroTik")
        self.assertEqual(detect_model_from_text("RouterOS 7.14"), "RouterOS 7.14")
        self.assertEqual(detect_vendor_from_text("texto qualquer"), "")
        self.assertEqual(detect_model_from_text("texto qualquer"), "")

    def test_identify_oui_only_is_partial(self) -> None:
        dev = Device(mac="00:07:4D:11:22:33", connection_type="lan")
        identify_device(dev)
        self.assertEqual(dev.manufacturer, "Zebra Technologies")
        self.assertEqual(dev.identification_level, "partial")
        self.assertEqual(dev.confidence, 30)
        self.assertEqual(dev.evidence[0]["source"], "oui")

    def test_identify_serial_rule_identified(self) -> None:
        dev = Device(serial_number="99A1B2C3D4E5", connection_type="usb")
        identify_device(dev)
        self.assertEqual(dev.identification_level, "identified")
        self.assertEqual(dev.manufacturer, "Zebra Technologies")
        self.assertEqual(dev.model, "ZT411")
        self.assertEqual(dev.family, "Zebra ZT411")
        self.assertEqual(dev.device_type, "printer")
        self.assertEqual(dev.confidence, 45)

    def test_identify_snmp_sysdescr_and_pen(self) -> None:
        dev = Device(connection_type="lan", ip="192.168.0.50")
        identify_device(
            dev,
            snmp_info={
                "sys_descr": "Lexmark MX622 MFP",
                "sys_object_id": "1.3.6.1.4.1.641.6.1",
            },
        )
        self.assertEqual(dev.identification_level, "identified")
        self.assertEqual(dev.manufacturer, "Lexmark")
        self.assertEqual(dev.model, "MX622")
        self.assertEqual(dev.device_type, "printer")
        self.assertGreaterEqual(dev.confidence, 45)

    def test_identify_snmp_printer_serial_rule(self) -> None:
        dev = Device(connection_type="lan", ip="192.168.0.51")
        identify_device(
            dev,
            snmp_info={
                "printers": {
                    "name": "Lexmark XM3350",
                    "serial": "7020123456789",
                }
            },
        )
        self.assertEqual(dev.identification_level, "identified")
        self.assertEqual(dev.manufacturer, "Lexmark")
        self.assertEqual(dev.model, "XM3350")
        self.assertEqual(dev.serial_number, "7020123456789")
        self.assertEqual(dev.device_type, "printer")
        self.assertGreaterEqual(dev.confidence, 80)

    def test_identify_http_printer_partial(self) -> None:
        dev = Device(ip="192.168.0.52", connection_type="lan")
        identify_device(
            dev,
            http_info={
                "server": "Lexmark_HTTP",
                "title": "Lexmark XM3350 Web",
                "printer_hint": True,
            },
        )
        self.assertEqual(dev.manufacturer, "Lexmark")
        self.assertEqual(dev.model, "XM3350")
        self.assertEqual(dev.device_type, "printer")
        self.assertEqual(dev.identification_level, "partial")

    def test_identify_usb_esp32(self) -> None:
        dev = Device(connection_type="usb", address="usb:303A:1001:64E833726DC0")
        identify_device(
            dev,
            usb_info={
                "vid": "303A",
                "pid": "1001",
                "manufacturer": "Espressif",
                "product": "USB JTAG/serial debug unit",
                "device_class": "Ports (COM & LPT)",
                "serial": "64:E8:33:72:6D:C0",
            },
        )
        self.assertEqual(dev.identification_level, "identified")
        self.assertEqual(dev.manufacturer, "Espressif")
        self.assertEqual(dev.model, "USB JTAG/serial debug unit")
        self.assertEqual(dev.device_type, "serial_adapter")

    def test_identify_bluetooth_company_id(self) -> None:
        dev = Device(connection_type="ble", address="AA:BB:CC:DD:EE:FF")
        identify_device(
            dev,
            bt_info={
                "name": "Mouse BT",
                "company_ids": [0x004C],
                "connection_type": "ble",
            },
        )
        self.assertEqual(dev.manufacturer, "Apple")
        self.assertEqual(dev.device_type, "ble_device")
        self.assertEqual(dev.identification_level, "partial")

    def test_identify_consistent_sources_bonus(self) -> None:
        dev = Device(mac="00:07:4D:11:22:33", connection_type="lan")
        identify_device(
            dev,
            snmp_info={
                "sys_descr": "Zebra ZT411-203dpi",
                "sys_object_id": "1.3.6.1.4.1.10642.1.1",
            },
        )
        self.assertEqual(dev.identification_level, "identified")
        self.assertEqual(dev.manufacturer, "Zebra Technologies")
        self.assertEqual(dev.model, "ZT411")
        self.assertGreaterEqual(dev.confidence, 85)

    def test_identify_weak_evidence_unknown(self) -> None:
        dev = Device(connection_type="lan")
        identify_device(dev)
        self.assertEqual(dev.identification_level, "unknown")
        self.assertEqual(dev.confidence, 0)


if __name__ == "__main__":
    unittest.main()
