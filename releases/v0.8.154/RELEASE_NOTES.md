# Release v0.8.154 — Mensagens Festivas Aleatórias + Imagens Comemorativas no WhatsApp

## Novidades
- **Aleatoriedade real nas mensagens festivas (`holiday_audio.ts`):**
  - Sorteio criptográfico entre 8 estilos festivos distintos (`FESTIVE_RANDOM_STYLES`), sementes únicas por contato, temperatura `1.0` e banco ampliado de fallbacks variados para que cada pessoa receba uma mensagem realmente diferente e espontânea.
- **Criação e envio automático de imagem festiva junto da mensagem (`holiday_audio.ts`, `whatsapp-webhook/index.ts`):**
  - Cria cartões comemorativos (`1:1`) personalizados para a data/região via `generateImage` (com fallback automático para `searchImages` em Pixabay/Unsplash/Wikimedia) e envia via `sendWhatsAppImage` com legenda festiva personalizada junto do áudio emocional masculino.
  - Ativo tanto no agendamento automático `pg_cron` (virada de Ano Novo, Natal e feriados nacionais/estaduais por DDI/DDD) quanto em pedidos festivos diretos no WhatsApp.

## Validação ao vivo
- `whatsapp-config` e `whatsapp-webhook` publicados em produção (`ouwaaeiqemiguqdmwnib`).
- Testado ao vivo em 2 execuções consecutivas validando geração/obtenção de imagem festiva (`image_ok=True`), legenda personalizada, áudio festivo (`audio_ok=True`) e textos completamente diferentes entre execuções.
