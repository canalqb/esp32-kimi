# Release v0.8.130 — Deploy Completo em Produção Supabase (`0032`–`0038` + 11 Edge Functions)

**Data:** 2026-12-30
**Tag:** `v0.8.130`
**Firmware em produção:** `0.8.124` (ESP32-S3, PSRAM 2MB ativa)
**Projeto Supabase:** `ouwaaeiqemiguqdmwnib`

## Principais entregas

### 1. Migrações SQL aplicadas em produção (`HTTP 201 OK`)
- `0032_portal_sessions_routes.sql` — cache cifrado de sessões (`JWT`/`SSO`/`OAuth`/`OIDC`/`JSESSIONID`) e registro de caminhos de portais.
- `0033_whatsapp_moderation_ratelimit.sql` — moderação de contatos (bloquear/banir) e anti-spam (10 msgs/min → punição 15 min).
- `0034_whatsapp_profile_image.sql` — gerenciamento de foto de perfil do WhatsApp pelo usuário e agente.
- `0035_whatsapp_group_links.sql` — ingresso em grupos via link `chat.whatsapp.com` (`join_group_link`).
- `0036_whatsapp_number_oauth_profile.sql` — vínculo OAuth individual e perfil de chamados por número de WhatsApp.
- `0037_maps_usage.sql` — controle de uso e cotas da integração Google Maps (`/maps`).
- `0038_agent_memory.sql` — memória persistente estruturada (`M06`) isolada por `owner_email`.

### 2. Edge Functions publicadas em produção (11/11)
`whatsapp-config`, `whatsapp-webhook`, `drive-sessions`, `drive-oauth-start`, `portal-credentials`, `voice-config`, `image-engine`, `mcp`, `ai-router`, `maps` e `tts`.

### 3. Correções de bundler Deno/Supabase
- Ajustados os imports de `db` e `authDevice` para `../_shared/util.ts` em `_shared/memory.ts`, `_shared/maps.ts`, `maps/index.ts` e `tts/index.ts`.
