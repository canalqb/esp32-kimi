"""Testes dos adaptadores de descoberta e protocolos (LAN, HTTP, SSH, MQTT, Modbus, USB, Serial, Wi-Fi, BT, Remoto)."""

from __future__ import annotations

import socket
import struct
import unittest

from central_equipamentos.config import Settings
from central_equipamentos.discovery.bluetooth import BluetoothDiscoveryAdapter
from central_equipamentos.discovery.http_probe import HttpProtocolAdapter, probe_http
from central_equipamentos.discovery.lan import (
    _encode_dns_name,
    build_mdns_query,
    build_ssdp_msearch,
    fetch_upnp_description,
    parse_dns_name,
    parse_mdns_response,
    parse_ssdp_response,
    scan_tcp_ports,
)
from central_equipamentos.discovery.modbus import (
    ModbusError,
    ModbusProtocolAdapter,
    build_rtu_request,
    build_tcp_request,
    crc16_modbus,
    decode_registers,
    parse_rtu_response,
    parse_tcp_response,
    read_modbus_tcp,
    write_modbus_tcp,
)
from central_equipamentos.discovery.mqtt import (
    build_mqtt_connect,
    build_mqtt_disconnect,
    probe_mqtt,
)
from central_equipamentos.discovery.remote import RemoteDiscoveryAdapter
from central_equipamentos.discovery.serial_ports import (
    SerialDiscoveryAdapter,
    list_serial_port_infos,
)
from central_equipamentos.discovery.ssh_probe import probe_ssh_banner
from central_equipamentos.discovery.usb import UsbDiscoveryAdapter
from central_equipamentos.discovery.wifi import WifiDiscoveryAdapter
from central_equipamentos.tests.helpers import (
    LocalHttpServer,
    MockModbusTcpServer,
    MockMqttBroker,
    MockSshServer,
)


def _dns_record(name: str, rtype: int, rdata: bytes, ttl: int = 120) -> bytes:
    return (
        _encode_dns_name(name)
        + struct.pack("!HHIH", rtype, 1, ttl, len(rdata))
        + rdata
    )


