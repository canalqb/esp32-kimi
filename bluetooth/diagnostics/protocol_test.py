"""Teste de interpretacao de protocolos Bluetooth (JSON, CSV, ASCII, Binario)."""

from __future__ import annotations

from typing import Any

from ..protocols.protocol_registry import ProtocolRegistry


def test_protocol_samples(registry: ProtocolRegistry | None = None) -> dict[str, Any]:
    reg = registry or ProtocolRegistry()
    samples = {
        "json": b'{"temp":26.4,"battery":89}',
        "csv": b"26.4,89,OK",
        "ascii_kv": b"temp=26.4 batt=89",
        "binary_unknown": b"\xaa\x55\x01\xfe\x00\xff",
    }
    results = {}
    for name, payload in samples.items():
        results[name] = reg.decode(payload)
    return {
        "supported_protocols": reg.list_protocols(),
        "results": results,
    }
