# API

## Dispositivo (HTTPS, porta 443, modo estacao)

### `GET /`
Pagina do agente (chat). Retorna HTML com menu lateral: Nova conversa, pesquisa na conversa, Chat, Modelos, Diagnostico, Configuracoes e itens que dependem do backend (Sessoes, Projetos, Biblioteca, Plugins, MCP, Skills) marcados como indisponiveis.

### `GET /config`
Pagina de configuracoes com menu por secoes: Dispositivo, Modelos, Rede Wi-Fi, Acesso externo, Provedores, Diagnostico e Sobre. Retorna HTML.

### `GET /api/status`
```json
{
  "model": "ESP32-S3",
  "mac": "64:E8:33:72:6D:C0",
  "fw": "0.1.5",
  "uptime": 120,
  "agent_model": "moonshotai/kimi-k3.1-pro",
  "selected_model": "deepseek/deepseek-v4.1-flash-1017-free",
  "last_model": "deepseek/deepseek-v4.1-flash-1017-free",
  "turns": 2,
  "cfg_debug": "model_list-size=25 parsed=25",
  "models": ["..."],
  "backend": "ready",
  "state": "connected",
  "ssid": "Vivian",
  "ip": "192.168.0.15",
  "rssi": -42
}
```

Campo opcional `drive` (contrato com o backend, ainda nao implementado):
```json
"drive": {
  "connected": true,
  "account": "usuario@gmail.com",
  "folder": "CanalQb_AI",
  "scope": "drive.file",
  "auth_url": "https://.../drive-oauth-start"
}
```
Quando `drive` nao vem, as telas de Sessoes, Projetos, Biblioteca e Google Drive mostram **nao conectado** — nada e simulado.

### `POST /api/chat`
Corpo: `{"message": "sua pergunta"}` (ate 8192 bytes; a interface limita a 2000 caracteres).
Resposta: `{"ok": true, "reply": "..."}` ou `{"ok": false, "error": "..."}`.

### `POST /api/model`
Corpo: `{"model": "provedor/modelo"}`. Define e **persiste na NVS** o modelo ativo (sobrevive a reinicializacao).
Resposta: `{"ok": true, "model": "..."}` ou `{"ok": false, "error": "modelo nao disponivel"}` quando o modelo nao esta no catalogo recebido do backend.

### `POST /api/reset`
Apaga a rede salva e reinicia no modo de configuracao.

## Portal de configuracao (HTTP, porta 80, somente no AP `192.168.4.1`)

- `GET /` - portal HTML
- `GET /api/scan` - redes visiveis (SSID, RSSI, seguranca, canal)
- `POST /api/connect` - `{ssid, pass, security, hidden, eapMethod, identity, username, eapPass, caCert, clientCert, clientKey, staticIp, ip, gateway, netmask, dns1, dns2, useProxy, proxyHost, proxyPort, proxyUser, proxyPass, captive}`
- `POST /api/reset` - apaga credenciais
- `GET /api/status` - estado

## Backend Supabase (Edge Functions)

Base: `https://ouwaaeiqemiguqdmwnib.supabase.co/functions/v1`

| Funcao | Metodo | Descricao |
|---|---|---|
| `device-auth` | POST | `{device_uid, mac, firmware_version, hardware_info}` -> `{ok, device_id, device_uid, token, expires_at, config_url}` |
| `device-config` | GET (Bearer token) | Configuracoes, agentes, comandos pendentes, catalogo de modelos e estado da sincronizacao |
| `model-catalog` | GET | Lista de modelos ativos |
| `model-sync` | POST | Forca sincronizacao do catalogo NVIDIA NIM |
| `ai-router` | POST (Bearer token) | `{model?, messages, temperature?, max_tokens?, top_p?}` -> `{ok, provider, model, content, usage, ms}` |

Todas as chamadas exigem o header `apikey` (anon key). As autenticadas exigem `Authorization: Bearer <token do dispositivo>`.

### Endpoints HTTPS no dispositivo

- `GET /` - página do agente (chat com memória de 6 trocas e seletor de modelo).
- `GET /config` - configurações do ESP32.
- `GET /api/status` - estado, `selected_model`, `last_model`, `models`, `turns` e `cfg_debug`.
- `POST /api/chat` - `{ "message": "...", "model"?: "..." }` - responde `{ ok, reply, model }`. Corpo aceito ate ~8 KB (cobre 2000 caracteres com acentos em UTF-8).
- `POST /api/model` - `{ "model": "..." }` - troca o modelo ativo e grava na NVS.
- `POST /api/clear` - limpa a memória da conversa.
- `POST /api/reset` - apaga credenciais Wi-Fi e reinicia no portal AP.

### Edge Function `device-heartbeat`

`POST { uptime?, rssi?, ssid?, ip?, logs?: [{ level, message }] }` - autenticada pelo token do dispositivo. Atualiza `devices.last_seen` e insere até 20 logs em `esp32.device_logs` com metadados de rede. O firmware envia a cada 5 minutos.

`ai-router` responde com `provider`, `model` e `attempts` quando ha fallback. Se o modelo preferido falhar com 503/429/timeout, o proximo da cadeia e tentado automaticamente; modelos que falharam ficam em cooldown por 3 minutos. A chave DeepSeek direta informada em 16/12/2026 foi registrada como secret `DEEPSEEK_API_KEY`, mas a API oficial respondeu 401 (chave invalida) — o DeepSeek funciona via TokenRouter (`deepseek/deepseek-v4.1-flash-1017-free`).
