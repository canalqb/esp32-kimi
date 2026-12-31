-- 0041_meta_social_threads_dm_hourly.sql
-- Estende Meta Social para suportar Threads, ciclo horario (60 min) de respostas,
-- resposta publica avisando sobre Messenger/Direct e envio da mensagem completa via Private Replies API.

alter table esp32.social_meta_config
  alter column monitor_interval_min set default 60;

update esp32.social_meta_config
  set monitor_interval_min = 60
  where monitor_interval_min < 60;

alter table esp32.social_meta_config
  add column if not exists threads_user_id text not null default '',
  add column if not exists threads_username text not null default '',
  add column if not exists threads_token_enc text not null default '',
  add column if not exists threads_token_iv text not null default '',
  add column if not exists threads_token_hint text not null default '',
  add column if not exists send_dm_on_comment boolean not null default true,
  add column if not exists public_comment_notice text not null default 'Ola {nome}! Enviamos uma mensagem no Messenger/Direct com todas as informacoes para voce. Confira sua caixa de entrada!';

alter table esp32.social_meta_posts
  drop constraint if exists social_meta_posts_platform_check;
alter table esp32.social_meta_posts
  add constraint social_meta_posts_platform_check check (platform in ('facebook', 'instagram', 'threads'));

alter table esp32.social_meta_comments
  drop constraint if exists social_meta_comments_platform_check;
alter table esp32.social_meta_comments
  add constraint social_meta_comments_platform_check check (platform in ('facebook', 'instagram', 'threads'));

alter table esp32.social_meta_comments
  add column if not exists dm_sent boolean not null default false,
  add column if not exists dm_text text not null default '',
  add column if not exists dm_message_id text not null default '',
  add column if not exists dm_error text not null default '';

grant all on table esp32.social_meta_config to service_role;
grant all on table esp32.social_meta_posts to service_role;
grant all on table esp32.social_meta_comments to service_role;

notify pgrst, 'reload schema';
