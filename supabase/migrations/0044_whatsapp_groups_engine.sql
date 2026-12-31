-- 0044_whatsapp_groups_engine.sql
-- Motor completo de grupos WhatsApp: configuracoes completas, espelhamento de clones,
-- link camuflado com failover automatico por lotacao e moderacao progressiva de 3 strikes.

create table if not exists esp32.whatsapp_groups (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null,
  owner_email text not null,
  parent_group_id uuid references esp32.whatsapp_groups(id) on delete cascade,
  clone_index int not null default 1,
  cloaked_slug text not null unique,
  name text not null,
  description text not null default '',
  icon_url text not null default '',
  initial_phone text not null default '',
  meta_group_id text not null default '',
  invite_url text not null default '',
  invite_code text not null default '',
  join_approval_mode text not null default 'auto_approve',
  agent_only_admin boolean not null default true,
  only_admins_send boolean not null default false,
  only_admins_edit_info boolean not null default true,
  rules_text text not null default '',
  allowed_topic text not null default 'Impressoras, manutencao e solucoes tecnicas relacionadas',
  block_profanity boolean not null default true,
  block_politics boolean not null default true,
  block_religion boolean not null default true,
  block_off_topic boolean not null default true,
  max_strikes int not null default 3,
  max_members int not null default 1024,
  member_count int not null default 1,
  is_full boolean not null default false,
  clicks_count int not null default 0,
  status text not null default 'local_ready',
  last_error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_wa_groups_owner on esp32.whatsapp_groups (device_id, owner_email, parent_group_id, clone_index);
create index if not exists idx_wa_groups_meta_id on esp32.whatsapp_groups (meta_group_id) where meta_group_id <> '';
create index if not exists idx_wa_groups_parent on esp32.whatsapp_groups (parent_group_id, clone_index) where parent_group_id is not null;

alter table esp32.whatsapp_groups enable row level security;
revoke all on table esp32.whatsapp_groups from public, anon, authenticated;
grant all on table esp32.whatsapp_groups to service_role;

create table if not exists esp32.whatsapp_group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references esp32.whatsapp_groups(id) on delete cascade,
  phone_e164 text not null,
  display_name text not null default '',
  role text not null default 'member',
  status text not null default 'invited',
  strikes int not null default 0,
  last_strike_reason text not null default '',
  last_strike_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (group_id, phone_e164)
);

create index if not exists idx_wa_group_members_group on esp32.whatsapp_group_members (group_id, status);

alter table esp32.whatsapp_group_members enable row level security;
revoke all on table esp32.whatsapp_group_members from public, anon, authenticated;
grant all on table esp32.whatsapp_group_members to service_role;

create table if not exists esp32.whatsapp_group_moderation_logs (
  id bigint generated always as identity primary key,
  group_id uuid not null references esp32.whatsapp_groups(id) on delete cascade,
  phone_e164 text not null,
  strike_number int not null default 1,
  category text not null default '',
  reason text not null default '',
  message_excerpt text not null default '',
  action_taken text not null default 'strike',
  created_at timestamptz not null default now()
);

create index if not exists idx_wa_group_mod_logs_group on esp32.whatsapp_group_moderation_logs (group_id, created_at desc);

alter table esp32.whatsapp_group_moderation_logs enable row level security;
revoke all on table esp32.whatsapp_group_moderation_logs from public, anon, authenticated;
grant all on table esp32.whatsapp_group_moderation_logs to service_role;

notify pgrst, 'reload schema';
