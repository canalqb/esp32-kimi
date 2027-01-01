# Release v0.8.151 — Identificação de DDI/DDD, Feriados Estaduais (27 UFs) e Áudios Festivos no Tema de WhatsApp

## Principais novidades
- **Identificação automática de DDI e DDD (`supabase/functions/_shared/phone_region.ts`):**
  - Detecta DDI, DDD, UF, estado, região e fuso horário local de cada contato do WhatsApp (`67` DDDs brasileiros + principais DDIs internacionais).
  - Respeita o relógio local de cada região para disparar comemorações no horário certo (ex.: virada do Ano Novo à `00:00` local de cada fuso).
- **Calendário completo de feriados estaduais das 27 UFs + nacionais:**
  - Inclui 45 feriados estaduais oficiais distribuídos pelas 27 UFs do Brasil além de todas as datas nacionais (fixas e móveis).
- **Tema de áudio festivo de WhatsApp (`festive_audio.ts`, `tts`, `holiday_audio.ts`, `whatsapp-webhook`):**
  - Vinheta musical festiva de abertura e encerramento em PCM 24 kHz mixada à voz masculina emocional (`Puck` ou voz masculina configurada) com motivos por tema (`ano_novo`, `natal`, `estadual`, `junino`, `carnaval`, `pascoa`, `celebracao`).
  - Busca automática de inspirações de mensagens de áudio festivas para WhatsApp (`searchFestiveWhatsappAudioInspiration`) e disparo paralelo em lotes de 4 contatos no `pg_cron`.
  - No atendimento do `whatsapp-webhook`, identifica o DDI/DDD em todas as mensagens, celebra automaticamente feriados estaduais/nacionais da região do contato e gera áudios festivos sob demanda.

## Validação em produção
- Migração `0046_whatsapp_holiday_regional_ddi_ddd.sql` aplicada em produção.
- Edge Functions `tts`, `whatsapp-config` e `whatsapp-webhook` publicadas em produção.
- Testado ao vivo: detecção automática de DDI/DDD (`+55` / `DDD 11` → `SP`), feriado estadual automático (`sp_revolucao_1932`, `09/07`), Ano Novo 2027 individual e lote paralelo completo de todos os contatos ativos (`100%` áudios únicos em `35,8 s`).
