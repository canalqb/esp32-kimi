# Firmware 0.8.79

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Esta release corrige a aplicacao do Prompt Mestre Master Rules 9.6 na criacao de documentos. O texto integral do prompt (~87 KB) passa a ser carregado e injetado pelo `ai-router` (Google Docs -> cache no banco -> fallback embutido), enquanto o painel envia um nucleo estruturado leve e valida/corrige automaticamente a entrega dos 3 arquivos (`post-{slug}.html`, `post-{slug}-metadados.md`, `post-{slug}-thumbnails.json`). Com isso, o agente deixa de entregar HTML curto/fora do padrao, metadados incompletos, thumbnails sem os 6 formatos, fontes/URLs inventadas e vazamentos de `{Crie um post}` ou da assinatura no texto solto.

## Mudancas

- **Backend (`supabase/functions/ai-router/index.ts`, `supabase/functions/_shared/master_rules.ts`, `supabase/functions/_shared/master_rules_9_6.ts`, `supabase/functions/_shared/humanize.ts`):**
  - Detecta o modo documento (`<<<DOC_FORMAT_RULES>>>` ou pedido de post/artigo/documento), baixa o texto integral do Google Docs (`export?format=txt`), guarda cache em `esp32.doc_format_cache` (TTL 6 h) e usa fallback embutido `MASTER_RULES_9_6_TEXT`.
  - Remove o resumo antigo do cliente, injeta o texto integral + bloco de enforcement no system prompt e forca tarefa longa (`detectLongTask`); `MAX_REPLY_CHARS` ampliado para 64000.
  - `cleanHumanReply` remove `{Crie um post}` e "Feito com Master Rules Claude v9.6" soltos fora dos blocos de codigo, preservando a assinatura dentro do HTML.
- **Migration (`supabase/migrations/0025_doc_format_cache.sql`):** tabela `esp32.doc_format_cache` com grant para `service_role`.
- **Painel (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Nucleo estruturado do 9.6 (`DOC_FORMAT_RULES_DEFAULT`, ~7 KB) e bloco `<<<DOC_FORMAT_RULES>>>...<<<END_DOC_FORMAT_RULES>>>`; em modo documento o prompt omite blocos irrelevantes e cabe no `chatBuf[20480]` (~10,1 KB).
  - `docExtractFiles`, `docSalvageHtml`, `docEnsureHtmlSignature`, `docNormalizeMd`, `docValidateFiles`, `docFormatFiles` e `docAutoFix` (ate 5 tentativas, continuacao de respostas parciais e correcao direcionada por arquivo).
  - Validacao de HTML (fragmento Blogger, >=3000 palavras visiveis, Font Awesome, `post_cqb_`, `post_steps`, TL;DR, Solucoes Rapidas, Erros e Solucoes com 5+ cards, Fontes e Referencias por ultimo com 4+ fontes/2+ dominios oficiais/URLs HTTPS/datas, JSON-LD BlogPosting + FAQPage, 8+ H2, FAQ 5+, H1 30-60 caracteres com keyword nas 4 primeiras palavras, sem artigo/clickbait), metadados (ordem 0-7, exatamente 3 marcadores nao vetados, descricao <=150, 3+ hashtags com `#canalqb` na posicao 3, relatorio de qualidade, sem contagem/limite) e thumbnails (6 formatos com campos e `negativePrompt` com bloqueio de menores).
  - Quando a busca ao vivo nao esta disponivel, o enforcement orienta declarar `BUSCA AO VIVO INDISPONIVEL NESTA SESSAO` e usar `{verificar}`, sem inventar fontes, titulos, URLs ou datas.
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.79; HTML embutido reconstruido (`agent_html.h`).
- **Documentacao:** `docs/OPERATIONS.md` e `docs/PLANO.md` (DOC01/DOC02).

## Verificacao

- Teste unitario Node (`scratch/test_doc_format_0_8_79.mjs`): 40 verificacoes OK (deteccao de modo documento, payload de 10.136 bytes dentro do `chatBuf`, extracao/salvage/assinatura, validacao de HTML/metadados/thumbnails/fontes/hashtags, normalizacao de `#canalqb` e quebras reais, `cleanHumanReply` e `docAutoFix` com mock).
- Teste ao vivo do `ai-router` (`scratch/test_master_rules_live.py`): log `master rules 9.6 injetado no system prompt` com 87.671 caracteres (`source: google_docs`/`db`), 3 arquivos entregues, HTML com 3.139 palavras visiveis e blocos obrigatorios.
- Teste ao vivo do fluxo completo do cliente (`scratch/test_client_autofix_live_0_8_79.mjs`): chamada inicial com 2.292 palavras e sem TL;DR; `docAutoFix` fez 4 tentativas (5 chamadas, incluindo continuacao de parcial e correcoes direcionadas) e convergiu para 0 issues e 0 warnings: 3.702 palavras visiveis, 9 H2, 12 FAQ, 5 cards de erros, 4 fontes (8 URLs, 6 oficiais, 4 datas), descricao 138 caracteres, 3 marcadores, 5 hashtags com `#canalqb` na posicao 3 e 6 formatos de thumbnail.
- `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3` concluido (Flash 87,9%, RAM 33,0%); `python ferramentas/security-check.py` sem criticos; OTA `ver=0.8.79` aplicada no dispositivo e HTML live verificado.

## Limitacoes honestas

- A busca ao vivo fica desabilitada em tarefas longas/documento para preservar o orcamento de tempo; o agente deve declarar a indisponibilidade e usar `{verificar}` para dados volatilizados, sem inventar fontes ou URLs.
- A correcao automatica pode fazer ate 5 chamadas ao modelo (cada tentativa com continuacao de parcial), elevando o tempo total em casos de primeira resposta incompleta; no teste ao vivo o fluxo completo levou cerca de 2 min 48 s.
- A validacao automatica cobre os itens objetivos do 9.6 (estrutura, contagens, blocos, fontes, metadados e thumbnails); qualidade editorial e verificacao factual fina continuam dependendo de revisao humana antes de publicar.
