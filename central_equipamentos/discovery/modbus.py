"""Modbus TCP e RTU em Python puro (leitura por padrao; escrita bloqueada).

Funcoes de leitura suportadas: 1 (coils), 2 (discrete inputs), 3 (holding
registers), 4 (input registers). Escrita (5, 6, 15, 16) exige autorizacao
explicita, ``confirm=True`` e configuracao ``read_only=false``/``allow_set=true``.
"""

from __future__ import annotations

import socket
import struct
from typing import Any

from ..config import Settings, get_settings
from ..security import require_write_authorization, validate_target
from .base import AdapterMetadata, ProtocolAdapter

try:
    import serial  # pyserial
except Exception:  # pragma: no cover
    serial = None  # type: ignore[assignment]


class ModbusError(RuntimeError):
    """Erro Modbus."""


def crc16_modbus(data: bytes) -> int:
    crc = 0xFFFF
    for byte in data:
        crc ^= byte
        for _ in range(8):
            if crc & 0x0001:
                crc = (crc >> 1) ^ 0xA001
            else:
                crc >>= 1
    return crc & 0xFFFF


def build_rtu_request(slave: int, function: int, address: int, quantity_or_value: int) -> bytes:
    pdu = struct.pack("!BBHH", int(slave), int(function), int(address), int(quantity_or_value))
    crc = crc16_modbus(pdu)
    return pdu + struct.pack("<H", crc)


def parse_rtu_response(data: bytes) -> dict[str, Any]:
    if len(data) < 5:
        raise ModbusError("Resposta RTU muito curta")
    body, crc_raw = data[:-2], data[-2:]
    expected_crc = crc16_modbus(body)
    received_crc = struct.unpack("<H", crc_raw)[0]
    if expected_crc != received_crc:
        raise ModbusError("CRC16 invalido na resposta RTU")
    slave, function = body[0], body[1]
    if function & 0x80:
        code = body[2] if len(body) > 2 else 0
        raise ModbusError(f"Excecao Modbus RTU: funcao 0x{function:02x} codigo {code}")
    if function in (1, 2, 3, 4):
        if len(body) < 3:
            raise ModbusError("Resposta RTU sem contagem de bytes")
        byte_count = body[2]
        payload = body[3 : 3 + byte_count]
        if len(payload) < byte_count:
            raise ModbusError("Resposta RTU truncada")
        return {
            "slave": slave,
            "function": function,
            "byte_count": byte_count,
            "data": payload,
        }
    return {"slave": slave, "function": function, "data": body[2:]}


def build_tcp_request(transaction_id: int, unit_id: int, function: int, address: int, quantity_or_value: int) -> bytes:
    pdu = struct.pack("!BHH", int(function), int(address), int(quantity_or_value))
    mbap = struct.pack("!HHHB", int(transaction_id) & 0xFFFF, 0, len(pdu) + 1, int(unit_id) & 0xFF)
    return mbap + pdu


def parse_tcp_response(data: bytes) -> dict[str, Any]:
    if len(data) < 9:
        raise ModbusError("Resposta TCP muito curta")
    tid, proto, length, unit = struct.unpack("!HHHB", data[:7])
    if proto != 0:
        raise ModbusError("Protocolo MBAP invalido")
    pdu = data[7 : 7 + length - 1]
    if not pdu:
        raise ModbusError("PDU vazia")
    function = pdu[0]
    if function & 0x80:
        code = pdu[1] if len(pdu) > 1 else 0
        raise ModbusError(f"Excecao Modbus TCP: funcao 0x{function:02x} codigo {code}")
    if function in (1, 2, 3, 4):
        if len(pdu) < 2:
            raise ModbusError("Resposta Modbus TCP sem contagem de bytes")
        byte_count = pdu[1]
        payload = pdu[2 : 2 + byte_count]
        if len(payload) < byte_count:
            raise ModbusError("Resposta Modbus TCP truncada")
        return {
            "transaction_id": tid,
            "unit_id": unit,
            "function": function,
            "byte_count": byte_count,
            "data": payload,
        }
    return {"transaction_id": tid, "unit_id": unit, "function": function, "data": pdu[1:]}


