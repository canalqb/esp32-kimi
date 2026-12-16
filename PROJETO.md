# PROJETO — Firmware Inteligente ESP32 + Plataforma de IA

> Arquivo de acompanhamento criado em 15/12/2026.
> Tabela oficial do que está sendo desenvolvido. Status possíveis: `concluido` | `pendente`.
> Dados que faltam o usuário preencher ficam em `leitura/dados_faltantes.txt`.

## 1. Tabela de desenvolvimento

| # | Item | Status | Observação |
|---|------|--------|------------|
| 1 | Leitura de `leitura/leitura.txt` e levantamento de requisitos | concluido | Especificação lida em 15/12/2026 |
| 2 | Reconhecimento do hardware conectado | concluido | ESP32-S3 (QFN56 rev v0.2), 4 MB flash, 2 MB PSRAM, USB-Serial/JTAG na COM3, MAC 64:e8:33:72:6d:c0 |
| 3 | Instalação do `esptool` (v5.7.0) no Python local | concluido | Usado para identificar o chip |
| 4 | Exportação do Google Docs (Master Rules 9.6) | concluido | Salvo em `leitura/master-rules-9.6.txt` |
| 5 | Download da pasta Google Drive `regras_llms` | concluido | 100 arquivos salvos em `referencias/drive/` |
| 6 | Extração dos tokens/chaves de teste para arquivo local | concluido | Salvo em `leitura/secrets.local.txt` (fora do firmware) |
| 7 | Criação do arquivo de dados faltantes | concluido | `leitura/dados_faltantes.txt` |
| 8 | Escolha do ambiente de desenvolvimento do firmware | concluido | PlatformIO Core 6.2.0 + framework Arduino-ESP32 (core 3.x / IDF 5.x) instalado no Python local |
| 9 | Estrutura inicial do projeto de firmware | concluido | `firmware/platformio.ini`, `firmware/src/main.cpp`, `wifi_store.h`, `portal_html.h` |
| 10 | Firmware — portal de configuração Wi-Fi (AP + página web) | concluido | Portal em `http://192.168.4.1`, tema claro; ao conectar exibe tela de sucesso com o IP do dispositivo e contador de 5 s antes de reiniciar |
| 10.1 | Firmware — AP padrão no primeiro boot ou após reset | concluido | Confirmado no log serial: AP `Inteligencia CanalQb` ativo, IP 192.168.4.1 |
| 11 | Firmware — busca automática de SSIDs | concluido | `GET /api/scan` lista SSID, sinal, segurança e canal; a página já busca ao abrir |
| 12 | Firmware — campos por tipo de rede | concluido | Aberta, WPA/WPA2/WPA3, oculta, Enterprise (PEAP/TTLS/TLS + certificados), IP estático, proxy, portal cativo |
| 13 | Firmware — armazenamento seguro das credenciais | pendente | Perfil salvo em NVS (`Preferences`); falta criptografia / flash encryption |
| 14 | Firmware — identidade do dispositivo e autenticação | concluido | `device-auth`: dispositivo `esp32-64e833726dc0` autenticado; token de sessão (30 dias) em NVS `dev_cfg`; hash SHA-256 em `device_sessions` |
| 15 | Firmware — cliente HTTPS/TLS para o backend | concluido | `WiFiClientSecure` + CA GTS Root R4; `device-config` retorna catálogo e define o modelo padrão `moonshotai/kimi-k3.1-pro`; `ai-router` responde via HTTPS em `https://192.168.0.15/api/chat` |
| 16 | Firmware — ciclo de operação, monitoramento e logs | concluido | `device-heartbeat` publicada; o ESP32 envia sinal de vida e logs em lote a cada 5 min para `esp32.device_logs` |
| 17 | Firmware — OTA com verificação de assinatura/versão/integridade | pendente | Segunda fase |
| 18 | Backend — projeto Supabase e migrações das 12 tabelas | concluido | Limite de 2 projetos Free atingido: usado o projeto `hunter` (`ouwaaeiqemiguqdmwnib`) com schema isolado `esp32` (12 tabelas + 7 provedores iniciais, RLS ativo, schema exposto na Data API). Migração em `supabase/migrations/0001_init.sql` |
| 19 | Backend — Edge Functions (`device-auth`, `device-config`, `ai-router`, `model-catalog`, `model-sync`) | concluido | 5 funções publicadas em `supabase/functions/` e testadas com o dispositivo `esp32-64e833726dc0` |
| 20 | Backend — sincronização do catálogo NVIDIA "Free Endpoint" a cada 12 h | concluido | `model-sync` importou 33 modelos; `device-config` dispara a sincronização quando a última tem mais de 12 h |
| 21 | Backend — cofre de credenciais dos provedores | pendente | Tabela `user_model_credentials` criada; chaves NVIDIA/Gemini/Ollama Cloud/TokenRouter estão nos secrets das Edge Functions (não vão ao firmware); falta criptografia/Vault para chaves de usuários |
| 22 | Agentes — Kimi K3 in C no backend | pendente | Inferência fica no servidor; inviável no ESP32 (modelo de ~2,78T parâmetros) |
| 23 | Agentes — OpenCode e Hermes | pendente | Configurações de referência já estão em `leitura/leitura.txt` |
| 24 | Modelos pessoais do usuário, incluindo offline/LAN (FTP, HTTP etc.) | pendente | Cadastro via banco/backend |
| 25 | Documentação (`ARCHITECTURE.md`, `INSTALLATION.md`, `SECURITY.md`, `API.md`) | concluido | Criados em `docs/` + `README.md` e `config/` |
| 26 | Download/análise do repositório `FareedKhan-dev/kimi-k3-in-c` | concluido | Clonado em `referencias/kimi-k3-in-c` (76 MB) para análise |
| 27 | Acesso ao dispositivo somente por HTTPS (`https://192.168.0.15/` = agente, `/config` = configurações) | concluido | Firmware grava e opera apenas com `esp_https_server` na porta 443; certificado assinado pela `CanalQb Local CA` (instalada no Windows); HTTP 80 existe só no portal AP |
| 28 | Favicon do site canalqb.com.br embutido nas páginas | concluido | `firmware/assets/favicon.ico` embutido como data URI nas 3 páginas (portal, agente, configurações) |
| 29 | GitHub — repositório privado do projeto e segurança | concluido | Repositório privado `canalqb/esp32-kimi` com o projeto (sem segredos/certs); `canalqb/hunter` permanece privado. PAT e nomes dos repositórios salvos em `leitura/dados_faltantes.txt` / `leitura/secrets.local.txt` |
| 30 | `ai-router` com fallback automático de modelos/provedores | concluido | Kimi 503 -> MiniMax timeout -> Qwen4 respondeu; cooldown de 3 min, limite 20 s por tentativa e 50 s no total. Testado no ESP32 com resposta `ok` |
| 31 | Base de modelos: TokenRouter + WorkBuddy | concluido | 8 modelos DeepSeek do TokenRouter no banco (`ai_models`) e em `C:/Users/Qb/.workbuddy-ai/models.json`; apenas `deepseek/deepseek-v4.1-flash-1017-free` responde (os demais retornam 403 `insufficient_user_quota`). Chave DeepSeek direta informada registrada como secret, mas a API respondeu 401 |
| 32 | Correção: portal Wi-Fi reabria após queda momentânea | concluido | Agora só reabre se nunca conectou no boot (25 s) ou após 60 s sem rede; NVS preservada na gravação (rede Vivian mantida) |
| 33 | Memória de conversa no agente | concluido | Últimas 6 trocas enviadas ao `ai-router` com mensagem de sistema; teste real: "Meu nome e Joao" -> "Qual e o meu nome?" respondeu "Joao" |
| 34 | Seletor de modelos ativos no prompt | concluido | `device-config` devolve modelos operacionais ordenados por prioridade; teste com `deepseek/deepseek-v4.1-flash-1017-free` respondeu `ok` com esse modelo |
| 35 | Limpar conversa (`POST /api/clear`) | concluido | Botão na interface zera as 6 trocas; testado via HTTPS (`turns` voltou a 0) |
| 36 | Firmware 0.1.2 — correções de modelo, limites e portal | concluido | `POST /api/model` grava o modelo ativo na NVS (sobrevive a reinicialização); `/config` mostra o modelo de IA; mensagens até ~8 KB (acentos em UTF-8); HTTPS re-tenta subir se falhar; portal AP fecha sozinho quando a rede salva volta; catálogo revalidado a cada 12 h de operação |
| 37 | Firmware 0.1.3 — menus do front e das configurações | concluido | Menu lateral estilo ChatGPT em `/` (Nova conversa, pesquisa na conversa, Chat, Modelos, Diagnóstico, Configurações) e em `/config` (Dispositivo, Modelos, Rede Wi-Fi, Acesso externo, Provedores, Diagnóstico, Sobre). Itens que dependem do backend/Drive aparecem desabilitados com aviso honesto — nada é simulado |
| 38 | Firmware 0.1.4 — catálogo completo e rótulos claros | concluido | O dispositivo guardava só 12 dos 25 modelos operacionais do backend (array fixo `availableModels[12]`); agora exibe os 25. Diagnóstico do `/config` ganhou Firmware/IP/Modelo ativo e o painel do agente distingue "Modelo ativo" de "Padrão do backend" (`agent_model`) |
| 39 | Firmware 0.1.5 — menus conforme o pedido do usuário | concluido | `/` passa a ter exatamente `Chat`, `Sessões`, `Projetos`, `Biblioteca` e `Configurações`. Sessões, Projetos e Biblioteca abrem painéis com a estrutura real do Drive (`CanalQb_AI/sessoes/`, `projetos/<id>/`, `biblioteca/`) e mostram o estado verdadeiro da conexão (não conectado). `/config` passa a ter `Dispositivo`, `Modelos`, `Diagnóstico`, `Plugins`, `MCP`, `Skills`, `Rede Wi-Fi`, `Acesso externo`, `Google Drive`, `Provedores`, `Sobre` |
| 40 | Estrutura de Projetos baseada em `projeto.txt` | concluido | Cada projeto é uma pasta com `project.json` (provedor, modelo, contexto_tokens, trechos_por_pergunta, mensagens_de_historico), `instrucoes.md`, `conhecimento/` e `historico.jsonl` — descrita no painel Projetos e na seção 6 do pedido unificado |
| 41 | Pedido unificado em `leitura/` | concluido | `leitura/PEDIDO-UNIFICADO.md` consolida todos os pedidos; originais (`leitura.txt`, `front.txt`, `projeto.txt`) preservados em `leitura/_originais/` |
| 42 | Limpeza dos logs do projeto | concluido | Removidos `pio_build.log` e `referencias/{download_drive,pio_build,pio_install,pio_upload,serial_monitor}.log` |
| 43 | Google Cloud — cliente OAuth exclusivo do Drive | concluido | Projeto novo `CanalQb Drive` (`canalqb-drive`), Drive API ativada, tela de consentimento externa em modo de teste, cliente Web `CanalQb ESP32 Web` com escopos `drive.file/openid/email/profile` e redirects para `drive-oauth-callback` (Supabase e local). Credenciais só em `leitura/secrets.local.txt` — nunca no firmware |
| 44 | Backend — Edge Functions do Drive (`drive-oauth-start`, `drive-oauth-callback`, `drive-status`) | pendente | Dependem de deploy no Supabase; o firmware já lê o campo `drive` de `/api/status` e acende o estado quando existirem |
| 45 | Firmware 0.1.6 — polimento apontado na verificação de UI | concluido | Rodapé da barra lateral do agente passou a dizer onde os dados ficam (antes falava de "modelos e catálogo", herdado da 0.1.3); painel de Diagnóstico removido da página do agente (agora só existe em `/config`, como pede a estrutura); toast limpa o próprio texto depois de sumir (não fica mais na árvore de acessibilidade). Verificação no navegador: menus na ordem exata, zero erros de console, zero requisições 4xx/5xx |

