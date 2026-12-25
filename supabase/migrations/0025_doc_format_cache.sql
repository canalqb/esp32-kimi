-- ============================================================================
-- Cache do texto integral do Prompt Mestre (Master Rules 9.6) lido do Google
-- Docs pelo ai-router. Evita baixar o documento a cada pedido de post.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0025_doc_format_cache.sql
-- ============================================================================

create table if not exists esp32.doc_format_cache (
  url         text primary key,
  version     text not null default '9.6',
  content     text not null,
  chars       integer not null default 0,
  fetched_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

grant all on esp32.doc_format_cache to service_role;

notify pgrst, 'reload schema';
