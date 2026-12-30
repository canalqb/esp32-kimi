"""Codec ASN.1 BER e SNMP v1/v2c/v3 (USM) em Python puro.

Implementa codificacao/decodificacao de mensagens SNMP v1/v2c e SNMPv3 com
User-based Security Model (USM): noAuthNoPriv, authNoPriv (HMAC-MD5-96,
HMAC-SHA-96, HMAC-SHA-224/256/384/512) e authPriv (AES-128-CFB e AES-256-CFB
via biblioteca ``cryptography``). Nao depende de ``pysnmp``.
"""

from __future__ import annotations

import hashlib
import hmac
import os
from typing import Any

try:
    from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
except Exception:  # pragma: no cover
    Cipher = None  # type: ignore[assignment]
    algorithms = None  # type: ignore[assignment]
    modes = None  # type: ignore[assignment]

# Tags BER
TAG_INTEGER = 0x02
TAG_OCTET_STRING = 0x04
TAG_NULL = 0x05
TAG_OID = 0x06
TAG_SEQUENCE = 0x30
TAG_IPADDRESS = 0x40
TAG_COUNTER32 = 0x41
TAG_GAUGE32 = 0x42
TAG_TIMETICKS = 0x43
TAG_OPAQUE = 0x44
TAG_COUNTER64 = 0x46
TAG_NOSUCHOBJECT = 0x80
TAG_NOSUCHINSTANCE = 0x81
TAG_ENDOFMIBVIEW = 0x82

# Tipos de PDU
PDU_GET_REQUEST = 0xA0
PDU_GET_NEXT_REQUEST = 0xA1
PDU_RESPONSE = 0xA2
PDU_SET_REQUEST = 0xA3
PDU_TRAP_V1 = 0xA4
PDU_GET_BULK_REQUEST = 0xA5
PDU_INFORM_REQUEST = 0xA6
PDU_TRAP_V2 = 0xA7
PDU_REPORT = 0xA8

PDU_NAMES = {
    PDU_GET_REQUEST: "GetRequest",
    PDU_GET_NEXT_REQUEST: "GetNextRequest",
    PDU_RESPONSE: "Response",
    PDU_SET_REQUEST: "SetRequest",
    PDU_TRAP_V1: "TrapV1",
    PDU_GET_BULK_REQUEST: "GetBulkRequest",
    PDU_INFORM_REQUEST: "InformRequest",
    PDU_TRAP_V2: "TrapV2",
    PDU_REPORT: "Report",
}

SNMP_V1 = 0
SNMP_V2C = 1
SNMP_V3 = 3

# OIDs de report USM (RFC 3414)
OID_USM_STATS = "1.3.6.1.6.3.15.1.1"
USM_REPORT_OIDS = {
    "1.3.6.1.6.3.15.1.1.1.0": "usmStatsUnsupportedSecLevels",
    "1.3.6.1.6.3.15.1.1.2.0": "usmStatsNotInTimeWindows",
    "1.3.6.1.6.3.15.1.1.3.0": "usmStatsUnknownUserNames",
    "1.3.6.1.6.3.15.1.1.4.0": "usmStatsUnknownEngineIDs",
    "1.3.6.1.6.3.15.1.1.5.0": "usmStatsWrongDigests",
    "1.3.6.1.6.3.15.1.1.6.0": "usmStatsDecryptionErrors",
}

AUTH_HASH_MAP = {
    "MD5": "md5",
    "SHA": "sha1",
    "SHA1": "sha1",
    "SHA-1": "sha1",
    "SHA224": "sha224",
    "SHA-224": "sha224",
    "SHA256": "sha256",
    "SHA-256": "sha256",
    "SHA384": "sha384",
    "SHA-384": "sha384",
    "SHA512": "sha512",
    "SHA-512": "sha512",
}

AUTH_TRUNC_LEN = {
    "md5": 12,
    "sha1": 12,
    "sha224": 16,
    "sha256": 16,
    "sha384": 24,
    "sha512": 32,
}


class BerError(ValueError):
    """Erro de codificacao/decodificacao ASN.1 BER."""