## 2. Decisões já tomadas

- **AP de configuração padrão:** SSID `Inteligencia CanalQb`, senha `1234567890Qb` (WPA2, 12 caracteres). O ESP32 sobe esse AP quando é ligado pela primeira vez (sem credenciais de rede salvas) ou quando é resetado.
- **Hardware:** ESP32-S3 (confirmado via `esptool`).
- **Segurança:** nenhum token de provedor de IA vai para o firmware. O ESP32 guarda apenas credenciais próprias de dispositivo e configurações não sigilosas.
- **Kimi K3:** o `kimi-k3-in-c` é um motor de inferência de um modelo de ~2,78 trilhões de parâmetros (≈1,56 TB de checkpoint, mínimo 8 GB de RAM). Não roda no ESP32; será componente de backend.
- **Catálogo NVIDIA:** a consulta é feita pelo backend a cada 12 horas de operação; o dispositivo informa seu uptime e o backend controla o intervalo.

## 3. Decisões tomadas (atualizado)

- Ambiente do firmware: **PlatformIO + Arduino-ESP32 core 3.x (IDF 5.x)** — compila e grava na COM3.
- Arquivos e código: **GitHub privado** `canalqb/esp32-kimi`; **backend**: Supabase Edge Functions (Render fica como opção).
- Agente da primeira versão: roteamento pelo `ai-router` com modelo padrão `moonshotai/kimi-k3.1-pro` (NVIDIA NIM).
- HTTPS do dispositivo: CA local `CanalQb Local CA`; instalar `firmware/certs/ca.crt` nos celulares para não exibir aviso.

