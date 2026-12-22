-- ============================================================================
-- Portais e credenciais compartilhadas (admin configura; todos usam)
-- Migracao 0010: tabela no schema `esp32` com senha criptografada em AES-GCM
-- pela Edge Function `portal-credentials`. Nenhuma senha e gravada aqui.
-- Aplicar somente com autorizacao (supabase db push / SQL editor).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. portal_credentials - portais cadastrados pelo administrador
--    A senha fica em password_ciphertext/password_iv (AES-GCM, base64) e
--    nunca e retornada pelas Edge Functions. password_hint e apenas mascara.
-- ---------------------------------------------------------------------------
create table if not exists esp32.portal_credentials (
  id                  uuid primary key default gen_random_uuid(),
  device_id           uuid not null references esp32.devices(id) on delete cascade,
  name                text not null,
  slug                text not null,
  url                 text not null,
  username            text not null default '',
  password_ciphertext text not null default '',
  password_iv         text not null default '',
  password_hint       text not null default '',
  kind                text not null default 'auto',
  allow_self_signed   boolean not null default false,
  is_active           boolean not null default true,
  shared              boolean not null default true,
  created_by          text not null default '',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (device_id, slug)
);
create index if not exists idx_portal_credentials_device
  on esp32.portal_credentials(device_id, is_active);

-- ---------------------------------------------------------------------------
-- 2. portal_access_logs - auditoria de acessos (sem senha)
-- ---------------------------------------------------------------------------
create table if not exists esp32.portal_access_logs (
  id          uuid primary key default gen_random_uuid(),
  device_id   uuid not null references esp32.devices(id) on delete cascade,
  portal_id   uuid references esp32.portal_credentials(id) on delete set null,
  action      text not null default '',
  ok          boolean not null default false,
  status_code integer not null default 0,
  error       text not null default '',
  client_id   text not null default '',
  created_at  timestamptz not null default now()
);
create index if not exists idx_portal_access_logs_device
  on esp32.portal_access_logs(device_id, created_at desc);
create index if not exists idx_portal_access_logs_portal
  on esp32.portal_access_logs(portal_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Trigger de updated_at
-- ---------------------------------------------------------------------------
drop trigger if exists trg_portal_credentials_updated on esp32.portal_credentials;
create trigger trg_portal_credentials_updated
  before update on esp32.portal_credentials
  for each row execute function esp32.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS: bloqueia anon/authenticated; apenas service_role (Edge Functions)
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['portal_credentials','portal_access_logs'] loop
    execute format('alter table esp32.%I enable row level security', t);
    execute format('revoke all on esp32.%I from anon, authenticated', t);
    execute format('grant all on esp32.%I to service_role', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
