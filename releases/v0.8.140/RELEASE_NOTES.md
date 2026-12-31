# Release v0.8.140 — Inteligência Diária de Acesso aos Portais

**Data:** 2026-12-31
**Tag:** `v0.8.140`
**Firmware:** `0.8.140` (compilado e gravado no ESP32-S3 via `COM3`)

## Novidades
1. **Motor Universal de Coleta Diária (`0042_portal_daily_intelligence.sql`, `_shared/portal_daily_intel.ts`):**
   - Executa coleta inteligente 1x/dia (`America/Sao_Paulo`) em todos os portais ativos:
     - **Portal de Chamados/Portal Corporativo:** atualiza séries monitoradas e fila de chamados (365 dias, prioridade `Empresa B 18` / projeto configurado para Zebra);
     - **Nextcloud/WebDAV:** detecta arquivos/pastas novos ou modificados;
     - **Portais Web / Webmail (Webmail Corporativo e genéricos):** percorre rotas aprendidas (`portal_routes`), detecta desafios OTP/CAPTCHA e compara conteúdo via `SHA-256` contra o dia anterior.
   - Backoff automático após 3 erros consecutivos de autenticação para nunca travar contas por senha expirada.
2. **Briefing automático no Chat Web e WhatsApp (`ai-router` + `whatsapp-webhook`):** injeta automaticamente o resumo mais recente de cada portal sempre que o usuário perguntar sobre portais, chamados ou novidades.
3. **UI & Firmware `0.8.140`:** novo card **Inteligência Diária de Portais** em **Configurações → Portais** com botão **Sincronizar agora**, ciclo automático silencioso 1x/dia e comandos naturais no Chat (*"resumo diário dos portais"*, *"atualizar portais agora"*).