## 4. Estrutura de pastas atual

```text
esp/
├── PROJETO.md                  ← este arquivo
├── leitura/                    ← textos para consulta (fora do Git)
│   ├── PEDIDO-UNIFICADO.md     ← FONTE DE VERDADE: todos os pedidos consolidados
│   ├── _originais/             ← front.txt, leitura.txt, projeto.txt (histórico)
│   ├── master-rules-9.6.txt    ← Google Docs exportado (PROMPT MESTRE — Master Rules 9.6)
│   ├── dados_faltantes.txt     ← campos que o usuário precisa preencher
│   └── secrets.local.txt       ← tokens/chaves extraídos da especificação (uso local/teste)
├── ferramentas/
│   ├── baixar_drive.py         ← download da pasta de referência
│   ├── sb_admin.py             ← SQL no Supabase (lê leitura/dados_faltantes.txt)
│   └── atualizar_modelos_tokenrouter.py
└── referencias/
    └── drive/                  ← arquivos baixados da pasta regras_llms
```

## 5. Histórico

- **15/12/2026** — Leitura da especificação, reconhecimento do ESP32-S3, exportação do Google Docs, download da pasta do Drive, criação dos arquivos de acompanhamento e de segredos locais.
- **15/12/2026** — Definido o AP padrão de configuração: SSID `Inteligencia CanalQb`, senha `1234567890Qb`, ativo no primeiro boot e após reset.
- **15/12/2026** — Acesso ao Chrome do usuário via extensão: pasta Drive `es32_kimi` acessível (vazia); Supabase com org `canalqb's Org` (2 projetos), mas a lista de projetos não carregou pela automação.
- **15/12/2026** — Chave do Gemini recebida e salva em `leitura/dados_faltantes.txt` / `leitura/secrets.local.txt`.
- **15/12/2026** — Firmware v0.1.0 (portal Wi-Fi) compilado com PlatformIO, backup da flash original em `referencias/backup_flash_original.bin`, gravado na COM3 e boot confirmado pelo log serial.
- **15/12/2026** — Adicionada tela de sucesso: ao conectar na rede mostra o IP do dispositivo e contador de 5 s antes de reiniciar. Regravado; dispositivo já estava com a rede "Vivian" salva e conectou em 192.168.0.15 (RSSI -45 dBm).
- **15/12/2026** — Supabase acessado pelo Chrome: org canalqb's Org com 2 projetos (`bitcoin-range-tracker`, ref dhpzusdynwpnsejnlzvf; e `hunter`, ref ouwaaeiqemiguqdmwnib).
- **15/12/2026** — Limite de 2 projetos Free bloqueou criar projeto novo; usado o projeto `hunter` com schema dedicado `esp32`: 12 tabelas criadas, 7 provedores cadastrados, RLS ativo, schema exposto na Data API. Chaves (URL, anon, service_role) e PAT salvos em `leitura/dados_faltantes.txt` / `leitura/secrets.local.txt`. Dispositivo `esp32-64e833726dc0` cadastrado em `esp32.devices` com 2 configurações iniciais.
- **15/12/2026** — Edge Functions publicadas (`device-auth`, `device-config`, `model-catalog`, `model-sync`, `ai-router`) com secrets NVIDIA/Gemini/Ollama Cloud/TokenRouter. Testes: auth 200, sync 33 modelos NVIDIA, config/catalog 200, ai-router 200 com `moonshotai/kimi-k3.1-pro` e `minimaxai/minimax-m3.1-flash`.
- **15/12/2026** — Portal Wi-Fi trocado para tema claro e regravado na COM3; ESP32 respondeu ping em 192.168.0.15.
- **15/12/2026** — Reset de fábrica executado (NVS apagada): ESP32 em modo configuração, AP `Inteligencia CanalQb` ativo em 192.168.4.1.
- **15/12/2026** — Firmware do agente gravado na COM3 (Flash 94%, RAM 15%): `https://192.168.0.15/` serve o agente, `https://192.168.0.15/config` as configurações, apenas HTTPS (porta 443). Teste real: `POST /api/chat` respondeu "Sou Kimi, um assistente de IA desenvolvido pela Moonshot AI". `GET /api/status` -> backend `ready`, modelo `moonshotai/kimi-k3.1-pro`.
- **15/12/2026** — Projeto versionado e enviado ao repositório privado `canalqb/esp32-kimi` (commit `f99a351`), com `.gitignore` bloqueando segredos, certificados, `leitura/leitura.txt` e builds. Documentação em `docs/` e `config/` adicionadas.
- **16/12/2026** — Usuário relatou `Erro: provedor retornou HTTP 503`. Log confirmou sobrecarga da NVIDIA NIM no Kimi K3.1 Pro (`queue max_wait_ms limit reached`). `ai-router` reescrito com cadeia de fallback, cooldown e logs de tentativa; publicado e testado no ESP32 (resposta `{"ok":true,"reply":"ok"}`).
- **16/12/2026** — Usuário informou token DeepSeek `sk-...9UJi`: salvo em `leitura/dados_faltantes.txt`/`leitura/secrets.local.txt` e registrado como secret `DEEPSEEK_API_KEY`. Teste na API oficial devolveu 401 (chave inválida), então o DeepSeek ativo é o do TokenRouter. Catálogo do TokenRouter consultado (8 modelos), gravado em `esp32.ai_models` e em `C:/Users/Qb/.workbuddy-ai/models.json` (backup `.bak-20261216-063606`); script `ferramentas/atualizar_modelos_tokenrouter.py` criado para repetir a sincronização.
- **16/12/2026** — Leitura de `leitura/front.txt` (plano mestre da plataforma web estilo ChatGPT + ESP32 + Cloudflare + Google Drive + GitHub). Todos os arquivos de texto do projeto foram movidos para a pasta `leitura/` (`front.txt`, `leitura.txt`, `master-rules-9.6.txt`, `dados_faltantes.txt`, `secrets.local.txt`); scripts `sb_admin.py` e `atualizar_modelos_tokenrouter.py` ajustados para o novo caminho; `.gitignore` passou a ignorar a pasta inteira. Arquivos `.txt` de dependencias/clone (`firmware/.pio/libdeps`, `referencias/kimi-k3-in-c`) foram preservados no lugar.
- **16/12/2026** — Correções e melhorias aplicadas no ESP32: portal não reabre mais por queda transitória do Wi-Fi; agente com memória de 6 trocas, seletor de modelos ativos no prompt, botão "Limpar conversa" (`/api/clear`) e heartbeat/logs via nova Edge Function `device-heartbeat`. Firmware compilado (Flash 94,6%, RAM 15,2%) e gravado na COM3 **sem apagar a NVS** — dispositivo permaneceu conectado na rede Vivian com a senha informada pelo usuário. Testes reais por HTTPS: contexto ("Joao" lembrado), escolha de modelo DeepSeek free e limpeza. `device-config` passou a devolver `catalog.model_list` ordenado (Kimi, MiniMax, Qwen4, DeepSeek free, ...), filtrando modelos de embedding/código.
- **16/12/2026** — Versão do firmware incrementada para **0.1.1** e regravada na COM3 para evidenciar visualmente a aplicação das melhorias (`/api/status` -> `fw: 0.1.1`). NVS preservada: ESP32 segue conectado na rede Vivian (192.168.0.15), backend `ready`, 12 modelos ativos, `/` e `/config` respondem 200.

