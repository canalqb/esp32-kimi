# Inteligência CanalQb — Firmware v0.8.106

## Corrigido
- **MCPs duplicados na sidebar (`Base44` x2, `fal.ai` x2), sessões órfãs e cache `qb_tree`:**
  - `_shared/mcp.ts`: `mcpUrlKey` ordena query params; novos `mcpOriginPathKey`, `mcpBaseId` e `mcpNormName`; `dedupeConfigServers` usa union-find por URL normalizada, ID, `baseId + originPath`, `nome normalizado + originPath` e `baseId`; `saveServer` reutiliza o ID existente para mesma URL ou mesmo `originPath + nome` e retorna HTTP 409 `duplicate_url` em edição conflitante.
  - `agent.html`: novos `mcpDedupeServersWithMap`, `mcpRemapSessions` e `mcpEnsureDeduped`; `loadMcp` remapeia sessões e chama `dedupe_servers` em background se o backend devolver duplicatas; `loadLocalTree` deduplica, remapeia sessões e regrava `qb_tree`; sidebar, modal, menu `/`, ajuda de comandos e execução usam `mcpEnsureDeduped`.
- **Catálogo "Lista de MCPs" sem duplicatas entre diretórios:**
  - **37.802 itens brutos → 35.711 MCPs únicos** (35.164 servers e 547 clientes; 2.091 duplicatas mescladas; 1.867 itens multi-fonte; maior grupo = 4; 0 endpoints duplicados; 0 duplicatas exatas nome+autor).
  - Migração `0030_mcp_catalog_dedupe.sql`: coluna `sources text[]`, índice GIN e `esp32.mcp_catalog_facets()` com `unnest(sources)`; `mcp_catalog_sources` atualizado (`pulsemcp`: 21.311, `mcp.so`: 14.613, `glama`: 1.674).
  - `_shared/mcp_catalog.ts`: retorna `sources` e filtra `source` por `contains('sources', [source])`.
  - Cards exibem todas as fontes mescladas (ex.: `PulseMCP + mcp.so`) e link clicável do repositório (`repo_url`); resumo informa "MCPs únicos (duplicatas entre diretórios mescladas)".

## Backend
- Migração `supabase/migrations/0030_mcp_catalog_dedupe.sql` aplicada; catálogo recarregado com 35.711 linhas; Edge Function `mcp` publicada em produção.

## Verificação
- 12 suítes de teste Node passando (0 falhas), incluindo `test_mcp_catalog_dedupe_0_8_106.mjs` (18/18), `test_mcp_dedupe_0_8_104.mjs` (33/33) e `test_mcp_dedupe_frontend_0_8_104.mjs` (52/52); `build_web.py` OK (ASCII puro, JS validado); `security-check.py` 0 críticos.
- Build PlatformIO `esp32s3`: RAM 33,2%, Flash 92,5%, `firmware.bin` 1.843.392 bytes, sha256 `4c5d1b65ddc2689d6d77cf12bc7063d0020f70d072317c809e821a330ad08713`.
- OTA 0.8.106 aplicada via LAN `192.168.0.15` (`verified: true`) e verificada ao vivo: `fw=0.8.106`, `state=connected`, HTML 71/71 marcadores, `non_ascii_bytes: 0`; `POST /api/mcp list` com 2 servidores (`base44`, `fal_ai`); `POST /api/mcp catalog` com `total=35711`, `facets.by_source`, `q=playwright` mesclado (`pulsemcp`/`glama`/`mcp.so`), filtro `source=glama` (`1674`) e `q=spotify` sem duplicatas exatas.
