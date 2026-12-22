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
| `fetch` | Todos | Busca uma pagina do mesmo host e retorna titulo e trecho |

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
  **Listar arquivos**; **Editar** e **Excluir** aparecem somente para o admin.
- O campo de senha e limpo apos salvar e a lista mostra apenas a mascara
  `********`.

## Comandos do chat

- `/portal` - lista os portais cadastrados (sem senha)
- `acessar <nome>` / `abrir <nome>` / `abrir portal <nome>` - abre o link
- `testar <nome>` / `status <nome>` - valida pagina, OCS e WebDAV no servidor
- `listar arquivos <nome> [caminho]` / `o que tem no <nome>` - lista pastas e
  arquivos via WebDAV
- `/portal listar arquivos <nome> <caminho>`
- `/portal pagina <nome> <caminho>` - busca titulo/trecho de uma pagina

O prompt do chat recebe apenas nome, apelido e URL dos portais (nunca a senha)
e instrui o agente a nao pedir senha no chat.

## Portal Almaq / TECHUB

- Tipo: Nextcloud (marca TECHUB), autenticacao Basic, OCS
  (`/ocs/v2.php/cloud/user?format=json`) e WebDAV
  (`/remote.php/dav/files/<usuario>/`).
- Certificado autoassinado: marcar **Permitir certificado TLS autoassinado** no
  cadastro do portal.
- Cadastro (somente admin): nome `Almaq / TECHUB`, link informado pelo usuario,
  login informado pelo usuario, senha informada pelo usuario (nao versionar),
  tipo `auto` ou `nextcloud`, TLS autoassinado marcado.

## Implantacao (pendente de autorizacao)

O codigo local, o firmware 0.8.11 e os testes estao prontos; a publicacao no
Supabase ainda nao foi feita (o CLI esta sem autenticacao e o deploy exige
autorizacao explicita):

1. Aplicar a migracao `0010_portal_credentials.sql` (`supabase db push` ou SQL
   editor do projeto `ouwaaeiqemiguqdmwnib`).
2. Definir o segredo `PORTAL_CREDENTIALS_KEY` no Supabase (gerar 32 bytes
   aleatorios em base64, por exemplo `openssl rand -base64 32`; **nao gravar o
   valor no repositorio**).
3. Publicar a Edge Function `portal-credentials` com `--no-verify-jwt` (a
   autenticacao e feita por `authDevice`, como nas demais funcoes).
4. No agente, entrar como administrador, abrir **Configuracoes > Portais /
   Credenciais**, cadastrar o portal Almaq/TECHUB com a senha e marcar o TLS
   autoassinado.
5. Clicar **Testar acesso** (ou enviar `testar almaq` no chat) e confirmar
   HTTP 200, titulo `Arquivos - TECHUB`, usuario e WebDAV OK.

Enquanto a funcao nao for publicada, `POST /api/portals` responde com a
mensagem clara:

```json
{"ok":false,"error":"endpoint portal-credentials ainda nao publicado no servidor (HTTP 404)"}
```

## Limitacoes atuais

- O navegador nao faz login automatico no portal: **Abrir portal** apenas abre o
  link; a senha fica no servidor para testes, WebDAV e consultas.
- A listagem WebDAV e a consulta de paginas sao somente leitura; download de
  arquivos do portal ainda nao foi implementado.
- O certificado autoassinado precisa ser habilitado manualmente por portal.
- A senha nao pode ser exibida/recuperada pela UI; o admin pode definir uma
  nova senha a qualquer momento (a anterior e substituida).
- O deploy da migracao/funcao/segredo e o cadastro inicial do portal Almaq
  dependem de autorizacao e autenticacao no Supabase CLI.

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