- **16/12/2026** — Revisão do firmware a partir dos arquivos de leitura (`leitura.txt`, `front.txt`, `PROJETO.md`). Correções aplicadas e gravadas na COM3 como **0.1.2** (NVS preservada): (1) `/config` mostrava `ESP32-S3` no campo Modelo — agora mostra o modelo de IA e separa Hardware/Contexto; (2) novo `POST /api/model` que valida e **persiste** o modelo escolhido na NVS, com o seletor da página do agente enviando a troca na hora (antes a escolha voltava ao padrão a cada 6 s e se perdia no reboot); (3) mensagens de até ~8 KB em buffer fora da pilha — o limite antigo de 1900 bytes rejeitava textos de 2000 caracteres com acentos; (4) `backendReady` não é mais marcado quando o `device-config` falha (re-tenta no máximo 1x/min); (5) HTTPS re-tenta subir a cada 5 s se `httpd_ssl_start` falhar; (6) o portal AP fecha sozinho quando a rede salva reconecta (antes ficava preso no AP após queda > 60 s); (7) heartbeat independente do catálogo e com `firmware_version`/`model`/`turns`; (8) catálogo revalidado a cada 12 h de operação (`SB_SYNC_INTERVAL_H`), como pede a especificação. Testes reais em `https://192.168.0.15`: `fw=0.1.2`, modelo `deepseek/deepseek-v4.1-flash-1017-free` persistido após reset, mensagem de 1941 bytes com acentos respondida, `/` e `/config` com as novas telas.

