# Integração WhatsApp Business Cloud API — Multiusuário no Google Drive (M05 / D03)

Esta integração permite que **cada usuário autenticado** conecte e ative o seu próprio número oficial pela **WhatsApp Business Platform (Cloud API da Meta)** em **Configurações → WhatsApp**, salvando o acesso e as preferências no **Google Drive pessoal de cada um** (`CanalQb_AI/config/config_whatsapp.json`), totalmente isolado por conta Google (regra R03).

## Como funciona

1. **Cada usuário** conecta sua conta Google Drive no ESP32 e abre **Configurações → WhatsApp**.
2. Ali ele ativa a integração e cadastra o seu próprio número da Meta (`Phone Number ID`, `Access Token` e `App Secret`), escolhe o **modo de resposta** (gatilho `"Agente"`/`"CanalQb"` ou responder qualquer mensagem) e define a **allowlist** com o(s) segundo(s) número(s) autorizado(s).
3. **Onde fica salvo:**
   - **Google Drive pessoal do usuário:** `CanalQb_AI/config/config_whatsapp.json` guarda toda a configuração + lista de números autorizados + tokens cifrados em AES-256-GCM (`enc:wa1:`). Se o usuário abrir em outro PC/navegador com a mesma conta Google, o sistema restaura automaticamente do Drive dele.
   - **Supabase (`esp32.whatsapp_*`, isolado por `owner_email`):** funciona como índice operacional para o webhook 24/7 da Meta rotear cada `phone_number_id` ao usuário dono correspondente (com `unique(phone_number_id)` impedindo conflito entre contas).
4. Quando alguém envia mensagem para o número daquele usuário:
   - a Meta chama `whatsapp-webhook` no Supabase;
   - o webhook identifica o `owner_email` pelo `phone_number_id`, valida `X-Hub-Signature-256` (HMAC-SHA256) e deduplica por `wa_message_id`;
   - **números fora da allowlist daquele usuário não recebem resposta; a solicitação é registrada no histórico (mensagem + sessão `unauthorized`)**;
   - se o remetente estiver autorizado (com tratamento automático do 9º dígito brasileiro) e passar pelo gatilho configurado, a IA responde com contexto das últimas 6 trocas **da sessão ativa** e sincroniza a sessão em `CanalQb_AI/sessoes/whatsapp-<numero>.json` no **Google Drive pessoal daquele usuário**.

## Sessões de conversa por telefone

Cada número autorizado tem **sessões de conversa** (`esp32.whatsapp_sessions`), isoladas por `(device_id, owner_email, phone_e164)`:

- **Abertura automática:** a primeira mensagem do número cria uma sessão `active` (só pode existir uma ativa por telefone).
- **Conversa da sessão:** cada mensagem e resposta fica vinculada à sessão (`esp32.whatsapp_messages.session_id`) e o contexto enviado à IA considera apenas as últimas 6 trocas da sessão ativa.
- **Fechamento pelo WhatsApp:** o usuário encerra a sessão enviando um comando de fechamento — `fechar`, `encerrar`, `finalizar`, `sair`, `fim`, `close`, `reset`, ou variações como `fechar sessão`, `encerrar conversa`, `finalizar atendimento` (também aceito após o gatilho, ex.: `Agente fechar`). O bot confirma o encerramento e a próxima mensagem abre uma nova sessão com contexto zerado.
- **Drive:** o arquivo `CanalQb_AI/sessoes/whatsapp-<numero>.json` guarda as sessões do telefone (`sessions[]` com `status`, `started_at`, `closed_at`, `closed_by` e `messages[]`) e o `active_session_id`.
- **API (`whatsapp-config`):** a ação `get` retorna `sessions` e `recent_messages[].session_id`; a ação `report` (`{ action: "report" }`) retorna `chat_report` com o resumo de envios por telefone/grupo e as sessões de cada um; a ação `session_messages` (`{ action: "session_messages", id }`) retorna as mensagens de uma sessão; a ação `close_session` (`{ action: "close_session", id }`) encerra uma sessão manualmente; a ação `update_number` (`{ action: "update_number", id, phone_e164, label }`) corrige o telefone ou o apelido de um número autorizado (o botão **Editar** aparece em cada número); a ação `delete_message` (`{ action: "delete_message", id }`) exclui uma mensagem do histórico de auditoria do dono. O painel agrupa as mensagens por telefone (exibindo o nome/apelido como está), ordena as conversas em ordem decrescente como subnível, mostra 4 linhas por vez com barra de rolagem e oferece os botões **Selecionar**, **Selecionar todos** e **Excluir selecionados** (cada item também tem **Excluir** individual).
- **Solicitações não autorizadas:** mensagens diretas de números fora da allowlist (ou de números pausados) são registradas em `esp32.whatsapp_messages` com status `registered_unauthorized` e vinculadas a uma sessão própria do telefone com `status = 'unauthorized'` e título **Solicitação não autorizada**. Elas aparecem no relatório e no detalhe da sessão, mas o bot **não responde**, não envia ajuda automática e não chama a IA. As sessões antigas com status legado `ignored_unauthorized` continuam visíveis como registradas.
- **Saudação pelo apelido:** respostas de texto e áudio (e o fechamento de sessão) começam chamando a pessoa pelo apelido cadastrado no número autorizado (em grupos, pelo nome do remetente no WhatsApp), conforme instrução enviada ao modelo no `whatsapp-webhook`.

