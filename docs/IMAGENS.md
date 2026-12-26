# Imagens: recebimento, pesquisa e geração

O CanalQb trata imagens em três frentes: **receber** imagens no chat/WhatsApp e enviá-las ao modelo de visão, **pesquisar** imagens existentes na internet e **gerar** imagens com IA usando provedores configurados pelo próprio usuário.

## 1. Imagem anexada no prompt (chat)

- Colar (`Ctrl+V` / botão direito) ou anexar uma imagem no campo de mensagem mantém o arquivo em memória (`pendingImgs`) com preview local.
- Ao enviar, `clearPendingImgs(keepPreviews)` preserva as URLs de preview usadas por `addUserWithImages`, evitando a imagem quebrada no corpo da conversa.
- O texto enviado ao backend inclui o marcador `[[canalqb_img:<id>]]`; o `ai-router` carrega os bytes reais do Google Drive (`CanalQb_AI/biblioteca/`) e envia ao modelo de visão como `image_url` (data URL base64).
- O histórico da sessão salva o texto **com os marcadores** (`saveTurnToSession(wireText, ...)`). Ao reabrir a sessão, `add('user', text)` e `imgMarkerFigure` renderizam a imagem com thumbnail do Drive (fallback `lh3.googleusercontent.com`) e link **Abrir no Drive**.
- Formatos aceitos: PNG, JPG/JPEG, WEBP, GIF (e BMP no WhatsApp). O MIME é validado pela assinatura do arquivo, não pela extensão.

## 2. Motor de imagens (`_shared/image_engine.ts`)

### Modalidades e decisão por intenção

| Modalidade | Quando é usada |
|---|---|
| `search` | "pesquise", "procure", "encontre", "mostre uma foto", "quero uma imagem de..." |
| `generate` | "crie", "desenhe", "gere", "produza uma imagem..." |
| `auto` | Interpreta a frase; pedidos ambíguos priorizam **pesquisa** quando o modo automático está ativo |

Regras aplicadas por `detectImageIntent`:
- Perguntas de explicação ("como funciona...", "o que é...") e objetos que não são imagem (legenda, texto, post) não são interceptados.
- Se o usuário pedir geração e não houver provedor de geração habilitado com token, o agente responde com uma mensagem amigável explicando como configurar em **Configurações → Imagens e Geração**.
- Nenhum serviço pago é usado sem token e habilitação do próprio usuário.

### Catálogo de fornecedores

Pesquisa:

| ID | Nome | Token | Observação |
|---|---|---|---|
| `wikimedia` | Wikimedia Commons | não | Gratuito, habilitado por padrão; busca com hints em português (ex.: `papagaio` → `papagaio ave`) |
| `unsplash` | Unsplash | sim (Application ID, Access Key e Secret key; a busca usa a Access Key) | Conta demo (não aprovada) tem limites reduzidos; intervalo mínimo de 80 s entre usos; exige atribuição |
| `pixabay` | Pixabay | sim (API key) | Plano gratuito |
| `brave` | Brave Search API | sim | Plano gratuito/baixo custo |
| `serpapi` | SerpAPI | sim | Google Images via API |

Geração:

| ID | Nome | Modelo padrão | Observação |
|---|---|---|---|
| `huggingface` | Hugging Face Inference | `black-forest-labs/FLUX.1-schnell` | Router `router.huggingface.co` |
| `gemini` | Google Gemini | `gemini-2.5-flash-image` | Chave `x-goog-api-key` |
| `fal` | fal.ai | `fal-ai/flux/schnell` | `fal.run/<modelo>` |
| `replicate` | Replicate | `black-forest-labs/flux-schnell` | Predições com `Prefer: wait` + polling |
| `bfl` | Black Forest Labs (FLUX) | `flux-schnell` | `api.bfl.ai/v1/<modelo>` + polling |
| `custom` | Personalizado | definido pelo usuário | Endpoint HTTPS, método, headers e payload com `{{prompt}}` |

Cada item do catálogo traz `docsUrl` e `signupUrl` exibidos no painel para facilitar o cadastro.

