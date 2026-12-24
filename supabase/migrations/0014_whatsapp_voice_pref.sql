-- ============================================================================
-- WhatsApp: preferencia de formato de resposta por sessao (voz/texto)
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0014_whatsapp_voice_pref.sql
-- ============================================================================

alter table esp32.whatsapp_sessions
  add column if not exists reply_mode_pref text not null default '';

notify pgrst, 'reload schema';
