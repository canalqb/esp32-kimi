-- 0039_grant_esp32_service_role.sql
-- Garante permissoes completas ao service_role em todas as tabelas/sequencias do schema esp32
-- (inclui whatsapp_group_links, maps_usage, agent_memory e futuras tabelas) e recarrega cache PostgREST.

grant usage on schema esp32 to service_role;
grant all on all tables in schema esp32 to service_role;
grant all on all sequences in schema esp32 to service_role;
alter default privileges in schema esp32 grant all on tables to service_role;
alter default privileges in schema esp32 grant all on sequences to service_role;

notify pgrst, 'reload schema';