class DiscoveryTests(unittest.TestCase):
    def test_scan_tcp_ports(self) -> None:
        server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        server.bind(("127.0.0.1", 0))
        server.listen(1)
        open_port = int(server.getsockname()[1])
        closed_sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        closed_sock.bind(("127.0.0.1", 0))
        closed_port = int(closed_sock.getsockname()[1])
        closed_sock.close()
        try:
            services = scan_tcp_ports(
                "127.0.0.1",
                ports={open_port: "test-svc", closed_port: "closed-svc"},
                timeout=0.5,
            )
            self.assertEqual(len(services), 1)
            self.assertEqual(services[0].port, open_port)
            self.assertEqual(services[0].name, "test-svc")
            self.assertEqual(services[0].state, "open")
        finally:
            server.close()

    def test_mdns_query_and_parse(self) -> None:
        query = build_mdns_query("_ipp._tcp.local")
        self.assertEqual(len(query), 12 + len(_encode_dns_name("_ipp._tcp.local")) + 4)
        self.assertEqual(query[4:6], b"\x00\x01")
        self.assertEqual(query[-4:], struct.pack("!HH", 12, 1))

        # nome simples e ponteiro de compressao
        base = _encode_dns_name("printer.local")
        name, end = parse_dns_name(base, 0)
        self.assertEqual(name, "printer.local")
        self.assertEqual(end, len(base))
        compressed, end2 = parse_dns_name(base + b"\xc0\x00", len(base))
        self.assertEqual(compressed, "printer.local")
        self.assertEqual(end2, len(base) + 2)

        # resposta sintetica com PTR, SRV, TXT e A
        ptr_rdata = _encode_dns_name("Printer._ipp._tcp.local")
        srv_rdata = struct.pack("!HHH", 0, 0, 631) + _encode_dns_name("printer.local")
        txt_rdata = b"\x09txtvers=1\x06rp=raw"
        a_rdata = bytes([192, 168, 1, 50])
        records = (
            _dns_record("_ipp._tcp.local", 12, ptr_rdata)
            + _dns_record("Printer._ipp._tcp.local", 33, srv_rdata)
            + _dns_record("Printer._ipp._tcp.local", 16, txt_rdata)
            + _dns_record("printer.local", 1, a_rdata)
        )
        header = struct.pack("!HHHHHH", 0, 0x8400, 0, 4, 0, 0)
        parsed = parse_mdns_response(header + records)
        self.assertEqual(len(parsed), 4)
        self.assertEqual(parsed[0]["type"], 12)
        self.assertEqual(parsed[0]["value"], "Printer._ipp._tcp.local")
        self.assertEqual(parsed[1]["type"], 33)
        self.assertEqual(parsed[1]["srv"]["port"], 631)
        self.assertEqual(parsed[1]["srv"]["target"], "printer.local")
        self.assertEqual(parsed[2]["type"], 16)
        self.assertEqual(parsed[2]["txt"]["txtvers"], "1")
        self.assertEqual(parsed[2]["txt"]["rp"], "raw")
        self.assertEqual(parsed[3]["type"], 1)
        self.assertEqual(parsed[3]["value"], "192.168.1.50")
        self.assertEqual(parse_mdns_response(b"curto"), [])

    def test_ssdp_msearch_and_parse(self) -> None:
        msg = build_ssdp_msearch()
        self.assertIn(b"M-SEARCH * HTTP/1.1", msg)
        self.assertIn(b"ST: ssdp:all", msg)
        self.assertIn(b'HOST: 239.255.255.250:1900', msg)
        self.assertIn(b'MAN: "ssdp:discover"', msg)

        raw = (
            "HTTP/1.1 200 OK\r\n"
            "CACHE-CONTROL: max-age=1800\r\n"
            "LOCATION: http://192.168.1.50:80/desc.xml\r\n"
            "SERVER: Linux UPnP/1.0 Printer/1.0\r\n"
            "ST: urn:schemas-upnp-org:device:Printer:1\r\n"
            "USN: uuid:1234::urn:schemas-upnp-org:device:Printer:1\r\n"
            "\r\n"
        ).encode("utf-8")
        parsed = parse_ssdp_response(raw)
        self.assertEqual(parsed["cache_control"], "max-age=1800")
        self.assertEqual(parsed["location"], "http://192.168.1.50:80/desc.xml")
        self.assertEqual(parsed["server"], "Linux UPnP/1.0 Printer/1.0")
        self.assertEqual(parsed["st"], "urn:schemas-upnp-org:device:Printer:1")
        self.assertEqual(parsed["usn"], "uuid:1234::urn:schemas-upnp-org:device:Printer:1")

    def test_fetch_upnp_description(self) -> None:
        with LocalHttpServer() as srv:
            info = fetch_upnp_description(f"http://127.0.0.1:{srv.port}/desc.xml", timeout=2.0)
        self.assertEqual(info["manufacturer"], "Lexmark")
        self.assertEqual(info["model_name"], "XM3350")
        self.assertEqual(info["model_number"], "7525")
        self.assertEqual(info["friendly_name"], "Impressora Lab")
        self.assertEqual(info["serial_number"], "7020123456789")
        self.assertEqual(info["device_type"], "urn:schemas-upnp-org:device:Printer:1")
        self.assertEqual(fetch_upnp_description("ftp://invalido/desc.xml"), {})

    def test_probe_http(self) -> None:
        with LocalHttpServer() as srv:
            info = probe_http("127.0.0.1", port=srv.port, scheme="http", timeout=2.0)
        self.assertEqual(info["status_code"], 200)
        self.assertEqual(info["server"], "Lexmark_HTTP")
        self.assertEqual(info["title"], "Lexmark XM3350 Web")
        self.assertTrue(info["printer_hint"])
        self.assertEqual(info["error"], "")

    def test_probe_ssh_banner(self) -> None:
        with MockSshServer() as srv:
            info = probe_ssh_banner("127.0.0.1", port=srv.port, timeout=2.0)
        self.assertTrue(info["open"])
        self.assertIn("SSH-2.0-OpenSSH_9.6p1", info["banner"])
        self.assertEqual(info["product"], "OpenSSH")
        self.assertEqual(info["version"], "9.6p1")
        self.assertEqual(info["error"], "")

    def test_probe_mqtt(self) -> None:
        self.assertTrue(build_mqtt_connect().startswith(b"\x10"))
        self.assertIn(b"MQTT", build_mqtt_connect())
        self.assertEqual(build_mqtt_disconnect(), b"\xe0\x00")

        with MockMqttBroker(0) as broker:
            ok = probe_mqtt("127.0.0.1", port=broker.port, timeout=2.0)
        self.assertTrue(ok["open"])
        self.assertTrue(ok["connected"])
        self.assertEqual(ok["connack"], 0)
        self.assertFalse(ok["auth_required"])
        self.assertEqual(ok["error"], "")

        with MockMqttBroker(5) as broker:
            denied = probe_mqtt("127.0.0.1", port=broker.port, timeout=2.0)
        self.assertTrue(denied["open"])
        self.assertFalse(denied["connected"])
        self.assertEqual(denied["connack"], 5)
        self.assertTrue(denied["auth_required"])
        self.assertIn("CONNACK", denied["error"])

    def test_modbus_frames_and_crc(self) -> None:
        self.assertEqual(crc16_modbus(b"\x01\x03\x00\x00\x00\x0a"), 0xCDC5)
        req = build_rtu_request(1, 3, 0, 10)
        self.assertEqual(req, bytes.fromhex("01030000000AC5CD"))

        body = bytes.fromhex("01030412345678")
        crc = crc16_modbus(body)
        frame = body + struct.pack("<H", crc)
        parsed = parse_rtu_response(frame)
        self.assertEqual(parsed["slave"], 1)
        self.assertEqual(parsed["function"], 3)
        self.assertEqual(parsed["byte_count"], 4)
        self.assertEqual(parsed["data"], bytes.fromhex("12345678"))
        self.assertEqual(decode_registers(3, parsed["data"]), [0x1234, 0x5678])

        bad = frame[:-1] + bytes([frame[-1] ^ 0xFF])
        with self.assertRaises(ModbusError):
            parse_rtu_response(bad)

        exc_body = bytes.fromhex("018302")
        exc_frame = exc_body + struct.pack("<H", crc16_modbus(exc_body))
        with self.assertRaises(ModbusError) as ctx:
            parse_rtu_response(exc_frame)
        self.assertIn("Excecao", str(ctx.exception))

        tcp_req = build_tcp_request(7, 1, 3, 0, 2)
        self.assertEqual(tcp_req[:7], struct.pack("!HHHB", 7, 0, 6, 1))
        self.assertEqual(tcp_req[7:], bytes.fromhex("0300000002"))
        tcp_pdu = bytes.fromhex("030412345678")
        tcp_resp = struct.pack("!HHHB", 7, 0, len(tcp_pdu) + 1, 1) + tcp_pdu
        tcp_parsed = parse_tcp_response(tcp_resp)
        self.assertEqual(tcp_parsed["transaction_id"], 7)
        self.assertEqual(tcp_parsed["unit_id"], 1)
        self.assertEqual(tcp_parsed["function"], 3)
        self.assertEqual(tcp_parsed["byte_count"], 4)
        self.assertEqual(decode_registers(3, tcp_parsed["data"]), [0x1234, 0x5678])

        self.assertEqual(
            decode_registers(1, b"\x05"),
            [True, False, True, False, False, False, False, False],
        )
        with self.assertRaises(ModbusError):
            decode_registers(3, b"\x01")

    def test_read_modbus_tcp_mock(self) -> None:
        with MockModbusTcpServer((0x1234, 0x5678)) as srv:
            data = read_modbus_tcp(
                "127.0.0.1", port=srv.port, function=3, address=0, quantity=2, timeout=2.0
            )
            self.assertEqual(data["transport"], "tcp")
            self.assertEqual(data["function"], 3)
            self.assertEqual(data["values"], [4660, 22136])

            bits = read_modbus_tcp(
                "127.0.0.1", port=srv.port, function=1, address=0, quantity=4, timeout=2.0
            )
            self.assertEqual(bits["values"][:4], [True, False, True, False])

            adapter = ModbusProtocolAdapter()
            probe = adapter.probe("127.0.0.1", {"port": srv.port, "quantity": 2, "timeout": 2.0})
            self.assertTrue(probe["ok"])
            self.assertEqual(probe["values"], [4660, 22136])

    def test_write_modbus_tcp_blocked(self) -> None:
        cfg = Settings(read_only=True, allow_set=False)
        with self.assertRaises(ModbusError) as ctx:
            write_modbus_tcp("127.0.0.1", port=502, function=6, address=0, value=1, settings=cfg)
        self.assertIn("bloqueada", str(ctx.exception))

        cfg2 = Settings(read_only=False, allow_set=True)
        with self.assertRaises(ModbusError) as ctx2:
            write_modbus_tcp(
                "127.0.0.1", port=502, function=6, address=0, value=1,
                confirm=False, authorization="teste", settings=cfg2,
            )
        self.assertIn("bloqueada", str(ctx2.exception))

    def test_serial_ports_real(self) -> None:
        infos = list_serial_port_infos()
        self.assertIsInstance(infos, list)
        for info in infos:
            for key in ("device", "description", "vid", "pid", "hwid"):
                self.assertIn(key, info)
        adapter = SerialDiscoveryAdapter()
        available, _reason = adapter.is_available()
        self.assertTrue(available)
        result = adapter.discover()
        self.assertEqual(result.adapter_id, "serial")
        self.assertEqual(result.errors, [])
        for dev in result.items:
            self.assertEqual(dev.connection_type, "serial")
            self.assertTrue(dev.address.startswith("serial:"))

    def test_usb_discovery_real(self) -> None:
        adapter = UsbDiscoveryAdapter()
        available, _reason = adapter.is_available()
        self.assertTrue(available)
        result = adapter.discover()
        self.assertEqual(result.adapter_id, "usb")
        self.assertEqual(result.errors, [])
        for dev in result.items:
            self.assertEqual(dev.connection_type, "usb")
            self.assertIn("vid", dev.extra)
            self.assertIn("pid", dev.extra)

    def test_wifi_discovery_graceful(self) -> None:
        adapter = WifiDiscoveryAdapter()
        result = adapter.discover()
        self.assertEqual(result.adapter_id, "wifi")
        self.assertTrue(result.limitations)
        self.assertEqual(result.errors, [])

    def test_bluetooth_availability(self) -> None:
        adapter = BluetoothDiscoveryAdapter()
        available, reason = adapter.is_available()
        self.assertTrue(available, reason)

    def test_remote_adapter_blocks_unauthorized(self) -> None:
        adapter = RemoteDiscoveryAdapter()
        result = adapter.discover({"targets": ["8.8.8.8"]})
        self.assertEqual(result.adapter_id, "remote")
        self.assertTrue(any("bloqueado" in e for e in result.errors), result.errors)
        self.assertEqual(result.items, [])

    def test_http_protocol_adapter(self) -> None:
        adapter = HttpProtocolAdapter()
        blocked = adapter.probe("8.8.8.8")
        self.assertFalse(blocked["ok"])
        self.assertIn("nao autorizado", blocked["error"])

        with LocalHttpServer() as srv:
            ok = adapter.probe("127.0.0.1", {"port": srv.port, "scheme": "http", "timeout": 2.0})
        self.assertTrue(ok["ok"])
        self.assertEqual(ok["title"], "Lexmark XM3350 Web")
        self.assertEqual(ok["server"], "Lexmark_HTTP")


if __name__ == "__main__":
    unittest.main()
