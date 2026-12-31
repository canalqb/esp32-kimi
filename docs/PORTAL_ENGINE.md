# Portal Engine — Motor Inteligente de Aprendizado e Automacao de Portais

Servico local em Python que **aprende, documenta, memoriza e opera** portais web cadastrados.
Cadastre uma URL uma vez; o motor abre o portal com Playwright, autentica com credenciais
protegidas no cofre local, coleta DOM/acessibilidade/screenshots, usa o modelo de IA instalado
(ou heuristica deterministica) para gerar resumo, regras e workflows, salva tudo em SQLite +
arquivos JSON e sincroniza o conhecimento com o Google Drive. Depois, executa pedidos do usuario
(navegar, ler, pesquisar, clicar, preencher, baixar, enviar, rodar workflows), verifica o
resultado, detecta mudancas e repara seletores quebrados.

O Portal Engine e **independente do firmware**: o nucleo nao altera `firmware/` nem o
comportamento atual do ESP32. Ele pode ser usado por CLI, API HTTP local ou servidor MCP e,
na versao 0.2.0, tambem roda como **servico automatico** no PC: importa os portais e o token do
Google Drive ja cadastrados no CanalQb (Supabase), aprende os portais ativos sozinho, sincroniza
o conhecimento com o Drive e expoe API/MCP para o chat e a UI do CanalQb.

Na **versao 0.3.0** o motor passa a ser **universal**: captura, aprende e opera 100% dos
elementos dos sites cadastrados em **Portais e Credenciais** (inclusive Shadow DOM aberto, iframes
same/cross-origin, widgets ARIA, abas, acordeoes, combobox/listbox, menus, modais, tabelas,
paginacao, midia, canvas/SVG, custom elements e containers com scroll), executa acoes universais
(clique simples/duplo/direito/forcado/modificadores, hover, preenchimento, selecao nativa/custom,
check/uncheck/radio/switch, contenteditable, teclado/hotkey, scroll, wait, upload/file chooser,
download, drag&drop, dialogs, popups/abas, voltar/avancar/reload, screenshot, evaluate seguro e
extracao de tabela/texto/atributos) e **aprende automaticamente todo portal novo** assim que ele e
inserido/sincronizado. Quando o acesso exige **2FA, OAuth, PIN, codigo/link por e-mail/SMS ou
CAPTCHA**, o motor nao contorna: registra um **desafio de autenticacao**, solicita aprovacao
explicita do administrador (codigo/PIN/link/token/sessao), guarda o segredo no cofre criptografado
e revalida o acesso.

---

## 1. Arquitetura

```
portal_engine/
  config.py                 Configuracao, leitura de segredos locais (sem logar), provedores de modelo
  main.py / __main__.py     CLI
  api.py                    API HTTP local (FastAPI)
  service.py                Servico automatico: sync Supabase, descoberta, Drive, API 8790, MCP 8788, autostart
  integration/
    supabase_sync.py        Importacao de portais/credenciais e token Drive via Edge Function portal-engine-sync
  mcp/server.py             Servidor MCP (stdio, SSE, Streamable HTTP)
  core/
    portal_manager.py       Cadastro, resolucao por id/slug/nome/host, permissoes, cofre
    auth_challenge_manager.py  Desafios de autenticacao (2FA/OAuth/PIN/codigo/link/CAPTCHA) para aprovacao do admin
    discovery_engine.py     Navegacao BFS, login, DOM/ARIA/screenshots, exploracao dinamica (abas/acordeoes/combobox/modal/scroll), cliques seguros
    intelligence_engine.py  Analise de paginas, elementos, regras e workflows
    verification_engine.py  Checagens de resultado e deteccao de mudanca de pagina
    self_repair_engine.py   Reencontro de elementos e atualizacao de seletores
    execution_engine.py     Execucao de acoes universais e workflows com permissoes/confirmacao/auditoria
    engine.py               Fachada PortalEngine
  browser/
    playwright_driver.py    Sessao Chrome/Chromium, login assistido, desafios de auth, download/upload, storage_state, abas/popups
    dom_analyzer.py         Catalogo universal de elementos (tipos, ARIA, shadow DOM, iframes, bbox, seletores, tabelas, midia, canvas/SVG, custom elements)
    accessibility_analyzer.py  Snapshot ARIA
    visual_analyzer.py      Screenshots + OCR opcional (Tesseract)
    interaction_handler.py  Resolve seletores estruturados (inclusive frame_path/shadow_path) e executa acoes universais
  intelligence/
    model_router.py         Roteador OpenAI-compatible (Ollama local/cloud, Gemini, OpenRouter, etc.)
    page_interpreter.py     Interpretacao heuristica + modelo instalado
    workflow_planner.py     Geracao de workflows e plano para pedidos em linguagem natural (inspect/elements/auth/acoes universais)
    prompt_builder.py       Prompts (paginas tratadas como dados; protecao contra prompt injection)
    confidence_manager.py   Confianca/status do conhecimento
  memory/
    sqlite_manager.py       SQLite (WAL): portals, pages, elements, workflows, rules, history, executions, auth_challenges, tests, audit
    knowledge_manager.py    Exportacao/importacao JSON, sanitizacao, busca e indice global
    version_manager.py      Snapshots versionados e checksum
    google_drive.py         OAuth 2.0 + Drive API v3, sincronizacao de arquivos permitidos
  security/
    credential_vault.py     Cofre local criptografado (Fernet) para credenciais, storage_state, segredo de auth e token Drive
    permission_manager.py   Niveis none/read/interact/change/critical e confirmacao
    action_validator.py     Validacao de URL, classificacao de risco, termos destrutivos
    audit_logger.py         Auditoria SQLite + JSONL com redacao de segredos
  tests/test_portal_engine.py  Testes ponta a ponta com portal mock local + Chrome headless
  tests/test_auto_service.py   Testes de sincronizacao automatica, worker, API e CORS
  tests/test_universal_elements.py  Testes do catalogo/acoes universais (shadow DOM, iframes, ARIA, dialogs, popups, drag&drop, upload, MCP)
  tests/test_auth_challenges.py     Testes de 2FA/PIN/OAuth/e-mail/SMS/link/CAPTCHA, aprovacao/rejeicao e auto-descoberta
  requirements.txt
  iniciar-portal-engine.bat            Instala autostart e inicia o servico automatico
  instalar-autostart-portal-engine.bat So instala o autostart do Windows
  parar-portal-engine.bat              Para o servico
  status-portal-engine.bat             Mostra status do servico/API
```

