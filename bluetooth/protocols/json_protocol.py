"""Protocolo JSON sobre BLE UART ou Classic SPP."""

from __future__ import annotations

import json
from typing import Any


def parse_json_payload(raw: bytes | str) -> dict[str, Any] | None:
    text = raw.decode("utf-8", errors="ignore").strip() if isinstance(raw, (bytes, bytearray)) else str(raw).strip()
    if not text or text[0] not in "{[":
        return None
    try:
        parsed = json.loads(text)
    except Exception:
        return None
    if isinstance(parsed, dict):
        return {"protocol": "json", "interpreted": True, "data": parsed}
    return {"protocol": "json", "interpreted": True, "data": {"items": parsed}}


def encode_json_payload(data: dict[str, Any], delimiter: str = "\n") -> bytes:
    return (json.dumps(data, ensure_ascii=False) + delimiter).encode("utf-8")
