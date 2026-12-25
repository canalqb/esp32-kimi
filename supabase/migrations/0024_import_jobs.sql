-- ============================================================================
-- Jobs assincronos de importacao (ex.: projeto Base44) para nao estourar o
-- timeout de 65 s do ESP32. O painel inicia o job e consulta o status.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0024_import_jobs.sql
-- ============================================================================

create table if not exists esp32.import_jobs (
  id          uuid primary key default gen_random_uuid(),
  device_id   uuid not null references esp32.devices(id) on delete cascade,
  client_id   text not null default 'default',
  kind        text not null default 'base44',
  status      text not null default 'running',
  result      jsonb,
  error       text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_import_jobs_device
  on esp32.import_jobs(device_id, created_at desc);

grant all on esp32.import_jobs to service_role;

notify pgrst, 'reload schema';
