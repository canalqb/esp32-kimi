-- ============================================================================
-- Motor de Inteligencia Vocal (Emotional Voice Engine) — por usuario
-- Configuracao principal fica no Google Drive do usuario
-- (CanalQb_AI/config/config_voz.json, tokens cifrados AES-256-GCM);
-- estas tabelas mantem indice operacional e estado emocional das conversas.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0022_voice_engine.sql
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. voice_provider_configs - provedores de voz/musica por usuario
--    encrypted_token usa o mesmo formato enc:v1:... de _shared/secrets.ts
-- ---------------------------------------------------------------------------
create table if not exists esp32.voice_provider_configs (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references esp32.devices(id) on delete cascade,
  client_id         text not null default 'default',
  provider          text not null,
  category          text not null default 'tts_conventional',
  adapter           text not null default 'none',
  encrypted_token   text not null default '',
  token_hint        text not null default '',
  endpoint          text not null default '',
  model             text not null default '',
  configuration     jsonb not null default '{}'::jsonb,
  enabled           boolean not null default false,
  priority          integer not null default 100,
  last_test_status  text not null default '',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (user_id, client_id, provider)
);
create index if not exists idx_voice_provider_configs_user
  on esp32.voice_provider_configs(user_id, client_id, enabled);

-- ---------------------------------------------------------------------------
-- 2. voice_settings - configuracoes do motor emocional por usuario
-- ---------------------------------------------------------------------------
create table if not exists esp32.voice_settings (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references esp32.devices(id) on delete cascade,
  client_id   text not null default 'default',
  settings    jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (user_id, client_id)
);

-- ---------------------------------------------------------------------------
-- 3. Continuidade emocional por sessao de WhatsApp
-- ---------------------------------------------------------------------------
alter table esp32.whatsapp_sessions
  add column if not exists voice_state jsonb;

grant all on esp32.voice_provider_configs to service_role;
grant all on esp32.voice_settings to service_role;

notify pgrst, 'reload schema';
