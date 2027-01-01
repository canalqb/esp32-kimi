# Release v0.8.155 — Cron Diário da Inteligência de Portais (`#292`) + Google Maps Ponta a Ponta (`#119`)

## Alterações
- **Inteligência Diária de Portais (`0047_portal_daily_intel_cron.sql`, `portal-credentials`):**
  - Agendado job `pg_cron` **`portal_daily_intel_daily`** rodando diariamente às `07:00 BRT` (`0 10 * * *` UTC).
  - Corrigida leitura de `PORTAL_CREDENTIALS_KEY` em `daily_sync` e `cron_daily_portal_intel` (primeira coleta validada em produção com `HTTP 200` e snapshot gravado em `esp32.portal_daily_snapshots`).
- **Google Maps ponta a ponta no ESP32, Chat e WhatsApp (`fw 0.8.155`):**
  - Novo proxy `POST /api/maps` no firmware ESP32-S3 (`main.cpp`) e comando `/maps` no chat (`agent.html`).
  - Integração automática em `ai-router` e `whatsapp-webhook` para busca de locais, endereços, rotas e distâncias (`Google Maps Platform` quando `GOOGLE_MAPS_API_KEY` estiver configurada + fallback gratuito automático **Photon/OpenStreetMap + OSRM** com links diretos do Google Maps).

## Validação ao vivo
- `portal_daily_intel_daily` ativo em `cron.job` (`jobid: 3`) e primeira coleta validada (`HTTP 200`, `4` portais verificados).
- `https://192.168.0.15/api/maps` (`fw 0.8.155`) validado ao vivo para status, busca de local e cálculo de rota com distância/tempo real e links Google Maps.
