# Imagens e vídeos: recebimento, pesquisa e geração

O CanalQb trata mídia visual em quatro frentes: **receber** imagens no chat/WhatsApp e enviá-las ao modelo de visão, **pesquisar** imagens existentes na internet, **gerar** imagens com IA e **gerar vídeos** com IA (opcional e pago na maioria dos provedores), usando provedores configurados pelo próprio usuário e, como fallback, os **tokens do admin do dispositivo (compartilhados)**.

## 1. Imagem anexada no prompt (chat)

- Colar (`Ctrl+V` / botão direito) ou anexar uma imagem no campo de mensagem mantém o arquivo em memória (`pendingImgs`) com preview local.
- Ao enviar, `clearPendingImgs(keepPreviews)` preserva as URLs de preview usadas por `addUserWithImages`, evitando a imagem quebrada no corpo da conversa.
- O texto enviado ao backend inclui o marcador `[[canalqb_img:<id>]]`; o `ai-router` carrega os bytes reais do Google Drive (`CanalQb_AI/biblioteca/`) e envia ao modelo de visão como `image_url` (data URL base64).
- O histórico da sessão salva o texto **com os marcadores** (`saveTurnToSession(wireText, ...)`). Ao reabrir a sessão, `add('user', text)` e `imgMarkerFigure` renderizam a imagem com thumbnail do Drive (fallback `lh3.googleusercontent.com`) e link **Abrir no Drive**.
- Formatos aceitos: PNG, JPG/JPEG, WEBP, GIF (e BMP no WhatsApp). O MIME é validado pela assinatura do arquivo, não pela extensão.
- Vídeos gerados usam o marcador `[[canalqb_video:<id>]]`; no chat, `videoMarkerFigure` renderiza um player `<video controls>` apontando para `https://drive.google.com/uc?export=download&id=<id>` com link **Abrir no Drive**.

## 2. Motor de imagens e vídeos (`_shared/image_engine.ts`)

### Modalidades e decisão por intenção

| Modalidade | Quando é usada |
|---|---|
| `search` | "pesquise", "procure", "encontre", "mostre uma foto", "quero uma imagem de..." |
| `generate` | "crie", "desenhe", "gere", "produza uma imagem..." |
| `video` | "crie um vídeo", "gere um clipe", "faça uma animação", "anime essa foto" |
| `auto` | Interpreta a frase; pedidos ambíguos priorizam **pesquisa** quando o modo automático está ativo |

Regras aplicadas por `detectImageIntent`:
- Perguntas de explicação ("como funciona...", "o que é...") e objetos que não são imagem/vídeo (legenda, texto, post, roteiro) não são interceptados.
- A intenção de **vídeo** é verificada antes da de imagem (`VIDEO_NOUN_RE` + `VIDEO_GEN_VERB_RE`), então "crie um vídeo de..." não vira geração de imagem. "Vídeo game/videogame" é ignorado. Se a frase citar imagem antes de vídeo ("crie uma imagem de um vídeo"), prevalece imagem.
- Com imagem anexada no prompt, o motor não intercepta busca nem vídeo (`hasImage`), deixando o modelo multimodal analisar; geração de imagem continua disponível.
- Se o usuário pedir geração e não houver provedor habilitado (ou `generate_enabled`/`video_enabled` desligado), o agente responde com uma mensagem amigável explicando como configurar em **Configurações → Imagens, Pesquisa e Geração**.
- Nenhum serviço pago é usado sem token/saldo e habilitação; os tokens do admin só são usados quando o usuário não tem token próprio e `use_admin_fallback` está ativo (padrão).

### Tokens do admin compartilhados (fallback seguro)

- `loadAdminImageConfig(deviceId, currentCid)` descobre os `client_id` do admin do dispositivo via `devices.admin_email` + `drive_connections.account_email` (até 5 `client_id`s, cache em memória de 60 s, `invalidateImageConfigCache` após salvar).
- `loadImageConfig` mescla a configuração do admin na do usuário sem persistir as credenciais herdadas:
  - Se o usuário ainda não tem configuração própria (`raw.own === false`), herda também `settings` do admin.
  - Para provedores não tocados pelo usuário, herda `enabled`, `priority`, `model`, `video_model`, `endpoint`, `method`, `headers`, `payload`, `timeout_ms` e `last_test_status`.
  - Se faltar token/secret/application_id no usuário e `use_admin_fallback !== false`, copia do admin e marca `token_source='admin'`, `secret_source='admin'` e/ou `app_id_source='admin'`; provedores inteiramente herdados recebem `admin_inherited=true`.