> Migração: `python ferramentas/sb_admin.py --file supabase/migrations/0012_whatsapp_sessions.sql`

## Pedir novo teste de autorização (botão Pedir novo teste)

- **Onde aparece:** no painel **WhatsApp — Relatório de envios**, cada contato/grupo autorizado (`allowed !== false`) exibe o botão **Pedir novo teste** no card do contato e no cabeçalho do detalhe da sessão (`sendWhatsappAuthTest(contactKey, sessionId)`).
- **O que faz:** envia `POST /api/whatsapp` com `{ action: "send_auth_test", client_id, chat_type, chat_id, phone_e164, name, session_id }`. A Edge Function `whatsapp-config` valida o número direto contra a allowlist ativa (`whatsapp_allowed_numbers`) ou o grupo (`group_enabled !== false`, `chat_id` terminando em `@g.us`) e envia uma mensagem de texto personalizada usando o nome exibido do contato (ex.: `Olá, Lokão! Você foi autorizado a usar o ESP32 pelo WhatsApp. Por favor, envie uma nova mensagem agora para validar o acesso.`).
- **Bloqueios:** contatos com `allowed === false` não exibem o botão e o backend responde `403` se o número não estiver ativo na allowlist do usuário; grupos desabilitados também são recusados. O envio fica registrado no log `whatsapp teste de autorizacao enviado`.
- **Limitação da Meta (24h/template):** a WhatsApp Cloud API só permite texto livre dentro da janela de 24h desde a última mensagem recebida do contato. Fora dessa janela, a Meta rejeita o envio e exige um template aprovado; o backend traduz esse erro para uma mensagem amigável exibida no painel, sem contornar a política.

## Relatório de envios e sessões na barra lateral

