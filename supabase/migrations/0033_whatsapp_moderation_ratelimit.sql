-- 0033_whatsapp_moderation_ratelimit.sql
-- Suporte a bloqueio/banimento de contatos do WhatsApp e punicao automatica (15 min) por flood (10 msgs em 1 min).

alter table esp32.whatsapp_allowed_numbers
  add column if not exists access_status text not null default 'allowed',
  add column if not exists cooldown_until timestamptz,
  add column if not exists cooldown_notified_at timestamptz,
  add column if not exists ban_reason text not null default '';

update esp32.whatsapp_allowed_numbers
  set access_status = case when is_active then 'allowed' else 'blocked' end
  where access_status is null or access_status = '';

create index if not exists idx_whatsapp_allowed_status
  on esp32.whatsapp_allowed_numbers(device_id, owner_email, access_status);
