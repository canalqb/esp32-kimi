# Release v0.8.144 — Auditoria Geral de Estabilidade (Meta Social, Webhook & NotebookLM OAuth)

Data: 2026-12-31

## Correções Críticas
1. **`meta-social` e `meta-social-webhook` (publicados em produção):**
   - Corrigida leitura de `getDriveAuth()` (`drv.conn.account_email` em vez de `drv.ok`/`drv.account_email`), resolvendo o travamento em *"Carregando configuração Meta Social..."* com Callback URL e Verify Token vazios.
   - Corrigida cifragem/decifragem de tokens (`encryptWhatsappSecret` retorna string única `v1:...`, `decryptWhatsappSecret` recebe 1 argumento; removida coluna inexistente `access_token_iv` em `esp32.whatsapp_config`).
   - Registro inicial em `esp32.social_meta_config` salvo com `enabled = true`, `reuse_whatsapp_token = true`, `monitor_interval_min = 60` e `verify_token` ativo.
2. **NotebookLM MCP OAuth (`_shared/mcp.ts` + Edge Function `mcp` publicada em produção):**
   - Corrigido `drv.access_token` → `drv.access` na injeção automática do token Bearer para `https://notebook.googleapis.com/mcp`.
3. **Auditoria de Saúde:** todas as **15 Edge Functions** em produção verificadas sem nenhum `503 BOOT_ERROR` ou `500`.
