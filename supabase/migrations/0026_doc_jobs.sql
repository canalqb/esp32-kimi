-- ============================================================================
-- Jobs assincronos de criacao de documentos (Master Rules 9.6).
-- O orquestrador roda em segundo plano no Supabase, salva checkpoints e
-- permite gerar HTML, MD e JSON completos sem depender do timeout do ESP32.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0026_doc_jobs.sql
-- ============================================================================

create table if not exists esp32.doc_jobs (
  id            uuid primary key default gen_random_uuid(),
  device_id     uuid not null references esp32.devices(id) on delete cascade,
  client_id     text not null default 'default',
  kind          text not null default 'post_9_6',
  status        text not null default 'queued',
  stage         text not null default 'queued',
  progress      int  not null default 0,
  prompt        text not null default '',
  model         text not null default '',
  slug          text not null default '',
  anchor        jsonb not null default '{}'::jsonb,
  state         jsonb not null default '{}'::jsonb,
  files         jsonb,
  validation    jsonb,
  result_text   text not null default '',
  error         text not null default '',
  lease_until   timestamptz,
  attempts      int not null default 0,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  finished_at   timestamptz
);

create index if not exists idx_doc_jobs_device
  on esp32.doc_jobs(device_id, created_at desc);

create index if not exists idx_doc_jobs_status
  on esp32.doc_jobs(status, updated_at);

grant all on esp32.doc_jobs to service_role;
revoke all on esp32.doc_jobs from anon, authenticated;

notify pgrst, 'reload schema';
