-- ============================================================================
-- Integracao WhatsApp Business Platform (Cloud API — Meta) — Modulo M05 / D03
-- Multiusuario isolado por conta Google Drive (owner_email — regra R03).
-- Cada usuario salva sua configuracao cifrada no proprio Google Drive
-- (CanalQb_AI/config/config_whatsapp.json); estas tabelas funcionam como indice
-- operacional para o webhook da Meta rotear phone_number_id -> dono correto.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0011_whatsapp.sql
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. whatsapp_config - uma configuracao por (device_id, owner_email)
--    access_token_enc e app_secret_enc ficam cifrados (enc:wa1:...) e nunca
--    sao retornados em texto puro. phone_number_id e unico quando preenchido
--    para impedir que duas contas disputem o mesmo numero da Meta.
-- ---------------------------------------------------------------------------
create table if not exists esp32.whatsapp_config (
  id                uuid primary key default gen_random_uuid(),
  device_id         uuid not null references esp32.devices(id) on delete cascade,
  owner_email       text not null,
  drive_client_id   text not null default '',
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
  drive_file_id     text not null default '',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (device_id, owner_email)
);
create unique index if not exists idx_whatsapp_config_phone_unique
  on esp32.whatsapp_config(phone_number_id)
  where phone_number_id <> '';
create index if not exists idx_whatsapp_config_owner
  on esp32.whatsapp_config(device_id, owner_email);

-- ---------------------------------------------------------------------------
-- 2. whatsapp_allowed_numbers - allowlist do(s) segundo(s) numero(s) por dono
--    Isolado por (device_id, owner_email). Remetentes fora da lista sao ignorados.
-- ---------------------------------------------------------------------------
create table if not exists esp32.whatsapp_allowed_numbers (
  id              uuid primary key default gen_random_uuid(),
  device_id       uuid not null references esp32.devices(id) on delete cascade,
  owner_email     text not null,
  phone_e164      text not null,
  label           text not null default '',
  is_active       boolean not null default true,
  drive_client_id text not null default '',
  last_message_at timestamptz,
  message_count   integer not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (device_id, owner_email, phone_e164)
);
create index if not exists idx_whatsapp_allowed_owner
  on esp32.whatsapp_allowed_numbers(device_id, owner_email, is_active);

-- ---------------------------------------------------------------------------
-- 3. whatsapp_messages - auditoria, contexto recente e idempotencia por dono
-- ---------------------------------------------------------------------------
create table if not exists esp32.whatsapp_messages (
  id               uuid primary key default gen_random_uuid(),
  device_id        uuid not null references esp32.devices(id) on delete cascade,
  owner_email      text not null,
  wa_message_id    text not null,
  from_phone       text not null,
  body             text not null default '',
  reply            text not null default '',
  status           text not null default 'received',
  model            text not null default '',
  drive_session_id text not null default '',
  error            text not null default '',
  created_at       timestamptz not null default now(),
  unique (device_id, owner_email, wa_message_id)
);
create index if not exists idx_whatsapp_messages_owner_created
  on esp32.whatsapp_messages(device_id, owner_email, created_at desc);
create index if not exists idx_whatsapp_messages_owner_from
  on esp32.whatsapp_messages(device_id, owner_email, from_phone, created_at desc);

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