### Fluxo

1. **Cadastro** (`portal_register`): URL validada, permissoes definidas; usuario/senha vao para o
   cofre local criptografado (nunca para SQLite, JSON de conhecimento ou Drive).
2. **Descoberta** (`portal_discover`): Playwright abre o portal, faz login se houver credenciais e
   `login_url`, percorre paginas do mesmo dominio (BFS com limite de paginas/profundidade), extrai
   DOM + ARIA + screenshot, salva paginas/elementos e guarda o `storage_state` no cofre.
3. **Inteligencia** (`portal_analyze`): o modelo instalado (ou heuristica, se
   `PORTAL_ENGINE_MODEL=heuristic` ou nenhum provedor disponivel) gera resumo, tipo de pagina,
   proposito/risco de elementos, regras e workflows. Tudo e exportado em JSON e versionado.
4. **Execucao** (`portal_read`, `portal_search`, `portal_click`, `portal_fill_form`,
   `portal_download`, `portal_upload`, `portal_execute_workflow`, `portal_execute_request`):
   valida URL/dominio, confere permissoes e confirmacao, revalida o seletor, executa, tira snapshot,
   verifica o resultado e registra auditoria/execucao.
5. **Autorreparo** (`portal_repair` ou automatico quando um seletor falha): procura o elemento por
   papel/nome/similaridade, atualiza o seletor no banco e registra no historico.
6. **Atualizacao** (`portal_refresh_knowledge`): redescobre o portal, compara `content_hash` e texto,
   registra `content_changed` e mantem todo o historico anterior.
7. **Memoria externa** (`portal_sync_drive`): envia somente arquivos de conhecimento permitidos
   (`.json`, `.md`, `.txt`, `.csv`, imagens) para `CanalQb_PortalEngine/portals/<portal_id>/...`.

### Fluxo automatico (servico local)

```powershell
portal_engine\iniciar-portal-engine.bat
# ou:
python -m portal_engine service --install-autostart --host 127.0.0.1 --port 8790
```

O `AutoWorker` executa em segundo plano (padrao: sync a cada 5 min, descoberta a cada 24 h):

1. **Sync CanalQb** (`SupabaseSync.sync_all`): chama a Edge Function `portal-engine-sync`
   (`POST /functions/v1/portal-engine-sync`, autenticada por `PORTAL_ENGINE_SYNC_TOKEN` ou chaves
   de servico) e importa/atualiza os portais cadastrados no CanalQb (nome, URL, usuario, senha,
   `allow_self_signed`, `kind`, `is_active`) e o refresh token do Google Drive mais recente.
   Senhas e tokens vao direto para o cofre local criptografado; o token de sincronizacao fica em
   `leitura/portal_engine_sync_token.txt` (ignorado pelo Git) e e provisionado automaticamente
   quando ausente.
2. **Descoberta automatica**: portais ativos com `needs_discovery`, sem paginas ou com aprendizado
   vencido sao abertos com Playwright + login e analisados pelo modelo instalado (ou heuristica).
   Portais com `is_active=false` no CanalQb recebem permissao `none` e nao sao aprendidos; portais
   com permissao manual `interact`/`change`/`critical` nao sao rebaixados.
3. **Drive automatico**: apos a descoberta e nos ciclos, o conhecimento e sincronizado com
   `CanalQb_PortalEngine/`.
4. **API e MCP**: API HTTP em `http://127.0.0.1:8790` e MCP Streamable HTTP supervisionado em
   `http://127.0.0.1:8788/mcp`.
5. **Autostart**: `--install-autostart` grava `CanalQbPortalEngine.vbs` na pasta Startup do
   Windows (`%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup`), iniciando o servico com
   `pythonw.exe` sem janela.

Comandos uteis do servico:

```powershell
python -m portal_engine service --once                 # sync + Drive e sai
python -m portal_engine service --once --discover      # sync + aprender pendentes + Drive e sai
python -m portal_engine service --status               # status/API
python -m portal_engine service --stop                 # para o servico
python -m portal_engine service --no-auto-discover     # inicia sem descoberta automatica
python -m portal_engine service --no-explore-dynamic   # desativa exploracao dinamica (abas/acordeoes/combobox)
python -m portal_engine service --max-safe-clicks 3    # limite de interacoes seguras por pagina
python -m portal_engine service --uninstall-autostart  # remove o autostart
```

---

## 1.1 Motor universal 0.3.0 — 100% dos elementos e desafios de autenticacao

### Catalogo universal de elementos

`browser/dom_analyzer.py` percorre a pagina inteira (incluindo Shadow DOM aberto e iframes
same/cross-origin, com `frame_path`/`shadow_path` e seletores robustos) e classifica cada elemento
em tipos como: `heading`, `nav`, `link`, `button`, `clickable`, `input`, `hidden_input`, `checkbox`,
`radio`, `switch`, `range`, `color`, `date`, `time`, `file`, `search`, `select`, `textarea`,
`contenteditable`, `form`, `label`, `combobox`, `listbox`, `option`, `tab`, `tabpanel`, `menu`,
`menuitem`, `details`, `summary`, `table` (com cabecalho, linhas e acoes), `dialog`,
`cookies_banner`, `scroll_container`, `pagination`, `video`, `audio`, `canvas`, `svg`, `custom`,
`iframe`, `alert`, `status` e `element`. Cada item guarda `name`, `text`, `purpose`, `visible`,
`disabled`, `bbox`, `attributes`, `aria`, `selector` (`css`/`xpath`/`text`/`role`/`label`/`testid`),
`frame_path` e `shadow_path`. O snapshot ainda inclui `frames`, `shadow_hosts`, `tabs` (abas ARIA da
pagina), `browser_tabs` (abas do navegador), `menus`, `media`, `custom_elements`, `landmarks`,
`scroll_containers`, `pagination`, `validation`, `cookies_banner`, `alerts`, `route_hints`,
`network`, `console`, `dom_counts` e `total_dom_elements`.

