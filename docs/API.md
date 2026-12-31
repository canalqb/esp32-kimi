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
  "rssi": -42,
  "heap": 64948,
  "max_alloc": 31732,
  "heap_total": 301792,
  "psram": 0,
  "free_psram": 0,
  "max_alloc_psram": 0,
  "heap_free_blocks": 24,
  "heap_alloc_blocks": 549,
  "heap_largest": 31732
}
```

Desde o firmware 0.8.107, `heap`, `max_alloc`, `heap_total`, `psram`, `free_psram`, `max_alloc_psram`, `heap_free_blocks`, `heap_alloc_blocks` e `heap_largest` expoem memoria interna/PSRAM e blocos do heap (`heap_caps_get_info`); `psram=0` indica placa sem PSRAM.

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
| `device-auth` | POST | `{device_uid, mac, firmware_version, hardware_info, enroll_code?}` -> `{ok, device_id, device_uid, token, expires_at, config_url}` (dispositivo existente exige o mesmo MAC; novo dispositivo exige `DEVICE_ENROLL_CODE`) |
| `device-config` | GET (Bearer token) | Configuracoes, agentes, comandos pendentes, catalogo de modelos e estado da sincronizacao |
| `model-catalog` | GET | Lista de modelos ativos |
| `model-sync` | POST (Bearer token) | Forca sincronizacao do catalogo NVIDIA NIM |
| `ai-router` | POST (Bearer token) | `{model?, messages, temperature?, max_tokens?, top_p?}` -> `{ok, provider, model, content, usage, ms}`. Usa várias chaves do usuário por provedor (até 10) e troca automaticamente para a próxima em 401/402/403/429/quota (cooldown por chave). Sem `system` do cliente, aplica prompt humano padrão; respostas sem streaming e do motor de imagens passam por `cleanHumanReply` (`_shared/humanize.ts`) |
| `device-keys` | GET/POST (Bearer token) | Lista/salva/remove chaves de provedores do usuario (cifradas em AES-256-GCM no servidor; Drive recebe apenas metadados). Várias chaves por provedor (até 10): `action:set` aceita `label` (apelido) e evita duplicar; `action:del` aceita `credential_id` para remover uma chave (sem ele remove todas); `list` retorna `key_count` e `keys` |
| `tts` | POST | `{text?, chunks?, voice?, format? ('mp3'|'ogg'), voice_config?, state?, context?, voice_ticket?}` -> audio (`audio/mpeg` por padrao; `format: "ogg"` devolve `audio/ogg` Opus mono para mensagem de voz nativa do WhatsApp). Motor de Inteligencia Vocal (`docs/VOZ.md`): direcao emocional por frase, tags inline no Gemini, segmentacao/pausas, fallback e cache v5 em `esp32.tts_cache`; `libopus-wasm` para OGG/Opus. Headers `X-TTS-Voice/Provider/Model/Cache` e `X-Voice-Emotion/Emotion-Label/Delivery/Delivery-Label/Intensity/Segments/Applied/Approximate/Singing/Provider/Model/State/Note` (expostos via CORS). `stripForSpeech` aplica `cleanHumanReply` antes da síntese (sem regras, sessão, validação prévia ou ofertas) |
| `voice-config` | GET/POST (Bearer token) | Motor de Inteligencia Vocal por usuario (`CanalQb_AI/config/config_voz.json` no Drive + `esp32.voice_settings`/`voice_provider_configs`): acoes `catalog`, `get`/`list`, `ticket`, `settings`, `save`, `delete`/`del`, `test`. Catalogo de 12 provedores/servicos, provedor personalizado, tokens cifrados (nunca retornados), clonagem exige `clone_consent`. Guia em `docs/VOZ.md`. |
| `mcp` | GET (callback) / POST (Bearer token) | Servidores MCP remotos por usuario: config e segredos cifrados em `CanalQb_AI/config/config_mcp.json` no Drive; acoes `list`, `save_server`, `connect`/`reconnect`, `oauth_start`, `toggle_server`, `delete_server`, `dedupe_servers` (aliases `dedupe`/`cleanup_duplicates`), `set_tool`, `execute`, `audit`, `oauth_callback`, `catalog` (aliases `list_catalog`/`catalog_search`, com busca/filtros `q`, `kind`, `source`, `category`, `remote_only`, `page`, `limit` na tabela `esp32.mcp_catalog`; cada item retorna `sources` com todos os diretorios onde o MCP foi encontrado e o filtro `source` casa por `sources`, ex.: `glama` tambem retorna itens mesclados PulseMCP + Glama; 35.711 MCPs unicos apos deduplicacao entre diretorios) e `catalog_facets` (totais por fonte/tipo/categoria, contando `sources`); `normalizeConfig`/`save_server` deduplicam por URL normalizada (query params ordenados) e por mesmo host/caminho + nome normalizado (mesma URL reutiliza o ID existente em vez de criar `_2`, mescla duplicatas com query diferente e retorna HTTP 409 `duplicate_url` ao editar para colidir com outro servidor); callback OAuth em `/functions/v1/mcp/oauth/callback` (deploy `--no-verify-jwt`). Guia em `docs/MCP.md`. |
| `image-engine` | GET/POST (Bearer token) | Motor de imagens por usuario (`CanalQb_AI/config/config_imagens.json` no Drive + `esp32.image_provider_configs`/`esp32.media_files`): acoes `catalog`, `get`/`list`, `save`, `delete`/`del`, `settings`, `test`, `search`, `generate`, `auto`. Tokens cifrados (AES-256-GCM) e nunca retornados. A Unsplash respeita intervalo minimo de 80 s entre usos (`esp32.provider_rate_limits`, migracao 0023). Guia em `docs/IMAGENS.md`. |
| `doc-job` | POST (Bearer token) | Orquestrador em segundo plano de documentos Master Rules 9.6 (`esp32.doc_jobs`, migracao 0026): `start` (`prompt`, `client_id?`, `context?`, `github_repo?`, `webhook_url?`), `status`/`continue` (`job_id`), `result` (`job_id`, `offset?`, `limit?` ate 24 KB), `cancel` (`job_id`) e `list`. Gera ancora persistente e os 3 arquivos (`post-{slug}.html`, `post-{slug}-metadados.md`, `post-{slug}-thumbnails.json`) com validacao estrita, reparo direcionado e retomada automatica; publicacao externa opcional via GitHub Contents API (`GITHUB_TOKEN` + `DOC_ANCHOR_GITHUB_REPO`) ou webhook (`DOC_ANCHOR_WEBHOOK_URL`). Deploy `--no-verify-jwt`. |
| `media-stream` | GET/POST (Bearer token) | Player/streams do ESP32 e do Edge Player (`esp32.media_streams`): `action=list`, `register` (`url`/`drive_file_id`/`portal_id`/`title`, opcionais `codec_pref`, `codec_hints`, `codecs`, `video_codec`, `audio_codec`), `resolve` (`ref`: `stream:ID`, `[[canalqb_stream:ID]]`, `drive:ID`, URL direta, YouTube/Vimeo/Twitch/Dailymotion, HLS `.m3u8`, DASH `.mpd`, Netflix/DRM), `delete`, `import` (base64 ate 30 MB), `info`; `GET action=stream&id=...` ou `url=...` faz proxy com `Range`/HTTP 206. Codecs: respostas propagam `codecs`, `codec_hints`, `video_codec`, `audio_codec`, `codec_pref` e `codec_note` (video H.264/AVC, VP9, AV1, HEVC/H.265 + HDR/Dolby Vision; audio AAC, HE-AAC, xHE-AAC, E-AC-3/Dolby Digital Plus, AC-3, Opus, FLAC, MP3); DRM/Netflix retorna a lista de codecs negociaveis e `codec_note`. Deploy `--no-verify-jwt`. |

Todas as chamadas exigem o header `apikey` (anon key). As autenticadas (`device-config`, `model-catalog`, `model-sync`, `ai-router`, `device-keys`, `device-heartbeat`, `drive-*`, `portal-credentials`, `media-stream`) exigem `Authorization: Bearer <token do dispositivo>`.

### Endpoints HTTPS no dispositivo

- `GET /` - página do agente (chat com memória de 6 trocas, seletor de modelo e Edge Player lateral para vídeos/streams/portais/arquivos).
- `GET /config` - configurações do ESP32.
- `GET /api/status` - estado, `selected_model`, `last_model`, `models`, `turns`, `cfg_debug` e memoria (`heap`, `max_alloc`, `heap_total`, `psram`, `free_psram`, `max_alloc_psram`, `heap_free_blocks`, `heap_alloc_blocks`, `heap_largest`). Gerado sem `JsonDocument` (string direta) para reduzir fragmentacao.
- `GET /api/heap` - diagnostico detalhado do heap interno via `heap_caps_walk`: `heap`, `max_alloc`, `heap_total`, `psram`, `free_psram`, `max_alloc_psram`, `free_blocks`, `used_blocks`, `free_total`, `used_total`, `ge16k`, `ge32k`, `top_free` (12 maiores blocos livres) e `top_used` (12 maiores blocos alocados).
- `POST /api/chat` - `{ "message": "...", "model"?: "..." }` - responde `{ ok, reply, model }`. Corpo aceito ate ~8 KB (cobre 2000 caracteres com acentos em UTF-8).
- `POST /api/model` - `{ "model": "..." }` - troca o modelo ativo e grava na NVS.
- `POST /api/clear` - limpa a memória da conversa.
- `POST /api/reset` - apaga credenciais Wi-Fi e reinicia no portal AP.
- `POST /api/sessions` - proxy autenticado para a Edge Function `drive-sessions` em streaming (`HttpdBodyStream`, `stack_size` 20480), sem bufferizar corpo/resposta na RAM interna; acoes de sessoes, projetos, chamados, biblioteca e `project_context`/`shared_project_messages`.
- `POST /api/mcp` - proxy autenticado para a Edge Function `mcp` (acoes de configuracao/execucao de servidores MCP; corpo limitado a 4 KB; `execute` usa timeout de 90 s e 1 tentativa; demais acoes usam ate 3 tentativas com espera de heap contiguo `waitTlsHeap(24000, 2500)` antes do handshake TLS e log `mcp sem resposta` em falha final).
- `POST /api/images` - proxy autenticado para a Edge Function `image-engine` (configuracao, teste, pesquisa e geracao de imagens; corpo ate 16 KB; timeout de 90 s em `search`/`generate`/`auto`/`test`).
- `POST /api/voice` - proxy autenticado para a Edge Function `voice-config` (configuracao vocal, provedores, teste de voz e ticket assinado; corpo ate 16 KB; timeout de 90 s em `test`).
- `POST /api/doc-job` - proxy autenticado para a Edge Function `doc-job` (orquestrador em segundo plano do Master Rules 9.6; corpo ate 16 KB; timeout de 30 s em `start`/`status`/`cancel`/`list` e 45 s em `result`; 404 -> `not_deployed`).
- `GET /api/stream` - consulta streams/player: `action=info`, `list`, `resolve&ref=...`, `portal&portal_id=...` (via `portal-credentials` `stream`), `play&id=...`/`url=...` (redireciona para o proxy autenticado `media-stream`), `redirect=1` (302 direto para a origem). Aceita `id`, `url`, `ref`, `fmt` (`json`/`redirect`). Respostas `info`/`resolve`/`portal` propagam `codecs`, `codec_hints`, `video_codec`, `audio_codec`, `codec_pref` e `codec_note`.
- `POST /api/stream` - proxy autenticado para `media-stream` (`action=list|register|resolve|delete|import`) e `portal-credentials` (`action=portal_video|video`). Corpo ate 24 KB (arquivos maiores: upload no Drive/biblioteca e `register` com `drive_file_id`, ou Portal Engine local `/player/import` ate 30 MB); `import` usa timeout de 90 s; `register` aceita `url`, `drive_file_id`, `portal_id`, `title` e, opcionalmente, `codec_pref`, `codec_hints`, `video_codec` e `audio_codec`; as respostas propagam os codecs detectados.

### Edge Function `device-heartbeat`

`POST { uptime?, rssi?, ssid?, ip?, logs?: [{ level, message }] }` - autenticada pelo token do dispositivo. Atualiza `devices.last_seen` e insere até 20 logs em `esp32.device_logs` com metadados de rede. O firmware envia a cada 5 minutos.

`ai-router` responde com `provider`, `model` e `attempts` quando ha fallback. Se o modelo preferido falhar com 503/429/timeout, o proximo da cadeia e tentado automaticamente; modelos que falharam ficam em cooldown por 3 minutos. A chave DeepSeek direta informada em 16/12/2026 foi registrada como secret `DEEPSEEK_API_KEY`, mas a API oficial respondeu 401 (chave invalida) — o DeepSeek funciona via TokenRouter (`deepseek/deepseek-v4.1-flash-1017-free`).

### Novos endpoints no firmware 0.2.0 (HTTPS na porta 443)

- `GET /` — serve o **gate do Google Drive** (`setup_html.h`) enquanto Drive nao estiver conectado (e `skip=false`); apos conectar ou ativar modo limitado, serve a pagina do agente (`agent_html.h`) com modal de configuracoes.
- `GET /config` — redireciona `302` para `/?cfg=1` (abre o modal de configuracoes).
- `GET /api/prefs` — retorna preferencias salvas na NVS (`lang`, `enter`, variaveis do prompt mestre, tema/cores/fonte, notificacoes, tom, emoji, instrucoes, acesso externo e lista de tokens mascarados).
- `POST /api/prefs` — grava preferencias na NVS (`prefs`) e devolve o objeto atualizado.
- `GET /api/drive` — retorna estado do Google Drive (`connected`, `skip`, `account`, `folder`, `quota`, `error`) + resumo de rede/firmware.
- `POST /api/drive` — aceita `{"skip": true|false}`, `{"folder": "<url ou id>"}`, `{"action": "start"}` (chama `drive-oauth-start` no Supabase) ou `{"action": "check"}` (chama `drive-status`).
- `POST /api/token` — `{"action": "add", "name", "link", "value"}` ou `{"action": "del", "index"}`; grava na NVS (`toks`) e retorna apenas os valores mascarados.
- `GET /api/net/context` — contexto de rede do acesso: `same_network`, `client_ip`, `client_subnet`, `client_private`, `esp_ip`, `esp_subnet`, `esp_mask`, `esp_ipv6`, `gateway`, `ssid`, `wan_ip`, `same_wan`, `same_ipv6_prefix`, `scanner_target`, `scanner_source` (`esp32` ou `client-local-agent`), `scanner_note` e `note`. Quando `same_network=false`, o frontend usa o agente local (`ferramentas/network-local-agent.py`, `127.0.0.1:8775`) no dispositivo cliente para LAN/Wi-Fi/DLNA/inspect e não varre a rede de casa pelo ESP32.

### Edge Functions do Google Drive (codigo pronto em `supabase/functions/`, pendente deploy)

| Funcao | Metodo | Descricao |
|---|---|---|
| `drive-oauth-start` | POST (Bearer token) | Gera `state` em `esp32.drive_oauth_states` e retorna `auth_url` do Google OAuth (`drive.file`, `openid`, `email`, `profile`, `access_type=offline`, `prompt=consent`). |
| `drive-oauth-callback` | GET (Google redirect) | Troca `code` por tokens, grava em `esp32.drive_connections` e exibe pagina de confirmacao. |
| `drive-status` | GET (Bearer token) | Atualiza `access_token` via `refresh_token` se necessario, consulta `storageQuota` no Drive e retorna `{ok, connected, account, folder, scope, quota}`. |

Todas as chamadas as APIs do Google Drive feitas pelas Edge Functions (`device-keys`, `drive-status`, `drive-sessions`, `whatsapp-config`, `whatsapp-webhook`, `ai-router`, `image-engine`, `mcp`) usam o helper `driveFetch` (`supabase/functions/_shared/drive.ts`): em HTTP 401 ele forca a renovacao do `access_token` via `refresh_token` e repete a requisicao uma unica vez. Se a conta Google tiver sido revogada/desconectada, a resposta traz `Google Drive desconectado: reconecte sua conta Google no painel` em vez de `Drive POST HTTP 401`.

### Importacao de projeto Base44 e contexto de projeto (`drive-sessions`)

Acoes adicionadas em `drive-sessions` (autenticadas com o token do dispositivo):

| Acao | Descricao |
|---|---|
| `project_import_base44` | Importa um app do Base44 (via MCP ja conectado) para `CanalQb_AI/projetos/<nome>` e cria/atualiza o projeto compartilhado e uma sessao em `CanalQb_AI/sessoes/` vinculada (`project_id`, `project_drive_folder_id`, `source: "base44"`). Por padrao executa em segundo plano: cria um job em `esp32.import_jobs` (migracao 0024) e retorna `{ok, async:true, job_id, status:"running"}`. Com `sync:true` executa de forma sincrona (testes). Aceita `app_id`, `app_name`, `request_text` e `session_title`. Se houver varios apps sem correspondencia, retorna `code:"escolher_app"` com a lista. Le apenas ferramentas read-only do MCP (`list_user_apps`, `get_app_status`, `get_app_preview_url`, `list_branches`, `list_entity_schemas`, `list_directory`, `read_file`). |
| `project_import_status` | Consulta o job (`job_id`): retorna `status` (`running`/`done`/`error`), `result` e `error`. O painel faz polling a cada 2 s (ate 6 min). |
| `project_context` | Le o contexto do projeto (`instrucoes.md`, `readme.md`, `project.json`, `conhecimento/base44/base44_resumo.md`, `chat_historico.jsonl` e `historico.jsonl`) por `project_id` ou `drive_folder_id`, validando que a pasta esta em `CanalQb_AI/projetos`. Mescla o historico do Drive com `esp32.shared_project_messages` (dedupe por `role|ts|content`, ordenado por `ts`) e retorna `{ok, project, context, instrucoes_md, resumo_md, readme_md, project_json, messages, message_count}`; o `context` inclui `## Historico recente do projeto` e o painel injeta o contexto (limitado) no prompt do chat. |

