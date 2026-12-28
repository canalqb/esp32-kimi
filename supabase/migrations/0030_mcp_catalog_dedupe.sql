-- Deduplicacao do catalogo de MCPs entre diretorios (PulseMCP, mcp.so, Glama).
-- Cada linha passa a representar um MCP unico; a coluna sources guarda todos os
-- diretorios onde o mesmo MCP foi encontrado.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0030_mcp_catalog_dedupe.sql

alter table esp32.mcp_catalog
  add column if not exists sources text[] not null default '{}';

update esp32.mcp_catalog
  set sources = array[source]
  where coalesce(array_length(sources, 1), 0) = 0;

create index if not exists idx_esp32_mcp_catalog_sources_gin
  on esp32.mcp_catalog using gin(sources);

create or replace function esp32.mcp_catalog_facets()
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'total', (select count(*) from esp32.mcp_catalog),
    'by_source', coalesce((
      select jsonb_object_agg(s, c)
      from (
        select src as s, count(*)::int c
        from esp32.mcp_catalog,
             unnest(case when coalesce(array_length(sources, 1), 0) > 0 then sources else array[source] end) as src
        group by src
      ) t
    ), '{}'::jsonb),
    'by_kind', coalesce((
      select jsonb_object_agg(kind, c)
      from (select kind, count(*)::int c from esp32.mcp_catalog group by kind) t
    ), '{}'::jsonb),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('name', category, 'count', c) order by c desc)
      from (
        select category, count(*)::int c
        from esp32.mcp_catalog
        where category <> ''
        group by category
        order by c desc
        limit 80
      ) t
    ), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(jsonb_build_object(
        'source', s.source,
        'url', s.url,
        'status', s.status,
        'items_count', s.items_count,
        'note', s.note,
        'updated_at', s.updated_at
      ) order by s.source)
      from esp32.mcp_catalog_sources s
    ), '[]'::jsonb),
    'updated_at', (select max(updated_at) from esp32.mcp_catalog)
  );
$$;

grant select, insert, update, delete on esp32.mcp_catalog to service_role;
grant select on esp32.mcp_catalog_sources to service_role;
grant execute on function esp32.mcp_catalog_facets() to service_role;
grant usage, select on sequence esp32.mcp_catalog_id_seq to service_role;
