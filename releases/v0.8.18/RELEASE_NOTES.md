# Firmware 0.8.18

- Data da release: 2026-12-22
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Correção definitiva da sobrecarga/TLS concorrente no chat (SSE estável com heap ~116 KB, Connection: close e buffer de sessões dinâmico) + formato obrigatório de criação de documentos (HTML, DOCX, MD, TXT, JSON, CSV, SVG) sincronizado com link do Google Docs configurável em Configurações > Personalização

## Mudanças

### Corrigido
- **TLS concorrente e heap no chat (`sem resposta do servidor.`):** `bgTlsBusy` + `waitBgTls()` serializam TLS de fundo com o `httpd`; helpers JSON mínimos substituem `JsonDocument`/`String` grandes em `sbRequest`, `callAgent`, `httpsChatHandler` e `SseForwardStream`; `Connection: close` em todas as respostas HTTPS evita que conexões keep-alive do Cloudflare prendam sessões TLS e heap; `httpsSessionsPostHandler` passou a alocar o buffer sob demanda (`malloc`/`free` + `sbRequestRaw`), removendo `sbuf[24576]` estático. RAM estática: 37,3% → **29,8%**; heap livre de boot: ~92 KB → **~116 KB**.

### Adicionado
- **Formato obrigatório de criação de documentos:** regras embutidas `DOC_FORMAT_RULES_DEFAULT` (prompt mestre v9.6) injetadas em `buildClientPrompt()` via `docFormatPromptBlock()` (`MAX_SYS=6500`); campo `#pDocFormatUrl` em **Configurações > Personalização** com botões **Atualizar regras** (download `export?format=txt` via CORS + extração de versão/digest) e **Abrir link**; cache em `localStorage`, Drive e NVS (`doc_format_url`, `doc_format_rules`, `doc_format_rules_url`, `doc_format_version`, `doc_format_rules_at`) e fallback embutido.

### Verificação ao vivo
- `/api/status`: `fw=0.8.18`, `heap=116.372 B`, `home_restricted=true` para visitante; SSE `text/event-stream` com deltas + `done.ok=true`; JSON não-stream OK; 4/4 requisições rápidas alternadas OK; `/api/drive` check OK (`connected=true`); `/api/knowledge` OK (10 docs, 2.473 chunks).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1587808 B | `40d441ff2e66a490ae672bac889acd16abfd989bf6089e141871659261cef852` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
