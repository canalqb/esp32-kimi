"""Testes do codec ASN.1 BER e SNMP v1/v2c/v3 (USM)."""

from __future__ import annotations

import unittest

from central_equipamentos import snmp_codec as codec


class SnmpCodecTests(unittest.TestCase):
    def test_ber_lengths(self) -> None:
        for n in (0, 1, 127, 128, 255, 256, 65535, 1048576):
            enc = codec.encode_length(n)
            dec, pos = codec.decode_length(enc, 0)
            self.assertEqual(dec, n)
            self.assertEqual(pos, len(enc))

    def test_ber_integers(self) -> None:
        for value in (0, 1, -1, 127, 128, -128, -129, 2147483647, -2147483648):
            enc = codec.encode_integer(value)
            tag, raw, end = codec.decode_tlv(enc, 0)
            self.assertEqual(tag, codec.TAG_INTEGER)
            self.assertEqual(codec.decode_integer(raw), value)
            self.assertEqual(end, len(enc))

    def test_ber_unsigned(self) -> None:
        for value in (0, 1, 127, 128, 255, 65535, 4294967295):
            enc = codec.encode_unsigned(value, codec.TAG_COUNTER32)
            tag, raw, _ = codec.decode_tlv(enc, 0)
            self.assertEqual(tag, codec.TAG_COUNTER32)
            self.assertEqual(codec.decode_unsigned(raw), value)
        with self.assertRaises(codec.BerError):
            codec.encode_unsigned(-1, codec.TAG_COUNTER32)

    def test_oid_roundtrip(self) -> None:
        oids = (
            "1.3.6.1.2.1.1.1.0",
            "1.3.6.1.4.1.10642.1.1",
            "0.0.8802.1.1.2.1.3.1",
            "2.100.3",
            "2.999.1",
            "1.3.111.2.802.1.1.3",
        )
        for oid in oids:
            enc = codec.encode_oid(oid)
            tag, raw, _ = codec.decode_tlv(enc, 0)
            self.assertEqual(tag, codec.TAG_OID)
            self.assertEqual(codec.decode_oid(raw), oid)

    def test_oid_invalid(self) -> None:
        with self.assertRaises(codec.BerError):
            codec.encode_oid("1")
        with self.assertRaises(codec.BerError):
            codec.encode_oid("3.1.2")
        with self.assertRaises(codec.BerError):
            codec.decode_oid(b"")
        with self.assertRaises(codec.BerError):
            codec.decode_oid(b"\x81")

    def test_values_roundtrip(self) -> None:
        cases = [
            (42, codec.TAG_INTEGER, 42, "INTEGER"),
            ("hello", codec.TAG_OCTET_STRING, "hello", "OCTET STRING"),
            ("1.3.6.1.2.1.1.1.0", codec.TAG_OID, "1.3.6.1.2.1.1.1.0", "OID"),
            ("192.168.0.1", codec.TAG_IPADDRESS, "192.168.0.1", "IpAddress"),
            (123456, codec.TAG_COUNTER32, 123456, "Counter32"),
            (999, codec.TAG_GAUGE32, 999, "Gauge32"),
            (50000, codec.TAG_TIMETICKS, 50000, "TimeTicks"),
            (2**40, codec.TAG_COUNTER64, 2**40, "Counter64"),
            ("0xdeadbeef", codec.TAG_OPAQUE, "0xdeadbeef", "Opaque"),
        ]
        for val, tag, expected, type_name in cases:
            enc = codec.encode_value(val, tag)
            t, raw, _ = codec.decode_tlv(enc, 0)
            self.assertEqual(t, tag)
            got, got_type = codec.decode_value(t, raw)
            self.assertEqual(got, expected)
            self.assertEqual(got_type, type_name)
        for tag, type_name in (
            (codec.TAG_NOSUCHOBJECT, "NoSuchObject"),
            (codec.TAG_NOSUCHINSTANCE, "NoSuchInstance"),
            (codec.TAG_ENDOFMIBVIEW, "EndOfMibView"),
        ):
            enc = codec.encode_value(None, tag)
            t, raw, _ = codec.decode_tlv(enc, 0)
            got, got_type = codec.decode_value(t, raw)
            self.assertIsNone(got)
            self.assertEqual(got_type, type_name)

    def test_pdu_roundtrip(self) -> None:
        for pdu_type in (
            codec.PDU_GET_REQUEST,
            codec.PDU_GET_NEXT_REQUEST,
            codec.PDU_GET_BULK_REQUEST,
            codec.PDU_SET_REQUEST,
            codec.PDU_RESPONSE,
            codec.PDU_REPORT,
        ):
            pdu = codec.encode_pdu(pdu_type, 1234, 0, 10, [("1.3.6.1.2.1.1.1.0", None)])
            dec = codec.decode_pdu(pdu)
            self.assertEqual(dec["pdu_type"], pdu_type)
            self.assertEqual(dec["request_id"], 1234)
            self.assertEqual(dec["error_index"], 10)
            self.assertEqual(len(dec["varbinds"]), 1)
            self.assertEqual(dec["varbinds"][0]["oid"], "1.3.6.1.2.1.1.1.0")
            self.assertEqual(dec["varbinds"][0]["type"], "NULL")

    def test_message_v1v2(self) -> None:
        pdu = codec.encode_pdu(
            codec.PDU_GET_REQUEST, 7, 0, 0, [("1.3.6.1.2.1.1.1.0", None)]
        )
        for ver in (codec.SNMP_V1, codec.SNMP_V2C):
            msg = codec.encode_message_v1v2(ver, "public", pdu)
            dec = codec.decode_message_v1v2(msg)
            self.assertEqual(dec["version"], ver)
            self.assertEqual(dec["community"], "public")
            self.assertEqual(dec["pdu"]["request_id"], 7)

    def test_rfc3414_password_to_key(self) -> None:
        pw = "maplesyrup"
        engine = bytes.fromhex("000000000000000000000002")
        ku_md5 = codec.password_to_key(pw, "MD5")
        self.assertEqual(ku_md5.hex(), "9faf3283884e92834ebc9847d8edd963")
        kul_md5 = codec.localize_key(ku_md5, engine, "MD5")
        self.assertEqual(kul_md5.hex(), "526f5eed9fcce26f8964c2930787d82b")
        ku_sha = codec.password_to_key(pw, "SHA")
        self.assertEqual(ku_sha.hex(), "9fb5cc0381497b3793528939ff788d5d79145211")
        kul_sha = codec.localize_key(ku_sha, engine, "SHA")
        self.assertEqual(kul_sha.hex(), "6695febc9288e36282235fc7151f128497b38f3f")

    def test_hmac_truncation(self) -> None:
        key = b"k" * 20
        msg = b"mensagem de teste"
        for proto, size in (
            ("MD5", 12),
            ("SHA", 12),
            ("SHA224", 16),
            ("SHA256", 16),
            ("SHA384", 24),
            ("SHA512", 32),
        ):
            digest = codec.compute_hmac(key, msg, proto)
            self.assertEqual(len(digest), size)
        with self.assertRaises(codec.BerError):
            codec.compute_hmac(key, msg, "INEXISTENTE")

    def test_usm_security_params_and_scoped_pdu(self) -> None:
        sec_raw = codec.encode_usm_security_params(
            b"\x80\x00\x01", 2, 300, "monitor", b"a" * 12, b"p" * 8
        )
        dec = codec.decode_usm_security_params(sec_raw)
        self.assertEqual(dec["engine_id"], b"\x80\x00\x01")
        self.assertEqual(dec["engine_boots"], 2)
        self.assertEqual(dec["engine_time"], 300)
        self.assertEqual(dec["username"], "monitor")
        self.assertEqual(dec["auth_params"], b"a" * 12)
        self.assertEqual(dec["priv_params"], b"p" * 8)

        pdu = codec.encode_pdu(
            codec.PDU_GET_REQUEST, 9, 0, 0, [("1.3.6.1.2.1.1.1.0", None)]
        )
        scoped = codec.encode_scoped_pdu(b"\x80\x00\x01", "ctx", pdu)
        dec_s = codec.decode_scoped_pdu(scoped)
        self.assertEqual(dec_s["context_engine_id"], b"\x80\x00\x01")
        self.assertEqual(dec_s["context_name"], "ctx")
        self.assertEqual(dec_s["pdu"]["request_id"], 9)

    def test_snmpv3_message_and_auth(self) -> None:
        auth_pw = "authpass"
        auth_proto = "SHA256"
        engine_id = bytes.fromhex("80001f8880e9630000d61ff449")
        ku = codec.password_to_key(auth_pw, auth_proto)
        auth_key = codec.localize_key(ku, engine_id, auth_proto)
        pdu = codec.encode_pdu(
            codec.PDU_GET_REQUEST, 55, 0, 0, [("1.3.6.1.2.1.1.1.0", None)]
        )
        scoped = codec.encode_scoped_pdu(engine_id, "", pdu)
        msg = codec.build_v3_authenticated_message(
            77, 0x05, engine_id, 1, 100, "monitor", auth_key, auth_proto, scoped, encrypted=False
        )
        self.assertTrue(codec.verify_v3_message_hmac(msg, auth_key, auth_proto))
        self.assertFalse(codec.verify_v3_message_hmac(msg, b"x" * 32, auth_proto))
        tampered = bytearray(msg)
        tampered[-1] ^= 0xFF
        self.assertFalse(codec.verify_v3_message_hmac(bytes(tampered), auth_key, auth_proto))
        dec = codec.decode_snmpv3_message(msg)
        self.assertEqual(dec["version"], 3)
        self.assertEqual(dec["msg_id"], 77)
        self.assertFalse(dec["encrypted"])
        self.assertEqual(dec["scoped_pdu"]["pdu"]["request_id"], 55)

    def test_aes_cfb_roundtrip(self) -> None:
        engine_id = bytes.fromhex("80001f8880e9630000d61ff449")
        scoped = codec.encode_scoped_pdu(
            engine_id,
            "",
            codec.encode_pdu(codec.PDU_GET_REQUEST, 1, 0, 0, [("1.3.6.1.2.1.1.1.0", None)]),
        )
        for priv_proto in ("AES", "AES256"):
            priv_params = codec.random_priv_params()
            cipher = codec.encrypt_scoped_pdu(
                scoped, priv_proto, "privpass", engine_id, 1, 100, priv_params, "SHA"
            )
            self.assertNotEqual(cipher, scoped)
            plain = codec.decrypt_scoped_pdu(
                cipher, priv_proto, "privpass", engine_id, 1, 100, priv_params, "SHA"
            )
            self.assertEqual(plain, scoped)
            dec = codec.decode_scoped_pdu(plain)
            self.assertEqual(dec["pdu"]["request_id"], 1)

    def test_priv_key_invalid_params(self) -> None:
        with self.assertRaises(codec.BerError):
            codec.priv_key_and_iv("AES", "privpass", b"\x80\x00", 1, 1, b"short")
        with self.assertRaises(codec.BerError):
            codec.priv_key_and_iv("DES", "privpass", b"\x80\x00", 1, 1, b"12345678")


if __name__ == "__main__":
    unittest.main()
