# Firmware 0.8.70

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Esta release corrige o tratamento de imagens recebidas pelo WhatsApp (foto com ou sem legenda), elimina o travamento de respostas em audio por limite de CPU do Edge, melhora o tempo de resposta do chat e do WhatsApp, valida o MCP Base44 por usuario no Google Drive e torna a barra lateral do painel redimensionavel com tooltips completos.

## Mudancas

- **WhatsApp - imagens recebidas (`supabase/functions/whatsapp-webhook/index.ts`, `supabase/functions/whatsapp-config/index.ts`, migracao `0019_whatsapp_media.sql`):**
  - Novas colunas `media_file_id`, `media_type` e `media_mime` em `esp32.whatsapp_messages`.
  - O webhook detecta `image`, `sticker` e `document` com MIME `image/*` (PNG, JPEG, WEBP, GIF, BMP; ate 5 MB), baixa da Meta, salva em `CanalQb_AI/biblioteca/whatsapp/<contato|grupo>/` com `.txt` de metadados/legenda e envia a imagem ao modelo de visao como `image_url` (data URL base64), filtrando modelos por `VISION_MODEL_RE`.
  - Imagem sem legenda usa como pergunta a ultima mensagem de texto recente do mesmo chat (ate 180 s), resolvendo o caso "fale sobre essa imagem" enviado antes da foto; sem texto previo usa "Analise a imagem enviada.".
  - Imagens respondem em texto por padrao (mesmo com sessao em audio), a menos que o usuario peca voz explicitamente; falha de download/analise envia aviso amigavel e registra `status = 'error'`.
  - `FAST_CHAIN` ganhou `gemini-flash-lite-latest` como fallback rapido.
  - Mensagens presas em `processing` por mais de 3 minutos sao marcadas automaticamente como `error` (`processamento interrompido (limite de CPU/tempo)`).
- **WhatsApp - audio sem estourar CPU (`whatsapp-webhook`, funcao `tts`):**
  - Cada bloco de fala e sintetizado chamando a Edge Function `tts` (orcamento de CPU proprio e cache `tts_cache`) em paralelo (ate 3 blocos); os MP3 sao concatenados com `concatMp3`. O webhook nao usa mais `lamejs`, eliminando `CPU Time exceeded` (limite de 2 s/requisicao) que deixava respostas longas presas em `processing`.
- **Latencia (`supabase/functions/_shared/mcp.ts`, `supabase/functions/ai-router/index.ts`):**
  - Cache da configuracao MCP para o chat ampliado de 20 s para 300 s (reduz leitura do Drive no primeiro token; `invalidateMcpCache` continua ao salvar).
  - Timeouts de TTFT do `ai-router` em conversa normal reduzidos de 20 s/15 s para 15 s/12 s (mantidos 24 s/18 s em tarefas longas).
- **MCP Base44 (validado ao vivo):**
  - Configuracao individual por usuario em `CanalQb_AI/config/config_mcp.json` no Google Drive; execucao nas Edge Functions (`mcp`/`ai-router`), com o ESP32 apenas como proxy `/api/mcp`.
  - Servidor `base44` conectado (36 ferramentas); habilitadas 13 ferramentas somente leitura para uso automatico no chat (`base44_readme`, `list_user_apps`, `get_app_status`, `get_app_preview_url`, `list_branches`, `list_entity_schemas`, `query_entities`, `list_directory`, `read_file`, `grep`, `list_api_catalog`, `describe_api`, `list_connectors`); ferramentas de escrita permanecem desabilitadas.
  - Validado ao vivo: `list_user_apps` via `mcp` (632 ms) e via `ai-router` com chamada de ferramenta (`mcp_tools` ok, 642 ms); `base44_readme` via `mcp` (541 ms).
- **Frontend (`firmware/web/agent.html`):**
  - Barra lateral (`aside.side`) redimensionavel: alca `#sideRes` na borda direita, arrastar mouse/toque, setas do teclado (Shift = 32 px), duplo clique restaura 250 px; largura persistida em `localStorage` (`qb_side_w`) e no Drive (`prefs.side_w`); limites 200-520 px (mobile `min(...,86vw)`).
  - Tooltips completos (`initTips`): qualquer elemento da barra lateral mostra o texto completo ao passar o mouse, inclusive quando truncado.
  - Historico e detalhe de sessao do WhatsApp exibem `[Imagem]` e o link **Abrir imagem no Drive** quando `media_type = 'image'`/`media_file_id`.
- **Documentacao (`docs/WHATSAPP.md`):** secao de imagens recebidas, sintese via funcao `tts`, limpeza de `processing`, barra lateral redimensionavel e ajuda inicial atualizada.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.70. **`firmware/src/agent_html.h`:** reconstruido (HTML 887.304 B, gzip 242.389 B, ASCII puro, JS validado).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1717536 B | `e75bd4b59b0d88dcb6c83b8fa234b67601fcf21adb6ae8341d9256b52022cc59` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

## Verificacao

- `python firmware/scripts/build_web.py`: HTML 887.304 B, gzip 242.389 B, ASCII puro, JS validado.
- Teste ao vivo assinado (HMAC-SHA256) no `whatsapp-webhook`: imagem sem legenda registrada como `[imagem]` e imagem com legenda como `fale sobre essa imagem`, ambas com `status = registered_unauthorized` (telefone fora da allowlist), `media_type = image`, `media_mime` correto, `wa_media_id` preenchido e sem resposta; linha antiga em `processing` foi limpa automaticamente para `error` (`processamento interrompido (limite de CPU/tempo)`); dados de teste removidos.
- Funcao `tts` ao vivo: `Puck` (100.992 B) e `Aoede` (97.728 B) retornaram MP3 distintos (`audio/mpeg`).
- Visao via `ai-router` com `image_url` data URL (mesmo formato do webhook): HTTP 200, resposta coerente em 5,26 s com `gemini-2.5-flash`.
- MCP Base44 via `ai-router` com `use_tools`: chamada `mcp__base44__list_user_apps` concluida com `ok:true` em 642 ms; `base44_readme` concluido em 541 ms.
- `python ferramentas/security-check.py`: 0 critico / avisos conhecidos.
- Firmware 0.8.70 compilado (RAM 33,0% / 108.048 B, Flash 86,1% / 1.692.564 B), publicado por OTA e verificado ao vivo (`fw=0.8.70`, `backend=ready`, HTML com os marcadores da barra lateral redimensionavel e das imagens do WhatsApp).
