-- Multiplas chaves de API por provedor para o mesmo usuario/computador.
-- O agente tenta as chaves em ordem (mais antiga primeiro) e passa para a
-- proxima automaticamente quando uma falha (401/402/403/429/quota).
-- A chave continua cifrada em AES-256-GCM (encrypted_key); apenas o hint e o
-- apelido (label) sao expostos no painel e nos metadados do Drive.

alter table esp32.user_model_credentials
  drop constraint if exists user_model_credentials_user_client_provider_key;

alter table esp32.user_model_credentials
  add column if not exists label text not null default '';

create index if not exists idx_esp32_umc_user_client_provider
  on esp32.user_model_credentials (user_id, client_id, provider_id)
  where is_active = true;

notify pgrst, 'reload schema';