Arquivos gerados no projeto: `project.json`, `instrucoes.md`, `readme.md`, `release.md`, `conhecimento/base44_resumo.md`, `conhecimento/base44_estrutura.md`, `conhecimento/base44_entidades.json`, `conhecimento/base44_readme.md`, `conhecimento/base44_manifest.json`, `conhecimento/base44_codigo.json` e os arquivos individuais em `conhecimento/base44/<caminho>`. A `previewUrl` do Base44 e sanitizada (sem `_preview_token`).

### Biblioteca e prefixo de data/hora nas sessoes (`drive-sessions`)

Acoes de biblioteca em `CanalQb_AI/biblioteca/` (autenticadas com o token do dispositivo):

| Acao | Descricao |
|---|---|
| `list_library` | Lista os arquivos da pasta `CanalQb_AI/biblioteca/`. |
| `upload_library` | Envia arquivo pequeno (`name`, `mime`, `content`). Com `replace:true`, procura arquivo existente de mesmo nome na pasta e atualiza o mesmo id no Drive; sem correspondencia, cria. |
| `init_upload_library` | Inicia upload resumable para arquivos grandes (`name`, `mime`, `size`, `origin?`, `replace:true`). Com `replace:true` e arquivo existente, retorna `upload_url` em modo `PATCH` para o mesmo id (`replaced:true`); o painel faz o `PUT` direto do navegador. |
| `read_library` | Le o conteudo de um arquivo da biblioteca (`file_id`). |
| `delete_library` | Remove um arquivo da biblioteca (`file_id`). |

