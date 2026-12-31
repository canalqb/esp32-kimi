# Release v0.8.129 — Absorcao Harness² (google-research/harness2)

## Novidades
- **8 Componentes Editaveis do Harness (`core/harness/components.py`):** `system_prompt`, `guardrails`, `memory`, `tool_guidance`, `skills`, `scripts`, `subagents`, `plugins` com renderizacao compacta anti-bloat.
- **Task-Level Recursion (`core/harness/recursive_engine.py`):** ciclo contrastivo `Propose -> Probe -> Compose` em modos `parallel` e `sequential`, usando *Invariant Editors* + *Domain Editors*.
- **Harnessing-Level Recursion (`core/harness/improvement_library.py`):** biblioteca evolutiva de melhorias com persistencia em JSON e `EXPERIENCE.md`.
- **Micro-Harness Dinamico na Nuvem (`supabase/functions/_shared/harness2.ts`):** integrado ao **Chat Web** (`ai-router`) e **WhatsApp** (`whatsapp-webhook`) acoplado ao UIUE.
- **Testes e Documentacao:** `core/tests/test_harness2.py` e `docs/HARNESS2_ABSORCAO.md`.
