"""Gerenciamento de confianca do conhecimento."""
from __future__ import annotations

from typing import Any, Dict, Iterable


def compute_confidence(signals: Iterable[float], base: float = 0.5) -> float:
    values = [float(v) for v in signals if v is not None]
    if not values:
        return round(base, 3)
    avg = sum(values) / len(values)
    return round(max(0.0, min(1.0, (base + avg) / 2)), 3)


def update_confidence(old: float, success: bool, weight: float = 0.08) -> float:
    try:
        value = float(old or 0.0)
    except (TypeError, ValueError):
        value = 0.0
    value = value + weight if success else value - weight * 1.5
    return round(max(0.0, min(1.0, value)), 3)


def needs_review(confidence: float, threshold: float = 0.45) -> bool:
    return float(confidence or 0.0) < threshold


def classify_status(confidence: float, verified: bool = False, outdated: bool = False) -> str:
    if outdated:
        return "outdated"
    if verified and confidence >= 0.7:
        return "tested"
    if confidence >= 0.55:
        return "analyzed"
    return "discovered"
