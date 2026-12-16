-- ============================================================================
-- Inteligencia CanalQb - Firmware ESP32 + Plataforma de IA
-- Migracao 0001: esquema dedicado `esp32` no projeto Supabase (canalqb/hunter)
-- Todas as tabelas ficam isoladas no schema `esp32` para nao misturar com as
-- tabelas existentes do projeto (public: backlinks, procurarem, etc.).
-- ============================================================================

create schema if not exists esp32;

grant usage on schema esp32 to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Funcao de atualizacao de updated_at
-- ---------------------------------------------------------------------------
create or replace function esp32.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 1. devices - dispositivos ESP32 cadastrados
-- ---------------------------------------------------------------------------
create table if not exists esp32.devices (
  id               uuid primary key default gen_random_uuid(),
  device_uid       text not null unique,              -- ex.: esp32-64e833726dc0
  mac              text,
  model            text default 'ESP32-S3',
  firmware_version text,
  hardware_info    jsonb default '{}'::jsonb,
  status           text not null default 'offline' check (status in ('online','offline','configuring','blocked')),
  last_seen        timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists idx_esp32_devices_status on esp32.devices(status);

-- ---------------------------------------------------------------------------
-- 2. device_configs - configuracoes entregues ao dispositivo (versao + hash)
-- ---------------------------------------------------------------------------
create table if not exists esp32.device_configs (
  id           uuid primary key default gen_random_uuid(),
  device_id    uuid not null references esp32.devices(id) on delete cascade,
  config_key   text not null,
  config_value jsonb not null default '{}'::jsonb,
  version      integer not null default 1,
  updated_at   timestamptz not null default now(),
  unique (device_id, config_key)
);

-- ---------------------------------------------------------------------------
-- 3. wifi_profiles - redes Wi-Fi conhecidas (metadados; a senha fica no ESP32)
-- ---------------------------------------------------------------------------
create table if not exists esp32.wifi_profiles (
  id                uuid primary key default gen_random_uuid(),
  device_id         uuid not null references esp32.devices(id) on delete cascade,
  ssid              text not null,
  security          text not null default 'auto',
  hidden            boolean not null default false,
  priority          integer not null default 10,
  last_connected_at timestamptz,
  created_at        timestamptz not null default now(),
  unique (device_id, ssid)
);

-- ---------------------------------------------------------------------------
-- 4. ai_providers - provedores de IA (NVIDIA NIM, Ollama, Gemini, OpenRouter...)
-- ---------------------------------------------------------------------------
create table if not exists esp32.ai_providers (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique,
  name       text not null,
  base_url   text not null,
  auth_type  text not null default 'bearer' check (auth_type in ('bearer','api-key','none','oauth')),
  is_active  boolean not null default true,
  notes      text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 5. ai_models - catalogo de modelos (NVIDIA Free Endpoint e demais)
-- ---------------------------------------------------------------------------
create table if not exists esp32.ai_models (
  id              uuid primary key default gen_random_uuid(),
  provider_id     uuid not null references esp32.ai_providers(id) on delete cascade,
  model_id        text not null,                     -- ex.: meta/llama-3.3-70b-instruct
  name            text,
  context_window  integer,
  max_output      integer,
  capabilities    jsonb not null default '{}'::jsonb,
  source          text not null default 'manual' check (source in ('manual','nvidia_sync','personal','local')),
  is_free         boolean not null default false,
  status          text not null default 'active' check (status in ('active','removed','beta','deprecated')),
  first_seen_at   timestamptz not null default now(),
  last_seen_at    timestamptz not null default now(),
  removed_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (provider_id, model_id)
);
create index if not exists idx_esp32_ai_models_status on esp32.ai_models(status);
create index if not exists idx_esp32_ai_models_source on esp32.ai_models(source);

-- ---------------------------------------------------------------------------
-- 6. model_parameters - parametros de inferencia por modelo
-- ---------------------------------------------------------------------------
create table if not exists esp32.model_parameters (
  id             uuid primary key default gen_random_uuid(),
  model_id       uuid not null references esp32.ai_models(id) on delete cascade,
  param_name     text not null,
  param_type     text not null default 'number' check (param_type in ('number','integer','string','boolean','enum')),
  default_value  jsonb,
  allowed_values jsonb,
  description    text,
  unique (model_id, param_name)
);

-- ---------------------------------------------------------------------------
-- 7. user_model_credentials - cofre de credenciais dos usuarios (nunca sai do backend)
-- ---------------------------------------------------------------------------
create table if not exists esp32.user_model_credentials (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null,
  provider_id   uuid not null references esp32.ai_providers(id) on delete cascade,
  encrypted_key text not null,                       -- guardar criptografado (ex.: Vault/pgsodium)
  key_hint      text,                                -- ex.: "nvapi-...43F9"
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (user_id, provider_id)
);

-- ---------------------------------------------------------------------------
-- 8. agent_configs - agentes (Kimi K3, OpenCode, Hermes...) por dispositivo
-- ---------------------------------------------------------------------------
create table if not exists esp32.agent_configs (
  id         uuid primary key default gen_random_uuid(),
  device_id  uuid not null references esp32.devices(id) on delete cascade,
  agent_name text not null,
  agent_type text not null check (agent_type in ('kimi_k3','opencode','hermes','custom')),
  config     jsonb not null default '{}'::jsonb,
  enabled    boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (device_id, agent_name)
);

-- ---------------------------------------------------------------------------
-- 9. model_sync_history - historico das sincronizacoes do catalogo (12h)
-- ---------------------------------------------------------------------------
create table if not exists esp32.model_sync_history (
  id              uuid primary key default gen_random_uuid(),
  provider_id     uuid references esp32.ai_providers(id) on delete set null,
  started_at      timestamptz not null default now(),
  finished_at     timestamptz,
  status          text not null default 'running' check (status in ('running','success','error')),
  models_added    integer not null default 0,
  models_removed  integer not null default 0,
  models_changed  integer not null default 0,
  details         jsonb not null default '{}'::jsonb,
  error_message   text
);
create index if not exists idx_esp32_sync_started on esp32.model_sync_history(started_at desc);

-- ---------------------------------------------------------------------------
-- 10. device_logs - logs enviados pelo dispositivo
-- ---------------------------------------------------------------------------
create table if not exists esp32.device_logs (
  id         bigserial primary key,
  device_id  uuid not null references esp32.devices(id) on delete cascade,
  level      text not null default 'info' check (level in ('debug','info','warn','error')),
  message    text not null,
  metadata   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists idx_esp32_device_logs_device on esp32.device_logs(device_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 11. device_commands - comandos pendentes/enviados ao dispositivo
-- ---------------------------------------------------------------------------
create table if not exists esp32.device_commands (
  id           uuid primary key default gen_random_uuid(),
  device_id    uuid not null references esp32.devices(id) on delete cascade,
  command_type text not null,
  payload      jsonb not null default '{}'::jsonb,
  status       text not null default 'pending' check (status in ('pending','sent','executed','failed','expired')),
  result       jsonb,
  created_at   timestamptz not null default now(),
  executed_at  timestamptz
);
create index if not exists idx_esp32_commands_device on esp32.device_commands(device_id, status);

-- ---------------------------------------------------------------------------
-- 12. device_sessions - sessoes/tokens de dispositivo
-- ---------------------------------------------------------------------------
create table if not exists esp32.device_sessions (
  id           uuid primary key default gen_random_uuid(),
  device_id    uuid not null references esp32.devices(id) on delete cascade,
  token_hash   text not null unique,
  ip_address   text,
  user_agent   text,
  revoked      boolean not null default false,
  expires_at   timestamptz not null,
  last_used_at timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists idx_esp32_sessions_device on esp32.device_sessions(device_id);

-- ---------------------------------------------------------------------------
-- Triggers de updated_at
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['devices','device_configs','ai_providers','ai_models','user_model_credentials','agent_configs'] loop
    execute format('drop trigger if exists trg_%s_updated on esp32.%I', t, t);
    execute format('create trigger trg_%s_updated before update on esp32.%I for each row execute function esp32.set_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- RLS: bloqueia acesso direto por anon/authenticated; apenas service_role
-- (usado pelas Edge Functions) acessa as tabelas.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['devices','device_configs','wifi_profiles','ai_providers','ai_models','model_parameters',
                           'user_model_credentials','agent_configs','model_sync_history','device_logs',
                           'device_commands','device_sessions'] loop
    execute format('alter table esp32.%I enable row level security', t);
    execute format('revoke all on esp32.%I from anon, authenticated', t);
    execute format('grant all on esp32.%I to service_role', t);
  end loop;
end $$;

grant usage, select on all sequences in schema esp32 to service_role;

-- ---------------------------------------------------------------------------
-- Dados iniciais: provedores conhecidos
-- ---------------------------------------------------------------------------
insert into esp32.ai_providers (slug, name, base_url, auth_type, notes) values
  ('nvidia_nim',  'NVIDIA NIM',            'https://integrate.api.nvidia.com/v1',                'bearer',  'Catalogo Free Endpoint sincronizado a cada 12h'),
  ('ollama_cloud','Ollama Cloud',          'https://ollama.com/v1',                              'bearer',  'Modelos na nuvem da Ollama'),
  ('ollama_local','Ollama Local (LAN)',    'http://localhost:11434/v1',                          'none',    'Modelos pessoais/offline na rede local'),
  ('gemini',      'Google Gemini',         'https://generativelanguage.googleapis.com/v1beta/openai/', 'api-key', 'Chave do Google AI Studio'),
  ('openrouter',  'OpenRouter',            'https://openrouter.ai/api/v1',                       'bearer',  'Agregador de modelos'),
  ('tokenrouter', 'TokenRouter',           'https://api.tokenrouter.com/v1',                     'bearer',  'Roteador de tokens'),
  ('deepinfra',   'DeepInfra',             'https://api.deepinfra.com/v1/openai',                'bearer',  'Inferencia gerenciada')
on conflict (slug) do nothing;
