-- ============================================================================
-- WhatsApp: grupos, audio (transcricao/resposta em voz) e biblioteca
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0013_whatsapp_groups_audio.sql
-- ============================================================================

-- 1. Configuracao: formato de resposta, voz, grupos e nome de chamada (@)
alter table esp32.whatsapp_config
  add column if not exists reply_mode     text    not null default 'auto',
  add column if not exists reply_voice    text    not null default 'Aoede',
  add column if not exists group_enabled  boolean not null default true,
  add column if not exists group_mention  text    not null default 'canalqb_esp32';

-- 2. Sessoes: tipo de conversa (direct | group) e nome do contato/grupo
alter table esp32.whatsapp_sessions
  add column if not exists chat_type text not null default 'direct',
  add column if not exists chat_name text not null default '';

-- 3. Mensagens: contexto de grupo, remetente, audio e formato da resposta
alter table esp32.whatsapp_messages
  add column if not exists chat_type        text not null default 'direct',
  add column if not exists group_id         text not null default '',
  add column if not exists chat_id          text not null default '',
  add column if not exists sender_name      text not null default '',
  add column if not exists reply_mode       text not null default 'text',
  add column if not exists audio_file_id    text not null default '',
  add column if not exists audio_transcript text not null default '',
  add column if not exists wa_media_id      text not null default '';

create index if not exists idx_whatsapp_messages_group
  on esp32.whatsapp_messages(device_id, owner_email, group_id, created_at desc)
  where group_id <> '';

create index if not exists idx_whatsapp_sessions_chat
  on esp32.whatsapp_sessions(device_id, owner_email, chat_type, phone_e164);

-- RLS/grants ja existem nas tabelas; novas colunas herdam as permissoes.
notify pgrst, 'reload schema';
