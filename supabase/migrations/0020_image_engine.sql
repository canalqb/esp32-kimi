-- ============================================================================
-- Motor central de imagens (pesquisa, geracao e midia) — por usuario
-- Configuracao principal fica no Google Drive do usuario
-- (CanalQb_AI/config/config_imagens.json, tokens cifrados AES-256-GCM);
-- estas tabelas mantem indice operacional e historico de midias.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0020_image_engine.sql
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. image_provider_configs - fornecedores de pesquisa/geracao por usuario
--    encrypted_token usa o mesmo formato enc:v1:... de _shared/secrets.ts
-- ---------------------------------------------------------------------------
create table if not exists esp32.image_provider_configs (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references esp32.devices(id) on delete cascade,
  client_id         text not null default 'default',
  provider          text not null,
  provider_type     text not null default 'search',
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
create index if not exists idx_image_provider_configs_user
  on esp32.image_provider_configs(user_id, client_id, enabled);

-- ---------------------------------------------------------------------------
-- 2. media_files - controle de imagens recebidas, pesquisadas ou geradas
-- ---------------------------------------------------------------------------
create table if not exists esp32.media_files (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references esp32.devices(id) on delete cascade,
  client_id            text not null default 'default',
  conversation_id      text not null default '',
  message_id           text not null default '',
  media_type           text not null default 'image',
  mime_type            text not null default '',
  original_filename    text not null default '',
  storage_path         text not null default '',
  drive_file_id        text not null default '',
  source_url           text not null default '',
  source_provider      text not null default '',
  license              text not null default '',
  attribution          text not null default '',
  generation_provider  text not null default '',
  generation_model     text not null default '',
  file_size            bigint not null default 0,
  status               text not null default 'ready',
  created_at           timestamptz not null default now()
);
create index if not exists idx_media_files_user
  on esp32.media_files(user_id, client_id, created_at desc);
create index if not exists idx_media_files_drive
  on esp32.media_files(drive_file_id);

grant all on esp32.image_provider_configs to service_role;
grant all on esp32.media_files to service_role;

notify pgrst, 'reload schema';
