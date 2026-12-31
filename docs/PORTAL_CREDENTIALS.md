# Portal Credentials (Portais e Credenciais)

Categoria de configuracao do administrador para cadastrar portais externos
(link, login e senha) com a senha **criptografada no banco de dados** e
compartilhada para todos os dispositivos/usuarios autenticados do ESP32.

Portais suportados:

- **Portal Corporativo** (Nextcloud com certificado TLS autoassinado, autenticacao
  Basic + OCS + WebDAV).
- **Portal Corporativo - Uso ele sempre** (`portal.exemplo.local`), SPA React
  com API REST em `https://portal.exemplo.local/` e `/api/v2`
  (login `POST /auth/login`, troca de empresa do grupo `POST /auth/group-company`,
  projetos, clientes, chamados, mensagens, suprimentos, despesas etc.).
- Portais genericos com formulario HTML de login (sessao por cookie mantida
  apenas em memoria durante a requisicao).

## Arquivos

| Arquivo | Funcao |
| --- | --- |
| `supabase/migrations/0010_portal_credentials.sql` | Tabelas `esp32.portal_credentials` e `esp32.portal_access_logs`, trigger de `updated_at`, RLS e grants apenas para `service_role` |
| `supabase/functions/_shared/portal.ts` | AES-GCM (Web Crypto), validacao de URL/SSRF, HTTP(S) com `node:https`/`node:http`, TLS autoassinado opt-in, OCS/WebDAV do Nextcloud, login generico por formulario/cookie, adaptador Portal de Chamados (login, troca de empresa, navegacao e allowlist de leitura) |
| `supabase/functions/portal-credentials/index.ts` | Edge Function autenticada por dispositivo (`authDevice`) com acoes `list`, `get`, `save`, `delete`, `test`, `list_files`/`dav_list`, `fetch`, `login`, `browse`/`navigate` e `exec`/`api` |
| `firmware/src/main.cpp` | Proxy HTTPS `POST /api/portals` (autentica o dispositivo e encaminha para `portal-credentials`) |
| `firmware/web/agent.html` | Secao **Configuracoes > Portais / Credenciais** (`#cs-portais`), botao **Entrar / Navegar**, comandos do chat e contexto automatico no prompt |

## Modelo de dados

### `esp32.portal_credentials`

| Coluna | Descricao |
| --- | --- |
| `id` | UUID do portal |
| `device_id` | Dispositivo dono do cadastro (FK `esp32.devices`) |
| `name` / `slug` | Nome exibido e apelido unico por dispositivo (usado nos comandos do chat) |
| `url` | Link de acesso validado (sem usuario/senha na URL) |
| `username` | Login do portal |
| `password_ciphertext` / `password_iv` | Senha cifrada em AES-GCM (base64) e IV aleatorio de 12 bytes |
| `password_hint` | Apenas mascara (`********`); a senha nunca e devolvida pela API |
| `kind` | `auto`, `nextcloud`, `generic` ou `support_portal` |
| `allow_self_signed` | Permite certificado TLS autoassinado apenas para este portal |
| `is_active` / `shared` | Acesso externo do portal: ativo/desativado e compartilhado com todos os usuarios autenticados. Quando desativado, o portal fica oculto para usuarios comuns e o servidor bloqueia login, navegacao, testes, listagem e consultas |
| `created_by` | E-mail do administrador que cadastrou (uso interno; nao exposto na API) |

### `esp32.portal_access_logs`

Auditoria de `test`, `list_files`, `fetch`, `login`, `browse` e `exec`
(dispositivo, portal, acao, `ok`, status HTTP, erro resumido e `client_id`).
Nenhuma senha, token ou cookie e registrado.

## Criptografia e seguranca

- A senha e cifrada no servidor com **AES-GCM** usando a chave do segredo
  `PORTAL_CREDENTIALS_KEY` (32 bytes em base64 ou passphrase derivada por
  SHA-256). O IV e gerado aleatoriamente a cada gravacao.
- A senha **nunca** e retornada por `list`/`get`/`save`/`test`/`fetch`/`login`/
  `browse`/`exec`, nunca vai para `localStorage`, `prefs`, `config_geral.json`,
  Google Drive, firmware, HTML ou logs.
