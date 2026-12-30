# Release v0.8.126 — Memoria Persistente Estruturada (M06) e Cofre Pessoal no Drive (M07)

## Novidades
- **M06 — Memoria Persistente Estruturada entre Sessoes:**
  - Migracao `supabase/migrations/0038_agent_memory.sql` (tabela `esp32.agent_memory` isolada por `owner_email` com RLS).
  - Modulo compartilhado `supabase/functions/_shared/memory.ts` (bloqueio automatico de senhas/tokens + formatacao de contexto) integrado ao `whatsapp-webhook`.
  - Pacote local `core/memory/memory_store.py` (SQLite) + testes unitarios em `core/tests/test_memory_store.py`.
- **M07 — Credenciais Pessoais Cifradas no Google Drive:**
  - Modulo `supabase/functions/_shared/personal_vault.ts` cifrando credenciais pessoais em `CanalQb_AI/config/personal_credentials.json` com AES-256-GCM derivado por `owner_email`, com mascaramento automatico para o navegador.
- **Validacao:** `core/tests` (4/4 OK) + `ferramentas/security-check.py` (0 criticos).