- **16/12/2026** — **Firmware 0.1.3**: menus restaurados. `/` ganhou barra lateral recolhível (Nova conversa, pesquisa na conversa, Chat, Modelos, Diagnóstico, Configurações) e o seletor de modelo virou botão "Modelo: …" que abre o painel de modelos ativos, como no `front.txt` §3.4. `/config` virou página com seções (Dispositivo, Modelos, Rede Wi-Fi, Acesso externo, Provedores, Diagnóstico, Sobre). Sessões, Projetos, Biblioteca, Plugins, MCP, Skills, Google Drive e anexos aparecem desabilitados com aviso de que dependem do backend — nenhuma integração foi simulada (§19 do plano mestre). Também: `lru_purge_enable` no servidor HTTPS (descarta polls antigos em vez de enfileirá-los durante uma resposta longa) e polling da página pausado enquanto o agente pensa. Decisão registrada: **sem PIN** (a pedido do usuário) e senha Wi-Fi mantida em texto puro na NVS por ora — criptografia real exige flash encryption; risco aceito e documentado.

- **16/12/2026** — **Firmware 0.1.4**: verificação visual no navegador (menus, painéis, seções, console limpo) revelou duas inconsistências reais e ambas foram corrigidas: o firmware truncava o catálogo em 12 modelos quando o backend devolve 25 (`cfg_debug: model_list-size=25 parsed=12`), agora mostra os 25; e o painel de diagnóstico passou a separar "Modelo ativo" (escolha do usuário) de "Padrão do backend" (`agent_model`), que apareciam como valores divergentes sem explicação. `/config > Diagnóstico` também ganhou Firmware, IP e Modelo ativo.

