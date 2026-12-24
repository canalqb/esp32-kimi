-- Endurecimento de seguranca (23/12/2026):
-- 1) habilita RLS nas tabelas de projetos compartilhados (estavam sem RLS);
-- 2) garante acesso apenas ao service_role nessas tabelas (como nas demais do schema);
-- 3) revoga USAGE do schema esp32 de anon e authenticated (defesa em profundidade).
-- As Edge Functions usam service_role (BYPASSRLS) e continuam funcionando.

alter table esp32.shared_projects enable row level security;
alter table esp32.shared_project_members enable row level security;
alter table esp32.shared_project_messages enable row level security;
alter table esp32.shared_project_requests enable row level security;

revoke all on esp32.shared_projects from anon, authenticated;
revoke all on esp32.shared_project_members from anon, authenticated;
revoke all on esp32.shared_project_messages from anon, authenticated;
revoke all on esp32.shared_project_requests from anon, authenticated;

grant all on esp32.shared_projects to service_role;
grant all on esp32.shared_project_members to service_role;
grant all on esp32.shared_project_messages to service_role;
grant all on esp32.shared_project_requests to service_role;
grant usage, select on all sequences in schema esp32 to service_role;

revoke usage on schema esp32 from anon, authenticated;
