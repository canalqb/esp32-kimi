-- 0045_whatsapp_holiday_audio_cron.sql
-- Agendamento automatico de mensagens de audio individuais em datas comemorativas
-- (ex.: Ano Novo 01/01 as 00:00 BRT, Natal 25/12 as 00:00 BRT e demais datas especiais)
-- para todos os contatos ativos cadastrados em esp32.whatsapp_allowed_numbers.

create extension if not exists pg_cron;
create extension if not exists pg_net;

create table if not exists esp32.whatsapp_holiday_deliveries (
  id bigint generated always as identity primary key,
  device_id uuid not null,
  owner_email text not null,
  phone_e164 text not null,
  contact_name text not null default '',
  holiday_key text not null,
  holiday_name text not null,
  holiday_year int not null,
  voice_name text not null default 'Puck',
  message_text text not null default '',
  sent_mode text not null default 'audio',
  status text not null default 'sent',
  error text not null default '',
  sent_at timestamptz not null default now(),
  constraint uq_wa_holiday_delivery unique (device_id, owner_email, phone_e164, holiday_key, holiday_year)
);

create index if not exists idx_wa_holiday_deliveries_owner_sent
  on esp32.whatsapp_holiday_deliveries (owner_email, sent_at desc);

alter table esp32.whatsapp_holiday_deliveries enable row level security;
revoke all on table esp32.whatsapp_holiday_deliveries from public, anon, authenticated;
grant all on table esp32.whatsapp_holiday_deliveries to service_role;

create table if not exists esp32.whatsapp_holiday_cron_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  trigger_source text not null default 'pg_cron',
  local_clock text not null default '',
  matched_holiday text not null default '',
  contacts_checked int not null default 0,
  sent_audio int not null default 0,
  sent_text_fallback int not null default 0,
  skipped_already_sent int not null default 0,
  errors jsonb not null default '[]'::jsonb,
  summary text not null default ''
);

create index if not exists idx_wa_holiday_cron_runs_started
  on esp32.whatsapp_holiday_cron_runs (started_at desc);

alter table esp32.whatsapp_holiday_cron_runs enable row level security;
revoke all on table esp32.whatsapp_holiday_cron_runs from public, anon, authenticated;
grant all on table esp32.whatsapp_holiday_cron_runs to service_role;

insert into esp32.system_cron_tokens (name, token)
values ('wa_holiday_audio', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (name) do nothing;

create or replace function esp32.run_whatsapp_holiday_audio_check()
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
  where name = 'wa_holiday_audio'
  limit 1;

  if v_tok is null or length(v_tok) < 16 then
    raise exception 'Token interno wa_holiday_audio ausente';
  end if;

  select net.http_post(
    url := 'https://ouwaaeiqemiguqdmwnib.supabase.co/functions/v1/whatsapp-config',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-token', v_tok
    ),
    body := jsonb_build_object(
      'action', 'cron_holiday_audio_check',
      'trigger_source', 'pg_cron'
    ),
    timeout_milliseconds := 55000
  ) into v_req_id;

  return v_req_id;
end;
$$;

revoke all on function esp32.run_whatsapp_holiday_audio_check() from public, anon, authenticated;
grant execute on function esp32.run_whatsapp_holiday_audio_check() to service_role;

-- Agenda verificacao a cada hora cheia exata (0 * * * * UTC), garantindo disparo pontual
-- as 00:00 BRT (03:00 UTC) no Ano Novo e Natal, e as 09:00 BRT (12:00 UTC) nas demais datas.
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'whatsapp_holiday_audio_hourly'
  limit 1;

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'whatsapp_holiday_audio_hourly',
    '0 * * * *',
    $job$select esp32.run_whatsapp_holiday_audio_check();$job$
  );
end;
$$;

notify pgrst, 'reload schema';