### Exploracao dinamica na descoberta

`discovery_engine.discover` (padrao `explore_dynamic=True`, `max_safe_clicks=3`) rola a pagina para
carregar conteudo lazy, interage com abas nao selecionadas, acordeoes (`details`/`summary`),
comboboxes e botoes seguros de revelacao (abrir modal/menu/filtro), mescla os novos elementos/textos
no snapshot, fecha modais abertos e retorna a pagina original quando a URL muda. O resultado inclui
`elements_catalog` (total), `page_record.elements_catalog`, `frames`, `shadow_hosts`, `tabs`,
`browser_tabs`, `menus`, `media`, `custom_elements`, `landmarks`, `scroll_containers`, `pagination`,
`validation`, `cookies_banner`, `alerts`, `route_hints`, `element_counts`, `dom_counts` e
`metadata.interactions`.

### Acoes universais

`execution_engine.execute` e `_run_step` aceitam, alem das acoes legadas: `inspect` (mapeia todos os
elementos sem alterar estado), `elements`/`list_elements` (consulta o catalogo salvo com filtros
`kind`/`q`/`page_id`/`limit`/`offset`), `act`/`perform` (delega para acao interna com `params`
aninhado), `click` (simples, duplo, direito, forcado, modificadores, `no_wait`), `hover`, `fill`,
`type`, `clear`, `press_sequentially`, `select` (nativo e custom), `check`/`uncheck`/`radio`/`switch`,
`contenteditable`, `press_key`/`hotkey`, `scroll`, `wait`, `drag_and_drop`, `dialog`
(accept/dismiss/prompt), `tab` (list/new/switch/close), `upload` (input ou file chooser),
`download`, `extract` (tabela/texto/atributos), `screenshot` (pagina/elemento), `evaluate` seguro
(bloqueia `fetch`, `localStorage`, `document.cookie`, `.click(` etc.), `sequence` (varias acoes) e
`auth_list`/`auth_approve`/`auth_reject`. Todas respeitam permissoes, confirmacao e auditoria.

### Auto-descoberta ao inserir portal

- `POST /portals` (API) agenda `trigger_discover` automaticamente quando o worker esta ativo e
  `auto_discover` esta ligado (`discovery_queued: true`).
- `POST /auto/sync` (servico/API) coleta `imported`/`updated` com `metadata.needs_discovery` e
  agenda/executa a descoberta automaticamente.
- Na UI (`firmware/web/agent.html`), salvar um portal em **Portais e Credenciais** chama `peSync(true)`
  e ativar o acesso externo tambem sincroniza; o chat exibe o resumo do aprendizado automatico.
- Portais com status `blocked`, `needs_admin_auth` ou `auth_rejected` nao entram em loop de
  descoberta ate o admin aprovar/rejeitar o desafio.

### Desafios de autenticacao (admin)

Quando o login/descoberta detecta **2FA/MFA, OAuth, PIN, codigo por e-mail/SMS, link magico ou
CAPTCHA** (`detect_auth_challenge` em `playwright_driver.py`), o motor:

1. Marca o portal como `needs_admin_auth` e cria/reaproveita um registro em `auth_challenges`
   (`core/auth_challenge_manager.py`) com `kind`, `message`, `url`, `status`, `created_at`,
   `expires_at` (sem segredos).
2. Exibe o desafio em `/auth-challenges`, `/auto/status` (`auth_challenges`), `/portals`
   (`requires_admin`, `auth_challenge`, `auth_pending`), no painel **Portais e Credenciais** (botoes
   **Aprovar acesso** / **Rejeitar**) e nos comandos `/motor auth`, `/motor aprovar <id> <codigo>`,
   `/motor rejeitar <id>`.
3. Ao aprovar (`POST /auth-challenges/{id}/approve` ou `portal_auth_approve`), o segredo informado
   (`code`/`pin`/`token`/`otp`/`link`/`url`/`cookies`/`storage_state`) vai para o cofre criptografado
   (`vault.set_auth_secret`), o portal volta para `registered` e a descoberta e **revalidada**
   (`revalidate=true` por padrao). Se o portal ainda exigir outro fator, o desafio permanece
   `pending` com `last_error`.
4. Ao rejeitar (`POST /auth-challenges/{id}/reject`), o segredo e apagado, o portal fica
   `auth_rejected` e `needs_discovery=false`.
5. CAPTCHA nunca e contornado: o admin resolve manualmente no navegador e confirma a aprovacao.

---

## 2. Estrutura no Google Drive

```
CanalQb_PortalEngine/
  global_knowledge/index.json
  portals/<portal_id>/
    portal.json
    structure.json
    pages/<pagina>.json
    elements/<tipo>.json
    workflows/<nome>.json
    rules/rules.json
    api_documentation/api_hints.json
    tests/tests.json
    history/history.json
    history/versions/v0001/summary.json
    screenshots/*.png
```

Somente arquivos com extensoes permitidas sao enviados. Caminhos com `vault`, `credential`,
`secret`, `token`, `password`, `senha` ou `storage_state` sao ignorados. O conteudo passa por
sanitizacao antes de ser gravado/exportado (chaves sensiveis viram `***`; JWT/Bearer sao redigidos).

### OAuth do Google Drive

