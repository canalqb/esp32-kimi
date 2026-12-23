# Firmware 0.8.35

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

O card fixo de publicidade do chat (`#chatAd`) nao exibe mais o placeholder "Anuncio do Google AdSense / Espaco reservado para publicidade / Abrir configuracoes". Agora ele so e criado quando existe um Ad Slot numerico configurado e permanece oculto ate o Google AdSense preencher o bloco (`data-ad-status="filled"`). Se o bloco ficar `unfilled`, se o script falhar ou se o slot estiver vazio, o card fica oculto/removido. Assim, nada de publicidade aparece em https://esp32.canalqb.com.br/ enquanto nao houver anuncios reais sendo entregues.

## Mudancas

### Alterado
- **`firmware/web/agent.html`:** `chatAdConfig` exige Ad Slot numerico (`/^\d{6,20}$/`); `syncChatAd` removido o branch de placeholder, o card nasce sem `.on` e o `MutationObserver` adiciona `.on` somente em `data-ad-status="filled"` (remove em `unfilled`); `adsFailed` remove o card; `initAdSense` exige slot numerico para a barra inferior; CSS `.chat-ad-ph` removido.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.35. **`firmware/src/agent_html.h`:** reconstruido (HTML 688.939 B, gzip 192.625 B, ASCII puro, JS validado); `setup_html.h` gzip 4.797 B.

### Corrigido
- O card de anuncio do chat mostrava um placeholder de configuracao mesmo sem anuncio preenchido.

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B), Flash **82,5%** (1.621.624 B / 1.966.080 B); `firmware.bin` **1646336 B**; `build_web.py` OK (`agent_html.h` gzip 192.625 B).
- Testes Node: 13 suites OK (`test_chat_ad.js` cobre sem placeholder, oculto ate `filled`, visivel em `filled`, oculto em `unfilled`, removido sem slot/slot invalido/local IP/adsFailed).
- `ferramentas/security-check.py`: **0 critico(s)**, 10 avisos conhecidos.
- Verificacao ao vivo (`verify_live_0_8_35.py`): `/api/status` `fw=0.8.35`, heap 58.312 B, `max_alloc` 31.732 B, `backend=ready`; HTML LAN 688.939 B e publico 689.306 B sem placeholder; `/ads.txt` HTTP 200.
- Chrome headless/CDP (`cdp_chat_ad_0_8_35.py`): sem `#chatAd` ao carregar; com slot o card nasce oculto, aparece em `filled`, oculta em `unfilled` e e removido sem slot; 0 excecoes; 0 requisicoes a `127.0.0.1:8769`.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1646336 B | `9b29432a5c726d3d419ef6a01c0d30303b02af804c5a2e2c9f583cbf7940d6e3` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
