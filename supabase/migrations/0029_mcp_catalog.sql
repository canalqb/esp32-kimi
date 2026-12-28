-- Catalogo de MCPs coletado dos diretorios publicos (mcp.so, PulseMCP, Glama).
-- Usado pela aba "Lista de MCPs" e por Configuracoes > MCP.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0029_mcp_catalog.sql

create table if not exists esp32.mcp_catalog (
  id          bigserial primary key,
  link_key    text not null unique,
  name        text not null,
  description text not null default '',
  link        text not null,
  kind        text not null default 'server' check (kind in ('server','client')),
  source      text not null default 'other',
  category    text not null default '',
  author      text not null default '',
  remote      boolean not null default false,
  endpoint    text not null default '',
  repo_url    text not null default '',
  verified    boolean not null default false,
  slug        text not null default '',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_esp32_mcp_catalog_kind on esp32.mcp_catalog(kind);
create index if not exists idx_esp32_mcp_catalog_source on esp32.mcp_catalog(source);
create index if not exists idx_esp32_mcp_catalog_category on esp32.mcp_catalog(category);
create index if not exists idx_esp32_mcp_catalog_name_lower on esp32.mcp_catalog(lower(name));
create index if not exists idx_esp32_mcp_catalog_remote on esp32.mcp_catalog(remote);

create table if not exists esp32.mcp_catalog_sources (
  source      text primary key,
  url         text not null default '',
  status      text not null default 'ok',
  items_count integer not null default 0,
  note        text not null default '',
  updated_at  timestamptz not null default now()
);

create or replace function esp32.set_mcp_catalog_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists trg_mcp_catalog_updated_at on esp32.mcp_catalog;
create trigger trg_mcp_catalog_updated_at
  before update on esp32.mcp_catalog
  for each row execute function esp32.set_mcp_catalog_updated_at();

create or replace function esp32.mcp_catalog_facets()
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    'total', (select count(*) from esp32.mcp_catalog),
    'by_source', coalesce((
      select jsonb_object_agg(source, c)
      from (select source, count(*)::int c from esp32.mcp_catalog group by source) t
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
