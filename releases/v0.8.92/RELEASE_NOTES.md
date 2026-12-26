## Destaques da v0.8.92

- **Cache local (`localStorage['qb_tree']`) ampliado para os recursos pesados (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - **MCP:** guarda todos os servidores com suas ferramentas/comandos e permissões (`tools`: `name`, `descricao`, `habilitada`, `exigeAprovacao`), contadores, status, URL, transporte, auth, protocolo, `oauth_redirect_url`, `has_secrets`, `mcpMeta` (`owner_email`, `drive_path`, auditoria) e timestamp (`mcpTs`).
  - **WhatsApp:** guarda o relatório completo (`chat_report` com contadores de envios/recebidas/áudio/texto/erros/sessões, datas `last_message_at`/`last_sent_at` e sessões completas com `closed_at`/`closed_by`), `config` sanitizada (sem access token/app secret/refresh token/password), `allowed_numbers` e `recent_messages` (`waTs`).
  - **Portais e Biblioteca:** guarda metadados sanitizados dos portais (sem senha) e a lista da biblioteca do Drive com `libFolderUrl`/`libTs`.
  - `saveLocalTree()` preserva o cache existente quando a memória está vazia e faz fallback compacto se o `localStorage` estourar a cota; `loadLocalTree()` restaura e renderiza imediatamente MCP, WhatsApp (relatório/config/números/mensagens), portais e biblioteca no boot (0 ms).
- **Verificação automática em segundo plano ao abrir a página (`bgSyncTick`/`bgLoadHeavy`):**
  - `boot()` chama `bgSyncTick(true)` imediatamente (em vez de apenas `checkGate()`), que verifica/renova o Google Drive e carrega MCP, relatório do WhatsApp, portais e biblioteca sem exigir clique no menu lateral.
  - `enterAgent()` encadeia `sideLoadAll(false)` → `bgLoadHeavy(false)`.
  - `setInterval(()=>{bgSyncTick(false)},60000)` repete a verificação a cada 1 minuto enquanto o Drive não estiver sincronizado; `visibilitychange` também dispara o ciclo ao voltar para a aba.
  - Guardas de concorrência (`mcpLoading`, `portalsLoading`, `libLoading`, `waRepLoading`, `bgHeavyBusy`, `bgSyncBusy`) evitam chamadas duplicadas; erros transitórios preservam o cache em memória em vez de sobrescrever a tela.
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.92; HTML embutido reconstruído (`agent_html.h`).
### Verificação
- `python firmware/scripts/build_web.py` OK (ASCII puro, LF, JS validado; `agent_html.h` gzip 301.394 bytes / HTML 1.108.643 bytes).
- Testes Node: `test_bg_sync_0_8_92.mjs` **98/98 PASS**, `test_whatsapp_auth_btn_0_8_91.mjs` **27/27 PASS**, `test_side_drive_0_8_90.mjs` **38/38 PASS** e `test_mcp_oauth_0_8_89.mjs` **44/44 PASS**; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Build PlatformIO `esp32s3` OK (RAM 33,2%, Flash 89,4%, `firmware.bin` 1.782.416 bytes, sha256 `f79c145bcc20889eff4a91ff24fbefbfba201d4472fe372f42491fb5f3253159`).
- OTA 0.8.92 aplicada e verificada ao vivo (`/api/status` `fw=0.8.92`, HTML live com marcadores `bgSyncTick`/`bgLoadHeavy`/`waSafeCfg`/`libLoadedAt`/`mcpMeta`/`setInterval(()=>{bgSyncTick(false)},60000)`, `non_ascii_bytes: 0`); release GitHub `v0.8.92`.
