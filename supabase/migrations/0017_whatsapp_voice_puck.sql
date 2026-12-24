-- Define Puck (Masculina natural e animada) como voz padrao das respostas em audio do WhatsApp.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0017_whatsapp_voice_puck.sql

alter table esp32.whatsapp_config
  alter column reply_voice set default 'Puck';

update esp32.whatsapp_config
   set reply_voice = 'Puck'
 where reply_voice is null or trim(reply_voice) = '' or reply_voice = 'Aoede';