- `stripInheritedForSave` remove credenciais herdadas antes de gravar no Drive/banco do usuário, para que a herança continue viva (rotação de token do admin propaga para todos). O usuário nunca copia o segredo do admin para o próprio Drive.
- `clear_token` desliga o fallback (`use_admin_fallback=false`); `delete` reseta o provedor com `use_admin_fallback=false`; salvar um token próprio reativa o fallback. A UI mostra **"token do admin (compartilhado)"** e o botão **"Usar token do admin (compartilhado)"** quando o fallback foi desligado.
- O `client_id` admin `pc-m5e0o6b1my3f0pxp` está preenchido com credenciais da Unsplash e dos provedores configurados; outros usuários do mesmo dispositivo herdam esses tokens quando não têm os próprios.

### Catálogo de fornecedores — pesquisa de imagens

| ID | Nome | Token | Limite / cota | Ao esgotar | MCP |
|---|---|---|---|---|---|
| `wikimedia` | Wikimedia Commons | não | API pública sem chave; sem cota prática | fallback para o próximo provedor | — |
| `unsplash` | Unsplash API | sim (Application ID, Access Key e Secret key; a busca usa a Access Key) | Demo (não aprovada): 50 req/h; produção aprovada: 5.000 req/h; intervalo local de 80 s entre usos; atribuição obrigatória | HTTP 403/429; fallback para o próximo provedor | sem MCP oficial gratuito; MCPs da comunidade exigem Access Key |
| `pixabay` | Pixabay API | sim (API key) | 100 req/min e 5.000 req/h por chave; cache obrigatório ≥ 24 h | HTTP 429; fallback | só MCPs da comunidade |
| `brave` | Brave Search API | sim (Subscription Token) | US$ 5 de créditos grátis/mês (~1.000 buscas a US$ 5/1.000); exige cartão para ativar | HTTP 402/429; fallback | MCP oficial local (`@brave/brave-search-mcp-server`, stdio) **não é permitido na nuvem** |
| `serpapi` | SerpApi (Google Images) | sim (API Key) | 250 buscas/mês e 50/hora; sem cartão; só buscas com sucesso contam | HTTP 401/429; fallback | MCP oficial hospedado `https://mcp.serpapi.com` (gratuito; requer API key) |

### Catálogo de fornecedores — geração de imagens

| ID | Nome | Token / credenciais | Modelos de imagem (padrão em primeiro) | Grátis? | Preço pago | Ao esgotar | MCP |
|---|---|---|---|---|---|---|---|
| `cloudflare` | Cloudflare Workers AI | API Token + Account ID (`application_id`) | `@cf/black-forest-labs/flux-1-schnell`, `@cf/stabilityai/stable-diffusion-xl-base-1.0` | **Sim**: 10.000 Neurons/dia (reset 00:00 UTC), sem cartão; ~250 neurons/imagem 1024x1024/6 steps (~30–40 imagens/dia) | US$ 0,011 por 1.000 neurons | erro de cota diária; fallback para o próximo modelo/provedor | sem MCP oficial gratuito |
| `pollinations` | Pollinations.ai | API key `sk_` opcional (obrigatória para vídeo/Pollen) | `flux`, `sana`, `zimage` | **Sim para imagem**: habilitado por padrão como fallback gratuito (prioridade 180); sem chave tenta primeiro `image.pollinations.ai/prompt/...` (com `width`/`height` conforme proporção) e depois `gen.pollinations.ai/image/...`; com token tenta primeiro `gen.pollinations.ai/image/...` | Pollen: 1 Pollen = US$ 1; imagem paga ~US$ 0,002–0,004 | HTTP 401/402/429; fallback | MCP divulgado `https://gen.pollinations.ai/mcp/pollinations` |
| `ai_horde` | AI Horde (comunitário gratuito) | API key opcional (vazio usa chave anônima `0000000000`) | `AlbedoBase XL (SDXL)`, `Deliberate`, `Anything Diffusion` | **Sim (comunitário)**: habilitado por padrão como fallback gratuito comunitário (prioridade 220); workers voluntários sujeitos a fila; API REST assíncrona (`generate/async` → `check` → `status`) | gratuito (kudos aumentam prioridade) | fila cheia/timeout; fallback | API REST oficial (`https://aihorde.net/api/`) |
| `huggingface` | Hugging Face Inference Providers | Access Token (read) | `black-forest-labs/FLUX.1-schnell`, `FLUX.1-dev`, `stabilityai/stable-diffusion-3-medium-diffusers`, `stabilityai/stable-diffusion-xl-base-1.0` | Não: conta gratuita US$ 0/mês; PRO (US$ 9/mês) inclui US$ 2/mês de créditos; depois pay-as-you-go | varia por modelo/provedor roteado | HTTP 402/429; fallback | MCP gratuito `https://huggingface.co/mcp` (OAuth/Bearer); inferência consome créditos HF |

