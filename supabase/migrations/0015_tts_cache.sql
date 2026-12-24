-- ============================================================================
-- Cache de sintese de voz (TTS) para o app e WhatsApp
-- Evita gastar a cota gratuita do Gemini TTS (10 req/dia) com textos repetidos.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0015_tts_cache.sql
-- ============================================================================

create table if not exists esp32.tts_cache (
  cache_key    text primary key,
  voice        text not null default '',
  provider     text not null default '',
  mime         text not null default 'audio/mpeg',
  audio_b64    text not null,
  chars        integer not null default 0,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);

create index if not exists idx_tts_cache_created
  on esp32.tts_cache(created_at desc);

-- RLS: bloqueia anon/authenticated; apenas service_role (Edge Functions)
alter table esp32.tts_cache enable row level security;
revoke all on esp32.tts_cache from anon, authenticated;
grant all on esp32.tts_cache to service_role;

notify pgrst, 'reload schema';
