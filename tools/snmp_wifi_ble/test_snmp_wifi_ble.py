import asyncio
import csv
import tempfile
import time
import unittest
from pathlib import Path

from ble_gateway import read_for_snmp, write_ble_reading
from collector import collect_once


class TestSnmpWifiBle(unittest.TestCase):
    def test_collector_handles_offline_device_without_blocking(self):
        async def fake_fetcher(ip, community, oid, port=161, timeout=2.0):
            if ip == "192.168.0.99":
                return None, "timeout: host desligado"
            if oid == "1.3.6.1.2.1.1.1.0":
                return "ESP32-S3-N4R2", None
            return "42500", None

        devices = [
            {
                "name": "esp32-online",
                "ip": "192.168.0.15",
                "community": "priv",
                "oids": [
                    {"name": "sysDescr", "oid": "1.3.6.1.2.1.1.1.0"},
                    {"name": "temp_c", "oid": "1.3.6.1.4.1.99999.1.0", "scale": 0.001, "unit": "C"},
                ],
            },
            {
                "name": "esp32-offline",
                "ip": "192.168.0.99",
                "community": "priv",
                "oids": [{"name": "sysDescr", "oid": "1.3.6.1.2.1.1.1.0"}],
            },
        ]
        with tempfile.TemporaryDirectory() as tmp:
            csv_file = Path(tmp) / "metrics.csv"
            rows = asyncio.run(collect_once(devices, csv_file, fetcher=fake_fetcher))
            self.assertEqual(len(rows), 3)
            by_key = {(r["device"], r["metric"]): r for r in rows}
            self.assertEqual(by_key[("esp32-online", "sysDescr")]["status"], "ok")
            self.assertEqual(by_key[("esp32-online", "temp_c")]["value"], "42.50")
            self.assertEqual(by_key[("esp32-offline", "sysDescr")]["status"], "error")
            self.assertIn("timeout", by_key[("esp32-offline", "sysDescr")]["error"])

            with csv_file.open(encoding="utf-8") as fh:
                parsed = list(csv.DictReader(fh))
            self.assertEqual(len(parsed), 3)

    def test_ble_gateway_fresh_and_expired_reading(self):
        with tempfile.TemporaryDirectory() as tmp:
            sf = Path(tmp) / "ble.json"
            self.assertEqual(read_for_snmp(sf, max_age_seconds=90), "UNAVAILABLE")
            t0 = time.time()
            write_ble_reading(sf, "26.4", "AA:BB:CC:DD:EE:FF", "00002a6e-0000-1000-8000-00805f9b34fb", ts=t0)
            self.assertEqual(read_for_snmp(sf, max_age_seconds=90, now_ts=t0 + 20), "26.4")
            self.assertEqual(read_for_snmp(sf, max_age_seconds=90, now_ts=t0 + 120), "UNAVAILABLE")


if __name__ == "__main__":
    unittest.main()