**Hugging Face Router:** `genHuggingFace` consulta `inferenceProviderMapping` do modelo (`https://huggingface.co/api/models/{model}?expand[]=inferenceProviderMapping`, cache de 10 min) e roteia para o provedor compatível (`hf-inference`, `fal-ai`, `replicate`, `wavespeed`), filtrando `status: live` e `task: text-to-image`. Modelos FLUX (ex.: `FLUX.1-schnell`, `FLUX.1-dev`) não são mais suportados pelo `hf-inference` (HTTP 410) e passam por `fal-ai`/`replicate`/`wavespeed`; `stabilityai/stable-diffusion-3-medium-diffusers` usa `hf-inference`. Endpoint personalizado (`endpoint`) continua usando o formato legado `{inputs, parameters}`.
| `gemini` | Google Gemini API | API Key | `gemini-2.5-flash-image`, `gemini-3.1-flash-image-preview`, `gemini-3-pro-image-preview`, `gemini-2.0-flash-preview-image-generation` | Não: geração de imagem dedicada na API não tem free tier público; exige billing (AI Studio é só teste visual) | ~US$ 0,039/imagem (Flash Image); modelos Pro mais caros | HTTP 429/403; fallback | sem MCP oficial gratuito |
| `fal` | fal.ai | API Key | `fal-ai/flux/schnell`, `blackforestlabs/flux-3/klein/text-to-image`, `fal-ai/flux-2/klein/9b`, `blackforestlabs/flux-3.1/fast/text-to-image`, `fal-ai/flux/dev`, `fal-ai/stable-diffusion-v35-large` | Não: sem tier gratuito permanente na API; créditos pré-pagos expiram em 365 dias; concorrência inicial 2 (até 40 conforme créditos); ferramentas do navegador são grátis, API não | FLUX.3 Klein US$ 0,009/img 1K (US$ 0,008 768px a US$ 0,036 4K); FLUX 3.1 Fast US$ 0,015/img 1K; falhas HTTP 500+ não cobram | HTTP 402/429/500; fallback | MCP gratuito `https://mcp.fal.ai/mcp-relay` (Streamable HTTP + OAuth); execuções cobram créditos fal (free runs promocionais) |
| `replicate` | Replicate | API Token | `black-forest-labs/flux-schnell`, `flux-dev`, `flux-1.1-pro`, `flux-2-klein-4b`, `flux-2-klein-9b`, `stability-ai/sdxl` | Não: pay-as-you-go; sem free tier contínuo; API exige billing/cartão (playground web tem testes limitados) | FLUX schnell ~US$ 0,003/img; FLUX dev ~US$ 0,025; FLUX 1.1 Pro ~US$ 0,04 | HTTP 402/429; fallback | MCP gratuito `https://mcp.replicate.com/sse` (SSE; token/OAuth); execuções pagas |
| `bfl` | Black Forest Labs / FLUX | API Key (`x-key`) | `flux-schnell`, `flux-dev`, `flux-pro`, `flux-pro-1.1`, `flux-pro-1.1-ultra`, `flux-2-klein-9b`, `flux-2-pro` | Não: pay-as-you-go (1 crédito = US$ 0,01); sem free tier recorrente; FLUX.1 schnell e FLUX.2 klein têm pesos abertos para self-host | FLUX.3 Klein US$ 0,008–0,014/img; FLUX 3.1 Fast US$ 0,015/img 1K; FLUX 3.1 US$ 0,03/img 1K | HTTP 402/429; fallback | MCP gratuito `https://mcp.bfl.ai` (OAuth); gerações usam créditos BFL |
| `custom` | Personalizado | definido pelo usuário | definido pelo usuário | depende do serviço | depende do serviço | fallback para o próximo provedor | — |

### Catálogo de fornecedores — geração de vídeo (opcional; pago)

