"""Testes da arquitetura Harness2 (8 componentes, Propose-Probe-Compose, Library, Ledger, Validator, Selection e Middleware)."""

from __future__ import annotations

import asyncio
import tempfile
import unittest
from pathlib import Path

from core.harness import (
    BudgetError,
    ExecutionLedger,
    HarnessSpec,
    ImprovementLibrary,
    RecursiveHarnessEngine,
    ToolLoopMiddleware,
    assign_anonymous_ids,
    select_best_candidate,
    validate_harness_proposal,
)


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

    def test_execution_ledger_duplicate_and_tool_cap(self):
        led = ExecutionLedger(mode="parallel", task_id="t1", k=1, max_tool_calls=2)
        led.rollout("base", usd=0.01, tokens=500)
        led.rollout("base", usd=0.01, tokens=500)
        with self.assertRaises(BudgetError):
            led.assert_no_duplicate_stages()

        led.tool("web_search")
        led.tool("portal_query")
        with self.assertRaises(BudgetError):
            led.tool("extra_loop_call")

    def test_preflight_validator_3_rules(self):
        bad = HarnessSpec(
            name="bad",
            system_prompt="Prompt com {{template_quebrado}}",
            skills=["skill_fantasma"],
            scripts=["nao_existe.py"],
        )
        res = validate_harness_proposal(bad, workspace_root=".", require_skill_triggers=True)
        self.assertFalse(res.ok)
        self.assertEqual(len(res.errors), 3)

        good = HarnessSpec(
            name="good",
            system_prompt="Quando auditar rede, carregar snmp_mib_oid.",
            skills=["snmp_mib_oid"],
        )
        res_ok = validate_harness_proposal(good, require_skill_triggers=True)
        self.assertTrue(res_ok.ok)

    def test_anonymous_selection_and_keep_base(self):
        m1 = assign_anonymous_ids(["base", "cand1", "cand2"], task_id="chamado-99", k=2)
        m2 = assign_anonymous_ids(["base", "cand1", "cand2"], task_id="chamado-99", k=2)
        self.assertEqual(m1, m2)
        self.assertEqual(set(m1.keys()), {"A", "B", "C"})

        # Ganho insignificante (< min_gain) deve acionar KEEP_BASE
        dec = select_best_candidate(
            {"base": {"score": 0.80}, "cand1": {"score": 0.805}},
            task_id="chamado-99",
            min_gain=0.02,
        )
        self.assertTrue(dec.keep_base)
        self.assertEqual(dec.chosen_label, "base")

    def test_tool_loop_middleware_trim_hints_and_loop_block(self):
        mw = ToolLoopMiddleware(max_output_chars=200, max_identical_calls=2)
        self.assertEqual(mw.pre_tool_use("snmp_get", "192.168.0.1")[0], True)
        self.assertEqual(mw.pre_tool_use("snmp_get", "192.168.0.1")[0], True)
        allowed, reason = mw.pre_tool_use("snmp_get", "192.168.0.1")
        self.assertFalse(allowed)
        self.assertIn("Loop bloqueado", reason)

        big_err = ("x" * 500) + " HTTP 401 Unauthorized"
        out = mw.post_tool_use("portal_login", big_err)
        self.assertIn("chars omitidos", out)
        self.assertIn("Credencial/sessao expirada", out)


if __name__ == "__main__":
    unittest.main()
