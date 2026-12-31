# Release v0.8.133 — Harness² Fase 2 (`google-research/harness2`)

**Data:** 2026-12-30
**Tag:** `v0.8.133`

## Tecnologias absorvidas na Fase 2
1. **Evidence Boundary (`EVIDENCE_BOUNDARY`):** protege Chat Web e WhatsApp contra prompt-injection indireto vindo de portais, buscas web, PDFs ou mensagens externas.
2. **Deliverable Shape Preservation:** garante entrega exatamente no formato e campos solicitados, com valores reais (sem placeholders nem narração).
3. **Execution Ledger (`core/harness/ledger.py`):** contabilidade de orçamento, tokens, detecção de estágios duplicados e teto de chamadas de ferramentas.
4. **Validador Pre-Flight 3 Regras (`core/harness/validator.py`):** valida gatilhos de skills, proíbe `{{`/`{%` em texto always-on, checa scripts em disco e limita bloat de contexto.
5. **Seleção Anonimizada + `KEEP_BASE` (`core/harness/selection.py`):** shuffle determinístico SHA-1 (`A, B, C...`) sem viés de posição e manutenção do baseline quando não há ganho comprovado.
6. **Tool-Loop Middleware (`core/harness/middleware.py` + `applyToolLoopMiddleware` em `_shared/harness2.ts`):** compacta saídas gigantes de ferramentas, anexa dicas de recuperação para erros recorrentes (`401`, `429`, `timeout`, Meta Groups) e bloqueia loops repetitivos.

## Validação
- `python -m unittest discover -s core/tests -p "test_*.py" -v` — **9/9 testes OK**.
- Edge Functions `ai-router` e `whatsapp-webhook` publicadas em produção (`ouwaaeiqemiguqdmwnib`).
