# Firmware 0.8.123

- Data da release: 2026-12-29
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Acesso restrito para usuario nao logado: visitante ve apenas o Chat; menus e recursos de Chamados, Sessoes, MCP, Projetos, Rede, Bluetooth, Biblioteca, WhatsApp, Google Drive e Configuracoes ficam ocultos e bloqueados (auth-only + isLoggedIn/authRequired), mantendo o painel de anexos do chat (#pAdd) e o botao Conectar do Google Drive. Build PlatformIO OK (RAM 33,8%, Flash 93,5%, firmware.bin 1.864.016 bytes); gravado via COM3 com hash verificado; verificado ao vivo fw=0.8.123, state=connected, heap=111988, HTML 1.342.104 chars com marcadores auth-only/isLoggedIn/guestBlockedFlow.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1864016 B | `6cb0fcdeec4e4db7e9f88928dc2c597a0c9be2f7d2fa4978383f7f49ef1e6c7f` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
