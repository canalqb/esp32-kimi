-- ============================================================================
-- Sessoes de conversa do WhatsApp (por telefone) — M05 / D03
-- Cada numero autorizado tem sessoes de conversa (status active/closed).
-- A sessao e aberta automaticamente na primeira mensagem e fechada quando o
-- usuario envia um comando de fechamento pelo WhatsApp (ex.: "fechar",
-- "encerrar sessao", "sair", "fim"). As mensagens ficam vinculadas a sessao
-- (session_id) e o contexto da IA considera apenas a sessao ativa.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0012_whatsapp_sessions.sql
-- ============================================================================

create table if not exists esp32.whatsapp_sessions (
  id               uuid primary key default gen_random_uuid(),
  device_id        uuid not null references esp32.devices(id) on delete cascade,
  owner_email      text not null,
  phone_e164       text not null,
  status           text not null default 'active',
  title            text not null default '',
  message_count    integer not null default 0,
  started_at       timestamptz not null default now(),
  last_message_at  timestamptz,
  closed_at        timestamptz,
  closed_by        text not null default '',
  drive_file_id    text not null default '',
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Apenas uma sessao ativa por (device, owner, telefone)
create unique index if not exists idx_whatsapp_sessions_one_active
  on esp32.whatsapp_sessions(device_id, owner_email, phone_e164)
  where status = 'active';

create index if not exists idx_whatsapp_sessions_owner_phone
  on esp32.whatsapp_sessions(device_id, owner_email, phone_e164, created_at desc);

alter table esp32.whatsapp_messages
  add column if not exists session_id uuid references esp32.whatsapp_sessions(id) on delete set null;

create index if not exists idx_whatsapp_messages_session
  on esp32.whatsapp_messages(session_id, created_at);

drop trigger if exists trg_whatsapp_sessions_updated on esp32.whatsapp_sessions;
create trigger trg_whatsapp_sessions_updated
  before update on esp32.whatsapp_sessions
  for each row execute function esp32.set_updated_at();

-- RLS: bloqueia anon/authenticated; apenas service_role (Edge Functions)
alter table esp32.whatsapp_sessions enable row level security;
revoke all on esp32.whatsapp_sessions from anon, authenticated;
grant all on esp32.whatsapp_sessions to service_role;

notify pgrst, 'reload schema';
