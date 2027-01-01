# Release v0.8.148 — Correção do Link Camuflado de Grupos WhatsApp (`/g/<slug>`)

**Data:** 2026-12-31
**Edge Function publicada em produção:** `wa-group-redirect`

## Corrigido
- **`supabase/functions/wa-group-redirect/index.ts`:**
  - Corrigido o problema em que abrir `https://esp32.canalqb.com.br/g/<slug>` exibia código-fonte HTML bruto (`<!doctype html>...`) quando o grupo ainda não possuía `invite_url` (`https://chat.whatsapp.com/...`) por restrição da Groups API da Meta (`#131215`). A plataforma Supabase Edge Functions reescreve `Content-Type: text/html` para `text/plain` (`CSP: sandbox`).
  - Agora `wa-group-redirect` sempre faz redirecionamento **`302 Found`**:
    1. Se houver `invite_url` válido (`https://chat.whatsapp.com/...`) → redireciona diretamente para o grupo (com failover automático para clones quando lotado).
    2. Se ainda não houver `invite_url` → redireciona diretamente para `https://wa.me/<numero_business>?text=Quero%20entrar%20no%20grupo%20<NOME>`, abrindo o WhatsApp automaticamente.
    3. Adicionado modo opcional `?format=json` para consulta estruturada dos metadados do grupo.