> **Não existe API de vídeo gratuita permanente.** O protocolo MCP de fal/HF/Replicate/BFL é gratuito, mas as execuções de vídeo consomem créditos/saldo do provedor. O Gemini/Veo na API não tem free tier e o preview `veo-3.1-generate-preview` foi desligado; por isso o vídeo do Gemini não é implementado.

| ID | Nome | Modelos de vídeo (padrão em primeiro) | Preço / cota | Ao esgotar |
|---|---|---|---|---|
| `fal` | fal.ai | `fal-ai/veo3.1/lite`, `alibaba/happy-wan/text-to-video`, `fal-ai/wan-25-preview/text-to-video`, `lightricks/ltx-2.5/text-to-video/fast`, `kling/v4/flash/text-to-video`, `blackforestlabs/flux-3.1/text-to-video` | Veo 3.1 Lite US$ 0,03/s 720p sem áudio (US$ 0,05 com áudio; `authSkippable:false`); Happy Wan US$ 0,05/s 480p (US$ 0,10 720p, US$ 0,20 1080p); Wan 2.5 US$ 0,05/s 480p; LTX 2.5 Fast US$ 0,09/s 720p; Kling 4 Flash US$ 0,094/s 720p; FLUX 3.1 US$ 0,12/s 720p | HTTP 402/429/500; fallback para o próximo modelo/provedor |
| `replicate` | Replicate | `wan-video/wan-2.5-t2v`, `wan-video/wan-2.5-t2v-fast`, `google/veo-3.1-fast` | Wan 2.5 T2V US$ 0,05/s; Wan 2.5 T2V Fast US$ 0,068/s; Veo 3.1 Fast US$ 0,10/s sem áudio (US$ 0,15/s com áudio) | HTTP 402/429; fallback |
| `huggingface` | Hugging Face | `Wan-AI/Wan2.2-TI2V-5B`, `Lightricks/LTX-2.5` | Consome créditos HF Inference Providers (US$ 2/mês no PRO; pay-as-you-go depois) | HTTP 402/429; fallback |
| `pollinations` | Pollinations.ai | `alibaba/happywan`, `bytedance/seedance-2.6-flash`, `lightricks/ltx-2.5-fast`, `google/veo-3.1-fast` | Exige API key `sk_` e saldo Pollen (1 Pollen = US$ 1); todos os modelos de vídeo são `paid_only`; `/video/...` sem chave retorna 401 | HTTP 401/402/429; fallback |
| `custom` | Personalizado | definido pelo usuário | endpoint próprio que devolva `video/*` ou JSON com URL/base64 de vídeo | fallback |

### Fallback automático entre modelos e provedores

- `modelCandidates(p, def, 'image'|'video')` monta até 4 candidatos: modelo selecionado pelo usuário, modelo padrão do catálogo e demais modelos do catálogo (sem duplicar).
- `generateImage` e `generateVideo` tentam cada candidato do provedor em ordem de prioridade; em erro, registram a mensagem e passam para o próximo modelo.
- `isAuthError` (HTTP 401/402/403, token/chave inválida, acesso negado, saldo/cota do provedor — incluindo `Exhausted balance`, `User is locked`, `insufficient balance/credits/funds/quota`, `exceeded your current quota ... billing`, `payment required`, `resource_exhausted`) interrompe os modelos do mesmo provedor e passa para o próximo provedor habilitado; HTTP 429/500 e falhas de download tentam o próximo modelo/provedor.
- **Fallback gratuito e política `FREE_ONLY`:** `generateImage` aceita `ImageGenOptions` (`width`, `height`, `aspectRatio`, `negativePrompt`, `providerPolicy: 'free_only' | 'free_preferred' | 'user_selected'`, `allowPaid`). Quando `providerPolicy='free_only'` ou `allowPaid=false`, somente provedores gratuitos (`cloudflare`, `pollinations`, `ai_horde`) são executados — nunca consome saldo pago automaticamente. `pollinations` (prioridade 180) e `ai_horde` (prioridade 220) vêm habilitados por padrão como fallbacks gratuitos.
- **Geração automática de thumbnails no `doc-job`:** ao finalizar um post Master Rules 9.6 (`post-{slug}-thumbnails.json`), `extractThumbnailPrompts` extrai os prompts dos 6 formatos (`16:9`, `1:1`, `9:16`, `4:5`, `1.91:1`, `2:3`) e gera automaticamente as imagens em modo `FREE_ONLY`, salvando na Biblioteca do Drive, anexando os marcadores `[[canalqb_img:<id>]]` no resultado do chat e enviando cada imagem gerada diretamente no WhatsApp junto com os 3 arquivos do post.
- Na pesquisa, `searchImages` percorre os provedores habilitados por prioridade e, se um falhar ou não retornar resultado, tenta o próximo.
- A mensagem final de erro mostra 1 causa por provedor (até 4 provedores) para diagnóstico, sem repetir vários modelos do mesmo provedor.

