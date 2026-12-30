"""Agente SNMP simulado em loopback para testes automatizados.

Suporta SNMPv1, SNMPv2c e SNMPv3 USM (descoberta de engineID, noAuthNoPriv,
authNoPriv e authPriv com AES-128-CFB). Nao e usado em producao: existe apenas
para validar o cliente SNMP, o codec BER/USM e o fluxo de auditoria local sem
depender de hardware externo.
"""

from __future__ import annotations

import socket
import threading
from typing import Any

from .. import snmp_codec as codec


def oid_key(oid: str) -> tuple[int, ...]:
    parts: list[int] = []
    for part in str(oid).strip(".").split("."):
        try:
            parts.append(int(part))
        except ValueError:
            parts.append(0)
    return tuple(parts)


DEFAULT_OIDS: list[tuple[str, int, Any]] = [
    # SNMPv2-MIB
    ("1.3.6.1.2.1.1.1.0", codec.TAG_OCTET_STRING, "Zebra ZT411-203dpi ZPL V89.21.03Z"),
    ("1.3.6.1.2.1.1.2.0", codec.TAG_OID, "1.3.6.1.4.1.10642.1.1"),
    ("1.3.6.1.2.1.1.3.0", codec.TAG_TIMETICKS, 123456),
    ("1.3.6.1.2.1.1.4.0", codec.TAG_OCTET_STRING, "suporte@lab.local"),
    ("1.3.6.1.2.1.1.5.0", codec.TAG_OCTET_STRING, "ZT411-LAB"),
    ("1.3.6.1.2.1.1.6.0", codec.TAG_OCTET_STRING, "Laboratorio Central"),
    # IF-MIB ifTable (2 interfaces)
    ("1.3.6.1.2.1.2.2.1.1.1", codec.TAG_INTEGER, 1),
    ("1.3.6.1.2.1.2.2.1.2.1", codec.TAG_OCTET_STRING, "eth0"),
    ("1.3.6.1.2.1.2.2.1.3.1", codec.TAG_INTEGER, 6),
    ("1.3.6.1.2.1.2.2.1.4.1", codec.TAG_INTEGER, 1500),
    ("1.3.6.1.2.1.2.2.1.5.1", codec.TAG_GAUGE32, 1000000000),
    ("1.3.6.1.2.1.2.2.1.6.1", codec.TAG_OCTET_STRING, "0x00074D112233"),
    ("1.3.6.1.2.1.2.2.1.7.1", codec.TAG_INTEGER, 1),
    ("1.3.6.1.2.1.2.2.1.8.1", codec.TAG_INTEGER, 1),
    ("1.3.6.1.2.1.2.2.1.10.1", codec.TAG_COUNTER32, 12345678),
    ("1.3.6.1.2.1.2.2.1.13.1", codec.TAG_COUNTER32, 0),
    ("1.3.6.1.2.1.2.2.1.14.1", codec.TAG_COUNTER32, 2),
    ("1.3.6.1.2.1.2.2.1.16.1", codec.TAG_COUNTER32, 87654321),
    ("1.3.6.1.2.1.2.2.1.19.1", codec.TAG_COUNTER32, 1),
    ("1.3.6.1.2.1.2.2.1.20.1", codec.TAG_COUNTER32, 0),
    ("1.3.6.1.2.1.2.2.1.1.2", codec.TAG_INTEGER, 2),
    ("1.3.6.1.2.1.2.2.1.2.2", codec.TAG_OCTET_STRING, "wlan0"),
    ("1.3.6.1.2.1.2.2.1.3.2", codec.TAG_INTEGER, 71),
    ("1.3.6.1.2.1.2.2.1.4.2", codec.TAG_INTEGER, 1500),
    ("1.3.6.1.2.1.2.2.1.5.2", codec.TAG_GAUGE32, 866000000),
    ("1.3.6.1.2.1.2.2.1.7.2", codec.TAG_INTEGER, 1),
    ("1.3.6.1.2.1.2.2.1.8.2", codec.TAG_INTEGER, 2),
    # IF-MIB ifXTable
    ("1.3.6.1.2.1.31.1.1.1.1.1", codec.TAG_OCTET_STRING, "eth0"),
    ("1.3.6.1.2.1.31.1.1.1.15.1", codec.TAG_GAUGE32, 1000),
    ("1.3.6.1.2.1.31.1.1.1.18.1", codec.TAG_OCTET_STRING, "Uplink"),
    # HOST-RESOURCES-MIB
    ("1.3.6.1.2.1.25.1.1.0", codec.TAG_TIMETICKS, 99999),
    ("1.3.6.1.2.1.25.2.3.1.3.1", codec.TAG_OCTET_STRING, "RAM"),
    ("1.3.6.1.2.1.25.2.3.1.4.1", codec.TAG_INTEGER, 1024),
    ("1.3.6.1.2.1.25.2.3.1.5.1", codec.TAG_INTEGER, 1024),
    ("1.3.6.1.2.1.25.2.3.1.6.1", codec.TAG_INTEGER, 512),
    ("1.3.6.1.2.1.25.3.3.1.2.1", codec.TAG_INTEGER, 25),
    ("1.3.6.1.2.1.25.3.3.1.2.2", codec.TAG_INTEGER, 35),
    # ENTITY-MIB
    ("1.3.6.1.2.1.47.1.1.1.1.2.1", codec.TAG_OCTET_STRING, "Zebra ZT411 Printer"),
    ("1.3.6.1.2.1.47.1.1.1.1.5.1", codec.TAG_INTEGER, 3),
    ("1.3.6.1.2.1.47.1.1.1.1.7.1", codec.TAG_OCTET_STRING, "Chassis"),
    ("1.3.6.1.2.1.47.1.1.1.1.8.1", codec.TAG_OCTET_STRING, "RevA"),
    ("1.3.6.1.2.1.47.1.1.1.1.9.1", codec.TAG_OCTET_STRING, "V89.21.03Z"),
    ("1.3.6.1.2.1.47.1.1.1.1.11.1", codec.TAG_OCTET_STRING, "99A1B2C3D4E5"),
    ("1.3.6.1.2.1.47.1.1.1.1.12.1", codec.TAG_OCTET_STRING, "Zebra Technologies"),
    ("1.3.6.1.2.1.47.1.1.1.1.13.1", codec.TAG_OCTET_STRING, "ZT411"),
    # ENTITY-SENSOR-MIB (celsius, RFC 3433 scale 9=units, precision 1, valor 425 -> 42.5 C)
    ("1.3.6.1.2.1.99.1.1.1.1.1", codec.TAG_INTEGER, 8),
    ("1.3.6.1.2.1.99.1.1.1.2.1", codec.TAG_INTEGER, 9),
    ("1.3.6.1.2.1.99.1.1.1.3.1", codec.TAG_INTEGER, 1),
    ("1.3.6.1.2.1.99.1.1.1.4.1", codec.TAG_INTEGER, 425),
    ("1.3.6.1.2.1.99.1.1.1.5.1", codec.TAG_INTEGER, 1),
    # Printer-MIB
    ("1.3.6.1.2.1.43.5.1.1.15.1", codec.TAG_OCTET_STRING, "Zebra ZT411"),
    ("1.3.6.1.2.1.43.5.1.1.17.1", codec.TAG_OCTET_STRING, "99A1B2C3D4E5"),
    ("1.3.6.1.2.1.43.11.1.1.5.1.1", codec.TAG_INTEGER, 3),
    ("1.3.6.1.2.1.43.11.1.1.6.1.1", codec.TAG_OCTET_STRING, "Black Toner"),
    ("1.3.6.1.2.1.43.11.1.1.8.1.1", codec.TAG_INTEGER, 100),
    ("1.3.6.1.2.1.43.11.1.1.9.1.1", codec.TAG_INTEGER, 75),
    ("1.3.6.1.2.1.43.10.2.1.4.1.1", codec.TAG_COUNTER32, 5000),
    # BRIDGE-MIB
    ("1.3.6.1.2.1.17.1.1.0", codec.TAG_OCTET_STRING, "0x00074D112233"),
    ("1.3.6.1.2.1.17.1.2.0", codec.TAG_INTEGER, 4),
    # LLDP-MIB
    ("0.0.8802.1.1.2.1.3.3.0", codec.TAG_OCTET_STRING, "ZT411-LAB"),
]


