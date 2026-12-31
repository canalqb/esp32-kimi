# Release v0.8.131 — Firmware ESP32-S3: Streaming de Imagem no `/api/whatsapp`

**Data:** 2026-12-30
**Tag:** `v0.8.131`
**Firmware:** `0.8.131` (RAM 33,8% · Flash 95,3% · PSRAM 2 MB ativa)

## Correção
- **`httpsWhatsappPostHandler` (`firmware/src/main.cpp`):** corrigido o erro `Erro: corpo invalido` ao clicar em **Aplicar imagem** em **Configurações → WhatsApp** usando arquivo local (JPEG/PNG).
- Payloads pequenos (< 4 KB) continuam no buffer rápido com retry automático; payloads maiores (até **1 MB**, como fotos de perfil em base64) agora fluem em streaming via `HttpdBodyStream` + `sbPostStreamToHttpd` direto para a Edge Function `whatsapp-config`.
