# Firmware 0.8.81

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Esta release adiciona o **orquestrador em segundo plano de documentos Master Rules 9.6** (`doc-job`), com ancora persistente, geracao faseada, validacao estrita de completude, reparo direcionado e retomada automatica. Os tres arquivos (`post-{slug}.html`, `post-{slug}-metadados.md` e `post-{slug}-thumbnails.json`) passam a ser gerados completos, sem depender do timeout do ESP32 e sem truncar na metade.

## Mudancas

- **Backend (`supabase/functions/doc-job/index.ts`, `supabase/functions/_shared/doc_anchor.ts`, `doc_validate.ts`, `doc_llm.ts`, `supabase/migrations/0026_doc_jobs.sql`):**
  - Nova Edge Function `doc-job` autenticada pelo token do dispositivo, com acoes `start`, `status`/`continue`, `result` (chunks de ate 24 KB), `cancel` e `list`. O processamento roda em segundo plano via `EdgeRuntime.waitUntil`, com lease de 180 s, orcamento de 105 s por invocacao e retomada automatica (`paused` -> `queued` -> status re-agenda).
  - Tabela `esp32.doc_jobs` guarda prompt, ancora, checkpoints (`state`), arquivos finais, validacao e resultado; acesso restrito ao `service_role`.
  - **Ancora de orquestracao persistente:** planeja slug, H1 (30-60 caracteres, keyword nas 4 primeiras palavras, sem artigo inicial e sem clickbait), keyword, descricao (<=150), exatamente 3 marcadores nao vetados, hashtags com `#canalqb` na posicao 3, 8-10 secoes de corpo, 5+ FAQ/erros e 4-6 fontes HTTPS; fallback deterministico se o modelo falhar.
  - **Geracao faseada e completa:** HTML em 2 partes (16384 tokens por chamada; continuacao server-side com deduplicacao por sobreposicao e por blocos `<section>`/`<script>` ja escritos), metadados MD (blocos 0-7 + relatorio de qualidade) e thumbnails JSON (6 formatos). Validacao estrita (`docHtmlLooksComplete`, `docMdLooksComplete`, `docJsonLooksComplete`) e reparo direcionado (H1, Fontes, append de blocos, reparo completo, MD/JSON) em ate 3 rodadas.
  - **Ancora externa opcional:** publica os 3 arquivos via GitHub Contents API quando `GITHUB_TOKEN` + `options.github_repo`/`DOC_ANCHOR_GITHUB_REPO` estiverem configurados, ou envia webhook `options.webhook_url`/`DOC_ANCHOR_WEBHOOK_URL`; sem configuracao, mantem a ancora local no Supabase.
- **Firmware e painel (`firmware/src/main.cpp`, `firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Novo proxy autenticado `POST /api/doc-job` (corpo ate 16 KB; timeouts de 30 s/45 s; 404 -> `not_deployed`).
  - `docJobRun` no painel inicia o job, acompanha `stage`/`progress` na linha unica de progresso, busca o resultado em chunks (18 KB) e monta os 3 arquivos; `docAcceptFile` rejeita HTML/MD/JSON truncados.
  - `send` tenta o orquestrador antes do `/api/chat` para entregas de documento; se a funcao nao estiver disponivel (404/`not_deployed`/`doc_jobs_missing`), cai automaticamente no fluxo classico.
- **Master Rules (`supabase/functions/_shared/master_rules.ts`):** reforco anti-truncamento e instrucao para cumprir somente a fase/parte pedida quando o orquestrador chamar.
- **Documentacao:** `docs/API.md`, `docs/OPERATIONS.md`, `docs/PLANO.md`, `docs/SECURITY.md`, `CHANGELOG.md` e `releases/v0.8.81/`.

## Verificacao

- Testes Node: `test_doc_validate.mjs`, `test_doc_fixes.mjs`, `test_doc_job_frontend.mjs`, `test_send_doc_job_0_8_81.mjs`, `test_file_progress_0_8_80.mjs` e `test_send_file_flow_0_8_80.mjs` — todos OK.
- Teste live Supabase (`doc-job`, prompt `{Crie um post} sobre morangos`): job concluido em segundo plano (9 chamadas, 2 rodadas de reparo, 2 invocacoes), 3 arquivos completos (HTML 35.054 caracteres / 3.068 palavras, MD 10.536 caracteres, JSON 6.554 caracteres), validacao com 0 issues e 0 warnings, ancora local registrada.
- Teste live de cancelamento: job cancelado durante a ancora, status `cancelled` e `result` 409 `not_done`.
- `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3` concluido (Flash 88,2%, RAM 33,0%); `python ferramentas/security-check.py` sem criticos; OTA `ver=0.8.81` aplicada no dispositivo e HTML live verificado.

## Limitacoes honestas

- A publicacao externa (GitHub/webhook) so ocorre quando os secrets/opcoes correspondentes estiverem configurados; por padrao a ancora fica no Supabase.
- O orquestrador depende de provedor LLM configurado no servidor; em falha de rede/limite o job pausa e tenta novamente ate 4 invocacoes.
- A entrega final continua usando os cards de arquivo do painel (download e preview sob demanda), sem abrir o conteudo automaticamente no chat.
