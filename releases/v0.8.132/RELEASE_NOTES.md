# Release v0.8.132 — Permissões `esp32` (`0039`) e Mensagem Clara Meta Groups API

**Data:** 2026-12-30
**Tag:** `v0.8.132`

## Correções aplicadas em produção (`ouwaaeiqemiguqdmwnib`)
1. **Migração `0039_grant_esp32_service_role.sql` (`HTTP 201 OK`):** garante `GRANT ALL` ao `service_role` em todas as tabelas/sequências do schema `esp32` (corrigindo o salvamento e listagem em `esp32.whatsapp_group_links`, `esp32.maps_usage` e `esp32.agent_memory`) e recarrega o cache PostgREST (`NOTIFY pgrst, 'reload schema'`).
2. **Edge Function `whatsapp-config` republicada:** quando a Meta Graph API retorna `missing : 'subject'` em `/groups/join`, exibe explicação clara em português de que a API oficial da Meta só permite criar grupos próprios (e gerar convite), não ingressar em grupos externos via link `chat.whatsapp.com`.
