"""Protocolo CSV sobre BLE UART ou Classic SPP."""

from __future__ import annotations

import csv
import io
from typing import Any


def parse_csv_payload(raw: bytes | str, headers: list[str] | None = None) -> dict[str, Any] | None:
    text = raw.decode("utf-8", errors="ignore").strip() if isinstance(raw, (bytes, bytearray)) else str(raw).strip()
    if not text or "," not in text:
        return None
    if text[0] in "{[":
        return None
    try:
        row = next(csv.reader(io.StringIO(text)))
    except Exception:
        return None
    if len(row) < 2:
        return None
    parsed: dict[str, Any] = {}
    for idx, val in enumerate(row):
        key = headers[idx] if headers and idx < len(headers) else f"col_{idx + 1}"
        v = val.strip()
        try:
            parsed[key] = float(v) if "." in v else int(v)
        except ValueError:
            parsed[key] = v
    return {"protocol": "csv", "interpreted": True, "data": parsed}