O Portal Engine usa o client OAuth ja existente em `leitura/secrets.local.txt`
(secao `Google OAuth - Drive`) ou `leitura/client_secret*.json`, com escopo padrao
`https://www.googleapis.com/auth/drive.file` (pode ser alterado por `PORTAL_ENGINE_DRIVE_SCOPE`).

No fluxo automatico, o refresh token ja autorizado no CanalQb e importado da tabela
`drive_connections` pela Edge Function `portal-engine-sync` e gravado **criptografado** no cofre
local (`portal_engine/vault/vault.json`). Se nao houver conexao no CanalQb, faca uma autorizacao
unica de fallback:

```powershell
python -m portal_engine auth-drive
```

O comando abre o navegador, recebe o retorno em `http://127.0.0.1:8765/oauth2callback` e guarda o
refresh token **criptografado** no cofre local. Depois disso:

```powershell
python -m portal_engine sync-drive
python -m portal_engine discover portal_001 --sync-drive
```

Sem autorizacao, o conhecimento continua salvo localmente e `sync-drive` informa claramente que o
Drive nao esta autorizado.

---

## 3. Modelo de IA

O roteador (`intelligence/model_router.py`) usa endpoints compativeis com OpenAI
(`POST <base_url>/chat/completions`). Ordem automatica:

1. `ollama_local` (`http://localhost:11434/v1`) se estiver respondendo;
2. `gemini` (Google AI Studio);
3. `openrouter`;
4. `tokenrouter`;
5. `deepinfra`;
6. `deepseek`;
7. `nvidia_nim`;
8. `ollama_cloud`.

As chaves sao lidas de variaveis de ambiente (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, etc.) ou de
`leitura/secrets.local.txt` / `leitura/dados_faltantes.txt`, sem nunca serem impressas. Se nenhum
provedor responder, a analise usa a heuristica deterministica (resumo, tipo de pagina, proposito e
risco de elementos, regras, workflows de leitura/pesquisa/formulario). Para forcar modo offline:

```powershell
$env:PORTAL_ENGINE_MODEL = "heuristic"
```

Variaveis uteis: `PORTAL_ENGINE_PROVIDER` (forca provedor), `PORTAL_ENGINE_MODEL_NAME` (forca
modelo), `PORTAL_ENGINE_DATA_DIR`, `PORTAL_ENGINE_VAULT_DIR`, `PORTAL_ENGINE_HEADLESS`,
`PORTAL_ENGINE_MAX_PAGES`, `PORTAL_ENGINE_MAX_DEPTH`, `PORTAL_ENGINE_OCR=1`,
`PORTAL_ENGINE_VAULT_KEY`, `PORTAL_ENGINE_DRIVE_FOLDER`.

---

## 4. Permissoes e seguranca

| Nivel | Permite |
| --- | --- |
| `none` | Nada |
| `read` | navegar, ler, pesquisar, baixar, verificar, consultar conhecimento |
| `interact` | tudo de `read` + clicar/preencher/selecionar sem envio |
| `change` | tudo de `interact` + enviar formularios, upload, workflows de alteracao (exige `confirm=true`) |
| `critical` | tudo de `change` + acoes destrutivas/financeiras (exige `confirm=true` e `allow_critical=true`) |

- **Confirmacao obrigatoria**: `change` e `critical` retornam `ok:false`,
  `requires_confirmation:true` e `status:"needs_confirmation"` quando `confirm` nao e `true`.
- **Classificacao de risco**: termos como `excluir`, `remover`, `apagar`, `pagar`, `comprar`,
  `cancelar conta`, `transferir` sao `critical`; `salvar`, `enviar`, `confirmar`, `criar`, `editar`,
  `upload`, `abrir chamado` sao `change`. O texto real do elemento e reavaliado antes do clique.
- **Revalidacao**: se o elemento clicado tiver risco maior que o planejado, a permissao e conferida
  novamente antes de qualquer efeito colateral.
- **URLs**: apenas `http`/`https`; bloqueia credenciais embutidas na URL, `file:`, `javascript:`,
  `data:` e hosts de metadata (`169.254.169.254`, `metadata.google.internal`). Acoes ficam restritas
  ao dominio do portal (ou `allowed_origins` configurados).
- **Segredos**: credenciais, `storage_state` e refresh token do Drive ficam no cofre local
  criptografado (`cryptography.fernet`), com chave em `portal_engine/vault/vault.key` (ignorada pelo
  Git) ou `PORTAL_ENGINE_VAULT_KEY`. Nunca sao gravados em SQLite, JSON de conhecimento, Drive ou logs.
- **Auditoria**: toda execucao/bloqueio gera registro em `audit_logs` e JSONL
  `data/execution_logs/audit-AAAA-MM-DD.jsonl`, com redacao de segredos.
- **CAPTCHA/MFA**: detectados e reportados como `blocked`/`captcha:true`; o motor **nao tenta
  contornar**. O usuario resolve manualmente.
- **Prompt injection**: HTML/texto de paginas sao tratados como dados nos prompts; o modelo e
  instruido a nao seguir instrucoes contidas na pagina.
- **Discovery**: por padrao nao clica em nada; cliques seguros (`allow_safe_clicks=true`) so ocorrem
  em botoes sem risco de alteracao/destruicao, com limite por pagina. Na versao 0.3.0 a exploracao
  dinamica interage apenas com abas/acordeoes/comboboxes/botoes de revelacao classificados como
  `interact` (sem risco de alteracao/destruicao), com limite por pagina.
- **Desafios de autenticacao**: 2FA/OAuth/PIN/codigo/link/CAPTCHA nunca sao contornados; o motor
  registra o desafio, solicita aprovacao explicita do admin e guarda o segredo no cofre local
  criptografado (nunca em SQLite, JSON, Drive ou logs).

---

## 5. MCP (Model Context Protocol)

Servidor em `portal_engine/mcp/server.py`, usando `MCPServer` do SDK oficial `mcp` (Python 2.x).