- **16/12/2026** — **Firmware 0.1.5**: menus refeitos exatamente como o usuário pediu. Na página do agente (`/`) a barra lateral passou a ser `Chat`, `Sessões`, `Projetos`, `Biblioteca` e `Configurações`; Sessões, Projetos e Biblioteca deixaram de ser botões mortos e agora abrem painéis que mostram onde os dados ficam no Drive, o formato de cada arquivo e o estado real da conexão (lido de `drive` em `/api/status` — hoje "não conectado", sem simulação). O painel Projetos implementa o conceito do `projeto.txt`: `project.json` + `instrucoes.md` + `conhecimento/` + `historico.jsonl`. Na página de configurações (`/config`) a ordem passou a ser `Dispositivo`, `Modelos`, `Diagnóstico`, `Plugins`, `MCP`, `Skills`, depois `Rede Wi-Fi`, `Acesso externo`, `Google Drive`, `Provedores`, `Sobre` e o atalho para o agente; a seção **Google Drive** é nova e já traz o fluxo OAuth completo (conta, pasta, escopo `drive.file`, botão que abre a autorização quando o backend informar `auth_url`). Também nesta rodada: pedidos consolidados em `leitura/PEDIDO-UNIFICADO.md` (originais em `leitura/_originais/`) e os 6 arquivos `.log` do projeto apagados.