### Limite de uso da Unsplash (80 s)

- Antes de cada chamada à API da Unsplash (pesquisa ou teste), `claimUnsplashSlot` (`_shared/image_engine.ts`) reserva um horário na tabela `esp32.provider_rate_limits` (migração `0023_provider_rate_limits.sql`) usando um `UPDATE` condicional atômico (`last_used_at <= agora - 80 s`), com fallback em memória do worker se o banco estiver indisponível.
- Se outra chamada ocorreu há menos de 80 s, a operação é recusada com `intervalo minimo de 80s entre usos da Unsplash; aguarde Xs` sem consumir a API.
- O controle é por token (hash SHA-256 do token, sem armazenar o segredo) e vale para pesquisa e teste.

### Credenciais da Unsplash (Application ID, Access Key e Secret key)

- O portal Unsplash Developers não entrega uma única "API key": exibe **Application ID**, **Access Key** e **Secret key**.
- A busca pública (`GET https://api.unsplash.com/search/photos`) usa apenas a **Access Key** no cabeçalho `Authorization: Client-ID <Access Key>`; a **Secret key** é usada somente em fluxos OAuth/autorização de usuário e fica salva cifrada para uso futuro.
- O **Application ID** é um identificador público do aplicativo e fica salvo em claro junto à configuração; **Access Key** e **Secret key** são cifradas com AES-256-GCM (`enc:v1:`) e a API devolve apenas `has_token`/`token_hint` e `has_secret`/`secret_hint`.
- Conta **demo (não aprovada)** funciona para busca com a Access Key, mas com limites reduzidos de requisições e exigência de atribuição ao autor e ao Unsplash; a aprovação de produção depende da revisão do Unsplash.
- No painel, o fornecedor Unsplash exibe três campos (**Application ID**, **Access Key** e **Secret key**) e o botão **Salvar credenciais**.

### Configuração por usuário

- Chave: `device_id` (sessão do aparelho) + `client_id` (navegador/dispositivo). Cada usuário tem sua própria configuração; sem token próprio, pode herdar os tokens do admin do dispositivo (seção acima).
- Arquivo principal no Google Drive: `CanalQb_AI/config/config_imagens.json`.
- Índice operacional no banco: `esp32.image_provider_configs` (fornecedor, tipo, token cifrado, `token_hint`, endpoint, modelo, configuração, `enabled`, `priority`, último teste). Campos novos vão em `configuration` (`application_id`, `secret_enc`, `secret_hint`, `video_model`, `use_admin_fallback`).
- Biblioteca: `esp32.media_files` registra cada imagem/vídeo salvo (Drive, origem, licença, atribuição, provedor/modelo de geração, `media_type`).
- Tokens são cifrados com AES-256-GCM (`enc:v1:`) via `encryptUserSecret`; a API nunca devolve o token, apenas `has_token` e `token_hint`.
- Provedor `custom` é salvo como `custom_<slug>` para não colidir com o modelo do catálogo.
- Configurações (`settings`): `search_enabled`, `generate_enabled`, `video_enabled` (padrão `false`), `auto_mode`, `max_results`, `max_bytes` (padrão 8 MB; vídeo usa no mínimo 25 MB), `timeout_ms`.

### Segurança

- URLs remotas exigem **HTTPS**; `localhost`, IPs privados e IPv6 privados são bloqueados (proteção SSRF).
- Redirects seguidos manualmente até 4 saltos, com revalidação de cada URL.
- Limite de tamanho (`max_bytes`, padrão 8 MB para imagem; 25 MB para vídeo) e timeout (`timeout_ms`, padrão 15 s; vídeo 90–120 s).
- MIME detectado pelos bytes mágicos: `sniffImageMime` (PNG, JPEG, GIF, WEBP, BMP) e `sniffVideoMime` (MP4, WEBM, MOV/QuickTime, OGG, AVI, MPEG).
- Respostas e logs não expõem tokens.

