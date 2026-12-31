# Release v0.8.139 — Consulta Direta `chamado <serie>` (Guia Chamados + Portal 365 dias + Zebra Empresa B/0000)

**Data:** 2026-12-31
**Tag:** `v0.8.139`
**Firmware:** `0.8.139` (compilado e gravado no ESP32-S3 via `COM3`)

## Correções aplicadas (alinhadas a `leitura/chamados.txt`)
1. **Chat Web (`agent.html` → `agent_html.h`):** ao digitar `chamado 99X000000001` (ou apenas a série/incidente), o agente abre/carrega a guia **Chamados**, localiza o registro pela série, mostra imediatamente todos os dados em tela e consulta o portal em segundo plano no intervalo de **365 dias (1 ano)**.
2. **Portal de Chamados (`ticket_monitor.ts` + `portal-credentials` + `whatsapp-webhook` em produção):** período padrão de **365 dias (1 ano)** em todas as buscas e monitoramentos diários; priorização automática de **`Empresa B (18)` + projeto configurado (`PROJETO_EXEMPLO`)** para Zebra (`99...`, `XX...`, `XZ...`) e **`Empresa A (1)`** para Lexmark/Xerox (`7020...`, `4620...`, `Y...`).
