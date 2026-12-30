"""Testes do cliente SNMP (v1/v2c/v3) contra agente simulado em loopback."""

from __future__ import annotations

import socket
import unittest

from central_equipamentos import snmp_codec as codec
from central_equipamentos.config import Settings
from central_equipamentos.models import SnmpValue
from central_equipamentos.snmp_client import (
    SnmpClient,
    SnmpError,
    interpret_snmp_values,
)
from central_equipamentos.tests.mock_snmp import MockSnmpAgent

V3_USER = "monitor"
V3_AUTH_PW = "auth" + "pass123"
V3_PRIV_PW = "priv" + "pass123"


def _v3_creds(level: str = "authPriv", auth_pw: str = V3_AUTH_PW, priv_pw: str = V3_PRIV_PW, user: str = V3_USER) -> dict[str, str]:
    return {
        "username": user,
        "security_level": level,
        "auth_protocol": "SHA",
        "auth_password": auth_pw,
        "priv_protocol": "AES",
        "priv_password": priv_pw,
    }


class SnmpClientTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.agent = MockSnmpAgent()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.agent.close()

    def _client(self, timeout: float = 0.4, retries: int = 0, settings: Settings | None = None) -> SnmpClient:
        cfg = settings or Settings(
            snmp_timeout=timeout, snmp_retries=retries, snmp_rate_limit_per_sec=0
        )
        return SnmpClient(
            timeout=timeout, retries=retries, rate_limit_per_sec=0, settings=cfg
        )

    def test_get_v2c(self) -> None:
        client = self._client()
        vals = client.get(
            "127.0.0.1",
            [
                "1.3.6.1.2.1.1.1.0",
                "1.3.6.1.2.1.1.2.0",
                "1.3.6.1.2.1.1.3.0",
                "1.3.6.1.2.1.1.5.0",
            ],
            version="2c",
            community="public",
            port=self.agent.port,
        )
        self.assertEqual(len(vals), 4)
        self.assertIn("Zebra ZT411", vals[0].value)
        self.assertEqual(vals[1].value, "1.3.6.1.4.1.10642.1.1")
        self.assertEqual(vals[2].value, 123456)
        self.assertEqual(vals[2].snmp_type, "TimeTicks")
        self.assertEqual(vals[3].value, "ZT411-LAB")

    def test_get_v1(self) -> None:
        client = self._client()
        vals = client.get(
            "127.0.0.1",
            ["1.3.6.1.2.1.1.5.0"],
            version="1",
            community="public",
            port=self.agent.port,
        )
        self.assertEqual(vals[0].value, "ZT411-LAB")

    def test_get_unknown_oid_nosuchobject(self) -> None:
        client = self._client()
        vals = client.get(
            "127.0.0.1",
            ["1.3.6.1.2.1.99.999.0"],
            version="2c",
            community="public",
            port=self.agent.port,
        )
        self.assertFalse(vals[0].available)
        self.assertEqual(vals[0].snmp_type, "NoSuchObject")
        self.assertEqual(vals[0].error, "NoSuchObject")

    def test_wrong_community_timeout(self) -> None:
        client = self._client(timeout=0.15, retries=0)
        with self.assertRaises(SnmpError) as ctx:
            client.get(
                "127.0.0.1",
                ["1.3.6.1.2.1.1.1.0"],
                version="2c",
                community="comunidade-errada",
                port=self.agent.port,
            )
        self.assertEqual(ctx.exception.kind, "timeout")

    def test_get_next(self) -> None:
        client = self._client()
        vals = client.get_next(
            "127.0.0.1",
            ["1.3.6.1.2.1.1.1.0"],
            version="2c",
            community="public",
            port=self.agent.port,
        )
        self.assertEqual(vals[0].oid, "1.3.6.1.2.1.1.2.0")
        self.assertEqual(vals[0].value, "1.3.6.1.4.1.10642.1.1")

    def test_walk_system(self) -> None:
        client = self._client()
        vals = client.walk(
            "127.0.0.1",
            "1.3.6.1.2.1.1",
            version="2c",
            community="public",
            port=self.agent.port,
        )
        self.assertEqual(len(vals), 6)
        self.assertTrue(all(v.oid.startswith("1.3.6.1.2.1.1.") for v in vals))

    def test_walk_if_table(self) -> None:
        client = self._client()
        vals = client.walk(
            "127.0.0.1",
            "1.3.6.1.2.1.2.2.1",
            version="2c",
            community="public",
            port=self.agent.port,
        )
        self.assertGreaterEqual(len(vals), 20)
        self.assertTrue(all(v.oid.startswith("1.3.6.1.2.1.2.2.1.") for v in vals))

    def test_walk_empty_root(self) -> None:
        client = self._client()
        vals = client.walk(
            "127.0.0.1",
            "1.3.6.1.2.1.999",
            version="2c",
            community="public",
            port=self.agent.port,
        )
        self.assertEqual(vals, [])

    def test_get_bulk_v1_unsupported(self) -> None:
        client = self._client()
        with self.assertRaises(SnmpError) as ctx:
            client.get_bulk(
                "127.0.0.1",
                ["1.3.6.1.2.1.1.1.0"],
                version="1",
                community="public",
                port=self.agent.port,
            )
        self.assertEqual(ctx.exception.kind, "unsupported")

    def test_get_bulk_v2c(self) -> None:
        client = self._client()
        vals = client.get_bulk(
            "127.0.0.1",
            ["1.3.6.1.2.1.1.1.0"],
            max_repetitions=3,
            version="2c",
            community="public",
            port=self.agent.port,
        )
        self.assertEqual(len(vals), 3)
        self.assertEqual(vals[0].oid, "1.3.6.1.2.1.1.2.0")

    def test_probe_v2c(self) -> None:
        client = self._client()
        result = client.probe(
            "127.0.0.1", port=self.agent.port, communities=["public"], try_v1=True
        )
        self.assertTrue(result["supported"])
        self.assertEqual(result["version"], "2c")
        self.assertIn("Zebra", result["sys_descr"])
        self.assertEqual(result["sys_object_id"], "1.3.6.1.4.1.10642.1.1")
        self.assertEqual(result["sys_name"], "ZT411-LAB")

    def test_probe_no_snmp(self) -> None:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.bind(("127.0.0.1", 0))
        free_port = sock.getsockname()[1]
        sock.close()
        client = self._client(timeout=0.15, retries=0)
        result = client.probe(
            "127.0.0.1", port=free_port, communities=["public"], try_v1=False
        )
        self.assertFalse(result["supported"])
        self.assertIn("Timeout", result["error"])

    def test_probe_v3_authpriv(self) -> None:
        client = self._client()
        result = client.probe(
            "127.0.0.1",
            port=self.agent.port,
            communities=[],
            v3_credentials=[_v3_creds("authPriv")],
            try_v3=True,
            try_v1=False,
        )
        self.assertTrue(result["supported"])
        self.assertEqual(result["version"], "3")
        self.assertIn("Zebra", result["sys_descr"])
        self.assertEqual(result["sys_name"], "ZT411-LAB")

    def test_v3_get_authnopriv(self) -> None:
        client = self._client()
        vals = client.get(
            "127.0.0.1",
            ["1.3.6.1.2.1.1.5.0"],
            version="3",
            port=self.agent.port,
            v3_creds=_v3_creds("authNoPriv"),
        )
        self.assertEqual(vals[0].value, "ZT411-LAB")

    def test_v3_get_noauthnopriv(self) -> None:
        client = self._client()
        vals = client.get(
            "127.0.0.1",
            ["1.3.6.1.2.1.1.5.0"],
            version="3",
            port=self.agent.port,
            v3_creds=_v3_creds("noAuthNoPriv"),
        )
        self.assertEqual(vals[0].value, "ZT411-LAB")

    def test_v3_wrong_auth_password(self) -> None:
        client = self._client()
        with self.assertRaises(SnmpError) as ctx:
            client.get(
                "127.0.0.1",
                ["1.3.6.1.2.1.1.5.0"],
                version="3",
                port=self.agent.port,
                v3_creds=_v3_creds("authPriv", auth_pw="errada" + "123"),
            )
        self.assertEqual(ctx.exception.kind, "auth_error")
        self.assertIn("Report", str(ctx.exception))

    def test_v3_unknown_user(self) -> None:
        client = self._client()
        with self.assertRaises(SnmpError) as ctx:
            client.get(
                "127.0.0.1",
                ["1.3.6.1.2.1.1.5.0"],
                version="3",
                port=self.agent.port,
                v3_creds=_v3_creds("authPriv", user="ninguem"),
            )
        self.assertEqual(ctx.exception.kind, "auth_error")

    def test_set_blocked_by_default(self) -> None:
        client = self._client()
        with self.assertRaises(SnmpError) as ctx:
            client.set(
                "127.0.0.1",
                "1.3.6.1.2.1.1.6.0",
                "Sala 2",
                port=self.agent.port,
                community="public",
            )
        self.assertEqual(ctx.exception.kind, "security_blocked")

    def test_set_blocked_without_confirm_or_authorization(self) -> None:
        cfg = Settings(read_only=False, allow_set=True, snmp_rate_limit_per_sec=0)
        client = self._client(settings=cfg)
        with self.assertRaises(SnmpError) as ctx:
            client.set(
                "127.0.0.1",
                "1.3.6.1.2.1.1.6.0",
                "Sala 2",
                port=self.agent.port,
                community="public",
                confirm=False,
                authorization="autorizado",
            )
        self.assertEqual(ctx.exception.kind, "security_blocked")
        with self.assertRaises(SnmpError) as ctx2:
            client.set(
                "127.0.0.1",
                "1.3.6.1.2.1.1.6.0",
                "Sala 2",
                port=self.agent.port,
                community="public",
                confirm=True,
                authorization="",
            )
        self.assertEqual(ctx2.exception.kind, "security_blocked")

    def test_set_allowed_with_authorization(self) -> None:
        cfg = Settings(read_only=False, allow_set=True, snmp_rate_limit_per_sec=0)
        client = self._client(settings=cfg)
        try:
            result = client.set(
                "127.0.0.1",
                "1.3.6.1.2.1.1.6.0",
                "Sala 2",
                value_type="OCTET STRING",
                port=self.agent.port,
                community="public",
                confirm=True,
                authorization="teste automatizado autorizado",
            )
            self.assertEqual(result.value, "Sala 2")
        finally:
            self.agent.oids["1.3.6.1.2.1.1.6.0"] = (
                codec.TAG_OCTET_STRING,
                "Laboratorio Central",
            )

    def test_set_not_writable(self) -> None:
        cfg = Settings(read_only=False, allow_set=True, snmp_rate_limit_per_sec=0)
        client = self._client(settings=cfg)
        with self.assertRaises(SnmpError) as ctx:
            client.set(
                "127.0.0.1",
                "1.3.6.1.2.1.1.1.0",
                "x",
                port=self.agent.port,
                community="public",
                confirm=True,
                authorization="teste",
            )
        self.assertEqual(ctx.exception.kind, "protocol_error")
        self.assertIn("notWritable", str(ctx.exception))

    def test_collect_standard_v2c(self) -> None:
        client = self._client()
        data = client.collect_standard(
            "127.0.0.1",
            version="2c",
            community="public",
            port=self.agent.port,
            max_rows_per_walk=100,
        )
        self.assertIn("Zebra", data["scalars"]["sysDescr"])
        self.assertEqual(data["scalars"]["sysName"], "ZT411-LAB")
        self.assertEqual(data["scalars"]["sysLocation"], "Laboratorio Central")
        self.assertEqual(len(data["interfaces"]), 2)
        eth0 = data["interfaces"][0]
        self.assertEqual(eth0["name"], "eth0")
        self.assertEqual(eth0["mac"], "00:07:4D:11:22:33")
        self.assertEqual(eth0["oper_status"], "up")
        self.assertEqual(eth0["high_speed_mbps"], 1000)
        wlan0 = data["interfaces"][1]
        self.assertEqual(wlan0["type"], "ieee80211")
        self.assertEqual(wlan0["oper_status"], "down")
        self.assertEqual(len(data["storages"]), 1)
        self.assertEqual(data["storages"][0]["used_percent"], 50.0)
        self.assertEqual(len(data["entities"]), 1)
        self.assertEqual(data["serial_number"], "99A1B2C3D4E5")
        self.assertEqual(data["firmware"], "V89.21.03Z")
        self.assertEqual(data["model"], "ZT411")
        self.assertEqual(data["manufacturer"], "Zebra Technologies")
        self.assertIn("sensor_1_celsius", data["sensors"])
        self.assertEqual(data["sensors"]["sensor_1_celsius"]["value"], 42.5)
        self.assertEqual(data["printers"]["name"], "Zebra ZT411")
        self.assertEqual(data["printers"]["serial"], "99A1B2C3D4E5")
        self.assertEqual(data["printers"]["supplies"][0]["percent"], 75.0)
        self.assertEqual(len(data["printers"]["life_counts"]), 1)
        self.assertEqual(data["bridge"]["base_address"], "00:07:4D:11:22:33")
        self.assertEqual(data["bridge"]["num_ports"], 4)
        self.assertIn("0.0.8802.1.1.2.1.3.3.0", data["lldp"])
        self.assertEqual(data["metrics"]["cpu_load_avg_percent"], 30.0)
        self.assertEqual(data["metrics"]["uptime_seconds"], 1234)
        self.assertEqual(data["metrics"]["interface_count"], 2)

    def test_collect_standard_v3_authpriv(self) -> None:
        client = self._client()
        data = client.collect_standard(
            "127.0.0.1",
            version="3",
            port=self.agent.port,
            v3_creds=_v3_creds("authPriv"),
            max_rows_per_walk=100,
        )
        self.assertEqual(data["scalars"]["sysName"], "ZT411-LAB")
        self.assertIn("sensor_1_celsius", data["sensors"])
        self.assertEqual(data["printers"]["serial"], "99A1B2C3D4E5")

    def test_interpret_snmp_values_direct(self) -> None:
        values = [
            SnmpValue(oid="1.3.6.1.2.1.1.1.0", value="Impressora", snmp_type="OCTET STRING"),
            SnmpValue(oid="1.3.6.1.2.1.43.11.1.1.9.1.1", value=50, snmp_type="INTEGER"),
            SnmpValue(oid="1.3.6.1.2.1.43.11.1.1.8.1.1", value=100, snmp_type="INTEGER"),
            SnmpValue(oid="1.3.6.1.2.1.43.11.1.1.9.2.1", value=-3, snmp_type="INTEGER"),
            SnmpValue(oid="1.3.6.1.2.1.43.11.1.1.8.2.1", value=100, snmp_type="INTEGER"),
            SnmpValue(oid="1.3.6.1.2.1.99.1.1.1.1.2", value=8, snmp_type="INTEGER"),
            SnmpValue(oid="1.3.6.1.2.1.99.1.1.1.2.2", value=9, snmp_type="INTEGER"),
            SnmpValue(oid="1.3.6.1.2.1.99.1.1.1.3.2", value=2, snmp_type="INTEGER"),
            SnmpValue(oid="1.3.6.1.2.1.99.1.1.1.4.2", value=2500, snmp_type="INTEGER"),
        ]
        data = interpret_snmp_values(values)
        supplies = data["printers"]["supplies"]
        self.assertEqual(len(supplies), 2)
        self.assertEqual(supplies[0]["percent"], 50.0)
        self.assertIsNone(supplies[1]["percent"])
        self.assertEqual(data["sensors"]["sensor_2_celsius"]["value"], 25.0)


if __name__ == "__main__":
    unittest.main()
