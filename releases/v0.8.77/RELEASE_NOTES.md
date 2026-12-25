# Firmware 0.8.77

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Esta release automatiza a importacao de projetos do Base44 para uma sessao dentro de Projetos no CanalQb (com prompt inteligente no chat e botao no painel), executa a importacao em segundo plano para nao estourar o timeout do ESP32 e adiciona intervalo minimo de 80 segundos entre usos da API da Unsplash para evitar abusos.

## Mudancas

- **Importacao automatica de projeto Base44 (`supabase/functions/drive-sessions/index.ts`, `_shared/mcp.ts`, `_shared/drive.ts`):**
  - Novas acoes: `project_import_base44`, `project_import_status` e `project_context`.
  - Execucao em segundo plano com job em `esp32.import_jobs` (migracao `0024_import_jobs.sql`): retorno rapido `{ok, async:true, job_id, status:"running"}` e polling no painel a cada 2 s (ate 6 min); `sync:true` disponivel para testes.
  - Le apenas ferramentas read-only do MCP Base44 (`list_user_apps`, `get_app_status`, `get_app_preview_url`, `list_branches`, `list_entity_schemas`, `list_directory`, `read_file`).
  - Gera em `CanalQb_AI/projetos/<nome>`: `project.json`, `instrucoes.md`, `readme.md`, `release.md`, `conhecimento/base44_resumo.md`, `base44_estrutura.md`, `base44_entidades.json`, `base44_readme.md`, `base44_manifest.json`, `base44_codigo.json` e os arquivos individuais em `conhecimento/base44/<caminho>`.
  - Cria/atualiza `shared_projects` + `shared_project_members` e cria/reutiliza sessao em `CanalQb_AI/sessoes/` vinculada ao projeto (`project_id`, `project_name`, `project_drive_folder_id`, `source:"base44"`, `base44_app_id`, `base44_app_name`).
  - `previewUrl` sanitizada (sem `_preview_token`; apenas `preview_has_token` booleano).
  - Se houver varios apps sem correspondencia, retorna `code:"escolher_app"` com a lista para escolha.
- **Painel (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Botao **Importar do Base44** em **Projetos** e card `conhecimento/base44/`.
  - Prompt inteligente: reconhece pedidos como "importe o projeto X do base44 para uma sessao dentro de projetos" (`base44ImportIntent`) e executa a importacao em vez de responder texto generico; orienta Configuracoes > MCP se o MCP nao estiver conectado.
  - Polling de `project_import_status`, tratamento de `escolher_app`/erro e abertura da sessao criada.
  - Contexto do projeto (`loadProjectContext`) injetado no prompt do chat (limitado a 3500 caracteres) e restaurado ao abrir sessao/projeto.
- **Unsplash com intervalo minimo de 80 s (`supabase/functions/_shared/image_engine.ts`, `supabase/migrations/0023_provider_rate_limits.sql`):**
  - `claimUnsplashSlot` reserva o horario em `esp32.provider_rate_limits` com `UPDATE` condicional atomico (`last_used_at <= agora - 80 s`), com fallback em memoria do worker; vale para pesquisa e teste.
  - Se outra chamada ocorreu ha menos de 80 s, retorna `intervalo minimo de 80s entre usos da Unsplash; aguarde Xs` sem chamar a API; o catalogo informa o intervalo.
- **Firmware (`firmware/src/main.cpp`, `firmware/platformio.ini`):**
  - `httpsSessionsPostHandler` detecta `action` e usa timeout de 65 s com 1 tentativa para `project_import_base44`.
  - `FW_VERSION` 0.8.77; HTML embutido reconstruido (`agent_html.h`).
- **Correcao:** `project_context` agora busca `conhecimento/base44/base44_resumo.md` (subpasta `base44`), retornando o resumo e o contexto completo.
- **Documentacao:** `docs/API.md`, `docs/IMAGENS.md` e `docs/MCP.md`.

## Verificacao

- Teste ao vivo do fluxo assincrono (sessao temporaria removida ao final): `project_import_base44` respondeu em 3,33 s (`async:true`, `status:"running"`); job concluido em 68,8 s; 184 arquivos lidos/gravados (566.678 bytes, 0 erros), 14 entidades, 21 rotas, 88 componentes; projeto `Capivara Digital` e sessao `Importacao de Projeto Base44 para Sessao CanalQb` vinculados; `project_context` com 9154 caracteres, `has_resumo:true`, `has_token:false`; `list_all` listou projeto e sessao com metadados.
- Teste ao vivo controlado do intervalo Unsplash (token falso temporario e limpeza ao final): 1a chamada passou pelo controle e chegou a Unsplash (HTTP 401 do token falso); 2a chamada em seguida foi bloqueada com `intervalo minimo de 80s entre usos da Unsplash; aguarde 73s`; configuracao da Unsplash restaurada e linha de `provider_rate_limits` removida.
- `node --check` nos arquivos alterados; `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3` concluido; `python ferramentas/security-check.py` sem criticos; OTA `ver=0.8.77` aplicada no dispositivo e HTML live verificado.

## Limitacoes honestas

- O app `Capivara Digital` no Base44 esta com status `error` no build do Base44; a importacao copia o codigo e registra o status, mas nao corrige o app no Base44.
- A importacao leva cerca de 1 a 2 minutos em segundo plano (184 arquivos gravados no Google Drive); o painel acompanha o job por ate 6 minutos.
- A conta atual nao tem token real da Unsplash configurado (fornecedor desabilitado); o bloqueio de 80 s foi validado ao vivo com token falso temporario, mas a pesquisa real na Unsplash nao foi testada.
- O MCP do Base44 continua exigindo o relay OAuth local (`http://127.0.0.1:8787/oauth/callback`) durante a autorizacao, conforme `docs/MCP.md`.