- Tokens de acesso (Portal de Chamados), cookies de sessao (portais genericos) e o token
  temporario do Nextcloud ficam **somente em memoria no servidor** durante a
  requisicao e nunca sao devolvidos ao navegador/ESP32.
- **Somente o administrador** cadastra, edita ou exclui portais. O backend
  confere se a conta Google conectada em `drive_connections.account_email`
  para o `client_id` e igual a `devices.admin_email`.
- **Todos os usuarios autenticados** podem listar, abrir o link, testar o
  acesso, entrar/navegar autenticado, listar arquivos (WebDAV) e executar as
  funcoes de leitura permitidas usando a senha descriptografada apenas no
  servidor.
- Protecao contra SSRF: bloqueia `localhost`, IPs privados/loopback/link-local,
  `metadata.google.internal`, credenciais embutidas na URL e redirecionamentos
  para hosts privados. Em redirecionamento para outro host, a autenticacao e
  removida; no login generico so e permitido redirecionar no mesmo host/porta.
- Certificado TLS autoassinado e **opt-in por portal** (`allow_self_signed`).
  Por padrao a validacao TLS permanece ativa.
- No portal de chamados, o adaptador so acessa `api.portal.exemplo.local` /
  `portal.exemplo.local` e aplica uma **allowlist somente leitura (GET)** com
  endpoints de empresas, projetos, clientes, contratos, chamados, mensagens,
  pecas, anexos, suprimentos, despesas, produtos e faturas. POST/PUT/DELETE nao
  sao permitidos pelo agente.
- RLS habilitada e `anon`/`authenticated` sem acesso; apenas `service_role`
  (Edge Functions) acessa as tabelas.

## Endpoint do ESP32 (`POST /api/portals`)

O firmware autentica o dispositivo e encaminha o JSON para a Edge Function
`portal-credentials` em `https://<projeto>.supabase.co/functions/v1`.

| Acao | Quem pode | Descricao |
| --- | --- | --- |
| `list` | Todos | Lista portais ativos (admin com `include_inactive: true` ve inativos); retorna `is_admin`, `has_key` e portais sem senha |
| `get` | Todos | Retorna um portal sanitizado por `id`, `slug` ou `name` |
| `save` | Admin | Cria/atualiza portal; criptografa a senha; senha vazia em edicao mantem a atual; `clear_password: true` remove a senha |
| `delete` | Admin | Exclui o portal e a senha cifrada |
| `set_active` / `toggle` | Admin | Ativa ou desativa o acesso externo do portal (`id` + `is_active: true/false`), sem alterar a senha; retorna o portal sanitizado |
| `test` | Todos | Descriptografa no servidor e testa o portal: Portal de Chamados faz login real na API e retorna usuario/empresas/projetos/funcoes; Nextcloud testa OCS + WebDAV; generico testa pagina |
| `list_files` / `dav_list` | Todos | Lista pastas/arquivos via WebDAV do Nextcloud (`path` opcional) |
| `fetch` | Todos | Busca pagina do mesmo host ou, no Portal de Chamados, navega/resume o portal autenticado (retorna `login_page` e `authenticated`) |
| `login` | Todos | Faz login no servidor e retorna usuario autenticado, empresas, projetos e contagem de funcoes (sem token/senha) |
| `browse` / `navigate` | Todos | Faz login, navega e retorna o contexto autenticado: no Portal de Chamados devolve usuario, empresa do grupo, empresas disponiveis, projetos, clientes, permissoes/politicas, funcoes/menu, catalogo de consultas/API e links; no Nextcloud devolve usuario, pasta e itens; em portal generico devolve titulo, trecho, `mode` (`portal_browser`/`spa`/`drm`), `open_url`, contagem/amostra de `elements` (button, link, input, select, heading, form, tab, checkbox, textarea, label), links e formularios |
| `stream` / `video` | Todos | Resolve video/stream de um portal para o Edge Player (`url` opcional): extrai `<video>`, `<source>`, HLS `.m3u8`, DASH `.mpd`, YouTube/Vimeo/Drive ou detecta DRM/SPA (Netflix) e retorna `mode: portal_browser`, `drm: true`, `open_url` e `codecs`/`codec_hints`/`codec_note` (H.264/VP9/AV1/HEVC+HDR e AAC/E-AC-3/xHE-AAC; sem bypass) |
| `exec` / `api` | Todos | Executa uma consulta de leitura permitida (allowlist) no portal autenticado; no Portal de Chamados aceita `method` (somente GET), `path`, `query` e `group_company_id` opcional |
| `search_clients` / `search_clients` | Todos | Pesquisa clientes do Portal de Chamados autenticado por nome, CNPJ ou id (`q`, `group_company_id` opcional) e devolve ate 25 clientes sanitizados + total; usado pelo fluxo guiado para nao baixar a lista inteira |

