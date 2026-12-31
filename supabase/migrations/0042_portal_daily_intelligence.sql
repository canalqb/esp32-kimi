-- 0042_portal_daily_intelligence.sql
-- Inteligencia diaria de acesso aos portais: snapshots diarios por portal/rota,
-- deteccao de mudancas (SHA-256 + diff), resumo estruturado e controle de falhas.

alter table esp32.portal_credentials
  add column if not exists daily_sync_enabled boolean not null default true,
  add column if not exists last_daily_sync_date text not null default '',
  add column if not exists last_daily_summary text not null default '',
  add column if not exists daily_error_streak integer not null default 0;

create table if not exists esp32.portal_daily_snapshots (
  id              uuid primary key default gen_random_uuid(),
  device_id       uuid not null references esp32.devices(id) on delete cascade,
  portal_id       uuid not null references esp32.portal_credentials(id) on delete cascade,
  portal_slug     text not null default '',
  portal_name     text not null default '',
  user_key        text not null default 'default',
  route_path      text not null default '/',
  snapshot_date   text not null,
  content_hash    text not null default '',
  changed         boolean not null default false,
  summary         text not null default '',
  diff_summary    text not null default '',
  extracted_items jsonb not null default '[]'::jsonb,
  status          text not null default 'ok',
  error           text not null default '',
  duration_ms     integer not null default 0,
  checked_at      timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  unique (device_id, portal_id, route_path, snapshot_date)
);

create index if not exists idx_portal_daily_snapshots_dev_date
  on esp32.portal_daily_snapshots(device_id, snapshot_date desc, checked_at desc);

alter table esp32.portal_daily_snapshots enable row level security;
revoke all on esp32.portal_daily_snapshots from anon, authenticated;
grant all on table esp32.portal_daily_snapshots to service_role;

notify pgrst, 'reload schema';
