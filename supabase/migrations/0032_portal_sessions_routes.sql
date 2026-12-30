-- ============================================================================
-- Cache cifrado de sessoes de portais (JWT, SSO, OAuth 2.0, OIDC, JSESSIONID,
-- cookies) e registro persistente de caminhos/rotas aprendidas por portal.
-- Migracao 0032: tabelas no schema `esp32`, protegidas por RLS (service_role).
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0032_portal_sessions_routes.sql
-- ============================================================================

create table if not exists esp32.portal_sessions (
  id                 uuid primary key default gen_random_uuid(),
  device_id          uuid not null references esp32.devices(id) on delete cascade,
  portal_id          uuid not null references esp32.portal_credentials(id) on delete cascade,
  user_key           text not null default 'default',
  auth_types         text[] not null default array[]::text[],
  session_ciphertext text not null default '',
  session_iv         text not null default '',
  expires_at         timestamptz,
  last_used_at       timestamptz not null default now(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (device_id, portal_id, user_key)
);
create index if not exists idx_portal_sessions_portal
  on esp32.portal_sessions(device_id, portal_id, user_key);

create table if not exists esp32.portal_routes (
  id            uuid primary key default gen_random_uuid(),
  device_id     uuid not null references esp32.devices(id) on delete cascade,
  portal_id     uuid not null references esp32.portal_credentials(id) on delete cascade,
  label         text not null,
  path          text not null,
  method        text not null default 'GET',
  elements_json jsonb not null default '[]'::jsonb,
  notes         text not null default '',
  created_by    text not null default '',
  use_count     integer not null default 0,
  last_used_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (device_id, portal_id, path)
);
create index if not exists idx_portal_routes_portal
  on esp32.portal_routes(device_id, portal_id, use_count desc);

drop trigger if exists trg_portal_sessions_updated on esp32.portal_sessions;
create trigger trg_portal_sessions_updated
  before update on esp32.portal_sessions
  for each row execute function esp32.set_updated_at();

drop trigger if exists trg_portal_routes_updated on esp32.portal_routes;
create trigger trg_portal_routes_updated
  before update on esp32.portal_routes
  for each row execute function esp32.set_updated_at();

do $$
declare t text;
begin
  foreach t in array array['portal_sessions','portal_routes'] loop
    execute format('alter table esp32.%I enable row level security', t);
    execute format('revoke all on esp32.%I from anon, authenticated', t);
    execute format('grant all on esp32.%I to service_role', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
