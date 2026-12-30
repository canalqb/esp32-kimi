# Inteligencia CanalQb - ESP32-S3 + Backend de IA

Plataforma composta por:

- **Firmware ESP32-S3** (`firmware/`): portal de configuracao Wi-Fi (AP `Inteligencia CanalQb`), operacao como estacao com **somente HTTPS** (`https://<ip>/` = agente, `https://<ip>/config` = configuracoes), OTA futura, autenticacao do dispositivo e roteamento de mensagens para o backend.
- **Backend Supabase** (`supabase/`): schema `esp32` com 12 tabelas, RLS, e Edge Functions `device-auth`, `device-config`, `model-catalog`, `model-sync` e `ai-router`. Tokens de provedores de IA ficam **somente** nos secrets do backend.
- **Documentacao** (`docs/`): arquitetura, instalacao, seguranca e API.
- **Configuracoes de referencia** (`config/`): defaults do dispositivo, provedores e schema de modelos.

## Acesso ao dispositivo (modo estacao)

| Endereco | Conteudo |
|---|---|
| `https://192.168.0.15/` | Pagina do agente (chat) |
| `https://192.168.0.15/config` | Configuracoes do ESP32 |
| `https://192.168.0.15/api/status` | Estado em JSON |
| `https://192.168.0.15/api/chat` | POST `{"message":"..."}` |

O certificado do ESP32 e assinado pela CA local **CanalQb Local CA** (`firmware/certs/ca.crt`, nao versionada). Instale `ca.crt` nos dispositivos que devem confiar no certificado (Windows: `certutil -user -addstore Root ca.crt`; Android: Configuracoes > Seguranca > Criptografia e credenciais > Instalar certificado > CA).

## Primeiro acesso / reset de fabrica

- Sem rede salva (ou apos reset), o ESP32 sobe o AP **`Inteligencia CanalQb`** com senha **`1234567890Qb`** em `http://192.168.4.1/`.
- O portal lista as redes visiveis (4 por vez, com rolagem), aceita WPA2/WPA3, aberta, oculta, Enterprise (PEAP/TTLS/TLS), IP estatico e proxy.
- Apos conectar, exibe o IP e um contador de 5 segundos antes de reiniciar como estacao.
- Reset de fabrica: segurar o botao **BOOT (GPIO0)** por 3 segundos, ou `POST /api/reset` (HTTPS) na pagina `/config`.

## Compilar e gravar

```bash
platformio run -d firmware
platformio run -d firmware -t upload   # porta COM3
```

## Backend

- Projeto Supabase: `ouwaaeiqemiguqdmwnib` (schema `esp32`).
- Deploy das funcoes (a partir da raiz do projeto):
  `npx supabase@latest functions deploy <nome> --project-ref ouwaaeiqemiguqdmwnib --no-verify-jwt --yes`
- Segredos do backend: `NVIDIA_API_KEY`, `GEMINI_API_KEY`, `OLLAMA_CLOUD_KEY`, `TOKENROUTER_API_KEY`.
- Catalogo NVIDIA NIM sincronizado a cada 12 horas.
- `ai-router` tenta uma cadeia de modelos se o provedor falhar (503/429/timeout/resposta vazia), com cooldown de 3 min por modelo. Ordem: Kimi K3.1 Pro -> MiniMax -> Qwen4 -> Laguna -> Nemotron -> Step-5 -> Gemini -> DeepSeek free via TokenRouter -> DeepSeek direto.
- O agente mantém as últimas 6 trocas na memória do ESP32 e envia o histórico junto com cada mensagem; `POST /api/clear` zera o contexto.
- `device-config` devolve `catalog.model_list` com até 12 modelos operacionais (provider ativo + credencial configurada), em ordem de prioridade; o prompt exibe um seletor de modelo e mostra qual modelo respondeu.
- `device-heartbeat` registra sinal de vida a cada 5 minutos e envia logs em lote para `esp32.device_logs`.
- Catalogo do TokenRouter (8 modelos DeepSeek) atualizado com `python ferramentas/atualizar_modelos_tokenrouter.py`; o modelo `deepseek/deepseek-v4.1-flash-1017-free` e o unico que responde sem cota extra.
- Base de modelos do WorkBuddy em `C:/Users/Qb/.workbuddy-ai/models.json` (fora do repositorio) atualizada com os 8 modelos do TokenRouter; backup `.bak-20261216-063606`.

