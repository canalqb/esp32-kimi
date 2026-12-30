"""Operacoes de leitura e escrita BLE GATT com verificacao de MTU e fragmentacao."""

from __future__ import annotations

from typing import Any

from .gatt_services import decode_characteristic_value


def chunk_for_mtu(payload: bytes, mtu_size: int = 23) -> list[bytes]:
    """Fragmenta payload respeitando limite ATT (MTU - 3 bytes de cabecalho)."""
    max_chunk = max(1, int(mtu_size or 23) - 3)
    if len(payload) <= max_chunk:
        return [payload]
    return [payload[i : i + max_chunk] for i in range(0, len(payload), max_chunk)]


async def read_characteristic(client: Any, characteristic_uuid: str) -> dict[str, Any]:
    raw = bytes(await client.read_gatt_char(characteristic_uuid))
    decoded = decode_characteristic_value(characteristic_uuid, raw)
    decoded["delivery_mode"] = "on_demand_read"
    decoded["characteristic_uuid"] = characteristic_uuid.lower()
    return decoded


async def write_characteristic(
    client: Any,
    characteristic_uuid: str,
    payload: bytes,
    *,
    with_response: bool = True,
    allowed_properties: list[str] | None = None,
) -> dict[str, Any]:
    """Executa Write Request ou Write Without Response validando propriedades e MTU."""
    props = {p.lower() for p in (allowed_properties or [])}
    if props:
        if with_response and "write" not in props:
            raise PermissionError(f"Caracteristica {characteristic_uuid} nao suporta Write Request ('write')")
        if not with_response and "write-without-response" not in props:
            raise PermissionError(f"Caracteristica {characteristic_uuid} nao suporta Write Without Response")

    mtu = int(getattr(client, "mtu_size", 23) or 23)
    chunks = chunk_for_mtu(payload, mtu)
    for part in chunks:
        await client.write_gatt_char(characteristic_uuid, part, response=with_response)
    return {
        "characteristic_uuid": characteristic_uuid.lower(),
        "bytes_written": len(payload),
        "chunks": len(chunks),
        "mtu_size": mtu,
        "mode": "write_request" if with_response else "write_without_response",
    }
