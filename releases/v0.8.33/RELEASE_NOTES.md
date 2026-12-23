# Firmware 0.8.33

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Oculta o botao **Configuracoes** (`#openCfgBtn`) enquanto o usuario nao estiver logado no Google Drive. A regra foi aplicada em CSS (`body:not(.logged-in) #openCfgBtn{display:none!important}`), na classe `auth-only` do proprio botao e no `syncAuthNav()`, que passa a alternar `#openCfgBtn` junto com Chamados/Projetos/Rede. Quando a sessao e verificada/conectada, o botao volta a aparecer normalmente.

## Mudancas

### Alterado
- **`firmware/web/agent.html`:** CSS `body:not(.logged-in) #openCfgBtn` adicionado a regra de ocultacao sem login; botao `<button class="cfgbtn auth-only" id="openCfgBtn" ...>`; `syncAuthNav()` agora inclui `openCfgBtn` na lista de IDs alternados por `drv.connected`.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.33. **`firmware/src/agent_html.h`:** reconstruido (HTML 687.231 B, gzip 192.045 B, ASCII puro, JS validado); `setup_html.h` gzip 4.797 B. **`scratch/test_wifi_audit.js`**, `test_0_8_30.js`, `test_0_8_31.js`, `test_0_8_32.js`: versao 0.8.33; `test_auth_nav.js` e `test_nav_hidden.js` cobrem `openCfgBtn`.

### Corrigido
- Botao "Configuracoes" visivel para visitantes sem login.

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B), Flash **82,5%** (1.621.048 B / 1.966.080 B); `firmware.bin` **1.645.760 B**; `build_web.py` OK (`agent_html.h` gzip 192.045 B).
- Testes Node: `test_0_8_30.js`, `test_0_8_31.js`, `test_0_8_32.js`, `test_0_8_33.js`, `test_chat_history.js`, `test_chat_ad.js`, `test_nav_hidden.js`, `test_auth_nav.js`, `test_guest_privacy.js`, `test_session_titles.js`, `test_wifi_audit.js` — todos OK.
- `ferramentas/security-check.py`: **0 critico(s)**, 10 avisos conhecidos.
- Verificacao ao vivo (`verify_live_0_8_33.py`): `/api/status` `fw=0.8.33`; HTML LAN e publico com a regra CSS, `auth-only` e `openCfgBtn` no `syncAuthNav`.
- Chrome headless/CDP (`cdp_cfg_0_8_33.py`): deslogado `#openCfgBtn` com `display:none` e `body` sem `logged-in`; apos mock de `drv.connected=true` + `syncAuthNav()` o botao aparece; ao voltar para deslogado some novamente; 0 requisicoes a `127.0.0.1:8769`.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1645760 B | `57e4f41547bac893177482020aae364b5114fb24d7cb972df40de11f4e3ae378` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
