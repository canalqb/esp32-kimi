-- ============================================================================
-- Inteligencia CanalQb - Inteligencia de Rede (inventario, monitoramento e IA)
-- Migracao 0009: tabelas no schema `esp32` com prefixo `net_` para nao
-- colidir com `esp32.devices` (dispositivos ESP32 cadastrados).
--
-- Observacao: a interface web ja persiste o inventario compacto em
-- CanalQb_AI/config/config_rede.json no Google Drive. Esta migracao prepara
-- o banco PostgreSQL para sincronizacao futura pela Edge Function.
-- Aplicar somente com autorizacao (supabase db push / SQL editor).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. net_devices - dispositivos descobertos na rede local
-- ---------------------------------------------------------------------------
create table if not exists esp32.net_devices (
  id               uuid primary key default gen_random_uuid(),
  client_id        text not null default '',
  device_key       text not null,                         -- mac:AA:BB:... ou ip:192.168.0.10
  ip_address       text not null default '',
  mac_address      text not null default '',
  hostname         text not null default '',
  manufacturer     text not null default '',
  operating_system text not null default '',
  device_type      text not null default 'device',
  status           text not null default 'online' check (status in ('online','offline','unknown')),
  first_seen       timestamptz,
  last_seen        timestamptz,
  agent_installed  boolean not null default false,
  classification   jsonb not null default '{}'::jsonb,   -- {label, confidence, evidence[]}
  ip_history       jsonb not null default '[]'::jsonb,
  metadata         jsonb not null default '{}'::jsonb,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (client_id, device_key)
);
create index if not exists idx_net_devices_client on esp32.net_devices(client_id, status);
create index if not exists idx_net_devices_ip on esp32.net_devices(client_id, ip_address);
create index if not exists idx_net_devices_mac on esp32.net_devices(client_id, mac_address);

-- ---------------------------------------------------------------------------
-- 2. net_device_inventory - inventario detalhado (ultima coleta por dispositivo)
-- ---------------------------------------------------------------------------
create table if not exists esp32.net_device_inventory (
  id                 uuid primary key default gen_random_uuid(),
  device_id          uuid not null references esp32.net_devices(id) on delete cascade,
  cpu_model          text not null default '',
  ram_total          numeric,
  disk_total         numeric,
  software_inventory jsonb not null default '[]'::jsonb,
  hardware_inventory jsonb not null default '{}'::jsonb,
  collected_at       timestamptz,
  created_at         timestamptz not null default now()
);
create index if not exists idx_net_inventory_device on esp32.net_device_inventory(device_id, collected_at desc);

-- ---------------------------------------------------------------------------
-- 3. net_device_metrics - historico de metricas de desempenho
-- ---------------------------------------------------------------------------
create table if not exists esp32.net_device_metrics (
  id            uuid primary key default gen_random_uuid(),
  device_id     uuid not null references esp32.net_devices(id) on delete cascade,
  cpu_usage     numeric,
  ram_usage     numeric,
  disk_usage    numeric,
  network_usage numeric,
  online        boolean not null default true,
  collected_at  timestamptz not null default now()
);
create index if not exists idx_net_metrics_device on esp32.net_device_metrics(device_id, collected_at desc);

-- ---------------------------------------------------------------------------
-- 4. net_device_events - eventos e alteracoes identificadas
-- ---------------------------------------------------------------------------
create table if not exists esp32.net_device_events (
  id          uuid primary key default gen_random_uuid(),
  device_id   uuid not null references esp32.net_devices(id) on delete cascade,
  event_type  text not null default 'info',
  description text not null default '',
  details     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists idx_net_events_device on esp32.net_device_events(device_id, created_at desc);
create index if not exists idx_net_events_type on esp32.net_device_events(event_type, created_at desc);

-- ---------------------------------------------------------------------------
-- 5. net_device_agents - agentes autorizados por dispositivo
-- ---------------------------------------------------------------------------
create table if not exists esp32.net_device_agents (
  id                  uuid primary key default gen_random_uuid(),
  device_id           uuid not null references esp32.net_devices(id) on delete cascade,
  agent_type          text not null default '',           -- win-update-agent, glpi, zabbix, meshcentral
  agent_identifier    text not null default '',
  installation_status text not null default 'unknown',
  last_communication  timestamptz,
  created_at          timestamptz not null default now()
);
create index if not exists idx_net_agents_device on esp32.net_device_agents(device_id, agent_type);

-- ---------------------------------------------------------------------------
-- 6. net_integrations - estado das integracoes externas (sem credenciais)
-- ---------------------------------------------------------------------------
create table if not exists esp32.net_integrations (
  id                 uuid primary key default gen_random_uuid(),
  client_id          text not null default '',
  integration_name   text not null,                       -- glpi, meshcentral, zabbix, winrm
  integration_status text not null default 'not_configured',
  endpoint           text not null default '',
  configuration      jsonb not null default '{}'::jsonb,  -- nunca armazenar senhas/tokens aqui
  last_sync          timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (client_id, integration_name)
);

-- ---------------------------------------------------------------------------
-- Triggers updated_at
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['net_devices','net_integrations'] loop
    execute format('drop trigger if exists trg_%s_updated on esp32.%I', t, t);
    execute format('create trigger trg_%s_updated before update on esp32.%I for each row execute function esp32.set_updated_at()', t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- RLS: apenas service_role (Edge Functions) acessa; anon/authenticated bloqueados
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['net_devices','net_device_inventory','net_device_metrics',
                           'net_device_events','net_device_agents','net_integrations'] loop
    execute format('alter table esp32.%I enable row level security', t);
    execute format('revoke all on esp32.%I from anon, authenticated', t);
    execute format('grant all on esp32.%I to service_role', t);
  end loop;
end $$;

notify pgrst, 'reload schema';
