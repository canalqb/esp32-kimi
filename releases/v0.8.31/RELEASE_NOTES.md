# Firmware 0.8.31

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Corrige a falha intermitente **"sem resposta do servidor"** ao iniciar o login Google (`POST /api/drive` `action=start`). A causa era o TLS de saída do ESP32 (`WiFiClientSecure` + `HTTPClient` para o Supabase) falhando de forma transitória quando havia mais de um contexto mbedTLS ativo (heartbeat/config em segundo plano concorrendo com o handler HTTP) ou quando a renovação de token do dispositivo falhava; o handler devolvia um erro genérico sem diagnóstico. Agora todas as chamadas TLS de saída são **serializadas por um mutex recursivo**, o `start` usa timeout menor com mais tentativas (`15 s / 4`), faz um retry extra em `5xx`/resposta vazia, o frontend tenta novamente automaticamente uma vez no modal ("Conexão instável. Tentando novamente...") e os erros trazem diagnóstico (`detail`, `code`, `heap`, `max_alloc`) e `/api/status` expõe `max_alloc`.

## Mudancas

### Adicionado
- **Diagnóstico de falha TLS (`firmware/src/main.cpp`):** `sbRequestRawUnlocked` registra `sbLastFail` (`begin`, `http`, `auth_renovar`, `tls_ocupado`), `sbLastCode`, `sbLastHeap` e `sbLastMaxAlloc`; `sbFailJson()` devolve `{"ok":false,"error":...,"detail":...,"code":...,"heap":...,"max_alloc":...}` em `/api/drive` (`start`, `check`, `status`) e grava aviso em `queueLog`.
- **`/api/status`:** novo campo `max_alloc` (`ESP.getMaxAllocHeap()`) para acompanhar a maior alocação contígua disponível.
- **Retry no modal OAuth (`firmware/web/agent.html`):** `startOAuth()` tenta até 2 vezes quando o erro é transitório (HTTP >= 500, status 0, exceção de rede ou mensagem `sem resposta|resposta vazia|falha|conex|rede|timeout|tente novamente`), mostra `Conexão instável. Tentando novamente...` por 900 ms e respeita cancelamento (`cancelOAuth()` / conclusão por storage) sem deixar `oauthBusy` preso.
- **Testes:** `scratch/test_0_8_31.js`, `scratch/verify_live_0_8_31.py`, `scratch/cdp_oauth_retry_0_8_31.py` e `scratch/probe_chat_0_8_31.py`.

### Alterado
- **Serialização do TLS de saída:** `sbRequestRaw` agora é um wrapper com `SemaphoreHandle_t sbTlsMutex` (mutex recursivo, criado em `setup()` e de forma lazy) e contador `sbTlsActive`; todas as chamadas ao Supabase (`deviceAuth`, `fetchDeviceConfig`, `sendHeartbeat`, `/drive-oauth-start`, `/drive-status`) passam por ele. Heartbeat e refresh periódico de config são pulados enquanto `sbTlsActive > 0`. Timeout de aquisição do mutex: 30 s (`code=-100`, `detail=tls_ocupado`).
- **Timeouts e tentativas:** `deviceAuth` 20 s/2; `fetchDeviceConfig` 25 s/2; `sendHeartbeat` 15 s/2; `drive-oauth-start` 15 s/4 (+ retry extra após 700 ms e `waitBgTls()` se `code>=500` ou resposta vazia, e retry 401 após `deviceAuth(true)`); `drive-status` 25 s/3.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.31. **`firmware/src/agent_html.h`:** reconstruído (HTML 684.427 B, gzip 191.343 B, ASCII puro, JS validado). **`scratch/test_wifi_audit.js`:** versão 0.8.31.

### Corrigido
- Erros `"sem resposta do servidor"` / `"Não foi possível iniciar o login: sem resposta do servidor"` ao conectar o Google Drive, causados por falha transitória de TLS de saída (concorrência de contextos mbedTLS / renovação de auth) sem retry suficiente e sem diagnóstico.
- Falhas de `/api/drive` agora retornam diagnóstico objetivo (`detail`, `code`, `heap`, `max_alloc`) em vez de apenas a mensagem genérica.

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B), Flash **82,4%** (1.620.232 B / 1.966.080 B); `firmware.bin` **1.644.944 B**; `build_web.py` OK (`agent_html.h` gzip 191.343 B, `setup_html.h` gzip 4.797 B).
- Testes Node: `scratch/test_0_8_31.js`, `test_chat_history.js`, `test_chat_ad.js`, `test_nav_hidden.js`, `test_auth_nav.js`, `test_guest_privacy.js`, `test_session_titles.js`, `test_wifi_audit.js` — todos OK.
- `ferramentas/security-check.py`: **0 crítico(s)**, 10 avisos conhecidos (e-mail pessoal em docs/config e `senha_padrao_ap` documentada).
- Verificação ao vivo (`verify_live_0_8_31.py`): `/api/status` `fw=0.8.31`, `heap=103.140 B`, `max_alloc=59.380 B`, `backend=ready`; HTML LAN e público 684.427 B (gzip) com os marcadores do retry no modal; **6/6** chamadas `POST /api/drive` `start` retornaram `ok=true` com `auth_url` (LAN 3,71–4,68 s; público 3,85–4,32 s; `heap` ~101–103 KB, `max_alloc` 42.996 B); `check` HTTP 200.
- Chat ao vivo (`probe_chat_0_8_31.py`): `POST /api/chat` HTTP 200 em 7,12 s (`model=gemini-2.5-flash`, `reply="Ok."`); heap voltou a 100.868 B após alguns segundos (sem vazamento aparente).
- Chrome headless/CDP (`cdp_oauth_retry_0_8_31.py`): primeira chamada mockada com `sem resposta do servidor` mantém o modal aberto e exibe "Conexão instável. Tentando novamente..."; segunda chamada real abre o popup para `accounts.google.com`, status "Aguardando aprovação no Google...", `oauthErr` vazio e link "Abrir login nesta aba"; evento `storage` de conclusão fecha o modal e mostra toast; cancelar durante o retry não deixa `oauthBusy` preso; 0 requisições a `127.0.0.1:8769`.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1644944 B | `5f0fc6585c165f11ecfa7806d9ae8fb1125d590b5cc3f6d5a39d0908239dc8fb` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
