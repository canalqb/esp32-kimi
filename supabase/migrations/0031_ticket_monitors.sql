-- 0031_ticket_monitors.sql
-- Monitoramento diario por numero de serie e conversas persistentes de chamados (portais de suporte).
-- Regra de negocio: chamados encerrados NUNCA sao removidos automaticamente;
-- apenas por solicitacao explicita do usuario.

create table if not exists esp32.ticket_monitors (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  user_key text not null default 'default',
  monitor_key text not null,
  serial text not null default '',
  incident_number text not null default '',
  portal_ticket_id text not null default '',
  portal_slug text not null default 'support_portal',
  model_location text not null default '',
  problem text not null default '',
  solution text not null default '',
  requester text not null default '',
  status text not null default 'Aberto',
  opened_at text not null default '',
  closed_at text not null default '',
  summary_text text not null default '',
  timeline_json jsonb not null default '[]'::jsonb,
  raw_snapshot jsonb not null default '{}'::jsonb,
  has_unread boolean not null default false,
  last_checked_at timestamptz,
  last_checked_date text not null default '',
  last_error text not null default '',
  last_update_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (device_id, user_key, monitor_key)
);

create index if not exists idx_ticket_monitors_user_upd
  on esp32.ticket_monitors (device_id, user_key, last_update_at desc);

create index if not exists idx_ticket_monitors_serial
  on esp32.ticket_monitors (device_id, user_key, serial);

create table if not exists esp32.ticket_monitor_events (
  id uuid primary key default gen_random_uuid(),
  monitor_id uuid not null references esp32.ticket_monitors(id) on delete cascade,
  device_id text not null,
  event_hash text not null,
  event_type text not null default 'update',
  prev_status text not null default '',
  new_status text not null default '',
  title text not null default '',
  content text not null default '',
  event_at text not null default '',
  created_at timestamptz not null default now(),
  unique (monitor_id, event_hash)
);

create index if not exists idx_ticket_monitor_events_mon
  on esp32.ticket_monitor_events (monitor_id, created_at asc);

create table if not exists esp32.ticket_serial_watches (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  user_key text not null default 'default',
  serial text not null,
  portal_slug text not null default 'support_portal',
  active boolean not null default true,
  last_checked_at timestamptz,
  last_checked_date text not null default '',
  last_result text not null default '',
  last_error text not null default '',
  retry_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (device_id, user_key, serial)
);

create index if not exists idx_ticket_serial_watches_due
  on esp32.ticket_serial_watches (device_id, user_key, active, last_checked_date);

alter table esp32.ticket_monitors enable row level security;
alter table esp32.ticket_monitor_events enable row level security;
alter table esp32.ticket_serial_watches enable row level security;

grant all on table esp32.ticket_monitors to service_role;
grant all on table esp32.ticket_monitor_events to service_role;
grant all on table esp32.ticket_serial_watches to service_role;
