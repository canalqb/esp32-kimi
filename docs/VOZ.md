# Inteligência Vocal (Emotional Voice Engine)

Motor de interpretação emocional e direção vocal do agente CanalQb. Ele **preserva a identidade vocal atual** (Gemini TTS + voz escolhida, padrão `Aoede`) e adiciona uma camada de inteligência para decidir **como** cada mensagem deve ser falada — emoção, intensidade, interpretação, pausas, segmentos e continuidade entre mensagens.

O motor é independente de fornecedor: a inteligência emocional fica no agente; o provedor de voz é apenas a etapa de execução. Assim, trocar o TTS não perde a lógica emocional.

## Arquitetura em 3 níveis

1. **Inteligência emocional** (`supabase/functions/_shared/voice/emotional_engine.ts`)
   - Analisa texto + estado emocional anterior + contexto.
   - Identifica emoção (10), interpretação/técnica (12), intensidade, pausas, efeitos e segmentos por frase/parágrafo.
   - Lê tags explícitas no texto (ex.: `[sussurro]`, `[pausa:800]`, `[suspense]`).
   - Textos técnicos (código, comandos, logs, URLs) recebem direção contida (calma, intensidade baixa) para não exagerar.
2. **Direção vocal / artística** (`voice_director.ts`)
   - Converte a direção em algo que o provedor realmente suporta: tags inline (Gemini), instruções de estilo (OpenAI), SSML (Google Cloud), parâmetros (ElevenLabs) ou processamento PCM (ganho, sussurro aproximado, tom).
   - Nunca finge um recurso: marca `applied` (`native`, `prompt`, `ssml`, `processing`, `fallback`) e `approximate`.
   - Gera assinatura de direção para cache.
3. **Execução vocal** (`voice_orchestrator.ts`, `voice_adapters.ts`, `voice_audio_processor.ts`, `voice_music_engine.ts`)
   - Carrega configuração do usuário (Drive + espelho no banco), seleciona provedor (automático/manual), sintetiza segmentos com concorrência limitada (2), aplica pós-processamento PCM, concatena com fades (12 ms) e pausas, codifica MP3 ou OGG/Opus.
   - Em falha de provedor externo, faz fallback para o Gemini mantendo a direção emocional.

## Emoções e interpretações

### Emoções humanas
`neutral` (Natural), `joy` (Alegria), `sadness` (Tristeza), `anger` (Raiva), `fear` (Medo), `surprise` (Surpresa), `affection` (Carinho), `irony` (Ironia), `calm` (Calma), `enthusiasm` (Entusiasmo), `curiosity` (Curiosidade).

### Interpretações / técnicas
`natural`, `suspense`, `whisper` (Sussurro), `dramatic_whisper` (Sussurro dramático), `secret` (Segredo), `shout` (Grito), `laugh` (Risada), `crying` (Choro), `breathing` (Respiração), `sarcastic` (Sarcasmo), `narration` (Narração), `commercial` (Locução comercial), `singing` (Canto), `character` (Personagem).

### Perfis prontos
`natural` (Assistente natural), `cinematic_narrator` (Narrador cinematográfico), `professional_announcer` (Locutor profissional), `actor` (Ator interpretativo), `musical_artist` (Artista musical), além de perfis salvos pelo usuário.

## Tags no texto

O agente pode incluir tags entre colchetes na resposta; elas são removidas do áudio e viram direção:

- Interpretação: `[sussurro]`, `[sussurro dramatico]`, `[suspense]`, `[segredo]`, `[grito]`, `[risada]`, `[choro]`, `[respiracao]`/`[suspiro]`, `[sarcasmo]`/`[ironia]`, `[narracao]`, `[locucao]`/`[comercial]`, `[canto]`/`[cantar]`/`[musica]`, `[personagem]`.
- Emoção: `[alegria]`, `[feliz]`, `[tristeza]`, `[triste]`, `[raiva]`, `[medo]`, `[surpresa]`, `[carinho]`, `[calma]`, `[entusiasmo]`, `[curiosidade]`.
- Pausa: `[pausa]` (600 ms) ou `[pausa:800]` (100–4000 ms).

## Como o Gemini recebe a direção (importante)

Os modelos Gemini TTS (`gemini-3.8-flash-lite-tts`, `gemini-3.8-flash-tts`, `gemini-3.1-flash-tts-preview`) **leem todo o texto enviado como fala**. Por isso o motor **nunca** envia instruções de estilo como texto extra — elas seriam lidas em voz alta, gerando áudio longo e lento.

A direção é aplicada por **tags inline em inglês** no início do trecho, que o modelo interpreta e **não lê** (comportamento verificado com transcrição do áudio):

