"""Middleware no Tool Loop (absorvido do padrao plugin/hooks do google-research/harness2).

Atua dentro do ciclo de ferramentas (nao pode ser ignorado por prosa no prompt):
- Corta saidas ruidosas/gigantes de ferramentas antes de poluir a janela de contexto;
- Anexa dicas direcionadas de recuperacao ao detectar assinaturas de erro recorrentes;
- Bloqueia loops repetitivos da mesma ferramenta com os mesmos argumentos.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field

_ERROR_HINTS: tuple[tuple[re.Pattern[str], str], ...] = (
    (
        re.compile(r"\b(401|unauthorized|invalid_token|expired)\b", re.I),
        "[Harness2-Hook] Credencial/sessao expirada: renovar token/OAuth ou informar o usuario claramente sem repetir em loop.",
    ),
    (
        re.compile(r"\b(429|rate.?limit|quota|too many requests)\b", re.I),
        "[Harness2-Hook] Limite de taxa atingido: acionar provedor de fallback ou reduzir paralelismo.",
    ),
    (
        re.compile(r"\b(timeout|timed out|etimedout|econnrefused|unreachable)\b", re.I),
        "[Harness2-Hook] Destino indisponivel/lento: preservar dados ja coletados e informar indisponibilidade real.",
    ),
    (
        re.compile(r"missing\s*:\s*'subject'", re.I),
        "[Harness2-Hook] Meta Groups API oficial so cria grupos proprios (exige 'subject'); nao entra em grupos externos via link.",
    ),
)


@dataclass
class ToolLoopMiddleware:
    max_output_chars: int = 3500
    max_identical_calls: int = 3
    _call_counts: dict[str, int] = field(default_factory=dict)

    def _sig(self, tool_name: str, args_repr: str) -> str:
        return hashlib.sha1(f"{tool_name}|{args_repr}".encode("utf-8")).hexdigest()[:16]

    def pre_tool_use(self, tool_name: str, args_repr: str = "") -> tuple[bool, str]:
        """Verifica se a chamada repetida entrou em loop antes de executar."""
        sig = self._sig(tool_name, args_repr)
        count = self._call_counts.get(sig, 0) + 1
        self._call_counts[sig] = count
        if count > self.max_identical_calls:
            return (
                False,
                f"[Harness2-Hook] Loop bloqueado: '{tool_name}' ja foi chamada {count - 1}x com os mesmos parametros.",
            )
        return True, ""

    def post_tool_use(self, tool_name: str, output: str) -> str:
        """Compacta saidas gigantes e anexa dicas de recuperacao para erros conhecidos."""
        raw = str(output or "")
        hints = [hint for rx, hint in _ERROR_HINTS if rx.search(raw)]
        text = raw
        trimmed = False
        if len(raw) > self.max_output_chars:
            head = max(20, int(self.max_output_chars * 0.65))
            tail = max(20, self.max_output_chars - head)
            text = (
                raw[:head]
                + f"\n... [Harness2-Hook: {len(raw) - self.max_output_chars} chars omitidos de {tool_name}] ...\n"
                + raw[-tail:]
            )
            trimmed = True

        if hints:
            text = text + "\n" + "\n".join(hints[:2])
        elif trimmed:
            text = text + "\n[Harness2-Hook] Saida truncada para preservar orcamento de resposta."
        return text
