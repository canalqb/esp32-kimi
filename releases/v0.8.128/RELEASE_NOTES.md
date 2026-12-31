# Release v0.8.128 — Anexos v2 e Preview Manager (M13)

## Novidades (`firmware/web/agent.html` -> `firmware/src/agent_html.h`)
- **Ctrl+V global inteligente:** colar arquivos/imagens funciona mesmo quando o cursor esta fora da caixa de texto `#q` (sem roubar colagem de outros inputs).
- **Drag-and-drop seguro na pagina inteira:** soltar arquivos fora da caixa nao faz mais o navegador abrir/substituir a aba; imagens soltas sao anexadas automaticamente ao prompt.
- **Atalho `Ctrl+U` no prompt** para abrir o seletor de upload imediatamente.
- **Pre-visualizacao ao clicar no anexo pendente** (`previewPendingImg`) + **deduplicacao** automatica de anexos repetidos.
- Validado por `firmware/scripts/build_web.py` (JS validado).