- **16/12/2026** — **Cliente OAuth do Google Drive criado** (autorizado pelo usuário). Projeto Google Cloud novo **`CanalQb Drive`** (`canalqb-drive`) — o projeto `maestro-orquestrador-canalqb` já existente não foi tocado porque já tem app OAuth em uso. Google Drive API **ativada**; tela de consentimento **Externa**, app `Inteligencia CanalQb`, status **Testing** (não publicado, sem verificação); escopos `drive.file`, `openid`, `userinfo.email`, `userinfo.profile`; cliente **Web application** `CanalQb ESP32 Web` com redirects `https://ouwaaeiqemiguqdmwnib.supabase.co/functions/v1/drive-oauth-callback` e `http://localhost:54321/functions/v1/drive-oauth-callback`. `client_id` e `client_secret` ficaram **apenas** em `leitura/secrets.local.txt` (arquivo fora do Git) — nada de credencial no firmware. Aviso registrado: em modo Testing o refresh token expira em ~7 dias, então o uso contínuo exige publicar o app (com verificação do escopo `drive.file`). Próximo passo: publicar as Edge Functions `drive-oauth-start`, `drive-oauth-callback` e `drive-status` com os secrets `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`.

- **16/12/2026** — **Firmware 0.1.6**: polimento a partir da verificação de UI no navegador (que confirmou os menus 0.1.5 na ordem exata, painéis de Sessões/Projetos/Biblioteca com estado honesto, seção Google Drive funcionando e **zero erros de console / zero requisições 4xx-5xx**). Corrigidos os três pontos levantados: (1) rodapé da barra lateral do agente ainda dizia "Modelos e catalogo vem do backend" (herança da 0.1.3) — agora informa onde os dados ficam; (2) o painel de Diagnóstico continuava no DOM do agente como código morto, sem nenhum caminho de acesso — removido, já que Diagnóstico vive em `/config`; (3) o toast ficava com o texto antigo na árvore de acessibilidade depois de desaparecer — agora limpa o conteúdo. Flash 96,6% (1 266 492 / 1 310 720 B), RAM 17,8%.