Exemplo de corpo:

```json
{"action":"browse","client_id":"default","id":"<uuid-do-portal>","group_company_id":18}
```

```json
{"action":"exec","client_id":"default","id":"<uuid-do-portal>","method":"GET","path":"/ticket/my/queue/1/5746","group_company_id":1}
```

## Interface (Configuracoes > Portais / Credenciais)

- Menu lateral do agente: botao **Portais / Credenciais** (`data-s="portais"`).
- Formulario visivel apenas para o administrador: nome, link, login, senha
  (`type="password"`, `autocomplete="new-password"`), tipo (`auto`,
  `nextcloud`, `generic`, `support_portal`), **Permitir certificado TLS autoassinado** e
  **Acesso externo ativado**.
- Lista visivel para todos: **Entrar / Navegar** (login e navegacao pelo
  servidor, com funcoes/dados no chat), **Abrir portal** (abre o link no
  navegador), **Testar acesso** e **Listar arquivos** (Nextcloud/generico).
  Cada item mostra **acesso externo ativado** ou **acesso externo desativado**;
  o admin ve o botao **Desativar acesso externo** / **Ativar acesso externo**
  em cada item, alem de **Testar todos**, **Editar** e **Excluir**.
- Quando o acesso externo esta desativado, os botoes **Entrar / Navegar**,
  **Testar acesso** e **Listar arquivos** ficam ocultos e o servidor recusa
  qualquer acao externa naquele portal; **Abrir portal**, **Editar** e
  **Excluir** continuam disponiveis para o admin.
- O campo de senha e limpo apos salvar e a lista mostra apenas a mascara
  `********`.
- A lista e atualizada automaticamente a cada 90 s durante a sessao; o botao
  **Testar todos** testa apenas os portais com acesso externo ativado e nao
  reativa automaticamente portais desativados.

## Comandos do chat

- `/portal` - lista os portais cadastrados (sem senha)
- `acessar <nome>` / `entrar <nome>` / `conectar <nome>` - faz login e navega
  pelo servidor, mostrando usuario, empresa, projetos, permissoes e funcoes
- `abrir chamado <nome>` / `quero abrir um chamado no <nome>` / `abrir chamado para serie 123456` - faz login no servidor (`browse`), seleciona a empresa do grupo conforme a marca citada (`Empresa A` para Lexmark/Xerox, `Empresa B` para Zebra), extrai a serie e pergunta **"Para quem voce quer abrir o chamado?"** (cliente por nome/CNPJ/id ou projeto). Quando o cliente e identificado, abre `https://portal.exemplo.local/` (**Chamados > Solicitar**) em nova aba e mostra o resumo. Sem portal citado, usa o portal de chamados cadastrado por padrao. Digite `cancelar` para sair.
- `abrir <nome>` / `abrir portal <nome>` - abre o link no navegador
- `navegar <nome> [caminho]` - faz login e navega para o caminho informado
- `funcoes <nome>` / `permissoes <nome>` - mostra as funcoes/menu e permissoes
  do usuario autenticado
- `login <nome>` - valida o login no servidor e mostra usuario/empresas
- `testar <nome>` / `status <nome>` - valida o portal no servidor
- `listar arquivos <nome> [caminho]` / `o que tem no <nome>` - lista pastas e
  arquivos via WebDAV (Nextcloud) ou mostra funcoes/projetos (Portal de Chamados)
- `/portal acessar <nome>`, `/portal navegar <nome> <caminho>`,
  `/portal funcoes <nome>`, `/portal login <nome>`
- `/portal api <nome> GET <caminho>` - executa uma consulta de leitura da
  allowlist (ex.: `/portal api portal antigo GET /ticket/my/queue/1/5746`)

### Uso automatico nas consultas do chat

