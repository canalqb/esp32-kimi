"""Improvement Library (Harnessing-Level Recursion): memoria evolutiva de licoes comprovadas."""

from __future__ import annotations

import datetime as dt
import json
from pathlib import Path
from typing import Any


class ImprovementLibrary:
    """Armazena licoes comprovadas por evidencia (EXPERIENCE.md + JSON) sem inflar o prompt base."""

    def __init__(self, base_dir: Path | str) -> None:
        self.base_dir = Path(base_dir)
        self.base_dir.mkdir(parents=True, exist_ok=True)
        self.json_path = self.base_dir / "improvement_library.json"
        self.md_path = self.base_dir / "EXPERIENCE.md"
        self._lessons: list[dict[str, Any]] = []
        if self.json_path.is_file():
            try:
                self._lessons = json.loads(self.json_path.read_text(encoding="utf-8"))
            except Exception:
                self._lessons = []

    def record_lesson(
        self,
        *,
        domain: str,
        fingerprint: str,
        lesson: str,
        evidence_gain: float,
        adopted_edits: list[str],
    ) -> dict[str, Any]:
        entry = {
            "at": dt.datetime.now(dt.timezone.utc).isoformat(),
            "domain": domain.strip().lower(),
            "fingerprint": fingerprint.strip(),
            "lesson": lesson.strip(),
            "evidence_gain": round(float(evidence_gain), 3),
            "adopted_edits": list(adopted_edits),
        }
        # Deduplicar por dominio + licao
        self._lessons = [
            x for x in self._lessons if not (x["domain"] == entry["domain"] and x["lesson"] == entry["lesson"])
        ]
        self._lessons.append(entry)
        self._lessons = self._lessons[-200:]
        self._persist()
        return entry

    def retrieve(self, domain: str, *, limit: int = 4) -> list[dict[str, Any]]:
        dom = domain.strip().lower()
        hits = [x for x in self._lessons if x["domain"] == dom or x["domain"] == "invariant"]
        hits.sort(key=lambda x: (x["evidence_gain"], x["at"]), reverse=True)
        return hits[:limit]

    def _persist(self) -> None:
        self.json_path.write_text(json.dumps(self._lessons, indent=2, ensure_ascii=False), encoding="utf-8")
        lines = ["# EXPERIENCE — Biblioteca Evolutiva de Melhorias (Harness2)", ""]
        for item in reversed(self._lessons[-50:]):
            lines.append(
                f"- **[{item['domain']}]** (+{item['evidence_gain']:.2f}) {item['lesson']} "
                f"*(edits: {', '.join(item['adopted_edits'])})*"
            )
        self.md_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
