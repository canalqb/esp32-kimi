# PROJETO — Firmware Inteligente ESP32 + Plataforma de IA

> Arquivo de acompanhamento criado em 15/12/2026.
> Tabela oficial do que está sendo desenvolvido. Status possíveis: `concluido` | `pendente`.
> Dados que faltam o usuário preencher ficam em `dados_faltantes.txt`.

## 1. Tabela de desenvolvimento

| # | Item | Status | Observação |
|---|------|--------|------------|
| 1 | Leitura de `leitura.txt` e levantamento de requisitos | concluido | Especificação lida em 15/12/2026 |
| 2 | Reconhecimento do hardware conectado | concluido | ESP32-S3 (QFN56 rev v0.2), 4 MB flash, 2 MB PSRAM, USB-Serial/JTAG na COM3, MAC 64:e8:33:72:6d:c0 |
| 3 | Instalação do `esptool` (v5.7.0) no Python local | concluido | Usado para identificar o chip |
| 4 | Exportação do Google Docs (Master Rules 9.6) | concluido | Salvo em `referencias/master-rules-9.6.txt` |
| 5 | Download da pasta Google Drive `regras_llms` | concluido | 100 arquivos salvos em `referencias/drive/` |
| 6 | Extração dos tokens/chaves de teste para arquivo local | concluido | Salvo em `secrets.local.txt` (fora do firmware) |
| 7 | Criação do arquivo de dados faltantes | concluido | `dados_faltantes.txt` |
| 8 | Escolha do ambiente de desenvolvimento do firmware | concluido | PlatformIO Core 6.2.0 + framework Arduino-ESP32 (core 3.x / IDF 5.x) instalado no Python local |
| 9 | Estrutura inicial do projeto de firmware | concluido | `firmware/platformio.ini`, `firmware/src/main.cpp`, `wifi_store.h`, `portal_html.h` |
| 10 | Firmware — portal de configuração Wi-Fi (AP + página web) | concluido | Portal em `http://192.168.4.1`, tema claro; ao conectar exibe tela de sucesso com o IP do dispositivo e contador de 5 s antes de reiniciar |
| 10.1 | Firmware — AP padrão no primeiro boot ou após reset | concluido | Confirmado no log serial: AP `Inteligencia CanalQb` ativo, IP 192.168.4.1 |
| 11 | Firmware — busca automática de SSIDs | concluido | `GET /api/scan` lista SSID, sinal, segurança e canal; a página já busca ao abrir |
| 12 | Firmware — campos por tipo de rede | concluido | Aberta, WPA/WPA2/WPA3, oculta, Enterprise (PEAP/TTLS/TLS + certificados), IP estático, proxy, portal cativo |
| 13 | Firmware — armazenamento seguro das credenciais | pendente | Perfil salvo em NVS (`Preferences`); falta criptografia / flash encryption |
| 14 | Firmware — identidade do dispositivo e autenticação | pendente | Credenciais próprias do dispositivo, sem chaves de provedores |
| 15 | Firmware — cliente HTTPS/TLS para o backend | pendente | Sincroniza configurações, agentes e modelos autorizados |
| 16 | Firmware — ciclo de operação, monitoramento e logs | pendente | Envio de tarefas, heartbeat, erros |
| 17 | Firmware — OTA com verificação de assinatura/versão/integridade | pendente | Segunda fase |
| 18 | Backend — projeto Supabase e migrações das 12 tabelas | concluido | Limite de 2 projetos Free atingido: usado o projeto `hunter` (`ouwaaeiqemiguqdmwnib`) com schema isolado `esp32` (12 tabelas + 7 provedores iniciais, RLS ativo, schema exposto na Data API). Migração em `supabase/migrations/0001_init.sql` |
| 19 | Backend — Edge Functions (`device-auth`, `device-config`, `ai-router`, `model-catalog`, `model-sync`) | concluido | 5 funções publicadas em `supabase/functions/` e testadas com o dispositivo `esp32-64e833726dc0` |
| 20 | Backend — sincronização do catálogo NVIDIA "Free Endpoint" a cada 12 h | concluido | `model-sync` importou 33 modelos; `device-config` dispara a sincronização quando a última tem mais de 12 h |
| 21 | Backend — cofre de credenciais dos provedores | pendente | Tabela `user_model_credentials` criada; chaves NVIDIA/Gemini/Ollama Cloud/TokenRouter estão nos secrets das Edge Functions (não vão ao firmware); falta criptografia/Vault para chaves de usuários |
| 22 | Agentes — Kimi K3 in C no backend | pendente | Inferência fica no servidor; inviável no ESP32 (modelo de ~2,78T parâmetros) |
| 23 | Agentes — OpenCode e Hermes | pendente | Configurações de referência já estão em `leitura.txt` |
| 24 | Modelos pessoais do usuário, incluindo offline/LAN (FTP, HTTP etc.) | pendente | Cadastro via banco/backend |
| 25 | Documentação (`ARCHITECTURE.md`, `INSTALLATION.md`, `SECURITY.md`, `API.md`) | pendente | |
| 26 | Download/análise do repositório `FareedKhan-dev/kimi-k3-in-c` | concluido | Clonado em `referencias/kimi-k3-in-c` (76 MB) para análise |

