# Release v0.8.139 — Consulta Direta `chamado <serie>` (Guia Chamados + Portal 365 dias + Zebra TRSERVICE/6888)

**Data:** 2026-12-31
**Tag:** `v0.8.139`
**Firmware:** `0.8.139` (compilado e gravado no ESP32-S3 via `COM3`)

## Correções aplicadas (alinhadas a `leitura/chamados.txt`)
1. **Chat Web (`agent.html` → `agent_html.h`):** ao digitar `chamado 99n253402347` (ou apenas a série/incidente), o agente abre/carrega a guia **Chamados**, localiza o registro pela série, mostra imediatamente todos os dados em tela e consulta o portal em segundo plano no intervalo de **365 dias (1 ano)**.
2. **Portal TecHub (`ticket_monitor.ts` + `portal-credentials` + `whatsapp-webhook` em produção):** período padrão de **365 dias (1 ano)** em todas as buscas e monitoramentos diários; priorização automática de **`TRSERVICE (18)` + projeto `6888` (`011389002 - MERCADO LIVRE - GARANTIA`)** para Zebra (`99...`, `XX...`, `XZ...`) e **`TECNOSET (1)`** para Lexmark/Xerox (`7020...`, `4620...`, `Y...`).
