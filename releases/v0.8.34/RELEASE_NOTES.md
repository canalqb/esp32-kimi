# Firmware 0.8.34

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Ao sair da conta Google, a pagina agora sai do estado logado imediatamente, sem precisar de refresh manual. O logout e otimista: a UI e limpa na hora (botoes/nav ocultos, banner visivel, `qb_drive` removido, toast `Desconectando conta Google...`), o disconnect e enviado em segundo plano com `keepalive:true` via `driveFetchNow` (sem depender da fila `apiQueue`) e, em sucesso, os dados da conta sao zerados (`resetUiLoggedOut`: chat volta ao greeting, sessoes/projetos/biblioteca/portais/`qb_tree` limpos). Em falha, o estado logado e restaurado com aviso. A flag `qb_manual_logout` (`sessionStorage`) e o epoch `driveEpoch` impedem respostas antigas e o OAuth silencioso (`prompt=none`) de religar a conta apos um logout manual.

## Mudancas

### Alterado
- **`firmware/web/agent.html`:** `performDriveLogout`, `resetUiLoggedOut`, `driveFetchNow`, `setManualLoggedOut`; `logoutGoogleOAuth` e `disconnectDrive` usam o novo fluxo; `checkGate`/`keepDriveAlive`/`trySilentOAuth` com guarda de epoch e flag `manualLoggedOut`; loaders com guarda `if(!drv.connected)return`.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.34. **`firmware/src/agent_html.h`:** reconstruido (HTML 689.872 B, gzip 192.787 B, ASCII puro, JS validado); `setup_html.h` gzip 4.797 B. **`scratch/test_wifi_audit.js`**, `test_0_8_30.js`, `test_0_8_31.js`, `test_0_8_32.js`, `test_0_8_33.js`: versao 0.8.34; `test_0_8_34.js` e `test_nav_hidden.js` cobrem o logout.

### Corrigido
- Ao sair da conta Google, a pagina continuava no estado logado ate dar refresh manual.

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B), Flash **82,5%** (1.621.784 B / 1.966.080 B); `firmware.bin` **1.646.496 B**; `build_web.py` OK (`agent_html.h` gzip 192.787 B).
- Testes Node: `test_0_8_30.js`, `test_0_8_31.js`, `test_0_8_32.js`, `test_0_8_33.js`, `test_0_8_34.js`, `test_chat_history.js`, `test_chat_ad.js`, `test_nav_hidden.js`, `test_auth_nav.js`, `test_guest_privacy.js`, `test_session_titles.js`, `test_wifi_audit.js` — todos OK.
- `ferramentas/security-check.py`: **0 critico(s)**, 10 avisos conhecidos.
- Verificacao ao vivo (`verify_live_0_8_34.py`): `/api/status` `fw=0.8.34`, heap 102.876 B, `max_alloc` 42.996 B, `backend=ready`; HTML LAN e publico 689.872 B com os marcadores do logout.
- Chrome headless/CDP (`cdp_logout_0_8_34.py`): logout otimista confirmado antes do fetch resolver; reset de dados apos sucesso; rollback em falha; 0 requisicoes a `127.0.0.1:8769`; 0 excecoes.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1646496 B | `111fad72ea2274a243d703356e46ab78ff1569dd3347d5d7fd068f536f3356bf` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
