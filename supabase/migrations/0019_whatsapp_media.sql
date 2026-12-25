-- ============================================================================
-- WhatsApp: midia recebida (imagens) na biblioteca do Drive e auditoria
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0019_whatsapp_media.sql
-- ============================================================================

alter table esp32.whatsapp_messages
  add column if not exists media_file_id text not null default '',
  add column if not exists media_type    text not null default '',
  add column if not exists media_mime    text not null default '';

notify pgrst, 'reload schema';