### Ferramentas

| Ferramenta | Descricao |
| --- | --- |
| `portal_register` | Cadastra portal (nome, URL, credenciais opcionais, permissoes, TLS autoassinado, `login_url`, seletores) |
| `portal_discover` | Descobre/aprende o portal (paginas, elementos, screenshots, regras, workflows) |
| `portal_analyze` | Reanalisa o conhecimento com o modelo instalado |
| `portal_list` | Lista portais (sem segredos) |
| `portal_get_knowledge` | Conhecimento completo do portal |
| `portal_search` | Pesquisa no conhecimento (`portal_id="all"` para todos) |
| `portal_navigate` | Navega para URL do portal |
| `portal_read` | Le conteudo da pagina (texto, titulos, tabelas, links) |
| `portal_click` | Clica por seletor ou nome (risco/confirmacao) |
| `portal_fill_form` | Preenche campos; `submit=true` exige `confirm=true` e permissao `change` |
| `portal_execute_workflow` | Executa workflow aprendido |
| `portal_download` | Baixa arquivo por URL ou elemento |
| `portal_upload` | Envia arquivo local (exige `change` + `confirm=true`) |
| `portal_verify` | Verifica pagina com checagens (`url_contains`, `title_contains`, `text_contains`, `selector_visible`, `table_min_rows`, `no_error`) |
| `portal_refresh_knowledge` | Redescobre, detecta mudancas e atualiza sem perder historico |
| `portal_history` | Historico e execucoes |
| `portal_repair` | Revalida/repara seletores |
| `portal_execute_request` | Pedido em linguagem natural (com confirmacao para alteracoes) |
| `portal_sync_drive` | Sincroniza conhecimento com Google Drive |
| `portal_status` | Status geral, modelo, Drive e contagens |
| `portal_inspect` | Inspeciona todos os elementos da pagina/portal (catalogo universal, frames, shadow DOM, abas, menus, midia, rede, console) |
| `portal_elements` | Consulta o catalogo universal salvo com filtros `kind`, `q`, `page_id`, `limit`, `offset` |
| `portal_act` | Acao universal (`click`, `dblclick`, `right_click`, `fill`, `type`, `select`, `check`, `uncheck`, `hover`, `press_key`, `scroll`, `wait`, `drag_and_drop`, `dialog`, `tab`, `extract`, `screenshot`, `evaluate`, `sequence`) |
| `portal_check` / `portal_hover` / `portal_press_key` / `portal_scroll` / `portal_wait` / `portal_drag` / `portal_dialog` / `portal_tab` | Atalhos para acoes universais especificas |
| `portal_extract` | Extrai tabela, texto ou atributos de um elemento |
| `portal_screenshot` | Captura screenshot da pagina ou de um elemento |
| `portal_evaluate` | Executa JavaScript seguro (bloqueia `fetch`, `localStorage`, `document.cookie`, `.click(` etc.) |
| `portal_sequence` | Executa uma sequencia de acoes universais em uma sessao |
| `portal_auth_challenges` | Lista desafios de autenticacao (2FA/OAuth/PIN/codigo/link/CAPTCHA) |
| `portal_auth_approve` | Aprova um desafio com `code`/`pin`/`token`/`otp`/`link`/`cookies`/`storage_state` e revalida o acesso |
| `portal_auth_reject` | Rejeita um desafio de autenticacao |

### Como conectar

Stdio (recomendado para Claude Code / clientes locais):

```powershell
python -m portal_engine mcp --transport stdio
```

Streamable HTTP local:

```powershell
python -m portal_engine mcp --transport streamable-http --host 127.0.0.1 --port 8788
# endpoint: http://127.0.0.1:8788/mcp
```

Exemplo de configuracao em cliente MCP (Claude Desktop/Code), usando o caminho do projeto:

```json
{
  "mcpServers": {
    "portal-engine": {
      "command": "python",
      "args": ["-m", "portal_engine", "mcp", "--transport", "stdio"],
      "cwd": "C:\\Users\\Qb\\Desktop\\esp"
    }
  }
}
```

No Claude Code (terminal):

```bash
claude mcp add portal-engine -- python -m portal_engine mcp --transport stdio
```

Para expor a um cliente remoto, use um tunel HTTPS (ex.: Cloudflare Tunnel) apontando para o
Streamable HTTP local e proteja o acesso na borda; o servidor local nao tem autenticacao propria.

---

## 6. API HTTP local

Inicie com `portal_engine\iniciar-portal-engine.bat` (servico automatico, porta 8790) ou no modo
simples:

```powershell
python -m portal_engine service --host 127.0.0.1 --port 8790
python -m portal_engine serve --host 127.0.0.1 --port 8790
```

CORS liberado para `https://esp32.canalqb.com.br`, `192.168.*`, `10.*`, `localhost` e
`127.0.0.1` (com `Access-Control-Allow-Private-Network: true`).

