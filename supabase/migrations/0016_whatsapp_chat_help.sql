-- ============================================================================
-- WhatsApp: ajuda inicial unica por telefone/grupo autorizado
-- Na primeira conversa de cada telefone autorizado (ou grupo com atividade),
-- o webhook envia uma mensagem explicando como iniciar e fechar a sessao antes
-- de responder ao usuario. Depois disso a ajuda nao e mais enviada.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0016_whatsapp_chat_help.sql
-- ============================================================================

create table if not exists esp32.whatsapp_chat_help (
  id            uuid primary key default gen_random_uuid(),
  device_id     uuid not null references esp32.devices(id) on delete cascade,
  owner_email   text not null,
  chat_type     text not null default 'direct',
  chat_id       text not null,
  phone_e164    text not null default '',
  label         text not null default '',
  help_sent_at  timestamptz not null default now(),
  created_at    timestamptz not null default now(),
  unique (device_id, owner_email, chat_type, chat_id)
);

create index if not exists idx_whatsapp_chat_help_owner
  on esp32.whatsapp_chat_help(device_id, owner_email, chat_type, chat_id);

-- RLS: bloqueia anon/authenticated; apenas service_role (Edge Functions)
alter table esp32.whatsapp_chat_help enable row level security;
revoke all on esp32.whatsapp_chat_help from anon, authenticated;
grant all on esp32.whatsapp_chat_help to service_role;

notify pgrst, 'reload schema';