Sessoes: `append` (novo titulo), `rename` e `project_import_base44` garantem o prefixo `YYYY-MM-DD HH:MM - ` no titulo (fuso `America/Sao_Paulo` no backend; o prefixo enviado pelo painel e preservado). `normSessionTitle` ignora o prefixo e o nome do arquivo no Drive (`sessionFilename`) nao inclui a data. `list_all`/`listSessions` mescla a pasta `CanalQb_AI/sessoes/` atual com a busca na conta inteira (`trashed = false and name contains '.jsonl'`), deduplica por nome em minusculas (preferindo `updated_at` mais novo / pasta atual), aplica `SESSION_NAME_RE` a arquivos fora da pasta e retorna ate 60 sessoes ordenadas por data decrescente.


### Novos Endpoints e Acoes (v0.8.124 - v0.8.127)

| Endpoint / Modulo | Metodo / Acoes | Descricao |
|---|---|---|
| `POST /maps` (`supabase/functions/maps/index.ts`) | `status`, `query`, `search_places`, `nearby`, `geocode`, `directions` | Proxy Google Maps Platform (Places New + Routes API) autenticado por dispositivo, com cache, cota em `esp32.maps_usage` (`0037`) e redacao de segredos. |
| `POST /tts` (`supabase/functions/tts/index.ts`) | `text`, `chunks`, `voice`, `format`, `voice_config` | Sintese vocal HD com 18 personalidades; valida `Authorization` / `x-device-token` quando enviado ou obrigatorio com `TTS_REQUIRE_AUTH=1` (`P28`). |
| `POST /portal-credentials` | `route_save`, `route_list`, `route_delete`, `challenge_submit`, `logs` | Persistencia de sessao cifrada (`0032`), rotas memorizadas, resolucao de OTP/captcha no edge e log de erros de portais. |
| `POST /whatsapp-config` | `delete_session`, `delete_chat`, `send_positive_reminder`, `authorize_contact`, `edit_contact`, `set_contact_status`, `update_profile_image`, `group_link_add/remove` | Moderacao completa, lembrete positivo por DDD/hora, foto de perfil, links de grupos e vinculo OAuth individual por numero (`0033`–`0036`). |
| `POST /drive-sessions` | `project_tree`, `project_read_file`, `project_write_file` | Arvore recursiva e editor split-view (`#projIde`) sincronizado com pastas/subpastas no Google Drive. |
| `/api/bluetooth/*` (`bluetooth/gateway/rest_api.py`, montado em `central_equipamentos`) | `GET /audit`, `POST /discover`, `GET /devices`, `POST /devices/{id}/services`, `POST /devices/{id}/read`, `GET/POST /devices/{id}/configuration`, `POST /devices/{id}/configuration/rollback`, `GET /diagnostics` | Gateway REST completo do modulo Bluetooth (BLE GATT + Classic SPP) com controle de permissoes em 5 niveis e fluxo de configuracao em 11 etapas. |
