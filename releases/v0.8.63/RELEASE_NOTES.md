# Firmware 0.8.63

- Data da release: 2026-12-24
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Correcao dos icones dos botoes para SVG inline, novo botao **Usar arquivo** no prompt do chat, comando `/biblioteca` (e `/biblioteca <filtro>`) que abre um modal da Biblioteca dentro do corpo da conversa e acao **Usar** que importa o conteudo de texto do arquivo direto para o prompt (ou a referencia/link do Drive para imagens e binarios). Backend `drive-sessions` ganha a acao `read_library`.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1709904 B | `0b12822e8db32a2dd388328a473212e8b836fd80ff3f1f4ed7774d31c20b837c` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
