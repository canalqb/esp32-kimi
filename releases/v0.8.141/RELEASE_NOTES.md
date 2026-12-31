# Release v0.8.141 — Chamados no Edge do Prompt + Varredura Automática de Comentários a cada 1 hora (`pg_cron`)

Data: 2026-12-31

## Novidades

### 1. Abertura de Chamados no Edge do Prompt (sem modal)
- Clicar sobre qualquer chamado na barra lateral (`Chamados → <série - data>`) agora abre os detalhes diretamente no **painel lateral acoplado ao prompt (`tmEdge`)**, fechando qualquer modal em vez de abrir a janela modal `pChamados`.
- A nova função `openTicketInEdge(id)` mescla instantaneamente os dados salvos no Drive/local com o acompanhamento do portal (`ticket_monitors`), exibindo:
  - Nome, status, série, número do incidente, protocolo, contato/telefone, problema, testes/solução, local/endereço, datas de abertura/solução e bloco expandível do script.
  - Botões rápidos: **Lista**, **Copiar script**, **Ver/Ocultar script**, **Anexar imagem**, **Consultar no portal (365d)**, **Renomear** e **Excluir**.
  - Registro de observações funcionando tanto para chamados monitorados no portal quanto para chamados salvos localmente/Drive.

### 2. Varredura Automática de Comentários a cada 1 hora no Servidor (`pg_cron`)
- Migração `supabase/migrations/0043_meta_social_hourly_cron.sql` aplicada em produção:
  - Habilita `pg_cron` e `pg_net` no Supabase.
  - Cria o job `meta_social_hourly_comment_scan` com agendamento `0 * * * *` (execução automática a cada 1 hora, 24/7 no servidor, mesmo sem navegador aberto).
  - Autenticação interna segura por token criptográfico armazenado em `esp32.system_cron_tokens` (sem segredos no repositório).
  - Registra histórico de execuções em `esp32.social_meta_cron_runs` e exibe o status da última varredura automática na aba **Configurações → Facebook, Instagram & Threads**.
- Edge Function `meta-social` publicada em produção com a ação `cron_sync_all`, varrendo todas as contas ativas (Facebook, Instagram e Threads), enviando a resposta detalhada no Messenger/Direct e publicando o aviso no comentário.

## Firmware ESP32-S3
- Versão: `0.8.141` (`firmware.bin`, `bootloader.bin`, `partitions.bin` incluídos nesta pasta).
