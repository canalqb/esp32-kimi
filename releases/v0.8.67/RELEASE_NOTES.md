# Firmware 0.8.67

- Data da release: 2026-12-24
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Esclarece e facilita a conclusao do OAuth do Base44. O servidor OAuth do Base44 recusa qualquer `redirect_uri` HTTPS (inclusive `https://esp32.canalqb.com.br/mcp/oauth/callback`) com `Redirect URI not allowed for this client`; ele so aceita retorno em `localhost`/`127.0.0.1`. Por isso o CanalQb mantem o relay local automatico em `http://127.0.0.1:8787/oauth/callback`, que redireciona o retorno para o callback do Supabase. Para quando o navegador esta em outro aparelho (onde `127.0.0.1` nao alcanca o PC), a tela de MCP ganhou o botao **Abrir pelo ESP32**, que reescreve a URL de retorno para `https://esp32.canalqb.com.br/mcp/oauth/callback` e conclui a autorizacao pelo ESP32. Tambem foi adicionada orientacao para usar um Personal Access Token do Base44 (Autenticacao = Bearer token), que dispensa o callback.

## Mudancas

- **Frontend (`firmware/web/agent.html`):**
  - Novo botao **Abrir pelo ESP32** (`mcpOpenEsp32Callback`) ao lado de **Concluir OAuth** no grupo "Concluir OAuth pelo ESP32": aceita a URL de retorno colada (inclusive `http://127.0.0.1:8787/oauth/callback?...`), extrai `code`/`state`/`iss` e abre `https://esp32.canalqb.com.br/mcp/oauth/callback?...` em janela de OAuth, que encaminha para o Supabase e conclui a conexao.
  - Funcao `mcpEsp32CallbackUrl` para montar a URL do callback do ESP32 preservando apenas os parametros OAuth permitidos.
  - Textos de ajuda atualizados: o Base44 recusa retorno HTTPS (inclusive o do ESP32) e so aceita localhost; o relay local sobe automaticamente; se o retorno falhar, usar **Abrir pelo ESP32** ou um Personal Access Token do Base44 (Autenticacao = Bearer token).
- **Backend (`supabase/functions/_shared/mcp.ts`, funcao `mcp` publicada):**
  - Aviso `base44RedirectWarning` atualizado com o motivo real (`Redirect URI not allowed for this client` para HTTPS) e as alternativas (relay local, Abrir pelo ESP32, Personal Access Token).
  - Nova rota publica `GET /functions/v1/mcp/client-metadata.json` (CIMD) com `client_id` igual a URL, `redirect_uris` incluindo o callback do ESP32 e o relay local, para provedores que anunciam `client_id_metadata_document_supported`.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.67. **`firmware/src/agent_html.h`:** reconstruido (HTML 878.767 B, gzip 239.954 B, ASCII puro, JS validado).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1715104 B | `172f40c30622179a1aedf0eaecb2bbd8233f415b643079a402a65b5977744a21` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
