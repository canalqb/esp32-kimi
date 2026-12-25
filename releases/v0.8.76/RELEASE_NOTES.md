# Firmware 0.8.76

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Esta release entrega o **Motor de Inteligencia Vocal (Emotional Voice Engine)** sobre a voz atual do agente (Gemini TTS + voz escolhida), sem criar outra voz nem substituir a identidade vocal. O motor interpreta contexto/emocao/intensidade, segmenta a fala por frase, aplica pausas e direcao emocional, mantem continuidade entre mensagens e permite configurar provedores de voz pelo painel (Configuracoes > Inteligencia Vocal), com tokens cifrados no Drive.

## Mudancas

- **Motor emocional (`supabase/functions/_shared/voice/`, novo):**
  - `emotional_engine.ts`: 10 emocoes humanas, 12 interpretacoes/tecnicas (sussurro, suspense, segredo, grito, risada, choro, respiracao, sarcasmo, narracao, locucao comercial, canto, personagem), tags `[sussurro]`, `[pausa:800]`, `[suspense]` etc., segmentacao por frase/paragrafo, textos tecnicos contidos, continuidade emocional (`voice_emotional_state`).
  - `voice_director.ts`: converte a direcao para cada provedor (tags inline no Gemini, instrucoes no OpenAI, SSML no Google Cloud, parametros no ElevenLabs, processamento PCM como alternativa aproximada), marcando `applied` e `approximate` sem fingir recursos.
  - `voice_audio_processor.ts`: ganho, fades de 12 ms, pausas, concatenacao continua, reamostragem 24 kHz mono, pitch aproximado e sussurro aproximado.
  - `voice_adapters.ts`: adaptadores Gemini, OpenAI, ElevenLabs e Google Cloud.
  - `voice_music_engine.ts`: canto/musica separado; sem provedor musical usa `[singing]` no Gemini e informa que e aproximado.
  - `voice_orchestrator.ts`: carrega/salva configuracao no Drive (`CanalQb_AI/config/config_voz.json`) + espelho no banco, seleciona provedor (auto/manual), sintetiza segmentos com concorrencia limitada (2), fallback para o Gemini, cache e teste de voz.
  - `voice_ticket.ts`: ticket HMAC-SHA256 assinado para o `tts` ler a configuracao do usuario sem expor tokens.
- **Gemini TTS sem instrucoes lidas (`supabase/functions/_shared/audio.ts`, `voice_adapters.ts`):**
  - O Gemini le todo texto recebido; instrucoes de estilo em texto extra eram lidas em voz alta (audio de ~50 s para uma frase). Agora o transcript vai limpo, com tags inline em ingles verificadas por transcricao (`[whispering]`, `[excited]`, `[sad]`, `[angry]`, `[scared]`, `[surprised]`, `[affectionate]`, `[sarcastic]`, `[suspenseful]`, `[narrating]`, `[shouting]`, `[laughs]`, `[crying]`, `[sighs]`, `[singing]`), que o modelo interpreta e nao le.
  - Timeout por chamada de 15 s e prazo total de 24 s; 429 (limite por minuto) entra em cooldown de 60 s; modelos indisponiveis nao travam a resposta. Removido o modelo 2.5 preview que travava.
  - Falha de provedor externo cai para o Gemini sem repetir a cadeia (evita latencia dobrada).
- **Nova Edge Function `voice-config` (`supabase/functions/voice-config/index.ts`, novo):**
  - GET/POST autenticados: `catalog`, `get`, `list`, `ticket`, `settings`, `save`, `delete`/`del`, `test`.
  - Catalogo com 12 provedores/servicos (Gemini, OpenAI, ElevenLabs, Groq, Google Cloud, Kokoro local, ElevenLabs Clone, XTTS local, gerador musical, FFmpeg, Gemini STT, Web Speech), provedor personalizado, clonagem bloqueada sem consentimento expresso (`clone_consent`), tokens cifrados (nunca retornados).
- **`tts` reescrito (`supabase/functions/tts/index.ts`):**
  - Aceita `voice_config`, `state`, `context`, `voice_ticket`; cache v5 (inclui direcao emocional e provedor/modelo); headers `X-Voice-*` (emocao, interpretacao, intensidade, segmentos, applied, approximate, singing, provider, model, state, note) expostos via CORS; erros retornam JSON (sem derrubar o worker).
- **WhatsApp (`supabase/functions/whatsapp-webhook/index.ts`):**
  - Carrega a configuracao vocal do dono, assina ticket, envia `voice_config`/`voice_ticket`/`state` ao `tts` em OGG/Opus e persiste o estado emocional em `esp32.whatsapp_sessions.voice_state`.
- **Banco (`supabase/migrations/0022_voice_engine.sql`):**
  - Tabelas `esp32.voice_settings`, `esp32.voice_provider_configs` e coluna `voice_state` em `esp32.whatsapp_sessions`.
- **Painel (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Nova secao `Configuracoes > Inteligencia Vocal`: personalidade vocal, voz padrao, idioma/sotaque, velocidade, tom, intensidade, estilo (natural/equilibrado/teatral), ativacao individual de efeitos, limites, selecao automatica/manual de provedor, catalogo por categoria com links, cadastro de provedor personalizado, teste de voz, analise local de texto e status emocional no chat.
  - Fallback local (Web Speech) tambem segmenta por emocao; cache de audio inclui assinatura emocional.
- **Firmware (`firmware/src/main.cpp`):**
  - `POST /api/voice` (proxy autenticado para `voice-config`, corpo ate 16 KB, timeout 90 s em `test`, retry em 401).
  - HTML embutido reconstruido (`agent_html.h`).

## Verificacao

- Testes unitarios Node do motor vocal (`scratch/test_voice_engine.mjs`): 47 verificacoes OK (analise emocional, diretor/capacidades, tags inline Gemini, PCM, concatenacao de 3 segmentos, ticket HMAC, sanitizacao/merge).
- `node --check` em `audio.ts`, `tts/index.ts`, `voice-config/index.ts`, `whatsapp-webhook/index.ts` e modulos `_shared/voice/*`; `python firmware/scripts/build_web.py` (HTML ASCII/JS validado).
- Testes ao vivo iniciais em `voice-config` e `tts` (sessao temporaria removida ao final): configuracao, clonagem bloqueada, provedor personalizado, teste Gemini, TTS compatibilidade, suspense, alegria, tecnico, sussurro, OGG/Opus, motor desligado, canto aproximado e estado emocional. A revalidacao final do audio multi-segmento apos a correcao das tags ficou bloqueada pelo limite de cota do Gemini (HTTP 429) no momento do teste; o endpoint passou a responder rapido (2,5 s) com erro claro e recupera automaticamente apos o cooldown de 60 s.
- Transcricao direta do Gemini 3.1 confirmou que as tags inline nao sao lidas e alteram a entrega (ex.: `[singing]` 6,76 s vs 2,96 s da fala normal).
- Build PlatformIO `esp32s3` concluido; OTA `ver=0.8.76` aplicada no dispositivo e HTML live verificado.

## Limitacoes honestas

- Gemini nao tem controle nativo de velocidade/tom; tom e aproximado por reamostragem quando configurado e velocidade nao e aplicada.
- Canto profissional exige provedor musical configurado; sem ele o canto e aproximado via `[singing]` e marcado como aproximado.
- Sussurro/emocoes em provedores sem suporte viram processamento aproximado e sao sinalizados.
- Durante a validacao final, a chave Gemini do servidor atingiu o limite por minuto (HTTP 429); o motor agora responde rapido com erro claro e recupera automaticamente apos o cooldown de 60 s.
