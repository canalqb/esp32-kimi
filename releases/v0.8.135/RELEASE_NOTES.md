# Release v0.8.135 — Botão "Criar grupo oficial na Meta" (WhatsApp Groups API)

**Data:** 2026-12-30
**Tag:** `v0.8.135`

## Novidades
- **Backend em produção (`whatsapp-config` + `_shared/whatsapp.ts`):** nova ação `create_group` chamando `POST /{phone_number_id}/groups` (e `GET /{group_id}/invite_link`) para criar grupos oficiais do número Business, obter o link `chat.whatsapp.com` oficial e salvá-lo em `esp32.whatsapp_group_links`.
- **UI (`firmware/web/agent.html` → `firmware/src/agent_html.h`):** novo bloco **Criar grupo oficial na Meta** em **Configurações → WhatsApp** com nome (`subject`), descrição, modo de aprovação, botão **Criar grupo** e botão para copiar o link oficial gerado.