## 2. Decisões já tomadas

- **AP de configuração padrão:** SSID `Inteligencia CanalQb`, senha `1234567890Qb` (WPA2, 12 caracteres). O ESP32 sobe esse AP quando é ligado pela primeira vez (sem credenciais de rede salvas) ou quando é resetado.
- **Hardware:** ESP32-S3 (confirmado via `esptool`).
- **Segurança:** nenhum token de provedor de IA vai para o firmware. O ESP32 guarda apenas credenciais próprias de dispositivo e configurações não sigilosas.
- **Kimi K3:** o `kimi-k3-in-c` é um motor de inferência de um modelo de ~2,78 trilhões de parâmetros (≈1,56 TB de checkpoint, mínimo 8 GB de RAM). Não roda no ESP32; será componente de backend.
- **Catálogo NVIDIA:** a consulta é feita pelo backend a cada 12 horas de operação; o dispositivo informa seu uptime e o backend controla o intervalo.

## 3. Decisões pendentes

- Ambiente de desenvolvimento do firmware: **ESP-IDF** (sugerido), PlatformIO ou Arduino IDE.
- Provedor de hospedagem/arquivos seguros para o firmware acessar (Supabase Storage, GitHub privado etc.).
- Quais agentes entram na primeira versão.

## 4. Estrutura de pastas atual

```text
esp/
├── PROJETO.md                  ← este arquivo
├── dados_faltantes.txt         ← campos que o usuário precisa preencher
├── secrets.local.txt           ← tokens/chaves extraídos de leitura.txt (uso local/teste)
├── leitura.txt                 ← especificação original
├── ferramentas/
│   └── baixar_drive.py         ← script de download da pasta de referência
└── referencias/
    ├── master-rules-9.6.txt    ← Google Docs exportado (PROMPT MESTRE — Master Rules 9.6)
    └── drive/                  ← arquivos baixados da pasta regras_llms
```

## 5. Histórico

- **15/12/2026** — Leitura da especificação, reconhecimento do ESP32-S3, exportação do Google Docs, download da pasta do Drive, criação dos arquivos de acompanhamento e de segredos locais.
- **15/12/2026** — Definido o AP padrão de configuração: SSID `Inteligencia CanalQb`, senha `1234567890Qb`, ativo no primeiro boot e após reset.
- **15/12/2026** — Acesso ao Chrome do usuário via extensão: pasta Drive `es32_kimi` acessível (vazia); Supabase com org `canalqb's Org` (2 projetos), mas a lista de projetos não carregou pela automação.
- **15/12/2026** — Chave do Gemini recebida e salva em `dados_faltantes.txt` / `secrets.local.txt`.
- **15/12/2026** — Firmware v0.1.0 (portal Wi-Fi) compilado com PlatformIO, backup da flash original em `referencias/backup_flash_original.bin`, gravado na COM3 e boot confirmado pelo log serial.
- **15/12/2026** — Adicionada tela de sucesso: ao conectar na rede mostra o IP do dispositivo e contador de 5 s antes de reiniciar. Regravado; dispositivo já estava com a rede "Vivian" salva e conectou em 192.168.0.15 (RSSI -45 dBm).
- **15/12/2026** — Supabase acessado pelo Chrome: org canalqb's Org com 2 projetos (`bitcoin-range-tracker`, ref dhpzusdynwpnsejnlzvf; e `hunter`, ref ouwaaeiqemiguqdmwnib).
- **15/12/2026** — Limite de 2 projetos Free bloqueou criar projeto novo; usado o projeto `hunter` com schema dedicado `esp32`: 12 tabelas criadas, 7 provedores cadastrados, RLS ativo, schema exposto na Data API. Chaves (URL, anon, service_role) e PAT salvos em `dados_faltantes.txt` / `secrets.local.txt`. Dispositivo `esp32-64e833726dc0` cadastrado em `esp32.devices` com 2 configurações iniciais.
- **15/12/2026** — Edge Functions publicadas (`device-auth`, `device-config`, `model-catalog`, `model-sync`, `ai-router`) com secrets NVIDIA/Gemini/Ollama Cloud/TokenRouter. Testes: auth 200, sync 33 modelos NVIDIA, config/catalog 200, ai-router 200 com `moonshotai/kimi-k3.1-pro` e `minimaxai/minimax-m3.1-flash`.
- **15/12/2026** — Portal Wi-Fi trocado para tema claro e regravado na COM3; ESP32 respondeu ping em 192.168.0.15.
- **15/12/2026** — Reset de fábrica executado (NVS apagada): ESP32 em modo configuração, AP `Inteligencia CanalQb` ativo em 192.168.4.1.
