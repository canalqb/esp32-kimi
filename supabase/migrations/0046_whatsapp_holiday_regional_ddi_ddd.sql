-- 0046_whatsapp_holiday_regional_ddi_ddd.sql
-- Adiciona identificacao de DDI, DDD, UF/regiao, escopo do feriado (national/state/regional)
-- e tema festivo de audio na tabela de entregas comemorativas do WhatsApp.

alter table esp32.whatsapp_holiday_deliveries
  add column if not exists ddi text not null default '',
  add column if not exists ddd text not null default '',
  add column if not exists region_uf text not null default '',
  add column if not exists region_label text not null default '',
  add column if not exists holiday_scope text not null default 'national',
  add column if not exists festive_theme text not null default 'celebracao';