def decode_registers(function: int, data: bytes) -> list[int] | list[bool]:
    if function in (1, 2):
        bits: list[bool] = []
        for byte in data:
            for bit in range(8):
                bits.append(bool((byte >> bit) & 0x01))
        return bits
    if function in (3, 4):
        if len(data) % 2:
            raise ModbusError("Quantidade impar de bytes em registradores")
        return [struct.unpack("!H", data[i : i + 2])[0] for i in range(0, len(data), 2)]
    return list(data)


def _validate_read_function(function: int) -> None:
    if function not in (1, 2, 3, 4):
        raise ModbusError(
            f"Funcao {function} nao e leitura permitida (1/2/3/4). Escrita exige autorizacao explicita."
        )


def read_modbus_tcp(
    host: str,
    port: int = 502,
    unit_id: int = 1,
    function: int = 3,
    address: int = 0,
    quantity: int = 10,
    timeout: float = 3.0,
) -> dict[str, Any]:
    _validate_read_function(function)
    if not (1 <= quantity <= 125):
        raise ModbusError("Quantidade fora do limite Modbus (1..125)")
    tid = 1
    req = build_tcp_request(tid, unit_id, function, address, quantity)
    with socket.create_connection((host, int(port)), timeout=timeout) as sock:
        sock.settimeout(timeout)
        sock.sendall(req)
        header = sock.recv(7)
        if len(header) < 7:
            raise ModbusError("Cabecalho MBAP incompleto")
        _, _, length, _ = struct.unpack("!HHHB", header)
        rest = b""
        while len(rest) < length - 1:
            chunk = sock.recv(length - 1 - len(rest))
            if not chunk:
                break
            rest += chunk
    parsed = parse_tcp_response(header + rest)
    values = decode_registers(function, parsed["data"])
    return {
        "transport": "tcp",
        "host": host,
        "port": port,
        "unit_id": unit_id,
        "function": function,
        "address": address,
        "quantity": quantity,
        "values": values,
    }


def read_modbus_rtu(
    port_name: str,
    baudrate: int = 9600,
    parity: str = "N",
    bytesize: int = 8,
    stopbits: int = 1,
    slave: int = 1,
    function: int = 3,
    address: int = 0,
    quantity: int = 10,
    timeout: float = 1.0,
) -> dict[str, Any]:
    if serial is None:
        raise ModbusError("pyserial nao instalado; instale com: pip install pyserial")
    _validate_read_function(function)
    if not (1 <= quantity <= 125):
        raise ModbusError("Quantidade fora do limite Modbus (1..125)")
    req = build_rtu_request(slave, function, address, quantity)
    expected_bytes = 2 * quantity if function in (3, 4) else (quantity + 7) // 8
    with serial.Serial(
        port=port_name,
        baudrate=int(baudrate),
        parity=parity,
        bytesize=int(bytesize),
        stopbits=stopbits,
        timeout=timeout,
    ) as ser:
        ser.reset_input_buffer()
        ser.write(req)
        ser.flush()
        header = ser.read(2)
        if len(header) < 2:
            raise ModbusError("Sem resposta Modbus RTU")
        if header[1] & 0x80:
            extra = ser.read(3)
            parse_rtu_response(header + extra)
        bc_raw = ser.read(1)
        if len(bc_raw) < 1:
            raise ModbusError("Resposta Modbus RTU incompleta")
        byte_count = bc_raw[0]
        rest = ser.read(byte_count + 2)
        data = header + bc_raw + rest
    if len(data) < 5:
        raise ModbusError("Resposta RTU incompleta")
    parsed = parse_rtu_response(data)
    values = decode_registers(function, parsed["data"])
    return {
        "transport": "rtu",
        "port": port_name,
        "baudrate": baudrate,
        "parity": parity,
        "slave": slave,
        "function": function,
        "address": address,
        "quantity": quantity,
        "values": values,
        "expected_bytes": expected_bytes,
    }


