# Firmware 0.8.75

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Esta release corrige o comportamento das respostas em texto e audio (chat web/ESP32 e WhatsApp): o assistente passa a falar como uma pessoa real, responde apenas o que foi perguntado e para ao terminar, sem mencionar regras de criacao, formato, sessao, marcadores ou bastidores e sem oferecer continuacao ("se quiser posso...", "como posso ajudar hoje?", etc.).

## Mudancas

- **Limpeza central de respostas (`supabase/functions/_shared/humanize.ts`, novo):**
  - `cleanHumanReply` remove marcadores `[AUDIO]`/`[TEXTO]`/`[TEXT]`, linhas finais `**Sessao:**` e `**Validacao previa:**`, clausulas que falam de regras/formato/prompt e ofertas de continuacao no final (pt-BR, EN, ES), preservando blocos de codigo.
  - Tambem cobre perguntas finais como "Deseja que eu continue?", "Precisa de mais alguma coisa?", "Gostaria de mais alguma informacao?", "Devo continuar?", "Aguardo seu retorno.", "Fico no aguardo." e "Qualquer coisa, estou a disposicao.", sem remover perguntas legitimas do conteudo.
- **Audio/TTS (`supabase/functions/_shared/audio.ts`, `supabase/functions/tts/index.ts`):**
  - `stripForSpeech` aplica `cleanHumanReply` antes da sintese; o audio nao le regras, titulo de sessao, validacao previa nem ofertas.
- **Chat web/ESP32 (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Prompt do cliente reescrito: pessoa real, direta e humana; so responde o que foi perguntado e para sem ofertas; nunca menciona regras, instrucoes, prompt, formato, audio, sessao, marcadores ou bastidores.
  - Bloco de formato (Master Rules 9.6 / DOC_FORMAT_RULES) aplicado apenas em criacao de documento (`isDocCreationPrompt`); conversa normal nao recebe essas regras.
  - `cleanHumanReply` em JS aplicado em `renderRich`, `cleanForSpeech`, botao Ouvir, fala automatica, texto exibido, historico e notificacao; linha de validacao previa deixa de aparecer no chat (a sessao continua salva no Drive com o titulo no final).
- **WhatsApp (`supabase/functions/whatsapp-webhook/index.ts`):**
  - Prompts (texto, voz e automatico) reescritos para respostas humanas e diretas, sem mencionar regras/formato/audio; `system_prompt` do usuario tratado como instrucao interna.
  - Resposta de texto e de voz passa por `cleanHumanReply` antes de enviar/sintetizar.
- **Roteador de IA (`supabase/functions/ai-router/index.ts`):**
  - Quando o cliente nao envia `system`, usa prompt humano padrao.
  - Respostas sem streaming e do motor de imagens passam por `cleanHumanReply`.
- **Firmware 0.8.75:** HTML embutido reconstruido (`agent_html.h`).