| Metodo | Rota | Descricao |
| --- | --- | --- |
| GET | `/health` | Disponibilidade |
| GET | `/status` | Status geral |
| GET | `/auto/status` | Status do servico automatico (sync, descoberta, Drive, erros) |
| POST | `/auto/sync` | Sincroniza portais/Drive com o CanalQb agora |
| POST | `/auto/sync-drive` | Sincroniza conhecimento com o Google Drive agora |
| POST | `/auto/discover` | Agenda descoberta (`portal_id` opcional) |
| POST | `/auto/run` | Agenda ciclo completo (sync + descoberta + Drive) |
| GET | `/resolve?q=` | Resolve portal por id/slug/nome/host |
| GET | `/portals` | Lista portais (com contagens, aprendizado, Drive e status Supabase) |
| GET | `/portals/{id}/status` | Status detalhado do portal + ultimo resultado automatico |
| POST | `/portals` | Cadastra portal |
| GET | `/portals/{id}` | Detalhe do portal |
| PATCH | `/portals/{id}` | Atualiza portal/permissoes |
| DELETE | `/portals/{id}` | Remove portal |
| POST | `/portals/{id}/permissions` | Define permissoes |
| POST | `/portals/{id}/discover` | Descoberta |
| POST | `/portals/{id}/analyze` | Analise |
| GET | `/portals/{id}/knowledge` | Conhecimento |
| GET | `/search?portal_id=&q=` | Busca no conhecimento |
| POST | `/portals/{id}/execute` | Executa acao estruturada |
| POST | `/portals/{id}/request` | Executa pedido em linguagem natural |
| POST | `/portals/{id}/verify` | Verifica |
| POST | `/portals/{id}/repair` | Repara seletores |
| POST | `/portals/{id}/refresh` | Atualiza conhecimento |
| GET | `/portals/{id}/history` | Historico/execucoes |
| POST | `/portals/{id}/sync-drive` | Sincroniza portal com Drive |
| POST | `/sync-drive` | Sincroniza tudo |
| GET | `/drive/status` | Status do Drive |
| POST | `/auth-drive` | Inicia OAuth loopback |
| GET | `/portals/{id}/elements` | Catalogo universal salvo (`kind`, `q`, `page_id`, `limit`, `offset`) |
| POST | `/portals/{id}/inspect` | Inspeciona elementos ao vivo (`url`, `limit`, `save`) |
| GET | `/auth-challenges` | Lista desafios de autenticacao (`status`, `portal_id`, `limit`) |
| GET | `/portals/{id}/auth-challenges` | Desafios de um portal |
| POST | `/portals/{id}/auth-challenges` | Cria/atualiza desafio manualmente |
| POST | `/auth-challenges/{cid}/approve` | Aprova desafio com segredo do admin e revalida (`revalidate`) |
| POST | `/auth-challenges/{cid}/reject` | Rejeita desafio |
| POST | `/auth-challenges/{cid}/complete` | Marca desafio como concluido |
| GET | `/player/info` | Capacidades do player, `lan_base_url`, caminhos de stream e `codecs` (video `h264`/`vp9`/`av1`/`hevc`/`hdr`; audio `aac`/`heac`/`xhe-aac`/`eac3`/`ac3`/`opus`/`flac`/`mp3`) + `codec_capabilities` |
| POST | `/player/register` | Registra stream (`url`, `title`, `portal_id?`, opcionais `codec_pref`, `codec_hints`, `codecs`, `video_codec`, `audio_codec`) e devolve `id`, `marker` (`[[canalqb_stream:ID]]`), `play_url`, `mode`, `drm`, `codecs`, `codec_hints`, `video_codec`, `audio_codec`, `codec_note` |
| GET | `/player/streams` | Lista streams registrados |
| DELETE | `/player/streams/{id}` | Remove stream (e arquivo importado) |
| POST | `/player/resolve` | Resolve `ref` (`stream:ID`, `[[canalqb_stream:ID]]`, `drive:ID`, URL direta, portal) em `mode`, `direct_url`, `hls_url`, `dash_url`, `embed_url`, `esp32_url`, `open_url`, `codecs`, `codec_hints`, `video_codec`, `audio_codec`, `codec_pref`, `codec_note` |
| POST | `/player/open` | Abre janela/player na borda (`portal_id`, `url`, `title`, `edge:true`, `codec_pref`, `codecs`) — para DRM/Netflix usa o navegador oficial com a sessao do portal, injeta `CODEC_PROBE_JS` e retorna `browser_codecs`; com `codec_pref.video=hevc`/`hdr` adiciona `--enable-features=PlatformHEVCDecoderSupport` |
| GET | `/player/windows` | Lista janelas abertas pelo player |
| POST | `/player/windows/{id}/close` | Fecha janela do player |
| POST | `/player/import` | Importa arquivo local (base64) para `portal_engine/data/streams/{id}/` |
| GET/HEAD | `/player/stream/{id}` | Serve arquivo importado com `Range`/HTTP 206 e `Accept-Ranges: bytes` (416 para range invalido) |
| GET/HEAD | `/player/proxy?url=` | Proxy de streams externos com `Range`/206; bloqueia hosts locais/metadados (`169.254.*`, `file:`, etc.) |
| POST | `/portals/{id}/video` | Resolve video/stream de um portal; para DRM (Netflix) retorna `mode: portal_browser`, `drm: true`, `open_url`, `codecs`/`codec_hints` (H.264/VP9/AV1/HEVC+HDR e AAC/E-AC-3/xHE-AAC) e `codec_note` (sem bypass) |

### 6.1 Player e streams (Edge Player + ESP32)

