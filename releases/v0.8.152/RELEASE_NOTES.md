# Release v0.8.152 — Salvamento Instantâneo nas Configurações + Sincronização Persistente com o Google Drive

## Novidades
- **Resposta imediata (0 ms) ao editar qualquer configuração:**
  - Alterações em campos de texto (`input` com debounce de 350 ms), caixas de seleção, toggles, sliders e listas são aplicadas e salvas localmente na hora, sem travar a tela aguardando o retorno do Google Drive.
  - Fechar o modal (`closeModal()` / `ESC`) dispara imediatamente o flush de qualquer edição pendente e mantém o envio rodando em segundo plano.
- **Fila persistente (`qb_cfg_sync_outbox_v1`) até confirmação no Google Drive:**
  - Retoma automaticamente sincronizações pendentes ao recarregar (`boot()`), reconectar (`online`) ou voltar para a aba (`visibilitychange`), com retry exponencial e `keepalive: true` em payloads leves.
  - Cobertura completa: `config_geral.json`, `config_voz.json`, `config_whatsapp.json`, `config_meta_social.json` e `config_cloudflare.json` (segredos/tokens de uso único permanecem apenas em memória durante o envio).
- **Indicador global de sincronização em segundo plano (`#cfgBgSyncPill`):**
  - Exibe discretamente no canto inferior direito o progresso do envio ao Google Drive quando o usuário fecha a janela de Configurações antes da conclusão, mudando para verde (`Salvo no Google Drive ✓`) ao finalizar.

## Validação
- `node --check` em `firmware/web/agent.html` OK (`0` erros) e `build_web.py` OK (`agent_html.h` `421.588` bytes gzip).
- Firmware **`0.8.152`** compilado e gravado no ESP32-S3 (`COM3`), validado ao vivo em `https://192.168.0.15/api/status` (`HTTP 200`, PSRAM livre `2,07 MB`) e `/` com todos os recursos ativos.
