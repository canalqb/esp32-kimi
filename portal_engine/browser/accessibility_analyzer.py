"""Snapshot de acessibilidade (ARIA) como complemento ao DOM."""
from __future__ import annotations

from typing import Any


def accessibility_snapshot(page: Any, max_chars: int = 20000) -> str:
    try:
        snapshot = page.locator("body").aria_snapshot(timeout=5000)
        return (snapshot or "")[:max_chars]
    except Exception:
        return ""
