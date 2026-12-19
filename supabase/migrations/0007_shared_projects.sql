-- Projetos compartilhados entre diferentes contas Google e diferentes ESP32.
create table if not exists esp32.shared_projects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner_email text not null,
  drive_folder_id text,
  created_at timestamptz not null default now()
);

create table if not exists esp32.shared_project_members (
  project_id uuid not null references esp32.shared_projects(id) on delete cascade,
  email text not null,
  role text not null default 'member',
  added_by text,
  created_at timestamptz not null default now(),
  primary key (project_id, email)
);

create index if not exists idx_shared_proj_members_email
  on esp32.shared_project_members (email);

create table if not exists esp32.shared_project_messages (
  id bigserial primary key,
  project_id uuid not null references esp32.shared_projects(id) on delete cascade,
  sender_email text not null,
  sender_device text,
  role text not null default 'user',
  content text not null,
  model text,
  created_at timestamptz not null default now()
);

create index if not exists idx_shared_proj_msgs_proj
  on esp32.shared_project_messages (project_id, id);

notify pgrst, 'reload schema';