# ----------------------------------------------------------------------
# ASN.1 BER
# ----------------------------------------------------------------------
def encode_length(length: int) -> bytes:
    if length < 0:
        raise BerError("Comprimento negativo")
    if length < 0x80:
        return bytes([length])
    raw = length.to_bytes((length.bit_length() + 7) // 8, "big")
    return bytes([0x80 | len(raw)]) + raw


def decode_length(data: bytes, offset: int) -> tuple[int, int]:
    if offset >= len(data):
        raise BerError("Fim inesperado ao ler comprimento")
    first = data[offset]
    offset += 1
    if first < 0x80:
        return first, offset
    num_bytes = first & 0x7F
    if num_bytes == 0:
        raise BerError("Comprimento indefinido nao suportado")
    if offset + num_bytes > len(data):
        raise BerError("Comprimento BER truncado")
    length = int.from_bytes(data[offset : offset + num_bytes], "big")
    return length, offset + num_bytes


def encode_tlv(tag: int, value: bytes) -> bytes:
    return bytes([tag]) + encode_length(len(value)) + value


def decode_tlv(data: bytes, offset: int = 0) -> tuple[int, bytes, int]:
    if offset >= len(data):
        raise BerError("Fim inesperado ao ler tag BER")
    tag = data[offset]
    length, pos = decode_length(data, offset + 1)
    end = pos + length
    if end > len(data):
        raise BerError("Valor BER truncado")
    return tag, data[pos:end], end


def encode_integer(value: int) -> bytes:
    value = int(value)
    if value == 0:
        raw = b"\x00"
    else:
        raw = value.to_bytes((value.bit_length() + 8) // 8, "big", signed=True)
    return encode_tlv(TAG_INTEGER, raw)


def decode_integer(raw: bytes) -> int:
    if not raw:
        return 0
    return int.from_bytes(raw, "big", signed=True)


def encode_unsigned(value: int, tag: int) -> bytes:
    value = int(value)
    if value < 0:
        raise BerError("Valor sem sinal negativo")
    if value == 0:
        raw = b"\x00"
    else:
        raw = value.to_bytes((value.bit_length() + 8) // 8, "big")
        if raw[0] & 0x80:
            raw = b"\x00" + raw
    return encode_tlv(tag, raw)


def decode_unsigned(raw: bytes) -> int:
    if not raw:
        return 0
    return int.from_bytes(raw, "big", signed=False)


def encode_octet_string(value: bytes | str) -> bytes:
    raw = value.encode("utf-8") if isinstance(value, str) else bytes(value)
    return encode_tlv(TAG_OCTET_STRING, raw)


def decode_octet_string(raw: bytes) -> str:
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return "0x" + raw.hex()


def encode_null() -> bytes:
    return b"\x05\x00"


def encode_oid(oid: str) -> bytes:
    parts = [int(p) for p in str(oid).strip().strip(".").split(".") if p != ""]
    if len(parts) < 2:
        raise BerError(f"OID invalido: {oid}")
    first, second = parts[0], parts[1]
    if first > 2 or second > 39 and first < 2:
        raise BerError(f"OID invalido (arcos iniciais): {oid}")
    subids = [40 * first + second] + parts[2:]
    out = bytearray()
    for subid in subids:
        if subid < 0:
            raise BerError(f"OID com subid negativo: {oid}")
        if subid == 0:
            out.append(0)
            continue
        chunks = []
        while subid > 0:
            chunks.append(subid & 0x7F)
            subid >>= 7
        chunks.reverse()
        for idx, chunk in enumerate(chunks):
            out.append(chunk | (0x80 if idx < len(chunks) - 1 else 0))
    return encode_tlv(TAG_OID, bytes(out))


def decode_oid(raw: bytes) -> str:
    if not raw:
        raise BerError("OID vazio")
    # O primeiro subid (40*first + second) tambem usa VLQ e pode ter mais de 1 byte.
    first_value = 0
    idx = 0
    first_done = False
    while idx < len(raw):
        byte = raw[idx]
        idx += 1
        first_value = (first_value << 7) | (byte & 0x7F)
        if not (byte & 0x80):
            first_done = True
            break
    if not first_done:
        raise BerError("OID VLQ truncado")
    if first_value < 40:
        first, second = 0, first_value
    elif first_value < 80:
        first, second = 1, first_value - 40
    else:
        first, second = 2, first_value - 80
    parts = [first, second]
    value = 0
    in_progress = False
    for byte in raw[idx:]:
        value = (value << 7) | (byte & 0x7F)
        in_progress = True
        if not (byte & 0x80):
            parts.append(value)
            value = 0
            in_progress = False
    if in_progress:
        raise BerError("OID VLQ truncado")
    return ".".join(str(p) for p in parts)


def encode_value(value: Any, tag: int | None = None) -> bytes:
    """Codifica um valor SNMP com tag explicita ou inferida."""
    if tag is None:
        if value is None:
            return encode_null()
        if isinstance(value, bool):
            return encode_integer(int(value))
        if isinstance(value, int):
            return encode_integer(value)
        if isinstance(value, str):
            if _looks_like_oid(value):
                return encode_oid(value)
            return encode_octet_string(value)
        if isinstance(value, bytes):
            return encode_octet_string(value)
        return encode_octet_string(str(value))
    if tag == TAG_NULL:
        return encode_null()
    if tag == TAG_INTEGER:
        return encode_integer(int(value))
    if tag in (TAG_COUNTER32, TAG_GAUGE32, TAG_TIMETICKS, TAG_COUNTER64):
        return encode_unsigned(int(value), tag)
    if tag == TAG_OCTET_STRING:
        if isinstance(value, str) and value.startswith("0x"):
            return encode_octet_string(bytes.fromhex(value[2:]))
        return encode_octet_string(value)
    if tag == TAG_OID:
        return encode_oid(str(value))
    if tag == TAG_IPADDRESS:
        raw = bytes(int(p) for p in str(value).split("."))
        if len(raw) != 4:
            raise BerError(f"IP invalido: {value}")
        return encode_tlv(TAG_IPADDRESS, raw)
    if tag == TAG_OPAQUE:
        raw = bytes.fromhex(value[2:]) if isinstance(value, str) and value.startswith("0x") else bytes(value)
        return encode_tlv(TAG_OPAQUE, raw)
    if tag in (TAG_NOSUCHOBJECT, TAG_NOSUCHINSTANCE, TAG_ENDOFMIBVIEW):
        return encode_tlv(tag, b"")
    raise BerError(f"Tag SNMP nao suportada: 0x{tag:02x}")


def _looks_like_oid(value: str) -> bool:
    parts = value.split(".")
    return len(parts) >= 2 and all(p.isdigit() for p in parts)


def decode_value(tag: int, raw: bytes) -> tuple[Any, str]:
    """Decodifica valor SNMP e retorna (valor, nome_do_tipo)."""
    if tag == TAG_INTEGER:
        return decode_integer(raw), "INTEGER"
    if tag == TAG_OCTET_STRING:
        return decode_octet_string(raw), "OCTET STRING"
    if tag == TAG_NULL:
        return None, "NULL"
    if tag == TAG_OID:
        return decode_oid(raw), "OID"
    if tag == TAG_IPADDRESS:
        return ".".join(str(b) for b in raw), "IpAddress"
    if tag == TAG_COUNTER32:
        return decode_unsigned(raw), "Counter32"
    if tag == TAG_GAUGE32:
        return decode_unsigned(raw), "Gauge32"
    if tag == TAG_TIMETICKS:
        return decode_unsigned(raw), "TimeTicks"
    if tag == TAG_OPAQUE:
        return "0x" + raw.hex(), "Opaque"
    if tag == TAG_COUNTER64:
        return decode_unsigned(raw), "Counter64"
    if tag == TAG_NOSUCHOBJECT:
        return None, "NoSuchObject"
    if tag == TAG_NOSUCHINSTANCE:
        return None, "NoSuchInstance"
    if tag == TAG_ENDOFMIBVIEW:
        return None, "EndOfMibView"
    return "0x" + raw.hex(), f"Unknown(0x{tag:02x})"


# ----------------------------------------------------------------------
# PDU e mensagens v1/v2c
# ----------------------------------------------------------------------
def encode_varbind(oid: str, value: Any = None, tag: int | None = None) -> bytes:
    oid_tlv = encode_oid(oid)
    if tag is None and value is None:
        val_tlv = encode_null()
    else:
        val_tlv = encode_value(value, tag)
    return encode_tlv(TAG_SEQUENCE, oid_tlv + val_tlv)


def encode_pdu(
    pdu_type: int,
    request_id: int,
    error_status: int = 0,
    error_index: int = 0,
    varbinds: list[tuple[str, Any, int | None]] | list[tuple[str, Any]] | None = None,
) -> bytes:
    vb_bytes = bytearray()
    for item in varbinds or []:
        if len(item) == 2:
            oid, value = item
            tag = None
        else:
            oid, value, tag = item  # type: ignore[misc]
        vb_bytes.extend(encode_varbind(oid, value, tag))
    body = (
        encode_integer(request_id)
        + encode_integer(error_status)
        + encode_integer(error_index)
        + encode_tlv(TAG_SEQUENCE, bytes(vb_bytes))
    )
    return encode_tlv(pdu_type, body)


def decode_pdu_body(tag: int, body: bytes) -> dict[str, Any]:
    if tag not in PDU_NAMES:
        raise BerError(f"PDU desconhecida: 0x{tag:02x}")
    pos = 0
    t, raw_req, pos = decode_tlv(body, pos)
    request_id = decode_integer(raw_req)
    t, raw_err, pos = decode_tlv(body, pos)
    error_status = decode_integer(raw_err)
    t, raw_idx, pos = decode_tlv(body, pos)
    error_index = decode_integer(raw_idx)
    t, vb_list_raw, pos = decode_tlv(body, pos)
    varbinds: list[dict[str, Any]] = []
    vb_pos = 0
    while vb_pos < len(vb_list_raw):
        t, vb_raw, vb_pos = decode_tlv(vb_list_raw, vb_pos)
        if t != TAG_SEQUENCE:
            raise BerError("Varbind deve ser SEQUENCE")
        _, oid_raw, inner = decode_tlv(vb_raw, 0)
        oid = decode_oid(oid_raw)
        vtag, val_raw, _ = decode_tlv(vb_raw, inner)
        value, type_name = decode_value(vtag, val_raw)
        varbinds.append(
            {
                "oid": oid,
                "value": value,
                "type": type_name,
                "tag": vtag,
                "raw": val_raw,
            }
        )
    return {
        "pdu_type": tag,
        "pdu_name": PDU_NAMES.get(tag, f"0x{tag:02x}"),
        "request_id": request_id,
        "error_status": error_status,
        "error_index": error_index,
        "varbinds": varbinds,
    }


def decode_pdu(raw: bytes) -> dict[str, Any]:
    tag, body, _ = decode_tlv(raw, 0)
    return decode_pdu_body(tag, body)


def encode_message_v1v2(version: int, community: str, pdu_bytes: bytes) -> bytes:
    body = encode_integer(version) + encode_octet_string(community) + pdu_bytes
    return encode_tlv(TAG_SEQUENCE, body)


def decode_message_v1v2(data: bytes) -> dict[str, Any]:
    tag, body, _ = decode_tlv(data, 0)
    if tag != TAG_SEQUENCE:
        raise BerError("Mensagem SNMP deve ser SEQUENCE")
    _, ver_raw, pos = decode_tlv(body, 0)
    version = decode_integer(ver_raw)
    _, comm_raw, pos = decode_tlv(body, pos)
    community = decode_octet_string(comm_raw)
    pdu_tag, pdu_body, pos = decode_tlv(body, pos)
    return {
        "version": version,
        "community": community,
        "pdu": decode_pdu_body(pdu_tag, pdu_body),
    }


# ----------------------------------------------------------------------
# SNMPv3 USM
# ----------------------------------------------------------------------
def normalize_auth_protocol(protocol: str) -> str:
    key = (protocol or "SHA").strip().upper()
    if key not in AUTH_HASH_MAP:
        raise BerError(f"Protocolo de autenticacao nao suportado: {protocol}")
    return AUTH_HASH_MAP[key]


def password_to_key(password: str, auth_protocol: str = "SHA") -> bytes:
    """RFC 3414: expande senha para 1 MiB (repeticao continua) e aplica hash."""
    hash_name = normalize_auth_protocol(auth_protocol)
    pw = (password or "").encode("utf-8")
    hasher = hashlib.new(hash_name)
    if not pw:
        return hasher.digest()
    total = 1048576
    # RFC 3414 exige repetir a senha continuamente ate completar 1 MiB.
    full = (pw * ((total // len(pw)) + 1))[:total]
    chunk_size = 4096
    for offset in range(0, total, chunk_size):
        hasher.update(full[offset : offset + chunk_size])
    return hasher.digest()


def localize_key(ku: bytes, engine_id: bytes, auth_protocol: str = "SHA") -> bytes:
    hash_name = normalize_auth_protocol(auth_protocol)
    h = hashlib.new(hash_name)
    h.update(ku)
    h.update(engine_id)
    h.update(ku)
    return h.digest()


def compute_hmac(key: bytes, message: bytes, auth_protocol: str = "SHA") -> bytes:
    hash_name = normalize_auth_protocol(auth_protocol)
    full = hmac.new(key, message, lambda: hashlib.new(hash_name)).digest()
    return full[: AUTH_TRUNC_LEN[hash_name]]


def encode_usm_security_params(
    engine_id: bytes,
    engine_boots: int,
    engine_time: int,
    username: str,
    auth_params: bytes = b"",
    priv_params: bytes = b"",
) -> bytes:
    body = (
        encode_tlv(TAG_OCTET_STRING, engine_id)
        + encode_integer(engine_boots)
        + encode_integer(engine_time)
        + encode_octet_string(username or "")
        + encode_tlv(TAG_OCTET_STRING, auth_params)
        + encode_tlv(TAG_OCTET_STRING, priv_params)
    )
    return encode_tlv(TAG_SEQUENCE, body)


def decode_usm_security_params(raw: bytes) -> dict[str, Any]:
    tag, body, _ = decode_tlv(raw, 0)
    if tag != TAG_SEQUENCE:
        raise BerError("SecurityParameters deve ser SEQUENCE")
    pos = 0
    _, engine_raw, pos = decode_tlv(body, pos)
    _, boots_raw, pos = decode_tlv(body, pos)
    _, time_raw, pos = decode_tlv(body, pos)
    _, user_raw, pos = decode_tlv(body, pos)
    _, auth_raw, pos = decode_tlv(body, pos)
    _, priv_raw, pos = decode_tlv(body, pos)
    return {
        "engine_id": engine_raw,
        "engine_boots": decode_integer(boots_raw),
        "engine_time": decode_integer(time_raw),
        "username": decode_octet_string(user_raw),
        "auth_params": auth_raw,
        "priv_params": priv_raw,
    }


def encode_scoped_pdu(
    context_engine_id: bytes, context_name: str, pdu_bytes: bytes
) -> bytes:
    body = (
        encode_tlv(TAG_OCTET_STRING, context_engine_id)
        + encode_octet_string(context_name or "")
        + pdu_bytes
    )
    return encode_tlv(TAG_SEQUENCE, body)


def decode_scoped_pdu_body(body: bytes) -> dict[str, Any]:
    _, ctx_engine_raw, pos = decode_tlv(body, 0)
    _, ctx_name_raw, pos = decode_tlv(body, pos)
    pdu_tag, pdu_body, pos = decode_tlv(body, pos)
    return {
        "context_engine_id": ctx_engine_raw,
        "context_name": decode_octet_string(ctx_name_raw),
        "pdu": decode_pdu_body(pdu_tag, pdu_body),
    }


def decode_scoped_pdu(raw: bytes) -> dict[str, Any]:
    tag, body, _ = decode_tlv(raw, 0)
    if tag != TAG_SEQUENCE:
        raise BerError("ScopedPDU deve ser SEQUENCE")
    return decode_scoped_pdu_body(body)


def encode_snmpv3_message(
    msg_id: int,
    msg_max_size: int,
    flags: int,
    security_params_raw: bytes,
    msg_data_raw: bytes,
    encrypted: bool = False,
) -> bytes:
    header = encode_tlv(
        TAG_SEQUENCE,
        encode_integer(msg_id)
        + encode_integer(msg_max_size)
        + encode_tlv(TAG_OCTET_STRING, bytes([flags]))
        + encode_integer(3),
    )
    sec_octets = encode_tlv(TAG_OCTET_STRING, security_params_raw)
    if encrypted:
        msg_data = encode_tlv(TAG_OCTET_STRING, msg_data_raw)
    else:
        msg_data = msg_data_raw
    body = encode_integer(SNMP_V3) + header + sec_octets + msg_data
    return encode_tlv(TAG_SEQUENCE, body)


def decode_snmpv3_message(data: bytes) -> dict[str, Any]:
    tag, body, _ = decode_tlv(data, 0)
    if tag != TAG_SEQUENCE:
        raise BerError("Mensagem SNMPv3 deve ser SEQUENCE")
    _, ver_raw, pos = decode_tlv(body, 0)
    version = decode_integer(ver_raw)
    _, hdr_raw, pos = decode_tlv(body, pos)
    _, sec_raw, pos = decode_tlv(body, pos)
    data_tag, data_val, pos = decode_tlv(body, pos)

    hpos = 0
    _, msg_id_raw, hpos = decode_tlv(hdr_raw, hpos)
    _, max_size_raw, hpos = decode_tlv(hdr_raw, hpos)
    _, flags_raw, hpos = decode_tlv(hdr_raw, hpos)
    _, sec_model_raw, hpos = decode_tlv(hdr_raw, hpos)
    flags = flags_raw[0] if flags_raw else 0
    sec_params = decode_usm_security_params(sec_raw)

    encrypted = data_tag == TAG_OCTET_STRING
    scoped_pdu = None
    ciphertext = b""
    if encrypted:
        ciphertext = data_val
    else:
        if data_tag != TAG_SEQUENCE:
            raise BerError("ScopedPDU deve ser SEQUENCE")
        scoped_pdu = decode_scoped_pdu_body(data_val)

    return {
        "version": version,
        "msg_id": decode_integer(msg_id_raw),
        "msg_max_size": decode_integer(max_size_raw),
        "msg_flags": flags,
        "security_model": decode_integer(sec_model_raw),
        "security_params": sec_params,
        "encrypted": encrypted,
        "ciphertext": ciphertext,
        "scoped_pdu": scoped_pdu,
    }


def _aes_cfb_encrypt(key: bytes, iv: bytes, plaintext: bytes) -> bytes:
    if Cipher is None:
        raise BerError("Biblioteca 'cryptography' necessaria para privacidade AES")
    cipher = Cipher(algorithms.AES(key), modes.CFB(iv))
    enc = cipher.encryptor()
    return enc.update(plaintext) + enc.finalize()


def _aes_cfb_decrypt(key: bytes, iv: bytes, ciphertext: bytes) -> bytes:
    if Cipher is None:
        raise BerError("Biblioteca 'cryptography' necessaria para privacidade AES")
    cipher = Cipher(algorithms.AES(key), modes.CFB(iv))
    dec = cipher.decryptor()
    return dec.update(ciphertext) + dec.finalize()


def priv_key_and_iv(
    priv_protocol: str,
    password: str,
    engine_id: bytes,
    engine_boots: int,
    engine_time: int,
    priv_params: bytes,
    auth_protocol: str = "SHA",
) -> tuple[bytes, bytes]:
    """Deriva chave AES (128/256) e IV CFB conforme RFC 3826."""
    proto = (priv_protocol or "AES").strip().upper().replace("-", "")
    if proto in ("AES", "AES128", "AESCFB128"):
        key_len, hash_name = 16, "sha1"
    elif proto in ("AES256", "AESCFB256"):
        key_len, hash_name = 32, "sha512"
    else:
        raise BerError(
            f"Protocolo de privacidade nao suportado: {priv_protocol}. "
            "Suportados: AES (AES-128-CFB) e AES256."
        )
    # RFC 3826 usa hash SHA-1 por padrao para AES-128; AES-256 usa derivacao
    # especifica de 32 bytes (draft-blumenthal-aes-usm-04) com hash do protocolo.
    if key_len == 16:
        ku = password_to_key(password, "SHA")
        kul = localize_key(ku, engine_id, "SHA")
        key = kul[:16]
    else:
        ku = password_to_key(password, auth_protocol or "SHA")
        kul = localize_key(ku, engine_id, auth_protocol or "SHA")
        if len(kul) < 32:
            # estende com hash extra conforme pratica comum
            extra = hashlib.sha256(kul).digest()
            key = (kul + extra)[:32]
        else:
            key = kul[:32]
    if len(priv_params) != 8:
        raise BerError("privParams deve ter 8 bytes para AES-CFB")
    iv = (
        int(engine_boots).to_bytes(4, "big", signed=False)
        + int(engine_time).to_bytes(4, "big", signed=False)
        + priv_params
    )
    return key, iv


def encrypt_scoped_pdu(
    scoped_pdu_bytes: bytes,
    priv_protocol: str,
    password: str,
    engine_id: bytes,
    engine_boots: int,
    engine_time: int,
    priv_params: bytes,
    auth_protocol: str = "SHA",
) -> bytes:
    key, iv = priv_key_and_iv(
        priv_protocol, password, engine_id, engine_boots, engine_time, priv_params, auth_protocol
    )
    return _aes_cfb_encrypt(key, iv, scoped_pdu_bytes)


def decrypt_scoped_pdu(
    ciphertext: bytes,
    priv_protocol: str,
    password: str,
    engine_id: bytes,
    engine_boots: int,
    engine_time: int,
    priv_params: bytes,
    auth_protocol: str = "SHA",
) -> bytes:
    key, iv = priv_key_and_iv(
        priv_protocol, password, engine_id, engine_boots, engine_time, priv_params, auth_protocol
    )
    return _aes_cfb_decrypt(key, iv, ciphertext)


def random_priv_params() -> bytes:
    return os.urandom(8)


def build_v3_authenticated_message(
    msg_id: int,
    msg_flags: int,
    engine_id: bytes,
    engine_boots: int,
    engine_time: int,
    username: str,
    auth_key: bytes,
    auth_protocol: str,
    scoped_pdu_or_ciphertext: bytes,
    encrypted: bool,
    priv_params: bytes = b"",
) -> bytes:
    """Monta mensagem SNMPv3 e calcula HMAC sobre a mensagem com authParams zerado."""
    auth_len = AUTH_TRUNC_LEN[normalize_auth_protocol(auth_protocol)]
    zero_auth = b"\x00" * auth_len
    sec_raw = encode_usm_security_params(
        engine_id, engine_boots, engine_time, username, zero_auth, priv_params
    )
    unsigned_msg = encode_snmpv3_message(
        msg_id, 65507, msg_flags, sec_raw, scoped_pdu_or_ciphertext, encrypted
    )
    digest = compute_hmac(auth_key, unsigned_msg, auth_protocol)
    sec_raw_signed = encode_usm_security_params(
        engine_id, engine_boots, engine_time, username, digest, priv_params
    )
    return encode_snmpv3_message(
        msg_id, 65507, msg_flags, sec_raw_signed, scoped_pdu_or_ciphertext, encrypted
    )


def verify_v3_message_hmac(
    raw_message: bytes, auth_key: bytes, auth_protocol: str
) -> bool:
    """Verifica HMAC de uma mensagem SNMPv3 recebida."""
    try:
        parsed = decode_snmpv3_message(raw_message)
    except Exception:
        return False
    auth_params = parsed["security_params"]["auth_params"]
    if not auth_params:
        return False
    zeroed = raw_message.replace(auth_params, b"\x00" * len(auth_params), 1)
    expected = compute_hmac(auth_key, zeroed, auth_protocol)
    return hmac.compare_digest(expected, auth_params)
