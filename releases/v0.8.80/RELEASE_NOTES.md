# Firmware 0.8.80

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Esta release adiciona o gerenciador de progresso e entrega de arquivos no painel. Sempre que o agente cria um arquivo, o chat mostra uma unica linha de andamento que e substituida a cada etapa real (sem acumular mensagens, sem barra ou porcentagem ficticia e sem despejar o conteudo do arquivo). Ao concluir, o indicador e removido e a mensagem final apresenta cards de arquivo com nome, tipo, tamanho e botoes **Baixar** e **Preview** (quando o formato suporta), sem abrir o arquivo automaticamente no chat.

## Mudancas

- **Painel (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Novo servico global `FileProgressManager` com estados `idle`/`starting`/`processing`/`validating`/`completed`/`failed`/`cancelled`, identificador unico por tarefa, atualizacao na mesma linha, prevencao de mensagens duplicadas, botao **Cancelar** (aborta a requisicao via `AbortController`) e historico de metadados em `localStorage` (`qb_file_tasks`, ate 50 tarefas, sem conteudo).
  - Criacao de arquivos (`postDelivery` e pedidos de widget/thumbnail/codigo/script) passa a usar a linha unica de progresso durante streaming, validacao e autocorrecao; o conteudo bruto nao e mais renderizado ao vivo no chat.
  - `renderRich` reconhece os marcadores internos `[[qb_files]]`/`[[qb_validated]]` e renderiza cards `.fcard` com nome, tipo, tamanho, status e botoes **Baixar** e **Preview**; nao usa `<pre>` nem iframe automatico para o arquivo entregue. O conteudo fica disponivel em `_arts` para download e preview sob demanda.
  - Novas funcoes `fileDeliveryNames`, `fileDeliveryText`, `fileCanPreview`, `fileKindLabel`, `fileSizeLabel`, `previewArt` e `voiceSafeReply`. Preview explicito cobre HTML, MD, TXT, JSON, CSV, SVG, XML, YAML e codigo; formatos binarios sem suporte ficam somente com download.
  - `chatStreamRequest`, `docChatComplete` e `docAutoFix` aceitam `signal` e `onStage`; o cancelamento interrompe a espera e atualiza a mesma linha para o estado cancelado. Falhas atualizam a mesma linha, removem o spinner e nao deixam o carregamento ativo.
  - `FileProgressManager.update` ignora atualizacoes apos cancelamento/falha (o estado final nao e sobrescrito) e as atualizacoes de progresso de arquivo nao sofrem o atraso de 140 ms aplicado ao streaming normal.
  - A entrega final e persistida na sessao com marcador + blocos de codigo; ao reabrir a sessao, os cards sao reconstruidos. Voz e notificacao usam apenas o resumo curto, nunca o conteudo do arquivo.
  - `buildClientPrompt` adiciona orientacao curta para arquivos fora do modo Master Rules 9.6 (entregar em bloco de codigo com nome, sem exibir o conteudo fora do bloco).
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.80; HTML embutido reconstruido (`agent_html.h`).
- **Documentacao:** `docs/OPERATIONS.md`, `docs/PLANO.md` (DOC03) e `CHANGELOG.md`.

## Verificacao

- Teste unitario Node (`scratch/test_file_progress_0_8_80.mjs`): 30 verificacoes OK (extracao de nomes, resumo validado/pendencias, preview suportado, cards sem `<pre>`/iframe, codigo normal preservado, `FileProgressManager` start/update sem duplicar/finish/fail/cancel/abort/historico).
- Teste de integracao Node (`scratch/test_send_file_flow_0_8_80.mjs`): 35 verificacoes OK (fluxo `send` sem bolha typing, linha unica atualizada em cada etapa, entrega com marcadores e 3 arquivos, TTS apenas com resumo, persistencia na sessao, falha sem arquivo e cancelamento durante a geracao).
- Teste unitario existente (`scratch/test_doc_format_0_8_79.mjs`): 40 verificacoes OK (Master Rules 9.6, validacao e autocorrecao preservadas).
- `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3` concluido; `python ferramentas/security-check.py` sem criticos; OTA `ver=0.8.80` aplicada no dispositivo e HTML live verificado.

## Limitacoes honestas

- A geracao de formatos binarios (PDF, DOCX, XLSX, PPTX, ZIP) depende do provedor/ferramenta; quando o agente entrega arquivos textuais (HTML, MD, JSON, CSV, TXT, SVG, codigo), os cards oferecem download e preview. Formatos sem preview suportado exibem somente **Baixar**.
- O preview so abre por acao explicita do usuario (botao **Preview** na Tela Dividida), nunca automaticamente.
- O historico em `localStorage` guarda apenas metadados (nome, estado, datas, disponibilidade); o conteudo permanece na sessao/artefato.
- Cancelar aborta a requisicao do cliente; o servidor pode concluir o processamento interrompido sem enviar a resposta.
