-- ============================================================================
-- Player/Streams (Edge Player + ESP32): streams de portal, internet, link
-- direto ou arquivo importado.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0028_media_streams.sql
-- ============================================================================

create schema if not exists esp32;

create table if not exists esp32.media_streams (
  id          text primary key,
  device_id   text not null,
  title       text default '',
  source_type text default 'url',
  url         text default '',
  portal_id   text default '',
  mime        text default '',
  size        bigint default 0,
  metadata    jsonb default '{}'::jsonb,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

create index if not exists idx_media_streams_device
  on esp32.media_streams(device_id, created_at desc);

alter table esp32.media_streams enable row level security;

grant all on esp32.media_streams to service_role;
revoke all on esp32.media_streams from anon, authenticated;

notify pgrst, 'reload schema';
