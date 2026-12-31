# Release v0.8.136 — Consulta Inteligente de Chamados + Facebook & Instagram (Meta Graph API)

**Data:** 2026-12-31
**Tag:** `v0.8.136`

## 1. Consulta inteligente de status de chamados no Chat Web
- Ao perguntar sobre o status/andamento de um chamado, o Chat Web identifica todas as sessões de chamados (Drive + `ticket_monitors`) e exibe **botões clicáveis internos** para selecionar o chamado específico (sem oferecer abrir novo chamado por engano).
- Se o usuário clicar no botão ou informar série/incidente/protocolo/unidade, entra na sessão do chamado, mostra imediatamente todos os dados em tela e **consulta o portal corporativo em segundo plano**, atualizando o card no chat e o painel de Acompanhamento.

## 2. Integração Facebook Pages & Instagram Business (Meta Graph API)
- **Migração `0040_meta_social_fb_ig.sql` (`HTTP 201 OK`):** tabelas `esp32.social_meta_config`, `esp32.social_meta_posts` e `esp32.social_meta_comments` com RLS e `GRANT ALL TO service_role`.
- **Edge Functions em produção (`HTTP 200`):** `meta-social` (descoberta de Páginas/IG, publicação em Facebook/Instagram, varredura `sync_comments`, resposta manual/IA) e `meta-social-webhook` (recebimento em tempo real de comentários do Facebook `feed` e Instagram `comments` com resposta automática via IA).
- **Firmware + UI (`0.8.136`):** nova rota `/api/meta-social` em `firmware/src/main.cpp`, nova aba **Configurações → Facebook & Instagram** e comandos naturais no Chat (*"publicar no facebook..."*, *"poste no instagram..."*, *"verificar/responder comentários do instagram/facebook"*).
