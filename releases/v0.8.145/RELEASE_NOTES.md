# Release v0.8.145 — Sanitização Completa de Privacidade & Adaptador Genérico `support_portal`

Data: 2026-12-31

## Segurança e Privacidade
- Revisão integral de todos os arquivos rastreados no repositório GitHub para garantir **zero referências hardcoded** a portais particulares, empresas, clientes, unidades, endereços, e-mails, telefones ou séries reais.
- Todos os portais do usuário passam a operar exclusivamente a partir das configurações privadas salvas no Google Drive (`CanalQb_AI/config/`) e no banco privado (`esp32.portal_credentials`).
- Adaptador REST de portais de chamados (`_shared/portal.ts`, `_shared/ticket_monitor.ts`, `portal-credentials`, `whatsapp-webhook`, `agent.html`) refatorado para o modo 100% genérico `support_portal`, derivando origem, host de API, empresas e projetos dinamicamente a partir do cadastro privado do usuário.
- Removidos binários legados (`v0.8.11`–`v0.8.13`) que continham texto embutido sem compressão.

## Firmware ESP32-S3
- Versão: `0.8.145` (web embutida 100% sanitizada e validada).
