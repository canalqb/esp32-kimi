"""Protocolo ASCII / texto simples (key=value ou linhas legiveis)."""

from __future__ import annotations

import re
from typing import Any

KV_RE = re.compile(r"([A-Za-z0-9_.-]+)\s*[:=]\s*([^\s;,]+)")


def parse_ascii_payload(raw: bytes | str) -> dict[str, Any] | None:
    text = raw.decode("utf-8", errors="strict").strip() if isinstance(raw, (bytes, bytearray)) else str(raw).strip()
    if not text:
        return None
    if not all(32 <= ord(ch) < 127 or ch in "\r\n\t" for ch in text):
        return None
    pairs = KV_RE.findall(text)
    if pairs:
        data: dict[str, Any] = {}
        for k, v in pairs:
            try:
                data[k] = float(v) if "." in v else int(v)
            except ValueError:
                data[k] = v
        return {"protocol": "ascii_kv", "interpreted": True, "data": data}
    return {"protocol": "ascii_text", "interpreted": True, "data": {"text": text}}
