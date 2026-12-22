-- Fluxo completo de projetos colaborativos:
-- - exclusao por consenso (deleted_at por membro)
-- - arquivos espelhados (readme.md, release.md, solicitacoes.md, chat_historico.jsonl)
-- - solicitacoes de inclusao e evolucoes para auditoria do administrador

alter table esp32.shared_projects
  add column if not exists readme_md text not null default '',
  add column if not exists release_md text not null default '';

alter table esp32.shared_project_members
  add column if not exists deleted_at timestamptz;

create table if not exists esp32.shared_project_requests (
  id bigserial primary key,
  project_id uuid not null references esp32.shared_projects(id) on delete cascade,
  kind text not null check (kind in ('invite', 'evolution')),
  requester_email text not null,
  target_email text not null default '',
  title text not null default '',
  payload text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewer_email text not null default '',
  review_note text not null default '',
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

create index if not exists idx_shared_proj_req_proj
  on esp32.shared_project_requests (project_id, status, id desc);

notify pgrst, 'reload schema';