### Armazenamento e biblioteca

- Imagens pesquisadas/geradas são salvas em `CanalQb_AI/biblioteca/imagens/` com nome `AAAAMMDD_HHMMSS_<provedor>_<titulo>.<ext>` e um `.txt` ao lado com título, autor, licença, página de origem e URL.
- Vídeos gerados são salvos em `CanalQb_AI/biblioteca/videos/` com o mesmo padrão de nome e metadados; o registro em `esp32.media_files` usa `media_type='video'`.
- A biblioteca do Drive (`drive-sessions`: `list_library`, `read_library`, `delete_library`) inclui arquivos dessa subpasta.

## 3. Edge Function `image-engine`

Autenticação: token de sessão do aparelho (`Authorization: Bearer <token>`), como nas demais funções.

| Ação | Descrição |
|---|---|
| `catalog` | Lista o catálogo de fornecedores, modelos (imagem/vídeo), `quota` e links |
| `get` / `list` | Devolve configuração sanitizada, `settings`, `providers` (com `token_source`, `admin_inherited`, `video_model`, `use_admin_fallback`) e `drive_connected` |
| `save` | Salva token/endpoint/modelo/modelo de vídeo/`use_admin_fallback` de um fornecedor conhecido |
| `delete` / `del` | Remove a configuração de um fornecedor (desliga o fallback admin) |
| `settings` | Atualiza `search_enabled`, `generate_enabled`, `video_enabled`, `auto_mode`, `max_results`, `max_bytes`, `timeout_ms` |
| `test` | Testa a conexão/token (pesquisa real no Wikimedia; whoami/models em outros; Cloudflare testa Workers AI `accounts/{id}/ai/models/search` antes de `user/tokens/verify`; Pollinations `account/balance` ou aviso de imagem grátis; fal/BFL/custom validam apenas o token salvo) |
| `search` | Pesquisa e salva uma imagem; retorna `mode:'search'`, `media_type:'image'`, `file_id`, `title`, `author`, `license`, `source_url`, `page_url`, `reply`, `caption` |
| `generate` | Gera e salva uma imagem (exige `generate_enabled` e provedor com token); retorna `mode:'generate'`, `media_type:'image'` |
| `video` | Gera e salva um vídeo (exige `video_enabled` e provedor com token/saldo e suporte a vídeo); retorna `mode:'video'`, `media_type:'video'`, `file_id`, `model`, `source_url`, `reply`, `caption` |
| `auto` | Executa a detecção de intenção (search/generate/video) e retorna `handled: true/false`, `mode` e `media_type` |

No ESP32, o painel chama `POST /api/images` (proxy HTTPS para `image-engine`): timeout de 90 s em pesquisa/geração/teste, **95 s e 1 tentativa** na ação `video`.

## 4. Integração com o chat e o WhatsApp

- **Chat (`ai-router`):** antes de escolher o modelo, executa `runImageIntent`. Quando há intenção de imagem/vídeo, responde com `provider: "image-engine"`, texto formatado, marcador `[[canalqb_img:<id>]]` ou `[[canalqb_video:<id>]]` e `image.media_type` (`image`/`video`) no JSON e no SSE (`status stage:"image"` ou `"video"` e `done image: meta`). `stripImageMarkers` remove os dois marcadores do texto enviado ao modelo.
- **WhatsApp (`whatsapp-webhook`):**
  - Pedidos de imagem/vídeo executam o mesmo motor. Imagens vão por `sendWhatsAppImage`; vídeos MP4/3GPP de até 16 MB vão por `sendWhatsAppVideo` (upload em `/{phone_number_id}/media` + `type: "video"` com legenda). Formatos fora de MP4/3GPP ou acima de 16 MB caem no fallback de texto com legenda e link.
  - Respostas normais da IA que contenham marcadores `[[canalqb_img:<id>]]` também enviam as imagens e removem os marcadores do texto.
  - A sessão no Drive e a linha de auditoria registram `media_type` (`image`/`video`) e `media_mime`.
  - Telefones não autorizados continuam registrados sem resposta.

## 5. Como configurar no painel