- Ao mencionar um portal cadastrado (nome, apelido, host ou termos como
  `portal_corporativo`/`empresa_b`/`zebra`/`lexmark`/`xerox` para o portal de chamados), o chat
  chama `browse` no servidor usando as credenciais protegidas e anexa ao prompt:
  usuario autenticado, empresa do grupo, empresas disponiveis, projetos,
  clientes, permissoes/politicas, funcoes/menu, catalogo de consultas/API e
  dados retornados. A senha nunca e exibida nem pedida no chat.
- Mensagens de acompanhamento (ex.: "quais chamados abertos?") reaproveitam o
  ultimo portal citado (`portalLastRef`).
- Para o Portal de Chamados, o sistema detecta a intencao e executa consultas de leitura
  automaticamente: chamados da fila do projeto (`/ticket/my/queue`), mensagens
  de um chamado (`/ticket/message/{id}`), pecas/anexos, clientes do projeto
  (`/client/byProject`), suprimentos, contratos, despesas e faturamento quando
  houver numero de fatura. Se a mensagem citar `Empresa B`/`zebra` usa a empresa
  do grupo Empresa B; se citar `Empresa A`/`lexmark`/`xerox` usa Empresa A; caso
  contrario usa a primeira empresa retornada.
- Para o Nextcloud, `browse` devolve usuario, pasta atual, itens e funcoes
  disponiveis; para portais genericos devolve titulo, trecho, links e
  formularios da pagina autenticada.
- Portais com acesso externo desativado nao sao consultados nem reativados
  automaticamente; o administrador precisa clicar em **Ativar acesso externo**
  em Configuracoes > Portais / Credenciais para liberar novamente.

## Portal Portal Corporativo

- Tipo: Nextcloud (marca PORTAL_CHAMADOS), autenticacao Basic, OCS
  (`/ocs/v2.php/cloud/user?format=json`) e WebDAV
  (`/remote.php/dav/files/<usuario>/`).
- Certificado autoassinado: marcar **Permitir certificado TLS autoassinado** no
  cadastro do portal.
- Cadastro (somente admin): nome `Portal Corporativo`, link informado pelo usuario,
  login informado pelo usuario, senha informada pelo usuario (nao versionar),
  tipo `auto` ou `nextcloud`, TLS autoassinado marcado.

## Portal Corporativo (`portal.exemplo.local`)

- Deteccao automatica pelo host `portal.exemplo.local` (ou `kind: "support_portal"`).
- Login: `POST https://portal.exemplo.local/` com
  `{email, senha, rememberMe:true}`. O token Bearer fica somente em memoria.
- Quando o usuario tem mais de uma empresa do grupo, o adaptador chama
  `POST /auth/group-company` com `{changeToGroupCompanyId}` para obter o token
  com as permissoes da empresa selecionada (padrao: primeira empresa de
  `/group-company/my`; pode ser escolhida por `group_company_id`).
- Contexto retornado por `browse`: usuario (sem token/claims sensiveis),
  empresa do grupo, empresas disponiveis, projetos (`/project/{groupCompanyId}`),
  clientes (`/client?groupCompanyId=...`, amostra de 40 + total em
  `clients_total`), permissoes/politicas (extraidas dos claims do token, sem
  devolver o token) e funcoes/menu filtradas pelas politicas (`ViewRequests`,
  `FollowRequest`, `CreateRequests`, `CreateRequestSac`, `ViewSupplies`,
  `GenerateExpenseReport`, etc.).
- Consultas de leitura permitidas por `exec` (GET): `/group-company/my`,
  `/project/{gc}`, `/api/v2/project/{gc}`, `/admin/role/myAllowed`,
  `/client`, `/client/byProject`, `/api/v2/client`, `/contract/list`,
  `/ticket/my/queue/{gc}/{proj}`, `/ticket/my/queue/ByCreateDate/{gc}/{proj}/{from}/{to}`,
  `/ticket/message/{ticketId}`, `/api/v2/ticketpart/byTicket/{ticketId}`,
  `/api/v2/fileattachmentticket/ticket/{ticketId}`,
  `/api/v2/ticket/technical/*`, `/ticket/slas`, `/ticket/services/available`,
  `/supply?projectId=...`, `/supplyshiped/...`,
  `/api/v2/ticketsupplynew/ByCreateDate/...`,
  `/api/v2/ticketsupplydevolution/ByCreateDate/...`,
  `/api/v2/ticketnewhardware/ByCreateDate/...`,
  `/api/v2/ModelOfContractToNewHardware/...`, `/api/v2/product/{gc}`,
  `/api/v2/expenses/bycreatedate/...`, `/billet/{billingId}`,
  `/request-billing/supplies-shipment`, `/billing/*`.