## Seguranca

- Nenhum token de provedor no firmware: apenas URL das funcoes, `anon key` publica e a CA do Supabase.
- Arquivos `leitura/secrets.local.txt`, `leitura/dados_faltantes.txt`, `firmware/certs/` e `firmware/src/certs.h` sao ignorados pelo Git.
- Detalhes em [docs/SECURITY.md](docs/SECURITY.md).

## Seguranca e releases

- Politica, auditoria e pendencias: [docs/SECURITY.md](docs/SECURITY.md).
- Verificacao automatica de segredos: `python ferramentas/security-check.py` (tambem roda no GitHub Actions em `.github/workflows/security-check.yml`).
- Releases de firmware (binarios, SHA-256, manifesto e notas): [releases/README.md](releases/README.md) e [docs/RELEASES.md](docs/RELEASES.md).
- Release atual: [v0.8.11](releases/v0.8.11/RELEASE_NOTES.md).
- Portais/credenciais do admin: [docs/PORTAL_CREDENTIALS.md](docs/PORTAL_CREDENTIALS.md).
- Knowledge Agent local: [docs/KNOWLEDGE_AGENT.md](docs/KNOWLEDGE_AGENT.md).
- Imagens (recebimento no chat, pesquisa, geração por IA e envio pelo WhatsApp): [docs/IMAGENS.md](docs/IMAGENS.md).
- Motor TTS local e gratuito (CPU/offline) + arquitetura nuvem vs PC local: [docs/TTS_LOCAL.md](docs/TTS_LOCAL.md).
- **Central Universal de Equipamentos (descoberta, auditoria MIB/OID/SNMP e inventário local):** [docs/CENTRAL_EQUIPAMENTOS.md](docs/CENTRAL_EQUIPAMENTOS.md).

## Voz e TTS (Nuvem vs PC Local)

- **Nuvem (Supabase `tts`):** Gemini TTS (`3.8-flash-lite-tts` -> `3.8-flash-tts` -> `3.1-flash-tts-preview` -> `2.5-flash-preview-tts`, com rotação de chaves do dispositivo) -> provedores configurados (`openai`, `elevenlabs`, `groq`, `google_cloud`) -> fallback gratuito automático (`translate`, sem congelar o cache). Inclui pré-processamento pt-BR e normalização segura de PCM com soft-limiter.
- **PC Local (`ferramentas/tts-local-agent.py`, porta `127.0.0.1:8782`):** Kokoro-82M (ONNX, principal CPU pt-BR), Piper TTS (reserva leve offline), Windows SAPI5/OneCore (fallback nativo offline imediato), além de registros opcionais para Qwen3-TTS, Chatterbox Multilingual pt-BR e CosyVoice. Nenhum modelo é baixado automaticamente sem consentimento. Veja instalação, licenças e resultados reais em [docs/TTS_LOCAL.md](docs/TTS_LOCAL.md).

## Central Universal de Equipamentos (PC Local)

Documentação completa em [docs/CENTRAL_EQUIPAMENTOS.md](docs/CENTRAL_EQUIPAMENTOS.md).

