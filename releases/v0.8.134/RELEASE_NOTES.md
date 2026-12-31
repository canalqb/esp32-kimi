# Release v0.8.134 — Hotfix WhatsApp (`whatsapp-webhook` 200 + `delete_chat` seguro)

**Data:** 2026-12-30
**Tag:** `v0.8.134`

## Correções aplicadas em produção (`ouwaaeiqemiguqdmwnib`)
1. **`whatsapp-webhook` restaurado (HTTP 503 → HTTP 200):** restaurada a exportação `detectWebOrPriceSearchIntent` e compatibilidade de assinatura em `supabase/functions/_shared/web_search.ts`. Republicadas e validadas ao vivo `whatsapp-webhook`, `whatsapp-config` e `ai-router` (todas **HTTP 200**).
2. **`delete_chat` não apaga mais números autorizados:** corrigido `supabase/functions/whatsapp-config/index.ts` para preservar `whatsapp_allowed_numbers` ao excluir conversas pela lixeira da sidebar (`remove_number === true` explícito apenas quando solicitado). Número principal `5511999990000` restaurado em produção.
3. **Atualização instantânea da sidebar (`firmware/web/agent.html` → `firmware/src/agent_html.h`):** após confirmar exclusão na lixeira, o item desaparece imediatamente da árvore lateral e força recarga limpa do relatório.
