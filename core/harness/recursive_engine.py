"""Task-Level Recursion: ciclo Propose -> Probe -> Compose (modos parallel e sequential)."""

from __future__ import annotations

import asyncio
from typing import Any, Callable

from .components import DOMAIN_EDITORS, INVARIANT_GUARDRAILS, HarnessSpec
from .improvement_library import ImprovementLibrary


class RecursiveHarnessEngine:
    """Otimiza dinamicamente o harness ao redor de um modelo fixo sem depender de gabarito."""

    def __init__(self, library: ImprovementLibrary | None = None) -> None:
        self.library = library

    def propose_candidates(self, base: HarnessSpec, domain: str, *, k: int = 2) -> list[tuple[HarnessSpec, list[str]]]:
        """Gera candidatos combinando Invariant Editors, Domain Editors e Improvement Library."""
        candidates: list[tuple[HarnessSpec, list[str]]] = []

        # Candidato 1: Domain Editor + licoes comprovadas da Improvement Library
        c_dom = base.clone(f"{base.name}+domain:{domain}")
        edits_dom: list[str] = []
        dom_spec = DOMAIN_EDITORS.get(domain, {})
        for sk in dom_spec.get("skills", []):
            if sk not in c_dom.skills:
                c_dom.skills.append(sk)
                edits_dom.append(f"skill:{sk}")
        for tg in dom_spec.get("tool_guidance", []):
            if tg not in c_dom.tool_guidance:
                c_dom.tool_guidance.append(tg)
                edits_dom.append("tool_guidance:domain")
        if self.library:
            for item in self.library.retrieve(domain, limit=3):
                if item["lesson"] not in c_dom.memory:
                    c_dom.memory.append(item["lesson"])
                    edits_dom.append(f"experience:{item['domain']}")
        candidates.append((c_dom, edits_dom))

        # Candidato 2: Invariant Editor + Domain Editor (alta assertividade)
        if k >= 2:
            c_inv = c_dom.clone(f"{base.name}+invariant+{domain}")
            edits_inv = list(edits_dom)
            for g in INVARIANT_GUARDRAILS:
                if g not in c_inv.guardrails:
                    c_inv.guardrails.append(g)
                    edits_inv.append("guardrail:invariant")
            candidates.append((c_inv, edits_inv))

        return candidates[: max(1, k)]

    async def optimize_for_task(
        self,
        *,
        task_fingerprint: str,
        domain: str,
        probe_fn: Callable[[HarnessSpec], dict[str, Any]],
        base_harness: HarnessSpec | None = None,
        k: int = 2,
        mode: str = "parallel",
    ) -> dict[str, Any]:
        """Executa Propose -> Probe -> Compose comparando candidatos contra o baseline."""
        base = (base_harness or HarnessSpec()).clone("baseline")
        baseline_res = await asyncio.to_thread(probe_fn, base)
        baseline_score = float(baseline_res.get("score", 0.0))

        best_harness = base
        best_res = baseline_res
        best_score = baseline_score
        adopted_edits: list[str] = []
        probed_runs: list[dict[str, Any]] = [{"name": base.name, "score": baseline_score}]

        if mode == "sequential":
            current = base
            for step_idx in range(max(1, k)):
                cands = self.propose_candidates(current, domain, k=step_idx + 1)
                cand, edits = cands[-1]
                res = await asyncio.to_thread(probe_fn, cand)
                sc = float(res.get("score", 0.0))
                probed_runs.append({"name": cand.name, "score": sc, "edits": edits})
                if sc > best_score:
                    best_harness, best_res, best_score = cand, res, sc
                    adopted_edits = edits
                    current = cand
        else:
            # Parallel recursion: sonda todos os candidatos simultaneamente
            cands = self.propose_candidates(base, domain, k=k)
            results = await asyncio.gather(*(asyncio.to_thread(probe_fn, c) for c, _ in cands))
            for (cand, edits), res in zip(cands, results):
                sc = float(res.get("score", 0.0))
                probed_runs.append({"name": cand.name, "score": sc, "edits": edits})
                if sc > best_score:
                    best_harness, best_res, best_score = cand, res, sc
                    adopted_edits = edits

        gain = best_score - baseline_score
        if gain > 0 and self.library and adopted_edits:
            self.library.record_lesson(
                domain=domain,
                fingerprint=task_fingerprint,
                lesson=f"Aplicar {', '.join(adopted_edits[:3])} elevou assertividade em +{gain:.2f}.",
                evidence_gain=gain,
                adopted_edits=adopted_edits,
            )

        return {
            "mode": mode,
            "domain": domain,
            "baseline_score": baseline_score,
            "best_score": best_score,
            "gain": round(gain, 3),
            "composed_harness": best_harness,
            "adopted_edits": adopted_edits,
            "best_output": best_res,
            "runs": probed_runs,
        }