| Direção | Tag inline |
|---|---|
| Sussurro / segredo / sussurro dramático | `[whispering]` |
| Grito | `[shouting]` |
| Risada | `[laughs]` |
| Choro | `[crying]` |
| Respiração / suspiro | `[sighs]` |
| Canto | `[singing]` |
| Alegria / entusiasmo | `[excited]` |
| Tristeza | `[sad]` |
| Raiva | `[angry]` |
| Medo | `[scared]` |
| Surpresa | `[surprised]` |
| Carinho | `[affectionate]` |
| Ironia / sarcasmo | `[sarcastic]` |
| Calma | `[calm]` |
| Curiosidade | `[curious]` |
| Suspense | `[suspenseful]` |
| Narração | `[narrating]` |

O texto enviado ao Gemini é apenas o transcript do segmento com as tags (sem instruções). O parâmetro `style` de `synthesizeSpeechPcm`/`synthesizeSpeechMp3` é ignorado para Gemini; provedores externos continuam usando `buildStyleInstruction`.

## Segmentação, pausas e continuidade

- O texto é dividido em frases/parágrafos; segmentos consecutivos com a mesma emoção/interpretação e intensidade próxima são unidos; o total é limitado por `limits.max_segments`.
- Cada segmento é sintetizado com sua direção; os trechos PCM são reamostrados para 24 kHz mono, recebem fade de 12 ms (evita cliques) e silêncio da pausa, e são concatenados.
- A direção dominante (mais emocional/longa) define os headers da resposta.
- **Continuidade emocional:** o estado compacto `emotion|delivery|intensity|context|personality` é devolvido em `X-Voice-State` e reenviado na próxima chamada (`state`). No WhatsApp, é salvo em `esp32.whatsapp_sessions.voice_state` por sessão.

## Provedores e catálogo

O catálogo em `Configurações → Inteligência Vocal` traz 12 provedores/serviços:

- **Voz atual:** `gemini` (Google Gemini TTS, usa `GEMINI_API_KEY` do servidor; emoções via tags inline; sem custo de token do usuário).
- **TTS emocional:** `openai` (gpt-4o-mini-tts, aceita instruções de estilo), `elevenlabs`.
- **TTS convencional:** `groq` (PlayAI TTS), `google_cloud` (SSML), `kokoro_local` (OpenAI-compatível em `127.0.0.1`/`localhost`).
- **Clonagem autorizada:** `elevenlabs_clone`, `xtts_local` — exigem `clone_consent: true` (autorização expressa do dono da voz).
- **Música:** `music_custom` (endpoint próprio de geração musical).
- **Processamento local:** `ffmpeg_local` (informativo/apoio).
- **STT:** `gemini_stt` (usado no WhatsApp), `browser_web_speech` (ditado no navegador).

O usuário também pode cadastrar um **provedor personalizado** (`custom_<slug>`) escolhendo adaptador (`gemini`, `openai`, `elevenlabs`, `google_cloud`, `music_custom`), endpoint HTTPS, modelo, vozes, idiomas e token.

### Seleção de provedor
- `provider_mode: "auto"` (padrão): usa o Gemini (voz atual) com a camada emocional.
- `provider_mode: "manual"`: usa o provedor escolhido; se falhar, cai para o Gemini mantendo a direção emocional.
- Endpoints exigem `https://`; `http://` local só é aceito para `kokoro_local`/`xtts_local` em `127.0.0.1` ou `localhost`.

## Canto e música (honesto)

- Canto profissional exige um provedor musical configurado (`music_custom` ou provedor personalizado com adaptador `music_custom`).
- Sem provedor musical, o motor usa a tag `[singing]` no Gemini: o modelo canta de forma melódica aproximada. A resposta marca `X-Voice-Singing: prompt` e `X-Voice-Approximate: 1` e a nota explica que não é canto profissional.
- Se o provedor musical falhar, o áudio segue pelo TTS com a nota do erro.

## Segurança e armazenamento

- **Drive:** `CanalQb_AI/config/config_voz.json` (configuração + provedores; tokens cifrados com `encryptUserSecret`, formato `enc:v1:...`, nunca retornados).
- **Banco (espelho operacional):** migração `0022_voice_engine.sql` cria `esp32.voice_settings`, `esp32.voice_provider_configs` e a coluna `esp32.whatsapp_sessions.voice_state`.
- **Ticket assinado:** `voice-config` e `whatsapp-webhook` assinam um ticket HMAC-SHA256 (`d` device, `c` client, `e` expiração) com `VOICE_TICKET_SECRET` (fallback `USER_KEYS_KEY`/`SUPABASE_SERVICE_ROLE_KEY`). O `tts` valida o ticket para carregar a configuração/tokens do usuário sem expor segredos ao navegador.
- **Clonagem:** salvar provedor de categoria `tts_cloning` sem `clone_consent: true` é recusado com HTTP 400.
- **Limites:** corpo de `/api/voice` no ESP32 até 16 KB; timeout 90 s em `test`; `tts` limita texto a 1200 caracteres e segmentos a `max_segments`.

