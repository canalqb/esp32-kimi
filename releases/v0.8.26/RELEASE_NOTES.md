# Firmware 0.8.26

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Oculta os botoes **Autoconectar pareados**, **Explorador GATT / Dispositivos** e **Modulos e perifericos** do Bluetooth quando o usuario nao esta logado no Google Drive (classe `auth-only` + CSS `body:not(.logged-in)`), tanto na ramificacao lateral quanto no painel Bluetooth, e bloqueia `autoConnectBt()`/`openBtExplorer()` sem login.

## Mudancas

### Adicionado
- **Botoes Bluetooth restritos a login:** a ramificacao lateral (`renderBluetooth()`) marca `Autoconectar pareados`, `Explorador GATT / Dispositivos` e `Modulos e perifericos` com a classe `auth-only`, e o botao estatico `Autoconectar pareados` do painel Bluetooth recebe a mesma classe; o CSS ja existente `body:not(.logged-in) .auth-only{display:none!important}` os oculta para visitantes. Os botoes `Discovery Bluetooth` e `+ Parear manual` continuam disponiveis.
- **Guardas de funcao:** `autoConnectBt()` e `openBtExplorer()` retornam com aviso `Conecte o Google Drive primeiro` quando `drv.connected` e falso.
- **Teste `scratch/test_nav_hidden.js` (ampliado):** valida os marcadores `auth-only` dos tres botoes, o bloqueio de `openBtExplorer()` e `autoConnectBt()` sem login e a presenca da classe em `renderBluetooth()`.

### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.26.
- **`firmware/src/agent_html.h`:** reconstruido por `firmware/scripts/build_web.py` (HTML puro ASCII, JS validado; HTML 667.429 B, gzip 186.893 B).

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.016 B / 327.680 B), Flash **80,1%** (1.574.012 B / 1.966.080 B); `firmware.bin` **1.598.528 B**; `build_web.py`: ASCII puro + JS validado.
- Testes automatizados: `test_nav_hidden.js`, `test_auth_nav.js`, `test_guest_privacy.js`, `test_session_titles.js`, `test_wifi_audit.js` — todos OK.

### Verificacao ao vivo
- `/api/status`: `fw=0.8.26`, `heap=106.660 B` (final pos-testes `106.144 B`), `home_restricted=true` para visitante, `backend=ready`.
- HTML servido (gzip, 667.796 B): presentes `class="act ghost auth-only"` no botao do painel, `cBtn/eBtn/mBtn.className='sadd auth-only'` e guardas em `autoConnectBt`/`openBtExplorer`.
- - Navegador real (Chrome headless + CDP, perfil limpo, URL publica): visitante -> `Autoconectar pareados`, `Explorador GATT / Dispositivos` e `Modulos e perifericos` com `display:none` (ramificacao lateral e painel `pBtAdd`), enquanto `Discovery Bluetooth` e `+ Parear manual` seguem visiveis; `openBtExplorer('devices')` bloqueado com aviso `Conecte o Google Drive primeiro`; estado logado simulado -> os tres botoes aparecem (`flex` na ramificacao, `block` no painel).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1.598.528 B | `e95b69dc00e7ccc1f93c90b653d9eed068b24afbf330aaddd3fa2fbeb3f3332d` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
