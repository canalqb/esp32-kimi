# Firmware 0.8.14

- Data da release: 2026-12-22
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Gzip HTML (-394 KB Flash: 97,2% -> 77,2%), suporte a geracao/pesquisa extensa (streaming SSE no ai-router com TTFT/orcamento 84s, max_tokens 8192, timeout 92s, corte seguro em histAdd e continuacao automatica), OTA SHA-256/versao (#17/P16), Som discreto e Links compartilhados (P14), MCP/Skills honestos (P13), auditoria BT (E01), cofre AES-GCM Drive (#21/P15) e docs operacionais (P8).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1542544 B | `ebf412b8387595375df4daa1b73016399626e9fb3ca9636e6eefb522a63999cc` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
