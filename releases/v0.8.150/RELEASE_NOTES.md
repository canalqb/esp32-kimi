# Release v0.8.150 — Mensagens de Áudio Individuais em Datas Comemorativas no WhatsApp (Voz Masculina Emocional + `pg_cron`)

**Data:** 2026-12-31
**Migração aplicada:** `0045_whatsapp_holiday_audio_cron.sql`
**Edge Function publicada em produção:** `whatsapp-config`

## Novidades
- **Calendário automático de datas comemorativas (`supabase/functions/_shared/holiday_audio.ts`):**
  - Cobre **Ano Novo (`01/01` às `00:00 BRT`)**, **Natal (`25/12` às `00:00 BRT`)**, Dia da Mulher (`08/03`), Páscoa (móvel), Dia do Trabalhador (`01/05`), Dia das Mães (2º domingo de maio), Dia dos Namorados (`12/06`), Dia dos Pais (2º domingo de agosto), Independência (`07/09`) e Dia das Crianças (`12/10`) às `09:00 BRT`.
  - **Personalização individual:** gera via Gemini (`gemini-2.5-flash`) uma mensagem única, calorosa, positiva e emocionante chamando cada contato ativo (`esp32.whatsapp_allowed_numbers WHERE is_active = true`) pelo próprio nome.
  - **Áudio de voz nativo com emoção (voz masculina):** sintetiza áudio **OGG/Opus** via `/functions/v1/tts` usando a voz masculina configurada na conta (`reply_voice`, padrão `Puck`, com `style: 'warm'`, `intensity: 85`, `effects.breathing/laugh: true`) e envia como mensagem de voz nativa (`sendWhatsAppAudio`), com fallback automático para texto em caso de indisponibilidade.
- **Agendamento 24/7 no servidor (`supabase/migrations/0045_whatsapp_holiday_audio_cron.sql`):**
  - Tabelas `esp32.whatsapp_holiday_deliveries` (idempotência `UNIQUE (device_id, owner_email, phone_e164, holiday_key, holiday_year)`) e `esp32.whatsapp_holiday_cron_runs` (auditoria).
  - Job `pg_cron` **`whatsapp_holiday_audio_hourly`** (`0 * * * *` UTC) acionando `whatsapp-config` via `pg_net` autenticado por `x-cron-token` interno — dispara pontualmente à **00:00 BRT de 01/01/2027** (e nas demais datas comemorativas), sem depender de navegador aberto.
- **Novas actions em `whatsapp-config`:** `cron_holiday_audio_check`, `holiday_audio_status` e `test_holiday_audio` (com suporte a `send_now: false` para validação dry-run da síntese de áudio real).