## API

### `voice-config` (Edge Function, Bearer token do dispositivo)
- `GET ?cid=<client_id>` → `{ok, client_id, settings, providers, profiles, catalog, drive_file, ticket, drive_connected, account, atualizado_em, source}`.
- `POST {action, client_id, ...}`:
  - `catalog` / `get` / `list` → catálogo/configuração.
  - `ticket` → novo ticket assinado.
  - `settings` `{settings: {...}}` → atualiza configurações (merge; se apenas `profile`, aplica o perfil).
  - `save` `{provider, enabled?, endpoint?, model?, voice?, voices?, languages?, token?, clear_token?, adapter?, category?, name?, priority?, clone_consent?, capabilities?, timeout_ms?, limits_note?}` → salva provedor (token cifrado; Gemini não aceita token do usuário).
  - `delete`/`del` `{provider}` → remove provedor personalizado ou restaura padrão (Gemini não pode ser removido).
  - `test` `{provider?}` → sintetiza uma frase de teste e grava `last_test_status`.
- Respostas de `settings`/`save`/`delete` retornam `{ok, config: <sanitizado>, ticket, ...}`.

### `tts` (Edge Function, sem Bearer; `apikey` anon)
`POST {text?, chunks?, voice?, format? ('mp3'|'ogg'), voice_config?, state?, context?, voice_ticket?}`

- `format: "mp3"` (padrão) → `audio/mpeg`; `format: "ogg"` → `audio/ogg` (Opus mono, voz nativa do WhatsApp).
- Cache em `esp32.tts_cache` com chave **v5** (formato, voz, provedor, modelo, assinatura emocional, texto limpo).
- Headers: `X-TTS-Voice`, `X-TTS-Provider`, `X-TTS-Model`, `X-TTS-Cache` (`hit`/`miss`), `X-Voice-Emotion`, `X-Voice-Emotion-Label`, `X-Voice-Delivery`, `X-Voice-Delivery-Label`, `X-Voice-Intensity`, `X-Voice-Segments`, `X-Voice-Applied`, `X-Voice-Approximate`, `X-Voice-Singing`, `X-Voice-Provider`, `X-Voice-Model`, `X-Voice-State`, `X-Voice-Note` (labels/nota/estado em `encodeURIComponent`; `Access-Control-Expose-Headers` configurado).
- Erros retornam JSON `{ok:false, error}` (400 entrada inválida, 502 falha de síntese, 500 erro interno) em vez de derrubar o worker.

### ESP32
- `POST /api/voice` → proxy autenticado para `voice-config` (corpo até 16 KB; `test` com timeout 90 s; retry em 401).

### WhatsApp
- `whatsapp-webhook` carrega `loadVoiceConfig`, assina ticket, envia `voice_config`/`voice_ticket`/`state` ao `tts` com `format: "ogg"` e persiste `X-Voice-State` em `whatsapp_sessions.voice_state`.

## Limitações honestas

- **Gemini:** não tem controle nativo de velocidade/tom; `speed`/`pitch` ficam marcados como não suportados (`capabilities.speed=false`, `pitch=false`). O tom (`pitch`) é aproximado por reamostragem quando configurado; velocidade não é aplicada.
- **Sussurro/emoções em provedores sem suporte:** viram processamento aproximado (ganho/whisperApprox) e são marcados `approximate: true`.
- **Canto:** sem provedor musical é aproximado via `[singing]` (marcado como aproximado); canto real depende de provedor musical configurado.
- **Cota Gemini:** limites por minuto (429) colocam o modelo em cooldown de 60 s; timeout de chamada de 15 s e prazo total de 24 s evitam travar a resposta. Se todos os modelos estiverem em cooldown, o `tts` responde rápido com erro claro.
- **Clonagem:** bloqueada sem consentimento expresso; a responsabilidade pelo uso autorizado é do usuário.
- **Fallback:** provedor externo com falha cai para o Gemini (voz atual) e a resposta indica `fallback`/nota.

## Verificação

- Testes unitários Node (`scratch/test_voice_engine.mjs`): 47 verificações — análise emocional (suspense, comemoração, multi-segmento com tags, técnico, efeito desligado, continuidade), diretor/capacidades, tags inline Gemini, processamento PCM, concatenação de 3 segmentos, ticket HMAC, sanitização/merge.
- Testes ao vivo (sessão temporária removida ao final): `voice-config` GET/settings/clonagem/custom/test; `tts` compatibilidade, suspense, alegria, técnico, sussurro, OGG/Opus, motor desligado, canto aproximado, estado emocional e fail-fast em cota.
- Transcrição de áudio Gemini 3.1 confirmou que as tags inline não são lidas e alteram a duração/entrega (ex.: `[singing]` 6,76 s vs 2,96 s da fala normal).
