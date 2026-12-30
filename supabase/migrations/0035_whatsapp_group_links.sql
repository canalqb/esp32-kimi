-- 0035_whatsapp_group_links.sql
-- Permite cadastrar e tentar entrar em grupos do WhatsApp via link de convite (chat.whatsapp.com/...).

alter table esp32.whatsapp_config
  add column if not exists allow_group_join_links boolean not null default true;

create table if not exists esp32.whatsapp_group_links (
  id           uuid primary key default gen_random_uuid(),
  device_id    uuid not null references esp32.devices(id) on delete cascade,
  owner_email  text not null,
  invite_url   text not null,
  invite_code  text not null,
  label        text not null default '',
  group_id     text not null default '',
  status       text not null default 'pending',
  last_error   text not null default '',
  joined_at    timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (device_id, owner_email, invite_code)
);

create index if not exists idx_whatsapp_group_links_owner
  on esp32.whatsapp_group_links(device_id, owner_email, created_at desc);

alter table esp32.whatsapp_group_links enable row level security;
