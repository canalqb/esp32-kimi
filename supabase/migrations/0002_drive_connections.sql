-- Conexao OAuth do Google Drive por dispositivo ESP32.
-- O refresh_token fica somente no banco (service role / Edge Functions); nunca vai para o firmware.

create table if not exists esp32.drive_oauth_states (
  state text primary key,
  device_id uuid not null references esp32.devices(id) on delete cascade,
  expires_at timestamptz not null,
  used boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists esp32.drive_connections (
  device_id uuid primary key references esp32.devices(id) on delete cascade,
  account_email text,
  folder_id text,
  scope text not null default 'https://www.googleapis.com/auth/drive.file',
  refresh_token text,
  access_token text,
  access_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table esp32.drive_oauth_states enable row level security;
alter table esp32.drive_connections enable row level security;

grant all on esp32.drive_oauth_states to service_role;
grant all on esp32.drive_connections to service_role;
notify pgrst, 'reload schema';
