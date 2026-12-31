# Release v0.8.137 — URL Amigável por Hash de Sessão (`/<hashdasessao>`)

**Data:** 2026-12-31
**Tag:** `v0.8.137`

## Novidades
- **Barra de endereço sincronizada (`firmware/web/agent.html` → `firmware/src/agent_html.h`):** ao entrar ou criar qualquer sessão, a URL muda automaticamente para `https://esp32.canalqb.com.br/<hashdasessao>` (e volta para `/` ao abrir um novo chat, excluir a sessão ativa ou sair).
- **Deep-link direto no ESP32 (`firmware/src/main.cpp` → `httpsSessionDeepLinkHandler`):** recarregar (`F5`) ou abrir diretamente `https://esp32.canalqb.com.br/<hashdasessao>` retorna a interface principal sem 404 e reabre automaticamente a sessão correspondente após autenticar o Drive.
