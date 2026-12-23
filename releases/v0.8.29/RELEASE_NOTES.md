# Firmware 0.8.29

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Amplia os tempos de resposta para reduzir o erro **"Erro: sem resposta do servidor."** em respostas lentas e auditorias: no ESP32, o timeout normal para o `ai-router` sobe de 65 s para **75 s** (95 s em tarefas longas) e o retry deixa de repetir depois de um timeout longo, evitando dobrar a espera. No `ai-router` (código local, **deploy pendente** por PAT do Supabase inválido), o idle timeout sobe de 16 s/20 s para **30 s/40 s**, o TTFT primário/fallback sobe para 20 s/24 s e 15 s/18 s, o orçamento de tarefa longa detectada sobe de 58 s para 62 s, e provedores que respondem JSON direto passam a usar o idle timeout (não o TTFT) durante a leitura do corpo.

## Mudancas

### Adicionado
- **Timeouts do ESP32 (`firmware/src/main.cpp`):** `callAgent` passa de `longTask ? 92000 : 65000` para `longTask ? 95000 : 75000`; `streamAgentToHttps` passa de `longTask ? 95000 : 65000` para `longTask ? 95000 : 75000` (`secTimeout` 80 s normal / 100 s longa).
- **Retry inteligente (`sbRequestRaw` e `streamAgentToHttps`):** cada tentativa mede o tempo gasto; falhas rápidas (ate 12 s, como TLS/conexao) continuam tendo nova tentativa, mas um timeout longo (>12 s) retorna o erro imediatamente em vez de repetir e dobrar a espera (ex.: 75 s + 75 s).
- **Idle timeout ampliado no `ai-router` (`supabase/functions/ai-router/index.ts`, local):** `idleMs` 16 s -> **30 s** (normal) e 20 s -> **40 s** (tarefas longas); `ttftPrimaryMs` 18 s/22 s -> **20 s/24 s**; `ttftFallbackMs` 14 s/16 s -> **15 s/18 s**; `totalBudgetMs` de `isLong` 58 s -> **62 s** (mantidos 52 s normal e 84 s `explicitLong`). No caminho de provedor que responde JSON direto (nao-streaming), o timer e trocado para `idleMs` antes de `r.text()`, evitando abortar no TTFT uma geracao que so chega no fim.

### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.29.
- **`scratch/test_wifi_audit.js`:** verificacao de versao atualizada para 0.8.29.
- **`firmware/src/agent_html.h`:** inalterado (HTML 676.132 B, gzip 189.199 B).

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.016 B / 327.680 B), Flash **80,2%** (1.576.640 B / 1.966.080 B); `firmware.bin` **1.601.152 B**; `test_chat_history.js` e `test_wifi_audit.js` OK.
- Deploy `ai-router`: tentado via `python scratch/sb_cli.py functions deploy ai-router --project-ref ouwaaeiqemiguqdmwnib --no-verify-jwt --yes`; o Supabase retornou **401 `Invalid access token`** (PAT atual invalido/expirado). A alteracao local do `ai-router` esta pronta e precisa ser publicada quando houver um PAT valido.

### Verificacao ao vivo
- `/api/status`: `fw=0.8.29`, `heap=106.648 B` (final pos-testes `105.752 B`), `home_restricted=true` para visitante, `backend=ready`.
- HTML servido (gzip, LAN 676.132 B / publico 676.499 B): marcadores do historico do chat e `/ads.txt` presentes.
- Chat ao vivo apos a gravacao: streaming `HTTP 200 text/event-stream` (cabecalho em 5,09 s, primeiro byte 5,38 s, total 7,12 s, `done ok:true` com `gemini-2.5-flash`) e nao-streaming `HTTP 200 application/json` (10,23 s, `reply:"Ok."`), sem erro.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1.601.152 B | `264c7cb82112dd1b7bc156e01487459c4be329cbf96fcb890ad219b18dba0866` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
