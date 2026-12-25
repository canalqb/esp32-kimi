-- ============================================================================
-- Controle de intervalo minimo entre usos de provedores externos (ex.: Unsplash).
-- Chave = provedor + hash do token, para valer entre dispositivos/instancias.
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0023_provider_rate_limits.sql
-- ============================================================================

create table if not exists esp32.provider_rate_limits (
  key           text primary key,
  provider      text not null default '',
  last_used_at  timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

grant all on esp32.provider_rate_limits to service_role;

notify pgrst, 'reload schema';
