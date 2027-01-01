-- 0047_portal_daily_intel_cron.sql
-- Agenda a coleta diaria automatica da Inteligencia de Portais (esp32.portal_daily_snapshots)
-- todos os dias as 07:00 BRT (10:00 UTC) via pg_cron + pg_net.

create extension if not exists pg_cron;
create extension if not exists pg_net;

insert into esp32.system_cron_tokens (name, token)
values ('portal_daily_intel', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (name) do nothing;

create or replace function esp32.run_portal_daily_intel_check(p_force boolean default false)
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
  where name = 'portal_daily_intel'
  limit 1;

  if v_tok is null or length(v_tok) < 16 then
    raise exception 'Token interno portal_daily_intel ausente';
  end if;

  select net.http_post(
    url := 'https://ouwaaeiqemiguqdmwnib.supabase.co/functions/v1/portal-credentials',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-token', v_tok
    ),
    body := jsonb_build_object(
      'action', 'cron_daily_portal_intel',
      'trigger_source', 'pg_cron',
      'force', p_force
    ),
    timeout_milliseconds := 55000
  ) into v_req_id;

  return v_req_id;
end;
$$;

revoke all on function esp32.run_portal_daily_intel_check(boolean) from public, anon, authenticated;
grant execute on function esp32.run_portal_daily_intel_check(boolean) to service_role;

-- Agenda coleta diaria as 10:00 UTC (07:00 America/Sao_Paulo)
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'portal_daily_intel_daily'
  limit 1;

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'portal_daily_intel_daily',
    '0 10 * * *',
    $job$select esp32.run_portal_daily_intel_check(false);$job$
  );
end;
$$;
