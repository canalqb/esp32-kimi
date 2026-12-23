-- ============================================================================
-- Integracao WhatsApp Business Platform (Cloud API — Meta) — Modulo M05 / D03
-- Migracao 0011: configuracao por dispositivo (tokens cifrados em AES-256-GCM),
-- allowlist de numeros autorizados e historico/deduplicacao de mensagens.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0011_whatsapp.sql
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. whatsapp_config - conta conectada na WhatsApp Business Cloud API
--    access_token_enc e app_secret_enc ficam cifrados (enc:wa1:...) e nunca
--    sao retornados em texto puro pelas Edge Functions.
-- ---------------------------------------------------------------------------
create table if not exists esp32.whatsapp_config (
  id                uuid primary key default gen_random_uuid(),
  device_id         uuid not null unique references esp32.devices(id) on delete cascade,
  enabled           boolean not null default false,
  phone_number_id   text not null default '',
  display_phone     text not null default '',
  waba_id           text not null default '',
  access_token_enc  text not null default '',
  access_token_hint text not null default '',
  app_secret_enc    text not null default '',
  app_secret_hint   text not null default '',
  verify_token      text not null default '',
  require_trigger   boolean not null default true,
  triggers          text[] not null default array['Agente', 'CanalQb'],
  reply_model       text not null default '',
  system_prompt     text not null default '',
  graph_version     text not null default 'v21.0',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists idx_whatsapp_config_phone_id
  on esp32.whatsapp_config(phone_number_id)
  where phone_number_id <> '';

-- ---------------------------------------------------------------------------
-- 2. whatsapp_allowed_numbers - allowlist do(s) segundo(s) numero(s) autorizado(s)
--    Qualquer remetente fora desta tabela (ou com is_active = false) e ignorado.
-- ---------------------------------------------------------------------------
create table if not exists esp32.whatsapp_allowed_numbers (
  id              uuid primary key default gen_random_uuid(),
  device_id       uuid not null references esp32.devices(id) on delete cascade,
  phone_e164      text not null,
  label           text not null default '',
  is_active       boolean not null default true,
  drive_client_id text not null default '',
  last_message_at timestamptz,
  message_count   integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (device_id, phone_e164)
);
create index if not exists idx_whatsapp_allowed_device
  on esp32.whatsapp_allowed_numbers(device_id, is_active);

-- ---------------------------------------------------------------------------
-- 3. whatsapp_messages - auditoria, contexto recente e deduplicacao (idempotencia)
-- ---------------------------------------------------------------------------
create table if not exists esp32.whatsapp_messages (
  id               uuid primary key default gen_random_uuid(),
  device_id        uuid not null references esp32.devices(id) on delete cascade,
  wa_message_id    text not null,
  from_phone       text not null,
  body             text not null default '',
  reply            text not null default '',
  status           text not null default 'received',
  model            text not null default '',
  drive_session_id text not null default '',
  error            text not null default '',
  created_at       timestamptz not null default now(),
  unique (device_id, wa_message_id)
);
create index if not exists idx_whatsapp_messages_device_created
  on esp32.whatsapp_messages(device_id, created_at desc);
create index if not exists idx_whatsapp_messages_device_from
  on esp32.whatsapp_messages(device_id, from_phone, created_at desc);

-- ---------------------------------------------------------------------------
-- Triggers de updated_at
-- ---------------------------------------------------------------------------
drop trigger if exists trg_whatsapp_config_updated on esp32.whatsapp_config;
create trigger trg_whatsapp_config_updated
  before update on esp32.whatsapp_config
  for each row execute function esp32.set_updated_at();

drop trigger if exists trg_whatsapp_allowed_updated on esp32.whatsapp_allowed_numbers;
create trigger trg_whatsapp_allowed_updated
  before update on esp32.whatsapp_allowed_numbers
  for each row execute function esp32.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS: bloqueia anon/authenticated; apenas service_role (Edge Functions)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['whatsapp_config','whatsapp_allowed_numbers','whatsapp_messages'] loop
    execute format('alter table esp32.%I enable row level security', t);
    execute format('revoke all on esp32.%I from anon, authenticated', t);
    execute format('grant all on esp32.%I to service_role', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
