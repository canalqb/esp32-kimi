# Absorcao Tecnologica — Harness² (`google-research/harness2`)

Tecnologias absorvidas de **Harness²: Recursive Agent Harnessing for an Open World** (Apache 2.0) para aumentar inteligencia, rapidez, versatilidade e assertividade no **CanalQb** sem modificar pesos de modelos nem inflar o contexto.

## 1. O que foi absorvido

| Conceito do Harness² | Implementacao no CanalQb | Beneficio pratico |
| --- | --- | --- |
| **8 Componentes Editaveis do Harness** (`system_prompt`, `guardrails`, `memory`, `tool_guidance`, `skills`, `scripts`, `subagents`, `plugins`) | `core/harness/components.py` (`HarnessSpec`) e `supabase/functions/_shared/harness2.ts` | Compoe apenas os componentes necessarios para a tarefa atual, reduzindo tokens e latencia. |
| **Task-Level Recursion (`Propose -> Probe -> Compose`)** em modos `parallel` e `sequential` (`--k`) | `core/harness/recursive_engine.py` (`RecursiveHarnessEngine`) | Sonda candidatos com *Invariant Editors* e *Domain Editors* contra baseline e seleciona apenas melhorias comprovadas. |
| **Harnessing-Level Recursion (`Improvement Library` + `EXPERIENCE.md`)** | `core/harness/improvement_library.py` (`ImprovementLibrary`) | Registra licoes comprovadas por evidencia sem inflar o prompt base, guiando tarefas futuras no mesmo dominio. |
| **Micro-Harness Dinamico na Nuvem (Chat + WhatsApp)** | `supabase/functions/_shared/harness2.ts` integrado a `ai-router/index.ts` e `whatsapp-webhook/index.ts` | Aplica skills, guias de ferramentas e guardrails especificos da intencao detectada pelo UIUE nos dois canais. |

## 2. Validacao
- `python -m unittest discover -s core/tests -p "test_*.py" -v` (`test_harness2.py` + `test_uiue.py` + `test_memory_store.py`).