- Respostas de `exec` sao limitadas a 80 itens por lista para proteger a RAM do
  ESP32; a senha e o token nunca saem do servidor.

## Implantacao

A migracao `0010_portal_credentials.sql`, o segredo `PORTAL_CREDENTIALS_KEY` e
a Edge Function `portal-credentials` (`--no-verify-jwt`, autenticacao por
`authDevice`) ja estao publicados no projeto `ouwaaeiqemiguqdmwnib`. Os portais
**Portal Corporativo** e **Portal Corporativo - Uso ele sempre** estao cadastrados
e ativos.

Para uma nova instalacao:

1. Aplicar a migracao `0010_portal_credentials.sql` (`supabase db push` ou SQL
   editor do projeto).
2. Definir o segredo `PORTAL_CREDENTIALS_KEY` no Supabase (32 bytes aleatorios
   em base64; **nao gravar o valor no repositorio**).
3. Publicar a Edge Function `portal-credentials` com `--no-verify-jwt`.
4. No agente, entrar como administrador, abrir **Configuracoes > Portais /
   Credenciais**, cadastrar o portal com a senha e marcar o TLS autoassinado
   quando necessario.
5. Clicar **Testar acesso** (ou **Testar todos**) e confirmar HTTP 200.

## Integracao com o Portal Engine (motor universal 0.3.0)

Os portais cadastrados em **Portais e Credenciais** sao sincronizados com o Portal Engine local
(`portal_engine`, API `http://127.0.0.1:8790`, MCP `http://127.0.0.1:8788/mcp`) pela Edge Function
`portal-engine-sync`. Na versao 0.3.0:

- **Aprender no motor e automatico**: ao salvar um portal na UI (`savePortal`), ao ativar o acesso
  externo (`setPortalAccess`) ou quando `POST /auto/sync` importa/atualiza um portal com
  `metadata.needs_discovery`, o motor agenda/executa a descoberta universal (catalogo de 100% dos
  elementos, Shadow DOM aberto, iframes, ARIA, abas, acordeoes, combobox, modais, paginacao, midia,
  canvas/SVG, custom elements e scroll). O botao **Aprender no motor** continua disponivel para
  reexecutar manualmente e ha o botao **Inspecionar elementos** para ver o catalogo ao vivo.
- **Desafios de autenticacao (admin)**: se o portal exigir 2FA/MFA, OAuth, PIN, codigo/link por
  e-mail/SMS ou CAPTCHA, o motor nao contorna. Ele marca o portal como `needs_admin_auth`, cria um
  desafio em `/auth-challenges` e exibe no painel **Portais e Credenciais** (e nos comandos
  `/motor auth`, `/motor aprovar <id> <codigo>`, `/motor rejeitar <id>`) os botoes **Aprovar acesso**
  e **Rejeitar**. Ao aprovar, o codigo/PIN/link/token/sessao informado pelo admin vai para o cofre
  criptografado local, o portal volta para `registered` e a descoberta e revalidada; ao rejeitar, o
  portal fica `auth_rejected`.
- **Contexto no chat**: `portalContextForPrompt` inclui a contagem/tipos de elementos aprendidos,
  amostra do catalogo e aviso quando o acesso do motor requer aprovacao do admin.
- **Elementos e SPA/DRM**: `genericPortalBrowse`/`genericPortalLogin` (`supabase/functions/_shared/portal.ts`)
  agora extraem o conteudo real da pagina (nao apenas `<head>`/polyfills) e detectam sites SPA/DRM
  (ex.: Netflix), retornando `mode`, `open_url` e o catalogo de elementos; no Portal Engine local,
  `detect_auth_challenge` ignora o badge invisivel do reCAPTCHA (sem falso positivo de CAPTCHA) e
  `POST /portals/{id}/inspect` salva `elements_catalog` nas paginas.
