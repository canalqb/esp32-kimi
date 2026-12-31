"""Testes da arquitetura Harness2 (8 componentes, Propose-Probe-Compose e Improvement Library)."""

from __future__ import annotations

import asyncio
import tempfile
import unittest
from pathlib import Path

from core.harness import HarnessSpec, ImprovementLibrary, RecursiveHarnessEngine


class TestHarness2(unittest.TestCase):
    def test_parallel_and_sequential_propose_probe_compose_with_experience_library(self):
        with tempfile.TemporaryDirectory() as tmp:
            lib = ImprovementLibrary(tmp)
            engine = RecursiveHarnessEngine(library=lib)

            def probe_fn(h: HarnessSpec):
                score = 0.50
                if "auditoria_defensiva_rede" in h.skills:
                    score += 0.25
                if any("fallback" in g.lower() for g in h.guardrails):
                    score += 0.15
                if h.memory:
                    score += 0.05
                return {"score": score, "prompt_len": len(h.render_compact_prompt())}

            # 1. Parallel recursion (k=2)
            res_par = asyncio.run(
                engine.optimize_for_task(
                    task_fingerprint="snmp_audit_zebra",
                    domain="network_hardware",
                    probe_fn=probe_fn,
                    k=2,
                    mode="parallel",
                )
            )
            self.assertGreater(res_par["best_score"], res_par["baseline_score"])
            self.assertGreater(res_par["gain"], 0.35)
            self.assertTrue((Path(tmp) / "EXPERIENCE.md").is_file())

            # 2. Segunda tarefa ja recupera licao da Improvement Library (Harnessing-Level Recursion)
            lessons = lib.retrieve("network_hardware")
            self.assertEqual(len(lessons), 1)

            res_seq = asyncio.run(
                engine.optimize_for_task(
                    task_fingerprint="bt_gatt_probe",
                    domain="network_hardware",
                    probe_fn=probe_fn,
                    k=2,
                    mode="sequential",
                )
            )
            self.assertGreaterEqual(res_seq["best_score"], 0.95)
            self.assertIn("Skills:", res_seq["composed_harness"].render_compact_prompt())


if __name__ == "__main__":
    unittest.main()
