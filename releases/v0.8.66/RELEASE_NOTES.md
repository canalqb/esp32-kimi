# Firmware 0.8.66

- Data da release: 2026-12-24
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Corrige a sintese de voz que devolvia uma unica voz generica para quase todas as opcoes (causada pelo fallback ao TTS do Google Tradutor quando o cota do `gemini-2.5-flash-preview-tts` acabava) e reduz o tempo de resposta do audio no chat e no WhatsApp. O backend agora usa a cadeia de modelos Gemini 3.x (`gemini-3.8-flash-lite-tts`, `gemini-3.8-flash-tts`, `gemini-3.1-flash-tts-preview`, `gemini-2.5-flash-preview-tts`), com cotas separadas por modelo, cooldown automatico em 429 e cache v2. O chat toca a resposta em blocos (primeiro trecho curto + prefetch dos seguintes) e o WhatsApp sintetiza blocos em paralelo e envia um unico MP3 concatenado.

## Mudancas

- **Backend (`supabase/functions/_shared/audio.ts`, funcoes `tts` e `whatsapp-webhook` publicadas):**
  - Cadeia de modelos Gemini TTS 3.x com fallback entre modelos e cooldown de 10 min por modelo em 429/cota (24 h em 404/nao suportado).
  - Parser de WAV (`parseWavPcm`: 8/16/24/32-bit, mono/estéreo) e decodificador `decodeGeminiAudio` para `audio/wav`, `audio/mpeg` e PCM L16 (`rate=` do mime), sempre convertendo para MP3 com `lamejs`.
  - Fallback para o TTS generico do Google Tradutor desligado por padrao; so e usado com `TTS_ALLOW_TRANSLATE_FALLBACK=1`.
  - `concatMp3` remove ID3v2 de cada parte e junta os blocos em um unico MP3.
  - Cache do endpoint `tts` passa a usar chave v2 (`v2|voz|texto`), ignorando entradas antigas geradas pela voz generica; cabecalho `X-TTS-Model` informa o modelo usado.
  - `whatsapp-webhook`: resposta dividida em blocos de 420 caracteres, sintese em paralelo (ate 3 simultaneos), concatenacao em um unico audio e envio; se todos os modelos falharem, envia a resposta em texto com aviso.
- **Frontend (`firmware/web/agent.html`):**
  - `speakText` sintetiza e toca em blocos: primeiro trecho de ate 160 caracteres para comecar a falar antes, demais blocos de ate 420 caracteres com prefetch do proximo enquanto o atual toca.
  - Cache local de audio ampliado para 32 blobs; fallback para voz local do aparelho apenas se a voz HD falhar; aviso de toque para liberar audio quando o navegador bloquear reproducao.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.66. **`firmware/src/agent_html.h`:** reconstruido (HTML 876.746 B, gzip 239.500 B, ASCII puro, JS validado).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1714656 B | `3fc4904803b8aed231bce8c9b9d75caf97c5aeaf8e8a4dfb59991edb4704c358` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
