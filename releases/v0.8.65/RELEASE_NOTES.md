# Firmware 0.8.65

- Data da release: 2026-12-24
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

OAuth dos servidores MCP passa a usar o callback HTTPS do proprio ESP32 (`https://esp32.canalqb.com.br/mcp/oauth/callback`) como padrao para provedores que aceitam redirect HTTPS (Hugging Face, fal.ai, Replicate e outros). Para o Base44, que recusa redirect fora de localhost, o relay local `http://127.0.0.1:8787/oauth/callback` agora sobe automaticamente junto com o servico do Portal Engine (sem precisar executar `iniciar-mcp-relay.bat`), e a tela de MCP ganhou o campo **Concluir OAuth pelo ESP32** para colar a URL de retorno e concluir a autorizacao pelo ESP32/backend.

## Mudancas

- **Firmware (`firmware/src/main.cpp`):** novas rotas HTTPS `GET /mcp/oauth/callback` e `GET /oauth/mcp/callback` (`httpsMcpOAuthCallbackHandler`) que redirecionam (302) para `SB_FUNCTIONS_URL + /mcp/oauth/callback` preservando a query string (`code`, `state`, `error`, `iss`), com `Cache-Control: no-store` e sem registrar o conteudo.
- **Backend (`supabase/functions/_shared/mcp.ts`, funcoes `mcp` e `ai-router` publicadas):** `mcpRedirectUrl()` passa a usar `https://esp32.canalqb.com.br/mcp/oauth/callback` por padrao (override por `MCP_OAUTH_REDIRECT_URL`/`MCP_ESP32_REDIRECT_URL`); `normalizeOAuthRedirectUrl` aceita o callback do ESP32 e loopback local; servidores Base44 sem redirect informado usam automaticamente `http://127.0.0.1:8787/oauth/callback`; aviso atualizado.
- **Frontend (`firmware/web/agent.html`):** grupo **Concluir OAuth pelo ESP32** (`#mcpCallbackUrl`, `#mcpCallbackMsg`, `mcpParseCallbackUrl`, `mcpFinishCallbackUrl`), dicas e mensagens atualizadas, e abertura da autorizacao sem bloquear quando o relay local ainda nao responde.
- **Portal Engine (`portal_engine/service.py`):** `_McpOAuthRelay` inicia o relay local em `127.0.0.1:8787` automaticamente com o servico (`--no-mcp-relay` para desativar, `--mcp-relay-port` para trocar a porta).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1714272 B | `b7aec465a303971f9f11d8ee62554321c2e8a9a5bbc75177bb6719c496131b62` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
