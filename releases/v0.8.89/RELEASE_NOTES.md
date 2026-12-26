# Firmware 0.8.89

- Data da release: 2026-12-26
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

OAuth MCP em popup/nova aba com retorno automatico para o painel Configuracoes > MCP no ESP32: callback da Edge Function mcp responde HTTP 302 (sem script inline bloqueado pelo CSP sandbox do Supabase), popup e pre-aberto no clique e a janela principal e notificada por postMessage/BroadcastChannel/localStorage

## Destaques

- Causa raiz 1 (retorno preso): o callback da Edge Function mcp respondia HTML com script inline para postMessage/location.replace, mas o Supabase envia Content-Security-Policy: default-src 'none'; sandbox em respostas HTML, bloqueando o script. O usuario ficava na pagina "MCP autorizado" do Supabase e, ao clicar em "Voltar ao CanalQb", caia na raiz sem retomar o painel MCP.
- Causa raiz 2 (mesma aba): mcpOpenAuth abria window.open depois de await mcpApi(...)/await mcpRelayReachable(...), perdendo o gesto do usuario; o popup blocker retornava null e o codigo caia em location.href (mesma aba). O Base44 tentava fechar a aba com window.close() e o navegador bloqueava.
- Backend (supabase/functions/_shared/mcp.ts, supabase/functions/mcp/index.ts): novo oauthReturnTarget(res) sanitiza return_url (allowlist de sanitizeReturnUrl, fallback https://esp32.canalqb.com.br/) e monta ?mcp_oauth=ok|error&mcp_server=...&mcp_error=...; o callback padrao agora responde HTTP 302 Location para esse destino (sem script inline); format=json continua devolvendo JSON (200/400) e format=html/redirect=0 mantem a pagina HTML, agora com meta refresh e link "Voltar ao CanalQb" ja com os parametros mcp_oauth.
- UI (firmware/web/agent.html): mcpPreopenAuthWindow() pre-abre um popup about:blank (qb_mcp_oauth) no clique, antes de await mcpApi(...), preservando o gesto do usuario; mcpOpenAuth(url, prewin) navega esse popup para a auth_url e, se bloqueado, tenta window.open(url, '_blank') (nova aba) antes de cair para a mesma aba. mcpOpenLastAuth() e mcpOpenEsp32Callback() usam o mesmo fluxo; popups pre-abertos sao fechados quando a conexao nao precisa de OAuth ou falha.
- Retorno ao painel MCP: mcpHandleOAuthReturn() (chamado no boot() quando a URL tem mcp_oauth) limpa os parametros via history.replaceState, notifica a janela principal por postMessage, BroadcastChannel('qb_oauth') e localStorage['qb_mcp_oauth_result'] (com deduplicacao por ts), abre Configuracoes > MCP (com mcpOAuthSkipLoad para nao duplicar loadMcp), executa loadMcp(true) e exibe a mensagem em #mcpMsg. Em popup/nova aba, fecha a janela apos 900 ms; na mesma aba, permanece no painel MCP. mcpConnectUrl, mcpSaveCustom e mcpReconnect enviam return_url limpo (origin + pathname).
- Documentacao: docs/MCP.md (fluxo OAuth em popup, callback 302, format=json/format=html/redirect=0 e verificacao), CHANGELOG.md e referencias_solicitacoes.md (#138).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1776944 B | `c626764f259a094fdbc7f3942634b5d24bd91cedfb7210a69b4a1859dc369f40` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
