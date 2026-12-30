"""Registro modular de protocolos Bluetooth (JSON, CSV, ASCII, Binario e custom)."""

from __future__ import annotations

from typing import Any, Callable

from .ascii_protocol import parse_ascii_payload
from .binary_protocol import parse_binary_payload
from .csv_protocol import parse_csv_payload
from .json_protocol import parse_json_payload


class ProtocolRegistry:
    """Resolve automaticamente o decodificador adequado para um payload Bluetooth."""

    def __init__(self) -> None:
        self._custom: dict[str, Callable[[bytes], dict[str, Any] | None]] = {}

    def register(self, name: str, parser: Callable[[bytes], dict[str, Any] | None]) -> None:
        self._custom[name.strip().lower()] = parser

    def decode(self, raw: bytes | str, *, preferred: str = "", csv_headers: list[str] | None = None) -> dict[str, Any]:
        raw_bytes = raw.encode("utf-8") if isinstance(raw, str) else bytes(raw)
        pref = (preferred or "").strip().lower()
        if pref and pref in self._custom:
            res = self._custom[pref](raw_bytes)
            if res is not None:
                return res

        for fn in (
            lambda b: parse_json_payload(b),
            lambda b: parse_csv_payload(b, headers=csv_headers),
            lambda b: parse_ascii_payload(b),
        ):
            try:
                res = fn(raw_bytes)
                if res is not None:
                    return res
            except Exception:
                continue

        return parse_binary_payload(raw_bytes)

    def list_protocols(self) -> list[str]:
        return ["json", "csv", "ascii_kv", "ascii_text", "uninterpreted_binary", *sorted(self._custom.keys())]
