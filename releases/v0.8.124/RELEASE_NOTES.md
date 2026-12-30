# Release v0.8.124 — Inteligencia CanalQb (2026-12-30)

## Destaques desta Release

### 1. Universal Intent Understanding Engine (UIUE — Chat Web + WhatsApp)
- Camada semantica compartilhada (`supabase/functions/_shared/intent_engine.ts` + `core/`) integrada simultaneamente ao **Chat Web** (`ai-router`) e ao **WhatsApp** (`whatsapp-webhook`).
- Catalogo universal com 10 categorias, planejamento de tarefas compostas, niveis de confianca, *Intent Recovery* via MCPs, aprendizado de expressoes e painel **Configuracoes > Interpretacao / UIUE** com simulador sem execucao.
- Validado com 3/3 suites de aceitacao (`core/tests/test_uiue.py`, acuracia >= 95% + 12 cenarios avancados).

### 2. Modulo Bluetooth Completo (12 submodulos) e SNMP Wi-Fi/BLE
- Pacote independente `bluetooth/` (BLE GATT, Classic SPP, 5 niveis de permissao, configuracao segura em 11 etapas + rollback, gateway REST `/api/bluetooth/*`, MQTT e ponte SNMP) integrado a `central_equipamentos/` (4/4 + 114/114 testes OK).
- Coletor SNMP assincrono `tools/snmp_wifi_ble/` compativel com `pysnmp 7` + fallback nativo, gateway BLE `bleak` com marcacao `UNAVAILABLE` e servicos `systemd` (2/2 testes OK).

### 3. WhatsApp Business Cloud API, Chamados e Portais
- Relatorio especifico por telefone clicado, exclusao de grupos/conversas, lembrete positivo por DDD/hora, autorizacao com modal, edicao/bloqueio/banimento e punicao anti-spam de 15 min (10 msgs/1 min).
- Foto de perfil configuravel, entrada em grupos por link de convite, vinculo OAuth/perfil individual por numero (`0033`–`0036`), busca padrao de 365 dias e cadastro de localidades por codigo/CEP + CNPJ + 2o contato.
- NotebookLM MCP oficial (`https://notebook.googleapis.com/mcp`, `x-goog-user-project: canalqb-drive`) + escopo OAuth `auth/notebook`.
- Google Maps backend (`/maps` + `0037_maps_usage.sql`, 44/44 testes OK) + busca web sem chave absorvida do Colibri (`_shared/web_search.ts`) + auth em `tts` (`P28`) + remocao de URL deprecated HuggingFace HTTP 410.

### 4. Interface Web (`agent.html` -> `agent_html.h`, gzip 397.188 bytes) e Divulgacao
- Foto e login Google OAuth no rodape da sidebar com menu para cima e confirmacao ao sair; remocao do botao redundante Google Drive na sidebar; ESC e cabecalho com titulo + X em todos os modais; olho visualizar senha em todos os campos secretos; `goChat()` criando nova sessao.
- 1 clique expande/colapsa e 2 cliques carrega relatorio em Rede, Bluetooth e WhatsApp; menu `/` sem travamento + atalho `/maps`; IDE de Projetos split-view com arvore recursiva do Drive; scanner de rede paralelo; 18 personalidades vocais + Evandro + Pastor.
- Post de divulgacao gratuita Master Rules 9.6 em `posts/post-esp32-kimi-agente-ia-gratuito-opensource.html` + metadados.