def write_modbus_tcp(
    host: str,
    port: int = 502,
    unit_id: int = 1,
    function: int = 6,
    address: int = 0,
    value: int = 0,
    timeout: float = 3.0,
    confirm: bool = False,
    authorization: str = "",
    settings: Settings | None = None,
) -> dict[str, Any]:
    ok, reason = require_write_authorization(settings, confirm=confirm, authorization=authorization)
    if not ok:
        raise ModbusError(f"Escrita Modbus bloqueada: {reason}")
    if function not in (5, 6, 15, 16):
        raise ModbusError(f"Funcao de escrita nao suportada: {function}")
    req = build_tcp_request(1, unit_id, function, address, value)
    with socket.create_connection((host, int(port)), timeout=timeout) as sock:
        sock.settimeout(timeout)
        sock.sendall(req)
        data = sock.recv(260)
    parsed = parse_tcp_response(data)
    return {"transport": "tcp", "function": function, "address": address, "value": value, "response": parsed}


class ModbusProtocolAdapter(ProtocolAdapter):
    metadata = AdapterMetadata(
        id="modbus",
        name="Modbus TCP/RTU",
        description="Consulta registradores/coils Modbus (FC 1/2/3/4) em Python puro; escrita bloqueada por padrao.",
        category="protocol",
        library="socket + struct (stdlib) / pyserial (RTU)",
        dependencies=["pyserial (RTU)"],
        compatible_interfaces=["ethernet", "wifi", "serial", "usb"],
        supports_discovery=True,
        supports_read=True,
        supports_write=True,
        auth_modes=["none (rede isolada)", "controle por escopo autorizado"],
        permissions="leitura por padrao; escrita exige read_only=false, allow_set=true, confirm=true e authorization",
        limitations=[
            "Escrita altera processos fisicos e exige autorizacao explicita",
            "Perfis de registradores por fabricante devem ser configurados manualmente",
        ],
    )

    def is_available(self) -> tuple[bool, str]:
        return True, "stdlib disponivel" + (" + pyserial (RTU)" if serial is not None else " (RTU indisponivel sem pyserial)")

    def probe(self, target: str, options: dict[str, Any] | None = None) -> dict[str, Any]:
        opts = options or {}
        function = int(opts.get("function", 3))
        address = int(opts.get("address", 0))
        quantity = int(opts.get("quantity", 10))
        timeout = float(opts.get("timeout", 3.0))
        try:
            if target.lower().startswith("com") or target.lower().startswith("/dev/"):
                if serial is None:
                    return {"ok": False, "error": "pyserial nao instalado", "target": target}
                data = read_modbus_rtu(
                    target,
                    baudrate=int(opts.get("baudrate", 9600)),
                    parity=str(opts.get("parity", "N")),
                    bytesize=int(opts.get("bytesize", 8)),
                    stopbits=int(opts.get("stopbits", 1)),
                    slave=int(opts.get("slave", 1)),
                    function=function,
                    address=address,
                    quantity=quantity,
                    timeout=timeout,
                )
            else:
                check = validate_target(target, db=opts.get("db"))
                if not check["allowed"]:
                    return {"ok": False, "error": check["reason"], "target": target}
                host = check["ip"] or check["host"]
                data = read_modbus_tcp(
                    host,
                    port=int(opts.get("port", 502)),
                    unit_id=int(opts.get("unit_id", 1)),
                    function=function,
                    address=address,
                    quantity=quantity,
                    timeout=timeout,
                )
            data["ok"] = True
            return data
        except Exception as exc:
            return {"ok": False, "error": str(exc), "target": target}
