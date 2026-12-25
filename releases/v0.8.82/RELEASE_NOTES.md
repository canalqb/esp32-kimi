# Firmware 0.8.82

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Esta release salva automaticamente na Biblioteca (`CanalQb_AI/biblioteca/`) os arquivos criados nas respostas do agente e passa a exibir o nome da sessao sempre com data/hora na frente (`YYYY-MM-DD HH:MM - Nome`), revisando e corrigindo o nome a cada resposta.

## Mudancas

- **Painel (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - `renderRich` agora retorna `arts` com flag `autoLib`; entregas de arquivos (`.fcard`), graficos SVG e code fences com nome explicito sao marcados para a Biblioteca; `tabela_N.csv` e `resposta_N.md` continuam apenas para download manual.
  - `add('bot', ...)` aciona `autoSaveArtifactsToLibrary` por padrao; `openSession` e `renderSharedMsg` usam `{saveToLibrary:false}` para nao reenviar historico/compartilhado.
  - `autoSaveArtifactsToLibrary` sanitiza o nome (basename, extensao garantida), usa `upload_library` com `replace:true` para arquivos pequenos (`<= 7000` bytes) e `init_upload_library` + `PUT` resumable direto do navegador para arquivos grandes, atualizando `libFiles` e a UI da Biblioteca.
  - Relatorios de chamados (`relatorio_chamados_<stamp>.*`) e respostas da analise de rede com IA (`renderRichAuto`) tambem salvam os artefatos na Biblioteca.
  - Nome da sessao com prefixo de data/hora local (`sessionStampPrefix`, `ensureSessionTitleStamp`, `sessionDisplayTitle`, `sessionPrefixFromFilename`); `normSessionTitle` ignora o prefixo; `sessionNamingPromptBlock` instrui revisar o nome a cada resposta e nunca incluir data/hora; `saveTurnToSession` revisa/corrige o nome mesmo apos renomeacao manual e adiciona prefixo em sessoes legadas; `renameSession` preserva/adiciona o prefixo.
- **Backend (`supabase/functions/drive-sessions/index.ts`):**
  - `upload_library` e `init_upload_library` aceitam `replace:true`: procuram arquivo existente por nome em `CanalQb_AI/biblioteca/` e atualizam o mesmo arquivo (`PATCH` media ou `PATCH` resumable), evitando duplicatas; sem `replace`, mantem a criacao de novo arquivo.
  - Helpers `sessionTitlePrefix`, `sessionPrefixFromTitle`, `sessionPrefixFromFilename`, `stripSessionDatePrefix`, `sessionBaseTitle`, `ensureSessionTitleStamp`; `append` (novo), `rename` e importacao Base44 garantem o prefixo `YYYY-MM-DD HH:MM - ` (America/Sao_Paulo) e `sessionFilename` remove o prefixo do slug.
- **Documentacao:** `CHANGELOG.md`, `docs/OPERATIONS.md`, `docs/PLANO.md`, `docs/API.md`, `referencias_solicitacoes.md` e `releases/v0.8.82/`.

## Verificacao

- Testes Node: `test_session_titles.js`, `test_library_autosave_0_8_82.mjs`, `test_file_progress_0_8_80.mjs` e `test_send_file_flow_0_8_80.mjs` — todos OK.
- Teste live Supabase (`drive-sessions`): `upload_library` com `replace:true` atualizou o mesmo arquivo (`versao-1` -> `versao-2`, mesmo id); `append` novo criou sessao com prefixo; `rename` preservou prefixo e aceitou prefixo explicito.
- `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3`; `python ferramentas/security-check.py` sem criticos; OTA `ver=0.8.82` aplicada no dispositivo e HTML live verificado.

## Limitacoes honestas

- O auto-save depende da conta Google Drive conectada no painel; sem Drive conectado os arquivos continuam disponiveis apenas para download/preview na conversa.
- Arquivos acima de 7000 bytes usam upload resumable direto do navegador para o Google Drive; o ESP32 apenas inicia a URL de upload.
- Sessoes antigas sem prefixo recebem data/hora na proxima resposta ou renomeacao; a lista exibe o prefixo derivado do nome do arquivo quando possivel.