### Limite de uso da Unsplash (80 s)

- Antes de cada chamada à API da Unsplash (pesquisa ou teste), `claimUnsplashSlot` (`_shared/image_engine.ts`) reserva um horário na tabela `esp32.provider_rate_limits` (migração `0023_provider_rate_limits.sql`) usando um `UPDATE` condicional atômico (`last_used_at <= agora - 80 s`), com fallback em memória do worker se o banco estiver indisponível.
- Se outra chamada ocorreu há menos de 80 s, a operação é recusada com `intervalo minimo de 80s entre usos da Unsplash; aguarde Xs` sem consumir a API.
- O controle é por token (hash SHA-256 do token, sem armazenar o segredo) e vale para pesquisa e teste.

### Credenciais da Unsplash (Application ID, Access Key e Secret key)

- O portal Unsplash Developers não entrega uma única "API key": exibe **Application ID**, **Access Key** e **Secret key**.
- A busca pública (`GET https://api.unsplash.com/search/photos`) usa apenas a **Access Key** no cabeçalho `Authorization: Client-ID <Access Key>`; a **Secret key** é usada somente em fluxos OAuth/autorização de usuário e fica salva cifrada para uso futuro.
- O **Application ID** é um identificador público do aplicativo e fica salvo em claro junto à configuração; **Access Key** e **Secret key** são cifradas com AES-256-GCM (`enc:v1:`) e a API devolve apenas `has_token`/`token_hint` e `has_secret`/`secret_hint`.
- Conta **demo (não aprovada)** funciona para busca com a Access Key, mas com limites reduzidos de requisições (ex.: cota horária de demonstração) e exigência de atribuição ao autor e ao Unsplash; a aprovação de produção depende da revisão do Unsplash.
- No painel, o fornecedor Unsplash exibe três campos (**Application ID**, **Access Key** e **Secret key**) e o botão **Salvar credenciais**.

### Configuração por usuário

- Chave: `device_id` (sessão do aparelho) + `client_id` (navegador/dispositivo). Cada usuário tem sua própria configuração.
- Arquivo principal no Google Drive: `CanalQb_AI/config/config_imagens.json`.
- Índice operacional no banco: `esp32.image_provider_configs` (fornecedor, tipo, token cifrado, `token_hint`, endpoint, modelo, configuração, `enabled`, `priority`, último teste).
- Biblioteca: `esp32.media_files` registra cada imagem salva (Drive, origem, licença, atribuição, provedor/modelo de geração).
- Tokens são cifrados com AES-256-GCM (`enc:v1:`) via `encryptUserSecret`; a API nunca devolve o token, apenas `has_token` e `token_hint`.
- Provedor `custom` é salvo como `custom_<slug>` para não colidir com o modelo do catálogo.

### Segurança

- URLs remotas exigem **HTTPS**; `localhost`, IPs privados e IPv6 privados são bloqueados (proteção SSRF).
- Redirects seguidos manualmente até 4 saltos, com revalidação de cada URL.
- Limite de tamanho (`max_bytes`, padrão 8 MB) e timeout (`timeout_ms`, padrão 15 s).
- MIME detectado pelos bytes mágicos (`sniffImageMime`): PNG, JPEG, GIF, WEBP, BMP.
- Respostas e logs não expõem tokens.

### Armazenamento e biblioteca

- Imagens pesquisadas/geradas são salvas em `CanalQb_AI/biblioteca/imagens/` com nome `AAAAMMDD_HHMMSS_<provedor>_<titulo>.<ext>` e um `.txt` ao lado com título, autor, licença, página de origem e URL.
- A biblioteca do Drive (`drive-sessions`: `list_library`, `read_library`, `delete_library`) inclui arquivos dessa subpasta.

## 3. Edge Function `image-engine`

Autenticação: token de sessão do aparelho (`Authorization: Bearer <token>`), como nas demais funções.