- **Objetivo:** descobrir, identificar, auditar (incluindo MIB/OID/SNMP), inventariar e monitorar equipamentos independentemente da tecnologia de conexão, sem depender de um único fabricante ou interface.
- **Nuvem vs. PC Local:** a Central executa **localmente no PC (`central_equipamentos/`, Python 3.10+)** para acessar interfaces físicas (LAN, Wi-Fi, Bluetooth/BLE, USB, portas COM/seriais), mantendo o firmware do ESP32 enxuto e os serviços em nuvem no Supabase.
- **Arquitetura:** núcleo de orquestração (`audit_engine.py`, `database.py`, `identification.py`, `snmp_codec.py`, `snmp_client.py`, `mib_parser.py`, `mib_repository.py`, `security.py`, `reports.py`, `scheduler.py`) + adaptadores independentes em `central_equipamentos/discovery/` + API FastAPI e SPA (`127.0.0.1:8795`, 17 áreas e ficha com 10 abas).
- **Instalação e dependências:** `pip install -r ferramentas/requirements-central-equipamentos.txt` (principais: `fastapi`, `uvicorn`, `httpx`, `psutil`, `pyserial`, `bleak`, `cryptography`, `dnspython`; codec SNMP v1/v2c/v3 USM, parser MIB, mDNS, SSDP/UPnP, MQTT e Modbus TCP/RTU implementados em Python puro sem exigir `pysnmp`/`scapy`/`pymodbus`).
- **Execução:** `python -m central_equipamentos serve` (ou `ferramentas/iniciar-central-equipamentos.bat`) e abrir `http://127.0.0.1:8795`. CLI disponível via `python -m central_equipamentos <init|interfaces|discover|audit|snmp-get|snmp-walk|mib-search|mib-import|report|serve>`.
- **Configuração:** `central_equipamentos/data/config.json` (ignorado pelo Git) ou variáveis `CENTRAL_EQUIP_*` (`read_only=true` e `allow_set=false` por padrão; `CENTRAL_EQUIP_TOKEN` opcional).
- **Interfaces suportadas:** Ethernet, Wi-Fi (2.4/5/6 GHz), Bluetooth Classic e BLE, USB, portas seriais (COM/RS232/RS485/UART/USB-Serial), interfaces virtuais e alvos remotos (Internet/WAN) previamente autorizados.
- **Protocolos suportados:** TCP/UDP, ARP, DNS reverso, mDNS, SSDP/UPnP, HTTP/HTTPS, SSH (banner), MQTT (CONNECT/CONNACK), SNMP v1/v2c/v3 USM (GET/GETNEXT/GETBULK/WALK; SET bloqueado por padrão), Modbus TCP/RTU (FC 1/2/3/4).
- **Como adicionar adaptadores:** criar subclasse de `DiscoveryAdapter` ou `ProtocolAdapter` em `central_equipamentos/discovery/` e registrá-la em `build_default_registry()` (`discovery/base.py`).
- **Como cadastrar MIBs e OIDs:** colocar arquivos `.mib`/`.txt`/`.my` oficiais em `central_equipamentos/mibs/` e rodar `python -m central_equipamentos mib-import` (ou `POST /api/mib/import` / aba **SNMP / MIB / OID**).
- **Como configurar SNMP e executar auditorias:** cadastrar credenciais cifradas na aba **Credenciais** (`POST /api/credentials`; cofre Fernet em `data/vault.key`) e executar `python -m central_equipamentos audit --target <ip>` ou pela aba **Auditorias**.
- **Testes realizados:** **114/114 testes automatizados** (`python -m unittest discover -s central_equipamentos/tests -v`) cobrindo SNMP v1/v2c/v3 USM (mock loopback), RFC 3414, parser MIB, banco SQLite/deduplicação/cofre, identificação (incluindo regras de séries Zebra ZT411/ZQ630, Xerox e Lexmark XM3350/M3350), segurança/escopo, Modbus/MQTT/HTTP/SSH/mDNS/SSDP, motor de auditoria e API REST.
- **Equipamentos testados em hardware real (Windows local):** interfaces de rede (`psutil`), dispositivos USB, porta serial `COM3` (ESP32-S3 VID:PID `303A:1001`) e Bluetooth conhecido (`BT5.2 Mouse`).
- **Limitações conhecidas e modelos/protocolos ainda não testados:** hardware físico SNMP (roteadores/switches/impressoras Zebra, Xerox, Lexmark), equipamentos Modbus industriais e brokers MQTT externos foram validados apenas contra simuladores locais; scan Wi-Fi no Windows 11 pode exigir permissão de Localização; LLDP/CDP passivo requer Scapy/Npcap; Telnet autorizado, Zigbee, Thread, Matter, Z-Wave, CAN Bus, OPC UA, BACnet e KNX ainda não implementados (previstos pela arquitetura extensível).


