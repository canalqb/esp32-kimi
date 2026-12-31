-- 0043_meta_social_hourly_cron.sql
-- Habilita varredura automatica de comentarios a cada 1 hora (0 * * * *) no servidor via pg_cron + pg_net,
-- independente de o navegador estar aberto, com auditoria de execucoes e token interno seguro.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists esp32.system_cron_tokens (
  name text primary key,
  token text not null,
  created_at timestamptz not null default now()
);

alter table esp32.system_cron_tokens enable row level security;
revoke all on table esp32.system_cron_tokens from public, anon, authenticated;
grant all on table esp32.system_cron_tokens to service_role;

insert into esp32.system_cron_tokens (name, token)
values ('meta_social_hourly', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (name) do nothing;

create table if not exists esp32.social_meta_cron_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  trigger_source text not null default 'pg_cron',
  accounts_scanned int not null default 0,
  posts_scanned int not null default 0,
  new_comments int not null default 0,
  replied_count int not null default 0,
  dm_sent_count int not null default 0,
  errors jsonb not null default '[]'::jsonb,
  summary text not null default ''
);

create index if not exists idx_social_meta_cron_runs_started_at
  on esp32.social_meta_cron_runs (started_at desc);

alter table esp32.social_meta_cron_runs enable row level security;
revoke all on table esp32.social_meta_cron_runs from public, anon, authenticated;
grant all on table esp32.social_meta_cron_runs to service_role;

create or replace function esp32.run_meta_social_hourly_scan()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tok text;
  v_req_id bigint;
begin
  select token into v_tok
  from esp32.system_cron_tokens
  where name = 'meta_social_hourly'
  limit 1;

  if v_tok is null or length(v_tok) < 16 then
    raise exception 'Token interno meta_social_hourly ausente';
  end if;

  select net.http_post(
    url := 'https://ouwaaeiqemiguqdmwnib.supabase.co/functions/v1/meta-social',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-token', v_tok
    ),
    body := jsonb_build_object(
      'action', 'cron_sync_all',
      'trigger_source', 'pg_cron',
      'respect_interval', true
    ),
    timeout_milliseconds := 55000
  ) into v_req_id;

  return v_req_id;
end;
$$;

revoke all on function esp32.run_meta_social_hourly_scan() from public, anon, authenticated;
grant execute on function esp32.run_meta_social_hourly_scan() to service_role;

-- Remove agendamento anterior se existir e agenda a cada 1 hora exata (0 * * * *)
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'meta_social_hourly_comment_scan'
  limit 1;

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'meta_social_hourly_comment_scan',
    '0 * * * *',
    $job$select esp32.run_meta_social_hourly_scan();$job$
  );
end;
$$;

notify pgrst, 'reload schema';