- **Edge Player** (`firmware/web/agent.html`): painel lateral dockado a direita da conversa (`#edgePlayer`), redimensionavel e minimizavel, aberto pelo botao **Player** no rodape, pelos botoes **Player** em links/marcadores de video (`[[canalqb_video:ID]]`, `[[canalqb_stream:ID]]`), pelos comandos `/player`, `/video`, `/stream`, `/netflix` ou ao colar/importar um arquivo de video/audio/legenda.
- **Formatos**: HTML5 nativo (MP4, WebM, OGG, MOV, M4V, MKV, TS, AVI, FLV, 3GP, M2TS, MP3, M4A, WAV, FLAC, AAC, OPUS), HLS `.m3u8` (`hls.js` via CDN com fallback nativo), DASH `.mpd` (`dash.js` via CDN), YouTube/Vimeo/Twitch/Dailymotion (embed), Google Drive (`drive.google.com/file/d/ID`, `drive:ID`), streams do portal e arquivos locais (object URL + upload Drive/biblioteca + `POST /api/stream`).
- **Recursos**: play/pause, seek, tempo, volume/mudo, velocidade, legendas `.vtt`/`.srt` (SRT convertido para VTT em JS), Picture-in-Picture, Document Picture-in-Picture, fullscreen, fila/playlist, copiar URL para o ESP32 e abrir o Portal Engine.
- **Netflix e sites com DRM**: nao ha bypass de DRM nem iframe forcado. O botao **Netflix**/`/netflix` abre o player oficial na borda direita da tela (via `POST /player/open` no Portal Engine local com a sessao autenticada do portal, ou popup `window.open` posicionado na borda), mantendo o chat visivel.
- **ESP32**: `GET/POST /api/stream` no firmware consulta/registra/resolve streams via `media-stream` (Supabase) e `portal-credentials` (`action=stream`), com fallback para o Portal Engine local na LAN (`lan_base_url`, `http://<ip>:8790/player/...`). O ESP32 pode consultar portal, internet, link direto ou video importado na conversa.
- **Codecs modernos (H.264/VP9/AV1/HEVC-HDR + AAC/E-AC-3/xHE-AAC)**: o Edge Player detecta suporte via `MediaSource.isTypeSupported`, `canPlayType` e `MediaCapabilities.decodingInfo` (`mp4a.40.2`, `mp4a.40.5`/`.29`, `mp4a.40.42`, `ec-3`, `ac-3`, `hvc1`/`hev1`/`dvh1`, `av01`, `vp09`, `avc1`), oferece seletores de preferencia de video/audio (`auto` por padrao) e escolhe nivel/faixa compativel em HLS (`hls.js`) e DASH (`dash.js`), com fallback para H.264+AAC e overlay/aviso claro quando o navegador/SO nao tem decoder (ex.: HEVC ou E-AC-3 no Chrome desktop). O Portal Engine detecta hints por URL/extensao/MIME (`detect_codec_hints`), propaga `codecs`/`codec_hints`/`video_codec`/`audio_codec`/`codec_pref`/`codec_note` nas rotas `/player/*`, e ao abrir a janela oficial (`/player/open`) recebe `codec_pref`/`codecs`, ajusta flags do Chromium e devolve `browser_codecs`. Para Netflix/DRM nao ha bypass: a negociacao de codecs ocorre no player oficial na borda.

---

## 7. CLI

```powershell
python -m portal_engine init
python -m portal_engine register --name "Meu Portal" --url https://exemplo.com --username usuario --ask-password --permission read
python -m portal_engine list
python -m portal_engine discover portal_001 --max-pages 25 --max-depth 2 --max-safe-clicks 3
python -m portal_engine inspect portal_001 --limit 200 --save
python -m portal_engine elements portal_001 --kind button --q abrir --limit 50
python -m portal_engine auth-challenges --status pending
python -m portal_engine auth-approve chal_xxx --code 123456 --note "codigo recebido pelo admin"
python -m portal_engine auth-reject chal_xxx --note "acesso nao autorizado"
python -m portal_engine knowledge portal_001
python -m portal_engine search portal_001 "produtos"
python -m portal_engine request portal_001 "ler o conteudo do portal"
python -m portal_engine execute portal_001 click --params "{\"name\":\"Abrir modal\"}"
python -m portal_engine permissions portal_001 --level change --allow-change --allow-upload
python -m portal_engine verify portal_001
python -m portal_engine repair portal_001
python -m portal_engine history portal_001
python -m portal_engine sync-drive
python -m portal_engine auth-drive
python -m portal_engine mcp --transport stdio
python -m portal_engine service --host 127.0.0.1 --port 8790
python -m portal_engine service --once --discover
python -m portal_engine service --install-autostart --host 127.0.0.1 --port 8790
python -m portal_engine service --status
python -m portal_engine service --stop
python -m portal_engine serve --port 8790
```

Prefira `--ask-password` ou a variavel `PORTAL_ENGINE_PORTAL_PASSWORD` para nao deixar a senha no
historico do shell.

---

## 8. Testes

Suite ponta a ponta com servidor HTTP mock local e Chrome headless:

```powershell
$env:PORTAL_ENGINE_MODEL = "heuristic"
python -m unittest portal_engine.tests.test_portal_engine -v
python -m unittest portal_engine.tests.test_auto_service -v
python -m unittest portal_engine.tests.test_universal_elements -v
python -m unittest portal_engine.tests.test_auth_challenges -v
python -m unittest portal_engine.tests.test_player_streams -v
# ou toda a suite:
python -m unittest discover -s portal_engine/tests -v
```

Cobertura: descoberta com login e multiplas paginas, extracao de botoes/links/formularios/tabelas,
geracao de regras/workflows, leitura, pesquisa, verificacao, bloqueio por permissao, confirmacao de
alteracao, envio de formulario, download, upload, autorreparo de seletor, deteccao de mudanca de
pagina com preservacao de historico, cofre criptografado sem texto puro, sincronizacao com Drive
fake sem segredos, ferramentas MCP e endpoints da API; catalogo universal (40+ tipos de elementos,
shadow DOM, iframes same/cross-origin, ARIA, abas, acordeoes, combobox/listbox, menus, modais,
paginacao, midia, canvas/SVG, custom elements, scroll containers, cookies banner, validacao, rotas
SPA), acoes universais (click/hover/fill/contenteditable/select/check/switch/radio/scroll/wait/
dialog/popup+abas/drag&drop/upload file chooser/extract/screenshot/evaluate/sequence), auto-descoberta
ao inserir portal, desafios de 2FA/PIN/OAuth/e-mail/SMS/link/CAPTCHA com aprovacao/rejeicao e
revalidacao, e endpoints/ferramentas MCP novas.

Resultado verificado nesta entrega (2026-12-27, player/streams):

