# Firmware 0.8.64

- Data da release: 2026-12-24
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Colar imagens no prompt do chat com Ctrl+V ou botao direito (inclusive imagens copiadas de outros sites), com previa em chips, botao **Colar imagem copiada** no menu `+`, envio junto ao texto e visao pela IA. A imagem e comprimida no navegador (ate 1280 px, JPEG) quando necessario, enviada para `CanalQb_AI/biblioteca` no Google Drive e referenciada na mensagem por `[[canalqb_img:<id>]]`; o backend `ai-router` baixa a imagem do Drive e a envia ao modelo com suporte a visao. Inclui retry para falhas transitorias do proxy `/api/sessions` e log de diagnostico no firmware.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1713040 B | `f31ae72f4d7ebe5e3a48121558b326a49f0d92d1fd90f5b5e57e1eac876bf9e0` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
