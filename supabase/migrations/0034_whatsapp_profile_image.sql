-- 0034_whatsapp_profile_image.sql
-- Campo de imagem de perfil do WhatsApp e permissao para agente (Chat) e WhatsApp trocarem a imagem.

alter table esp32.whatsapp_config
  add column if not exists profile_image_url text not null default '',
  add column if not exists profile_image_file_id text not null default '',
  add column if not exists profile_image_updated_at timestamptz,
  add column if not exists allow_agent_profile_image boolean not null default true;