- `python -m unittest portal_engine.tests.test_player_streams -v`: **8/8 testes OK** em 0,78 s (deteccao de fontes Netflix/YouTube/Vimeo/Twitch/Dailymotion/Drive/HLS/DASH/nativo/audio/stream/portal, `Range`/206/416, registro/lista/resolve/delete, importacao + HTTP `HEAD`/`Range`, proxy com bloqueio de hosts locais, rotas `/player/*` e `/portals/{id}/video`, deteccao de CAPTCHA sem falso positivo e codecs/hints + `/player/open` com `CODEC_PROBE_JS`).
- `python -m unittest portal_engine.tests.test_auth_challenges portal_engine.tests.test_auto_service -v`: **9/9 testes OK**.
- Servico local reiniciado em `127.0.0.1:8790`; `GET /portals` em 0,03 s (contagens via `COUNT(*)` em `portal_counts`), `portal_002` (Netflix) `status=analyzed`, `requires_admin=false`, `auth_pending=false`, 42 paginas e 6.253 elementos; `GET /portals/portal_002/elements?limit=10` retorna elementos reais; `GET /player/info` lista as 17 capacidades (incluindo `codecs-avc-vp9-av1-hevc`, `codecs-aac-eac3-xhe-aac` e `codec-hints`) e `codecs.video`/`codecs.audio`; `POST /player/register`/`resolve` com `filme_hevc_eac3.mp4` devolve `video_codec=hevc`, `audio_codec=eac3`, `codec_hints=[hevc,hdr,eac3]` e `codec_pref`; `POST /portals/portal_002/video` retorna `codecs` DRM e `codec_note`.

Resultado verificado nesta entrega (2026-12-26):

- `python -m unittest discover -s portal_engine/tests -v`: **26/26 testes OK** em 220,8 s (10 de `test_portal_engine`, 4 de `test_auto_service`, 7 de `test_universal_elements` e 5 de `test_auth_challenges`).

Resultado verificado nesta entrega (2026-12-24):

- `python -m unittest portal_engine.tests.test_portal_engine -v` com `PORTAL_ENGINE_MODEL=heuristic`: **10/10 testes OK** (portal mock local + Chrome headless).
- `python -m unittest portal_engine.tests.test_auto_service -v`: **4/4 testes OK** (importacao/atualizacao/toggle de portais, importacao do token Drive, worker automatico, API e CORS, e regressao de portal sem tela de login).
- Handshake MCP real via stdio (`mcp.client.stdio` + `ClientSession`): servidor `portal-engine`, **20 ferramentas** listadas, `portal_status` respondendo `ok:true`.
- Sincronizacao real com o CanalQb: 3 portais importados com credenciais no cofre (`auth_ok: true`), token do Drive importado (conta Google autorizada), `sync-drive` OK com 19/88/14 arquivos por portal em `CanalQb_PortalEngine`.
- Descoberta real: Portal Corporativo (`portal_001`) login OK, 3 paginas, 328 elementos, 5 workflows, 7 regras (67,6 s); Portal Corporativo (`portal_003`) login OK, 1 pagina, 3 elementos, 3 workflows, 1 regra (13 s); Netflix (`portal_002`) sem tela de login, 25 paginas, 1591 elementos, 27 workflows, 27 regras (descoberta automatica concluida; analise com fallback heuristico no modo auto).
- Servico automatico em execucao em `127.0.0.1:8790` (API) e MCP em `127.0.0.1:8788/mcp`, com autostart instalado (`CanalQbPortalEngine.vbs`) e ciclo automatico ativo (sync a cada 5 min, descoberta a cada 24 h, Drive automatico); `/portals` confirma 3 portais com `needs_discovery:false`, `auth_ok:true` e `drive_synced_at` preenchido.
- Drive real: estrutura `CanalQb_PortalEngine/portals/<id>/...` populada corretamente; 727 arquivos orfaos `Untitled` (594 JSON + 133 PNG) de sincronizacoes anteriores foram removidos da raiz; segunda sincronizacao do `portal_001` reaproveitou 17/19 arquivos inalterados por MD5.
- Servico/API testados localmente (`/health`, `/auto/status`, `/portals`, `/resolve?q=support_portal`, CORS preflight 200 com `Access-Control-Allow-Private-Network: true`, MCP 8788 ouvindo); nenhuma senha em texto puro em SQLite/conhecimento.
- CLI: `init` e `status` OK; `security-check.py`: **0 critico / 10 avisos conhecidos**.

---

## 9. Limitacoes e proximos passos

- **OAuth do Drive**: no fluxo automatico o refresh token e importado do CanalQb; se nao houver
  conexao la, e necessaria uma autorizacao interativa unica (`auth-drive`). Sem isso a
  sincronizacao fica desabilitada e o conhecimento permanece local.
- **Portais reais**: as credenciais sao importadas automaticamente do Supabase via Edge Function
  `portal-engine-sync` (requer `leitura/portal_engine_sync_token.txt` ou `PORTAL_ENGINE_SYNC_TOKEN`).
  Portais que exigem `login_url` ou seletores especificos ainda podem precisar de ajuste manual.
  O portal Netflix (`portal_002`) foi importado e descoberto automaticamente (25 paginas, 1591 elementos, 27 workflows, 27 regras), sem tela de login inicial.
- **SPA/hash routes**: rotas `#/...` sao preservadas na normalizacao, mas a descoberta depende dos
  links renderizados no DOM; para SPAs complexas pode ser necessario aumentar `max_depth` ou
  cadastrar URLs/paginas manualmente.
- **CAPTCHA/MFA**: nao ha bypass; o portal fica marcado como `blocked`/`needs_admin_auth` e gera um
  desafio de autenticacao para o admin aprovar/rejeitar no painel ou via API/chat.
- **OCR**: opcional (`PORTAL_ENGINE_OCR=1`) e depende do Tesseract instalado.
- **Modelo**: quando nenhum provedor responde, a analise e heuristica (mais simples, porem
  deterministica). O roteador nao faz streaming.
- **Autostart**: instalado no Windows pelo `--install-autostart`; em outros sistemas o servico deve
  ser iniciado manualmente (`python -m portal_engine service`).
- **Proximos passos**: testes de regressao por portal, ampliar cobertura de SPAs, interface web
  local dedicada e execucao de acoes de escrita pelo chat com confirmacao explicita.
