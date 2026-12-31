# Release v0.8.147 — Análise Real de Vídeos do Facebook, Instagram, TikTok & YouTube (Plugin NotebookLM) + Padrões Multiagente 3-Camadas

**Data:** 2026-12-31
**Edge Functions publicadas em produção:** `ai-router`, `whatsapp-webhook`

## Novidades

### 1. Descrição Multimodal Real de Vídeos Sociais (Facebook, Instagram, TikTok, YouTube e `.mp4`)
- **`supabase/functions/_shared/video_describe.ts`:**
  - Ampliação da detecção automática no Chat Web e no WhatsApp para reconhecer links de vídeo do **Facebook** (`facebook.com/share/v/...`, `/share/r/...`, `/reel/...`, `/watch...`, `/videos/...`, `fb.watch/...`), **Instagram** (`/reel/...`, `/tv/...`, `/p/...`), **TikTok** (`tiktok.com/@.../video/...`, `vm.tiktok.com/...`), **YouTube** (`youtube.com`, `youtu.be`) e URLs diretas `.mp4/.webm/.mov` — **inclusive quando o usuário envia apenas o link, sem texto adicional**.
  - Extração automática do fluxo **MP4 nativo** (priorizando SD para baixa latência), upload via **Gemini Files API** (`upload/v1beta/files?uploadType=media`), processamento multimodal com `gemini-2.5-flash` (`thinkingBudget: 0` para resposta rápida) e remoção automática do arquivo temporário após a análise.
  - Fallback multimodal inteligente com imagem de capa (`og:image`) + título/legenda (`og:title`/`og:description`) quando o stream MP4 não estiver acessível publicamente.
- **`supabase/functions/ai-router/index.ts`:**
  - Streaming SSE imediato com keepalive a cada 4 s durante a análise de vídeo para evitar timeout de primeiro byte no ESP32-S3 e Cloudflare.
- **Validação ao vivo:** testado via `POST https://192.168.0.15/api/chat` enviando apenas um link `facebook.com/share/v/...`, retornando análise completa de 2 min 10 s (cenas 3D, textos na tela, transcrição das falas com timestamps `MM:SS` e resumo) em 27,5 s.

### 2. Padrões Multiagente 3-Camadas no Harness2 (`supabase/functions/_shared/harness2.ts`)
- Absorção da arquitetura em 3 camadas (*Planner puro / Especialistas em contexto limpo / Roteamento de modelos leve vs. forte*) em `composeTaskHarnessDirective` + novo helper `selectTieredModelHint(interp, prompt)`.
