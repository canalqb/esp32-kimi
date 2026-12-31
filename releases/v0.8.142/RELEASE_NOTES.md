# Release v0.8.142 — Motor Completo de Grupos WhatsApp + Abas no Edge do Prompt

Data: 2026-12-31

## Novidades

### 1. Motor Completo de Grupos WhatsApp (`0044`, `_shared/whatsapp_groups.ts`, `wa-group-redirect`, `whatsapp-config`, `whatsapp-webhook`)
- Criação ilimitada de grupos com seleção do **telefone autorizado inicial** (mínimo 2 telefones: Agente + participante inicial), nome, descrição, imagem de capa do grupo, tema permitido, regras completas, modo de entrada, limite de membros e limite de strikes.
- **Agente como único administrador** conversando com qualquer participante que chamá-lo.
- **Moderação automática progressiva (3 strikes):** detecta palavrões/ofensas, política, religião e assuntos fora do tema do grupo:
  - 1º Strike: aviso formal com motivo e regra;
  - 2º Strike: último aviso antes do desligamento;
  - 3º Strike: aviso de desligamento por desrespeito às regras + remoção automática via Meta Groups API (`DELETE /{group_id}/participants`).
- **Link Camuflado (`/g/<slug>` e `wa-group-redirect?g=<slug>`):** redireciona automaticamente para o grupo ativo com vaga.
- **Clonagem automática sob demanda:** só cria um novo grupo clone (`#2`, `#3`...) quando o grupo atual atingir o limite de membros, espelhando 100% das configurações do grupo original e readicionando/convidando automaticamente o telefone inicial.
- **Espelhamento contínuo:** editar qualquer campo do grupo original propaga automaticamente para todos os clones.

### 2. Abas no Edge do Prompt (`tmEdge`)
- Barra horizontal de abas `#tmTabs` no topo do painel lateral (`tmEdge`): cada sessão ou chamado clicado abre/ativa uma aba própria, com troca em 1 clique e fechamento individual (`×`).

## Firmware ESP32-S3
- Versão: `0.8.142` (inclui rota `/g/<slug>` em `firmware/src/main.cpp` + UI atualizada em `agent_html.h`).
