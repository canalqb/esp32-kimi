# Release v0.8.143 — Chamados 100% Funcionais + Edge IDE de Projetos MCP com Aplicar & Sync

Data: 2026-12-31

## Correções e Melhorias

### 1. Chamados 100% Funcionais no Chat Web e `ai-router`
- Removido o bloqueio `!curSharedProjId` em `agent.html` que impedia consultas de chamados quando um projeto compartilhado (`Capivara Digital`) estava aberto.
- Expandido `ticketStatusQueryIntent()` para reconhecer linguagem natural como *"fale sobre os chamados abertos"*, *"fale sobre o chamado 99X000000001"*, *"quais chamados estão abertos"*, *"mostre/liste/resuma os chamados"*, abrindo o chamado diretamente no Edge do prompt com consulta ao portal em 365 dias.
- Adicionado `loadUserTicketsContextForAi()` em `supabase/functions/ai-router/index.ts`, carregando automaticamente os chamados reais de `esp32.ticket_monitors` + `ticket_monitor_events` e `CanalQb_AI/chamados/*.json` do Google Drive sempre que a pergunta mencionar chamados/séries.

### 2. Edge de Projetos MCP (Leitura, Sugestão, Edição, Aplicar e Sincronização)
- Corrigido o corte de `sysPrompt` que descartava `ideBuildAiContext()` (o arquivo aberto no editor do Edge) — agora o conteúdo do arquivo aberto no Edge é enviado com prioridade à IA para responder dúvidas e gerar sugestões exatas.
- Adicionado botão **Aplicar no editor** em cada bloco de código sugerido pela IA no chat (com histórico de 20 níveis de desfazer) + botão rápido **IA** no editor.
- Melhorado `project_file_sync_mcp` em `drive-sessions` para mapear automaticamente os argumentos do `inputSchema` da ferramenta de escrita do MCP de origem.
- Adicionada deduplicação recursiva de arquivos e pastas repetidas na árvore de projetos (`buildRecursiveDriveTree` + `renderProjectTreeDom`), eliminando entradas triplicadas.

## Firmware ESP32-S3
- Versão: `0.8.143`.
