# Firmware 0.8.68

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Corrige a experiencia de OAuth do Base44 quando o CanalQb e acessado pelo celular ou por outro aparelho. O servidor OAuth do Base44 (`app.base44.com`) so aceita `redirect_uri` em `localhost`/`127.0.0.1` para ferramentas de terceiros e recusa HTTPS (inclusive `https://esp32.canalqb.com.br/mcp/oauth/callback`) com `Redirect URI not allowed for this client`; o fluxo de device code (`/oauth/device/code`) e restrito ao cliente do CLI Base44 (`invalid_client` para clientes DCR/CIMD); o Personal Access Token e da Apps API, nao do MCP. Como `127.0.0.1` e sempre o aparelho que esta com o navegador (nao o ESP32), a tela de MCP agora facilita a conclusao manual pelo ESP32 com botoes de colar da area de transferencia e evita navegar para `127.0.0.1` quando o relay local nao responde.

## Mudancas

- **Frontend (`firmware/web/agent.html`):**
  - Novos botoes **Colar e abrir pelo ESP32** (`mcpPasteCallback(true)`) e **Colar e concluir** (`mcpPasteCallback(false)`) no grupo "Concluir OAuth pelo ESP32": leem a URL da pagina de erro (`127.0.0.1/oauth/callback?...`) pela area de transferencia e concluem a autorizacao pelo ESP32/Supabase.
  - Novo botao **Abrir autorizacao em nova aba** (`mcpOpenLastAuth`, `#mcpAuthOpenBtn`): quando o navegador bloqueia a janela de autorizacao e o relay local nao responde, a pagina nao navega mais para `127.0.0.1` (evitando perder o formulario no celular); guarda a ultima URL de autorizacao (`mcpLastAuthUrl`) e permite abri-la com um toque.
  - Textos de ajuda e avisos (`renderMcp`, `mcpHandleOAuthResult`, `mcpOpenAuth`, `mcpConnectUrl`, `mcpReconnect`) corrigidos: explicam que `127.0.0.1` e o aparelho que acessa, que o relay local so funciona no PC onde roda, e indicam a conclusao manual pelo ESP32. Removida a sugestao de Personal Access Token para o MCP e adicionada a orientacao de App MCP com acesso Publico (sem login).
- **Backend (`supabase/functions/_shared/mcp.ts`, funcao `mcp` publicada):**
  - `base44RedirectWarning` atualizado com o motivo real (`127.0.0.1` e o aparelho com o navegador; o Base44 recusa HTTPS do ESP32) e as alternativas (relay local no PC ou conclusao manual pelo ESP32 com "Colar e abrir pelo ESP32").
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.68. **`firmware/src/agent_html.h`:** reconstruido (HTML 881.233 B, gzip 240.520 B, ASCII puro, JS validado).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1715680 B | `0ecb962546e1d0f4d0617a3b45e8ab953f7e20e007b70957a4109415fdacc7a6` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

## Verificacao

- `python firmware/scripts/build_web.py`: HTML 881.233 B, gzip 240.520 B, ASCII puro, JS validado.
- Teste Node dos helpers `mcpParseCallbackUrl`/`mcpEsp32CallbackUrl` com URL de retorno Base44 (`127.0.0.1:8787/oauth/callback?code=...&state=...&iss=...`): parametros preservados e URL do ESP32 montada.
- `python ferramentas/security-check.py`: 0 critico / 10 avisos conhecidos.
- Firmware 0.8.68 compilado (RAM 33,0% / 108.048 B, Flash 86,0% / 1.690.708 B), publicado por OTA (`verified:true`) e verificado ao vivo (`fw=0.8.68`, `backend=ready`, HTML com os novos botoes e marcadores).
