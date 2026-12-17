-- Isolamento por computador/navegador (client_id): cada computador que acessa
-- https://esp32.canalqb.com.br/ conecta sua propria conta Google Drive e salva
-- suas proprias configuracoes e chaves de modelos.

alter table esp32.drive_oauth_states
  add column if not exists client_id text not null default 'default';

alter table esp32.drive_connections
  add column if not exists client_id text not null default 'default';

alter table esp32.drive_connections
  drop constraint if exists drive_connections_pkey;
alter table esp32.drive_connections
  add primary key (device_id, client_id);

alter table esp32.user_model_credentials
  add column if not exists client_id text not null default 'default';

alter table esp32.user_model_credentials
  drop constraint if exists user_model_credentials_user_id_provider_id_key;
alter table esp32.user_model_credentials
  drop constraint if exists user_model_credentials_user_client_provider_key;
alter table esp32.user_model_credentials
  add constraint user_model_credentials_user_client_provider_key unique (user_id, client_id, provider_id);

notify pgrst, 'reload schema';
