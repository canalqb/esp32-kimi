## Destaques da v0.8.91

- **Botão Pedir novo teste no relatório do WhatsApp (`firmware/web/agent.html`, `firmware/src/agent_html.h`, `supabase/functions/whatsapp-config/index.ts`):**
  - Novo botão **Pedir novo teste** no card do contato/grupo e no cabeçalho do detalhe da sessão no painel **WhatsApp — Relatório de envios**.
  - Nova ação `send_auth_test` na Edge Function `whatsapp-config`: envia mensagem personalizada usando o nome exibido do contato (ex.: `Olá, Lokão! Você foi autorizado a usar o ESP32 pelo WhatsApp. Por favor, envie uma nova mensagem agora para validar o acesso.`).
  - Validação de segurança: números diretos precisam estar ativos na allowlist do usuário; grupos exigem `group_enabled !== false` e `chat_id` `@g.us`; contatos não autorizados não recebem o envio.
  - Tratamento amigável de erros da Meta (incluindo janela de 24h/template aprovado) e registro no log `whatsapp teste de autorizacao enviado`.
- **Catálogo de modelos gratuitos ampliado (`supabase/migrations/0027_free_models_catalog.sql`, `supabase/functions/device-config/index.ts`, `supabase/functions/ai-router/index.ts`, `ferramentas/atualizar_modelos_tokenrouter.py`):**
  - TokenRouter: 2 modelos gratuitos ativos (`deepseek/deepseek-v4.1-flash-1214-free` e `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`), sincronizados com fallback para as chaves ativas do painel quando a chave do arquivo retorna 401.
  - OpenRouter: 13 modelos gratuitos `:free` ativados; Gemini: 4 modelos gratuitos adicionados (`gemini-2.5-flash-lite`, `gemini-flash-latest`, `gemma-4-26b-a4b-it`, `gemma-4-31b-it`).
  - Catálogo ativo no banco: 54 modelos gratuitos (42 modelos de chat únicos após filtro de modelos não-chat e deduplicação por `model_id` no `device-config`).
  - Chaves cadastradas pelo admin no painel passam a valer para todo o dispositivo em `device-config`, `ai-router` e `device-keys`, mesmo quando a sessão/navegador atual tem outro `client_id`.
  - `ai-router` agora tenta todos os provedores com chave quando o mesmo `model_id` existe em mais de um provedor (ex.: TokenRouter e OpenRouter), priorizando o provedor de maior prioridade.
  - Firmware: `availableModels` ampliado de 25 para 64 modelos (`firmware/src/main.cpp`).
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.91; HTML embutido reconstruído (`agent_html.h`).
### Verificação
- `esbuild` OK para `device-config`, `ai-router`, `device-keys` e `whatsapp-config`; Edge Functions publicadas em produção.
- Migração `0027_free_models_catalog.sql` aplicada; sincronização TokenRouter executada com sucesso (`TokenRouter: usando chave do painel (2 modelo(s))`).
- Teste real via ESP32: `POST /api/chat` com `deepseek/deepseek-v4.1-flash-1214-free` retornou HTTP 200, `ok: true`, `model: deepseek/deepseek-v4.1-flash-1214-free`, `reply: "OK"` (modelo gratuito TokenRouter).
- `python firmware/scripts/build_web.py` OK (ASCII puro, LF, JS validado); testes Node `test_whatsapp_auth_btn_0_8_91.mjs` 27/27, `test_side_drive_0_8_90.mjs` 38/38 e `test_mcp_oauth_0_8_89.mjs` 44/44; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Build PlatformIO `esp32s3` OK (RAM 33,2%, Flash 89,3%, `firmware.bin` 1.780.256 bytes); OTA 0.8.91 aplicada e verificada ao vivo; release GitHub `v0.8.91`.
