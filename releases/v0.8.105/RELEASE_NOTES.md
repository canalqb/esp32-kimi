# Inteligência CanalQb — Firmware v0.8.105

## Novidades
- **Nova aba "Lista de MCPs":** catálogo pesquisável e paginado em cards com **37.802 MCPs** (**37.232 servers** e **570 clientes**) coletados dos diretórios públicos (`PulseMCP`: 21.351; `mcp.so`: 14.776; `Glama`: 1.675 amostra). Cada card exibe nome, explicação simples, link oficial, selo **Server** ou **Cliente**, selo **Remoto**/**Cadastrado**, categoria/autor e ações **Abrir**, **Copiar** e **Adicionar**. Fontes que bloqueiam coleta automatizada (`mcpmarket.com` HTTP 429 e `lobehub.com` HTTP 402) são informadas honestamente com links diretos.
- **Configurações → MCP no visual de catálogo/cards:** barra de busca e filtro segmentado (`Todos` / `Server` / `Cliente`), seção **Seus MCPs cadastrados** com cards `.fcard` limpos e ferramentas expansíveis, e seção **MCPs localizados** com prévia e atalho **Mostrar tudo**, usando apenas os padrões CSS nativos do ESP32.
- **Restauração dos nomes visíveis na sidebar e Configurações:** rótulos restaurados ao lado dos ícones Font Awesome (`Chat`, `Chamados`, `Sessões`, `MCP`, `Lista de MCPs`, `Projetos`, `Rede`, `Bluetooth`, `Biblioteca`, `WhatsApp`, `Google Drive`, `Configurações`, `Sair (Google)`, botões internos das branches e os 18 itens do menu de Configurações).
- **Deduplicação defensiva de MCPs:** `renderMcpBranch`, `renderMcp` e `loadLocalTree` garantem remoção imediata de duplicatas inclusive de caches antigos `qb_tree`.

## Backend
- Migração `supabase/migrations/0029_mcp_catalog.sql` (`esp32.mcp_catalog`, `esp32.mcp_catalog_sources`, `esp32.mcp_catalog_facets()`, índices `pg_trgm`).
- Novo `supabase/functions/_shared/mcp_catalog.ts` e ações `catalog` / `catalog_facets` em `supabase/functions/mcp/index.ts`.

## Verificação
- 11 suítes de teste Node passando (0 falhas), `build_web.py` OK (ASCII puro, JS validado), `security-check.py` 0 críticos.
- Build PlatformIO `esp32s3`: RAM 33,2%, Flash 92,4%, `firmware.bin` 1.842.416 bytes.
- OTA 0.8.105 aplicada e verificada ao vivo (`fw=0.8.105`, HTML 63/63 marcadores, `/api/mcp` `catalog` 37.802 itens).
