# Firmware 0.8.15

- Data da release: 2026-12-22
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Migracao 0009 aplicada (P9); Scanner do visitante S2/S4/S6/S7 (CIDR /22 com bloqueio 127/8 e publicos, rate limit/auditoria, Camada C no navegador, ordenacao/filtro/CSV e rotulo Sem resposta); Wi-Fi Fast Roaming passivo 802.11r/k/v W1-W8 (wifi_roaming.h com MDIE 54, RM 70, ExtCap 127, fila FreeRTOS, Modo Compatibilidade/Completo 2,4 GHz, UI e UDP compacto porta 4210).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1561488 B | `916700d0d4f3975e38f44cea3ae2ab1355509fe82f83b0234a08bcd861952925` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
