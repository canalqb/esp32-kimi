# Release v0.8.138 — Meta Social (Ciclo 1h + Messenger/Direct Private Replies + Threads) & Firmware `0.8.138`

**Data:** 2026-12-31
**Tag:** `v0.8.138`
**Firmware:** `0.8.138` (compilado e gravado no ESP32-S3 via `COM3`)

## Novidades
1. **Respostas de comentários a cada 1 hora (`0041_meta_social_threads_dm_hourly.sql`, `meta-social`, `meta-social-webhook`):**
   - Novos comentários em posts do **Facebook**, **Instagram** e **Threads** são monitorados e respondidos em ciclo horário (60 min).
   - **Fluxo Comentário + Messenger/Direct:** envia a resposta completa via **Private Replies API** no **Messenger** (Facebook) ou **Direct** (Instagram) vinculado ao `comment_id` e posta no comentário público o aviso ao usuário de que uma mensagem foi enviada no Messenger/Direct (com fallback gracioso quando a permissão de DM não estiver liberada ou no Threads).
2. **Suporte completo ao Threads (`graph.threads.net/v1.0`):** publicação, monitoramento de respostas e resposta automática pela IA.
3. **Firmware `0.8.138` com todas as entregas acumuladas (`0.8.136`–`0.8.138`):**
   - URL por hash de sessão `https://esp32.canalqb.com.br/<hashdasessao>` com deep-link direto;
   - Consulta inteligente de status de chamados no Chat Web com botões internos + atualização do portal em segundo plano;
   - Aba **Configurações → FB, IG & Threads** + proxy `/api/meta-social`.
