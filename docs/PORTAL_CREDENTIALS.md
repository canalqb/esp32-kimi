# Portal Credentials (Portais e Credenciais)

Categoria de configuracao do administrador para cadastrar portais externos
(link, login e senha) com a senha **criptografada no banco de dados** e
compartilhada para todos os dispositivos/usuarios autenticados do ESP32.

O primeiro portal suportado e o **Almaq / TECHUB** (Nextcloud com certificado
TLS autoassinado, autenticacao Basic + OCS + WebDAV).

## Arquivos

| Arquivo | Funcao |
| --- | --- |
| `supabase/migrations/0010_portal_credentials.sql` | Tabelas `esp32.portal_credentials` e `esp32.portal_access_logs`, trigger de `updated_at`, RLS e grants apenas para `service_role` |
| `supabase/functions/_shared/portal.ts` | AES-GCM (Web Crypto), validacao de URL/SSRF, HTTP(S) com `node:https`/`node:http`, suporte opt-in a certificado autoassinado, OCS e WebDAV do Nextcloud |
| `supabase/functions/portal-credentials/index.ts` | Edge Function autenticada por dispositivo (`authDevice`) com acoes `list`, `get`, `save`, `delete`, `test`, `list_files`/`dav_list` e `fetch` |
| `firmware/src/main.cpp` | Proxy HTTPS `POST /api/portals` (autentica o dispositivo e encaminha para `portal-credentials`) |
| `firmware/web/agent.html` | Secao **Configuracoes > Portais / Credenciais** (`#cs-portais`), botoes de uso e comandos do chat |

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
| `kind` | `auto`, `nextcloud` ou `generic` |
| `allow_self_signed` | Permite certificado TLS autoassinado apenas para este portal |
| `is_active` / `shared` | Portal ativo e compartilhado com todos os usuarios autenticados |
| `created_by` | E-mail do administrador que cadastrou (uso interno; nao exposto na API) |

### `esp32.portal_access_logs`

Auditoria de `test`, `list_files` e `fetch` (dispositivo, portal, acao, `ok`,
status HTTP, erro resumido e `client_id`). Nenhuma senha e registrada.

## Criptografia e seguranca

- A senha e cifrada no servidor com **AES-GCM** usando a chave do segredo
  `PORTAL_CREDENTIALS_KEY` (32 bytes em base64 ou passphrase derivada por
  SHA-256). O IV e gerado aleatoriamente a cada gravacao.
- A senha **nunca** e retornada por `list`/`get`/`save`/`test`/`fetch`, nunca
  vai para `localStorage`, `prefs`, `config_geral.json`, Google Drive, firmware,
  HTML ou logs.
- **Somente o administrador** cadastra, edita ou exclui portais. O backend
  confere se a conta Google conectada em `drive_connections.account_email`
  para o `client_id` e igual a `devices.admin_email`.
- **Todos os usuarios autenticados** podem listar, abrir o link, testar o
  acesso, listar arquivos (WebDAV) e consultar paginas usando a senha
  descriptografada apenas no servidor.
- Protecao contra SSRF: bloqueia `localhost`, IPs privados/loopback/link-local,
  `metadata.google.internal`, credenciais embutidas na URL e redirecionamentos
  para hosts privados. Em troca de host no redirecionamento, o cabecalho de
  autenticacao e removido.
- Certificado TLS autoassinado e **opt-in por portal** (`allow_self_signed`).
  Por padrao a validacao TLS permanece ativa.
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
| `test` | Todos | Descriptografa no servidor, testa pagina + OCS + WebDAV e retorna status/titulo/usuario/WebDAV sem senha |
| `list_files` / `dav_list` | Todos | Lista pastas/arquivos via WebDAV do Nextcloud (`path` opcional) |
| `fetch` | Todos | Busca uma pagina do mesmo host e retorna titulo, trecho, `login_page` e `authenticated` (detecta tela de login) |

Exemplo de corpo:

```json
{"action":"test","client_id":"default","id":"<uuid-do-portal>"}
```

## Interface (Configuracoes > Portais / Credenciais)

- Menu lateral do agente: botao **Portais / Credenciais** (`data-s="portais"`).
- Formulario visivel apenas para o administrador: nome, link, login, senha
  (`type="password"`, `autocomplete="new-password"`), tipo (`auto`,
  `nextcloud`, `generic`), **Permitir certificado TLS autoassinado** e ativo.
- Lista visivel para todos: **Abrir portal**, **Testar acesso** e
  **Listar arquivos**; **Testar todos**, **Ativar** (quando inativo),
  **Editar** e **Excluir** aparecem somente para o admin.