| Ação | Descrição |
|---|---|
| `catalog` | Lista o catálogo de fornecedores e links |
| `get` / `list` | Devolve configuração sanitizada, `settings`, `providers` e `drive_connected` |
| `save` | Salva token/endpoint/modelo de um fornecedor conhecido |
| `delete` / `del` | Remove a configuração de um fornecedor |
| `settings` | Atualiza `search_enabled`, `generate_enabled`, `auto_mode`, `max_results`, `max_bytes`, `timeout_ms` |
| `test` | Testa a conexão/token (pesquisa real no Wikimedia; whoami/models em outros; fal/BFL/custom validam o token salvo) |
| `search` | Pesquisa e salva uma imagem; retorna `file_id`, `title`, `author`, `license`, `source_url`, `page_url`, `reply`, `caption` |
| `generate` | Gera e salva uma imagem (exige `generate_enabled` e provedor com token) |
| `auto` | Executa a detecção de intenção e retorna `handled: true/false` |

No ESP32, o painel chama `POST /api/images` (proxy HTTPS para `image-engine`, timeout de 90 s em pesquisa/geração/teste).

## 4. Integração com o chat e o WhatsApp

- **Chat (`ai-router`):** antes de escolher o modelo, executa `runImageIntent`. Quando há intenção de imagem, responde com `provider: "image-engine"`, texto formatado e marcador `[[canalqb_img:<id>]]` (também em streaming SSE, com `status stage:"image"` e `done`).
- **WhatsApp (`whatsapp-webhook`):**
  - Pedidos de imagem executam o mesmo motor e enviam a imagem via Cloud API (`sendWhatsAppImage`: upload em `/{phone_number_id}/media` + `type: "image"` com legenda).
  - Respostas normais da IA que contenham marcadores `[[canalqb_img:<id>]]` também enviam as imagens e removem os marcadores do texto.
  - Telefones não autorizados continuam registrados sem resposta.

## 5. Como configurar no painel

1. Abra **Configurações → Imagens e Geração** (exige Google Drive conectado).
2. Ative **Pesquisa de imagens**, **Geração de imagens** e/ou **Modo automático**.
3. Para cada fornecedor conhecido, cole o token e clique em **Salvar token**; use **Testar conexão** para validar. No caso da **Unsplash**, preencha **Application ID**, **Access Key** e **Secret key** e clique em **Salvar credenciais** (a Secret key é opcional para busca).
4. Para um provedor próprio, preencha o formulário **Fornecedor personalizado** (nome, modelo, endpoint HTTPS, token, método, headers JSON e payload com `{{prompt}}`).
5. Use os links de documentação/cadastro de cada fornecedor para obter o token gratuito.

## 6. Testes e limitações

- Testado ao vivo: `get`, catálogo, `search` no Wikimedia ("papagaio" → *Blue-fronted Amazon (Amazona aestiva)*, CC BY 2.0), `ai-router` com intenção de pesquisa (normal e streaming), geração desativada com mensagem amigável, pergunta sem intenção não interceptada, isolamento por `client_id` e limpeza na biblioteca.
- A geração por IA depende de token do usuário e de `generate_enabled=true`; sem isso o agente informa a indisponibilidade.
- `fal`, `bfl` e `custom` não têm teste de conexão sem gerar uma imagem; o teste valida apenas o token salvo.
- O envio real de imagens pelo WhatsApp depende da Cloud API configurada pelo usuário; o código usa a mesma credencial já usada para texto/áudio.
- Vídeos e documentos não-imagem no WhatsApp continuam registrados como `ignored_non_text`.
- Thumbnails do Drive dependem de o navegador estar autenticado no Google; há fallback para `lh3.googleusercontent.com`.

## 7. Como adicionar um novo fornecedor

1. Inclua a entrada em `IMAGE_CATALOG` (`supabase/functions/_shared/image_engine.ts`) com `id`, `kind`, `needsToken`, `freeTier`, links e modelos.
2. Implemente `search<Provedor>` ou `gen<Provedor>` e registre em `searchWithProvider`/`generateWithProvider`.
3. Ajuste `testImageProvider` se houver endpoint de validação de token.
4. Recompile/deploy `image-engine`, `ai-router` e `whatsapp-webhook` (todos importam `_shared/image_engine.ts`).
