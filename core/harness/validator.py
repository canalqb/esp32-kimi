"""Validador Pre-Flight de Harness (absorvido das 3 regras de descartar proposta de Harness2)."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

from .components import HarnessSpec

_TEMPLATE_BRACES_RE = re.compile(r"\{\{|\{%")


@dataclass
class ValidationResult:
    ok: bool
    errors: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    always_on_chars: int = 0


def validate_harness_proposal(
    spec: HarnessSpec,
    *,
    workspace_root: str | Path | None = None,
    require_skill_triggers: bool = False,
    max_always_on_chars: int = 3200,
) -> ValidationResult:
    """Aplica as 3 regras pre-flight do Harness2 antes de qualquer rollout:
    1. Toda skill declarada deve ter gatilho ou ser explicitamente referenciada (quando exigido).
    2. Sem chaves de template ({{ ou {%) em texto always-on (evita quebra de renderizacao).
    3. Todo script referenciado deve existir em disco (quando workspace_root informado).
    Alem disso, controla o orcamento de texto always-on para nao competir com a resposta.
    """
    errors: list[str] = []
    warnings: list[str] = []

    always_on_parts = [spec.system_prompt, *spec.guardrails, *spec.tool_guidance, *spec.memory]
    always_on_text = "\n".join(p for p in always_on_parts if p)
    always_on_chars = len(always_on_text)

    if _TEMPLATE_BRACES_RE.search(always_on_text):
        errors.append("Texto always-on contem chaves de template proibidas ('{{' ou '{%').")

    if always_on_chars > max_always_on_chars:
        errors.append(
            f"Orcamento always-on excedido ({always_on_chars} > {max_always_on_chars} chars); "
            "mova instrucoes especificas para skills sob demanda."
        )

    if require_skill_triggers and spec.skills:
        trigger_haystack = "\n".join([spec.system_prompt, *spec.guardrails]).lower()
        for sk in spec.skills:
            if sk.lower() not in trigger_haystack:
                errors.append(f"Skill '{sk}' sem linha de gatilho explicita em system_prompt/guardrails.")

    if workspace_root is not None and spec.scripts:
        root = Path(workspace_root)
        for sc in spec.scripts:
            p = (root / sc).resolve()
            if not p.is_file():
                errors.append(f"Script referenciado nao encontrado em disco: {sc}")

    if len(spec.guardrails) > 12:
        warnings.append("Muitos guardrails always-on (>12); prefira hooks/plugins no tool loop.")

    return ValidationResult(
        ok=len(errors) == 0,
        errors=errors,
        warnings=warnings,
        always_on_chars=always_on_chars,
    )