1. Abra **Configurações → Imagens, Pesquisa e Geração** (exige Google Drive conectado).
2. Ative **Pesquisa de imagens**, **Geração de imagens**, **Geração de vídeo** (se quiser vídeo) e/ou **Modo automático**.
3. Para cada fornecedor conhecido, cole o token (e Account ID no Cloudflare; Application ID/Access Key/Secret key na Unsplash) e clique em **Salvar token**/**Salvar credenciais**; use **Testar conexão** para validar. Se você não tiver token, deixe o fallback do admin ativo (ou clique em **Usar token do admin (compartilhado)**).
4. Escolha o **modelo de imagem** e o **modelo de vídeo** nos seletores de cada provedor (o cartão de vídeo também permite salvar o modelo de vídeo).
5. Para um provedor próprio, preencha o formulário **Fornecedor personalizado** (nome, modelo, endpoint HTTPS, token, método, headers JSON e payload com `{{prompt}}`).
6. Em **Configurações → MCP**, use os botões de MCPs gratuitos recomendados (fal.ai, Hugging Face, Replicate, Black Forest Labs, SerpApi) ou o botão **Usar no MCP** nos cartões dos provedores; o protocolo MCP é gratuito, mas execuções podem consumir créditos.
7. Use os links de documentação/cadastro de cada fornecedor para obter o token gratuito.

## 6. Testes e limitações

- Testado ao vivo: `get`, catálogo, `search` no Wikimedia, `ai-router` com intenção de pesquisa (normal e streaming), geração desativada com mensagem amigável, pergunta sem intenção não interceptada, isolamento por `client_id`, limpeza na biblioteca, Unsplash com Application ID/Access Key/Secret key (conta demo).
- Verificado em APIs públicas (25/12/2026): `fal.ai/api/models` (modelos de imagem/vídeo e preços), Hub API do Hugging Face (`FLUX.1-schnell`, `Wan2.2-TI2V-5B`, `LTX-2.5`), `gen.pollinations.ai/image/...` sem chave (200 `image/jpeg`), `gen.pollinations.ai/video/...` sem chave (401), `gen.pollinations.ai/v1/models` (modelos de vídeo `paid_only`).
- Testado em 27/12/2026: `test_image_fallback_0_8_94.mjs` **46/46 PASS** (fallback pago fal 403 / Gemini 429 / HF 403 → Pollinations `image.pollinations.ai` 200 JPEG; HF Router `fal-ai`/`replicate`/`hf-inference`; migração de configs; Cloudflare Workers AI); `generateImage` ao vivo com Pollinations retornou `image/jpeg` 1024x1024 (62.586 bytes); `image.pollinations.ai/prompt/...` sem chave respondeu 200 `image/jpeg` 1024x1024.
- A geração por IA depende de token/saldo (próprio ou do admin) e de `generate_enabled`/`video_enabled`; sem isso o agente informa a indisponibilidade.
- `fal`, `bfl`, `gemini` e `custom` não têm teste de conexão sem gerar uma imagem; o teste valida apenas o token salvo (Cloudflare e Pollinations têm verificação de token/saldo).
- O envio real de imagens/vídeos pelo WhatsApp depende da Cloud API configurada pelo usuário; o código usa a mesma credencial já usada para texto/áudio. O WhatsApp aceita vídeo apenas MP4/3GPP até 16 MB.
- Vídeos de provedores que retornam WEBM/MOV/AVI/OGG são salvos no Drive, mas o envio direto pelo WhatsApp cai no fallback de texto com link.
- Vídeos e documentos não-imagem no WhatsApp continuam registrados como `ignored_non_text`.
- Thumbnails do Drive dependem de o navegador estar autenticado no Google; há fallback para `lh3.googleusercontent.com`. O player de vídeo usa o link de download do Drive e pode exigir autenticação no navegador.
- `video_enabled` vem desligado por padrão para evitar custos inesperados; vídeo por IA é pago na maioria dos provedores e não há API de vídeo gratuita permanente.

## 7. Como adicionar um novo fornecedor

1. Inclua a entrada em `IMAGE_CATALOG` (`supabase/functions/_shared/image_engine.ts`) com `id`, `kind`, `needsToken`, `freeTier`, `quota`, links, `models`, `videoModels`/`videoDefaultModel`/`videoPricing`.
2. Implemente `search<Provedor>` ou `gen<Provedor>`/`gen<Provedor>Video` e registre em `searchWithProvider`/`genWithProvider`/`genVideoWithProvider`.
3. Ajuste `testImageProvider` se houver endpoint de validação de token.
4. Recompile/deploy `image-engine`, `ai-router` e `whatsapp-webhook` (todos importam `_shared/image_engine.ts`).