## Interpretacao Inteligente de Comandos e Execucao por Intencao (UIUE)

Camada universal compartilhada entre **Chat Web** (`supabase/functions/ai-router/index.ts`) e **WhatsApp** (`supabase/functions/whatsapp-webhook/index.ts`), com implementacao modular local em `core/` e painel de diagnostico em **Configuracoes > Interpretacao / UIUE** (`firmware/web/agent.html`).

- **Arquitetura e fluxo**: `Entrada (texto/audio transcrito) -> Universal Intent Engine (normalizacao, sinonimos, tolerancia a erros ortograficos, contexto e parametros) -> Catalogo Universal de Capacidades (10 categorias + MCPs dinamicos) -> Planejador de Tarefas Compostas -> Executor (retry, timeout, fallback e validacao) -> Resposta`.
- **Modulos**:
  - Nuvem (Chat + WhatsApp): `supabase/functions/_shared/intent_engine.ts`.
  - Pacote local modular: `core/capability_registry/`, `core/intent_engine/`, `core/task_planner/`, `core/execution_engine/`, `core/learning/`, `core/diagnostics/`.
- **Como estender**:
  - Novas capacidades/ferramentas: registrar via `CapabilityRegistry.register(...)` em `core/capability_registry/registry.py` e `CAPABILITY_CATALOG` em `_shared/intent_engine.ts`.
  - Novos sinonimos/expressoes: usar o painel **Configuracoes > Interpretacao / UIUE** ou `ExpressionLearningDB.register_expression(...)` (com validacao, historico e backup).
  - Novos MCPs/provedores: MCPs conectados entram dinamicamente no `Intent Recovery & Tool Fallback`; provedores de IA/TTS sao cadastrados em **Configuracoes > Tokens e APIs / Inteligencia Vocal**.
- **Permissoes e recuperacao de falhas**: acoes externas (`external_action`) e alteracoes (`configure`) exigem autorizacao explicita e idempotencia; falhas acionam retry com limite e fallback sem nunca fabricar resultados.
- **Testes realizados**: `python -m unittest discover -s core/tests -p "test_*.py" -v` — 10 categorias obrigatorias (>= 95% de acuracia) + 12 cenarios avancados (erros ortograficos, mensagens curtas, linguagem informal, tarefas compostas, contexto, MCP desconectado, retry/fallback e bloqueio de permissao) + base de aprendizado.
- **Modelos testados**:
  - **Nuvem (Edge Functions)**: Gemini (`gemini-2.5-flash` / TTS), TokenRouter, OpenRouter, NVIDIA NIM, DeepSeek, DeepInfra e Ollama Cloud (via `ai-router`).
  - **PC Local**: classificacao semantica local zero-latencia (`core/`), Kokoro / Piper / SAPI5 (`tts-local-agent.py`), FTS5 (`knowledge-agent.py`), Central de Equipamentos (`central_equipamentos/`), Bluetooth (`bluetooth/`) e SNMP Wi-Fi/BLE (`tools/snmp_wifi_ble/`).
- **Limitacoes e desempenho**: frases simples e medias sao resolvidas localmente sem custo de LLM; tarefas compostas ou ambiguas delegam planejamento ao modelo configurado, respeitando timeouts e permissoes.