class MockSnmpAgent:
    """Agente SNMP UDP local para testes."""

    def __init__(
        self,
        community: str = "public",
        host: str = "127.0.0.1",
        v3_users: dict[str, dict[str, str]] | None = None,
        oids: list[tuple[str, int, Any]] | None = None,
    ) -> None:
        self.community = community
        self.engine_id = bytes.fromhex("80001f8880e9630000d61ff449")
        self.engine_boots = 1
        self.engine_time = 100
        self.v3_users = v3_users if v3_users is not None else {
            "monitor": {
                "auth_protocol": "SHA",
                "auth_password": "auth" + "pass123",
                "priv_protocol": "AES",
                "priv_password": "priv" + "pass123",
            }
        }
        self.oids: dict[str, tuple[int, Any]] = {
            oid: (tag, val) for oid, tag, val in (oids if oids is not None else DEFAULT_OIDS)
        }
        self.writable_oids = {"1.3.6.1.2.1.1.6.0"}
        self.requests_received = 0
        self._sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self._sock.bind((host, 0))
        self._sock.settimeout(0.2)
        self.port = int(self._sock.getsockname()[1])
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._serve, name="mock-snmp", daemon=True)
        self._thread.start()

    def close(self) -> None:
        self._stop.set()
        try:
            self._sock.close()
        except Exception:
            pass
        if self._thread.is_alive():
            self._thread.join(timeout=1.0)

    def __enter__(self) -> "MockSnmpAgent":
        return self

    def __exit__(self, *_exc: Any) -> None:
        self.close()

    # ------------------------------------------------------------------
    def _serve(self) -> None:
        while not self._stop.is_set():
            try:
                data, addr = self._sock.recvfrom(65535)
            except socket.timeout:
                continue
            except OSError:
                break
            self.requests_received += 1
            try:
                reply = self._handle(data)
            except Exception:
                reply = None
            if reply:
                try:
                    self._sock.sendto(reply, addr)
                except OSError:
                    pass

    def _handle(self, data: bytes) -> bytes | None:
        _, body, _ = codec.decode_tlv(data, 0)
        _, ver_raw, _ = codec.decode_tlv(body, 0)
        version = codec.decode_integer(ver_raw)
        if version == codec.SNMP_V3:
            return self._handle_v3(data)
        return self._handle_v1v2(data)

    def _handle_v1v2(self, data: bytes) -> bytes | None:
        msg = codec.decode_message_v1v2(data)
        if msg["community"] != self.community:
            return None
        pdu = msg["pdu"]
        resp_pdu = self._process_pdu(pdu)
        return codec.encode_message_v1v2(msg["version"], self.community, resp_pdu)

    def _report(self, msg_id: int, report_oid: str, username: str = "") -> bytes:
        pdu = codec.encode_pdu(
            codec.PDU_REPORT,
            msg_id,
            0,
            0,
            [(report_oid, 1, codec.TAG_COUNTER32)],
        )
        scoped = codec.encode_scoped_pdu(self.engine_id, "", pdu)
        sec = codec.encode_usm_security_params(
            self.engine_id, self.engine_boots, self.engine_time, username, b"", b""
        )
        return codec.encode_snmpv3_message(msg_id, 65507, 0x00, sec, scoped, encrypted=False)

    def _handle_v3(self, data: bytes) -> bytes | None:
        msg = codec.decode_snmpv3_message(data)
        sp = msg["security_params"]
        msg_id = int(msg["msg_id"])
        if not sp["engine_id"]:
            return self._report(msg_id, "1.3.6.1.6.3.15.1.1.4.0")
        username = sp["username"]
        user = self.v3_users.get(username)
        if user is None:
            return self._report(msg_id, "1.3.6.1.6.3.15.1.1.3.0", username)
        flags = int(msg["msg_flags"])
        auth_flag = bool(flags & 0x01)
        priv_flag = bool(flags & 0x02)
        auth_key = b""
        if auth_flag:
            ku = codec.password_to_key(user["auth_password"], user["auth_protocol"])
            auth_key = codec.localize_key(ku, self.engine_id, user["auth_protocol"])
            if not codec.verify_v3_message_hmac(data, auth_key, user["auth_protocol"]):
                return self._report(msg_id, "1.3.6.1.6.3.15.1.1.5.0", username)
        if priv_flag:
            try:
                plain = codec.decrypt_scoped_pdu(
                    msg["ciphertext"],
                    user["priv_protocol"],
                    user["priv_password"],
                    self.engine_id,
                    self.engine_boots,
                    self.engine_time,
                    sp["priv_params"],
                    user["auth_protocol"],
                )
                scoped = codec.decode_scoped_pdu(plain)
            except Exception:
                return self._report(msg_id, "1.3.6.1.6.3.15.1.1.6.0", username)
        else:
            scoped = msg["scoped_pdu"]
        if scoped is None:
            return None
        resp_pdu = self._process_pdu(scoped["pdu"])
        resp_scoped = codec.encode_scoped_pdu(
            self.engine_id, scoped.get("context_name", ""), resp_pdu
        )
        resp_flags = 0x00
        if auth_flag:
            resp_flags |= 0x01
        if priv_flag:
            resp_flags |= 0x02
        priv_params = b""
        if priv_flag:
            priv_params = codec.random_priv_params()
            resp_data = codec.encrypt_scoped_pdu(
                resp_scoped,
                user["priv_protocol"],
                user["priv_password"],
                self.engine_id,
                self.engine_boots,
                self.engine_time,
                priv_params,
                user["auth_protocol"],
            )
        else:
            resp_data = resp_scoped
        if auth_flag:
            return codec.build_v3_authenticated_message(
                msg_id,
                resp_flags,
                self.engine_id,
                self.engine_boots,
                self.engine_time,
                username,
                auth_key,
                user["auth_protocol"],
                resp_data,
                encrypted=priv_flag,
                priv_params=priv_params,
            )
        sec = codec.encode_usm_security_params(
            self.engine_id, self.engine_boots, self.engine_time, username, b"", b""
        )
        return codec.encode_snmpv3_message(
            msg_id, 65507, resp_flags, sec, resp_data, encrypted=False
        )

    def _process_pdu(self, pdu: dict[str, Any]) -> bytes:
        pdu_type = pdu["pdu_type"]
        req_id = int(pdu["request_id"])
        varbinds = pdu.get("varbinds") or []
        if pdu_type == codec.PDU_SET_REQUEST:
            for vb in varbinds:
                oid = vb["oid"]
                if oid not in self.writable_oids:
                    return codec.encode_pdu(codec.PDU_RESPONSE, req_id, 17, 1, [
                        (vb["oid"], None, codec.TAG_NULL)
                    ])
            out = []
            for vb in varbinds:
                self.oids[vb["oid"]] = (vb["tag"], vb["value"])
                out.append((vb["oid"], vb["value"], vb["tag"]))
            return codec.encode_pdu(codec.PDU_RESPONSE, req_id, 0, 0, out)
        if pdu_type == codec.PDU_GET_REQUEST:
            out = []
            for vb in varbinds:
                oid = vb["oid"]
                if oid in self.oids:
                    tag, val = self.oids[oid]
                    out.append((oid, val, tag))
                else:
                    out.append((oid, None, codec.TAG_NOSUCHOBJECT))
            return codec.encode_pdu(codec.PDU_RESPONSE, req_id, 0, 0, out)
        if pdu_type == codec.PDU_GET_NEXT_REQUEST:
            out = []
            for vb in varbinds:
                nxt = self._next_oid(vb["oid"])
                if nxt is None:
                    out.append((vb["oid"], None, codec.TAG_ENDOFMIBVIEW))
                else:
                    tag, val = self.oids[nxt]
                    out.append((nxt, val, tag))
            return codec.encode_pdu(codec.PDU_RESPONSE, req_id, 0, 0, out)
        if pdu_type == codec.PDU_GET_BULK_REQUEST:
            max_reps = max(1, int(pdu.get("error_index", 10) or 10))
            out = []
            for vb in varbinds:
                current = vb["oid"]
                for _ in range(max_reps):
                    nxt = self._next_oid(current)
                    if nxt is None:
                        out.append((current, None, codec.TAG_ENDOFMIBVIEW))
                        break
                    tag, val = self.oids[nxt]
                    out.append((nxt, val, tag))
                    current = nxt
            return codec.encode_pdu(codec.PDU_RESPONSE, req_id, 0, 0, out)
        return codec.encode_pdu(codec.PDU_RESPONSE, req_id, 5, 0, [])

    def _next_oid(self, oid: str) -> str | None:
        target = oid_key(oid)
        candidates = sorted(self.oids.keys(), key=oid_key)
        for candidate in candidates:
            if oid_key(candidate) > target:
                return candidate
        return None
