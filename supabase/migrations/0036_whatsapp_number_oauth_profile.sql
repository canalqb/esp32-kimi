-- 0036_whatsapp_number_oauth_profile.sql
-- Vincula cada numero autorizado do WhatsApp ao seu proprio OAuth (Google Drive) e dados pessoais para chamados.

alter table esp32.whatsapp_allowed_numbers
  add column if not exists linked_oauth_email text not null default '',
  add column if not exists portal_email text not null default '',
  add column if not exists contact_name text not null default '',
  add column if not exists department text not null default '',
  add column if not exists cnpj text not null default '',
  add column if not exists second_contact text not null default '';

create index if not exists idx_whatsapp_allowed_oauth_email
  on esp32.whatsapp_allowed_numbers(device_id, linked_oauth_email)
  where linked_oauth_email <> '';
