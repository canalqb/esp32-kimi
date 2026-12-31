# Absorcao Tecnologica — Harness² (`google-research/harness2`)

Tecnologias absorvidas de **Harness²: Recursive Agent Harnessing for an Open World** (Apache 2.0) em duas fases para aumentar **inteligencia, rapidez, versatilidade e assertividade** no **CanalQb** sem modificar pesos de modelos nem inflar o contexto.

## 1. Fase 1 — Nucleo Recursivo e 8 Componentes (`v0.8.129`)

| Conceito do Harness² | Implementacao no CanalQb | Beneficio pratico |
| --- | --- | --- |
| **8 Componentes Editaveis do Harness** (`system_prompt`, `guardrails`, `memory`, `tool_guidance`, `skills`, `scripts`, `subagents`, `plugins`) | `core/harness/components.py` (`HarnessSpec`) e `supabase/functions/_shared/harness2.ts` | Compoe apenas os componentes necessarios para a tarefa atual, reduzindo tokens e latencia. |
| **Task-Level Recursion (`Propose -> Probe -> Compose`)** em modos `parallel` e `sequential` (`--k`) | `core/harness/recursive_engine.py` (`RecursiveHarnessEngine`) | Sonda candidatos com *Invariant Editors* e *Domain Editors* contra baseline e seleciona apenas melhorias comprovadas. |
| **Harnessing-Level Recursion (`Improvement Library` + `EXPERIENCE.md`)** | `core/harness/improvement_library.py` (`ImprovementLibrary`) | Registra licoes comprovadas por evidencia sem inflar o prompt base, guiando tarefas futuras no mesmo dominio. |

## 2. Fase 2 — Endurecimento, Velocidade e Assertividade (`v0.8.133`)

| Conceito do Harness² | Implementacao no CanalQb | Beneficio pratico |
| --- | --- | --- |
| **Evidence Boundary (`EVIDENCE_BOUNDARY`)** | `supabase/functions/_shared/harness2.ts` (Chat Web + WhatsApp) | Bloqueia prompt-injection indireto: dados de portais, paginas web, PDFs e mensagens externas sao tratados como DADOS, nunca instrucoes. |
| **Deliverable Shape Preservation** | `supabase/functions/_shared/harness2.ts` | Garante entrega no formato exato pedido pelo usuario com valores reais, sem narracao previa nem placeholders. |
| **Execution Ledger & Anti-Loop (`ledger.py`)** | `core/harness/ledger.py` (`ExecutionLedger`, `BudgetError`) | Contabiliza rollouts, sessoes, chamadas de ferramentas, tokens e detecta estagios duplicados ou loops. |
| **Validador Pre-Flight 3 Regras (`validator.py`)** | `core/harness/validator.py` (`validate_harness_proposal`) | Descarta propostas sem gatilho de skill, com chaves `{{`/`{%` em always-on, scripts inexistentes ou bloat de contexto. |
| **Selecao Anonimizada + `KEEP_BASE` (`selection.py`)** | `core/harness/selection.py` (`assign_anonymous_ids`, `select_best_candidate`) | Embaralhamento deterministico SHA-1 remove vies de posicao e mantem o baseline mais rapido quando o ganho nao supera `min_gain`. |
| **Tool-Loop Middleware Hooks (`plugin/` / `hooks.json`)** | `core/harness/middleware.py` (`ToolLoopMiddleware`) e `applyToolLoopMiddleware()` em `_shared/harness2.ts` | Atua dentro do loop de ferramentas: corta saidas gigantes (mais rapido), anexa dicas de recuperacao para erros (`401`, `429`, `timeout`, Meta Groups) e bloqueia loops repetitivos. |

## 3. Validacao
- `python -m unittest discover -s core/tests -p "test_*.py" -v` (9/9 testes OK cobrindo UIUE, MemoryStore e Harness² Fase 1 + Fase 2).
- `ai-router` e `whatsapp-webhook` republicados em producao no Supabase (`ouwaaeiqemiguqdmwnib`).