- **Item WhatsApp na barra lateral:** aparece depois de **Biblioteca** para usuários com Google Drive conectado (`#navWhats` / `#branchWhats`). O contador mostra quantos telefones autorizados e grupos com atividade existem na conta.
- **Cada telefone ou grupo autorizado:** aparece como item pai com o total de envios (`N env`). Ao clicar, abre o painel **WhatsApp — Relatório de envios** filtrado para aquele contato/grupo.
- **Sessões de conversa como subitens:** abaixo de cada telefone/grupo ficam as sessões (`↳`), com status (ativa/encerrada) e quantidade de trocas. Clicar em uma sessão abre o detalhe com as mensagens daquela sessão (`session_messages`).
- **Relatório completo:** o botão **Relatório completo** no topo da ramificação abre o painel com todos os contatos/grupos, cards de totais (envios, recebidas, áudio, texto, erros, sessões ativas/total, última atividade) e uma tabela de sessões por contato com o botão **Ver mensagens**.
- **Auditoria:** as mensagens de **Suas últimas mensagens recebidas (auditoria)** ficam agrupadas por número de telefone (nome/apelido exibido como está), com cada conversa em ordem decrescente como subnível, 4 linhas visíveis por vez e barra de rolagem para o restante. A barra de ferramentas permite ativar a seleção múltipla (**Selecionar**), marcar/desmarcar tudo (**Selecionar todos**/**Desmarcar todos**) e excluir em lote (**Excluir selecionados**); cada linha mantém os botões **Sessão** (quando há `session_id`) e **Excluir**. Cada número autorizado também tem o botão **Relatório** e o cabeçalho de **Configurações → WhatsApp** tem o botão **Relatório de envios**.
- **Barra lateral redimensionável:** arraste a borda direita do menu (ou use as setas do teclado com foco na alça; duplo clique restaura 250 px) para ajustar a largura entre 200 e 520 px. A largura fica salva no navegador e no Google Drive (`prefs.side_w`), e o texto completo de qualquer item aparece ao passar o mouse.

## Ajuda automática na primeira conversa

- **Uma única vez por telefone/grupo:** na primeira mensagem válida de cada telefone autorizado (ou grupo com o bot que foi mencionado), o `whatsapp-webhook` envia uma mensagem de ajuda antes da resposta normal, explicando:
  - como iniciar a conversa (gatilho configurado no privado ou `@canalqb_esp32` no grupo);
  - que a sessão abre automaticamente e mantém o contexto;
  - como encerrar a sessão (`fechar`, `encerrar`, `finalizar`, `sair`, `fim`, `close`, `reset`; no grupo, mencionando o bot);
  - que é possível escrever, enviar áudio ou imagem e pedir resposta em voz.
- **Sem repetição:** o controle fica na tabela `esp32.whatsapp_chat_help`, com chave única `(device_id, owner_email, chat_type, chat_id)`. A segunda mensagem em diante (inclusive em novas sessões do mesmo contato/grupo) não recebe mais a ajuda.
- **Falha no envio:** se a mensagem de ajuda não puder ser enviada, o registro é liberado para que a próxima interação tente novamente; a resposta normal segue o fluxo habitual.
- **Migração:** `python ferramentas/sb_admin.py --file supabase/migrations/0016_whatsapp_chat_help.sql`

## Vários números autorizados

Em **Configurações → WhatsApp → Seus números autorizados** você pode incluir **quantos números quiser** (DDI + DDD + número, ex.: `5511999999999`, com apelido opcional). Todos os números ativos na allowlist conversam individualmente com o bot; números fora da lista não recebem resposta no privado, mas as solicitações ficam registradas no histórico.

## Grupos do WhatsApp

- **Chamada no grupo:** o bot só responde em grupos quando é mencionado com `@canalqb_esp32` (nome configurável em **Nome de chamada no grupo (@)**), com o número do bot (`@5511960933790`), quando é mencionado em `context.mentions` ou quando alguém responde diretamente a uma mensagem dele.
- **Quem pode chamar:** dentro do grupo, **qualquer participante** que mencionar o bot recebe resposta (não exige estar na allowlist). No privado, a allowlist continua obrigatória — um contato não autorizado nunca recebe resposta individual (a solicitação fica registrada).
- **Sessão por grupo:** cada grupo tem sua própria sessão (`chat_type = 'group'`, `phone_e164 = <group_id>`) e histórico isolado; o Drive guarda `CanalQb_AI/sessoes/whatsapp-grupo-<id>.json`.
- **Fechar sessão no grupo:** mencionar o bot com `fechar`/`encerrar`/`sair`/`fim` encerra a sessão daquele grupo.
- **Configuração:** `group_enabled` (liga/desliga respostas em grupos) e `group_mention` (nome sem `@`, padrão `canalqb_esp32`).
- **Limitação da Meta:** a WhatsApp Cloud API só permite grupos oficiais criados pela **Groups API** (conta Official Business Account, até 8 participantes, entrada por link de convite). Não é possível adicionar um número Cloud API a um grupo comum já existente no aplicativo; o webhook já trata payloads de grupo (`context.group_id`, `participant`) e envia respostas com `recipient_type: "group"` quando a conta tiver esse recurso habilitado.

## Áudios recebidos e respostas em voz

- **Recebimento:** mensagens `audio` (notas de voz/arquivos de áudio) e `document` com MIME `audio/*` são baixadas da Meta, salvas no Google Drive e transcritas com o **Gemini** (`GEMINI_API_KEY` já configurada no projeto).
- **Biblioteca:** todos os áudios recebidos são salvos em:
  - `CanalQb_AI/biblioteca/whatsapp/contato-<telefone>/` (conversa direta)
  - `CanalQb_AI/biblioteca/whatsapp/grupo-<id-do-grupo>/` (grupo)
  - Cada áudio recebe um `.txt` ao lado com data, remetente, chat e a transcrição.
- **Resposta em áudio ou texto:** a configuração `reply_mode` define `auto` (padrão — a IA decide e marca a resposta com `[AUDIO]` ou `[TEXTO]`, preferindo áudio quando o usuário enviou áudio ou pediu voz), `text` (sempre texto) ou `audio` (sempre voz). A voz é escolhida em `reply_voice` (`Puck` — padrão, **Puck [Humana HD] - Masculina natural e animada**; também disponíveis `Aoede`, `Kore`, `Leda`, `Zephyr`, `Charon`, `Orus`, `Fenrir`).
- **Síntese:** respostas em áudio são divididas em blocos; a Edge Function `tts` (Gemini TTS com cache `tts_cache` e orçamento de CPU próprio) sintetiza os blocos em paralelo (até 3), concatena o PCM e codifica **OGG/Opus mono** com `libopus-wasm` (`_shared/ogg_opus.ts`), devolvendo `audio/ogg`. O webhook envia como **mensagem de voz nativa** (`sendWhatsAppAudio`: upload em `/{phone_number_id}/media` com `audio/ogg` + `type: "audio"` e `audio.voice = true`), que o WhatsApp exibe com ícone de microfone/onda sonora como uma gravação. O webhook não executa encoder de áudio, evitando o limite de 2 s de CPU do Edge. Se a síntese ou o envio de áudio falhar, o bot envia a mesma resposta em texto.
- **Indicador de digitando:** antes de processar a resposta (e novamente antes de sintetizar a voz), o webhook chama `sendWhatsAppTyping` (`status: "read"`, `message_id` da mensagem recebida e `typing_indicator: { type: "text" }`), mostrando **"digitando..."** no WhatsApp do usuário e marcando a mensagem como lida. O indicador some quando a resposta é enviada ou após 25 s. A Cloud API **não** oferece o tipo "gravando áudio"; apenas `type: "text"`. Em mensagens de teste com `wamid` fictício a Meta retorna `#131009` (o `message_id` precisa ser o da mensagem real recebida).
- **Sem duplicação:** o webhook responde `200` imediatamente à Meta e processa a mensagem em segundo plano (`EdgeRuntime.waitUntil`), com *claim* atômico na restrição única `(device_id, owner_email, wa_message_id)`; retentativas simultâneas da Meta para o mesmo áudio/mensagem são ignoradas e geram uma única resposta.
- **Registro:** `esp32.whatsapp_messages` guarda `reply_mode` (`text`/`audio`), `audio_file_id` (arquivo na biblioteca), `audio_transcript`, `wa_media_id`, `chat_type`, `group_id`, `chat_id` e `sender_name`.

> Migração: `python ferramentas/sb_admin.py --file supabase/migrations/0013_whatsapp_groups_audio.sql`
> Voz padrão Puck: `python ferramentas/sb_admin.py --file supabase/migrations/0017_whatsapp_voice_puck.sql`

## Imagens recebidas (incluindo QR Code e código de barras)

- **Recebimento:** mensagens `image`, figurinhas (`sticker`) e `document` com MIME `image/*` (PNG, JPEG, WEBP, GIF, BMP; até 5 MB) são baixadas da Meta e salvas em `CanalQb_AI/biblioteca/whatsapp/contato-<telefone>/` ou `grupo-<id>/`, com um `.txt` ao lado contendo data, remetente, chat, legenda e ID da mensagem.
- **Visão, QR Code e código de barras:** a imagem é enviada ao modelo de IA como `image_url` (data URL base64) junto com o texto/legenda; o webhook filtra modelos com suporte a visão (`VISION_MODEL_RE`) e usa `gemini-2.5-flash` com fallback `gemini-flash-lite-latest`. Além da visão, imagens **PNG/JPEG até 4 MP** passam por decodificação local determinística (`_shared/code_image.ts`): QR Code (inclusive invertido, com `jsqr`), códigos 1D (EAN-13, EAN-8, UPC-A, UPC-E, Code 128, Code 39, ITF e Codabar, com `@zxing/library`, em faixas horizontais e com rotação de 90°) e JPEG puro em JS (`jpeg-js`); o PNG é decodificado internamente com `DecompressionStream('deflate')`. Quando a imagem contém **QR Code** ou **código de barras** (EAN-13, EAN-8, UPC, Code 128, boleto, PIX, Wi-Fi, vCard, link/URL etc.), a IA identifica o que é o código usando o valor exato lido localmente (`[Codigo lido automaticamente na imagem]`, sem inventar ou alterar dígitos/URLs); para PIX, o payload EMV/TLV é detalhado com **Recebedor**, **Cidade**, **Valor**, **Chave PIX** e **Identificador**; quando se trata de um **produto**, informa o código/produto reconhecido (com consulta opcional no Open Food Facts via `lookupProductByBarcode`) e **pergunta se o usuário está pesquisando preço**. Se a IA falhar ou não estiver disponível, o webhook responde com um resumo local (`model = 'local-code-decoder'`) contendo o valor lido e, para produtos, a mesma pergunta de preço. Códigos enviados diretamente em texto (GTIN válido, URL, PIX, Wi-Fi, vCard, boleto) também são classificados (`detectCodePayload`). **Limitações:** imagens acima de 4 MP, formatos GIF/WebP/BMP/HEIC, códigos borrados/cortados e formatos 2D além de QR (DataMatrix, PDF417, Aztec) dependem da visão do modelo.
- **Imagem sem legenda:** se o usuário enviou uma pergunta de texto antes da foto (ex.: "fale sobre essa imagem"), o webhook usa a última mensagem de texto recente do mesmo chat (até 180 s) como pergunta; sem texto prévio, usa "Analise a imagem enviada.".
- **Resposta:** imagens são respondidas em texto por padrão (mesmo com sessão em áudio), a menos que o usuário peça resposta em voz explicitamente. Se o download ou a análise falhar, o bot envia um aviso amigável e registra `status = 'error'`.
- **Registro:** `esp32.whatsapp_messages` guarda `media_file_id` (arquivo no Drive), `media_type` (`image`), `media_mime` e `wa_media_id`; o histórico e o detalhe da sessão no painel exibem `[Imagem]` e o link **Abrir imagem no Drive**.
- **Limpeza:** mensagens que ficarem presas em `processing` por mais de 3 minutos são marcadas automaticamente como `error` (`processamento interrompido (limite de CPU/tempo)`) na próxima execução do webhook.

> Migração: `python ferramentas/sb_admin.py --file supabase/migrations/0019_whatsapp_media.sql`

## Documentos e arquivos recebidos (qualquer extensão)

- **Recebimento universal:** qualquer arquivo enviado como `document` no WhatsApp (até **16 MB**) é baixado da Meta (`downloadWhatsAppMedia`), salvo na Biblioteca do Drive (`CanalQb_AI/biblioteca/whatsapp/contato-<telefone>/` ou `grupo-<id>/`) com um `.txt` de metadados/relatório ao lado (`saveDocumentToLibrary`) e analisado pelo módulo `_shared/file_reader.ts` (`readAnyFile`).
- **Leitura direta:** extrai e entrega à IA o conteúdo de **CSV/TSV** (detecção automática de delimitador `,`, `;`, `TAB`, `|`, BOM UTF-8/UTF-16/Latin-1, cabeçalho e contagem de linhas/colunas), **JSON/NDJSON**, **HTML/XML/SVG**, **arquivos de texto, Markdown, logs e código de qualquer extensão**, **planilhas Excel `.xlsx`**, **documentos Word `.docx`**, **apresentações `.pptx`**, **OpenDocument (`.ods`/`.odt`/`.odp`)**, **ZIP** (lista entradas e lê amostras de arquivos de texto internos), **GZIP** e **PDF** com camada de texto (`FlateDecode`).
- **Formatos não legíveis diretamente:** quando o arquivo é binário/proprietário ou não possui camada de texto (ex.: PDF escaneado/imagem, `.xls`/`.doc`/`.ppt` antigos, `.rar`/`.7z`, SQLite/Parquet, executáveis ou extensões desconhecidas), o leitor identifica o tipo real por *magic bytes* + extensão + MIME, extrai strings legíveis quando útil e informa à IA **o que é necessário para ler aquele arquivo**, sem inventar conteúdo.
- **Legenda e resposta:** se o arquivo for enviado sem legenda, reutiliza a última mensagem de texto recente do chat (até 180 s) ou usa `"Analise o arquivo enviado (<nome>)."`. Arquivos de imagem (`document` com MIME `image/*`) também passam pela decodificação local de QR Code/código de barras (`_shared/code_image.ts`), e o relatório do código é incluído no `.txt` salvo no Drive e no contexto da IA. A resposta sai em texto por padrão (salvo pedido explícito de voz) e fica registrada em `esp32.whatsapp_messages` com `media_type = 'document'`, `media_mime` e `media_file_id`.

## Pesquisa e geração de imagens

- **Pedido de imagem:** mensagens como "procure uma imagem de um papagaio" ou "crie uma imagem de..." são detectadas pelo mesmo motor de imagens do chat (`_shared/image_engine.ts`) antes de chamar o modelo de IA. Pedidos de post/documento/arquivo (`isPostReq`/`isDocReq`) não são desviados para busca/geração genérica de imagem.
- **Pesquisa:** usa os provedores de pesquisa habilitados pelo usuário (Wikimedia Commons gratuito por padrão; Unsplash, Pixabay, Brave e SerpAPI com token) e envia a imagem encontrada com legenda (título, fonte e licença).
- **Geração:** usa os provedores de geração configurados pelo usuário (Cloudflare Workers AI, Pollinations e AI Horde têm imagem grátis; Hugging Face, Gemini, fal.ai, Replicate, Black Forest Labs ou personalizado usam token próprio). Sem provedor configurado/ativo, o bot responde explicando como configurar em **Configurações → Imagens e Geração**.
- **Marcadores no texto:** se a resposta normal da IA contiver `[[canalqb_img:<id>]]`, o webhook envia as imagens do Drive via Cloud API e remove os marcadores do texto.
- **Envio:** `sendWhatsAppImage` faz upload em `/{phone_number_id}/media` e envia `type: "image"` com legenda (JPEG/PNG/WEBP).

> Guia completo: [docs/IMAGENS.md](IMAGENS.md)

## Posts e documentos (Master Rules 9.6)

- **Posts completos (`isWhatsAppPostRequest`):** pedidos como *"crie um post sobre chocolate"*, *"escreva um artigo sobre cacau"* ou *"me envie os arquivos HTML, MD JSON do post sobre chocolate"* são roteados para o orquestrador `doc-job` (Master Rules 9.6 integral). O bot responde imediatamente em texto avisando que está gerando os arquivos, o `doc-job` roda em segundo plano com auto-continuação entre invocações, salva `post-{slug}.html`, `metadados-{slug}.md` e `thumbnails-{slug}.json` na Biblioteca do Drive (`CanalQb_AI/biblioteca/`) e envia os 3 arquivos como documentos reais no WhatsApp (`sendWhatsAppDocument`), seguidos das imagens geradas a partir do JSON de thumbnails em modo `FREE_ONLY` (`sendWhatsAppImage`).
- **Outros documentos e arquivos (`isDocMode`/`isWhatsAppDocRequest`):** pedidos de CSV, JSON, HTML, Markdown, PDF, relatório, planilha etc. recebem o texto integral do Master Rules 9.6 no `system prompt` do modelo (carregado via `getMasterRulesText`/`trimMasterRules`, com cache no banco e fallback embutido) e são extraídos por `docParseFences`; cada bloco nomeado (`html:`, `markdown:`, `json:`, `md`, `csv` etc.) é enviado como documento via `sendWhatsAppDocument` e salvo na Biblioteca do Drive.
- **Nunca em áudio:** pedidos de post/documento/arquivo forçam `reply_mode_pref = 'text'` na sessão, desligam o prompt de voz e têm precedência absoluta sobre `[AUDIO]`/modo áudio; falhas do `doc-job` (insert ou `continue_internal`) são logadas e avisadas em texto, nunca em áudio.
- **Orçamento de imagens:** a geração automática das imagens do JSON de thumbnails usa orçamento próprio de tempo (`min(deadline - 15000, agora + 35000)`) e `ImageGenOptions.timeoutMs`, garantindo que os arquivos HTML/MD/JSON sejam sempre salvos e entregues mesmo se algum provedor de imagem demorar.

## Prioridade para respostas por voz

- **Pedido explícito de voz:** quando o usuário pede para falar, conversar, responder em áudio, ouvir a resposta, falar em vez de escrever, usar a voz etc. (inclusive variações como "fletar"), o `whatsapp-webhook` força a resposta em **áudio**, mesmo que a configuração `reply_mode` esteja em `auto` ou `text`. Menções casuais a "áudio"/"voz" sem pedido de resposta falada não ativam o modo voz.
- **Modo de voz persistente na sessão:** a preferência fica salva em `esp32.whatsapp_sessions.reply_mode_pref` (`audio` ou `text`). Enquanto a sessão estiver ativa, as próximas mensagens continuam em áudio; o usuário volta ao texto pedindo explicitamente (*"responda em texto"*, *"sem áudio"*, *"não preciso do áudio"*, *"não precisa me enviar áudio"*, *"não quero áudio"*, *"dispenso áudio"*, *"pare de mandar áudio"*, *"volte para o texto"*, *"me responda em texto"*, *"me envie os arquivos"* etc.). Pedidos de post/documento/arquivo também forçam texto/documento e nunca são respondidos em áudio.
- **Idioma e naturalidade:** o prompt pede resposta no mesmo idioma usado pelo usuário (padrão pt-BR) e, no modo voz, em formato curto e falado; o Gemini TTS lê no idioma do texto.
- **Textos longos:** respostas acima de ~1.100 caracteres são divididas em blocos e sintetizadas em sequência, sem trocar silenciosamente para texto.
- **Falha de áudio:** se o TTS ou o envio de áudio falhar, o bot envia a resposta em texto com um aviso claro de que o áudio não pôde ser gerado/enviado, registra o evento nos logs e nunca afirma que um áudio foi enviado.
- **Migração:** `python ferramentas/sb_admin.py --file supabase/migrations/0014_whatsapp_voice_pref.sql`

## Passo 1 — Publicar migração e Edge Functions no Supabase (feito uma única vez pelo administrador)

Com um **Personal Access Token (PAT)** válido do Supabase em `leitura/dados_faltantes.txt` (ou via `supabase login`):

```bash
# 1. Aplicar migracao 0011_whatsapp.sql (multiusuario por owner_email)
python ferramentas/sb_admin.py --file supabase/migrations/0011_whatsapp.sql

# 2. (Opcional) Definir chave dedicada de criptografia dos tokens do WhatsApp
supabase secrets set WHATSAPP_TOKEN_KEY="<chave-aleatoria-32-bytes>" --project-ref <PROJECT_REF>

# 3. Aplicar a migracao 0016_whatsapp_chat_help.sql (ajuda inicial unica)
python ferramentas/sb_admin.py --file supabase/migrations/0016_whatsapp_chat_help.sql

# 3.1. Aplicar a migracao 0017_whatsapp_voice_puck.sql (voz padrao Puck)
python ferramentas/sb_admin.py --file supabase/migrations/0017_whatsapp_voice_puck.sql

# 4. Publicar as duas Edge Functions
supabase functions deploy whatsapp-config --project-ref <PROJECT_REF>
supabase functions deploy whatsapp-webhook --no-verify-jwt --project-ref <PROJECT_REF>
```

> **Importante:** `whatsapp-webhook` **precisa** de `--no-verify-jwt` porque a Meta envia as requisições diretamente sem cabeçalho JWT do Supabase; a validação é feita por `verify_token` (no `GET`) e por `X-Hub-Signature-256` (no `POST`).

## Passo 2 — Cada usuário conecta o seu WhatsApp

1. Criar um aplicativo Business em [developers.facebook.com](https://developers.facebook.com/) e adicionar o produto **WhatsApp** (Cloud API).
2. Copiar o **Phone Number ID**, gerar um **Access Token permanente** (System User) e copiar o **App Secret**.
3. No ESP32 (`https://esp32.canalqb.com.br/`), entrar com o próprio **Google Drive** e abrir **Configurações → WhatsApp**.
4. Marcar **Ativar WhatsApp nesta conta**, preencher as credenciais e escolher o modo de resposta; as alterações são salvas automaticamente no seu Google Drive ao sair do campo ou trocar a opção (com fila e nova tentativa em segundo plano se o servidor falhar).
5. Copiar a **URL de callback** e o **Verify Token** exibidos e colar no painel da Meta (**WhatsApp → Configuração → Webhook → Editar**), assinando o campo **`messages`**.
6. Adicionar os **números autorizados** (ex.: `5511999999999`; pode incluir vários), clicar em **Testar conexão Meta** e **Testar envio**.

## Segurança e privacidade (R03 / R05 / R06)

- **Isolamento total por conta (`owner_email`):** um usuário nunca vê, altera, testa ou recebe mensagens do WhatsApp de outro usuário.
- **Conflito bloqueado:** se o `Phone Number ID` já estiver vinculado a outra conta, o servidor devolve HTTP 409.
- **Tokens cifrados:** tanto no `CanalQb_AI/config/config_whatsapp.json` do Drive pessoal quanto no banco, `access_token` e `app_secret` ficam cifrados com AES-256-GCM e nunca são salvos na flash/NVS do ESP32.
- **Desconectar:** o botão **Desconectar WhatsApp** desativa e limpa as credenciais do usuário no Drive e no banco.


## Evolucao v0.8.124 - v0.8.127 (Migracoes 0033 a 0036 e 0038)

- **Migracoes adicionais:**
  - `0033_whatsapp_moderation_ratelimit.sql`: status de contato (`allowed`, `blocked`, `banned`) e punicao anti-spam automatica de **15 minutos** para 10+ mensagens em 1 minuto.
  - `0034_whatsapp_profile_image.sql`: imagem de perfil gerenciavel em Configuracoes > WhatsApp e por comando no Chat/WhatsApp (Meta Resumable Upload API).
  - `0035_whatsapp_group_links.sql`: gerenciamento de links de convite de grupos (`chat.whatsapp.com`).
  - `0036_whatsapp_number_oauth_profile.sql`: vinculo individual de conta Google OAuth e perfil de chamados por numero de telefone.
  - `0038_agent_memory.sql`: memoria persistente estruturada (`esp32.agent_memory`) compartilhada entre Chat Web e WhatsApp, isolada por `owner_email`.
- **Mensagens interativas:** listas paginadas (`List Messages`, ate 10 itens/pagina) e botoes (`Reply Buttons`) para consulta de chamados com historico completo.
- **UIUE compartilhado:** interpreta linguagem natural, sinonimos, erros ortograficos e tarefas compostas usando o mesmo motor `_shared/intent_engine.ts` do Chat Web.
- **Barra lateral:** 1 clique no contato expande/colapsa as sessoes; 2 cliques carrega o relatorio especifico do numero ou da sessao.