- **Player na borda**: o botao **Player** em cada portal (e os comandos `/player`, `/video`, `/stream`,
  `/netflix`) abre o Edge Player; para portais com DRM como a Netflix, abre o player oficial na borda
  direita com a sessao do portal (via Portal Engine local `POST /player/open` ou popup), sem burlar DRM.
  O Edge Player detecta e prefere codecs modernos suportados pelo navegador/SO (H.264/VP9/AV1/HEVC+
  HDR; AAC/E-AC-3/xHE-AAC) e envia `codec_pref`/`codecs` ao Portal Engine, que ajusta as flags do
  Chromium e devolve `browser_codecs`; quando o codec nao e suportado, exibe fallback/aviso claro.

## Limitacoes atuais

- O agente executa somente funcoes de **leitura** (GET) da allowlist; criar
  chamado via API (POST), responder mensagem, anexar arquivo ou alterar dados
  no portal ainda nao e feito pelo chat. O comando `abrir chamado` (ou
  `abrir chamado para serie 123456`) faz login real no servidor, pergunta para
  quem o chamado sera aberto (cliente/projeto), abre a pagina **Chamados >
  Solicitar** (`#/app/requests`) em nova aba e mostra o resumo; a conclusao do
  chamado e feita na tela do Portal de Chamados.
- O botao **Abrir portal** apenas abre o link no navegador; o login automatico
  e feito pelo servidor nas acoes `login`/`browse`/`exec` e no contexto do chat.
  Quando o acesso externo do portal esta desativado, essas acoes retornam
  `Acesso externo desativado para este portal` e o chat nao tenta acessar o
  portal.
- A listagem WebDAV e a consulta de paginas sao somente leitura; download de
  arquivos do portal ainda nao foi implementado.
- O certificado autoassinado precisa ser habilitado manualmente por portal.
- A senha nao pode ser exibida/recuperada pela UI; o admin pode definir uma
  nova senha a qualquer momento (a anterior e substituida).
- Alguns endpoints do Portal de Chamados podem responder HTTP 403 quando a politica do
  usuario nao permite o recurso (ex.: contratos/faturamento); nesse caso o
  agente informa a restricao e lista as funcoes realmente liberadas.
- Portais que nao usam HTTP Basic Auth (ex.: Netflix) podem responder HTTP 500
  se receberem `Authorization: Basic`. O teste, o login generico e o `fetch`
  tentam primeiro sem esse cabecalho e so repetem com Basic Auth quando o portal
  responde 401/403; para sites com login por JavaScript, o teste confirma a
  disponibilidade (HTTP 200) sem validar a senha.

## Solucao de problemas

- **HTTP 404 / endpoint nao publicado**: aplicar migracao e publicar a funcao
  `portal-credentials`.
- **Erro de certificado TLS**: confirmar que o admin marcou **Permitir
  certificado TLS autoassinado** e que a URL usa `https://`.
- **HTTP 401 no teste**: conferir login e senha cadastrados (a senha nao e
  exibida; edite e informe novamente se necessario).
- **HTTP 403 no Portal de Chamados**: o usuario autenticou, mas a politica/empresa do grupo
  nao permite aquele recurso; troque a empresa (`Empresa B`/`Empresa A`) ou use
  uma funcao liberada.
- **`PORTAL_CREDENTIALS_KEY nao configurado`**: definir o segredo no Supabase.
- **Falha ao descriptografar**: o segredo foi alterado depois do cadastro;
  editar o portal e salvar a senha novamente com o segredo atual.
- **Host privado/local bloqueado**: a URL precisa ser publica (o bloqueio SSRF
  impede enderecos internos).
- **`Erro: sem resposta do servidor.` ao consultar um portal no chat**: o ESP32
  pode falhar de forma intermitente na primeira conexao TLS ao Supabase por
  fragmentacao de heap (registrado em `device_logs` como `ai-router stream
  tentativa N falhou: code=-1 heap=... max=...`). O firmware 0.8.55 passou a
  repetir a conexao TLS automaticamente (ate 5 tentativas no streaming do chat,
  4 no `callAgent` e 4 no proxy `/api/portals`) com pausa entre elas; se o erro
  persistir, verifique o heap em `/api/status` e reinicie o dispositivo.
