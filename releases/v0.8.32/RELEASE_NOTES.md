# Firmware 0.8.32

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Simplifica o passo 1 do gate do Google Drive e automatiza a verificacao e a conexao. O texto longo e o botao manual **"Verificar conexao"** foram removidos: a verificacao roda automaticamente ao abrir a pagina e ao abrir o gate, mostrando `Verificando conexao...`; o botao **"Conectar Google Drive"** so aparece quando a verificacao retorna ok. Quando ok e ainda nao conectado, o frontend tenta um **OAuth silencioso** (`prompt=none`) em iframe oculto, reaproveitando a sessao/perfil Google ja presente no navegador: se o Google ja tiver consentimento, a conexao se completa sozinha via `/oauth-done`; se o Google exigir interacao, a falha e silenciosa e o botao de conectar aparece. A pagina `/oauth-done` agora detecta iframe e nao redireciona nem fecha a janela dentro dele.

## Mudancas

### Adicionado
- **OAuth silencioso (`firmware/web/agent.html`):** `trySilentOAuth()` chama `/api/drive` `start`, troca `prompt=consent` por `prompt=none` e carrega a URL em iframe oculto (`aria-hidden`, 1x1, fora da tela). Sucesso e detectado por `localStorage`/`BroadcastChannel` (`oauthComplete`); falha e suprimida sem toast/erro. Cooldown de 30 s em `sessionStorage` (`qb_oauth_silent_at`) e limpeza por `onload`/timeout (`silentOAuthCleanup`, `silentOAuthCancel`).
- **Estado de verificacao no gate:** `gateChecking`/`gateCheckPending` + estilo neutro `.gmsg.chk`; status `Verificando conexao...` durante o check e `Conectando automaticamente...` durante o OAuth silencioso.
- **Protecao contra eventos antigos:** `oauthComplete(ok,err,ts)` ignora eventos com `ts` anterior ao inicio do fluxo atual e os 3 handlers (`message`, `storage`, `BroadcastChannel`) passam `d.ts`.
- **Testes:** `scratch/test_0_8_32.js`, `scratch/verify_live_0_8_32.py` e `scratch/cdp_gate_0_8_32.py`.

### Alterado
- **Passo 1 do gate (`#gs1`):** removidos o paragrafo `hint` longo e o botao `onclick="checkGate()"`; `#gAuthBtn` nasce oculto (`style="display:none"`).
- **`renderGate()`:** `#gAuthBtn` so fica visivel quando `!ok && !gateChecking && !silentOAuthBusy && drvVerified && !drv.error`; mensagens de status/erro atualizadas conforme o estado.
- **`openGate()` e `checkGate()`:** abrir o gate marca `gateChecking=true` antes do primeiro render e chama `checkGate()`; o `checkGate` incrementa/decrementa `gateCheckPending` em `finally`, chama `trySilentOAuth()` quando `ok && !connected` e mantem o retry automatico de 12 s em falha.
- **`startOAuth()`:** cancela o OAuth silencioso (`silentOAuthCancel()`) e registra `oauthFlowStartedAt` para evitar conflito entre fluxos.
- **`/oauth-done` (`firmware/src/main.cpp`):** detecta `inFrame=window.self!==window.top` e nao executa `location.replace("/")` nem `window.close()` dentro de iframe.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.32. **`firmware/src/agent_html.h`:** reconstruido (HTML 687.175 B, gzip 192.023 B, ASCII puro, JS validado); `setup_html.h` gzip 4.797 B. **`scratch/test_wifi_audit.js`**, `test_0_8_30.js` e `test_0_8_31.js`: versao 0.8.32.

### Corrigido
- Excesso de informacao no passo 1 do gate e botao manual "Verificar conexao" que dependia de clique.
- Botao "Conectar Google Drive" aparecendo mesmo quando a verificacao ainda nao tinha retornado ok ou tinha falhado.
- Tentativa automatica de conexao usando a sessao Google do navegador (quando o Google permite login silencioso), sem poluir a tela com erro quando o Google exige interacao.

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B), Flash **82,4%** (1.621.032 B / 1.966.080 B); `firmware.bin` **1.645.744 B**; `build_web.py` OK (`agent_html.h` gzip 192.023 B, `setup_html.h` gzip 4.797 B).
- Testes Node: `test_0_8_30.js`, `test_0_8_31.js`, `test_0_8_32.js`, `test_chat_history.js`, `test_chat_ad.js`, `test_nav_hidden.js`, `test_auth_nav.js`, `test_guest_privacy.js`, `test_session_titles.js`, `test_wifi_audit.js` — todos OK.
- `ferramentas/security-check.py`: **0 critico(s)**, 10 avisos conhecidos.
- Verificacao ao vivo (`verify_live_0_8_32.py`): `/api/status` `fw=0.8.32`, `heap=102.856 B`, `max_alloc=47.092 B`, `backend=ready`; HTML LAN e publico 687.175 B (gzip) com marcadores do gate simplificado e do OAuth silencioso, sem `onclick="checkGate()"` nem o hint antigo; `/oauth-done` HTTP 200 (2.899 B) com `inFrame=window.self!==window.top`; `check` HTTP 200 (5,02 s) e `start` HTTP 200 (4,91 s, `auth_url` com `prompt=consent`).
- Chrome headless/CDP (`cdp_gate_0_8_32.py`): boot com check automatico (`drvVerified=true`) e tentativa silenciosa executada (`silentTried=true`, iframe limpo apos falha); gate aberto com `openGate()` mostra `Verificando conexao...` durante o check e depois o botao "Conectar Google Drive" visivel, sem botao manual e sem hint; durante check pendente o botao fica oculto; OAuth silencioso cria iframe oculto com `prompt=none` (sem `prompt=consent`) e status `Conectando automaticamente...`; falha via `storage` nao mostra toast/erro, remove iframe e devolve o botao; sucesso via `storage` conecta a conta (`teste@gmail.com`), fecha o gate e mostra toast "Login Google concluido"; 0 requisicoes a `127.0.0.1:8769`.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1645744 B | `52ae719b33747d0befceedd875354fff8c6111c2c9e0b04f54191c8c0df238fd` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
