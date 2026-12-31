"""Selecao anonimizada de candidatos com embaralhamento deterministico e KEEP_BASE (Harness2)."""

from __future__ import annotations

import hashlib
import random
from dataclasses import dataclass, field
from typing import Any, Mapping, Sequence


def _anon_id(index: int) -> str:
    out = ""
    n = int(index) + 1
    while n:
        n, rem = divmod(n - 1, 26)
        out = chr(ord("A") + rem) + out
    return out


def assign_anonymous_ids(
    labels: Sequence[str], *, task_id: str, k: int = 1, mode: str = "parallel"
) -> dict[str, str]:
    """Mapeia IDs anonimos (A, B, C...) para labels reais com shuffle deterministico por SHA-1."""
    seed = int(hashlib.sha1(f"{task_id}|{k}|{mode}".encode("utf-8")).hexdigest()[:12], 16)
    ordered = sorted(labels)
    random.Random(seed).shuffle(ordered)
    return {_anon_id(i): lbl for i, lbl in enumerate(ordered)}


@dataclass
class SelectionDecision:
    chosen_anon_id: str
    chosen_label: str
    keep_base: bool
    score: float
    gain: float
    id_map: dict[str, str] = field(default_factory=dict)
    dropped: list[str] = field(default_factory=list)


def select_best_candidate(
    candidates: Mapping[str, Mapping[str, Any]],
    *,
    task_id: str,
    baseline_label: str = "base",
    min_gain: float = 0.01,
    k: int = 1,
    mode: str = "parallel",
) -> SelectionDecision:
    """Seleciona o melhor candidato valido em pool anonimizado.

    Se nenhum candidato superar o baseline por pelo menos `min_gain`, retorna `keep_base=True`
    (KEEP_BASE: evitar complexidade sem evidencia real de ganho).
    """
    valid: dict[str, float] = {}
    dropped: list[str] = []
    for lbl, data in candidates.items():
        if data.get("ok", True) is False or data.get("empty", False):
            dropped.append(lbl)
            continue
        valid[lbl] = float(data.get("score", 0.0))

    if not valid:
        return SelectionDecision(
            chosen_anon_id="",
            chosen_label=baseline_label,
            keep_base=True,
            score=0.0,
            gain=0.0,
            id_map={},
            dropped=dropped,
        )

    id_map = assign_anonymous_ids(list(valid.keys()), task_id=task_id, k=k, mode=mode)
    base_score = valid.get(baseline_label, 0.0)

    best_anon = ""
    best_lbl = baseline_label
    best_score = base_score
    for anon, lbl in id_map.items():
        sc = valid[lbl]
        if sc > best_score:
            best_score = sc
            best_lbl = lbl
            best_anon = anon

    gain = round(best_score - base_score, 4)
    if best_lbl != baseline_label and gain < min_gain and baseline_label in valid:
        base_anon = next((a for a, l in id_map.items() if l == baseline_label), "")
        return SelectionDecision(
            chosen_anon_id=base_anon,
            chosen_label=baseline_label,
            keep_base=True,
            score=base_score,
            gain=0.0,
            id_map=id_map,
            dropped=dropped,
        )

    if not best_anon:
        best_anon = next((a for a, l in id_map.items() if l == best_lbl), "")

    return SelectionDecision(
        chosen_anon_id=best_anon,
        chosen_label=best_lbl,
        keep_base=(best_lbl == baseline_label),
        score=best_score,
        gain=max(0.0, gain),
        id_map=id_map,
        dropped=dropped,
    )