- O campo de senha e limpo apos salvar e a lista mostra apenas a mascara
  `********`.
- A lista e atualizada automaticamente a cada 90 s durante a sessao; o botao
  **Testar todos** testa cada portal e reativa automaticamente os inativos que
  responderem com sucesso.

## Comandos do chat

- `/portal` - lista os portais cadastrados (sem senha)
- `acessar <nome>` / `abrir <nome>` / `abrir portal <nome>` - abre o link
- `testar <nome>` / `status <nome>` - valida pagina, OCS e WebDAV no servidor
- `listar arquivos <nome> [caminho]` / `o que tem no <nome>` - lista pastas e
  arquivos via WebDAV
- `/portal listar arquivos <nome> <caminho>`
- `/portal pagina <nome> <caminho>` - busca titulo/trecho de uma pagina

### Uso automatico nas consultas do chat

- Ao mencionar um portal cadastrado (nome, apelido, host ou termos como
  `tecnoset`/`trservice` para o portal Techub), o chat conecta automaticamente
  pelo servidor (`/api/portals`) usando as credenciais protegidas, anexa o
  contexto do portal ao prompt e responde com base nele (sem pedir senha).
- Mensagens de acompanhamento (ex.: "abra o tecnoset e procure como abrir
  chamado") reaproveitam o ultimo portal citado (`portalLastRef`).
- O sistema escolhe `fetch` para perguntas gerais, `test` para status/login e
  `list_files` para listar arquivos/pastas de portais Nextcloud.
- Se o portal abrir uma tela de login (ex.: `portal.techub.com.br`), o agente
  informa o link e que o login e feito no navegador; a resposta rapida antiga
  de chamados nao intercepta mais portais cadastrados.
- O prompt do chat recebe nome, apelido, URL, login e estado (`ativo`/`inativo`)
  dos portais (nunca a senha) e instrui o agente a nao pedir senha no chat.
- Testes bem-sucedidos em portais inativos reativam o portal automaticamente
  (para o administrador).

## Portal Almaq / TECHUB

- Tipo: Nextcloud (marca TECHUB), autenticacao Basic, OCS
  (`/ocs/v2.php/cloud/user?format=json`) e WebDAV
  (`/remote.php/dav/files/<usuario>/`).
- Certificado autoassinado: marcar **Permitir certificado TLS autoassinado** no
  cadastro do portal.
- Cadastro (somente admin): nome `Almaq / TECHUB`, link informado pelo usuario,
  login informado pelo usuario, senha informada pelo usuario (nao versionar),
  tipo `auto` ou `nextcloud`, TLS autoassinado marcado.

## Implantacao

A migracao `0010_portal_credentials.sql`, o segredo `PORTAL_CREDENTIALS_KEY` e
a Edge Function `portal-credentials` (`--no-verify-jwt`, autenticacao por
`authDevice`) ja estao publicados no projeto `ouwaaeiqemiguqdmwnib`. Os portais
**Almaq / TECHUB** e **Portal Antigo Techub - Uso ele sempre** estao cadastrados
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

## Limitacoes atuais

- O navegador nao faz login automatico no portal: **Abrir portal** apenas abre o
  link; a senha fica no servidor para testes, WebDAV e consultas.
- A listagem WebDAV e a consulta de paginas sao somente leitura; download de
  arquivos do portal ainda nao foi implementado.
- O certificado autoassinado precisa ser habilitado manualmente por portal.
- A senha nao pode ser exibida/recuperada pela UI; o admin pode definir uma
  nova senha a qualquer momento (a anterior e substituida).
- Portais que sao SPAs com login no navegador (ex.: `portal.techub.com.br`)
  respondem HTTP 200 com a tela de login; o servidor detecta `login_page` e o
  agente orienta o acesso pelo navegador sem tentar contornar a autenticacao.

## Solucao de problemas

- **HTTP 404 / endpoint nao publicado**: aplicar migracao e publicar a funcao
  `portal-credentials`.
- **Erro de certificado TLS**: confirmar que o admin marcou **Permitir
  certificado TLS autoassinado** e que a URL usa `https://`.
- **HTTP 401 no teste**: conferir login e senha cadastrados (a senha nao e
  exibida; edite e informe novamente se necessario).
- **`PORTAL_CREDENTIALS_KEY nao configurado`**: definir o segredo no Supabase.
- **Falha ao descriptografar**: o segredo foi alterado depois do cadastro;
  editar o portal e salvar a senha novamente com o segredo atual.
- **Host privado/local bloqueado**: a URL precisa ser publica (o bloqueio SSRF
  impede enderecos internos).
