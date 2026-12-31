# Arquitetura

```
ESP32-S3 (firmware)                Supabase (Edge Functions)            Provedores de IA
-------------------                -------------------------            ----------------
Portal AP (192.168.4.1)  --Wi-Fi-->  device-auth  -> sessao bearer
Estacao HTTPS :443                    device-config -> config + catalogo  NVIDIA NIM (sync 12h)
  /            -> agente             model-catalog / model-sync          Ollama Cloud
  /config      -> configuracoes      ai-router     -> chat/completions   Gemini / OpenRouter
  /api/status                        (schema esp32, RLS, service_role)   TokenRouter / DeepInfra
  /api/chat  --------------------->  ai-router
```

## Fluxo de inicializacao do firmware

1. Le o perfil Wi-Fi salvo na NVS (`wifi_cfg`).
2. Sem perfil: sobe AP `Inteligencia CanalQb` (senha `1234567890Qb`), DNS cativo e portal HTTP na porta 80.
3. Ao conectar pelo portal, salva o perfil, mostra o IP e o contador de 5 s, reinicia.
4. Com perfil: conecta como estacao e inicia **apenas HTTPS** na porta 443 (certificado assinado pela `CanalQb Local CA`).
5. Ao conectar, carrega o token de dispositivo da NVS (`dev_cfg`) e chama `device-config` (que dispara a sincronizacao NVIDIA se passaram 12 h).
6. `POST /api/chat` -> `ai-router` com `{messages:[{role:"user",content}]}` -> resposta `{ok, content}`.
7. Sem conexao por 25 s apos o boot: reabre o portal de configuracao.

## Banco de dados (schema `esp32`)

12 tabelas: `devices`, `device_configs`, `wifi_profiles`, `ai_providers`, `ai_models`, `model_parameters`, `user_model_credentials`, `agent_configs`, `model_sync_history`, `device_logs`, `device_commands`, `device_sessions`.

- Apenas `service_role` acessa o schema; RLS habilitado em todas as tabelas.
- Sessoes de dispositivo: token aleatorio de 32 bytes entregue ao ESP32; o banco guarda apenas o hash SHA-256, com expiracao e revogacao.

## Componentes

- `firmware/` - PlatformIO (Arduino core 3.x / ESP-IDF 5.x), `esp_https_server`, `WiFiClientSecure` com CA GTS Root R4.
- `supabase/functions/` - `device-auth`, `device-config`, `model-catalog`, `model-sync`, `ai-router` e `_shared/`.
- `supabase/migrations/0001_init.sql` - schema, tabelas, triggers, RLS e seed de provedores.
- `referencias/kimi-k3-in-c/` - referencia do agente Kimi (componente de backend, nao compilado no microcontrolador).


## Evolucao Arquitetural (v0.8.124 - v0.8.127)

- **Firmware ESP32-S3 (`0.8.124+`)**: PSRAM 2 MB habilitada (`2.097.152 bytes`), interface web gzip em `firmware/src/agent_html.h`, primeiro login Google OAuth definindo o Administrador, visitante restrito ao Chat e rodape com foto/login OAuth.
- **Camada Compartilhada Chat Web + WhatsApp (`supabase/functions/_shared/`)**:
  - `intent_engine.ts` (UIUE): interpretacao semantica, tarefas compostas, confianca e *Intent Recovery*.
  - `web_search.ts`: busca web gratuita sem API key (SearXNG opcional + DuckDuckGo HTML com protecao SSRF).
  - `memory.ts` (`0038_agent_memory.sql`): memoria persistente estruturada isolada por `owner_email` com filtro anti-segredos.
  - `personal_vault.ts`: credenciais pessoais cifradas (AES-256-GCM) em `CanalQb_AI/config/personal_credentials.json`.
  - `maps.ts` + `maps/index.ts` (`0037_maps_usage.sql`): proxy Google Maps Platform (Places New + Routes API) com cache e cota.
  - `mcp.ts`: MCP remoto HTTPS (Streamable HTTP/SSE), catalogo de 35.000+ MCPs e NotebookLM (`x-goog-user-project: canalqb-drive`).
  - `portal_session_cache.ts` (`0032_portal_sessions_routes.sql`): cache cifrado de sessoes (JWT/SSO/OAuth/OIDC/JSESSIONID), rotas salvas, desafio OTP/reCAPTCHA no edge e log de erros.
  - `voice/`: Inteligencia Vocal contextual com 18 personalidades (incluindo Evandro e Pastor) e autenticacao `P28` em `tts/index.ts`.
- **Modulos Locais Reutilizaveis (Python)**:
  - `core/`: UIUE modular (`capability_registry`, `intent_engine`, `task_planner`, `execution_engine`, `learning`, `memory`, `diagnostics`).
  - `bluetooth/`: 12 submodulos (BLE GATT, Classic SPP, 5 niveis de permissao, configuracao 11 etapas + rollback, gateway REST/MQTT/SNMP).
  - `central_equipamentos/`: SPA + FastAPI + SQLite + SNMP v1/v2c/v3 + MIB/OID + Modbus + USB/Serial/Wi-Fi/LAN.
  - `tools/snmp_wifi_ble/`: coletor assincrono `pysnmp 7` + fallback nativo, gateway BLE `bleak` e servicos `systemd`.
