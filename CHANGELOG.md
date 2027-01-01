# Changelog — Inteligência CanalQb (ESP32-S3)

Todas as entregas relevantes do firmware, frontend embutido, backend Supabase e agentes locais.

## [0.8.156] — 2027-01-01 (Meta Social: Correção de Autenticação `authDevice` e Criptografia do Page Token na Autodescoberta)
### Corrigido
- **Edge Function `meta-social` (`supabase/functions/meta-social/index.ts`):**
  - Corrigida verificação de autenticação de dispositivo (`if ('error' in auth)` / `auth.device.id` no lugar de `!auth.ok` / `auth.device_id`), que fazia todas as chamadas autenticadas via ESP32 retornarem `401` e impediam abrir/salvar Configurações → Facebook, Instagram & Threads.
  - Corrigida gravação do Page Access Token em `discover_pages`: `encryptWhatsappSecret()` retorna string cifrada direta (não `{ ciphertext, iv }`), garantindo persistência correta de `fb_page_token_enc` / `fb_page_token_iv`.
  - Ajustada assinatura da chamada `log()` no cron horário `cron_sync_all` (`deviceId, level, message, metadata`).
  - Implantado em produção no Supabase e validado ao vivo com descoberta e salvamento reais de Página do Facebook e conta Instagram Business.

## [0.8.155] — 2026-12-31 (Cron Diário da Inteligência de Portais `pg_cron` + Google Maps Ponta a Ponta no ESP32, Chat Web e WhatsApp)
### Adicionado e Corrigido
- **Inteligência Diária de Portais automatizada (`supabase/migrations/0047_portal_daily_intel_cron.sql`, `portal-credentials/index.ts`):**
  - Criado o job `pg_cron` **`portal_daily_intel_daily`** (`0 10 * * *` UTC = **`07:00 BRT` todo dia**) com token interno `portal_daily_intel` e endpoint `cron_daily_portal_intel`.
  - Corrigida chamada ausente `portalSecret()` → `Deno.env.get('PORTAL_CREDENTIALS_KEY')` que impedia a geração de snapshots diários; primeira coleta validada em produção (`HTTP 200`, `4` portais verificados e snapshot gravado em `esp32.portal_daily_snapshots`).
- **Google Maps ponta a ponta no ESP32, Chat Web e WhatsApp (`firmware/src/main.cpp`, `firmware/web/agent.html`, `supabase/functions/_shared/maps.ts`, `maps/index.ts`, `ai-router/index.ts`, `whatsapp-webhook/index.ts`, `fw 0.8.155`):**
  - Adicionado proxy HTTPS `POST /api/maps` no ESP32-S3 (`httpsMapsPostHandler`) e comando direto `/maps <consulta>` no chat (`agent.html`).
  - Integrada detecção automática de locais, endereços, rotas e distâncias (`detectMapsIntent`) no `ai-router` e `whatsapp-webhook`, usando Google Places/Routes quando `GOOGLE_MAPS_API_KEY` estiver configurada e fallback gratuito automático via **Photon (OpenStreetMap) + OSRM** com links diretos do Google Maps.

## [0.8.154] — 2026-12-31 (Mensagens Festivas Aleatórias + Criação e Envio Automático de Imagens Comemorativas no WhatsApp)
### Adicionado
- **Mensagens festivas genuinamente aleatórias (`supabase/functions/_shared/holiday_audio.ts`):**
  - 8 estilos festivos distintos sorteados aleatoriamente via `crypto.getRandomValues` (`FESTIVE_RANDOM_STYLES`, temperatura `1.0`, aberturas e encerramentos variados + 6 variações de fallback para Ano Novo e múltiplas variações por data/feriado estadual), garantindo mensagens únicas e não repetitivas para cada contato.
- **Criação e envio automático de cartões festivos em imagem no WhatsApp (`holiday_audio.ts`, `whatsapp-webhook/index.ts`):**
  - Gera até 2 cartões festivos quadrados (`1:1`) por feriado/região via `_shared/image_engine.ts` (`generateImage` preferindo provedores gratuitos, com fallback automático para pesquisa festiva `searchImages` em Pixabay/Unsplash/Wikimedia) e envia via `sendWhatsAppImage` com legenda personalizada acompanhando o áudio festivo individual.
  - Pré-aquecimento em cache por execução para entregar imagem + áudio a todos os contatos cadastrados com alta velocidade e sem bloquear o áudio caso algum provedor de imagem falhe.

## [0.8.153] — 2026-12-31 (WhatsApp: Separação entre Apagar Mensagens e Apagar Contato + Bloqueio Rigoroso de Números Repetidos)
### Adicionado e Corrigido
- **Separação clara entre apagar mensagens e apagar contato (`supabase/functions/whatsapp-config/index.ts`, `firmware/web/agent.html`, `fw 0.8.153`):**
  - Nova ação dedicada **`clear_chat_messages`** (`fa-broom` / **Apagar mensagens**): apaga exclusivamente `whatsapp_messages` e `whatsapp_sessions` do contato e zera `message_count`, **mantendo o contato intacto** na lista autorizada, na barra lateral, no relatório e no Google Drive.
  - Nova ação dedicada **`delete_contact`** (`fa-user-xmark` / **Apagar contato**): remove explicitamente o contato de `esp32.whatsapp_allowed_numbers` e atualiza o Google Drive (`config_whatsapp.json`), com confirmação específica diferenciando a remoção do contato da limpeza de mensagens.
  - Botões separados e claros aplicados em Configurações → WhatsApp, na barra lateral e nos cartões do Relatório de WhatsApp.
- **Bloqueio rigoroso de números repetidos (`supabase/functions/_shared/whatsapp.ts`, `whatsapp-config/index.ts`, `agent.html`):**
  - `normalizePhone` e `phoneVariants` agora cobrem automaticamente todas as variações brasileiras (com/sem DDI `55` e com/sem o 9º dígito para qualquer prefixo `91–99`), tanto no frontend (`0 ms`) quanto no backend (`HTTP 409`, `duplicate: true`) em `add_number` e `update_number` — nunca sobrescrevendo nem criando contatos duplicados.
- **Disparo comemorativo escalável (`supabase/functions/_shared/holiday_audio.ts`):**
  - Lotes paralelos ampliados (`BATCH_SIZE = 6`, até `15` contatos por invocação com encadeamento automático imediato para listas maiores de 15 contatos), garantindo entrega de 100% dos contatos na virada das `00:00`.

## [0.8.152] — 2026-12-31 (Salvamento Instantâneo em Configurações + Fila Persistente em Segundo Plano para Google Drive)
### Adicionado e Melhorado
- **Salvamento instantâneo (0 ms) + Outbox persistente no `localStorage` (`firmware/web/agent.html`, `firmware/src/agent_html.h`, `fw 0.8.152`):**
  - Qualquer alteração nas abas de **Configurações** (digitação com debounce de 350 ms em `input`, cliques/toggles/selects em `change`, `focusout` e fechamento do modal `closeModal()`) é salva **instantaneamente no dispositivo (0 ms)** com confirmação imediata (`Salvo ✓ · enviando ao Drive...`) e continua sincronizando em segundo plano até a confirmação do Google Drive.
  - Fila persistente (`qb_cfg_sync_outbox_v1` no `localStorage` + `keepalive: true` + retomada automática em `boot()`, `online` e `visibilitychange` + retry exponencial) garante que nenhuma alteração seja perdida mesmo fechando o modal, recarregando a página ou em oscilações momentâneas de rede (tokens/segredos de envio único não são gravados no `localStorage`).
  - Cobertura ampliada para **todas as abas de Configurações**: Geral, Aparência, Notificações, Voz, Inteligência Vocal (`config_voz.json`), Intenções/UIUE, Personalização, Chamados, Teclado, Chats, Dados, Tokens, WhatsApp (`config_whatsapp.json`), Facebook/Instagram/Threads (`config_meta_social.json`) e Cloudflare/AdSense (`config_cloudflare.json`).
  - Novo indicador flutuante discreto (`#cfgBgSyncPill`) no canto inferior direito acompanha o término do salvamento no Google Drive mesmo após fechar o modal de Configurações.

## [0.8.151] — 2026-12-31 (Identificação Automática de DDI e DDD + Feriados Estaduais das 27 UFs + Mensagens de Áudio Festivas no Tema de WhatsApp)
### Adicionado e Melhorado
- **Identificação automática de DDI, DDD, UF e fuso horário local (`supabase/functions/_shared/phone_region.ts`):**
  - Mapeia automaticamente todos os **67 DDDs oficiais do Brasil (11–99)** para as **27 UFs** (estado, região, fuso horário local `UTC-3`/`UTC-4`/`UTC-5`) e os principais **DDIs internacionais** (`+351`, `+1`, `+54`, `+34`, `+39`, `+33`, `+44`, `+49`, `+81`, `+244`, `+258`, etc.).
  - Calendário completo com **feriados nacionais + 45 feriados estaduais oficiais** cobrindo todas as 27 UFs brasileiras (ex.: SP 09/07 Revolução Constitucionalista, RJ 23/04 São Jorge, BA 02/07 Independência da Bahia + 24/06 São João, RS 20/09 Revolução Farroupilha, PE 06/03 Data Magna, CE 19/03 e 25/03, MG 21/04 e 15/08, ES Nossa Senhora da Penha, PR 19/12, SC 11/08 e 25/11, entre outros).
- **Tema de Áudio Festivo para WhatsApp (`supabase/functions/_shared/voice/festive_audio.ts`, `voice_orchestrator.ts`, `tts/index.ts`, `holiday_audio.ts`):**
  - Síntese de vinheta musical festiva de abertura e encerramento suave em PCM 24 kHz (motivos distintos para `ano_novo`, `natal`, `estadual`, `junino`, `carnaval`, `pascoa` e `celebracao`) mixada à voz masculina emocional antes da codificação OGG/Opus.
  - Pesquisa automática de referências de mensagens de áudio festivas para WhatsApp (`searchFestiveWhatsappAudioInspiration`), processamento paralelo em lotes de 4 contatos no `pg_cron` (9 contatos processados em 35,8 s) e colunas regionais (`ddi`, `ddd`, `region_uf`, `region_label`, `holiday_scope`, `festive_theme`) via migração `0046_whatsapp_holiday_regional_ddi_ddd.sql`.
- **Consciência regional permanente no WhatsApp (`supabase/functions/whatsapp-webhook/index.ts`, `whatsapp-config/index.ts`):**
  - Identifica o DDI/DDD/UF do usuário em todas as conversas do WhatsApp, comemora automaticamente feriados estaduais/nacionais da região dele e entrega áudio festivo quando solicitado.

## [0.8.150] — 2026-12-31 (Mensagens de Áudio Individuais em Datas Comemorativas no WhatsApp com Voz Masculina Emocional + Agendamento `pg_cron`)
### Adicionado
- **Motor automático de áudio comemorativo (`supabase/functions/_shared/holiday_audio.ts`, `supabase/functions/whatsapp-config/index.ts`, `supabase/migrations/0045_whatsapp_holiday_audio_cron.sql`):**
  - Dispara automaticamente via `pg_cron` (`whatsapp_holiday_audio_hourly`, `0 * * * *`) em **01/01 às 00:00 BRT (Ano Novo)**, **25/12 às 00:00 BRT (Natal)** e demais datas comemorativas do calendário brasileiro (fixas e móveis, como Páscoa, Dia das Mães e Dia dos Pais).
  - Gera uma mensagem **única e individual** para cada contato ativo em `esp32.whatsapp_allowed_numbers`, sintetiza áudio nativo **OGG/Opus** com emoção usando a **voz masculina configurada** (`reply_voice`, padrão `Puck`) e garante entrega única por contato/data/ano (`esp32.whatsapp_holiday_deliveries`).

## [0.8.149] — 2026-12-31 (Mobilidade Multi-Wi-Fi até 16 Localidades na NVS + Revelar Senha com Ícone do Olho `fas fa-eye` e Scan de Redes Próximas)
### Adicionado e Melhorado
- **Mobilidade Multi-Wi-Fi na NVS (`firmware/src/wifi_store.h`, `firmware/src/main.cpp`):**
  - Capacidade ampliada de 7 para **16 redes Wi-Fi salvas na NVS** (1 principal + até 15 adicionais), priorizando automaticamente apenas as redes salvas visíveis na localidade atual pelo melhor RSSI.
  - `GET /api/wifi/profiles` ampliado com `?scan=1` (redes 2.4 GHz próximas ordenadas por RSSI) e `?reveal=1` (revelação sob demanda restrita ao administrador validado; omitida por padrão).
- **Ícone do Olho (`fas fa-eye` / `fas fa-eye-slash`) com CSS dedicado (`firmware/web/agent.html`, `firmware/src/portal_html.h`):**
  - Refinamento de CSS `.sec-wrap` / `.sec-eye` / `.sec-eye.on` / `.wp-pass-pill` / `.wp-pass-eye` em todos os campos de senha e na lista de redes Wi-Fi salvas (com botão **Buscar próximas** e chips clicáveis de SSID).
  - Adicionado botão de revelar/ocultar senha com ícone de olho também no portal AP offline (`portal_html.h`).

## [0.8.148] — 2026-12-31 (Correção do Link Camuflado `/g/<slug>` de Grupos WhatsApp: Redirecionamento 302 Direto sem HTML Cru)
### Corrigido
- **Link camuflado de grupos WhatsApp (`supabase/functions/wa-group-redirect/index.ts`, publicado em produção):**
  - Corrigida a exibição de HTML bruto (`<!doctype html>...`) causada pela reescrita de `text/html` → `text/plain` do Supabase Edge Functions quando o grupo ainda não possui link `chat.whatsapp.com` (erro Meta `#131215`).
  - Agora `/g/<slug>` sempre redireciona via **`302 Found`**: direto para `https://chat.whatsapp.com/...` quando preenchido (com failover automático para clones) ou direto para `https://wa.me/<numero_business>?text=Quero%20entrar%20no%20grupo%20<NOME>`, abrindo o WhatsApp automaticamente.

## [0.8.147] — 2026-12-31 (Descrição Multimodal Real de Vídeos do Facebook, Instagram, TikTok & YouTube no Chat e WhatsApp + Padrões Multiagente 3-Camadas no Harness2)
### Adicionado e Corrigido
- **Análise real de vídeos do Facebook, Instagram, TikTok, YouTube e `.mp4` (`supabase/functions/_shared/video_describe.ts`, `ai-router/index.ts`, `whatsapp-webhook/index.ts`):**
  - Dispara automaticamente no Chat Web e no WhatsApp mesmo quando o usuário envia apenas o link (ex.: `facebook.com/share/v/...`, `/reel/...`, `fb.watch/...`, `instagram.com/reel/...`, `tiktok.com/...`, `youtube.com/...`).
  - Extrai o MP4 nativo (priorizando SD), envia pela **Gemini Files API**, assiste e transcreve o vídeo completo com `gemini-2.5-flash` (`thinkingBudget: 0` + streaming SSE com keepalive imediato) e remove o arquivo temporário ao final; inclui fallback multimodal com capa (`og:image`) + legenda (`og:title`/`og:description`) quando o vídeo exigir login.
- **Padrões Multiagente 3-Camadas (`supabase/functions/_shared/harness2.ts`):**
  - Adicionada diretriz de separação *Planner puro / Especialistas com contexto isolado / Roteamento em camadas (modelo leve vs. forte)* e helper `selectTieredModelHint()`.

## [0.8.146] — 2026-12-31 (Multi-Wi-Fi na NVS com Failover Automático e Reenvio DHCP + Plugin NotebookLM Ativar/Desativar com Descrição de Vídeos no Chat e WhatsApp)
### Adicionado e Corrigido
- **Multi-Wi-Fi na NVS + Failover Automático + Diagnóstico L2/DHCP (`firmware/src/wifi_store.h`, `firmware/src/main.cpp`, `firmware/web/agent.html`):**
  - Suporte a até 7 perfis Wi-Fi salvos exclusivamente na NVS local do ESP32 (1 principal + até 6 redes de backup), sem credenciais no código-fonte.
  - Compatibilidade 2.4 GHz (`WIFI_BW20`, `WIFI_AUTH_WPA_PSK`, `WIFI_ALL_CHANNEL_SCAN`, `WIFI_CONNECT_AP_BY_SIGNAL`, `WIFI_PS_NONE`), scan prévio para selecionar o melhor RSSI, reenvio automático de `DHCP DISCOVER` aos 4,5 s após associação L2 sem IP e failover automático entre redes salvas (12 s sem L2 / 16 s sem DHCP).
  - Novo endpoint administrativo `GET/POST /api/wifi/profiles` e card **Redes Wi-Fi salvas no ESP32 (failover automático)** em **Configurações → Rede, diagnóstico e sobre**.
- **Plugin NotebookLM (Ativar / Desativar) + Descrição de Vídeos (`firmware/web/agent.html`, `supabase/functions/_shared/video_describe.ts`, `ai-router/index.ts`, `whatsapp-webhook/index.ts`):**
  - Novo card **Plugins do Agente → NotebookLM (Google — Descrição de Vídeos & Cadernos)** em **Configurações → MCP** com chave liga/desliga real que cria/conecta ou pausa o servidor MCP oficial (`https://notebook.googleapis.com/mcp`) via OAuth Google Drive.
  - Novo motor unificado `_shared/video_describe.ts` (Chat Web + WhatsApp) que respeita o estado Ativado/Desativado do plugin, aciona o MCP NotebookLM quando disponível e utiliza análise multimodal de vídeo via Gemini (`gemini-2.5-flash` com `fileData`) para descrever cenas, falas, textos na tela e marcações de tempo (`MM:SS`).

## [0.8.145] — 2026-12-31 (Sanitização completa de privacidade no repositório GitHub: remoção total de referências a portais, clientes e dados particulares + adaptador genérico `support_portal`)
### Segurança e Privacidade
- **Remoção completa de referências particulares no repositório público:** revisados todos os arquivos rastreados no Git (`supabase/functions/`, `firmware/web/agent.html`, `firmware/src/agent_html.h`, `core/`, `portal_engine/`, `docs/`, `site/`, `PROJETO.md`, `referencias_solicitacoes.md`, `CHANGELOG.md` e `releases/`) removendo todas as referências hardcoded a portais privados, clientes, unidades logísticas, endereços, e-mails, telefones e números de série reais (incluindo os binários legados `v0.8.11`–`v0.8.13`).
- **Adaptador 100% genérico orientado à configuração privada (`support_portal`):** `supabase/functions/_shared/portal.ts`, `ticket_monitor.ts`, `portal_daily_intel.ts`, `portal_persistent.ts`, `portal-credentials/index.ts`, `whatsapp-webhook/index.ts`, `ai-router/index.ts` e `firmware/web/agent.html` agora derivam dinamicamente origem e endpoints da URL privada cadastrada pelo usuário no banco/Google Drive (sem URLs, empresas ou projetos fixos no GitHub).
- **Verificação automatizada:** `git grep` com 0 ocorrências em todo o repositório, 9/9 testes `core/tests` OK e `build_web.py` validado.

## [0.8.144] — 2026-12-31 (Auditoria geral de estabilidade: correção crítica em `meta-social`, `meta-social-webhook` e OAuth NotebookLM em `_shared/mcp.ts`)
### Corrigido
- **Meta Social (`supabase/functions/meta-social/index.ts` e `supabase/functions/meta-social-webhook/index.ts`, publicados em produção):**
  - Corrigida leitura de autenticação do Google Drive (`getDriveAuth` retorna `{ conn, access, clientId, deviceId } | null`, não `drv.ok`/`drv.account_email`), eliminando erro 401 que travava a tela em *"Carregando configuração Meta Social..."* com Callback URL e Verify Token vazios.
  - Corrigida cifragem e decifragem de tokens (`encryptWhatsappSecret` retorna string `v1:...` e `decryptWhatsappSecret` aceita 1 argumento; removida referência à coluna inexistente `access_token_iv` em `esp32.whatsapp_config`).
  - Configuração inicial de `esp32.social_meta_config` salva e ativada em produção com `verify_token` gerado, `reuse_whatsapp_token = true` e ciclo horário de 60 min (`pg_cron`).
- **NotebookLM MCP OAuth (`supabase/functions/_shared/mcp.ts` + Edge Function `mcp` publicada em produção):**
  - Corrigida propriedade `drv.access_token` → `drv.access` na injeção automática do cabeçalho `Authorization: Bearer <TOKEN>` para `https://notebook.googleapis.com/mcp`.
- **Auditoria geral das 15 Edge Functions em produção:** 15/15 validadas sem erros de boot (`ZERO HTTP 503/500`).

## [0.8.143] — 2026-12-31 (Chamados 100% funcionais mesmo com projeto aberto + Injeção real de chamados no `ai-router` + Edge IDE MCP sem descarte de contexto + Botão "Aplicar no editor" + Deduplicação da árvore de projetos)
### Corrigido e Adicionado
- **Consulta de chamados no Chat Web e `ai-router` (`firmware/web/agent.html` + `supabase/functions/ai-router/index.ts`):**
  - Removido bloqueio `!curSharedProjId` que impedia consultar chamados quando um projeto compartilhado (como `Capivara Digital`) estava ativo.
  - Ampliado `ticketStatusQueryIntent()` para reconhecer perguntas naturais como *"fale sobre os chamados abertos"*, *"fale sobre o chamado 99X000000001"*, *"quais chamados estão abertos"*, *"mostre/liste/resuma os chamados"*, abrindo o chamado diretamente no Edge do prompt (`openTicketInEdge`) e atualizando pelo portal em 365 dias.
  - Nova função `loadUserTicketsContextForAi()` em `ai-router/index.ts` que carrega automaticamente `esp32.ticket_monitors` + `ticket_monitor_events` e `CanalQb_AI/chamados/*.json` no Google Drive sempre que a pergunta mencionar chamados/séries, eliminando respostas falsas de *"base de dados indisponível"*.
- **Edge de Projetos MCP + Sincronização + Deduplicação (`firmware/web/agent.html` + `supabase/functions/drive-sessions/index.ts`):**
  - Corrigido o truncamento de `sysPrompt` que descartava `ideBuildAiContext()` (o arquivo aberto no editor do Edge) quando o prompt ultrapassava o orçamento de bytes — agora o conteúdo do arquivo aberto no Edge é preservado com prioridade para a IA responder dúvidas e sugerir correções reais.
  - Adicionado botão **Aplicar no editor** (`ideApplyArt`) em todos os blocos de código sugeridos pela IA no chat (com histórico Undo de 20 passos) + botão rápido **IA** na barra do editor para iniciar análise do arquivo aberto.
  - Ampliado `project_file_sync_mcp` em `drive-sessions` para detectar ferramentas de escrita MCP pelo nome/descrição e mapear parâmetros dinamicamente a partir do `inputSchema` da tool do MCP de origem.
  - Deduplicação recursiva de arquivos e pastas com mesmo nome em `buildRecursiveDriveTree` e `renderProjectTreeDom` (eliminando arquivos triplicados na árvore de projetos como `Capivara Digital`).

## [0.8.142] — 2026-12-31 (Motor Completo de Grupos WhatsApp: Link Camuflado + Clonagem Automática por Lotação + Moderação 3 Strikes + Abas no Edge do Prompt)
### Adicionado
- **Motor Completo de Grupos WhatsApp (`0044_whatsapp_groups_engine.sql` aplicada em produção, `_shared/whatsapp_groups.ts`, `wa-group-redirect`, `whatsapp-config`, `whatsapp-webhook` publicados em produção):**
  - Criação livre de quantos grupos o administrador precisar, com seleção de **telefone autorizado inicial** (mínimo 2 telefones: Agente + participante inicial), nome, descrição, imagem de capa do grupo, tema permitido, regras completas, modo de aprovação, limite de participantes, limite de strikes e permissões (agente como único administrador).
  - **Link Camuflado (`/g/<slug>` no ESP32 + `wa-group-redirect?g=<slug>` na nuvem):** redireciona automaticamente para o grupo ativo com vaga e **clona automaticamente** somente quando o grupo atingir `max_members`, espelhando 100% das configurações do grupo original e readicionando/convidando automaticamente o telefone inicial.
  - **Moderação automática de 3 strikes no `whatsapp-webhook`:** avalia palavrões/ofensas, política, religião e assuntos fora do tema do grupo (1º strike: aviso → 2º strike: último aviso → 3º strike: aviso de desligamento + remoção via Meta Groups API `DELETE /{group_id}/participants`) enquanto o agente conversa livremente com qualquer membro que chamá-lo.
  - Tratamento completo do erro de elegibilidade `#131215` da Meta: salva o grupo com link camuflado e regras, aceita link externo `chat.whatsapp.com` opcional e permite sincronizar com a Meta em 1 clique assim que o número for liberado.
- **Abas no Edge do Prompt (`firmware/web/agent.html` → `firmware/src/agent_html.h`):** nova barra `#tmTabs` no topo do painel lateral (`tmEdge`) que cria/ativa automaticamente uma aba para cada **Sessão** ou **Chamado** clicado, com alternância instantânea e fechamento individual (`×`).
- **Rota `/g/<slug>` no Firmware (`firmware/src/main.cpp`):** redirecionamento HTTP `302` direto de `https://esp32.canalqb.com.br/g/<slug>` para `wa-group-redirect`.

## [0.8.141] — 2026-12-31 (Chamados abrindo no Edge do Prompt sem modal + Varredura automática de comentários a cada 1 hora via `pg_cron`)
### Adicionado
- **Abertura de Chamados no Edge do Prompt (`firmware/web/agent.html` → `firmware/src/agent_html.h`):**
  - Clicar em qualquer chamado na barra lateral (`<div class="sit">`) agora abre diretamente o chamado no **edge lateral acoplado ao prompt (`tmEdge`)**, fechando qualquer modal em vez de abrir `pChamados`.
  - Nova função `openTicketInEdge(id)` exibe instantaneamente todos os campos do chamado salvo (título, série, incidente, protocolo, contato/telefone, problema, testes/solução, local/endereço, data de abertura/solução e script expandível) mesclados com o monitoramento do portal (`tmState.monitors`), com botões rápidos (**Lista**, **Copiar script**, **Ver/Ocultar script**, **Anexar imagem**, **Consultar no portal 365d**, **Renomear**, **Excluir**) e suporte a observações locais salvas no Drive mesmo antes de existir monitor no portal.
- **Varredura Automática de Comentários a cada 1 hora no Servidor (`0043_meta_social_hourly_cron.sql`, `supabase/functions/meta-social/index.ts`, publicado em produção):**
  - Habilitadas extensões `pg_cron` e `pg_net` no Supabase, agendando o job `meta_social_hourly_comment_scan` (`0 * * * *`) que executa automaticamente a cada 1 hora no servidor, mesmo sem navegador aberto.
  - Autenticação interna segura via tabela `esp32.system_cron_tokens` (sem segredos no repositório), ação `cron_sync_all` em `meta-social` escaneando todas as contas ativas (Facebook, Instagram e Threads) com resposta pública + envio no Messenger/Direct, e auditoria completa em `esp32.social_meta_cron_runs` exibida em **Configurações → Redes Sociais**.

## [0.8.140] — 2026-12-31 (Inteligência Diária de Acesso aos Portais: coleta automática 1x/dia, snapshots SHA-256 + diff e briefing automático no Chat Web e WhatsApp)
### Adicionado
- **Inteligência Diária de Portais (`0042_portal_daily_intelligence.sql` aplicada `HTTP 201`, `_shared/portal_daily_intel.ts`, `portal-credentials`, `ai-router` e `whatsapp-webhook` publicados `HTTP 200`):**
  - Coleta automática 1x/dia (`America/Sao_Paulo`) de todos os portais ativos com estratégia inteligente por tipo: **Portal de Chamados/Portal Corporativo** (vigilância 365 dias + fila de chamados + prioridade `Empresa B 18`/projeto configurado), **Nextcloud/WebDAV** (mudanças em arquivos/pastas) e **Portais Web / Webmail** (reutilização de sessão + rotas aprendidas + detecção de desafio OTP/CAPTCHA).
  - Grava snapshots diários em `esp32.portal_daily_snapshots` com hash `SHA-256`, resumo limpo e `diff_summary` comparando com o dia anterior, além de backoff automático após 3 falhas consecutivas de login (evitando bloqueio de conta).
  - Injeta automaticamente o briefing diário atualizado dos portais no contexto do **Chat Web (`ai-router`)** e do **WhatsApp (`whatsapp-webhook`)**.
- **Interface & Firmware `0.8.140` (`agent.html` → `agent_html.h`):** novo card **Inteligência Diária de Portais** em **Configurações → Portais** com botão **Sincronizar agora**, disparo automático silencioso 1x/dia e comandos no Chat (*"resumo diário dos portais"*, *"atualizar portais agora"*).

## [0.8.139] — 2026-12-31 (Consulta direta `chamado <serie>` entrando na guia Chamados + período obrigatório 365 dias + prioridade Empresa B/0000 para Zebra)
### Corrigido
- **Consulta direta por série/incidente no Chat Web (`firmware/web/agent.html` → `firmware/src/agent_html.h`):** comandos como `chamado 99X000000001`, `serie 99X000000001` ou a própria série válida da impressora agora entram automaticamente na guia **Chamados** (forçando recarga de `loadTickets()` + `tmLoadList(true)`), exibem todos os dados da tela e consultam o portal com período padrão de **365 dias (1 ano)** conforme `leitura/chamados.txt` (sem oferecer abrir um novo chamado por engano).
- **Busca no portal de chamados (`supabase/functions/_shared/ticket_monitor.ts` e `portal-credentials/index.ts`, publicados em produção):** período padrão alterado de 30 para **365 dias (1 ano)**; priorização automática de **`Empresa B (18)` + projeto configurado (`PROJETO_EXEMPLO`)** para séries Zebra (`99...`, `XX...`, `XZ...`) e **`Empresa A (1)`** para Lexmark/Xerox (`7020...`, `4620...`, `Y...`), ampliando a varredura de projetos de 8 para 16; corrigido HTML duplicado no seletor `#tmDays`.

## [0.8.138] — 2026-12-31 (Meta Social: ciclo horário de 1h + resposta no comentário avisando envio no Messenger/Direct + suporte a Threads + Firmware `0.8.138` compilado e gravado)
### Adicionado
- **Ciclo horário (60 min) + Messenger/Direct Private Replies + Threads (`0041_meta_social_threads_dm_hourly.sql` aplicada `HTTP 201`, `_shared/meta_social.ts`, `meta-social` e `meta-social-webhook` publicados `HTTP 200`):**
  - Novos comentários recebidos via webhook ou varredura são enfileirados e processados a cada **1 hora** (`monitor_interval_min = 60`, com gatilho `?cron=hourly` e ciclo automático).
  - Para cada comentário (Facebook / Instagram), a IA gera a resposta completa e envia via **Meta Private Replies API** (`POST /{page_id}/messages` no Messenger e `POST /{ig_id}/messages` no Instagram Direct usando `recipient: { comment_id }`), e em seguida posta no comentário público o aviso informando ao usuário que uma mensagem foi enviada no Messenger/Direct (com fallback para resposta pública quando a rede/permissão não permite DM).
  - Suporte completo à **Threads Graph API (`graph.threads.net/v1.0`)** para publicação, leitura de comentários/respostas e resposta automática em posts do Threads.
- **Firmware `0.8.138` (`firmware/web/agent.html` → `firmware/src/agent_html.h`, `firmware/src/main.cpp`):** inclui URL amigável `/<hashdasessao>` com deep-link direto, consulta inteligente de chamados com botões internos + portal em segundo plano, e aba **FB, IG & Threads** com rota `/api/meta-social`.

## [0.8.137] — 2026-12-31 (URL amigável por hash de sessão `/<hashdasessao>` com deep-link direto no ESP32)
### Adicionado
- **URL da sessão na barra do navegador (`firmware/web/agent.html` → `firmware/src/agent_html.h`):** ao abrir ou criar qualquer sessão de conversa, a barra de endereços passa a exibir `https://esp32.canalqb.com.br/<hashdasessao>` via `syncSessionUrl(curSessId)` (`history.replaceState`), voltando automaticamente para `/` ao iniciar um novo chat, excluir a sessão ativa ou sair.
- **Deep-link direto no servidor HTTPS do ESP32 (`firmware/src/main.cpp` → `httpsSessionDeepLinkHandler`):** ativado `httpd_uri_match_wildcard` + rota fallback `GET /*` que serve `agent_html.h` para hashes válidos de sessão (`8–128` chars `[A-Za-z0-9_-]`) sem interferir em `/api/*` ou páginas estáticas/legais — permitindo recarregar (`F5`) ou colar o link `https://esp32.canalqb.com.br/<hashdasessao>` diretamente para reabrir aquela sessão.

## [0.8.136] — 2026-12-31 (Consulta inteligente de chamados no Chat Web com botões internos + Integração Facebook & Instagram Meta Graph API com monitoramento/resposta automática de comentários)
### Adicionado
- **Consulta inteligente de status de chamados no Chat Web (`firmware/web/agent.html` → `firmware/src/agent_html.h`):**
  - Ao perguntar sobre status, andamento ou atualização de chamado, o chat não pergunta mais se deseja abrir um novo chamado: identifica todas as sessões de chamados salvas (Drive + `ticket_monitors`) e exibe **botões clicáveis internos** para escolher o chamado específico (aceitando também número ou série digitados).
  - Ao clicar no chamado ou informar série/incidente/protocolo/unidade, entra na sessão do chamado, mostra imediatamente todos os dados em tela (status, série + modelo, incidente, protocolo, problema, testes/solução, local, data) e **consulta o portal corporativo em segundo plano** (`monitor_search`), exibindo as atualizações em tempo real no próprio card do chat.
- **Integração Meta Graph API — Facebook Pages & Instagram Business (`0040_meta_social_fb_ig.sql` aplicada `HTTP 201`, `_shared/meta_social.ts`, Edge Functions `meta-social` e `meta-social-webhook` em produção `HTTP 200`, proxy `/api/meta-social` em `firmware/src/main.cpp` e aba Configurações → Facebook & Instagram em `agent.html`):**
  - Reaproveita opcionalmente o Access Token Meta já cadastrado no WhatsApp ou usa token dedicado cifrado (AES-256-GCM).
  - Descoberta automática de Páginas do Facebook e contas Instagram Business (`/me/accounts`).
  - Publicação real em Páginas do Facebook (`/{page_id}/feed` ou `/photos`) e Instagram Business (`/{ig_id}/media` + `/media_publish`), via aba Configurações ou comandos naturais no Chat (*"publicar no facebook ..."*, *"poste no instagram ..."*).
  - Monitoramento de comentários de cada postagem do Facebook e Instagram (via webhook em tempo real `meta-social-webhook` e varredura `sync_comments`) + resposta automática ou manual com IA protegida por *Evidence Boundary* (Harness²).

## [0.8.135] — 2026-12-30 (Botão "Criar grupo oficial na Meta" em Configurações → WhatsApp + ação `create_group` em produção)
### Adicionado
- **Criação de grupos oficiais pela Meta WhatsApp Cloud Groups API (`supabase/functions/_shared/whatsapp.ts` → `createWhatsAppOfficialGroup`, `supabase/functions/whatsapp-config/index.ts` → `action: 'create_group'`, publicado em produção):** cria grupos oficiais via `POST /{phone_number_id}/groups` (`subject`, `description`, `join_approval_mode`), consulta automaticamente `GET /{group_id}/invite_link` e salva o grupo + link oficial em `esp32.whatsapp_group_links` com status `created`.
- **Interface em Configurações → WhatsApp (`firmware/web/agent.html` → `firmware/src/agent_html.h`):** novo bloco **Criar grupo oficial na Meta** com campos de nome (`subject`), descrição, modo de aprovação (`auto_approve` / `approval_required`), botão **Criar grupo** e botão de copiar link oficial na lista.

## [0.8.134] — 2026-12-30 (Hotfix WhatsApp: `whatsapp-webhook` HTTP 200 + `delete_chat` preserva números autorizados + atualização imediata da sidebar)
### Corrigido
- **`whatsapp-webhook` HTTP 503 (`BOOT_ERROR`) resolvido em produção (`supabase/functions/_shared/web_search.ts`):** restaurada a exportação `detectWebOrPriceSearchIntent` (e compatibilidade dual de `searchWebKeyless(query, limitOrOpts)` para `ai-router` e `whatsapp-webhook`). Verificado ao vivo: `whatsapp-webhook`, `whatsapp-config` e `ai-router` respondendo **HTTP 200**.
- **Exclusão de conversas não remove mais números autorizados (`supabase/functions/whatsapp-config/index.ts`):** alterado `delete_chat` para só remover de `whatsapp_allowed_numbers` quando `remove_number === true` explicitamente (antes apagava o próprio número autorizado ao excluir a conversa na lixeira da sidebar). Restaurado `5511999990000` (`Usuario Administrador`) em produção.
- **Remoção imediata na sidebar (`firmware/web/agent.html` → `firmware/src/agent_html.h`):** `deleteWhatsappChat` e `deleteWhatsappSession` agora atualizam `waReport.chat_report`, `waNumbers`, `waLogs` e redesenham a sidebar imediatamente antes de forçar `loadWhatsReport(true)`.

## [0.8.133] — 2026-12-30 (Harness² Fase 2: Evidence Boundary, Deliverable Shape, Ledger, Validator 3-Regras, Selection KEEP_BASE e Tool-Loop Middleware)
### Adicionado
- **Harness² Fase 2 (`google-research/harness2`):**
  - `core/harness/ledger.py` (`ExecutionLedger`, `BudgetError`): contabilidade de rollouts, sessões, tokens e bloqueio de estágios duplicados/loops de ferramentas.
  - `core/harness/validator.py` (`validate_harness_proposal`): validação pre-flight em 3 regras (gatilhos de skills, bloqueio de `{{`/`{%` em texto always-on, scripts existentes e limite de orçamento always-on).
  - `core/harness/selection.py` (`assign_anonymous_ids`, `select_best_candidate`): seleção anonimizada com shuffle determinístico SHA-1 e `KEEP_BASE` quando não há ganho real.
  - `core/harness/middleware.py` (`ToolLoopMiddleware`): hooks no tool loop para compactar saídas gigantes, anexar dicas de recuperação (`401`, `429`, `timeout`, Meta Groups) e bloquear loops repetitivos.
  - `supabase/functions/_shared/harness2.ts` (publicado em produção em `ai-router` e `whatsapp-webhook`): adicionados `Evidence Boundary` (defesa contra prompt-injection em portais/web/PDFs), `Deliverable Shape Preservation`, novos domínios (`portals_auth`, `documents_media`) e `applyToolLoopMiddleware()`.
- **Testes:** `core/tests/test_harness2.py` expandido — **9/9 testes** em `core/tests` passando.
- **Documentação:** atualizados `docs/HARNESS2_ABSORCAO.md` e `referencias/CONSOLIDADO_PROJETO.md`.

## [0.8.132] — 2026-12-30 (Migração `0039` GRANT `esp32` + mensagem clara Meta Groups API em `whatsapp-config`)
### Corrigido
- **Permissões `service_role` no schema `esp32` (`supabase/migrations/0039_grant_esp32_service_role.sql` aplicada em produção — `HTTP 201`):** concedido `GRANT ALL` em todas as tabelas e sequências do schema `esp32` (`whatsapp_group_links`, `maps_usage`, `agent_memory` e futuras tabelas via `ALTER DEFAULT PRIVILEGES`) + `NOTIFY pgrst, 'reload schema'`, corrigindo a lista vazia `"Nenhum link de grupo cadastrado ainda."` após salvar um link.
- **Mensagem explicativa da Meta Groups API (`supabase/functions/_shared/whatsapp.ts`, `whatsapp-config` publicado em produção):** traduzido o retorno `missing : 'subject'` da Graph API explicando claramente que a Meta Cloud API oficial não permite entrar em grupos externos via `chat.whatsapp.com` (apenas criar grupos próprios do número Business e gerar convite).

## [0.8.131] — 2026-12-30 (Firmware ESP32-S3: streaming até 1 MB em `/api/whatsapp` para upload de imagem de perfil)
### Corrigido
- **Upload de imagem de perfil do WhatsApp (`firmware/src/main.cpp` → `httpsWhatsappPostHandler`):** payloads maiores que 4 KB (como imagens JPEG/PNG em base64 enviadas pelo botão **Escolher arquivo → Aplicar imagem**) antes falhavam com `Erro: corpo invalido` por excederem `sbProxyBuf[4096]`. Agora payloads de até **1 MB** são enviados em streaming direto ao Supabase via `HttpdBodyStream` + `sbPostStreamToHttpd`, sem alocar a imagem inteira na RAM do ESP32.
- Compilado `firmware.bin` `0.8.131` (RAM 33,8%, Flash 95,3%) e incluído em `releases/v0.8.131/`.

## [0.8.130] — 2026-12-30 (Deploy completo em produção Supabase: 7 migrações `0032`–`0038` + 11 Edge Functions + correção de imports `util.ts`)
### Publicado em Produção (`ouwaaeiqemiguqdmwnib`)
- **7 migrações SQL aplicadas (`HTTP 201 OK`):** `0032_portal_sessions_routes.sql`, `0033_whatsapp_moderation_ratelimit.sql`, `0034_whatsapp_profile_image.sql`, `0035_whatsapp_group_links.sql`, `0036_whatsapp_number_oauth_profile.sql`, `0037_maps_usage.sql` e `0038_agent_memory.sql`.
- **11 Edge Functions publicadas:** `whatsapp-config` (habilitando `join_group_link`, foto de perfil, moderação/anti-spam e vínculo OAuth por número), `whatsapp-webhook`, `drive-sessions`, `drive-oauth-start`, `portal-credentials`, `voice-config`, `image-engine`, `mcp`, `ai-router`, `maps` e `tts`.
### Corrigido
- Corrigidos os imports de `db` e `authDevice` para `../_shared/util.ts` em `supabase/functions/_shared/memory.ts`, `supabase/functions/_shared/maps.ts`, `supabase/functions/maps/index.ts` e `supabase/functions/tts/index.ts` (eliminando erro de bundler `_shared/supabase.ts` ausente).

## [0.8.129] — 2026-12-30 (Absorção Harness²: 8 componentes editáveis, Propose-Probe-Compose e Improvement Library)
### Adicionado
- **Harness² (`google-research/harness2`):** implementados `core/harness/` (`HarnessSpec`, `RecursiveHarnessEngine` em modos `parallel`/`sequential`, `ImprovementLibrary` + `EXPERIENCE.md`), micro-harness dinâmico na nuvem (`supabase/functions/_shared/harness2.ts`) integrado ao `ai-router` (Chat Web) e `whatsapp-webhook` (WhatsApp), testes em `core/tests/test_harness2.py` e documentação em `docs/HARNESS2_ABSORCAO.md`.

## [0.8.128] — 2026-12-30 (Anexos v2 e Preview Manager — M13)
### Adicionado
- **M13 (`firmware/web/agent.html` → `firmware/src/agent_html.h`):** `Ctrl+V` global de arquivos/imagens (mesmo fora do campo `#q`), drag-and-drop global prevenindo abertura da aba pelo navegador, atalho `Ctrl+U` no prompt, deduplicação de anexos repetidos e pré-visualização ao clicar no anexo pendente.

## [0.8.127] — 2026-12-30 (Atualização completa de docs/API.md, ARCHITECTURE.md e WHATSAPP.md — P40)
### Alterado
- `docs/ARCHITECTURE.md`, `docs/API.md` e `docs/WHATSAPP.md` atualizados com todas as entregas de `v0.8.124`–`v0.8.126` (UIUE, Bluetooth 12 módulos, SNMP Wi-Fi/BLE, Maps `/maps`, NotebookLM, Colibri Web Search, Memória `M06`, Cofre Pessoal `M07`, WhatsApp `0033`–`0036` e auth `tts`).

## [0.8.126] — 2026-12-30 (Memória Persistente Estruturada M06 e Cofre Pessoal Cifrado no Drive M07)
### Adicionado
- **M06 (Memória Persistente Estruturada):** `supabase/migrations/0038_agent_memory.sql`, `supabase/functions/_shared/memory.ts` (isolado por `owner_email`, filtro anti-segredos, integrado ao `whatsapp-webhook`) e `core/memory/memory_store.py` (SQLite + testes em `core/tests/test_memory_store.py`).
- **M07 (Credenciais Pessoais no Drive):** `supabase/functions/_shared/personal_vault.ts` armazenando credenciais pessoais cifradas (AES-256-GCM derivado por `owner_email`) em `CanalQb_AI/config/personal_credentials.json`.

## [0.8.125] — 2026-12-30 (Pacote de divulgação gratuita Master Rules 9.6: HTML + MD + JSON)
### Adicionado
- Pacote completo de divulgação gratuita do projeto **ESP32-Kimi** (`https://github.com/canalqb/esp32-kimi`) em `posts/post-esp32-kimi-agente-ia-gratuito-opensource.{html,md,json}` + `-metadados.md`, auditado contra o código real e sem nomes de portais privados.

## [0.8.124] — 2026-12-30 (UIUE Chat+WhatsApp, Modulo Bluetooth 12 submodulos, SNMP Wi-Fi/BLE, NotebookLM, Maps, Colibri Web Search, IDE Projetos, Voz 18 perfis + Evandro e UI completa)
### Adicionado (30/12/2026)
- **Universal Intent Understanding Engine (UIUE):** camada semantica compartilhada (`_shared/intent_engine.ts` + `core/`) integrada ao Chat Web (`ai-router`) e WhatsApp (`whatsapp-webhook`), com catalogo de 10 categorias, tarefas compostas, painel **Configuracoes > Interpretacao / UIUE** e 3/3 suites de aceitacao (>= 95%).
- **Modulo Bluetooth (`bluetooth/`, 12 submodulos) e SNMP Wi-Fi/BLE (`tools/snmp_wifi_ble/`):** BLE GATT + Classic SPP, 5 niveis de permissao, configuracao em 11 etapas + rollback, gateway REST/MQTT/SNMP e coletor `pysnmp 7` + fallback nativo.
- **NotebookLM MCP (`canalqb-drive`), Google Maps (`/maps` + `0037_maps_usage.sql`), Busca Web sem chave (`_shared/web_search.ts` absorvida do Colibri) e Auth em `tts` (`P28`).**
- **WhatsApp completo (`0033`–`0036`):** moderacao (bloqueio/banimento/anti-spam 15 min), foto de perfil, links de grupos, vinculo OAuth por numero, relatorio por celular, exclusao de grupos/conversas e lembrete positivo por DDD/hora.
- **UI (`agent.html` -> `agent_html.h`, gzip 397.188 bytes):** foto+login OAuth no rodape da sidebar com menu para cima e confirmacao ao sair, 1-clique expandir / 2-cliques relatorio em Rede/Bluetooth/WhatsApp, IDE de Projetos split-view, olho em senhas, ESC/X em todos os modais, 18 personalidades vocais (incl. Evandro e Pastor), menu `/` sem travamento e post de divulgacao Master Rules 9.6 (`posts/post-esp32-kimi-agente-ia-gratuito-opensource.html`).

### Adicionado (29/12/2026)
- **Portais — cache cifrado de sessão, caminhos salvos, desafios OTP/reCAPTCHA no edge e Log de Erros (`supabase/migrations/0032_portal_sessions_routes.sql`, `supabase/functions/_shared/portal_session_cache.ts`, `supabase/functions/portal-credentials/index.ts`, `firmware/web/agent.html` — migração e Edge Function publicadas em produção):**
  - **Cache cifrado de sessão (`esp32.portal_sessions`):** detecta e persiste com AES-GCM (`PORTAL_CREDENTIALS_KEY`) cookies e tokens (`JWT`, `SSO`, `OAuth 2.0`, `OIDC`, `JSESSIONID`, `Bearer`) por portal e usuário, reutilizando a sessão salva sem refazer login a cada acesso.
  - **Registro persistente de caminhos (`esp32.portal_routes`):** ao acessar um portal, informa os elementos/funções disponíveis e permite salvar o caminho escolhido (`route_save` / `route_list` / `route_delete`) para reutilização automática sem repetir o processo.
  - **Desafios interativos no Edge de Conversa (`#ptEdgeBox` em `#tmEdge`):** detecta **reCAPTCHA/hCaptcha/Turnstile** não automático (exibindo no edge para o próprio usuário resolver, sem burla) e **campos de código SMS/e-mail/2FA (OTP)** (abrindo campo no edge para o usuário digitar e retransmitindo ao site via `challenge_submit`).
  - **Log de erros de portais em Configurações → Portais (`#ptLogsBox`):** nova ação `logs` em `portal-credentials` consultando `esp32.portal_access_logs` com filtro **Somente erros** e atualização manual/automática.
- **WhatsApp — Lista Interativa de Chamados (List Messages + Reply Buttons) (`supabase/functions/_shared/whatsapp.ts`, `supabase/functions/whatsapp-webhook/index.ts` — publicado em produção):**
  - Novas funções `sendWhatsAppInteractiveList` (List Messages, respeitando limites 24/72 chars e até 10 opções) e `sendWhatsAppInteractiveButtons` (até 3 botões de resposta) na API oficial do WhatsApp Business (Cloud API da Meta).
  - Ao perguntar `"quero saber sobre os meus chamados"` / `"meus chamados"` / `"/chamados"`, o bot retorna uma **lista clicável de chamados** com paginação automática (9 chamados + *"Próximos chamados"* quando houver >10) e fallback automático para texto em grupos.
  - Ao selecionar um chamado na lista (`list_reply.id = chamado_id_<uuid>`), o webhook valida pertencimento à conta OAuth (`ownerEmail`), devolve o histórico organizado (abertura → linha do tempo de atualizações → status atual) e oferece botões **"Outros chamados"** e **"Atualizar"**.
### Corrigido
- **Vínculo OAuth / Portais persistentes e consulta de chamados no WhatsApp (`supabase/functions/_shared/portal_persistent.ts`, `supabase/functions/_shared/wa_chat_parity.ts`, `supabase/functions/_shared/ticket_monitor.ts`, `supabase/functions/whatsapp-webhook/index.ts` — publicado em produção):**
  - Corrigido bug SQL em `loadPersistentPortals` que selecionava a coluna inexistente `extra` em `esp32.portal_credentials`, fazendo a consulta retornar `[]` e o WhatsApp responder incorretamente `"Nenhum portal corporativo ativo cadastrado neste dispositivo no momento"` mesmo com 3 portais ativos e conta OAuth `qrodrigob@gmail.com` vinculada.
  - Adicionado filtro de visibilidade por conta OAuth (`shared !== false || created_by === ownerEmail`) em `loadPersistentPortals`.
  - Corrigida a assinatura de `decryptPortalPassword(secret, ciphertext, iv)` em `whatsapp-webhook/index.ts` e `_shared/wa_chat_parity.ts` (antes os argumentos estavam invertidos e sem `password_iv`).
  - Ampliado `parseWhatsAppTicketCommand` para reconhecer frases naturais como `"quero saber sobre os meus chamados"`, retornando a lista real de chamados da conta OAuth vinculada (`esp32.ticket_monitors`) com indicação da conta OAuth e dos portais ativos.

### Adicionado
- **Central Universal de Equipamentos (`central_equipamentos/` v1.0.0, `docs/CENTRAL_EQUIPAMENTOS.md`, `ferramentas/requirements-central-equipamentos.txt`, `ferramentas/iniciar-central-equipamentos.bat`):**
  - Sistema local modular em Python (sem ocupar Flash do ESP32) para descoberta, identificação multi-fonte, auditoria obrigatória MIB/OID/SNMP (v1/v2c/v3 USM com AES-128/256-CFB em Python puro), inventário SQLite com deduplicação e cofre Fernet criptografado, relatórios Markdown/JSON/HTML, monitoramento periódico, CLI e API FastAPI + SPA (`127.0.0.1:8795`, 17 áreas e ficha com 10 abas).
  - Adaptadores independentes em `central_equipamentos/discovery/`: LAN (ARP, TCP, mDNS, SSDP/UPnP), Wi-Fi, Bluetooth/BLE, USB, portas seriais (COM/RS232/RS485/UART), alvos remotos autorizados, HTTP/HTTPS, SSH banner, MQTT e Modbus TCP/RTU (leitura por padrão; escrita/SET bloqueada sem autorização explícita).
  - Regras obrigatórias de identificação de séries de impressoras (Zebra ZT411/ZQ630, Xerox, Lexmark XM3350/M3350) integradas ao motor de identificação.
  - Suíte automatizada com **114/114 testes passando** (`python -m unittest discover -s central_equipamentos/tests -v`).

- **Pendências P39, P37 e P38 resolvidas (`firmware/platformio.ini`, `supabase/functions/_shared/ticket_monitor.ts` — `portal-credentials` e `whatsapp-webhook` publicados em produção):**
  - **P39:** descartadas as modificações locais antigas em `supabase/functions/ai-router/index.ts` e `device-config/index.ts`, restaurando `PROVIDER_RANK` e deduplicação de modelos da `0.8.91`.
  - **P37 (FW 0.8.124):** habilitada PSRAM QSPI 2 MB no ESP32-S3 (`board_build.arduino.memory_type = qio_qspi` + `-DBOARD_HAS_PSRAM`) e compilado `firmware.bin` com sucesso (RAM 33,8%, Flash 93,8%). Pronto para gravação via `COM3` ou OTA.
  - **P38:** corrigido `break` prematuro em `ticket_monitor.ts` ao consultar a fila do Portal de Chamados (`/ticket/my/queue/{gc}/{pid}` + `ByCreateDate`), priorizando a fila completa e buscando também em título/problema/unidade quando há filtro por série/incidente.

## [0.8.123] — 2026-12-29 (firmware)
### Alterado
- **Acesso restrito para usuário não logado — apenas o Chat (`firmware/web/agent.html`, `firmware/src/agent_html.h`, `firmware/platformio.ini`):**
  - Usuário sem Google Drive conectado (`!drv.connected`) passa a ver apenas o **Chat**; ficam ocultos no menu lateral, toolbar, borda direita e modal: **Chamados, Sessões, MCP, Projetos, Rede, Bluetooth, Biblioteca, WhatsApp, Google Drive e Configurações** (além de `#tmEdge`, `#sharedProjBar`, `#mcpSessBar`, `#useFileBtn`, `#tmToggleBtn` e dos botões de Biblioteca dentro do painel de anexos `#pAdd`).
  - Bloqueios JS (`isLoggedIn()`/`authRequired()`) em `openPanel` (exceto `pAdd`), `openCfg`, `showSec`, `toggleBranch`, `renderSideAll`, renderizadores da sidebar, funções de Chamados/relatórios, acompanhamento `tm*`, Portais/Motor de Portais, Biblioteca, Rede, Bluetooth, WhatsApp, Sessões/Projetos e fluxos de chat restritos (`guestBlockedFlow` em `send()`), com limpeza de estado/UI ao deslogar (`syncAuthNav`/`resetUiLoggedOut`).
  - O painel de anexos do chat (`#pAdd`) e o botão **Conectar** do banner do Google Drive permanecem disponíveis para visitantes; após conectar o Drive, todos os menus e recursos são liberados automaticamente.

## [0.8.122] — 2026-12-29 (firmware + backend)
### Adicionado
- **Identificação automática e validação obrigatória de séries de impressoras em chamados — Chat Web e WhatsApp (`supabase/functions/_shared/ticket_monitor.ts`, `supabase/functions/_shared/wa_chat_parity.ts`, `supabase/functions/whatsapp-webhook/index.ts`, `firmware/web/agent.html`):**
  - `99...` (obrigatoriamente **12 caracteres**) → **Zebra ZT411**
  - `Y...` (obrigatoriamente **9 caracteres**) → **Xerox**
  - `7020...` (obrigatoriamente **13 caracteres**) → **Lexmark XM3350**
  - `4620...` (obrigatoriamente **13 caracteres**) → **Lexmark M3350**
  - `XX...` ou `XZ...` (obrigatoriamente **14 caracteres**) → **Zebra ZQ630**
  - Reconhece marca e modelo automaticamente apenas pela série (mesmo sem escrever Zebra/Xerox/Lexmark), corrigiu o filtro de 13 dígitos para aceitar `7020...` e `4620...`, e bloqueia/avisa imediatamente quando o tamanho não corresponde à regra obrigatória.

## [0.8.121] — 2026-12-29 (firmware + backend)
### Adicionado
- **Acesso persistente aos portais e sistemas corporativos — Chat Web e WhatsApp (`supabase/functions/_shared/portal_persistent.ts`, `supabase/functions/whatsapp-webhook/index.ts`, `firmware/web/agent.html`):**
  - **Diretriz 8** aplicada nas instruções globais do Chat Web e do WhatsApp: os portais autorizados (`portal_credentials`) passam a ser uma capacidade permanente da estrutura do agente, disponíveis em todas as sessões e nos dois canais, sem exigir nova configuração ou acesso manual a cada conversa.
  - **Consulta automática no WhatsApp:** o webhook carrega os portais ativos do dispositivo em toda mensagem, injeta a lista autorizada no prompt do sistema e consulta automaticamente ao vivo (`portalBrowse` + `portalExec` para clientes/fila de chamados Portal de Chamados) quando a pergunta depende de dados corporativos (clientes, chamados, contratos, faturas, suprimentos, despesas, projetos, arquivos) ou menciona um portal. Registra o acesso/falha em `portal_access_logs` para monitoramento.
  - **Persistência entre sessões no Chat Web (`firmware/web/agent.html`):** removida a dependência de conexão ativa do Google Drive para carregar e consultar portais (`loadPortals`, `ensurePortalsLoaded`, `portalContextForPrompt`, `pMention`, `doPortal`); os portais permanecem disponíveis mesmo após encerrar sessões ou trocar de conversa, e a consulta automática seleciona o portal de chamados/ativo principal quando a pergunta envolve dados corporativos.
  - **Encerramento de sessão no WhatsApp:** confirma explicitamente que as conexões com portais e integrações permanecem ativas após o encerramento da conversa.
  - **Segurança e permissões:** credenciais permanecem criptografadas no servidor, nunca são expostas em prompts ou respostas, e falhas/expiracao orientam o agente a informar claramente o problema ao usuário sem inventar dados.

## [0.8.120] — 2026-12-29 (firmware + backend)
### Adicionado
- **Inteligência na análise de chamados e geração automática de relatórios — Chat Web e WhatsApp (`supabase/functions/_shared/ticket_analytics.ts`, `supabase/functions/whatsapp-webhook/index.ts`, `supabase/functions/portal-credentials/index.ts`, `firmware/web/agent.html`):**
  - Qualquer pergunta sobre quantidade ou histórico de chamados por peça (ex.: `"Quero saber quantos chamados temos da peça P1058930-052"`), máquina, problema recorrente, cliente, região, evolução mensal ou tempo de solução agora aciona automaticamente o motor analítico operacional (em vez de devolver apenas um número).
  - Cruza e deduplica dados reais de **Postgres (`esp32.ticket_monitors`) + Google Drive (`CanalQb_AI/chamados/`) + cache local**, gerando automaticamente os 6 blocos: **1. Visão geral** (total, abertos, em andamento, encerrados, período), **2. Análise mensal** (evolução e meses de pico), **3. Análise geográfica** (localidades/estados/cidades), **4. Tempo de solução** (média, mínimo, máximo, por mês/localidade e pendentes em aberto), **5. Detalhamento dos chamados** e **6. Conclusões e indicadores** (diferenciando dados reais, cálculos e lacunas sem jamais inventar ou estimar).
  - **Chat Web:** nova ação `monitor_analytics` em `/api/portals` devolvendo Markdown estruturado com tabelas e gráficos interativos (blocos `` ```chart ``) direto na conversa, além da Diretriz 7 no prompt do sistema.
  - **WhatsApp:** relatório analítico formatado para leitura rápida (resumo executivo primeiro + mini barras visuais + detalhamento e conclusões) e Diretriz 7 no prompt do sistema.

## [0.8.119] — 2026-12-29 (backend)
### Alterado
- **Comunicação natural, assertiva e execução direta no WhatsApp (`supabase/functions/whatsapp-webhook/index.ts`):**
  - Removida a obrigatoriedade de começar todas as respostas com `"Olá, <Nome>!"`: o nome do usuário agora só é usado na abertura de uma nova sessão (`prevRows.length === 0`) ou ao iniciar um pedido totalmente novo, indo direto ao ponto nas mensagens seguintes.
  - Adicionada diretriz explícita de **executar em vez de anunciar** (*"Não seja um assistente que conversa sobre tarefas; seja um agente que resolve tarefas"*): pedidos como `"diga bom dia para Gi"` passam a entregar diretamente a mensagem pronta para a Gi, sem narrar planos nem usar aberturas robóticas (`"Olá"`, `"Claro"`, `"Com certeza"`, `"Entendi"`, `"Perfeito"`).

## [0.8.118] — 2026-12-29 (backend)
### Corrigido
- **Validação real de chamados e trava anti-alucinação no WhatsApp (`supabase/functions/_shared/ticket_monitor.ts`, `supabase/functions/whatsapp-webhook/index.ts`):**
  - `parseWhatsAppTicketCommand` agora captura perguntas em linguagem natural sobre chamados (ex.: `"fale sobre o chamado para support_portal 99X000000001"`, `"como está o chamado 99X000000001?"`, `"resumo do chamado 261228-000107"`), impedindo que caiam para a IA livre sem dados.
  - Consulta unificada das 3 fontes reais: Portal de Chamados + banco `esp32.ticket_monitors` + pasta `CanalQb_AI/chamados/` no Google Drive (`findDriveTicketByQuery`), declarando honestamente quando a API do portal não retornar novos eventos e exibindo apenas dados reais verificados.
  - Adicionada trava explícita anti-alucinação no prompt do sistema do WhatsApp proibindo inventar status, peças, visitas técnicas ou andamento de chamados.

## [0.8.117] — 2026-12-29 (firmware + backend)
### Adicionado
- **Anexo de imagens em chamados — Chat Web e WhatsApp (`supabase/functions/_shared/ticket_monitor.ts`, `supabase/functions/portal-credentials/index.ts`, `supabase/functions/whatsapp-webhook/index.ts`, `firmware/web/agent.html`):**
  - Nova função `attachMediaToTicket` + ação `monitor_attach` em `portal-credentials`: salva os anexos em `esp32.ticket_monitors.raw_snapshot.attachments` e registra na linha do tempo (`event_type='attachment'`), prontos para envio no botão **Escolha** (`input#input-file`) da tela **Solicitar** do portal de chamados.
  - **Pelo WhatsApp:** enviar foto com legenda `abrir chamado zebra serie <num> <defeito>` (já abre e anexa a foto) ou `anexar chamado <série|incidente>` / `foto chamado <série|incidente>` (anexa ao chamado existente e salva no Google Drive).
  - **Pelo Painel Web (`#tmEdge`):** botão de clipe na conversa do chamado para anexar imagens do problema (upload automático para o Google Drive) e exibição dos links de anexos diretamente no cabeçalho da conversa.

## [0.8.116] — 2026-12-29 (backend)
### Adicionado
- **Paridade completa Chat Web → WhatsApp (`supabase/functions/_shared/wa_chat_parity.ts`, `supabase/functions/whatsapp-webhook/index.ts`):**
  - **MCPs pelo WhatsApp:** `/mcp` / `listar mcps`, `/<servidor>` (lista ferramentas) e `/<servidor> <ferramenta> {"param":"valor"}` (execução real via `executeTool`).
  - **Portais autenticados:** `listar portais`, `acessar portal <nome>`, `testar portal <nome>` e `listar arquivos <nome>`.
  - **Google Drive:** `/biblioteca [termo]` (lista/filtra arquivos com links) e `/projetos` (lista pastas de projetos).
  - **Modelos de IA:** `/modelos` / `modelo atual`.
  - **Detecção de impressora (Zebra/Xerox/Lexmark + série):** oferece abertura de chamado (`Sim`/`Não`) e, ao responder `sim`, abre automaticamente e entrega o script preenchido.
  - **Aviso honesto para funções estritamente locais** (Wi-Fi/LAN/Bluetooth/Edge Player no PC).

## [0.8.115] — 2026-12-29 (backend)
### Adicionado
- **Gestão completa de chamados pelo WhatsApp (`supabase/functions/_shared/ticket_monitor.ts`, `supabase/functions/whatsapp-webhook/index.ts`):**
  - **Abrir chamado:** `abrir chamado zebra serie <num> <unidade> <defeito>` — gera o script padronizado, salva em `esp32.ticket_monitors` e ativa o monitoramento diário em `esp32.ticket_serial_watches` (sincronizado com a sidebar direita do painel web via `ownerEmail`).
  - **Consultar status / listar:** `status chamado <série|incidente>`, `acompanhar <série|incidente>` (tenta sincronizar com o portal de chamados + retorna resumo e linha do tempo) e `listar chamados` / `meus chamados`.
  - **Atualizar informações:** `atualizar chamado <série> incidente: ..., protocolo: ..., status: ..., obs: ...` ou `serie <série> inserir ...` — registra na linha do tempo sem duplicar.
  - **Encerrar chamado:** `encerrar chamado <série> solução: ...` — marca como `Encerrado` com solução e data de fechamento **mantendo a conversa na sidebar** até remoção explícita (sem conflitar com `fechar`/`encerrar` de sessão de chat).

## [0.8.114] — 2026-12-29 (firmware + backend + GitHub Actions)
### Adicionado e corrigido
- **Nomes dos subitens de Rede e Bluetooth + formato enxuto em Chamados (`firmware/web/agent.html`):**
  - Restaurados os nomes visíveis ao lado dos ícones em todos os 7 subitens de **Rede** (`Gerenciar scanner`, `Ver rede...`, `Parar varredura`, `Plug-and-Play DLNA/UPnP`, `Inteligência de Rede`, `Adicionar IP manual`, `Auditoria Wi-Fi com IA`) e nos 5 subitens de **Bluetooth** (`Discovery Bluetooth`, `Parear manual`, `Autoconectar pareados`, `Explorador GATT / Dispositivos`, `Módulos e periféricos`).
  - Subitens de **Chamados** no `<nav>` agora exibem apenas **`<série> - <data>`** (sem o prefixo redundante `"Chamado — Série"`).
- **Workflow diário no GitHub Actions (`.github/workflows/monitor-chamados.yml`):**
  - Agenda verificação automática diária (`cron: '0 11 * * *'`, 08:00 BRT) + disparo manual (`workflow_dispatch`) chamando `monitor_check_due` no endpoint `/api/portals` sem depender do PC local.
- **Busca web sem chave (`supabase/functions/_shared/web_search.ts`, `supabase/functions/whatsapp-webhook/index.ts`):**
  - Módulo DuckDuckGo HTML público (padrão Colibri `ui/web.py`) com bloqueio de endereços privados/internos (SSRF guard), integrado ao `whatsapp-webhook` para pesquisas de preço (inclusive ao responder `sim` após leitura de código de barras de produto) e pesquisas web sem API key.

## [0.8.113] — 2026-12-28 (firmware + backend + SQL)
### Adicionado
- **Módulo de Acompanhamento Automático de Chamados (`supabase/migrations/0031_ticket_monitors.sql`, `supabase/functions/_shared/ticket_monitor.ts`, `supabase/functions/portal-credentials/index.ts`, `firmware/web/agent.html`):**
  - **Persistência permanente em banco de dados (Supabase Postgres):** tabelas `esp32.ticket_monitors`, `esp32.ticket_monitor_events` (deduplicação por `event_hash`) e `esp32.ticket_serial_watches` (controle diário independente por número de série). Sobrevive a logout/login, recarregamento e troca de dispositivo.
  - **Consulta oficial ao portal de chamados/Portal Corporativo (`#/app/requests/follow`):** busca por **Nº Incidente** ou **Nº Série** (incluindo chamados abertos e encerrados) via API autenticada (`/ticket/my/queue/ByCreateDate/...`) e leitura da linha do tempo do modal de Mensagens (`/ticket/message/{ticketId}`), sem inventar informações.
  - **Monitoramento diário 1x/dia por série:** controle por data local (`America/Sao_Paulo`, `last_checked_date`); falhas incrementam `retry_count` sem marcar como concluído no dia.
  - **Sidebar persistente na borda direita do prompt (`#tmEdge`):** caixa de conversas independentes por chamado (identificador único `inc|pid`), com badge de novas atualizações, status visual (`Aberto`, `Em andamento`, `Encerrado`), linha do tempo completa, observações manuais e comando `acompanhar <série|incidente>`. **Chamados encerrados nunca são removidos automaticamente** — apenas por ação explícita do usuário com confirmação.

## [0.8.112] — 2026-12-28 (firmware)
### Adicionado
- **Atualização automática do nome da sessão com o número de série do chamado (`firmware/web/agent.html`):**
  - Ao gerar um script de chamado em `finishTicket`, `ticketSyncSessionSerialTitle` atualiza automaticamente o nome da sessão atual para `Chamado — Série <número>` (renomeando no Google Drive via `autoRenameSessionTitle` com `title_source='manual'` quando a sessão já existe, ou criando a sessão já nomeada via `saveTurnToSession` quando em conversa nova).

## [0.8.111] — 2026-12-28 (firmware)
### Adicionado
- **Novo fluxo inteligente de abertura de chamados (`firmware/web/agent.html`):**
  - **Confirmação prévia:** ao pedir para abrir um chamado ou informar impressora **Zebra**, **Xerox** ou **Lexmark** com número de série (com ou sem unidade como `UNIDADE01`), o agente identifica marca, série e unidade e pergunta primeiro se o usuário deseja abrir o chamado (`Sim`/`Não`).
  - **Padrões de Chamado em Configurações (`Configurações > Chamados`):** novos campos padronizados (**Nome / Contato no local**, **Telefone**, **Departamento** e **E-mail opcional**) salvos automaticamente em `prefs` (`localStorage` + Google Drive) e pré-preenchidos no script; códigos de unidade como `UNIDADE01` também reaproveitam endereço/horário de chamados anteriores daquela unidade.
  - **Escolha pós-script (Automático vs. Manual):** após gerar e salvar o script, o agente pergunta se deve tentar abrir o chamado automaticamente no portal (Portal de Chamados / Portal Corporativo Zebra, já mapeando os campos do formulário Portal Corporativo: `RequestType=Hardware`, `model`, `additionalDetails`, `Contato`, `E-mail`, `contactPhone`) ou se o usuário fará manualmente.

## [0.8.110] — 2026-12-28 (firmware + backend)
### Adicionado e corrigido
- **MCPs 100% em português (`supabase/functions/_shared/mcp_catalog.ts`, `firmware/web/agent.html`):**
  - Tradução automática em lote para `pt-BR` das descrições e categorias do catálogo MCP no backend `mcp` (com cache em memória de 2.500 entradas, dicionário PT-BR de categorias e 3 camadas de tradução com fallback: Google `gtx`, Google `dict-chrome-ex` e MyMemory), mantendo o filtro de categorias funcional via `{ name, label }`.
  - Rótulos da interface de MCPs 100% em português (`Server` → `Servidor`, `servers` → `servidores`, `Endpoint:` → `Endereço:`).
- **Proibição estrita de duplicidades de MCPs (`supabase/functions/_shared/mcp.ts`, `supabase/functions/_shared/mcp_catalog.ts`, `firmware/web/agent.html`):**
  - `dedupeConfigServers` e `mcpDedupeServersWithMap` passam a unificar servidores também por nome normalizado (`nm:`) e ID base (`bid:`, sem sufixo `_2`), além de URL normalizada e `origin+path`.
  - `saveServer` não gera mais IDs com sufixo `_2` para o mesmo nome/URL/ID base (reutiliza o servidor existente ou retorna HTTP 409 `duplicate_mcp` em conflito de edição).
  - `searchCatalog` aplica deduplicação defensiva na resposta por nome+tipo, `endpoint`, `repo_url` e `link` normalizados.
- **Navegação lateral e correções de interface (`firmware/web/agent.html`):**
  - Removido o item `Lista de MCPs` (`#navMcpCatalog`) do `<nav>` principal da sidebar (o acesso permanece dentro do ramo **MCP** e em **Configurações > MCP**).
  - Removidas as regras CSS residuais da 0.8.93 (`.sadd{justify-content:center;gap:0}` e `.cmi{justify-content:center;gap:0}`) que deixavam ícones colados ao texto e centralizados.
  - Ajustada a ordem de `EP_CODEC_MIME.vp9` para iniciar com `video/webm; codecs="vp09.00.10.08"`, eliminando o aviso `Invalid (ambiguous) video codec string: video/webm; codecs=vp9` em `epMediaCapProbe`.

## [0.8.109] — 2026-12-28 (backend)
### Adicionado
- **Decodificação local determinística de QR Code e códigos de barras em imagens (`supabase/functions/_shared/code_image.ts`, `supabase/functions/_shared/file_reader.ts`, `supabase/functions/whatsapp-webhook/index.ts`):**
  - **Novo módulo `_shared/code_image.ts`:** decodifica QR Code (inclusive invertido, via `npm:jsqr@1.4.0`) e códigos 1D EAN-13, EAN-8, UPC-A, UPC-E, Code 128, Code 39, ITF e Codabar (via `npm:@zxing/library@0.21.3`, com formatos principais primeiro, faixas horizontais e rotação de 90°), em imagens **PNG** (decoder próprio com `DecompressionStream('deflate')`, 1/2/4/8/16 bits, cinza/RGB/paleta/RGBA, transparência composta sobre branco) e **JPEG** (`npm:jpeg-js@0.4.4`, `useTArray: true`, leitura prévia de SOF para ignorar > 4 MP antes de alocar memória). Limites: `MAX_CODE_IMAGE_PIXELS = 4_000_000` e `MAX_CODE_IMAGE_DIM = 4096`; imagens acima do limite ou formatos não PNG/JPEG (GIF/WebP/BMP/HEIC etc.) retornam `skipped` e continuam dependendo da visão do modelo. QR acima de 2 MP é reduzido por vizinho mais próximo antes do `jsqr`.
  - **Classificação e relatório (`_shared/file_reader.ts`):** `detectCodePayload` agora extrai detalhes de payloads PIX EMV/TLV (`Recebedor`, `Cidade`, `Valor`, `Chave PIX`, `Identificador`); novos `classifyDecodedCode` (classifica QR/1D em URL, PIX, Wi-Fi, vCard, boleto, produto ou código genérico; EAN/UPC/GTIN não validado vira `product_barcode`) e `buildImageCodeReport` (gera bloco `[Codigo lido automaticamente na imagem]` com formato, tipo, conteúdo e detalhes, e consulta até 2 códigos de produto no Open Food Facts via `lookupProductByBarcode`, timeout 2,5 s). `file_reader.ts` continua sem dependências npm.
  - **Integração no webhook (`whatsapp-webhook/index.ts`):** imagens recebidas (`isImage`) e documentos de imagem (`isDocFile` com `docRead.category === 'image'`) passam por `decodeCodesFromImage` + `buildImageCodeReport`; o relatório entra no contexto da IA (`sysBase` + `currentUserContent`, e também no `.txt` salvo na Biblioteca do Drive para documentos de imagem) com instrução de usar o valor lido como fonte confiável, sem inventar/alterar dígitos/URLs, e de perguntar se o usuário está pesquisando preço quando for produto. Se a IA falhar ou não estiver disponível, novo fallback local (`formatLocalCodeFallback`, `model = 'local-code-decoder'`) responde em texto com o valor lido e, para produto, a pergunta de preço.
### Verificação
- Testes Node: `test_code_image_0_8_109.mjs` **38/38 PASS** (17 imagens reais geradas em `qr_test/`: QR URL/PIX/Wi-Fi/vCard em PNG/JPEG/paleta/cinza/1-bit/transparente/2 MP; EAN-13 normal/canto/canto pequeno/vertical; Code128 normal/rodapé/vertical; 2 imagens em branco → 0 códigos; JPEG 12 MP ignorado com `skipped`; binário inválido `ok:false`; PIX TLV com `Recebedor`/`Cidade`/`Valor`/`Chave PIX`/`Identificador`; `classifyDecodedCode` EAN-13 válido/inválido, QR URL, Code128 texto; `buildImageCodeReport` com produto + link + PIX e `fetch` mockado; 10 verificações estáticas no webhook). Regressões `test_whatsapp_any_file_0_8_108.mjs` **15/15 PASS**, `test_whatsapp_doc_files_0_8_97.mjs` **6/6 PASS** e `test_whatsapp_post_9_6_0_8_99.mjs` **9/9 PASS**; bundle `esbuild` OK (450,2 KB); `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Deploy ao vivo: Edge Function `whatsapp-webhook` v38 publicada no Supabase (`--no-verify-jwt`, `status=ACTIVE`, `verify_jwt=false`) e verificada via Management API (`verify_deploy_0_8_109.py`: 14/14 marcadores presentes, incluindo `decodeCodesFromImage`, `buildImageCodeReport`, `local-code-decoder`, `npm:jsqr@1.4.0`, `npm:@zxing/library@0.21.3`, `npm:jpeg-js@0.4.4`, `Recebedor:`, `pesquisando pre`); GET com token inválido retornou HTTP 403 `Verify token invalido` (boot OK dos imports npm). Alteração exclusivamente de backend (sem alteração de firmware/ESP32; `ai-router` e `device-config` não foram tocados nem implantados). Também restaurado `firmware/web/agent.html` que estava vazio (0 bytes) no working tree local (sem alteração de conteúdo em relação ao commit `dc9daaa`).

## [0.8.108] — 2026-12-28 (backend)
### Adicionado
- **WhatsApp lê arquivos/documentos de qualquer extensão e identifica QR Code / código de barras (`supabase/functions/_shared/file_reader.ts`, `supabase/functions/whatsapp-webhook/index.ts`):**
  - **Causa raiz:** documentos enviados pelo WhatsApp fora de áudio/imagem (`msgType === 'document'`, como `.csv`, `.xlsx`, `.pdf`, `.docx`, `.json`, `.txt`, `.zip` etc.) caíam no descarte `if (!isAudio && !isImage && msgType !== 'text')` e eram gravados como `ignored_non_text`, sem download, sem salvar na biblioteca e sem passar conteúdo à IA.
  - **Leitor universal (`_shared/file_reader.ts`):** detecção do tipo real por magic bytes + extensão + MIME + heurística de texto (`detectFileType`), sem dependências externas (`DecompressionStream` nativo para `deflate-raw`/`deflate`/`gzip`); extração direta de **CSV/TSV** (detecta delimitador `,`, `;`, `TAB`, `|`, BOM UTF-8/UTF-16/Latin-1, cabeçalho, contagem de linhas/colunas), **JSON/NDJSON**, **HTML/XML/SVG**, **texto/Markdown/código/logs** (qualquer extensão textual), **XLSX** (`sharedStrings` + abas), **DOCX**, **PPTX**, **ODS/ODT/ODP**, **ZIP** (lista entradas + amostra de textos internos), **GZIP** (descompactação recursiva) e **PDF** (streams `FlateDecode` + operadores `Tj`/`TJ`). Para formatos não legíveis diretamente (PDF escaneado/OCR, `.xls`/`.doc`/`.ppt` legados, `.rar`/`.7z`, SQLite/Parquet, executáveis ou binários desconhecidos), identifica tipo/assinatura hex, extrai strings legíveis quando útil e monta o relatório explicando **o que é necessário para ler aquele arquivo** (`buildFileReportForAi`). Limite de download `MAX_WHATSAPP_DOC_BYTES = 16 MB`.
  - **Integração no webhook (`whatsapp-webhook/index.ts`):** baixa documentos via `downloadWhatsAppMedia`, salva o binário e um `.txt` com metadados + relatório na biblioteca do Drive (`saveDocumentToLibrary` em `CanalQb_AI/biblioteca/whatsapp/<contato|grupo>/`), não descarta mais como `ignored_non_text`, aceita legenda ou reutiliza a última pergunta recente do chat quando enviado sem legenda, responde em texto por padrão (salvo pedido explícito de voz), não desvia para `runImageIntent` nem `doc-job`, e injeta o conteúdo/relatório no contexto da IA (`sysBase` + `currentUserContent`).
  - **QR Code e código de barras (imagens e texto):** prompt de visão (`isImage`) instruído a sempre verificar e ler QR Codes e códigos de barras (EAN-13, EAN-8, UPC, Code 128, boleto, PIX, Wi-Fi, vCard, link/URL, produto), identificando o que é; para payloads enviados em texto, `detectCodePayload` classifica GTIN válido (com consulta opcional de produto no Open Food Facts via `lookupProductByBarcode`), URL, PIX, Wi-Fi, vCard e boleto. **Quando identificar um produto**, a IA informa o código/produto e **pergunta se o usuário está pesquisando preço** (exceção explícita à regra de não oferecer continuação).
### Verificação
- Testes Node: `test_whatsapp_any_file_0_8_108.mjs` **15/15 PASS** (CSV `;`/`,`/BOM/acentos, TSV, JSON, HTML/XML, texto/extensão desconhecida, XLSX/DOCX/ZIP comprimidos, GZIP, PDF `FlateDecode` + PDF escaneado, RAR/SQLite/binário desconhecido, vazio, `detectCodePayload` EAN-13/URL/PIX/Wi-Fi/vCard/boleto e verificações estáticas no webhook); regressões `test_whatsapp_doc_files_0_8_97.mjs` **6/6 PASS** e `test_whatsapp_post_9_6_0_8_99.mjs` **9/9 PASS**; bundle `esbuild` OK (428,8 KB); `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Deploy ao vivo: Edge Function `whatsapp-webhook` publicada no Supabase (`--no-verify-jwt`, `status=ACTIVE`, `verify_jwt=false`) e verificada via Management API (`verify_deploy_0_8_108.py` OK). Alteração exclusivamente de backend (sem alteração de firmware/ESP32; `ai-router` e `device-config` não foram tocados nem implantados).

## [0.8.107] — 2026-12-28
### Corrigido
- **Sessões e projetos não restauravam o histórico conversado (`firmware/web/agent.html`, `supabase/functions/drive-sessions/index.ts`, `firmware/src/main.cpp`, `firmware/src/agent_html.h`):**
  - **Causa raiz (backend):** `project_context` lia apenas `instrucoes.md`, `readme.md`, `project.json` e `conhecimento/base44/base44_resumo.md` — nunca lia `chat_historico.jsonl`/`historico.jsonl` da pasta do projeto nem as mensagens de `esp32.shared_project_messages`, então retornava `context` sem histórico e sem `messages`; além disso, `listSessions` só buscava na pasta `sessoes` atual (ou na conta inteira apenas se a pasta atual estivesse vazia), escondendo sessões antigas gravadas em pastas `sessoes` duplicadas.
  - **Backend (`drive-sessions/index.ts`):** novo `parseHistoryJsonl(raw)` (NDJSON, ignora `type:'meta'` e linhas corrompidas, extrai `role`, `content`, `model`, `ts`/`created_at`, `sender_email`/`sender`); `project_context` lê `chat_historico.jsonl` e `historico.jsonl` da pasta do projeto, mescla com `esp32.shared_project_messages` (dedupe por `role|ts|content`, ordenado por `ts`), inclui `## Historico recente do projeto` no `context` (até 6 mensagens, 1200 chars cada) e retorna `messages` (últimas 20, até 3000 chars) e `message_count`; `listSessions` busca em paralelo a pasta `CanalQb_AI/sessoes/` atual (`pageSize=100`) e a conta inteira (`trashed = false and name contains '.jsonl'`, `pageSize=100`), mescla por nome em minúsculas (preferindo `updated_at` mais novo / pasta atual), aplica `SESSION_NAME_RE` fora da pasta atual, ordena decrescente e limita a 60.
  - **Frontend (`agent.html`):** `selectProject` virou `async`: ativa `curProjId/curProjName` e `projFilterOn=true`, renderiza cache local (`projCacheLoad`), chama `loadProjectContext(true)` (agora com 1 retry automático em erro transitório e `lastProjCtxOk`), renderiza `curProjMsgs` do `project_context` e, se não houver mensagens do projeto e existirem sessões vinculadas (`sessionMatchesProject`/`activeProjectSessions`), abre a mais recente via `openSession`; senão mostra bolha de projeto ativo ou de erro (sem engolir falha). `openSharedProject` usa cache local (`sharedCacheLoad`/`sharedCacheSave`), `loadProjectContext`, `shared_project_messages` com dedupe por `id` (`curSharedMsgs`) e fallback para `curProjMsgs`, exibindo bolha de erro em falha. `openSession(sid,retry)` usa `safeJson`, faz 1 retry automático em erros transitórios (`sem resposta|incompleto|vazia|ocupado|reiniciando|HTTP 5`), salva/restaura cache local (`sessCacheSave`/`sessCacheLoad`) com toast `Sessão aberta do cache local (servidor indisponível)` e avisa quando `size>0` sem mensagens. `renderSessions` exibe cabeçalho `Projeto: <nome> (N)` com botão `Filtrar (N)`/`Ver todas (N)` e badge do projeto nas sessões (branch e modal); `loadSessions` usa `safeJson`, retorna booleano, não apaga `sessions/projects/sharedProjects` em falha e só mostra toast se não houver cache local; `createProjectPrompt`, `deleteSession`, `saveTurnToSession` e tickets (`list_tickets`/`save_ticket`/`delete_ticket`) também usam `safeJson`; `exitSharedProject` limpa caches/filtro e re-renderiza sessões; painel de projetos atualizado para `chat_historico.jsonl` (também lê `historico.jsonl`).
  - **Firmware (`main.cpp`):** `statusJson()` agora é montado direto em `String` (sem `JsonDocument`) e expõe `heap_total`, `psram`, `free_psram`, `max_alloc_psram`, `heap_free_blocks`, `heap_alloc_blocks` e `heap_largest`; novo `GET /api/heap` com `heap_caps_walk` (blocos livres/alocados, `ge16k`, `ge32k`, `top_free[12]`, `top_used[12]`); `POST /api/sessions` em streaming (`HttpdBodyStream`/`sbPostStreamToHttpd`, até 3 tentativas, `waitTlsHeap(24000, 2500)`, `JsonForwardStream`) sem bufferizar corpo/resposta na RAM interna; `availableModels[64][48]` movido para BSS; `conf.httpd.stack_size = 20480`; novo overload `jsonEscapeAppend(const char*)`.
  - **Diagnóstico ao vivo:** a placa reporta `psram=0` (`ESP.getPsramSize()=0`, build `No PSRAM`), `heap_total=301792` (~295 KB), `max_alloc` ~31–53 KB; o handshake mbedTLS exige ~33 KB contíguos, por isso o TLS de saída do ESP32 é intermitente (`drive-sessions sem resposta: http code=-1`), o que motivou o retry + cache local no frontend e o streaming no firmware.
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.107; HTML embutido reconstruído via `build_web.py` (`agent_html.h` gzip 353.736 bytes / HTML 1.296.289 bytes; `setup_html.h` inalterado; ASCII puro e JS validado).
### Verificação
- `node --check supabase/functions/drive-sessions/index.ts` OK; Edge Function `drive-sessions` publicada em produção (`--no-verify-jwt`).
- Testes Node: `test_sessions_projects_0_8_107.mjs` **84/84 PASS** (estáticos, caches, `openSession` sucesso/retry/cache/erro, `selectProject` contexto/sessão vinculada/fallback/retry/erro, `openSharedProject` sucesso/cache/erro, `loadSessions`, `parseHistoryJsonl`); regressões `test_mcp_catalog_dedupe_0_8_106.mjs` **18/18**, `test_mcp_dedupe_0_8_104.mjs` **33/33**, `test_mcp_dedupe_frontend_0_8_104.mjs` **52/52**, `test_mcp_catalog_0_8_105.mjs` **54/54**, `test_mcp_load_0_8_103.mjs` **58/58**, `test_slash_mcp_0_8_100.mjs` **59/59**, `test_side_drive_0_8_90.mjs` **38/38**, `test_gochat_0_8_100.mjs` **30/30**, `test_mcp_oauth_0_8_89.mjs` **44/44**, `test_edge_player_0_8_101.mjs` **ALL PASSED**, `test_edge_player_codecs_0_8_102.mjs` **ALL PASSED**, `test_whatsapp_post_9_6_0_8_99.mjs` **9/9**, `test_whatsapp_auth_btn_0_8_91.mjs` **27/27**, `test_whatsapp_doc_files_0_8_97.mjs` **6/6**, `test_tts_fallback_0_8_95.mjs` **6/6**, `test_tts_plan_0_8_96.mjs` **8/8**, `test_voice_engine.mjs` **47/47**, `test_ogg_opus.mjs` OK, `test_unsplash_fields_0_8_84.mjs` OK; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Build PlatformIO `esp32s3` OK (RAM 33,8%, Flash 92,9%, `firmware.bin` 1.851.952 bytes, sha256 `d06305195f54ceb1538a4549a3713cc77b2d1e235e4b520d9249aebc1634ad19`); gravação via USB `COM3` (`esptool` 5.4.0, hash verificado, hard reset; OTA `/api/ota` falhou por `otaAdminOk`/TLS).
- Verificação ao vivo (LAN `192.168.0.15` e Cloudflare): `/api/status` `fw=0.8.107`, `state=connected`, `backend=ready`, `selected_model=gemini-2.5-flash`, 42 modelos, `heap=68348`, `max_alloc=31732`, `heap_total=301792`, `psram=0`, `heap_free_blocks=17`, `heap_largest=31732`; `/api/heap` 200 (`free_blocks=21`, `used_blocks=536`, `free_total=70484`, `used_total=225960`, `ge16k=2`, `ge32k=1`, `top_free=[32024,18852,7764,2960,2432,1612,1280,1264,968,588,344,100]`); HTML live LAN `1.296.289` chars (gzip 353.736 bytes, `Cache-Control: no-store`, `non_ascii=0`, 22/22 marcadores) e Cloudflare `1.296.656` chars (gzip 354.197 bytes, `non_ascii=0`, 22/22 marcadores); `POST /api/sessions`: `list_all` 3/3 OK na 1ª rodada (4,6–8,7 s, 9.422 bytes, 3 sessões, projeto `Capivara Digital`, 1 compartilhado) e 0/3 na rodada pós-boot (TLS intermitente, `max_alloc=31732`), `load` OK (2.423 bytes, 4 mensagens), `project_context` por `drive_folder_id` e por `project_id` OK (25.967 bytes, `messages=5`, `message_count=5`, `context=11.967` chars), `shared_project_messages` OK (4.029 bytes, 5 mensagens); retry confirmado: `project_context(folder)` falhou na 1ª tentativa (`sem resposta do servidor`) e retornou OK na 2ª (25.967 bytes, `msgs=5`). `ai-router/index.ts` e `device-config/index.ts` não foram tocados nem implantados.

## [0.8.106] — 2026-12-28
### Corrigido
- **MCPs duplicados na sidebar (`Base44` x2, `fal.ai` x2), sessões órfãs e cache `qb_tree` (`supabase/functions/_shared/mcp.ts`, `firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - **Causa raiz:** duplicatas podiam surgir quando o mesmo servidor era salvo com query string diferente ou com sufixo `_2` herdado, e sessões/cache local continuavam apontando para IDs antigos (`base44_2`, `fal_ai_2`).
  - **Backend (`_shared/mcp.ts`):** `mcpUrlKey` agora ordena `searchParams`; novos `mcpOriginPathKey`, `mcpBaseId` e `mcpNormName`; `dedupeConfigServers` usa union-find agrupando por URL normalizada, ID, `baseId + originPath`, `nome normalizado + originPath` e `baseId` (quando URL inválida/vazia); `saveServer` reutiliza o ID existente quando a URL normalizada ou `originPath + nome normalizado` coincidem e retorna HTTP 409 `duplicate_url` ao editar para colidir com outro servidor.
  - **Frontend (`firmware/web/agent.html`):** novos `mcpOriginPathKey`, `mcpBaseId`, `mcpNormName`, `mcpDedupeServersWithMap`, `mcpRemapSessions` e `mcpEnsureDeduped`; `loadMcp` deduplica com mapa de remapeamento, corrige `sessions[].mcp_server_id`/`curMcpServerId` e chama `dedupe_servers` em background se o backend ainda devolver duplicatas; `loadLocalTree` deduplica, remapeia sessões e regrava `qb_tree`; `renderMcpBranch`, `renderMcp`, `syncMcpSessionBar`, `mcpDeleteServer`, `mcpCatalogIsRegistered`, `mcpExecutableList`, `slashMenuBuild`, `slashMenuFullQueryMatch`, `updateSlashMenu`, `renderMcpHelpList`, `saveLocalTree` e o resumo da sidebar usam `mcpEnsureDeduped`/`mcpDedupeServersWithMap`.
- **Catálogo \"Lista de MCPs\" com 2.091 duplicatas entre diretórios (`supabase/migrations/0030_mcp_catalog_dedupe.sql`, `supabase/functions/_shared/mcp_catalog.ts`, `firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - **Deduplicação entre PulseMCP, mcp.so e Glama:** 37.802 itens brutos → **35.711 MCPs únicos** (35.164 servers e 547 clientes; 2.091 duplicatas mescladas; 1.867 itens multi-fonte; maior grupo mesclado = 4; 0 endpoints duplicados; 0 duplicatas exatas nome+autor). Agrupamento por `link_key`, endpoint normalizado, `(repo_url + nome base)` (preserva monorepos com MCPs de nomes diferentes), `(nome base + autor)` e cruzamento entre fontes por autor derivado do dono do repositório git (`github.com`/`gitlab.com`/`bitbucket.org`/`codeberg.org`).
  - **Banco (`0030_mcp_catalog_dedupe.sql`):** coluna `sources text[] not null default '{}'`, índice GIN `idx_esp32_mcp_catalog_sources_gin`, `esp32.mcp_catalog_facets()` contando `by_source` via `unnest(sources)`; `esp32.mcp_catalog_sources` atualizado (`pulsemcp`: 21.311, `mcp.so`: 14.613, `glama`: 1.674).
  - **Backend (`_shared/mcp_catalog.ts`):** `McpCatalogItem.sources`, `select` inclui `sources`, filtro `source` usa `contains('sources', [source])` e retorno normaliza `sources`.
  - **Frontend (`agent.html`):** `mcpCatalogCardHtml` exibe todas as fontes mescladas (ex.: `PulseMCP + mcp.so`) e link clicável do repositório (`repo_url`); `mcpCatRenderSources` informa \"MCPs únicos (duplicatas entre diretórios mescladas; ...)\".
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.106; HTML embutido reconstruído via `build_web.py` (`agent_html.h` gzip 351.296 bytes / HTML 1.285.966 bytes; ASCII puro e JS validado).
### Verificação
- `node --check supabase/functions/_shared/mcp.ts` e `node --check supabase/functions/_shared/mcp_catalog.ts` OK; migração `0030_mcp_catalog_dedupe.sql` aplicada; catálogo recarregado (35.711 linhas); Edge Function `mcp` publicada em produção.
- Testes Node: `test_mcp_catalog_dedupe_0_8_106.mjs` **18/18 PASS**; `test_mcp_dedupe_0_8_104.mjs` **33/33 PASS**; `test_mcp_dedupe_frontend_0_8_104.mjs` **52/52 PASS**; `test_mcp_catalog_0_8_105.mjs` **54/54 PASS**; `test_mcp_load_0_8_103.mjs` **58/58 PASS**; `test_slash_mcp_0_8_100.mjs` **59/59 PASS**; `test_side_drive_0_8_90.mjs` **38/38 PASS**; `test_gochat_0_8_100.mjs` **30/30 PASS**; `test_mcp_oauth_0_8_89.mjs` **44/44 PASS**; `test_edge_player_0_8_101.mjs` **ALL PASSED**; `test_edge_player_codecs_0_8_102.mjs` **ALL PASSED**; `test_whatsapp_post_9_6_0_8_99.mjs` **PASS**; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Build PlatformIO `esp32s3` OK (RAM 33,2%, Flash 92,5%, `firmware.bin` 1.843.392 bytes, sha256 `4c5d1b65ddc2689d6d77cf12bc7063d0020f70d072317c809e821a330ad08713`).
- OTA 0.8.106 aplicada via LAN `192.168.0.15` (`verified: true`) e verificada ao vivo: `/api/status` `fw=0.8.106`, `state=connected`, `heap=99856`, `max_alloc=38900`, `selected_model=gemini-2.5-flash`, 42 modelos; HTML live em LAN (`1.285.966` chars) e Cloudflare (`1.286.333` chars), `Cache-Control: no-store`, 71/71 marcadores, `non_ascii_bytes: 0`; `POST /api/mcp {\"action\":\"list\"}` retornou **2 servidores** (`base44` e `fal_ai`, ambos `conectado`, sem `_2`); `POST /api/mcp {\"action\":\"catalog\"}` retornou `total=35711`, `facets.by_source` (`pulsemcp: 21311`, `mcp.so: 14613`, `glama: 1674`), `q=playwright` com item mesclado `Playwright MCP Server` (`sources: ['pulsemcp','glama','mcp.so']`, repo `microsoft/playwright-mcp`), filtro `source=glama` (`total=1674`, itens com `glama` em `sources`) e `q=spotify` sem duplicatas exatas `(name, author)`. Release GitHub `v0.8.106`.

## [0.8.105] — 2026-12-28
### Adicionado
- **Nova aba "Lista de MCPs" com catálogo de 37.802 MCPs (37.232 servers e 570 clientes) (`supabase/migrations/0029_mcp_catalog.sql`, `supabase/functions/_shared/mcp_catalog.ts`, `supabase/functions/mcp/index.ts`, `firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - **Investigação dos 5 diretórios solicitados (`leitura/mcp_plugins.txt`):**
    - `https://www.pulsemcp.com/`: **21.351** servidores coletados via AI Catalog público (`global.json` — 64 partes), incluindo 6.160 com endpoint remoto HTTPS.
    - `https://mcp.so/`: **14.776** itens únicos (servidores, 1.201 remotos e 396 clientes), com categorias e autores.
    - `https://glama.ai/mcp/servers`: **1.675** itens únicos (página inicial, 40 categorias, feed de recentes e 174 clientes; o registro total anuncia ~154.982, mas a API oficial exige chave e a paginação interna é por cursor).
    - `https://mcpmarket.com/server`: bloqueado por anti-bot (`HTTP 429 — Vercel Security Checkpoint`); exibido honestamente no resumo de fontes com link direto.
    - `https://lobehub.com/mcp`: bloqueado para coleta automatizada (`HTTP 402 — exige plano de API`); exibido honestamente no resumo de fontes com link direto.
  - **Banco de dados e Backend:** nova migração `0029_mcp_catalog.sql` (`esp32.mcp_catalog`, `esp32.mcp_catalog_sources`, `esp32.mcp_catalog_facets()`, índices B-Tree + `pg_trgm`); novo `_shared/mcp_catalog.ts` (`searchCatalog`, `getCatalogFacets`); novas ações `catalog` (aliases `list_catalog`/`catalog_search`) e `catalog_facets` na Edge Function `mcp`.
  - **Nova aba `Lista de MCPs` (`#navMcpCatalog` / `#pMcpCatalog`):** exibe os MCPs em cards usando exclusivamente o padrão CSS do ESP32 (`.fcard`, `.fcard-ic`, `.fcard-info`, `.fcard-nm`, `.fcard-meta`, `.fcard-act`, `.pill`, `.grp`, `.fi`, `.act`), com nome, explicação simples, link clicável, indicação clara de **Server** ou **Cliente**, selo **Remoto** e **Cadastrado** (quando já existe em `mcpServers`), busca, filtros por tipo (`Todos` / `Server` / `Cliente`), fonte, categoria, somente remotos, paginação e botões **Abrir**, **Copiar** e **Adicionar**.
- **Configurações → MCP (`#cs-mcp`) no visual de referência usando o CSS padrão do ESP32:**
  - Cabeçalho com busca (`#mcpCfgSearch`), filtro segmentado (`Todos` / `Server` / `Cliente`), botão **Lista de MCPs** e botão **Adicionar** (`mcpFocusAdd`).
  - Seção **Seus MCPs cadastrados** com cards `.fcard` limpos (ícone, nome, badge de status e `Server`, domínio, contagem de ferramentas, ações e painel expansível de ferramentas via `mcpToggleToolsPanel`).
  - Seção **MCPs localizados** (`#mcpCfgCatalogGrid`) logo abaixo com prévia filtrada em cards e botão **Mostrar tudo** para abrir a aba completa.
### Corrigido
- **Restauração dos nomes na sidebar e no menu de Configurações (`firmware/web/agent.html`):** restaurados os rótulos visíveis ao lado dos ícones Font Awesome em todos os itens da barra lateral (`Chat`, `Chamados`, `Sessões`, `MCP`, `Lista de MCPs`, `Projetos`, `Rede`, `Bluetooth`, `Biblioteca`, `WhatsApp`, `Google Drive`, `Configurações`, `Sair (Google)`), nos botões `.sadd` das branches (`Gerenciar MCP`, `Lista de MCPs`, `Abrir painel de chamados`, `Novo projeto`, `Relatório completo`, `Conectar Google Drive`) e nos 18 itens `.cmi` do menu de Configurações.
- **Deduplicação defensiva de MCPs no frontend e cache `qb_tree`:** `renderMcpBranch()` e `renderMcp()` agora deduplicam `mcpServers` defensivamente em tempo de renderização e `loadLocalTree()` regrava `qb_tree` imediatamente se remover duplicatas herdadas de cache anterior.
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.105; HTML embutido reconstruído via `build_web.py` (`agent_html.h` gzip 350.323 bytes / HTML 1.282.200 bytes; ASCII puro e JS validado).
### Verificação
- `node --check supabase/functions/_shared/mcp_catalog.ts` e `node --check supabase/functions/mcp/index.ts` OK; migração `0029_mcp_catalog.sql` aplicada (37.802 linhas carregadas); Edge Function `mcp` publicada em produção.
- Testes Node: `test_mcp_catalog_0_8_105.mjs` **54/54 PASS**; regressões `test_mcp_dedupe_0_8_104.mjs` **27/27 PASS**, `test_mcp_dedupe_frontend_0_8_104.mjs` **34/34 PASS**, `test_mcp_load_0_8_103.mjs` **58/58 PASS**, `test_slash_mcp_0_8_100.mjs` **59/59 PASS**, `test_side_drive_0_8_90.mjs` **38/38 PASS**, `test_gochat_0_8_100.mjs` **30/30 PASS**, `test_mcp_oauth_0_8_89.mjs` **44/44 PASS**, `test_edge_player_0_8_101.mjs` **ALL PASSED**, `test_edge_player_codecs_0_8_102.mjs` **ALL PASSED**, `test_whatsapp_post_9_6_0_8_99.mjs` **PASS**; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Build PlatformIO `esp32s3` OK (RAM 33,2%, Flash 92,4%, `firmware.bin` 1.842.416 bytes, sha256 `fe4dba7c761fe4244b45125116d59b0aa9f21ca5408132d7cf2d99348f334099`).
- OTA 0.8.105 aplicada via LAN `192.168.0.15` (`verified: true`) e verificada ao vivo (`fw=0.8.105`, `state=connected`, HTML live 1.282.567 chars, 63/63 marcadores, `non_ascii_bytes: 0`; `POST /api/mcp {"action":"catalog"}` HTTP 200 com 37.802 MCPs, `q=postgres` 266 resultados, `kind=client` 570 clientes). Release GitHub `v0.8.105`.

## [0.8.104] — 2026-12-27
### Corrigido
- **Servidores MCP duplicados (`base44_2`, `fal_ai_2`) e nomes repetidos na sidebar/menu `/` (`supabase/functions/_shared/mcp.ts`, `supabase/functions/mcp/index.ts`, `firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - **Diagnóstico:** `saveServer` em `_shared/mcp.ts` gerava o ID a partir do `nome` (`base44`, `base44_2`, `base44_3`...) sem verificar se já existia servidor com a mesma URL normalizada. Cada nova tentativa de salvar/conectar a mesma URL criava uma cópia (`base44_2` em 25/12 e `fal_ai_2` em 26/12), resultando em 4 entradas no `config_mcp.json` do Drive (2 servidores reais duplicados) e nomes repetidos na sidebar (`Base44`, `Base44`, `fal.ai`, `fal.ai`). No menu `/`, os comandos apareciam como `/base44` e `/base44_2`.
  - **Backend (`_shared/mcp.ts`):** novo `mcpUrlKey(raw)` normaliza a URL (protocolo/host em minúsculas, porta padrão e barra final removidas, hash ignorado, query preservada); `dedupeConfigServers(cfg)` agrupa por URL, escolhe o canônico (preferindo ID sem sufixo `_\d+`, mais ferramentas habilitadas e conexão mais recente), mescla ferramentas/permissões e conexão (status, erro, protocolo, `ultima_conexao`, segredos), remove duplicatas e remapeia `audit[].server_id`; `normalizeConfig` passa a deduplicar em todas as leituras; `saveServer` reutiliza o servidor existente quando a URL já existe (nunca cria `_2` para a mesma URL) e retorna HTTP 409 `duplicate_url` ao editar a URL para colidir com outro servidor; nova ação `dedupeServers(deviceId, cid)` persiste a limpeza no Drive e remapeia `oauth_pending_enc`.
  - **Backend (`mcp/index.ts`):** nova ação POST `dedupe_servers` (aliases `dedupe`/`cleanup_duplicates`) que chama `dedupeServers`, registra log `mcp servidores duplicados removidos` com `merged`/`removed` e retorna os servidores atualizados.
  - **Frontend (`firmware/web/agent.html`):** novos `mcpUrlKey`, `mcpDedupeServers`, `mcpNameDupSet` e `mcpDisplayName`; `loadMcp`, `loadLocalTree` e `saveLocalTree` deduplicam a lista de servidores (inclusive cache antigo `qb_tree`); `renderMcpBranch`, `renderMcp`, `syncMcpSessionBar` e `mcpDeleteServer` exibem `nome (id)` quando há mais de um servidor com o mesmo nome, diferenciando servidores reais com URLs diferentes.
  - **Limpeza ao vivo do Drive:** ação `dedupe_servers` executada via `/api/mcp` no `client_id` admin; `base44_2 -> base44` e `fal_ai_2 -> fal_ai` mesclados e gravados no `CanalQb_AI/config/config_mcp.json` (`drive_saved: true`), preservando `base44` com 36 ferramentas (13 habilitadas/automáticas) e `fal_ai` conectado com 38 ferramentas.
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.104; HTML embutido reconstruído via `build_web.py` (`agent_html.h` gzip 345.186 bytes / HTML 1.259.915 bytes; `setup_html.h` gzip 7.931 bytes / HTML 20.223 bytes; ASCII puro e JS validado).
### Verificação
- `node --check supabase/functions/_shared/mcp.ts` e `node --check supabase/functions/mcp/index.ts` OK.
- `python firmware/scripts/build_web.py` OK (ASCII puro, LF, JS validado).
- Testes Node: `test_mcp_dedupe_0_8_104.mjs` **27/27 PASS** (`mcpUrlKey`, `normalizeConfig` com cenário real `base44`/`base44_2`/`fal_ai`/`fal_ai_2`, mesclagem de ferramentas/segredos/conexão/auditoria, idempotência, URLs diferentes com mesmo nome, `saveServer` reutilizando ID existente, criação de sufixo só para URL diferente e HTTP 409 `duplicate_url`); `test_mcp_dedupe_frontend_0_8_104.mjs` **34/34 PASS** (`mcpDedupeServers`, cache `qb_tree`, `mcpNameDupSet`/`mcpDisplayName`, integração `loadMcp`/`loadLocalTree`); regressões `test_mcp_load_0_8_103.mjs` **58/58 PASS**, `test_slash_mcp_0_8_100.mjs` **59/59 PASS**, `test_gochat_0_8_100.mjs` **30/30 PASS**, `test_whatsapp_post_9_6_0_8_99.mjs` **9/9 PASS**, `test_edge_player_0_8_101.mjs` **ALL PASSED**, `test_edge_player_codecs_0_8_102.mjs` **ALL PASSED**, `test_mcp_oauth_0_8_89.mjs` **44/44 PASS**, `test_side_drive_0_8_90.mjs` **38/38 PASS**; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Supabase: Edge Function `mcp` publicada em produção (`--no-verify-jwt`).
- Limpeza ao vivo: `dedupe_servers` retornou `ok:true`, `merged:[base44_2->base44, fal_ai_2->fal_ai]`, `removed:[base44_2, fal_ai_2]`, `drive_saved:true`; `list` retornou **2 servidores** (`base44` 36 tools/13 habilitadas/13 automáticas/`conectado`; `fal_ai` 38 tools/0 habilitadas/`conectado`), 17.881 bytes (antes 25.883 bytes).
- Build PlatformIO `esp32s3` OK (RAM 33,2%, Flash 92,2%, `firmware.bin` 1.837.280 bytes, sha256 `8a9c2d36004f635d85d1ddcc9d48faca231ded15b958aa69c43155964e7160f8`).
- OTA 0.8.104 aplicada via LAN `192.168.0.15` (`verified: true`) e verificada ao vivo: `/api/status` `fw=0.8.104`, `state=connected`, `heap=100684`, `max_alloc=42996`, `selected_model=gemini-2.5-flash`, 42 modelos; HTML live 1.260.282 chars, 54/54 marcadores (incluindo `mcpUrlKey`, `mcpDedupeServers`, `mcpNameDupSet`, `mcpDisplayName`), `non_ascii_bytes: 0`; `POST /api/mcp {"action":"list","client_id":"pc-m5e0o6b1my3f0pxp"}` HTTP 200 em 6,04 s, 17.881 bytes, `ok:true`, `restored_from_drive:true`, 2 servidores (`base44`, `fal_ai`), sem `_2`; `esp32.device_logs` registrou `mcp servidores duplicados removidos` sem erros novos. Release GitHub `v0.8.104`.

## [0.8.103] — 2026-12-27
### Corrigido
- **Carregamento MCP travado em "Carregando servidores MCP..." e falhas intermitentes de `/api/mcp` (`firmware/web/agent.html`, `firmware/src/agent_html.h`, `firmware/src/main.cpp`):**
  - **Diagnóstico:** o `POST /api/mcp` (`list`) falhava de forma intermitente com `{"ok":false,"error":"sem resposta do servidor"}` (HTTP 200 em 3–5 s) quando o heap do ESP32 estava fragmentado (`max_alloc` ~11–14 KB), pois o handshake TLS de saída (`WiFiClientSecure`/mbedTLS) não conseguia alocar um bloco contíguo suficiente; quando `max_alloc` subia para ~31 KB, a mesma chamada retornava 25.883 bytes válidos (4 servidores, 110 ferramentas). Além disso, `renderMcpBranch()` só verificava `mcpLoadedAt`, mantendo a branch lateral da sidebar presa em "Carregando servidores MCP..." mesmo após erro, e `mcpApi()` iniciava o timer de timeout antes de entrar na fila `apiQueue`.
  - **Firmware (`firmware/src/main.cpp`):** novo `waitTlsHeap(minMaxAlloc, maxWaitMs)` aguarda até 2,5 s pelo heap contíguo (`ESP.getMaxAllocHeap() >= 24000`) antes de abrir `WiFiClientSecure` em `sbRequestRawUnlocked` e em `httpsMcpPostHandler`; `httpsMcpPostHandler` passou a fazer até 3 tentativas para ações não-`execute`, guarda de tempo (>12 s sem repetir timeout longo), registra `mcp sem resposta: code=... heap=... max=...` via `queueLog("warn", ...)` e mantém `JsonForwardStream` + `TlsGuard`.
  - **Frontend (`firmware/web/agent.html`):** novo `qFetchTimed(url, opt, timeoutMs)` inicia o `AbortController`/timer somente quando o `fetch` realmente começa dentro de `apiQueue` (evita timeout prematuro por fila ocupada); `mcpApi()` usa `qFetchTimed`; `loadMcp()` faz até 3 tentativas automáticas com backoff de 1,5 s/3 s para erros transitórios (`sem resposta do servidor`, timeout, `servidor ocupado`, `Falha ao consultar /api/mcp`, resposta vazia/JSON incompleto, HTTP 5xx), limpa `mcpLastError` ao iniciar e atualiza `renderMcpBranch()` no `finally`; `renderMcpBranch()` exibe `Falha ao carregar MCP: ...` com botão `Tentar carregar MCP novamente` (`mcpRetryLoad()`), e `renderMcp(errMsg)` exibe o erro com botão `Tentar novamente` e status `Erro ao carregar` (ou `Carregando...` durante a busca) em vez de ficar preso em "Carregando servidores MCP...".
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.103; HTML embutido reconstruído via `build_web.py` (`agent_html.h` gzip 344.048 bytes / HTML 1.255.870 bytes; `setup_html.h` gzip 7.931 bytes / HTML 20.223 bytes; ASCII puro e JS validado).
### Verificação
- `python firmware/scripts/build_web.py` OK (ASCII puro, LF, JS validado).
- Testes Node: `test_mcp_load_0_8_103.mjs` **58/58 PASS** (`qFetchTimed` sem timeout por fila, retry 3x com backoff, erro não-retryable sem repetição, timeout, `mcpRetryLoad`, `renderMcpBranch` com erro+retry, `renderMcp` com erro+botão e estados de loading/vazio); `test_slash_mcp_0_8_100.mjs` **59/59 PASS**; `test_gochat_0_8_100.mjs` **30/30 PASS**; `test_whatsapp_post_9_6_0_8_99.mjs` **9/9 PASS**; `test_edge_player_0_8_101.mjs` **ALL EDGE PLAYER TESTS PASSED**; `test_edge_player_codecs_0_8_102.mjs` **ALL EDGE PLAYER CODEC TESTS PASSED**; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Build PlatformIO `esp32s3` OK (RAM 33,2%, Flash 92,1%, `firmware.bin` 1.836.144 bytes, sha256 `2690999e911638087f9916b8e56a359cada395c3af4f0446e312c0c5308fd779`).
- OTA 0.8.103 aplicada via LAN `192.168.0.15` (`verified: true`) e verificada ao vivo: `/api/status` `fw=0.8.103`, `state=connected`, `selected_model=gemini-2.5-flash`, 42 modelos; HTML live 1.256.237 chars, 50/50 marcadores (incluindo `qFetchTimed`, `mcpErrRetryable`, `mcpRetryLoad`, `Falha ao carregar MCP`, `Tentar carregar MCP novamente`, `Erro ao carregar`), `non_ascii_bytes: 0`; `POST /api/mcp {"action":"list","client_id":"pc-m5e0o6b1my3f0pxp"}` **3/3 OK** (HTTP 200, 4,76–4,88 s, 25.883 bytes, JSON válido, 4 servidores, 110 ferramentas, `restored_from_drive:true`), sem novos logs `mcp sem resposta` em `esp32.device_logs`. Release GitHub `v0.8.103`.

## [0.8.102] — 2026-12-27
### Adicionado / Melhorado
- **Adaptação de codecs modernos no Edge Player (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Suporte/detecção para vídeo **H.264/AVC** (`avc1.*`), **VP9** (`vp09.*`/`vp9`), **AV1** (`av01.*`), **HEVC/H.265** (`hvc1.*`/`hev1.*`) e **HDR/Dolby Vision** (`dvh1`/`dvhe`); áudio **AAC-LC/HE-AAC** (`mp4a.40.2`/`.5`/`.29`), **xHE-AAC** (`mp4a.40.42`), **Dolby Digital Plus / E-AC-3** (`ec-3`, 5.1/Atmos), **Dolby Digital** (`ac-3`), **Opus**, **FLAC** e **MP3**.
  - Detecção de capacidade via `MediaSource.isTypeSupported`, `canPlayType` e `MediaCapabilities.decodingInfo`; seletores `#epCodecVideo`/`#epCodecAudio` (preferência `auto` por padrão: vídeo `av1 > vp9 > hevc > h264`; áudio `eac3 > aac > heac > xhe-aac > ac3 > opus > flac > mp3`) e indicador `#epCodecInfo`.
  - **HLS (`hls.js`) e DASH (`dash.js`):** filtragem de níveis/representações e faixas de áudio por codec suportado; fallback automático para H.264+AAC em erro fatal de codec; overlay/aviso claro quando o navegador/SO não tem decoder (ex.: HEVC ou E-AC-3 no Chrome desktop).
  - **HTML5 nativo e arquivos locais:** detecção de hints por URL/extensão/MIME, suporte a `opts.sources` (escolhe a primeira fonte compatível) e overlay de codec não suportado.
  - **Netflix/DRM (sem bypass):** o Edge Player envia `codec_pref` e `codecs` ao Portal Engine (`POST /player/open`) e exibe os codecs suportados no navegador; a negociação (H.264/VP9/AV1/HEVC + AAC/E-AC-3/xHE-AAC) ocorre no player oficial na borda.
- **Portal Engine local (`portal_engine/player_manager.py`, `portal_engine/tests/test_player_streams.py`):**
  - `detect_codec_hints(url, mime)`, constantes `CODEC_VIDEO`/`CODEC_AUDIO`/`CODEC_DRM`/`MIME_CODEC_HINTS`/`CODEC_EXT_HINTS`/`CODEC_PATTERNS` e `CODEC_PROBE_JS` injetado no Chromium da janela oficial (`browser_codecs`).
  - `/player/info` expõe `codecs` (`video`/`audio`/`labels`/ordem automática/nota) e `codec_capabilities`; capabilities incluem `codecs-avc-vp9-av1-hevc`, `codecs-aac-eac3-xhe-aac` e `codec-hints`.
  - `/player/register`, `/player/resolve`, `/player/import` e `/portals/{id}/video` propagam `codecs`, `codec_hints`, `video_codec`, `audio_codec`, `codec_pref` e `codec_note`; `/player/open` aceita `codec_pref`/`codecs`, adiciona `--autoplay-policy=no-user-gesture-required` e `--enable-features=PlatformHEVCDecoderSupport` (quando HEVC/HDR) e retorna `browser_codecs`.
- **Supabase (`supabase/functions/media-stream/index.ts`, `supabase/functions/_shared/portal.ts`):**
  - `media-stream` com as mesmas constantes/hints de codecs, propagando `codecs`/`codec_hints`/`video_codec`/`audio_codec`/`codec_pref`/`codec_note` em `register`, `resolve`, `stream`, `info` e `import`; DRM/Netflix retorna a lista de codecs negociáveis e `codec_note`.
  - `portalStream` em `_shared/portal.ts` retorna `codecs`/`codec_hints`/`codec_note` para portais DRM; Edge Function `portal-credentials` republicada.
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.102; HTML embutido reconstruído via `build_web.py` (`agent_html.h` gzip 343.509 bytes / HTML 1.253.574 bytes; `setup_html.h` gzip 7.931 bytes / HTML 20.223 bytes; ASCII puro e JS validado).
### Verificação
- `python firmware/scripts/build_web.py` OK (ASCII puro, LF, JS validado).
- Testes Node: `test_edge_player_0_8_101.mjs` **ALL EDGE PLAYER TESTS PASSED**; `test_edge_player_codecs_0_8_102.mjs` **ALL EDGE PLAYER CODEC TESTS PASSED** (Chrome/Safari/All, `MediaCapabilities`, HLS níveis/faixas/fallback, DASH representações/faixas/fallback, nativo/overlay/múltiplas fontes, `epDetectSource`, Netflix overlay + payload `/player/open`, stream resolve HEVC, marcadores HTML).
- Testes Python: `portal_engine.tests.test_player_streams` **8/8 OK** (0,78 s, incluindo `test_08_codecs_hints_and_open_window`); `test_auth_challenges` + `test_auto_service` **9/9 OK** (115,7 s); `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Sintaxe TypeScript: `node --check supabase/functions/media-stream/index.ts` OK; `node --check supabase/functions/_shared/portal.ts` OK.
- Portal Engine local (`127.0.0.1:8790`) reiniciado e validado ao vivo: `/health` 200; `/player/info` 200 com 17 capabilities (incluindo `codecs-avc-vp9-av1-hevc`, `codecs-aac-eac3-xhe-aac`, `codec-hints`) e `codecs.video`/`codecs.audio`; `/player/register` + `/player/resolve` com `filme_hevc_eac3.mp4` retornaram `video_codec=hevc`, `audio_codec=eac3`, `codec_hints=[hevc,hdr,eac3]` e `codec_pref`; `/portals/portal_002/video` retornou `codecs` DRM (`h264,vp9,av1,hevc,hdr,aac,eac3,xhe-aac`) e `codec_note`.
- Supabase: `media-stream` e `portal-credentials` publicadas em produção (`--no-verify-jwt`).
- Build PlatformIO `esp32s3` OK (RAM 33,2%, Flash 92,1%, `firmware.bin` 1.835.104 bytes, sha256 `0ee6269620334b069e46fa89ac3abf20e2cc2025b260ddc5c6894a7094ff829c`).
- OTA 0.8.102 aplicada via LAN `192.168.0.15` (`verified: true`) e verificada ao vivo: `/api/status` `fw=0.8.102`, `state=connected`, `selected_model=gemini-2.5-flash`, 42 modelos; HTML live 1.253.941 chars, 44/44 marcadores (incluindo `epCodecVideo`, `epCodecAudio`, `epCodecInfo`, `epDetectCodecs`, `epCodecReport`, `epApplyHlsCodec`, `epApplyDashCodec`, `epTryHlsFallback`, `epTryDashFallback`, `epShowCodecOverlay`, `mp4a.40.42`, `ec-3`, `hvc1`, `av01`, `vp09`), `non_ascii_bytes: 0`; `/api/stream?action=info` 200; `list` 200; `register` MP4 HEVC/E-AC-3 200 (`mode=native`, `video_codec=hevc`, `audio_codec=eac3`, `codec_hints=[hevc,hdr,eac3]`); `GET /api/stream?id=...` 200 com `codec_pref={video:hevc,audio:eac3}`; `delete` 200; `register` HLS 200 (`codec_hints` com todos os 13 codecs); `GET /api/stream?id=...` HLS 200 (`mode=hls`, `codec_pref={video:av1,audio:aac}`); `delete` 200; `GET /api/stream?action=portal&portal_id=netflix` 200 (`mode=portal_browser`, `drm=true`, `codecs=[h264,vp9,av1,hevc,hdr,aac,eac3,xhe-aac]`, `codec_note` presente); `list` final `count=0`. Release GitHub `v0.8.102`.

## [0.8.101] — 2026-12-27
### Adicionado / Corrigido
- **Edge Player na conversa (`firmware/web/agent.html`, `firmware/src/agent_html.h`, `firmware/src/main.cpp`):**
  - Novo painel lateral **Player** (`#edgePlayer`) dockado à direita da conversa, redimensionável e minimizável, aberto pelo botão **Player** no rodapé, pelos comandos `/player`, `/video`, `/stream` e `/netflix`, por botões **Player** em links/marcadores de vídeo (`[[canalqb_video:ID]]`, `[[canalqb_stream:ID]]`) ou ao colar/anexar um arquivo de vídeo/áudio/legenda.
  - **Formatos suportados:** HTML5 nativo (MP4, WebM, OGG, MOV, M4V, MKV, TS, AVI, FLV, 3GP, M2TS, MP3, M4A, WAV, FLAC, AAC, OPUS), HLS `.m3u8` (`hls.js` via CDN com fallback nativo), DASH `.mpd` (`dash.js` via CDN), YouTube, Vimeo, Twitch, Dailymotion, Google Drive (`drive.google.com/file/d/ID`, `drive:ID`), streams de portais e arquivos locais (object URL + upload Drive/biblioteca + `POST /api/stream`).
  - **Recursos:** play/pause, seek, tempo, volume/mudo, velocidade, legendas `.vtt`/`.srt` (SRT convertido para VTT em JS), Picture-in-Picture, Document Picture-in-Picture, fullscreen, fila/playlist, drag & drop, copiar URL para o ESP32 e abrir o Portal Engine.
  - **Netflix e sites com DRM:** sem bypass de DRM nem iframe forçado. O botão **Netflix**/`/netflix` abre o player oficial na borda direita da tela (via `POST /player/open` no Portal Engine local com a sessão autenticada do portal, ou popup `window.open` posicionado na borda), mantendo o chat visível.
  - **Integração no chat:** marcadores `[[canalqb_video:ID]]` e `[[canalqb_stream:ID]]` ganham botões **Player** e **ESP32**; URLs de mídia em mensagens viram link com botão **Player**; anexos de vídeo/áudio abrem no player; a lista de portais ganhou botão **Player**.
- **Streams consultáveis pelo ESP32 (`/api/stream`, `media-stream`, `portal-credentials`):**
  - Firmware: `GET /api/stream` (`action=info`, `list`, `resolve`, `portal&portal_id=...`, `play=1`/`redirect=1` com 302 para a origem) e `POST /api/stream` (`list`, `register`, `resolve`, `delete`, `import`, `portal_video`), corpo até 24 KB, `import` com timeout de 90 s.
  - Supabase: nova Edge Function `media-stream` (`esp32.media_streams`, migração `0028_media_streams.sql` com grants para `service_role`) e ação `stream`/`video` em `portal-credentials` (aceita `id`, `portal_id`, slug ou nome do portal).
  - Portal Engine local (`portal_engine/player_manager.py`, `portal_engine/api.py`): rotas `/player/info`, `/player/register`, `/player/streams`, `/player/resolve`, `/player/open`, `/player/windows`, `/player/import`, `/player/stream/{id}` (arquivo importado com `Range`/206 e 416), `/player/proxy` (`Range`/206 com bloqueio de hosts locais/metadados) e `/portals/{id}/video`.
- **Acesso aos elementos dos portais e Netflix (`portal_engine/`, `supabase/functions/_shared/portal.ts`, `portal-credentials`):**
  - `genericPortalBrowse`/`genericPortalLogin` passam a extrair o conteúdo real da página (não apenas `<head>`/polyfills), detectar SPA/DRM e retornar `mode`, `open_url` e catálogo de `elements` (button, link, input, select, heading, form, tab, checkbox, textarea, label).
  - `detect_auth_challenge` ignora o badge invisível do reCAPTCHA (elimina falso positivo de CAPTCHA na Netflix) e `POST /portals/{id}/inspect` salva `elements_catalog` nas páginas.
  - `GET /portals` usa contagens leves (`portal_counts` com `COUNT(*)`), respondendo em ~0,03 s mesmo com 26 mil elementos no banco local.
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.101; HTML embutido reconstruído via `build_web.py` (`agent_html.h` gzip 336.983 bytes / HTML 1.227.710 bytes; `setup_html.h` gzip 7.931 bytes / HTML 20.223 bytes; ASCII puro e JS validado).
### Verificação
- `python firmware/scripts/build_web.py` OK (ASCII puro, LF, JS validado).
- Testes Node: `test_edge_player_0_8_101.mjs` **ALL EDGE PLAYER TESTS PASSED**; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Testes Python: `portal_engine.tests.test_player_streams` **7/7 OK**; `test_auth_challenges` + `test_auto_service` **9/9 OK**.
- Portal Engine local reiniciado em `127.0.0.1:8790`: `GET /portals` em 0,03 s, `portal_002` (Netflix) `status=analyzed`, `requires_admin=false`, `auth_pending=false`, 42 páginas e 6.253 elementos; `GET /portals/portal_002/elements?limit=10` retorna elementos reais; `GET /player/info` lista as 14 capacidades.
- Supabase: migração `0028_media_streams.sql` aplicada; Edge Functions `media-stream` e `portal-credentials` publicadas (`--no-verify-jwt`).
- Build PlatformIO `esp32s3` OK (RAM 33,2%, Flash 91,7%, `firmware.bin` 1.828.592 bytes, sha256 `187bc210ba972365f814bb45e24ea7abd2c236a7305826b68af8aee36e198141`).
- OTA 0.8.101 aplicada e verificada ao vivo: `/api/status` `fw=0.8.101`, `state=connected`, `heap=52812`, `max_alloc=14324`, `selected_model=gemini-2.5-flash`, 42 modelos; HTML live 1.228.077 chars, 29/29 marcadores, `non_ascii_bytes: 0`; `/api/stream?action=info` 200; `list` 200; `register` HLS 200 (`[[canalqb_stream:st_...]]`); `GET /api/stream?id=...` 200 (`mode=hls`, `esp32_url`); `delete` 200; `GET /api/stream?action=portal&portal_id=netflix` 200 (`mode=portal_browser`, `drm=true`, `open_url=https://www.netflix.com/br/`). Release GitHub `v0.8.101`.

## [0.8.100] — 2026-12-27
### Adicionado / Corrigido
- **Botão Chat inicia uma nova sessão (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - `goChat()` (botão **Chat** da sidebar) agora fecha painéis/modais e, quando não há resposta em andamento (`busy`), chama `newChat()`: limpa o histórico em RAM via `POST /api/clear`, reseta `curSessId`/`curSessTitle`/sessão MCP/artefatos/canvas, limpa a busca, atualiza sessões e foca `#q`. Durante uma resposta em andamento exibe `Aguarde a resposta atual terminar` e preserva a sessão atual.
- **Menu `/` de comandos MCP travado em "Carregando comandos MCP..." (`firmware/src/main.cpp`, `firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - **Causa raiz no firmware:** `/api/mcp` (`httpsMcpPostHandler`) lia a resposta inteira do Supabase em um único `String` via `HTTPClient::getString()`; com o heap fragmentado (~54 KB livre / `max_alloc` ~14 KB) e a resposta `list` de ~25,9 KB (4 servidores, 110 ferramentas), a leitura truncava em 13.880 bytes e o proxy devolvia `{"ok":false,"error":"resposta do servidor MCP incompleta ou invalida (13880 bytes...)", "truncated":true}`, deixando o menu `/` sem os comandos MCP.
  - **Correção no firmware:** novo `JsonForwardStream` + `HTTPClient::writeToStream()` em `httpsMcpPostHandler` repassa a resposta JSON do Supabase em chunks (`Transfer-Encoding: chunked`) diretamente ao navegador, sem alocar a resposta inteira em um `String`; mantém `TlsGuard`, renovação de token em HTTP 401, fallback de erro JSON quando não há bytes e validação dos delimitadores externos `{...}`/`[...]` com log de aviso se incompleto.
  - **Causa raiz no frontend:** `loadMcp()` retornava imediatamente quando `mcpLoading` já era `true` (ex.: `sideLoadAll`/`bgLoadHeavy` em andamento), fazendo `afterMcpLoadForSlash()` zerar `slashLoading` antes da conclusão e não atualizar o menu quando o carregamento real terminava; `loadMcp()` também não atualizava `updateSlashMenu()` no `finally`, não tinha timeout e `loadLocalTree()` marcava `mcpLoadedAt` mesmo com `mcpServers: []`.
  - **Correção no frontend:** `loadMcp()` guarda a promise em `mcpLoadPromise` e a devolve em chamadas concorrentes; `mcpApi(payload, timeoutMs)` usa `AbortController` + `Promise.race` (timeout de 30 s no `loadMcp`); o `finally` de `loadMcp()` atualiza `updateSlashMenu()`/`renderMcpHelpList()` quando o menu `/` ou a ajuda MCP estão abertos; `afterMcpLoadForSlash()` atualiza `slashMcpTriedAt` para evitar retry em loop após falha; o menu `/` e a ajuda MCP exibem `Falha ao carregar comandos MCP (...)` quando `mcpLastError` existe; `loadLocalTree()` só marca `mcpLoadedAt` quando há servidores no cache.
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.100; HTML embutido reconstruído via `build_web.py` (`agent_html.h` gzip 321.952 bytes / HTML 1.169.855 bytes; `setup_html.h` gzip 7.931 bytes / HTML 20.223 bytes; ASCII puro e JS validado).
### Verificação
- `python firmware/scripts/build_web.py` OK (ASCII puro, LF, JS validado).
- Testes Node: `test_gochat_0_8_100.mjs` **30/30 PASS**, `test_slash_mcp_0_8_100.mjs` **58/58 PASS**, `test_slash_menu_0_8_78.mjs` OK, `test_fa_icons_0_8_93.mjs` **132/132 PASS**, `test_bg_sync_0_8_92.mjs` **98/98 PASS**, `test_whatsapp_auth_btn_0_8_91.mjs` **27/27 PASS**, `test_side_drive_0_8_90.mjs` **38/38 PASS** e `test_mcp_oauth_0_8_89.mjs` **44/44 PASS**; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Build PlatformIO `esp32s3` OK (RAM 33,2%, Flash 90,5%, `firmware.bin` 1.804.144 bytes, sha256 `60668744d49e4c2e9bb379ecd26b6afe724e670b04cdb64900c3f4ace53002a3`).
- OTA 0.8.100 aplicada e verificada ao vivo: `/api/status` `fw=0.8.100`, `state=connected`, `heap=96536`, `max_alloc=42996`, `selected_model=gemini-2.5-flash`, 42 modelos; HTML live 1.170.222 chars, 19/19 marcadores, `non_ascii_bytes: 0`; `/api/mcp` `list` → HTTP 200, **25.913 bytes**, JSON válido em 5,09 s, 4 servidores (`base44` 36 tools/13 executáveis, `base44_2` 36/0, `fal_ai` autorizar 0, `fal_ai_2` 38/0). Release GitHub `v0.8.100`.

## [0.8.99] — 2026-12-27
### Corrigido
- **Posts e documentos no WhatsApp nunca mais respondidos em áudio; Master Rules 9.6 aplicado nas conversas do WhatsApp (`supabase/functions/_shared/whatsapp.ts`, `supabase/functions/_shared/master_rules.ts`, `supabase/functions/whatsapp-webhook/index.ts`, `supabase/functions/_shared/image_engine.ts`, `supabase/functions/doc-job/index.ts`):**
  - **Diagnóstico do caso relatado:** a mensagem *"não preciso do áudio, crie um post sobre chocolate, e me envie os arquivos HTML, MD JSON"* (26/12 00:45 UTC) foi anterior ao deploy 0.8.97/0.8.98 (27/12 06:32/06:45 UTC), quando o roteamento de post ainda não existia. Além disso, `isTextModeRequest` não reconhecia a negação *"não preciso do áudio"* e `isVoiceModeRequest` classificava a frase como pedido de voz pela regra genérica `\b(audio|voz)\b`, mantendo `reply_mode_pref = 'audio'` na sessão.
  - **Modo texto/voz (`_shared/whatsapp.ts`):** `isTextModeRequest` passou a reconhecer negações explícitas (*"não preciso do áudio"*, *"não precisa me enviar áudio"*, *"não quero áudio"*, *"sem áudio"*, *"dispenso áudio"*, *"pare de mandar áudio"*, *"não responda falando"*, *"me responda em texto"*, *"me envie os arquivos"* etc.); `isVoiceModeRequest` deixou de casar qualquer menção casual a "áudio"/"voz" e exige contexto de pedido de voz (*"grave em áudio"*, *"responda em áudio"*, *"mande um áudio"*, *"quero ouvir sua voz"*, *"em áudio"* etc.).
  - **Detecção de post/documento (`_shared/whatsapp.ts`, `_shared/master_rules.ts`):** `isWhatsAppPostRequest` ampliado (postagem/blogpost, entrega explícita dos arquivos HTML/MD/JSON de um post); novo `isWhatsAppDocRequest` detecta criação/entrega de arquivos e documentos (HTML, MD, JSON, CSV, PDF, XLSX, relatório, planilha, etc.) ignorando perguntas e pedidos de leitura/análise; `isDocMode` ampliado com os mesmos verbos/objetos, entrega/exportação de arquivos e pedido direto por arquivo (*"quero um arquivo csv com meus gastos"*), mantendo exclusão de perguntas e análises.
  - **Precedência no webhook (`whatsapp-webhook/index.ts`):** `isPostReq`, `isDocReq` e `docLikeReq` são calculados antes da preferência de sessão; pedidos de documento/post forçam `wantsText = true` e `reply_mode_pref = 'text'`, desligam `voicePromptActive` e não são interceptados por `runImageIntent`; `desiredMode = 'document'` continua tendo precedência absoluta sobre áudio/texto.
  - **Tratamento de falhas do `doc-job`:** falha no `insert` em `esp32.doc_jobs` agora é logada (`whatsapp doc-job insert falhou`); o disparo `continue_internal` usa `await` com 2 tentativas (15 s cada), registra `whatsapp doc-job nao iniciou` e avisa o usuário em texto (nunca em áudio) se não iniciar.
  - **Master Rules 9.6 no WhatsApp:** pedidos de post completo continuam roteados ao `doc-job` (que carrega o texto integral via `getMasterRulesText`/`trimMasterRules` e gera HTML/MD/JSON + imagens); para os demais pedidos de documento (`isDocReq`), o `whatsapp-webhook` agora injeta o texto integral do Master Rules 9.6 no `system prompt`, com `maxTokens: 8192`, deadline ampliado (`long: true`, 55 s / 28 s por tentativa) e instrução para entregar apenas os blocos de código nomeados, sem saudação/preâmbulo.
  - **Entrega dos arquivos protegida contra timeout das imagens (`_shared/image_engine.ts`, `doc-job/index.ts`):** `ImageGenOptions.timeoutMs` limita cada geração/download (inclusive `genAiHorde`), e o `doc-job` usa orçamento próprio (`min(deadline - 15000, agora + 35000)`) para nunca consumir os últimos 15 s necessários para salvar o job e entregar os arquivos HTML/MD/JSON no WhatsApp/Drive.
- **Documentação:** `CHANGELOG.md`, `referencias_solicitacoes.md` e `docs/WHATSAPP.md`.
### Verificação
- Testes Node (`test_whatsapp_post_9_6_0_8_99.mjs`): **9/9 PASS** (frase exata do usuário, negações de áudio, pedidos reais de voz, menções casuais, detecção de post/documento e não-disparo em perguntas/análises, `trimMasterRules`/`buildDocSystemPrompt` com 9.6, `docParseFences` com `html:`/`markdown:`/`json:`, precedência documento > `[AUDIO]`, envio de 3 documentos + imagem sem áudio).
- Regressão: `test_whatsapp_doc_files_0_8_97.mjs` **6/6 PASS** e `test_doc_thumbnails_gen_0_8_98.mjs` **4/4 PASS** (incluindo geração real 16:9 no Pollinations com 96.208 bytes).
- `esbuild` OK para `doc-job` (303,6 KB), `image-engine` (140,0 KB), `whatsapp-webhook` (373,3 KB) e `ai-router` (310,0 KB, a partir do HEAD preservando `PROVIDER_RANK`); `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Edge Functions republicadas e verificadas em produção: `whatsapp-webhook` v36, `doc-job` v6, `ai-router` v40, `image-engine` v9 e `whatsapp-config` v16 (todas `ACTIVE`, `verify_jwt=false`, strings novas presentes nos bodies).
- Alteração exclusivamente de backend (sem alteração de firmware ou HTML embutido).

## [0.8.98] — 2026-12-27
### Adicionado / Melhorado
- **Geração automática das imagens do JSON de thumbnails no comando "Criar post" (`supabase/functions/doc-job/index.ts`, `supabase/functions/_shared/image_engine.ts`):**
  - `extractThumbnailPrompts` (`_shared/image_engine.ts`) extrai os prompts dos 6 formatos de `post-{slug}-thumbnails.json` (`formato_16x9`, `formato_1x1`, `formato_9x16`, `formato_4x5`, `formato_191x1`, `formato_2x3`) com dimensões proporcionais (`resolveDimsFromAspect`, múltiplas de 64 até 1024 px).
  - Na finalização do `doc-job`, o servidor gera automaticamente as imagens desses prompts usando estritamente a política **`FREE_ONLY`** (`allowPaid: false` — nunca consome saldo pago sem autorização), respeitando o orçamento de tempo da invocação, salva na Biblioteca do Drive (`CanalQb_AI/biblioteca/imagens/`), anexa os marcadores `[[canalqb_img:<fileId>]]` no `result_text` entregue ao chat do ESP32 e envia cada imagem gerada diretamente no WhatsApp (`sendWhatsAppImage`) logo após os 3 documentos do post.
- **Evolução do Motor Universal de Imagens (`supabase/functions/_shared/image_engine.ts`):**
  - Novo fornecedor gratuito comunitário **`ai_horde`** (AI Horde, `aihorde.net/api/v2/generate/async` → `check` → `status`, chave anônima `0000000000` ou chave própria, prioridade 220, teste via `/status/models`).
  - Política `providerPolicy` (`free_only` / `free_preferred` / `user_selected`) e `allowPaid` em `generateImage`, suporte a proporção/dimensões (`width`/`height`/`aspectRatio`/`negativePrompt`) em Cloudflare, Pollinations e AI Horde, e metadado `mcpUrl: https://gen.pollinations.ai/mcp/pollinations` no catálogo.
- **Documentação:** `docs/IMAGENS.md`, `CHANGELOG.md` e `referencias_solicitacoes.md`.
### Verificação
- Testes Node (`test_doc_thumbnails_gen_0_8_98.mjs`): **4/4 PASS** (extração dos 6 formatos, bloqueio `FREE_ONLY` de provedores pagos + 16:9 no Pollinations, fallback assíncrono `ai_horde`, geração real ao vivo de imagem 16:9 de chocolates).
- `esbuild` OK para `doc-job` (300,7 KB), `image-engine` (139,6 KB), `whatsapp-webhook` (264,5 KB) e `ai-router` (308,1 KB, a partir do HEAD preservando `PROVIDER_RANK`); 4 Edge Functions republicadas em produção.
- Alteração exclusivamente de backend (sem alteração de firmware ou HTML embutido).

## [0.8.97] — 2026-12-27
### Corrigido / Adicionado
- **Criação de posts e documentos pelo WhatsApp entregue como arquivos (não em áudio) (`supabase/functions/_shared/whatsapp.ts`, `supabase/functions/doc-job/index.ts`, `supabase/functions/whatsapp-webhook/index.ts`):**
  - **`sendWhatsAppDocument` (`_shared/whatsapp.ts`):** envia documentos reais pela WhatsApp Cloud API (`/{phone_number_id}/media` + `type: "document"`), usando `text/plain` no upload para arquivos de texto/código/markup (evitando recusa da Meta para `text/html`/`text/markdown`) enquanto preserva o `filename` original (`post-{slug}.html`, `metadados-{slug}.md`, `thumbnails-{slug}.json`, `.csv`, etc.) e `application/pdf` para PDFs.
  - **Posts completos pelo WhatsApp via `doc-job` (Master Rules 9.6):** `isWhatsAppPostRequest` detecta pedidos como *"crie um post sobre chocolates"* (mesmo quando enviados por áudio ou com resposta em voz ativa), envia aviso imediato de criação, enfileira o job em `esp32.doc_jobs` com `whatsapp_delivery` e dispara `doc-job` (`action: 'continue_internal'`). O `doc-job` se auto-continua entre invocações até concluir, salva os 3 arquivos na Biblioteca do Drive (`CanalQb_AI/biblioteca/`) e entrega `post-{slug}.html`, `metadados-{slug}.md` e `thumbnails-{slug}.json` diretamente como documentos no WhatsApp.
  - **Outros documentos/arquivos (`isDocMode` + `docParseFences`):** pedidos de planilhas CSV, JSON, HTML, relatórios Markdown ou respostas com blocos de código nomeados nunca são convertidos em áudio no WhatsApp; cada arquivo extraído é enviado como documento via `sendWhatsAppDocument` e salvo na Biblioteca do Drive.
### Verificação
- Testes Node (`test_whatsapp_doc_files_0_8_97.mjs`): **6/6 PASS** (`isWhatsAppPostRequest`, `isDocMode`, `docParseFences`, `sendWhatsAppDocument` para HTML/MD/JSON e PDF).
- `esbuild` OK para `doc-job` e `whatsapp-webhook`; Edge Functions `doc-job` e `whatsapp-webhook` republicadas em produção.
- Alteração exclusivamente de backend (sem alteração de firmware ou HTML embutido).

## [0.8.96] — 2026-12-27
### Melhorado
- **Melhorias do Motor TTS baseadas em `leitura/Plano_Implementacao_TTS_CanalQb.txt` (`supabase/functions/_shared/audio.ts`, `supabase/functions/_shared/voice/voice_audio_processor.ts`, `supabase/functions/_shared/voice/voice_config.ts`, `supabase/functions/_shared/voice/voice_orchestrator.ts`, `supabase/functions/tts/index.ts`, `ferramentas/tts-local-agent.py`):**
  - **Pré-processamento de texto pt-BR (Fase 7):** `normalizeTextForSpeechPtBr` em `_shared/audio.ts` expande moedas (`R$`, `US$`, `€`), datas (`DD/MM/AAAA`), horas (`HH:MM`), porcentagens, unidades (`°C`, `km/h`, `kWh`, `GHz`, `MHz`, `GB`, `MB`, `KB`, `ms`), e-mails, URLs e siglas/termos comuns (`ESP32-S3`, `nº`, `etc.`, `ex.:`), evitando cortar palavras ao truncar.
  - **Normalização segura de PCM (Fase 6):** `normalizePcmSafe` em `voice_audio_processor.ts` uniformiza o volume do PCM concatenado com ganho máximo seguro (9 dB) e soft-limiter suave acima de 0,92, sem amplificar silêncio.
  - **Catálogo de modelos locais ampliado (Fases 1 e 3):** `VOICE_PROVIDER_CATALOG` e `LOCAL_OK_IDS` agora incluem `kokoro_local` (atualizado para `http://127.0.0.1:8782/v1/audio/speech`, links oficiais e vozes `pf_dora`/`pm_alex`/`pm_santa`), `piper_local`, `qwen3_tts_local`, `chatterbox_local` e `cosyvoice_local`, com licenças e limites honestos.
  - **Métricas de síntese sem dados sensíveis (Fase 14):** `tts/index.ts` expõe `X-TTS-Duration-Ms` e `X-TTS-Chars` nos headers.
  - **Motor TTS Local gratuito em CPU (`ferramentas/tts-local-agent.py`):** interface única `TtsBackend`, registro completo dos modelos, backends `kokoro` (ONNX), `piper` e fallback offline nativo `windows_sapi`, fila com concorrência 1, API local em `127.0.0.1:8782` (`/tts/health`, `/tts/models`, `/tts/voices`, `/tts/synthesize`, `/v1/audio/speech` compatível com OpenAI/CanalQb, `/tts/models/{id}/load|unload`), `--diagnose` e `--self-test` com os 12 casos pt-BR da Fase 13.
- **Documentação:** criado `docs/TTS_LOCAL.md` e atualizado `README.md` com listas separadas de modelos na nuvem vs PC local (Fase 15).
### Verificação
- `python ferramentas/tts-local-agent.py --diagnose` e `--self-test`: **12/12 OK** no Windows 11 (12 CPUs, 15,7 GB RAM, RTF 0,18–0,722, WAVs de 260 KB a 952 KB).
- Testes Node (`test_tts_plan_0_8_96.mjs`) + `esbuild` OK para `tts` (684,0 KB), `whatsapp-webhook` (244,5 KB) e `voice-config` (143,6 KB); `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos); Edge Functions `tts`, `whatsapp-webhook` e `voice-config` republicadas em produção.
- Correção/melhoria de backend e agente local Python (sem alteração de firmware ou HTML embutido).

## [0.8.95] — 2026-12-27
### Corrigido
- **Fallback automático de geração de áudio (TTS) em cota excedida (`supabase/functions/_shared/audio.ts`, `supabase/functions/_shared/voice/voice_adapters.ts`, `supabase/functions/_shared/voice/voice_orchestrator.ts`, `supabase/functions/tts/index.ts`, `supabase/functions/whatsapp-webhook/index.ts`):**
  - **Rotação de chaves e modelos Gemini:** `synthesizeSpeechPcm` e `synthesizeSpeechMp3` agora aceitam múltiplas chaves Gemini (env + chaves ativas cadastradas para o dispositivo em `user_model_credentials` via `loadDeviceGeminiKeys`), com cooldown por par `(chave, modelo)` e inclusão de `gemini-2.5-flash-preview-tts` na cadeia (`gemini-3.8-flash-lite-tts` → `gemini-3.8-flash-tts` → `gemini-3.1-flash-tts-preview` → `gemini-2.5-flash-preview-tts`); erros de chave/cota de billing (`401`/`403`/`check your plan and billing`) pulam imediatamente para a próxima chave sem desperdiçar tempo nos demais modelos da mesma chave.
  - **Fallback entre todos os provedores de voz configurados:** `synthSegment` (`voice_orchestrator.ts`) monta a cadeia completa (`buildSynthCandidates`) com o provedor primário seguido dos demais provedores habilitados em ordem de prioridade (`openai`, `elevenlabs`, `groq`, `google_cloud`, `custom_*`, ignorando endpoints `localhost`/`127.0.0.1` na nuvem), permitindo fallback nos dois sentidos (inclusive `gemini` → provedor alternativo quando Gemini estoura cota).
  - **Fallback gratuito automático (Google Tradutor TTS):** quando todos os provedores configurados falham ou estouram cota, `synthesizeTtsSegments` e `synthesizeSpeechMp3` acionam automaticamente `translateSpeechMp3` (com redundância entre `translate.google.com/translate_tts?client=tw-ob` e `translate.googleapis.com/translate_tts?client=gtx`), devolvendo `audio/mpeg` (desativável com `TTS_ALLOW_TRANSLATE_FALLBACK=0`). O `tts/index.ts` não grava resultados do fallback `translate` no `tts_cache`, garantindo que a voz principal volte automaticamente assim que a cota liberar.
  - **WhatsApp aceita MP3 de fallback:** `synthesizeVoiceNoteViaTts` (`whatsapp-webhook/index.ts`) passou a aceitar tanto `audio/ogg` (`OggS`, enviado como nota de voz `voice: true`) quanto `audio/mpeg` (MP3 do gerador alternativo, enviado via `sendWhatsAppAudio` como áudio nativo), evitando cair para texto quando o Gemini estoura cota.
### Verificação
- `esbuild` OK para `tts` (675,0 KB), `whatsapp-webhook` (240,3 KB) e `voice-config` (135,8 KB); Edge Functions `tts`, `whatsapp-webhook` e `voice-config` republicadas em produção.
- Testes Node (`test_tts_fallback_0_8_95.mjs`): **6/6 PASS** (rotação de chave Gemini em 429/billing → OGG; Gemini 429 → Groq configurado → OGG; Gemini 429 sem outro provedor → Google Tradutor gratuito MP3; redundância `tw-ob` → `gtx`; flag `TTS_ALLOW_TRANSLATE_FALLBACK=0`; teste ao vivo com o texto real do usuário gerando 274.752 bytes de MP3).
- Correção exclusivamente de backend (Edge Functions `tts`, `whatsapp-webhook` e `voice-config` + `_shared`); nenhuma alteração de firmware ou HTML embutido.

## [0.8.94] — 2026-12-27
### Corrigido
- **Geração de imagens — fallback gratuito Pollinations e correção do Hugging Face (`supabase/functions/_shared/image_engine.ts`):**
  - **Pollinations habilitado por padrão como fallback gratuito (prioridade 200):** `defaultProviderConfig`/`normalizeProviderConfig`/`loadImageConfig` ligam `pollinations` (e `wikimedia` na pesquisa) por padrão e migram configs antigas com `enabled:false` sem `updated_at`/token/endpoint; `enabled:false` explícito continua sendo respeitado. Sem token, `genPollinations` tenta primeiro `image.pollinations.ai/prompt/...` (1024x1024 grátis, 200 `image/jpeg`); com token `sk_`, tenta primeiro `gen.pollinations.ai/image/...` com `Authorization: Bearer`.
  - **Hugging Face Router (corrige HTTP 410 de `hf-inference`):** `genHuggingFace` consulta `https://huggingface.co/api/models/{model}?expand[]=inferenceProviderMapping` (cache de 10 min) e roteia conforme o provedor compatível (`hf-inference`, `fal-ai`, `replicate`, `wavespeed`), filtrando `status: live` e `task: text-to-image`; `FLUX.1-schnell`/`FLUX.1-dev` passam por `fal-ai`/`replicate`/`wavespeed` e `stabilityai/stable-diffusion-3-medium-diffusers` usa `hf-inference`. `FLUX.2-klein-4B` (image-to-image) foi removido do catálogo; endpoint personalizado mantém o formato legado `{inputs, parameters}`.
  - **Detecção de saldo/cota e resumo de erros:** `isAuthError` reconhece `Exhausted balance`, `User is locked`, `insufficient balance/credits/funds/quota`, `exceeded your current quota ... billing`, `payment required`, `resource_exhausted` (além de 401/402/403), interrompendo tentativas repetidas no mesmo provedor; `generateImage`/`generateVideo` guardam 1 erro por provedor (até 4) em vez de repetir 3 modelos do mesmo provedor.
  - **Teste Cloudflare Workers AI:** `testImageProvider` valida primeiro `GET accounts/{account_id}/ai/models/search?per_page=1` (token restrito a Workers AI funciona mesmo quando `user/tokens/verify` retorna 401) e mantém `user/tokens/verify` como fallback.
- **Documentação:** `docs/IMAGENS.md` (Pollinations, Hugging Face Router, fallback/saldo, teste Cloudflare e testes), `CHANGELOG.md` e `referencias_solicitacoes.md`.
### Verificação
- `esbuild` OK para `image-engine`, `whatsapp-webhook` e `ai-router` (este a partir do HEAD `60e9986`, preservando `PROVIDER_RANK`); Edge Functions `image-engine`, `whatsapp-webhook` e `ai-router` republicadas em produção.
- Testes Node: `test_image_fallback_0_8_94.mjs` **46/46 PASS**; geração ao vivo com Pollinations retornou `image/jpeg` 1024x1024 (62.586 bytes); sondagem Cloudflare Workers AI `ai/models/search` retornou 200 `success:true` (54 modelos).
- Correção exclusivamente de backend (Edge Functions + `_shared`); nenhuma alteração de firmware ou HTML embutido.

## [0.8.93] — 2026-12-26
### Alterado
- **Ícones Font Awesome Solid embutidos e botões icon-only (`firmware/web/agent.html`, `firmware/web/setup.html`, `firmware/src/agent_html.h`, `firmware/src/setup_html.h`, `referencias/biblioteca-explorer.html`):**
  - Subset da fonte `fa-solid-900.ttf` (6.5.2) em **woff2 base64** dentro de `<style id="faCss">` com `@font-face`, `.fas` e apenas as classes `fa-*` usadas (128 no agente, 6 no setup e 22 no explorador de referência), sem CDN.
  - Todos os botões de ação (estáticos e dinâmicos) passaram a exibir **apenas o ícone `fas`** com legenda em `data-tip`/`aria-label`/`title`: 223 botões estáticos + 3 links `.act` no `agent.html`, 6 no `setup.html` e 6 estáticos + 3 dinâmicos no `biblioteca-explorer.html`; símbolos/emojis/entidades antigas e SVGs inline foram removidos de `ICON_SVG`, `LIB_TYPES`, `qConfirm`/`qPrompt`, `netIcon`, `renderMcp`, `renderWhatsappReport`, `renderLibraryInto`, `renderNetIntel`, `renderBluetooth`, `renderTickets`, `renderQModList`, `renderModels`, `renderPortals`, `renderSessions`, `renderProjects`, `renderNetwork`, `renderWifiRoaming`, `renderTicketReportTable` e `ticketReportHtml` (relatório standalone com Font Awesome via CDN e botão imprimir icon-only).
  - Sidebar com itens icon-only centralizados (`.it.ic-only`, `.cfgbtn.ic-only`, `.sadd`, `.cmi`, `.sdel`/`.sedit`) mantendo contadores/setas à direita; botões de conteúdo/lista (`.row`, `.qmod-it`, `.atitem`, `.ni-tab`, chips com contador) mantêm o texto ao lado do ícone. `textarea#q` ganhou padding à direita para o botão enviar icon-only e `#qModLabel` virou `sr-only`.
- **Tooltip global com hover no desktop e long-press no mobile (`initTips` em `agent.html`, `setup.html` e `biblioteca-explorer.html`):**
  - Desktop: `mouseover`/`mouseout` mostram/escondem `#qtip`/`.qtip` com clamp na viewport; `title` migra para `data-tip` e `aria-label` é fallback de legenda.
  - Mobile: `pointerdown` (touch/pen) agenda o tooltip para **500 ms**; `pointermove` > 10 px, `pointercancel`, `scroll`, `blur` ou `pointerup`/`touchend` cancelam/escondem; `contextmenu` é bloqueado durante o press e o clique imediato após o long-press é suprimido por **900 ms** (`consumeClick` em captura); fallback para `touchstart`/`touchend`/`touchmove` sem `PointerEvent`.
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.93; HTML embutido reconstruído via `build_web.py` (`agent_html.h` gzip 321.531 bytes / HTML 1.168.344 bytes; `setup_html.h` gzip 7.931 bytes / HTML 20.223 bytes).
### Verificação
- `python firmware/scripts/build_web.py` OK (ASCII puro, LF, JS validado).
- Testes Node: `test_fa_icons_0_8_93.mjs` **132/132 PASS**, `test_bg_sync_0_8_92.mjs` **98/98 PASS**, `test_whatsapp_auth_btn_0_8_91.mjs` **27/27 PASS**, `test_side_drive_0_8_90.mjs` **38/38 PASS** e `test_mcp_oauth_0_8_89.mjs` **44/44 PASS**; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Build PlatformIO `esp32s3` OK (RAM 33,2%, Flash 90,4%, `firmware.bin` 1.802.544 bytes, sha256 `7b3431a83bf252be13818a93f2cd57b15cc714754fcb8151e2b490ab9e5c8ba3`); OTA 0.8.93 aplicada e verificada ao vivo (`/api/status` `fw=0.8.93`, `state=connected`, `selected_model=gemini-2.5-flash`, HTML live 34/34 marcadores, `non_ascii_bytes: 0`); release GitHub `v0.8.93`.

## [0.8.92] — 2026-12-26
### Melhorado
- **Cache local dos recursos pesados em `localStorage['qb_tree']` (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - **MCP:** `saveLocalTree()` agora guarda todos os servidores com suas ferramentas/comandos e permissões (`tools`: `name`, `descricao`, `habilitada`, `exigeAprovacao`), contadores, status, URL, transporte, auth, protocolo, `oauth_redirect_url`, `has_secrets`, `mcpMeta` (`owner_email`, `drive_path`, auditoria) e timestamp (`mcpTs`).
  - **WhatsApp:** o cache guarda o relatório completo (`chat_report` com contadores de envios/recebidas/áudio/texto/erros/sessões, datas `last_message_at`/`last_sent_at` e sessões completas com `closed_at`/`closed_by`), `config` sanitizada via `waSafeCfg()` (sem access token/app secret/refresh token/password), `allowed_numbers` e `recent_messages` (`waTs`).
  - **Portais e Biblioteca:** guarda metadados sanitizados dos portais (sem senha) e a lista da biblioteca do Drive com `libFolderUrl`/`libTs`.
  - `saveLocalTree()` preserva o cache existente quando a memória está vazia e faz fallback compacto se o `localStorage` estourar a cota; `loadLocalTree()` restaura e renderiza imediatamente MCP, WhatsApp (relatório/config/números/mensagens), portais e biblioteca no `boot()` (0 ms).
- **Verificação automática em segundo plano ao abrir a página (`bgSyncTick`/`bgLoadHeavy`):**
  - `boot()` chama `bgSyncTick(true)` imediatamente (em vez de apenas `checkGate()`), verificando/renovando o Google Drive e carregando MCP, relatório do WhatsApp, portais e biblioteca sem exigir clique no menu lateral.
  - `enterAgent()` encadeia `sideLoadAll(false)` → `bgLoadHeavy(false)`.
  - `setInterval(()=>{bgSyncTick(false)},60000)` repete a verificação a cada 1 minuto até sincronizar com o Drive; `visibilitychange` também dispara o ciclo ao voltar para a aba.
  - Guardas de concorrência (`mcpLoading`, `portalsLoading`, `libLoading`, `waRepLoading`, `bgHeavyBusy`, `bgSyncBusy`) evitam chamadas duplicadas; erros transitórios preservam o cache em memória em vez de sobrescrever a tela.
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.92; HTML embutido reconstruído (`agent_html.h`).
### Verificação
- `python firmware/scripts/build_web.py` OK (ASCII puro, LF, JS validado; `agent_html.h` gzip 301.394 bytes / HTML 1.108.643 bytes).
- Testes Node: `test_bg_sync_0_8_92.mjs` **98/98 PASS**, `test_whatsapp_auth_btn_0_8_91.mjs` **27/27 PASS**, `test_side_drive_0_8_90.mjs` **38/38 PASS** e `test_mcp_oauth_0_8_89.mjs` **44/44 PASS**; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Build PlatformIO `esp32s3` OK (RAM 33,2%, Flash 89,4%, `firmware.bin` 1.782.416 bytes, sha256 `f79c145bcc20889eff4a91ff24fbefbfba201d4472fe372f42491fb5f3253159`); OTA 0.8.92 aplicada e verificada ao vivo (`/api/status` `fw=0.8.92`, `state=connected`, `selected_model=gemini-2.5-flash`, 42 modelos; HTML live 24/24 marcadores, `non_ascii_bytes: 0`); release GitHub `v0.8.92`.

## [0.8.91] — 2026-12-26
### Adicionado
- **Botão Pedir novo teste no relatório do WhatsApp (`firmware/web/agent.html`, `firmware/src/agent_html.h`, `supabase/functions/whatsapp-config/index.ts`):**
  - Novo botão **Pedir novo teste** no card do contato/grupo e no cabeçalho do detalhe da sessão no painel **WhatsApp — Relatório de envios** (`sendWhatsappAuthTest`).
  - Nova ação `send_auth_test` na Edge Function `whatsapp-config`: valida o contato direto contra a allowlist ativa (`whatsapp_allowed_numbers`) ou o grupo (`group_enabled !== false`, `chat_id` `@g.us`), envia mensagem personalizada usando o nome exibido do contato (ex.: `Olá, Lokão! Você foi autorizado a usar o ESP32 pelo WhatsApp. Por favor, envie uma nova mensagem agora para validar o acesso.`) e registra o log `whatsapp teste de autorizacao enviado`.
  - Contatos não autorizados (`allowed: false`) não recebem o botão nem o envio; erros da Meta (incluindo janela de 24h/template aprovado) são traduzidos em mensagem amigável e exibidos no painel.
- **Catálogo de modelos gratuitos ampliado (`supabase/migrations/0027_free_models_catalog.sql`, `supabase/functions/device-config/index.ts`, `supabase/functions/ai-router/index.ts`, `supabase/functions/device-keys/index.ts`, `ferramentas/atualizar_modelos_tokenrouter.py`, `firmware/src/main.cpp`):**
  - TokenRouter: 2 modelos gratuitos ativos (`deepseek/deepseek-v4.1-flash-1214-free` e `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free`); o sincronizador agora tenta a chave do arquivo e, se retornar 401, usa em memória as chaves ativas cadastradas pelo admin no painel.
  - OpenRouter: 13 modelos gratuitos `:free` ativados; Gemini: 4 modelos gratuitos adicionados (`gemini-2.5-flash-lite`, `gemini-flash-latest`, `gemma-4-26b-a4b-it`, `gemma-4-31b-it`). Total no banco: 54 modelos ativos gratuitos.
  - Chaves cadastradas pelo admin no painel passam a valer para todo o dispositivo em `device-config`, `ai-router` e `device-keys`, mesmo quando a sessão/navegador atual tem outro `client_id` (priorizando as do `client_id` atual e depois as demais do dispositivo).
  - `device-config` deduplica `model_id` repetido entre provedores e ordena gratuitos primeiro; `ai-router` tenta todos os provedores com chave quando o mesmo `model_id` existe em mais de um provedor (ex.: TokenRouter e OpenRouter).
  - Firmware: `availableModels` ampliado de 25 para 64 modelos (`firmware/src/main.cpp`).
- **Documentação:** `docs/WHATSAPP.md` (ação `send_auth_test` e botão **Pedir novo teste**), `CHANGELOG.md` e `referencias_solicitacoes.md` (#140).
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.91; HTML embutido reconstruído (`agent_html.h`).
### Verificação
- `esbuild` OK para `device-config`, `ai-router`, `device-keys` e `whatsapp-config`; Edge Functions publicadas em produção; migração `0027_free_models_catalog.sql` aplicada; `atualizar_modelos_tokenrouter.py` executado com sucesso (`TokenRouter: usando chave do painel (2 modelo(s))`).
- Teste real via ESP32: `POST /api/chat` com `deepseek/deepseek-v4.1-flash-1214-free` retornou HTTP 200, `ok: true`, `model: deepseek/deepseek-v4.1-flash-1214-free`, `reply: "OK"` (modelo gratuito TokenRouter); `selected_model` restaurado para `gemini-2.5-flash`.
- `python firmware/scripts/build_web.py` OK (ASCII puro, LF, JS validado); testes Node `test_whatsapp_auth_btn_0_8_91.mjs` 27/27, `test_side_drive_0_8_90.mjs` 38/38 e `test_mcp_oauth_0_8_89.mjs` 44/44; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos); build PlatformIO `esp32s3` OK (RAM 33,2%, Flash 89,3%, `firmware.bin` 1.780.256 bytes, sha256 `7a7043309be5689008f986f9a976f11a38769a5534b1b4fbf50b3a9021828783`); OTA 0.8.91 aplicada e verificada ao vivo; HTML live com marcadores; release GitHub `v0.8.91`.

## [0.8.90] — 2026-12-26
### Melhorado
- **Menu lateral (`#side`) sempre carregado com itens e subitens (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Todos os itens do menu lateral (`Chamados`, `Sessões`, `MCP`, `Projetos`, `Rede`, `Bluetooth`, `Biblioteca`, `WhatsApp`) permanecem sempre visíveis desde o `boot()` (removido o `display:none` inicial e a regra CSS/JS que escondia itens e ramos antes/sem login do Drive).
  - `Chamados` agora usa `toggleBranch('Chamados')` com botão rápido `Abrir painel de chamados` no cabeçalho do ramo, alinhado aos demais itens com subitens.
  - Novo carregamento centralizado `sideLoadAll(force)` e `renderSideAll()` acionados automaticamente no `enterAgent()`, sincronizando Sessões, Projetos, MCP, Chamados, WhatsApp e Rede sem exigir que o usuário clique em cada ramo para carregar os contadores e subitens.
  - Cache local `qb_tree` expandido para incluir servidores `mcpServers` e resumo de contatos/sessões `waReport`, restaurados imediatamente em 0 ms no `boot()` via `loadLocalTree()`.
  - Estado dos ramos abertos persistido em `localStorage` (`qb_side_branches`) via `sideSaveBranches()`/`sideRestoreBranches()`.
  - Quando desconectado do Google Drive, abrir qualquer ramo continua funcionando e exibe ação direta `Conectar Google Drive` (`openCfg('drive')`) junto aos dados locais disponíveis.
- **Acesso rápido e lógico às configurações do Google Drive (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Nova aba dedicada **Google Drive** (`#cs-drive`) em Configurações (primeira aba do menu `#cMenu`), abrindo instantaneamente sem aguardar `checkGate()`.
  - Botão dedicado **Google Drive** no rodapé do menu lateral (`#openDriveCfgBtn`) sempre visível, com badge de status ao vivo (`conectado`, `definir pasta`, `verificando...`, `desconectado`) atualizado por `syncSideDrivePill()`.
  - Tag da conta no cabeçalho de Configurações (`#cfgDriveTag`) clicável para abrir direto a aba Google Drive; `openCfg()` (e `Ctrl+,`/`?cfg=1`) abre `Google Drive` quando desconectado e `Geral` quando conectado (`?cfg=drive` abre direto `Google Drive`).
  - Abas dependentes do Drive (`portais`, `whatsapp`, `mcp`, `imagens`, `vocal`) e `openChamados()` sem Drive agora direcionam diretamente para a aba **Google Drive**.
  - Ações centralizadas em `#cs-drive`: status, conta, badge Admin, pasta raiz (`Abrir no Drive`, `Alterar pasta` e campo inline `saveDriveFolderCfg()`), cota, última verificação (`driveRefreshNow()`), conectar/trocar conta, sair, assistente passo a passo (`openGate()`) e botão `Recarregar menu lateral` (`sideLoadAll(true)`).
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.90; HTML embutido reconstruído (`agent_html.h`).
### Verificação
- `python firmware/scripts/build_web.py` OK (`agent_html.h` gzip 298.936 B / HTML 1.098.501 B, ASCII puro, LF, JS validado).
- Testes Node: `test_side_drive_0_8_90.mjs` **38/38 PASS** e `test_mcp_oauth_0_8_89.mjs` **44/44 PASS**; `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos).
- Build PlatformIO `esp32s3`, OTA 0.8.90 aplicada e verificada ao vivo (`/api/status` e HTML live com marcadores), release GitHub `v0.8.90`.

## [0.8.89] — 2026-12-26
### Corrigido
- **OAuth MCP retornando preso no Supabase e abrindo na mesma aba (`firmware/web/agent.html`, `supabase/functions/mcp/index.ts`, `supabase/functions/_shared/mcp.ts`):**
  - **Causa raiz 1 (retorno preso):** o callback da Edge Function `mcp` respondia HTML com `<script>` inline para `postMessage`/`location.replace`, mas o Supabase envia `Content-Security-Policy: default-src 'none'; sandbox` em respostas HTML, bloqueando o script (console: `Blocked script execution ... because the document's frame is sandboxed and the 'allow-scripts' permission is not set`). O usuário ficava na página "MCP autorizado" do Supabase e, ao clicar em "Voltar ao CanalQb", caía na raiz sem retomar o painel MCP.
  - **Causa raiz 2 (mesma aba):** `mcpOpenAuth` abria `window.open` depois de `await mcpApi(...)`/`await mcpRelayReachable(...)`, perdendo o gesto do usuário; o popup blocker retornava `null` e o código caía em `location.href` (mesma aba). O Base44 tentava fechar a aba com `window.close()` e o navegador bloqueava (`Scripts may close only the windows that were opened by them`).
  - **Backend (`supabase/functions/_shared/mcp.ts`, `supabase/functions/mcp/index.ts`):** novo `oauthReturnTarget(res)` sanitiza `return_url` (allowlist de `sanitizeReturnUrl`, fallback `https://esp32.canalqb.com.br/`) e monta `?mcp_oauth=ok|error&mcp_server=...&mcp_error=...`. O callback padrão agora responde **HTTP 302** `Location` para esse destino (sem script inline); `format=json` continua devolvendo JSON (`200`/`400`) e `format=html`/`redirect=0` mantêm a página HTML, agora com `meta refresh` e link "Voltar ao CanalQb" já com os parâmetros `mcp_oauth`.
  - **UI (`firmware/web/agent.html`):** `mcpPreopenAuthWindow()` pré-abre um popup `about:blank` (`qb_mcp_oauth`) **no clique**, antes de `await mcpApi(...)`, preservando o gesto do usuário; `mcpOpenAuth(url, prewin)` navega esse popup para a `auth_url` e, se bloqueado, tenta `window.open(url, '_blank')` (nova aba) antes de cair para a mesma aba. `mcpOpenLastAuth()` e `mcpOpenEsp32Callback()` usam o mesmo fluxo; popups pré-abertos são fechados quando a conexão não precisa de OAuth ou falha.
  - **Retorno ao painel MCP:** `mcpHandleOAuthReturn()` (chamado no `boot()` quando a URL tem `mcp_oauth`) limpa os parâmetros via `history.replaceState`, notifica a janela principal por `postMessage`, `BroadcastChannel('qb_oauth')` e `localStorage['qb_mcp_oauth_result']` (com deduplicação por `ts`), abre **Configurações → MCP** (com `mcpOAuthSkipLoad` para não duplicar `loadMcp`), executa `loadMcp(true)` e exibe a mensagem em `#mcpMsg`. Em popup/nova aba, fecha a janela após 900 ms; na mesma aba, permanece no painel MCP. `mcpConnectUrl`, `mcpSaveCustom` e `mcpReconnect` enviam `return_url` limpo (`origin + pathname`).
- **Documentação:** `docs/MCP.md` (fluxo OAuth em popup, callback 302, `format=json`/`format=html`/`redirect=0` e verificação), `CHANGELOG.md` e `referencias_solicitacoes.md` (#138).
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.89; HTML embutido reconstruído (`agent_html.h`).
### Verificação
- `esbuild` do `supabase/functions/mcp/index.ts` OK; deploy da Edge Function `mcp` em produção; callback live `GET .../mcp/oauth/callback?state=bad&code=bad` → `HTTP 302` `Location: https://esp32.canalqb.com.br/?mcp_oauth=error&mcp_server=&mcp_error=state+invalido+ou+expirado`; `format=json` → `HTTP 400` JSON; `format=html`/`redirect=0` → `HTTP 200` HTML.
- Teste Node `test_mcp_oauth_0_8_89.mjs` 44/44 (popup pré-aberto, fallback nova aba/mesma aba, notificação/deduplicação, abertura do painel MCP, `loadMcp(true)`, `mcpMsg`); `test_mcp_callback_js.js` OK.
- `python firmware/scripts/build_web.py` (ASCII puro, LF, JS validado); `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos); build PlatformIO `esp32s3`; OTA 0.8.89 aplicada e verificada; HTML live com marcadores; release GitHub v0.8.89 publicada.

## [0.8.88] — 2026-12-26
### Corrigido
- **Erro `Servidor respondeu HTTP 200 (ESP32 reiniciando ou ocupado; tente novamente)` em Configurações → MCP (`mcpMsg`):**
  - **Causa raiz:** a ação `list` da Edge Function `mcp` devolvia todos os servidores com o `inputSchema` completo de cada ferramenta (72 ferramentas Base44 em 2 servidores ≈ 29–31 KB). O proxy `POST /api/mcp` do ESP32 (`firmware/src/main.cpp`) bufferiza a resposta em `String` e cortava o JSON em ~29–31 KB; o navegador recebia HTTP 200 com JSON truncado, `JSON.parse` falhava em `safeJson()` e a UI exibia a mensagem genérica de reinício/ocupação.
  - **Backend (`supabase/functions/_shared/mcp.ts`, `supabase/functions/mcp/index.ts`):** `sanitizeServer`/`listMcpServers` agora retornam modo compacto por padrão (sem `schema`/`hash`, `descricao` limitada a 120 caracteres), usado por `list`/`get`/`audit`, `save_server`, `connect`/`reconnect`/`discover`/`oauth_start`, `toggle_server` e `set_tool` (o `setTool` devolve só `{name, descricao, habilitada, exigeAprovacao}`); `audit` limitado às 15 entradas mais recentes na resposta da API (o Drive continua guardando 50). O schema completo continua no Drive para o `ai-router` e pode ser pedido na API com `include_schema: true` (POST) ou `?include_schema=1` (GET). Resposta live de `list` caiu de ~29–31 KB truncados para **17.874 bytes válidos** (3 servidores, 72 ferramentas, 15 entradas de auditoria).
  - **Firmware (`firmware/src/main.cpp`):** `jsonResponseComplete()` valida os delimitadores externos do JSON antes de repassar; se a resposta do Supabase vier vazia ou incompleta/inválida, `httpsMcpPostHandler` devolve JSON de erro claro (`truncated: true`, `bytes`) em vez de HTML/JSON cortado.
  - **UI (`firmware/web/agent.html`, `firmware/src/agent_html.h`):** `safeJson()` diferencia resposta vazia, JSON incompleto (com tamanho em bytes), página HTML inesperada e resposta inválida, mantendo a orientação de tentar novamente.
- **Documentação:** `docs/MCP.md` (modo compacto, `include_schema`, guarda do ESP32 e verificação), `CHANGELOG.md` e `referencias_solicitacoes.md` (#137).
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.88; HTML embutido reconstruído (`agent_html.h`).
### Verificação
- `esbuild` do `supabase/functions/mcp/index.ts` OK; deploy da Edge Function `mcp` em produção; `POST /api/mcp` live (`action:list`) retornou HTTP 200, JSON válido, 17.874 bytes, 3 servidores (`base44`, `base44_2`, `fal_ai`), 72 ferramentas e 15 entradas de auditoria.
- `python firmware/scripts/build_web.py` (ASCII puro, LF, JS validado); `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos); build PlatformIO `esp32s3`; OTA 0.8.88 aplicada e verificada; HTML live com marcadores; release GitHub v0.8.88 publicada.

## [0.8.87] — 2026-12-26
### Adicionado
- **Portal Engine 0.3.0 — motor universal de 100% dos elementos (`portal_engine/`):**
  - `browser/dom_analyzer.py`: catálogo universal de elementos com 40+ tipos (`heading`, `nav`, `link`, `button`, `clickable`, `input`, `hidden_input`, `checkbox`, `radio`, `switch`, `range`, `color`, `date`, `time`, `file`, `search`, `select`, `textarea`, `contenteditable`, `form`, `label`, `combobox`, `listbox`, `option`, `tab`, `tabpanel`, `menu`, `menuitem`, `details`, `summary`, `table` com ações, `dialog`, `cookies_banner`, `scroll_container`, `pagination`, `video`, `audio`, `canvas`, `svg`, `custom`, `iframe`, `alert`, `status`), incluindo Shadow DOM aberto e iframes same/cross-origin com `frame_path`/`shadow_path`, bbox, atributos, ARIA e seletores robustos (`css`/`xpath`/`text`/`role`/`label`/`testid`); snapshot com `frames`, `shadow_hosts`, `tabs` (abas ARIA da página), `browser_tabs` (abas do navegador), `menus`, `media`, `custom_elements`, `landmarks`, `scroll_containers`, `pagination`, `validation`, `cookies_banner`, `alerts`, `route_hints`, `network`, `console`, `dom_counts` e `total_dom_elements`.
  - `core/discovery_engine.py`: exploração dinâmica (`explore_dynamic=True`, `max_safe_clicks=3`) com scroll lazy, abas não selecionadas, acordeões, comboboxes e botões seguros de revelação, fechamento de modais e retorno à URL original; `page_record` salva o catálogo universal completo; `metadata.total_dom_elements` e `metadata.interactions`.
  - `core/execution_engine.py` e `browser/interaction_handler.py`: ações universais `inspect`, `elements`/`list_elements`, `act`/`perform` (com `params` aninhado), `click` (simples/duplo/direito/forçado/modificadores/`no_wait`), `hover`, `fill`/`type`/`clear`/`press_sequentially`, `select` nativo/custom, `check`/`uncheck`/`radio`/`switch`, `contenteditable`, `press_key`/`hotkey`, `scroll`, `wait`, `drag_and_drop`, `dialog` (accept/dismiss/prompt), `tab` (list/new/switch/close), `upload` (input ou file chooser), `download`, `extract` (tabela/texto/atributos), `screenshot` (página/elemento), `evaluate` seguro (bloqueia `fetch`, `localStorage`, `document.cookie`, `.click(` etc.), `sequence` e `auth_list`/`auth_approve`/`auth_reject`; `BrowserSession.upload` retorna `uploaded: true`.
  - `core/auth_challenge_manager.py` + `browser/playwright_driver.py`: detecção de desafios de autenticação (2FA/MFA, OAuth, PIN, código por e-mail/SMS, link mágico e CAPTCHA) com regex de fronteira de palavra (sem falso positivo de OAuth em "Sessão"/"Conclusão"); portal marcado como `needs_admin_auth`, desafio persistido (sem segredos) e aprovação explícita do admin com segredo no cofre criptografado (`vault.set_auth_secret`) e revalidação automática da descoberta; rejeição marca `auth_rejected` e limpa o segredo; CAPTCHA nunca é contornado.
  - **Auto-descoberta ao inserir portal:** `POST /portals` agenda `trigger_discover` quando o worker está ativo; `POST /auto/sync` coleta `imported`/`updated` com `metadata.needs_discovery` e agenda/executa a descoberta; portais `blocked`/`needs_admin_auth`/`auth_rejected` não entram em loop.
  - **API HTTP 0.3.0 (`portal_engine/api.py`):** `GET /portals/{id}/elements`, `POST /portals/{id}/inspect`, `GET /auth-challenges`, `GET/POST /portals/{id}/auth-challenges`, `POST /auth-challenges/{id}/approve`, `POST /auth-challenges/{id}/reject` e `POST /auth-challenges/{id}/complete`; `/auto/status` inclui `auth_challenges`; `/portals` inclui `requires_admin`, `auth_challenge` e `auth_pending`.
  - **MCP 0.3.0 (`portal_engine/mcp/server.py`):** 18 novas ferramentas (`portal_inspect`, `portal_elements`, `portal_act`, `portal_check`, `portal_hover`, `portal_press_key`, `portal_scroll`, `portal_wait`, `portal_drag`, `portal_dialog`, `portal_tab`, `portal_extract`, `portal_screenshot`, `portal_evaluate`, `portal_sequence`, `portal_auth_challenges`, `portal_auth_approve`, `portal_auth_reject`) e parâmetros `explore_dynamic`/`max_safe_clicks` em `portal_discover`.
  - **CLI (`portal_engine/main.py`):** subcomandos `inspect`, `elements`, `auth-challenges`, `auth-approve`, `auth-reject`; `discover` aceita `--no-explore-dynamic` e `--max-safe-clicks`; `execute` aceita todas as ações universais e de auth.
  - **Planejador (`intelligence/workflow_planner.py`):** reconhece pedidos naturais de inspeção, elementos aprendidos, desafios de auth, aprovação/rejeição e ações universais.
- **UI do agente (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - `portalEngine.authChallenges` carregado em `peCheck` (`/auth-challenges?status=pending`) e exibido em `renderPortalEngineBox` e nas linhas dos portais em **Portais e Credenciais** (status `requer admin`, desafio e mensagem).
  - Novos botões por portal: **Inspecionar elementos** (`peInspect`), **Aprovar acesso** (`peApproveChallenge`, com prompt de código/PIN/link/token ou confirmação de CAPTCHA e revalidação) e **Rejeitar** (`peRejectChallenge`), visíveis para admin.
  - `peDiscover` exibe resumo de elementos/catálogo e trata `requires_admin`/`blocked`/`auth_challenge`; `peSync(silent)` exibe `peDiscoverySummaryLines` (aprendizado automático); `savePortal` e `setPortalAccess` (ao ativar) chamam `peSync(true)`.
  - Comandos do chat: `/motor inspecionar <portal>`, `/motor elementos <portal>`, `/motor auth|desafios [portal]`, `/motor aprovar <id> <codigo|pin|link>`, `/motor rejeitar <id> [nota]` e linguagem natural equivalente; status mostra desafios pendentes; `portalContextForPrompt` inclui contagem/tipos e amostra de elementos do motor e aviso de acesso requerido.
- **Documentação:** `docs/PORTAL_ENGINE.md` (seção 1.1 motor universal 0.3.0, desafios de auth, novas rotas MCP/API/CLI e testes), `docs/PORTAL_CREDENTIALS.md` (integração com o motor), `CHANGELOG.md` e `referencias_solicitacoes.md` (#136).
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.87; HTML embutido reconstruído (`agent_html.h`).
### Verificação
- `python -m unittest discover -s portal_engine/tests -v`: **26/26 testes OK** em 220,8 s (10 `test_portal_engine`, 4 `test_auto_service`, 7 `test_universal_elements` e 5 `test_auth_challenges`).
- `python firmware/scripts/build_web.py` (HTML ASCII puro, LF, JS validado); `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos); build PlatformIO `esp32s3` (RAM 33,0%, Flash 89,0%); OTA 0.8.87 aplicada e verificada; HTML live com marcadores; release GitHub v0.8.87 publicada.

## [0.8.86] — 2026-12-26
### Adicionado
- **Item MCP na sidebar com sessões por servidor MCP (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Novo item **MCP** (`#navMcp`, `toggleBranch('Mcp')`, `#branchMcp`) na sidebar, visível com Google Drive conectado, listando cada servidor MCP cadastrado (`mcpServers`) com nome, estado (**Conectado**, **Aguardando autorização**, **Pausado** etc.) e contagem de ferramentas.
  - Clicar no servidor cria uma nova sessão vinculada àquele MCP (`startMcpSession`): limpa o chat, define `curMcpServerId`/`curMcpServerName`, exibe a barra `#mcpSessBar` (com **Configurar MCP** e **Sair do MCP**) e mostra mensagem inicial (avisa se o servidor não está conectado).
  - Sessões salvas vinculadas a cada servidor aparecem como subitens indentados abaixo dele (`renderMcpBranch`); sessões de servidores removidos ficam no grupo **Sessões MCP de servidores removidos**. A lista **Sessões** e a sidebar exibem o selo **MCP**.
  - `openSession` restaura o vínculo `mcp_server_id`/`mcp_server_name` (completando o nome via `mcpFindServer`); `send()` e `saveTurnToSession` enviam/gravam os campos; `newChat`, `deleteSession` e exclusões em lote limpam o vínculo e atualizam a barra/branch.
- **Persistência e restrição de ferramentas no backend (`supabase/functions/drive-sessions/index.ts`, `supabase/functions/_shared/mcp.ts`, `supabase/functions/ai-router/index.ts`, `firmware/src/main.cpp`):**
  - `drive-sessions`: `mcp_server_id`/`mcp_server_name` em `mapSessionFile`, `load`, `append` (sanitização do id `[a-zA-Z0-9_.-]`, 64 chars; nome 120 bytes; PATCH de `appProperties` também quando só faltam essas props) e `rename` (preserva/retorna os campos).
  - `_shared/mcp.ts`: `getMcpToolsForChat(deviceId, cid, serverId?)` filtra os servidores para apenas o `serverId` informado (mantendo `ativo !== false && status === 'conectado'`).
  - `ai-router`: lê `mcp_server_id`/`mcp_server_name` do corpo, passa `mcpServerId || undefined` ao `getMcpToolsForChat` e injeta a nota `[Vinculo MCP]` no system prompt (ou avisa que o servidor não está conectado/sem ferramentas automáticas).
  - Firmware: `sanitizeMcpServerId`, `buildAiRouterPlan` emite `mcp_server_id`/`mcp_server_name`; `callAgent` e `streamAgentToHttps` repassam os campos; `handleChat` (LAN) e `httpsChatHandler` (HTTPS) extraem e validam os campos. `FW_VERSION` 0.8.86.
- **Documentação:** `docs/MCP.md` (seção "Item MCP na sidebar e sessões vinculadas" e verificação), `CHANGELOG.md` e `referencias_solicitacoes.md` (#135).
### Verificação
- Teste Node `test_mcp_sessions_0_8_86.mjs` (47 verificações), `esbuild` nos TS alterados, `python firmware/scripts/build_web.py` (ASCII puro + JS validado), `python ferramentas/security-check.py` (0 críticos / 10 avisos conhecidos), deploy das Edge Functions `ai-router`, `drive-sessions` e `mcp`, build PlatformIO, OTA 0.8.86, HTML live e release GitHub v0.8.86.

## [0.8.85] — 2026-12-25
### Adicionado
- **Tokens do admin compartilhados (`supabase/functions/_shared/image_engine.ts`):**
  - `loadAdminImageConfig` descobre os `client_id` do admin do dispositivo (`devices.admin_email` + `drive_connections.account_email`, até 5 `client_id`s, cache de 60 s com `invalidateImageConfigCache`) e mescla a configuração do admin na do usuário quando ele não tem token próprio e `use_admin_fallback !== false`.
  - `loadImageConfig` marca `token_source='admin'`, `secret_source='admin'`, `app_id_source='admin'` e `admin_inherited=true`; herda `settings` quando o usuário ainda não tem configuração própria e herda `enabled`/`priority`/`model`/`video_model`/`endpoint`/`headers`/`payload` de provedores não tocados.
  - `stripInheritedForSave` remove credenciais herdadas antes de gravar no Drive/banco do usuário (a herança continua viva e a rotação do token do admin propaga); `clear_token` e `delete` desligam o fallback (`use_admin_fallback=false`); salvar token próprio reativa o fallback; `sanitizeImageConfig` expõe `token_source`, `secret_source`, `app_id_source`, `admin_inherited`, `video_model` e `use_admin_fallback`.
  - UI mostra **token do admin (compartilhado)** e botão **Usar token do admin (compartilhado)** (`imgUseAdminToken`).
- **Catálogo atualizado, cotas/contratos e modelos corretos (`_shared/image_engine.ts`, `docs/IMAGENS.md`):**
  - Novos provedores de geração gratuita de imagem: **Cloudflare Workers AI** (`@cf/black-forest-labs/flux-1-schnell` e SDXL; 10.000 Neurons/dia grátis sem cartão, ~30–40 imagens/dia; API Token + Account ID) e **Pollinations.ai** (imagem grátis sem chave via `gen.pollinations.ai/image/...` com fallback `image.pollinations.ai/prompt/...`; vídeo exige API key `sk_` e saldo Pollen).
  - Modelos corrigidos: Hugging Face (`FLUX.1-schnell`, `FLUX.1-dev`, `FLUX.2-klein-4B`, SDXL; vídeo `Wan2.2-TI2V-5B`, `LTX-2.5`), Gemini (`gemini-2.5-flash-image`, `gemini-3.1-flash-image-preview`, `gemini-3-pro-image-preview`, `gemini-2.0-flash-preview-image-generation`), fal.ai (`flux-3/klein`, `flux-2/klein/9b`, `flux-3.1/fast`, `stable-diffusion-v35-large`; vídeo `veo3.1/lite`, `happy-wan`, `wan-25-preview`, `ltx-2.5/fast`, `kling/v4/flash`, `flux-3.1/text-to-video`), Replicate (`flux-schnell/dev/1.1-pro`, `flux-2-klein-4b/9b`, `sdxl`; vídeo `wan-2.5-t2v`, `wan-2.5-t2v-fast`, `veo-3.1-fast`), BFL (`flux-schnell/dev/pro/1.1/1.1-ultra`, `flux-2-klein-9b`, `flux-2-pro`).
  - Metadados `quota` (grátis, precisa cartão, limite gratuito, preço pago, o que ocorre ao esgotar, MCP grátis) em todos os provedores e tabela completa em `docs/IMAGENS.md`; `videoPricing`/`videoModels`/`videoDefaultModel` por provedor.
- **Geração de vídeo opcional (`_shared/image_engine.ts`, `image-engine/index.ts`, `ai-router/index.ts`, `whatsapp-webhook/index.ts`, `_shared/whatsapp.ts`, `firmware/src/main.cpp`):**
  - Novo `settings.video_enabled` (padrão `false`), `detectImageIntent` com modo `video` (verificado antes de imagem; ignora "vídeo game"; `extractVideoQuery`), `generateVideo` com fallback entre modelos/provedores, `genFalVideo`, `genReplicateVideo` (polling), `genHuggingFaceVideo`, `genPollinationsVideo`, `genCustomVideo`, `sniffVideoMime`/`safeFetchVideo` (MIME real, SSRF, até 25 MB), `formatVideoReply` (`[[canalqb_video:<id>]]`), `extractVideoMarkers`, `stripImageMarkers` removendo os dois marcadores e `saveImageToDrive` com `mediaType:'video'` em `CanalQb_AI/biblioteca/videos`.
  - Nova ação `video` na Edge Function `image-engine`; `search`/`generate`/`auto` retornam `media_type`; `ai-router` envia `image.media_type` e `status stage:'video'` no SSE; `_shared/whatsapp.ts` ganhou `sendWhatsAppVideo` (MP4/3GPP, limite 16 MB) e o webhook usa vídeo/`media_type` conforme o modo, com fallback de texto com link.
  - Firmware `/api/images`: ação `video` com timeout de 95 s e 1 tentativa.
  - **Honestidade sobre vídeo grátis:** não há API de vídeo gratuita permanente; fal/Replicate/HF/Pollinations cobram por segundo/execução e o Gemini/Veo não tem free tier (preview desligado).
- **Fallback automático entre modelos e provedores (`_shared/image_engine.ts`):**
  - `modelCandidates` tenta até 4 modelos por provedor (selecionado, padrão e catálogo); `isAuthError` (HTTP 401/402/403, token/chave inválida, saldo/cota) interrompe o provedor e passa ao próximo; HTTP 429/500 e falhas de download tentam o próximo modelo/provedor.
- **MCPs gratuitos recomendados (`firmware/web/agent.html`, `docs/MCP.md`):**
  - Botões de conexão rápida para fal.ai (`https://mcp.fal.ai/mcp-relay`), Hugging Face (`https://huggingface.co/mcp`), Replicate (`https://mcp.replicate.com/sse`), Black Forest Labs (`https://mcp.bfl.ai`) e SerpApi (`https://mcp.serpapi.com`) via `MCP_PRESETS`/`mcpPreset`/`mcpPresetByUrl`; aviso de que o protocolo é gratuito mas execuções podem consumir créditos; Brave local (stdio) não permitido e Unsplash/Pixabay só têm MCPs da comunidade.
- **Painel (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Texto atualizado sobre tokens do admin, provedores grátis e vídeo pago; toggle **Geração de vídeo por IA** (`imgVideoOn`); nova seção **Geração de vídeo por IA (opcional; pago)** com `#imgVideoList` (`imgVideoProviderHtml`, `imgVidModel_<id>`, `imgSaveVideoProvider`); cartões exibem `quota` (cota/preço/se acabar/MCP), Account ID no Cloudflare, token opcional no Pollinations, seletor de modelo de vídeo (`imgVideoModel_<id>`) e botão **Usar no MCP**.
  - Chat renderiza `[[canalqb_video:<id>]]` com `videoMarkerFigure` (player `<video controls>` + link do Drive) em `fmtInline` e `renderMarkdownOnly`.
- **Firmware e documentação:** `FW_VERSION` 0.8.85; `docs/IMAGENS.md` reescrito com tabelas de cotas/contratos/modelos/fallback/vídeo; `docs/MCP.md` com seção de MCPs gratuitos.
### Verificação
- Teste Node `test_media_quotas_0_8_85.mjs`; `python firmware/scripts/build_web.py` (ASCII/JS); `python ferramentas/security-check.py`; deploy das Edge Functions `image-engine`, `ai-router` e `whatsapp-webhook`; testes ao vivo via `/api/images` (get com admin e com usuário sem token, `token_source:'admin'`, `video_enabled`, test de provedores sem gerar custo); build PlatformIO, OTA 0.8.85, HTML live e release GitHub v0.8.85.

## [0.8.84] — 2026-12-25
### Adicionado
- **Unsplash com campos corretos e credenciais do admin (`supabase/functions/_shared/image_engine.ts`, `firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - O fornecedor `unsplash` agora aceita e exibe três campos separados: **Application ID** (público), **Access Key** (usada na busca como `Authorization: Client-ID <Access Key>`) e **Secret key** (opcional para busca, usada em OAuth; salva cifrada). Novos campos em `ImageProviderConfig`: `application_id`, `secret_enc` e `secret_hint`; `sanitizeImageConfig` devolve `application_id`, `has_secret` e `secret_hint` sem expor segredos.
  - `saveProviderConfig` aceita `application_id`/`app_id`, `access_key`/`token`/`api_key` e `secret_key`/`secret`/`secret_access_key`, cifrando Access Key e Secret key com AES-256-GCM (`enc:v1:`) e permitindo `clear_token`/`clear_secret`; `saveImageConfig` espelha `application_id`/`secret_enc`/`secret_hint` no JSON `configuration` do índice.
  - `searchUnsplash` e `testImageProvider` usam a Access Key e retornam mensagens claras para Access Key ausente/recusada e limites de conta demo; o cooldown de 80 s permanece.
  - Painel **Configurações → Imagens e Geração**: o cartão Unsplash exibe Application ID, Access Key e Secret key com botão **Salvar credenciais**, status mascarado de cada credencial e limpeza dos campos secretos após salvar; demais fornecedores mantêm o campo único de token.
  - **Admin preenchido:** credenciais da Unsplash (Application ID, Access Key e Secret key) salvas cifradas no Drive `CanalQb_AI/config/config_imagens.json` e no índice `esp32.image_provider_configs` para o `client_id` admin `pc-m5e0o6b1my3f0pxp`; teste ao vivo retornou `Conexao OK (1 resultado(s))` (conta demo não aprovada, com limites reduzidos).
- **Firmware e documentação:** `FW_VERSION` 0.8.84; `docs/IMAGENS.md` atualizado com os campos, modo demo e uso da Secret key.
### Verificação
- Teste Node `test_unsplash_fields_0_8_84.mjs`; `build_web.py` (ASCII/JS); Edge Function `image-engine` publicada em produção; `save`/`test`/`get` ao vivo via `/api/images` sem vazar segredos; build PlatformIO, OTA 0.8.84, HTML live e release GitHub v0.8.84.

## [0.8.83] — 2026-12-25
### Adicionado
- **Auditoria do WhatsApp agrupada por telefone e exclusão em lote (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - As mensagens de **Suas últimas mensagens recebidas (auditoria)** agora são agrupadas por número de telefone, exibindo o nome/apelido como está (`waLabelForPhone` → `sender_name` → telefone) e o telefone ao lado; mensagens de grupo ficam agrupadas pelo grupo com o nome do remetente em cada subitem.
  - Cada conversa entra como subnível do grupo em ordem decrescente (`created_at` mais recente primeiro), e os grupos são ordenados pela mensagem mais recente. Cada sublista mostra 4 linhas por vez (`max-height:264px`, linhas de 66 px) com barra de rolagem para o restante.
  - Nova barra de ferramentas com **Selecionar** (ativa/desativa o modo de seleção com checkboxes), **Selecionar todos**/**Desmarcar todos** e **Excluir selecionados** (com contagem e confirmação). A exclusão em lote reutiliza a ação `delete_message` para cada item selecionado (até 20 itens de `recent_messages`), atualiza `waLogs` a cada resposta, informa progresso no botão e mantém selecionados os itens que falharem.
  - Funções novas: `waLogTs`, `waLogSelectableIds`, `waLogPruneSel`, `waLogResetSel`, `waLogGroups`, `waLogSelStats`, `waLogSyncSelUi`, `waLogApplySelDom`, `waLogToggleSelMode`, `waLogToggleSelect`, `waLogSelectAll` e `waLogDeleteSelected`; estado `waLogSelMode`/`waLogSelIds`/`waLogDeleting` limpo ao desconectar/sair.
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.83; HTML embutido reconstruído (`agent_html.h`).
- **Documentação:** `docs/WHATSAPP.md` e `CHANGELOG.md`.
### Verificação
- Teste Node (`scratch/test_wa_log_ui_0_8_83.mjs`): 32 verificações OK (agrupamento por telefone, nome como está, ordenação decrescente de grupos e mensagens, seleção múltipla, selecionar/desmarcar todos, exclusão em lote com sucesso e com falha parcial).
- `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); `python ferramentas/security-check.py` sem críticos; build PlatformIO `esp32s3`; OTA `ver=0.8.83` aplicada no dispositivo; HTML ao vivo verificado; release GitHub v0.8.83 publicada.

## [0.8.82] — 2026-12-25
### Adicionado
- **Auto-salvamento na Biblioteca e data/hora no nome da sessao (`firmware/web/agent.html`, `firmware/src/agent_html.h`, `supabase/functions/drive-sessions/index.ts`):**
  - Respostas do agente que criam arquivos (entregas Master Rules 9.6/`doc-job`, code fences com nome de arquivo, graficos SVG, relatorios de chamados e analises de rede com IA) salvam automaticamente os arquivos em `CanalQb_AI/biblioteca/` no Google Drive, com nome sanitizado (`libArtifactName`) e sem reenviar historico nem mensagens compartilhadas (`{saveToLibrary:false}` em `openSession`/`renderSharedMsg`).
  - Arquivos de ate 7000 bytes usam `upload_library` com `replace:true`; arquivos maiores usam `init_upload_library` (`replace:true`) + `PUT` resumable direto do navegador, contornando o limite de corpo do `/api/sessions` do ESP32. A lista local da Biblioteca e atualizada sem duplicar entradas.
  - **Backend `drive-sessions`:** `upload_library` e `init_upload_library` aceitam `replace:true` e atualizam o arquivo existente de mesmo nome na pasta `CanalQb_AI/biblioteca/` (mesmo id no Drive) em vez de criar duplicata; novos helpers `findLibraryFileByName`, `updateLibraryFile` e `PATCH` resumable.
  - **Prefixo data/hora nas sessoes:** toda sessao criada ou renomeada recebe `YYYY-MM-DD HH:MM - ` na frente do titulo (hora local no painel; `America/Sao_Paulo` no backend). Novos helpers `ensureSessionTitleStamp`, `sessionStampPrefix`, `sessionPrefixFromTitle`, `sessionPrefixFromFilename`, `stripSessionDatePrefix` e `sessionDisplayTitle`; `normSessionTitle` ignora o prefixo e o slug do arquivo nao inclui a data.
  - A cada resposta, `saveTurnToSession` revisa o nome da sessao: mantem o titulo quando adequado, renomeia quando a IA propoe um titulo melhor (inclusive sobre renomeacao manual anterior) e corrige sessoes legadas sem prefixo. `sessionNamingPromptBlock()` orienta a IA a revisar o nome a cada resposta e proibir data/hora no titulo (o sistema adiciona).
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.82; HTML embutido reconstruido (`agent_html.h`).
- **Documentacao:** `CHANGELOG.md`, `docs/OPERATIONS.md`, `docs/PLANO.md` (DOC05), `docs/API.md`, `referencias_solicitacoes.md` e `releases/v0.8.82/`.
### Verificacao
- Testes Node: `test_session_titles.js` (prefixo, revisao a cada resposta, legado, rename manual, backend) e `test_library_autosave_0_8_82.mjs` (24 verificacoes: upload pequeno/grande com `replace:true`, cache/render, filtro `autoLib`, `saveToLibrary:false`) — todos OK; `test_file_progress_0_8_80.mjs` e `test_send_file_flow_0_8_80.mjs` OK.
- Teste live Supabase (`drive-sessions`, `upload_library` v1/v2 replace no mesmo id, `read_library`, `append` e `rename` com prefixo) — OK; deploy de `drive-sessions` em producao.
- `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3` concluido (Flash 88,3%, RAM 33,0%); `python ferramentas/security-check.py` sem criticos; OTA `ver=0.8.82` aplicada no dispositivo, HTML live verificado e release GitHub v0.8.82 publicada (6 assets).

## [0.8.81] — 2026-12-25
### Adicionado
- **Orquestrador em segundo plano de documentos Master Rules 9.6 (`supabase/functions/doc-job/index.ts`, `supabase/functions/_shared/doc_anchor.ts`, `doc_validate.ts`, `doc_llm.ts`, `supabase/migrations/0026_doc_jobs.sql`):**
  - Nova Edge Function `doc-job` (autenticada pelo token do dispositivo) com acoes `start`, `status`/`continue`, `result` (chunks de ate 24 KB), `cancel` e `list`. O job roda em segundo plano via `EdgeRuntime.waitUntil`, com lease de 180 s, orcamento de 105 s por invocacao e retomada automatica (`paused` -> `queued` -> status re-agenda), sem depender do timeout do ESP32.
  - Tabela `esp32.doc_jobs` guarda prompt, ancora, checkpoints (`state`), arquivos finais, validacao e resultado; acesso restrito ao `service_role`.
  - **Ancora de orquestracao persistente:** planeja slug, H1 (30-60 caracteres, keyword nas 4 primeiras palavras, sem artigo inicial e sem clickbait), keyword, descricao (<=150), exatamente 3 marcadores nao vetados, hashtags com `#canalqb` na posicao 3, 8-10 secoes de corpo, 5+ FAQ/erros e 4-6 fontes HTTPS; fallback deterministico se o modelo falhar.
  - **Geracao faseada e completa:** HTML em 2 partes (16384 tokens por chamada; continuacao server-side com deduplicacao por sobreposicao e por blocos `<section>`/`<script>` ja escritos), metadados MD (blocos 0-7 + relatorio de qualidade) e thumbnails JSON (6 formatos). Validacao estrita (`docHtmlLooksComplete`, `docMdLooksComplete`, `docJsonLooksComplete`) e reparo direcionado (H1, Fontes, append de blocos, reparo completo, MD/JSON) em ate 3 rodadas.
  - **Ancora externa opcional:** publica os 3 arquivos via GitHub Contents API quando `GITHUB_TOKEN` + `options.github_repo`/`DOC_ANCHOR_GITHUB_REPO` estiverem configurados, ou envia webhook `options.webhook_url`/`DOC_ANCHOR_WEBHOOK_URL`; sem configuracao, mantem a ancora local no Supabase.
- **Firmware e painel (`firmware/src/main.cpp`, `firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Novo proxy autenticado `POST /api/doc-job` (corpo ate 16 KB; timeouts de 30 s/45 s; 404 -> `not_deployed`).
  - `docJobRun` no painel inicia o job, acompanha `stage`/`progress` na linha unica de progresso, busca o resultado em chunks (18 KB) e monta os 3 arquivos; `docAcceptFile` rejeita HTML/MD/JSON truncados.
  - `send` tenta o orquestrador antes do `/api/chat` para entregas de documento; se a funcao nao estiver disponivel (404/`not_deployed`/`doc_jobs_missing`), cai automaticamente no fluxo classico.
- **Master Rules (`supabase/functions/_shared/master_rules.ts`):** reforco anti-truncamento e instrucao para cumprir somente a fase/parte pedida quando o orquestrador chamar.
- **Documentacao:** `docs/API.md`, `docs/OPERATIONS.md`, `docs/PLANO.md`, `docs/SECURITY.md`, `CHANGELOG.md` e `releases/v0.8.81/`.
### Verificacao
- Testes Node: `test_doc_validate.mjs`, `test_doc_fixes.mjs`, `test_doc_job_frontend.mjs`, `test_send_doc_job_0_8_81.mjs`, `test_file_progress_0_8_80.mjs` e `test_send_file_flow_0_8_80.mjs` — todos OK.
- Teste live Supabase (`doc-job`, prompt `{Crie um post} sobre morangos`): job concluido em segundo plano (9 chamadas, 2 rodadas de reparo, 2 invocacoes), 3 arquivos completos (HTML 35.054 caracteres / 3.068 palavras, MD 10.536 caracteres, JSON 6.554 caracteres), validacao com 0 issues e 0 warnings, ancora local registrada.
- Teste live de cancelamento: job cancelado durante a ancora, status `cancelled` e `result` 409 `not_done`.
- `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3` concluido (Flash 88,2%, RAM 33,0%); `python ferramentas/security-check.py` sem criticos; OTA `ver=0.8.81` aplicada no dispositivo e HTML live verificado.
### Limitacoes honestas
- A publicacao externa (GitHub/webhook) so ocorre quando os secrets/opcoes correspondentes estiverem configurados; por padrao a ancora fica no Supabase.
- O orquestrador depende de provedor LLM configurado no servidor; em falha de rede/limite o job pausa e tenta novamente ate 4 invocacoes.

## [0.8.80] — 2026-12-25
### Adicionado
- **Gerenciador de progresso e entrega de arquivos (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - `FileProgressManager` global com estados `idle`/`starting`/`processing`/`validating`/`completed`/`failed`/`cancelled`, identificador único por tarefa, atualização na mesma linha, prevenção de mensagens duplicadas, botão **Cancelar** (aborta a requisição via `AbortController`) e histórico de metadados em `localStorage` (`qb_file_tasks`, até 50 tarefas, sem conteúdo).
  - Sempre que o agente cria arquivos (`postDelivery` e pedidos de widget/thumbnail/código/script), o chat mostra uma única linha de andamento substituída a cada etapa real (analisando requisitos, preparando estrutura, gerando conteúdo, continuando geração, aplicando formatação e validações, ajustando detalhes, finalizando), sem barra/porcentagem fictícia e sem despejar o conteúdo do arquivo durante o streaming.
  - Ao concluir, o indicador é removido e a entrega final apresenta cards `.fcard` com nome, tipo, tamanho, status e botões **Baixar** e **Preview** (quando o formato suporta), sem abrir o arquivo automaticamente no chat. `renderRich` reconhece os marcadores internos `[[qb_files]]`/`[[qb_validated]]` e não renderiza `<pre>` nem iframe automático para os arquivos entregues.
  - Novas funções `fileDeliveryNames`, `fileDeliveryText`, `fileCanPreview`, `fileKindLabel`, `fileSizeLabel`, `previewArt` e `voiceSafeReply`. Preview explícito cobre HTML, MD, TXT, JSON, CSV, SVG, XML, YAML e código; formatos binários sem suporte ficam somente com download.
  - `chatStreamRequest`, `docChatComplete` e `docAutoFix` aceitam `signal` e `onStage`; cancelamento interrompe a espera e atualiza a mesma linha para o estado cancelado. Falhas atualizam a mesma linha, removem o spinner e não deixam o carregamento ativo.
  - A entrega é persistida na sessão com marcador + blocos de código; ao reabrir a sessão, os cards são reconstruídos. Voz e notificação usam apenas o resumo curto, nunca o conteúdo do arquivo.
  - `buildClientPrompt` adiciona orientação curta para arquivos fora do modo Master Rules 9.6 (entregar em bloco de código com nome, sem exibir o conteúdo fora do bloco).
- **Firmware (`firmware/platformio.ini`):** `FW_VERSION` 0.8.80; HTML embutido reconstruído (`agent_html.h`).
- **Documentação:** `docs/OPERATIONS.md` e `docs/PLANO.md` (DOC03).
### Verificação
- Teste unitário Node (`scratch/test_file_progress_0_8_80.mjs`): 30 verificações OK (extração de nomes, resumo validado/pendências, preview suportado, cards sem `<pre>`/iframe, código normal preservado, `FileProgressManager` start/update sem duplicar/finish/fail/cancel/abort/histórico).
- Teste unitário existente (`scratch/test_doc_format_0_8_79.mjs`): 40 verificações OK (Master Rules 9.6, validação e autocorreção preservadas).
- `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3` concluído; `python ferramentas/security-check.py` sem críticos; OTA `ver=0.8.80` aplicada no dispositivo e HTML live verificado.

## [0.8.79] — 2026-12-25
### Corrigido
- **Aplicação integral do Prompt Mestre Master Rules 9.6 na criação de documentos (`supabase/functions/ai-router/index.ts`, `supabase/functions/_shared/master_rules.ts`, `supabase/functions/_shared/master_rules_9_6.ts`, `supabase/functions/_shared/humanize.ts`, `firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - **Causa raiz:** o ESP32 tem `chatBuf[20480]` (~20 KB) e o painel antigo só enviava um resumo comprimido de ~2,9 KB das regras 9.6; o modelo recebia instruções insuficientes e não havia validação/pós-processamento da entrega. Resultado: HTML curto/genérico com `<!DOCTYPE>/<html>/<head>/<body>`, sem blocos obrigatórios, sem 3000 palavras, Font Awesome, TL;DR, FAQ, JSON-LD ou `post_steps`, metadados fora da ordem, thumbnails sem os 6 formatos, URLs/referências inventadas e vazamento de `{Crie um post}`/"Feito com Master Rules Claude v9.6" no texto solto.
  - **Servidor (`ai-router`):** detecta o modo documento (`<<<DOC_FORMAT_RULES>>>`, `FORMATO DE CRIACAO OBRIGATORIO`, `Master Rules`, `post-{slug}` ou pedido de post/artigo/documento), baixa o texto integral do Google Docs (`export?format=txt`), guarda cache em `esp32.doc_format_cache` (TTL 6 h) e usa fallback embutido `MASTER_RULES_9_6_TEXT` (87.671 caracteres). Remove o resumo antigo do cliente, injeta o texto integral + bloco de enforcement no system prompt, força tarefa longa (`detectLongTask`, orçamento 84 s, ferramentas MCP desabilitadas) e amplia `MAX_REPLY_CHARS` para 64000.
  - **Enforcement de entrega 9.6:** exige os 3 arquivos em code fences (`post-{slug}.html`, `post-{slug}-metadados.md`, `post-{slug}-thumbnails.json`), HTML como fragmento Blogger (sem tags de página), 3000 palavras visíveis, blocos 1–15, 8+ H2, 5+ FAQ, 5+ cards de erro, Fontes e Referências por último com 4+ fontes reais, 2+ domínios oficiais/autoridade, URLs HTTPS e data de verificação (`Acesso em`), H1 30–60 com keyword nas 4 primeiras palavras, exatamente 3 marcadores não vetados, 3+ hashtags com `#canalqb` na posição 3 e thumbnails nos 6 formatos com `negativePrompt` bloqueando menores. Sem busca ao vivo, orienta declarar `BUSCA AO VIVO INDISPONIVEL NESTA SESSAO` e usar `{verificar}`, sem inventar fontes, títulos, URLs ou datas.
  - **Higienização (`humanize.ts`):** `cleanHumanReply` remove `{Crie um post}` e "Feito com Master Rules Claude v9.6" soltos fora dos blocos de código, preservando a assinatura dentro do HTML.
  - **Painel (`agent.html`):** `DOC_FORMAT_RULES_DEFAULT` vira núcleo estruturado (~7 KB) com variáveis, precedência, entrega dos 3 arquivos, HTML fragmento Blogger, blocos 1–15, metadados na ordem 0–7, marcadores, hashtags e thumbnails; em modo documento o prompt omite blocos irrelevantes e cabe no `chatBuf` (~10,1 KB). Novas funções: `docNormText`, `docSlugify`, `docKeywordFromPrompt`, `docParseFences`, `docExtractJsonObject`, `docSalvageHtml`, `docEnsureHtmlSignature`, `docNormalizeMd`, `docClassifyFile`, `docExtractFiles`, `docCanonicalName`, `docFormatFiles`, `docHtmlVisibleText`, `docValidateFiles`, `docAcceptFile`, `docChatComplete`, `docAutoFix`.
  - **Validação e correção automática:** `docValidateFiles` confere HTML, metadados e thumbnails; `docAutoFix` faz até 5 tentativas, continua respostas parciais (`docChatComplete`), pede correção direcionada apenas dos arquivos com problema e aceita somente arquivos válidos. `docNormalizeMd` move `#canalqb` para a posição 3 e converte `\n` literais em quebras reais nos campos de redes sociais; `docEnsureHtmlSignature` injeta `CSS_SIGNATURE` e a assinatura no HTML; `docSalvageHtml` remove tags de página e preserva `<style>`/Font Awesome.
### Adicionado
- **Migration `supabase/migrations/0025_doc_format_cache.sql`:** tabela `esp32.doc_format_cache` (`url`, `version`, `content`, `chars`, `fetched_at`, `updated_at`) com grant para `service_role`.
- **Documentação:** `docs/OPERATIONS.md` e `docs/PLANO.md` (DOC01 atualizado e DOC02).
### Verificação
- Teste unitário Node (`scratch/test_doc_format_0_8_79.mjs`): 40 verificações OK (detecção de modo documento, payload de 10.136 bytes dentro do `chatBuf`, extração/salvage/assinatura, validação de HTML/metadados/thumbnails/fontes/hashtags, normalização de `#canalqb` e quebras reais, `cleanHumanReply` e `docAutoFix` com mock).
- Teste ao vivo do `ai-router` (`scratch/test_master_rules_live.py`): log `master rules 9.6 injetado no system prompt` com 87.671 caracteres (`source: google_docs`/`db`), 3 arquivos entregues e HTML com 3.139 palavras visíveis e blocos obrigatórios.
- Teste ao vivo do fluxo completo do cliente (`scratch/test_client_autofix_live_0_8_79.mjs`): chamada inicial com 2.292 palavras e sem TL;DR; `docAutoFix` fez 4 tentativas (5 chamadas, incluindo continuação de parcial e correções direcionadas) e convergiu para 0 issues e 0 warnings: 3.702 palavras visíveis, 9 H2, 12 FAQ, 5 cards de erros, 4 fontes (8 URLs, 6 oficiais, 4 datas), descrição 138 caracteres, 3 marcadores, 5 hashtags com `#canalqb` na posição 3 e 6 formatos de thumbnail.
- `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3` concluído (Flash 87,9%, RAM 33,0%); `python ferramentas/security-check.py` sem críticos; OTA `ver=0.8.79` aplicada no dispositivo e HTML live verificado.

## [0.8.78] — 2026-12-25
### Adicionado
- **Menu de comandos `/` com Biblioteca e comandos MCP (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Ao digitar `/` no campo de mensagem, `/biblioteca` aparece sempre no topo e, na sequência, os comandos das ferramentas MCP habilitadas e automáticas dos servidores ativos/conectados no formato `/base44 - list_user_apps`, seguidos de `/base44 - Ajuda de comandos.` por servidor.
  - Clicar em um comando insere apenas o nome da ferramenta no prompt (ex.: `list_user_apps`), substituindo o trecho `/...` digitado até o cursor e preservando o restante do texto.
  - Quando dois ou mais servidores MCP têm o mesmo nome de comando, a inserção inclui o servidor para desambiguar: `list_user_apps - base44` (ou `list_user_apps - base44_2`).
  - A entrada **Ajuda de comandos.** nunca insere texto no prompt: abre o modal **Ajuda de comandos MCP**, com todos os comandos agrupados por servidor e descrição (comandos desabilitados ou que exigem aprovação aparecem em cinza e não são clicáveis). Clicar em um comando no modal insere no prompt na posição em que o cursor estava ao abrir o modal.
  - O menu carrega a configuração MCP do Drive automaticamente (cache em memória de 60 s) e atualiza o modal de ajuda quando o carregamento termina; filtro por servidor/comando e fechamento ao digitar espaço após um comando completo.
- **Documentação:** `docs/MCP.md` (seção de comandos MCP no prompt e Ajuda de comandos).
### Verificação
- Teste unitário Node da lógica extraída do painel (`scratch/test_slash_menu_0_8_78.mjs`): 35 verificações OK (biblioteca no topo, itens `/base44 - list_user_apps` e `/base44 - Ajuda de comandos.`, filtro, inserção apenas do nome, duplicados `list_user_apps - base44`, comando único, ajuda sem inserir texto, modal inserindo na posição do cursor, carregamento assíncrono do MCP).
- `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3` concluído; `python ferramentas/security-check.py` sem críticos; OTA `ver=0.8.78` aplicada no dispositivo e HTML live verificado.

## [0.8.77] — 2026-12-25
### Adicionado
- **Importação automática de projeto Base44 para Projetos e sessão (`supabase/functions/drive-sessions/index.ts`, `supabase/functions/_shared/mcp.ts`, `supabase/functions/_shared/drive.ts`):**
  - Novas ações em `drive-sessions`: `project_import_base44` (importa um app do Base44 via MCP conectado, usando apenas ferramentas read-only), `project_import_status` (consulta o job) e `project_context` (lê o contexto do projeto por `project_id` ou `drive_folder_id`).
  - Execução em segundo plano: `project_import_base44` cria um job em `esp32.import_jobs` (migração `0024_import_jobs.sql`) e retorna `{ok, async:true, job_id, status:"running"}`; o painel consulta `project_import_status` a cada 2 s (até 6 min). Com `sync:true` executa de forma síncrona para testes. Evita o limite de 65 s do HTTPClient do ESP32 (o import real levou ~65–87 s).
  - Conteúdo gerado em `CanalQb_AI/projetos/<nome>`: `project.json`, `instrucoes.md`, `readme.md`, `release.md`, `conhecimento/base44_resumo.md`, `base44_estrutura.md`, `base44_entidades.json`, `base44_readme.md`, `base44_manifest.json`, `base44_codigo.json` e os arquivos individuais em `conhecimento/base44/<caminho>`.
  - Cria/atualiza `shared_projects` + `shared_project_members` e cria/reutiliza sessão em `CanalQb_AI/sessoes/` vinculada ao projeto (`project_id`, `project_name`, `project_drive_folder_id`, `source:"base44"`, `base44_app_id`, `base44_app_name` em `appProperties`/meta). Se houver vários apps sem correspondência, retorna `code:"escolher_app"` com a lista.
  - `previewUrl` do Base44 é sanitizada (sem `_preview_token`; apenas `preview_has_token` booleano).
  - `_shared/mcp.ts`: `executeTool` aceita `maxTextChars` e `maxStructuredChars`; `structuredContent` é preservado até o limite para leitura em lote de arquivos (`read_file`).
- **Painel (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Botão **Importar do Base44** em **Projetos** e card `conhecimento/base44/`.
  - Prompt inteligente: `base44ImportIntent` reconhece pedidos como "importe o projeto X do base44 para uma sessão dentro de projetos" e executa a importação em vez de responder texto genérico de compatibilidade; se o MCP não estiver conectado, orienta Configurações → MCP.
  - `importBase44Project` faz polling de `project_import_status` (2 s, até 6 min), trata `escolher_app`/erro e abre a sessão criada; `loadProjectContext` injeta o contexto do projeto (limitado a 3500 caracteres) no prompt do chat; `openSession`/`selectProject`/`openSharedProject` restauram o contexto; `saveTurnToSession` envia os campos do projeto.
- **Unsplash com intervalo mínimo de 80 s (`supabase/functions/_shared/image_engine.ts`, `supabase/migrations/0023_provider_rate_limits.sql`):**
  - `claimUnsplashSlot` reserva o horário em `esp32.provider_rate_limits` com `UPDATE` condicional atômico (`last_used_at <= agora - 80 s`), com fallback em memória do worker; vale para pesquisa e teste.
  - Se outra chamada ocorreu há menos de 80 s, retorna `intervalo minimo de 80s entre usos da Unsplash; aguarde Xs` sem chamar a API; o catálogo informa o intervalo.
- **Firmware (`firmware/src/main.cpp`, `firmware/platformio.ini`):** `httpsSessionsPostHandler` detecta `action` e usa timeout de 65 s com 1 tentativa para `project_import_base44` (retorno rápido do job); `FW_VERSION` 0.8.77; HTML embutido reconstruído (`agent_html.h`).
### Corrigido
- **`project_context` não encontrava o resumo Base44:** agora busca `conhecimento/base44/base44_resumo.md` (subpasta `base44`), retornando `resumo_md` e o contexto completo (~9 KB no app Capivara Digital).
- **Timeout do ESP32 na importação Base44:** o import síncrono (64–87 s) excedia o limite de 65 s do `HTTPClient`; agora roda como job em segundo plano com polling no painel.
### Verificação
- Teste ao vivo do fluxo assíncrono (`scratch/test_base44_import_async.py`, sessão temporária removida ao final): `project_import_base44` respondeu em 3,33 s (`async:true`, `status:"running"`); job concluído em 68,8 s; 184 arquivos lidos/gravados (566.678 bytes, 0 erros), 14 entidades, 21 rotas, 88 componentes; projeto `Capivara Digital` e sessão `Importação de Projeto Base44 para Sessão CanalQb` vinculados; `project_context` com 9154 caracteres, `has_resumo:true`, `has_token:false`; `list_all` listou projeto e sessão com metadados.
- Teste ao vivo controlado do intervalo Unsplash (`scratch/test_unsplash_cooldown_live.py`, token falso temporário e limpeza ao final): 1ª chamada passou pelo controle e chegou à Unsplash (HTTP 401 do token falso); 2ª chamada em seguida foi bloqueada com `intervalo minimo de 80s entre usos da Unsplash; aguarde 73s`; configuração da Unsplash restaurada e linha de `provider_rate_limits` removida. A conta não tem token real da Unsplash configurado, então a pesquisa real na Unsplash não foi testada ao vivo.
- `node --check` nos arquivos alterados; `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3` concluído; `python ferramentas/security-check.py` sem críticos; OTA `ver=0.8.77` aplicada no dispositivo e HTML live verificado.

## [0.8.76] — 2026-12-25
### Adicionado
- **Motor de Inteligência Vocal (Emotional Voice Engine) sobre a voz atual (`supabase/functions/_shared/voice/`, novo):**
  - Preserva a identidade vocal atual (Gemini TTS + voz escolhida) e adiciona interpretação emocional em 3 níveis: inteligência emocional (`emotional_engine.ts`), direção vocal (`voice_director.ts`) e execução (`voice_orchestrator.ts`, `voice_adapters.ts`, `voice_audio_processor.ts`, `voice_music_engine.ts`).
  - 10 emoções humanas (alegria, tristeza, raiva, medo, surpresa, carinho, ironia, calma, entusiasmo, curiosidade) e 12 interpretações/técnicas (sussurro, suspense, segredo, grito, risada, choro, respiração, sarcasmo, narração, locução comercial, canto, personagem), com tags `[sussurro]`, `[pausa:800]`, `[suspense]` etc., segmentação por frase/parágrafo, pausas, continuidade emocional (`voice_emotional_state`) e contenção em textos técnicos.
  - Canto/música em módulo separado: provedor musical configurável; sem provedor, usa `[singing]` no Gemini e sinaliza que é aproximado.
  - Diretor vocal adapta a direção às capacidades reais de cada provedor (tags inline, instruções, SSML, parâmetros ou processamento PCM), marcando `applied` e `approximate` sem fingir recursos.
  - Ticket HMAC-SHA256 (`voice_ticket.ts`) autoriza o `tts` a ler a configuração/tokens do usuário sem expor segredos; clonagem exige `clone_consent`.
- **Nova Edge Function `voice-config` (`supabase/functions/voice-config/index.ts`, novo):** GET/POST autenticados com ações `catalog`, `get`, `list`, `ticket`, `settings`, `save`, `delete`/`del`, `test`; catálogo de 12 provedores/serviços com links oficiais, provedor personalizado, tokens cifrados (AES-256-GCM) e teste de voz. Configuração em `CanalQb_AI/config/config_voz.json` no Drive + espelho no banco.
- **Migração `0022_voice_engine.sql`:** tabelas `esp32.voice_settings`, `esp32.voice_provider_configs` e coluna `esp32.whatsapp_sessions.voice_state`.
- **Painel (`firmware/web/agent.html`, `firmware/src/agent_html.h`):** nova seção `Configurações → Inteligência Vocal` (personalidade, voz, idioma/sotaque, velocidade, tom, intensidade, estilo, efeitos, limites, provedor automático/manual, catálogo, provedor personalizado, teste de voz, análise local e status emocional no chat); fallback Web Speech segmentado por emoção.
- **Firmware (`firmware/src/main.cpp`):** `POST /api/voice` (proxy autenticado para `voice-config`, corpo até 16 KB, timeout 90 s em `test`, retry em 401).
### Corrigido
- **Gemini TTS não lê mais instruções de estilo (`supabase/functions/_shared/audio.ts`, `voice_adapters.ts`):** o Gemini lê todo o texto recebido; instruções extras geravam áudio de ~50 s para uma frase. Agora o transcript vai limpo com tags inline em inglês verificadas por transcrição (`[whispering]`, `[excited]`, `[sad]`, `[angry]`, `[scared]`, `[surprised]`, `[affectionate]`, `[sarcastic]`, `[suspenseful]`, `[narrating]`, `[shouting]`, `[laughs]`, `[crying]`, `[sighs]`, `[singing]`), interpretadas e não lidas.
- **Latência e falhas do TTS (`audio.ts`, `voice_orchestrator.ts`, `tts/index.ts`):** timeout de 15 s por chamada e prazo total de 24 s; 429 (limite por minuto) em cooldown de 60 s; removido modelo 2.5 preview que travava; falha de provedor externo cai para o Gemini sem repetir a cadeia; concorrência de segmentos limitada a 2; erros retornam JSON (400/502/500) em vez de derrubar o worker (HTTP 546 em multi-segmento).
- **`tts` (`supabase/functions/tts/index.ts`):** aceita `voice_config`, `state`, `context`, `voice_ticket`; cache v5 com direção emocional e provedor/modelo; headers `X-Voice-*` (emoção, interpretação, intensidade, segmentos, applied, approximate, singing, provider, model, state, note) expostos via CORS.
- **WhatsApp (`supabase/functions/whatsapp-webhook/index.ts`):** carrega configuração vocal do dono, assina ticket, envia `voice_config`/`voice_ticket`/`state` ao `tts` em OGG/Opus e persiste o estado emocional em `whatsapp_sessions.voice_state`.
- **Firmware 0.8.76:** HTML embutido reconstruído (`agent_html.h`).
### Verificação
- Testes unitários Node do motor vocal (`scratch/test_voice_engine.mjs`): 47 verificações OK (emoções, diretor/capacidades, tags inline Gemini, PCM, concatenação de 3 segmentos, ticket HMAC, sanitização/merge).
- `node --check` em `audio.ts`, `tts/index.ts`, `voice-config/index.ts`, `whatsapp-webhook/index.ts` e módulos `_shared/voice/*`; `python firmware/scripts/build_web.py` (HTML ASCII/JS validado); build PlatformIO `esp32s3` concluído.
- Testes ao vivo em `voice-config` e `tts` (sessão temporária removida ao final): configuração, clonagem bloqueada, provedor personalizado, teste Gemini, TTS compatibilidade, suspense, alegria, técnico, sussurro, OGG/Opus, motor desligado, canto aproximado e estado emocional; fail-fast em cota.
- Transcrição direta do Gemini 3.1 confirmou que as tags inline não são lidas e alteram a entrega (`[singing]` 6,76 s vs 2,96 s da fala normal).
- OTA `ver=0.8.76` aplicada no dispositivo e HTML live verificado.

## [0.8.75] — 2026-12-25
### Corrigido
- **Respostas humanas e diretas em texto e áudio (`supabase/functions/_shared/humanize.ts`, `supabase/functions/_shared/audio.ts`, `supabase/functions/whatsapp-webhook/index.ts`, `supabase/functions/ai-router/index.ts`, `firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - O assistente agora fala como uma pessoa real: responde apenas o que foi perguntado e para ao terminar, sem mencionar regras de criação, formato, prompt, sessão, marcadores `[AUDIO]`/`[TEXTO]` ou bastidores, e sem oferecer continuação ("se quiser posso...", "como posso ajudar você hoje?", "deseja que eu continue?", "precisa de mais alguma coisa?", "fico no aguardo", etc.).
  - Novo `cleanHumanReply` (compartilhado entre Edge Functions e JS do painel): remove marcadores `[AUDIO]`/`[TEXTO]`/`[TEXT]`, linhas finais `**Sessão:**` e `**Validação prévia:**`, cláusulas sobre regras/formato e ofertas finais em pt-BR/EN/ES, preservando blocos de código e perguntas legítimas do conteúdo.
  - `stripForSpeech` aplica `cleanHumanReply` antes do TTS: o áudio não lê regras, título de sessão, validação prévia nem ofertas.
  - Chat web/ESP32: prompt do cliente reescrito (pessoa real, direta, sem ofertas); Master Rules 9.6 e `DOC_FORMAT_RULES` aplicados somente em criação de documento (`isDocCreationPrompt`); `renderRich`, botão Ouvir, fala automática, histórico e notificação usam a resposta limpa; a linha de validação prévia deixa de aparecer no chat (a sessão continua salva no Drive).
  - WhatsApp: prompts de texto, voz e automático reescritos; resposta de texto e de voz passa por `cleanHumanReply`; `system_prompt` do usuário é tratado como instrução interna.
  - `ai-router`: usa prompt humano padrão quando o cliente não envia `system`; respostas sem streaming e do motor de imagens passam por `cleanHumanReply`.
- **Firmware 0.8.75:** HTML embutido reconstruído (`agent_html.h`).
### Verificação
- Testes unitários de `humanize.ts` e do bloco JS do `agent.html` (pt-BR/EN/ES, código preservado, perguntas legítimas preservadas): OK.
- `node --check` em `audio.ts`, `ai-router/index.ts` e `whatsapp-webhook/index.ts`; `python firmware/scripts/build_web.py` (HTML ASCII/JS validado).
- Deploy das Edge Functions `whatsapp-webhook`, `ai-router` e `tts`.
- Teste ao vivo controlado no `ai-router` (sessão temporária removida ao final): resposta simples, prompt induzindo oferta, prompt induzindo regras com Master Rules no system e streaming: sem vazamento de ofertas/regras.
- HTML servido em `https://esp32.canalqb.com.br/` contém `cleanHumanReply`, `isDocCreationPrompt` e o prompt humano; OTA `ver=0.8.75` aplicada no dispositivo.

## [0.8.74] — 2026-12-25
### Adicionado
- **Várias chaves de API por provedor (até 10) (`supabase/migrations/0021_multi_model_keys.sql`, `supabase/functions/device-keys/index.ts`, `firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Migração 0021 remove a restrição única por usuário/cliente/provedor em `esp32.user_model_credentials`, adiciona a coluna `label` (apelido) e índice parcial das chaves ativas.
  - `device-keys`: `list` retorna `key_count`, `keys` (id, hint, label, datas) e `max_keys_per_provider: 10`; `set` aceita `label`, evita duplicar a mesma chave (atualiza o apelido) e limita a 10 chaves por provedor; `del` aceita `credential_id` para remover uma chave ou remove todas quando omitido. `CanalQb_AI/config/config_modelos.json` no Drive passa a listar `keys_count` e `keys` (apenas hints e apelidos, sem segredos).
  - Painel "Tokens, APIs e senhas" e "Modelos ativos": campo de apelido, lista de chaves por provedor com botão "Remover" individual e "Remover todas" quando há mais de uma.
- **Rotação automática de chaves (`supabase/functions/ai-router/index.ts`, `supabase/functions/whatsapp-webhook/index.ts`):**
  - Em falha de autenticação/limite (401/402/403/429/quota), a chave entra em cooldown (5 min auth, 1 min rate) e a próxima chave do mesmo provedor é tentada automaticamente, em streaming e sem streaming; nenhuma chave é gravada em logs (apenas `chave i/N`).
- **Firmware 0.8.74:** HTML embutido reconstruído (`agent_html.h`) e OTA aplicada no dispositivo (`ver=0.8.74`, `verified:true`).
### Verificação
- `node --check` em `device-keys`, `ai-router` e `whatsapp-webhook`; `python firmware/scripts/build_web.py` (HTML ASCII/JS validado).
- Deploy das Edge Functions `device-keys`, `ai-router` e `whatsapp-webhook`.
- Teste ao vivo controlado (sessão temporária removida ao final): `device-keys` list/set 2 chaves com apelido, duplicada atualiza apelido, `del` por `credential_id`, `del` todas, `drive_synced:true`, banco limpo ao final; `ai-router` com 2 chaves inválidas em `nvidia_nim/google/gemma-3-12b-it` registrou `chave 1/2` e `chave 2/2` (HTTP 401) e caiu no fallback `gemini` com `ok:true`; regressão `gemini-2.5-flash` non-stream e stream OK.
- HTML servido em `https://esp32.canalqb.com.br/` contém os novos marcadores (`ckLabel`, `mkLabel`, "Apelido", "Remover todas", "Adicionar chave").

## [0.8.73] — 2026-12-25
### Corrigido
- **Google Drive — erro "Drive POST HTTP 401" ao salvar token/configuração (`supabase/functions/_shared/drive.ts`, `device-keys`, `drive-status`, `drive-sessions`, `whatsapp-config`, `whatsapp-webhook`, `ai-router`, `_shared/image_engine.ts`, `_shared/mcp.ts`):**
  - Causa raiz: os helpers de Drive (`upsertDriveTextFile`, `uploadDriveBinaryFile`, `readDriveJsonFile`, `findChild`, `createFolder`, `ensureFolder`, etc.) usavam o `access_token` obtido por `getDriveAuth` sem renovação em caso de HTTP 401. Quando o token expirava/invalidava (ou era renovado por outra requisição concorrente), o `POST` ao Google Drive falhava com 401 e `device-keys` retornava 502 com `Drive POST HTTP 401` ao salvar uma chave de modelo; apenas `drive-status` tinha retry.
  - Novo helper `driveFetch(access, url, init)` em `_shared/drive.ts`: injeta `Authorization: Bearer <token>` e, em HTTP 401 com `deviceId`, chama `getDriveAuth(deviceId, clientId, true)` (refresh forçado via `refresh_token`), atualiza o token no objeto de auth e repete a chamada uma única vez. Todos os helpers de Drive e as chamadas diretas às APIs do Google Drive passaram a usá-lo.
  - `getDriveAuth`: ao receber `invalid_grant`, só limpa `access_token` se outra requisição concorrente não tiver renovado o token nesse meio-tempo (evita derrubar a conexão após refresh simultâneo).
  - Mensagem amigável: 401 persistente após a nova tentativa retorna `Google Drive desconectado: reconecte sua conta Google no painel` em vez de `Drive POST HTTP 401`.
- **Documentação:** `docs/API.md` (retry 401 do `driveFetch` nas Edge Functions do Drive).
### Verificação
- `node --check` em todos os arquivos alterados (9 arquivos) e `python ferramentas/security-check.py`: resultado registrado no commit da release.
- Deploy das 11 Edge Functions que importam `_shared/drive.ts`, `_shared/image_engine.ts` ou `_shared/mcp.ts`: `device-keys`, `drive-status`, `drive-sessions`, `whatsapp-config`, `whatsapp-webhook`, `ai-router`, `image-engine`, `mcp`, `portal-credentials`, `drive-oauth-callback`, `drive-oauth-start` (todas rc=0).
- Teste ao vivo controlado em `device-keys` (sessão temporária removida ao final): com `access_token` inválido injetado na conexão do cliente (mantendo o `refresh_token`), `POST device-keys` (`action: del` em provedor sem chave + sincronização do `config_modelos.json`) retornou HTTP 200 `ok:true, drive_synced:true` em 5,04 s — o `driveFetch` recebeu 401, forçou o refresh, gravou o novo token cifrado (`enc:drv1:`) e repetiu o POST com sucesso; `drive-status` retornou HTTP 200 `connected:true`.
- Correção exclusivamente de backend (Edge Functions + `_shared`); nenhuma alteração de firmware ou HTML embutido.

## [0.8.72] — 2026-12-25
### Corrigido
- **WhatsApp — áudio como mensagem de voz nativa (PTT) (`supabase/functions/_shared/ogg_opus.ts`, `supabase/functions/tts/index.ts`, `supabase/functions/whatsapp-webhook/index.ts`, `supabase/functions/_shared/whatsapp.ts`):**
  - Causa raiz: o bot enviava MP3 (`audio/mpeg`) sem `voice: true`; o WhatsApp trata esse formato como **arquivo/anexo de áudio**, não como gravação de voz.
  - A Edge Function `tts` ganhou `format: "ogg"` e `chunks`: sintetiza os blocos em paralelo (até 3) via Gemini TTS em PCM 24 kHz (`synthesizeSpeechPcm`/`concatPcmParts` em `_shared/audio.ts`), concatena o PCM e codifica **OGG/Opus mono** (VoIP, 24 kbps, VBR, 20 ms) com `libopus-wasm@0.5.2` (MIT, vendorizado em `_shared/vendor/libopus/` com patch para Edge/Deno) e muxer Ogg próprio (CRC-32, `OpusHead`/`OpusTags`, pre-skip 312, BOS/EOS, granule). Cache `tts_cache` com chaves separadas por formato (`v3|ogg|...` / `v2|...`). MP3 permanece padrão para o chat/ESP32.
  - `sendWhatsAppAudio` faz upload como `audio/ogg` (`voz.ogg`) e envia `type: "audio"` com `audio: { id, voice: true }`; o WhatsApp exibe o ícone de microfone/onda sonora e o player de gravação nativo (arquivos ≤ 512 KB — respostas típicas geram OGGs de 14–57 KB).
  - O webhook trocou `concatMp3`/`synthesizeSpeechViaTts` por `synthesizeVoiceNoteViaTts` (valida magic `OggS`) e envia um único OGG/Opus; em falha, mantém o fallback de texto.
### Adicionado
- **WhatsApp — indicador de digitando (`_shared/whatsapp.ts`, `whatsapp-webhook/index.ts`):** `sendWhatsAppTyping` envia `status: "read"` com o `message_id` real da mensagem recebida e `typing_indicator: { type: "text" }`, mostrando **"digitando..."** no aparelho do usuário e marcando a mensagem como lida. Chamado antes do processamento da IA e novamente antes da síntese de voz. A Cloud API do WhatsApp **não** oferece o tipo "gravando áudio"; apenas `type: "text"`. O indicador some ao enviar a resposta ou após 25 s.
- **Documentação:** `docs/WHATSAPP.md` (síntese OGG/Opus + `voice:true`, indicador de digitando e limitação da API) e `docs/API.md` (parâmetros `chunks`/`format` do `tts`).
### Verificação
- `tts` ao vivo: `format:"ogg"` texto simples (HTTP 200, `audio/ogg`, 13.914 B, 4,92 s) e 2 blocos (HTTP 200, 56.563 B, 19,46 s); MP3 regressão (HTTP 200, `audio/mpeg`, 28.608 B). Validação local dos OGGs: CRC válido, `OpusHead`/`OpusTags`, pre-skip 312, 24 kHz, decodificação com `libopus-wasm` (246 e 973 pacotes).
- Envio real via webhook assinado (HMAC) para número autorizado: `whatsapp_messages` com `status: 'replied'`, `reply_mode: 'audio'`, `error: ''`; Meta aceitou upload OGG e envio `voice:true`.
- Teste real no WhatsApp Web: a resposta chegou como **mensagem de voz nativa** (balão PTT com ícone de voz e player de gravação, `ptt: true`), não como anexo. O indicador de digitando foi chamado com o `wamid` real sem novo log `whatsapp typing falhou` (o `#131009` anterior ocorreu apenas com `wamid` fictício); a exibição visual de "digitando..." não foi capturada em tela porque a resposta chegou em poucos segundos.
- `python ferramentas/security-check.py`: resultado registrado no commit da release.
- Correção exclusivamente de backend (Edge Functions `tts` e `whatsapp-webhook` + `_shared`); nenhuma alteração de firmware ou HTML embutido.

## [0.8.71] — 2026-12-25
### Corrigido
- **Imagem anexada no prompt (`firmware/web/agent.html`):**
  - Causa raiz: `send()` chamava `clearPendingImgs()` (que revogava `URL.revokeObjectURL(im.preview)`) antes de `addUserWithImages()` usar o preview como `src`, deixando a imagem quebrada no corpo da conversa.
  - `clearPendingImgs(keepPreviews)` preserva os previews da mensagem atual; `addUserWithImages` usa o preview local com fallback para thumbnail do Drive (`drive.google.com/thumbnail` e `lh3.googleusercontent.com`).
  - O histórico de sessões salva o texto com os marcadores `[[canalqb_img:<id>]]` (`saveTurnToSession(wireText, ...)`) e `add('user', text)` renderiza as imagens do Drive ao reabrir a sessão; `imgMarkerFigure`/`fmtInline`/`renderMarkdownOnly` exibem a figura com link **Abrir no Drive**.
- **Biblioteca do Drive (`supabase/functions/drive-sessions/index.ts`):** `list_library`, `read_library` e `delete_library` passam a incluir arquivos da subpasta `biblioteca/imagens`.
### Adicionado
- **Motor inteligente de imagens (`supabase/functions/_shared/image_engine.ts`, `supabase/functions/image-engine/index.ts`, `supabase/migrations/0020_image_engine.sql`):**
  - Catálogo com 11 fornecedores: pesquisa `wikimedia` (gratuito, sem token, habilitado por padrão), `unsplash`, `pixabay`, `brave`, `serpapi`; geração `huggingface`, `gemini`, `fal`, `replicate`, `bfl` e `custom`.
  - Decisão por intenção: "pesquise/procure/encontre/mostre uma foto" → pesquisa; "crie/desenhe/gere/produza" → geração; ambíguo → pesquisa (modo automático); geração sem provedor configurado → mensagem amigável; nunca usa serviço pago sem configuração do usuário.
  - Configuração individual por usuário (`device_id` + `client_id`) em `CanalQb_AI/config/config_imagens.json` no Drive, com índice em `esp32.image_provider_configs` e biblioteca em `esp32.media_files` (migração aplicada com `GRANT ALL ... TO service_role`).
  - Tokens cifrados com AES-256-GCM (`enc:v1:`), nunca retornados pela API (apenas `has_token`/`token_hint`).
  - Segurança: HTTPS obrigatório, bloqueio de localhost/IPs privados (SSRF), redirects limitados a 4 saltos, limite de tamanho, MIME por assinatura (PNG/JPEG/GIF/WEBP/BMP).
  - Imagens salvas em `CanalQb_AI/biblioteca/imagens/` com `.txt` de metadados (título, autor, licença, origem).
  - Busca no Wikimedia com hints em português (ex.: `papagaio` → `papagaio ave`) para evitar resultados ambíguos.
- **Chat (`supabase/functions/ai-router/index.ts`):** `runImageIntent` é executado antes da seleção de modelos; respostas de pesquisa/geração retornam `provider: "image-engine"`, marcador `[[canalqb_img:<id>]]` e metadados, em streaming (SSE) e sem streaming.
- **WhatsApp (`supabase/functions/whatsapp-webhook/index.ts`, `supabase/functions/_shared/whatsapp.ts`):** pedidos de imagem usam o mesmo motor e enviam a imagem via Cloud API (`sendWhatsAppImage`: upload em `/{phone_number_id}/media` + `type: "image"` com legenda); respostas normais com marcadores `[[canalqb_img:<id>]]` também enviam as imagens e removem os marcadores do texto.
- **Painel (`firmware/web/agent.html`):** nova seção **Configurações → Imagens e Geração** com toggles (pesquisa, geração, modo automático), cadastro de tokens dos fornecedores conhecidos com links de documentação/cadastro, formulário de fornecedor personalizado (endpoint, modelo, token, método, headers, payload), teste de conexão, salvar/remover.
- **ESP32 (`firmware/src/main.cpp`):** rota `POST /api/images` (`httpsImagesPostHandler`) com timeout de 90 s em pesquisa/geração/teste, retry e renovação de sessão em 401.
- **Documentação:** novo `docs/IMAGENS.md`; atualizações em `README.md`, `docs/API.md` e `docs/WHATSAPP.md`.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.71. **`firmware/src/agent_html.h`:** reconstruído (HTML 903.973 B, gzip 246.529 B, ASCII puro, JS validado). **`releases/v0.8.71/`:** `manifest.json`, `SHA256SUMS.txt`, `RELEASE_NOTES.md` e binários (`firmware.bin` 1.722.976 B, SHA-256 `0926acdfe2a1f0aeeb5bbb022d40a16ab8791d4bd4e95ee4b49395615141addb`).
### Verificação
- Teste ao vivo do `image-engine`: `get` (Drive conectado, 11 fornecedores, `wikimedia` habilitado, `gemini` desabilitado, sem `token_enc`); `search` "papagaio" retornou *Blue-fronted Amazon (Amazona aestiva)* (Wikimedia Commons, CC BY 2.0) salvo no Drive; `ai-router` com "Procure uma imagem de um papagaio." retornou `provider: image-engine` com marcador; streaming SSE com marcador e `done`; "Crie uma imagem..." com geração desativada retornou mensagem amigável; pergunta sem intenção não foi interceptada; isolamento por `client_id` confirmado.
- `drive-sessions`: `list_library` listou os arquivos de `biblioteca/imagens`; arquivos de teste removidos da biblioteca.
- `python ferramentas/security-check.py`: resultado registrado no commit da release.
- Firmware 0.8.71 compilado (RAM 33,0% / 108.048 B, Flash 86,4% / 1.697.968 B), publicado por OTA (`verified:true`) e verificado ao vivo (`fw=0.8.71`, HTML com os marcadores da correção de anexos e do painel de imagens).

## [0.8.70] — 2026-12-25
### Corrigido
- **WhatsApp — imagens recebidas (`supabase/functions/whatsapp-webhook/index.ts`, `supabase/functions/whatsapp-config/index.ts`, `supabase/migrations/0019_whatsapp_media.sql` aplicada):**
  - Novas colunas `media_file_id`, `media_type` e `media_mime` em `esp32.whatsapp_messages`; `whatsapp-config` (`recent_messages`, `report`, `session_messages`) passou a retorná-las.
  - O webhook detecta `image`, `sticker` e `document` com MIME `image/*` (PNG, JPEG, WEBP, GIF, BMP; até 5 MB), baixa da Meta, salva em `CanalQb_AI/biblioteca/whatsapp/<contato|grupo>/` com `.txt` de metadados/legenda e envia a imagem ao modelo de visão como `image_url` (data URL base64), filtrando modelos por `VISION_MODEL_RE`.
  - Imagem sem legenda usa como pergunta a última mensagem de texto recente do mesmo chat (até 180 s), resolvendo o caso "fale sobre essa imagem" enviado antes da foto; sem texto prévio usa "Analise a imagem enviada.".
  - Imagens respondem em texto por padrão (mesmo com sessão em áudio), a menos que o usuário peça voz explicitamente; falha de download/análise envia aviso amigável e registra `status = 'error'`.
  - `FAST_CHAIN` ganhou `gemini-flash-lite-latest` como fallback rápido.
  - Mensagens presas em `processing` por mais de 3 minutos são marcadas automaticamente como `error` (`processamento interrompido (limite de CPU/tempo)`).
- **WhatsApp — resposta em áudio sem estourar CPU (`whatsapp-webhook`, função `tts`):**
  - Cada bloco de fala é sintetizado chamando a Edge Function `tts` (orçamento de CPU próprio e cache `tts_cache`) em paralelo (até 3 blocos); os MP3 são concatenados com `concatMp3`. O webhook não usa mais `lamejs`, eliminando `CPU Time exceeded` (limite de 2 s/requisição) que deixava respostas longas presas em `processing`.
- **Latência (`supabase/functions/_shared/mcp.ts`, `supabase/functions/ai-router/index.ts`):**
  - Cache da configuração MCP para o chat ampliado de 20 s para 300 s (reduz leitura do Drive no primeiro token; `invalidateMcpCache` continua ao salvar).
  - Timeouts de TTFT do `ai-router` em conversa normal reduzidos de 20 s/15 s para 15 s/12 s (mantidos 24 s/18 s em tarefas longas).
- **MCP Base44 (validado ao vivo):**
  - Configuração individual por usuário em `CanalQb_AI/config/config_mcp.json` no Google Drive; execução nas Edge Functions (`mcp`/`ai-router`), com o ESP32 apenas como proxy `/api/mcp`.
  - Servidor `base44` conectado (36 ferramentas); habilitadas 13 ferramentas somente leitura para uso automático no chat (`base44_readme`, `list_user_apps`, `get_app_status`, `get_app_preview_url`, `list_branches`, `list_entity_schemas`, `query_entities`, `list_directory`, `read_file`, `grep`, `list_api_catalog`, `describe_api`, `list_connectors`); ferramentas de escrita permanecem desabilitadas.
  - Validado ao vivo: `list_user_apps` via `mcp` (632 ms) e via `ai-router` com chamada de ferramenta (`mcp_tools` ok, 642 ms); `base44_readme` via `mcp` (541 ms).
- **Frontend (`firmware/web/agent.html`):**
  - Barra lateral (`aside.side`) redimensionável: alça `#sideRes` na borda direita, arrastar mouse/toque, setas do teclado (Shift = 32 px), duplo clique restaura 250 px; largura persistida em `localStorage` (`qb_side_w`) e no Drive (`prefs.side_w`); limites 200–520 px (mobile `min(...,86vw)`).
  - Tooltips completos (`initTips`): qualquer elemento da barra lateral mostra o texto completo ao passar o mouse, inclusive quando truncado.
  - Histórico e detalhe de sessão do WhatsApp exibem `[Imagem]` e o link **Abrir imagem no Drive** quando `media_type = 'image'`/`media_file_id`.
- **Documentação (`docs/WHATSAPP.md`):** seção de imagens recebidas, síntese via função `tts`, limpeza de `processing`, barra lateral redimensionável e ajuda inicial atualizada.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.70. **`firmware/src/agent_html.h`:** reconstruído (HTML 887.304 B, gzip 242.389 B, ASCII puro, JS validado). **`releases/v0.8.70/`:** `manifest.json`, `SHA256SUMS.txt`, `RELEASE_NOTES.md` e binários (`firmware.bin` 1.717.536 B, SHA-256 `e75bd4b59b0d88dcb6c83b8fa234b67601fcf21adb6ae8341d9256b52022cc59`).
### Verificação
- Teste ao vivo assinado (HMAC-SHA256) no `whatsapp-webhook`: imagem sem legenda registrada como `[imagem]` e imagem com legenda como `fale sobre essa imagem`, ambas com `status = registered_unauthorized` (telefone fora da allowlist), `media_type = image`, `media_mime` correto, `wa_media_id` preenchido e sem resposta; linha antiga em `processing` foi limpa automaticamente para `error` (`processamento interrompido (limite de CPU/tempo)`); dados de teste removidos.
- Função `tts` ao vivo: `Puck` (100.992 B) e `Aoede` (97.728 B) retornaram MP3 distintos (`audio/mpeg`).
- Visão via `ai-router` com `image_url` data URL (mesmo formato do webhook): HTTP 200, resposta coerente em 5,26 s com `gemini-2.5-flash`.
- MCP Base44 via `ai-router` com `use_tools`: chamada `mcp__base44__list_user_apps` concluída com `ok:true` em 642 ms; `base44_readme` concluído em 541 ms.
- `python ferramentas/security-check.py`: 0 crítico / 10 avisos conhecidos.
- Firmware 0.8.70 compilado (RAM 33,0% / 108.048 B, Flash 86,1% / 1.692.564 B), publicado por OTA (`verified:true`) e verificado ao vivo (`fw=0.8.70`, HTML com os marcadores da barra lateral redimensionável e das imagens do WhatsApp).

## [0.8.69] — 2026-12-25
### Corrigido
- **WhatsApp — solicitações de telefones não autorizados registradas sem resposta (`supabase/functions/whatsapp-webhook/index.ts`, `supabase/functions/whatsapp-config/index.ts`, funções `whatsapp-webhook` e `whatsapp-config` publicadas):**
  - Mensagens diretas de números fora da allowlist (ou pausados) continuam sem resposta, sem ajuda automática e sem chamada à IA, mas agora são registradas como solicitação: `whatsapp_messages.status = 'registered_unauthorized'`, vinculadas a uma sessão própria do telefone em `whatsapp_sessions` (`status = 'unauthorized'`, título `Solicitação não autorizada`).
  - `recordUnauthorizedWhatsappRequest` reutiliza a mesma sessão `unauthorized` para mensagens seguintes do mesmo telefone, atualizando `message_count` e `last_message_at`; `findUnauthorizedWhatsappSession` considera as variantes do 9º dígito brasileiro.
  - O relatório (`report`) passa a contar `registered_unauthorized` em `ignored_count` e retorna a sessão `unauthorized`; `session_messages` exibe as mensagens registradas sem resposta.
- **Frontend (`firmware/web/agent.html`):**
  - Lista de auditoria e detalhe da sessão: `registered_unauthorized` e o status legado `ignored_unauthorized` aparecem como **Registrada (não autorizado)**.
  - Barra lateral, tabela do relatório e detalhe da sessão: sessões `unauthorized` aparecem como **Não autorizada**.
  - Card do contato não autorizado no relatório exibe o aviso de que as solicitações ficam registradas, mas o WhatsApp não responde; textos de **Configurações > WhatsApp** atualizados.
- **Documentação (`docs/WHATSAPP.md`):** seção de solicitações não autorizadas e textos de allowlist/grupos atualizados.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.69. **`firmware/src/agent_html.h`:** reconstruído (HTML 881.955 B, gzip 240.682 B, ASCII puro, JS validado). **`releases/v0.8.69/`:** `manifest.json`, `SHA256SUMS.txt`, `RELEASE_NOTES.md` e binários (`firmware.bin` 1.715.840 B, SHA-256 `c90ef8685bb95cc97b3c65b6cb00240fa3a522e002fe193b5fe23e11459d50a8`).
### Verificação
- Teste Node (`test_wa_unauth_0_8_69.js`): fallback de contatos, barra lateral, relatório, detalhe de sessão e ramo não autorizado sem envio/ajuda/IA.
- Teste ao vivo assinado (HMAC-SHA256) no `whatsapp-webhook` com telefone fora da allowlist: 2 mensagens registradas como `registered_unauthorized`, mesma sessão `unauthorized` (`message_count` 2), `reply` vazio, sem `whatsapp_chat_help` e sem allowlist; `whatsapp-config` (`report`/`session_messages`) retornou `allowed:false`, `sent_count:0`, sessão e mensagens; dados de teste removidos.
- `python ferramentas/security-check.py`: 0 crítico / 10 avisos conhecidos.
- Firmware 0.8.69 compilado (RAM 33,0% / 108.048 B, Flash 86,0% / 1.690.868 B), publicado por OTA (`verified:true`) e verificado ao vivo (`fw=0.8.69`, `backend=ready`, HTML com os marcadores das solicitações não autorizadas).

## [0.8.68] — 2026-12-25
### Corrigido
- **OAuth do Base44 em celular/outro aparelho (`firmware/web/agent.html`, `supabase/functions/_shared/mcp.ts`, funcao `mcp` publicada):**
  - Confirmado ao vivo que o servidor OAuth do Base44 (`app.base44.com`) so aceita `redirect_uri` em `localhost`/`127.0.0.1` para ferramentas de terceiros (qualquer porta) e recusa HTTPS com `Redirect URI not allowed for this client`; o fluxo de device code (`/oauth/device/code`) e restrito ao cliente do CLI Base44 (`invalid_client` para clientes DCR/CIMD); o Personal Access Token e da Apps API, nao do MCP. O `127.0.0.1` e sempre o aparelho com o navegador, nao o ESP32.
  - Novos botoes **Colar e abrir pelo ESP32** (`mcpPasteCallback(true)`) e **Colar e concluir** (`mcpPasteCallback(false)`) no grupo "Concluir OAuth pelo ESP32": leem a URL da pagina de erro (`127.0.0.1/oauth/callback?...`) pela area de transferencia e concluem a autorizacao pelo ESP32/Supabase sem depender do relay local.
  - Novo botao **Abrir autorizacao em nova aba** (`mcpOpenLastAuth`, `#mcpAuthOpenBtn`): quando o navegador bloqueia a janela de autorizacao e o relay local nao responde, a pagina nao navega mais para `127.0.0.1` (evitando perder o formulario no celular); guarda a ultima URL de autorizacao (`mcpLastAuthUrl`) e permite abri-la com um toque.
  - Textos de ajuda e avisos (`base44RedirectWarning`, `renderMcp`, `mcpHandleOAuthResult`) corrigidos: explicam que `127.0.0.1` e o aparelho que acessa, que o relay local so funciona no PC onde roda, e indicam a conclusao manual pelo ESP32; removida a sugestao de Personal Access Token para o MCP e adicionada a orientacao de App MCP com acesso Publico (sem login).
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.68. **`firmware/src/agent_html.h`:** reconstruido (HTML 881.233 B, gzip 240.520 B, ASCII puro, JS validado).
### Verificacao
- `python firmware/scripts/build_web.py`: HTML 881.233 B, gzip 240.520 B, ASCII puro, JS validado.
- Teste Node dos helpers `mcpParseCallbackUrl`/`mcpEsp32CallbackUrl` com URL de retorno Base44 (`127.0.0.1:8787/oauth/callback?code=...&state=...&iss=...`): parametros preservados e URL do ESP32 montada.
- `python ferramentas/security-check.py`: 0 critico / 10 avisos conhecidos.
- Firmware 0.8.68 compilado, publicado por OTA (`verified:true`) e verificado ao vivo (`fw=0.8.68`, `backend=ready`, HTML com os novos botoes e marcadores).

## [0.8.67] — 2026-12-24
### Corrigido
- **OAuth do Base44 e callback pelo ESP32 (`firmware/web/agent.html`, `supabase/functions/_shared/mcp.ts`, funcao `mcp` publicada):**
  - Teste ao vivo confirmou que o servidor OAuth do Base44 recusa qualquer `redirect_uri` HTTPS, inclusive `https://esp32.canalqb.com.br/mcp/oauth/callback`, com `invalid_request: Redirect URI not allowed for this client` (tanto em registro dinamico quanto em CIMD). O Base44 so aceita retorno em `localhost`/`127.0.0.1`; por isso o redirect do Base44 continua sendo o relay local automatico `http://127.0.0.1:8787/oauth/callback`.
  - Novo botao **Abrir pelo ESP32** (`mcpOpenEsp32Callback`, `mcpEsp32CallbackUrl`) no grupo "Concluir OAuth pelo ESP32": aceita a URL de retorno colada (inclusive a do relay `127.0.0.1:8787`), extrai `code`/`state`/`iss` e abre `https://esp32.canalqb.com.br/mcp/oauth/callback?...`, que encaminha para o Supabase e conclui a conexao.
  - Textos de ajuda atualizados: o Base44 recusa HTTPS; o relay local sobe automaticamente com o Portal Engine; se o retorno nao abrir (ex.: navegador em outro aparelho), usar **Abrir pelo ESP32** ou um Personal Access Token do Base44 (Autenticacao = Bearer token).
  - Aviso `base44RedirectWarning` atualizado com o motivo real e as alternativas.
  - Nova rota publica `GET /functions/v1/mcp/client-metadata.json` (CIMD) com `client_id` igual a URL e `redirect_uris` incluindo o callback do ESP32 e o relay local.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.67. **`firmware/src/agent_html.h`:** reconstruido (HTML 878.767 B, gzip 239.954 B, ASCII puro, JS validado). **`releases/v0.8.67/`:** `manifest.json`, `SHA256SUMS.txt`, `RELEASE_NOTES.md` e binarios (`firmware.bin` 1.715.104 B, SHA-256 `172f40c30622179a1aedf0eaecb2bbd8233f415b643079a402a65b5977744a21`).
### Verificacao
- Base44 ao vivo com `redirect_uri=https://esp32.canalqb.com.br/mcp/oauth/callback`: HTTP 400 `Redirect URI not allowed for this client`; com `http://127.0.0.1:8787/oauth/callback`: HTTP 302 para a tela de consentimento.
- Relay local ativo (`127.0.0.1:8787/health` 200) e caminho completo testado com state real: relay responde 302 para `/functions/v1/mcp/oauth/callback` do Supabase preservando `code`/`state`/`iss`; com code invalido o Supabase retorna erro limpo `Authorization code is invalid or expired` (sem 500).
- `mcpEsp32CallbackUrl` validado em Node: reescreve `http://127.0.0.1:8787/oauth/callback?...` para `https://esp32.canalqb.com.br/mcp/oauth/callback?...` preservando `code`, `state` e `iss`.
- `python ferramentas/security-check.py`: 0 critico / 10 avisos conhecidos.
- Firmware 0.8.67 compilado (RAM 33,0% / 108.048 B, Flash 86,0% / 1.690.132 B), publicado por OTA (`verified:true`) e verificado ao vivo (`fw=0.8.67`, `backend=ready`, HTML servido com os marcadores do botao "Abrir pelo ESP32").

## [0.8.66] — 2026-12-24
### Corrigido
- **Vozes distintas no TTS (chat e WhatsApp) (`supabase/functions/_shared/audio.ts`, funcoes `tts` e `whatsapp-webhook` publicadas):**
  - Causa raiz: o modelo `gemini-2.5-flash-preview-tts` tem cota gratuita muito baixa; apos poucas requisicoes retornava 429 e o codigo caia no TTS do Google Tradutor (`translateSpeechMp3`), que tem uma unica voz generica para todos os nomes de voz.
  - Nova cadeia de modelos com cotas separadas: `gemini-3.8-flash-lite-tts`, `gemini-3.8-flash-tts`, `gemini-3.1-flash-tts-preview` e `gemini-2.5-flash-preview-tts`, com cooldown de 10 min por modelo em 429/cota e 24 h em 404/nao suportado.
  - `parseWavPcm` (WAV 8/16/24/32-bit mono/estéreo) e `decodeGeminiAudio` (`audio/wav`, `audio/mpeg` e PCM L16 com `rate=` do mime), sempre convertendo para MP3 com `lamejs`.
  - Fallback para a voz generica do Google Tradutor desligado por padrao; so e ativado com `TTS_ALLOW_TRANSLATE_FALLBACK=1`.
  - Cache do endpoint `tts` com chave v2 (`v2|voz|texto`), ignorando entradas antigas da voz generica; cabecalho `X-TTS-Model` informa o modelo usado.
- **Latencia do audio no chat (`firmware/web/agent.html`):**
  - `speakText` sintetiza e toca em blocos: primeiro trecho de ate 160 caracteres (`splitSpeechStream`) para comecar a falar antes, demais blocos de ate 420 caracteres com prefetch do proximo enquanto o atual toca.
  - Cache local de audio ampliado para 32 blobs (`TTS_CACHE_MAX=32`); se a voz HD falhar, usa a voz local do aparelho; se o navegador bloquear a reproducao, mostra o botao de toque para liberar.
- **Latencia do audio no WhatsApp (`supabase/functions/whatsapp-webhook/index.ts`):**
  - Resposta dividida em blocos de 420 caracteres, sintese em paralelo (ate 3 simultaneos), juncao em um unico MP3 com `concatMp3` (remove ID3v2 de cada parte) e envio de um so audio.
  - Se todos os modelos falharem, envia a resposta em texto com aviso (`Nao consegui gerar o audio agora...`).
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.66. **`firmware/src/agent_html.h`:** reconstruido (HTML 876.746 B, gzip 239.500 B, ASCII puro, JS validado). **`releases/v0.8.66/`:** `manifest.json`, `SHA256SUMS.txt`, `RELEASE_NOTES.md` e binarios (`firmware.bin` 1.714.656 B, SHA-256 `3fc4904803b8aed231bce8c9b9d75caf97c5aeaf8e8a4dfb59991edb4704c358`).
### Verificacao
- `deno test` dos helpers de audio (`test_audio_unit.ts`): 5 aprovados, 0 falhas (concatMp3, splitSpeechChunks, WAV->MP3, L16 + fallback em 429, sem fallback generico por padrao).
- Teste ao vivo do endpoint `tts`: 8 vozes (Aoede, Kore, Leda, Zephyr, Puck, Charon, Orus, Fenrir) retornaram `provider=gemini` com 8 hashes distintos de 8; cache hit em 0,96 s.
- Teste ao vivo de sintese em paralelo (3 blocos): 11,01 s no total (contra ~30 s sequencial), MP3 concatenado com 2281 frames, 0 frames invalidos, 54,74 s de audio.
- `splitSpeechStream` validado em Node (primeiro bloco <= 160, demais <= 420, conteudo preservado).
- `python ferramentas/security-check.py`: 0 critico / 10 avisos conhecidos.
- Firmware 0.8.66 compilado (RAM 33,0% / 108.048 B, Flash 85,9% / 1.689.684 B), publicado por OTA (`verified:true`) e verificado ao vivo (`fw=0.8.66`, `backend=ready`, HTML servido com os marcadores do playback em blocos).

## [0.8.65] — 2026-12-24
### Adicionado
- **Callback OAuth dos servidores MCP pelo proprio ESP32 (`firmware/src/main.cpp`):**
  - Novas rotas HTTPS `GET /mcp/oauth/callback` e `GET /oauth/mcp/callback` (`httpsMcpOAuthCallbackHandler`) que respondem `302 Found` para `SB_FUNCTIONS_URL + /mcp/oauth/callback` preservando a query string (`code`, `state`, `error`, `iss`), com `Cache-Control: no-store` e `Connection: close`, sem registrar o conteudo do callback nos logs.
  - O callback publico `https://esp32.canalqb.com.br/mcp/oauth/callback` agora e o `redirect_uri` padrao dos provedores MCP que aceitam HTTPS (Hugging Face, fal.ai, Replicate e outros).
- **Conclusao manual pelo ESP32 na tela de MCP (`firmware/web/agent.html`):**
  - Novo grupo **Concluir OAuth pelo ESP32** com campo `#mcpCallbackUrl`, botao **Concluir OAuth** (`mcpFinishCallbackUrl`) e mensagem `#mcpCallbackMsg`; `mcpParseCallbackUrl` aceita URL completa, query string ou `code=...&state=...` e envia `action:'oauth_callback'` ao backend, atualizando o servidor e o resultado do OAuth.
  - Dicas e mensagens atualizadas (`MCP_ESP32_REDIRECT`, `mcpIsEsp32Redirect`, "OAuth via ESP32", "relay local automatico") e abertura da autorizacao sem bloquear quando o relay local ainda nao respondeu, orientando a colar a URL de retorno no novo campo.
- **Relay local OAuth automatico no Portal Engine (`portal_engine/service.py`):**
  - `_McpOAuthRelay` inicia automaticamente o relay de `ferramentas/mcp_oauth_relay.py` em `127.0.0.1:8787` junto com o servico (`--no-mcp-relay` desativa; `--mcp-relay-port` altera a porta), sem exigir `iniciar-mcp-relay.bat`; se a porta ja estiver em uso, reaproveita o relay existente.
- **Backend MCP (`supabase/functions/_shared/mcp.ts`, funcoes `mcp` e `ai-router` publicadas):**
  - `mcpRedirectUrl()` passa a retornar `https://esp32.canalqb.com.br/mcp/oauth/callback` por padrao (`MCP_ESP32_REDIRECT_URL`/`MCP_OAUTH_REDIRECT_URL` permitem override); `normalizeOAuthRedirectUrl` aceita o callback do ESP32 (`/mcp/oauth/callback` e `/oauth/mcp/callback`) e loopback local (`localhost`/`127.0.0.1` com porta e caminho).
  - Servidores Base44 sem `oauth_redirect_url` informado passam a usar automaticamente `http://127.0.0.1:8787/oauth/callback` (unico formato aceito pelo Base44, que recusa redirect HTTPS com `Redirect URI not allowed for this client`); aviso atualizado para mencionar o relay automatico e a conclusao pelo ESP32.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.65. **`firmware/src/agent_html.h`:** reconstruido (HTML 875.584 B, gzip 239.112 B, ASCII puro, JS validado). **`releases/v0.8.65/`:** `manifest.json`, `SHA256SUMS.txt`, `RELEASE_NOTES.md` e binarios (`firmware.bin` 1.714.272 B, SHA-256 `b7aec465a303971f9f11d8ee62554321c2e8a9a5bbc75177bb6719c496131b62`).
### Verificacao
- `deno test` dos helpers MCP (`test_mcp_unit.ts`): 7 aprovados, 0 falhas.
- Relay local ativo pelo servico (`127.0.0.1:8787/health` 200; `/oauth/callback?code=abc&state=xyz` 302 para o callback Supabase); `python -m unittest portal_engine.tests.test_auto_service`: 4 testes OK.
- Teste ao vivo do backend (`mcp`): redirect invalido bloqueado (400 `invalid_redirect_url`); Base44 sem redirect usa relay local automatico sem aviso e `auth_url` com `redirect_uri=http://127.0.0.1:8787/oauth/callback`; Base44 com relay explicito OK; servidor nao-Base44 aceita `https://esp32.canalqb.com.br/mcp/oauth/callback`; `oauth_callback` com state invalido retorna 400 limpo.
- `python ferramentas/security-check.py`: 0 critico / 10 avisos conhecidos.
- Firmware 0.8.65 compilado (RAM 33,0% / 108.048 B, Flash 85,9% / 1.689.300 B), publicado por OTA (`verified:true`) e verificado ao vivo (`fw=0.8.65`, `backend=ready`, HTML servido com os marcadores do callback ESP32 e do campo "Concluir OAuth pelo ESP32"); rotas publicas `/mcp/oauth/callback` e `/oauth/mcp/callback` retornam 302 para o callback Supabase.

## [0.8.64] — 2026-12-24
### Adicionado
- **Colar imagem no prompt do chat com visao pela IA (`firmware/web/agent.html`):**
  - Colar com **Ctrl+V** ou botao direito no campo `#q` (inclusive imagens copiadas de outros sites) le `clipboardData.items`/`files` (`handlePromptPaste`), mostra previa em chips (`#pAttach`, `.pattach`, `.patt`) com miniatura, nome, tamanho e botao de remover; limite de 4 imagens por mensagem e 12 MB por imagem.
  - Nova opcao **Colar imagem copiada** no menu `+` do prompt (`pasteImageFromClipboard`, `navigator.clipboard.read()`), com icone SVG e selo `Visao IA`; nova linha de dica mencionando Ctrl+V.
  - Compressao automatica no navegador (`preparePastedImage`): redimensiona para no maximo 1280 px e converte para JPEG q=0.88 quando necessario; mantem o original apenas para imagens nao SVG/GIF com ate 700 KB e dimensoes dentro do limite.
  - Envio junto ao texto: `send()` ignora comandos (`/biblioteca`, chamados, portais, motor) quando ha imagens anexadas, usa `Analise a imagem anexada.` se o prompt estiver vazio, faz upload para `CanalQb_AI/biblioteca` no Google Drive (`upload_library` para arquivos ate 3000 B ou `init_upload_library` + `PUT` resumable direto do navegador), adiciona `[[canalqb_img:<id>]]` somente no texto enviado (`wireText`) e exibe miniaturas da mensagem do usuario (`addUserWithImages`, `.msg.user .uimgs`, clique abre lightbox).
  - `sessionsPostRetry`: repete ate 3 vezes chamadas ao proxy `/api/sessions` quando o ESP32 responde falha transitoria (`sem resposta do servidor`/`tls_ocupado`), evitando erro ao colar imagens em momentos de oscilacao do TLS.
  - `clearPendingImgs` limpa previas e libera object URLs ao enviar, iniciar novo chat ou sair da sessao.
- **Visao no backend `ai-router` (`supabase/functions/ai-router/index.ts`, publicado):**
  - Detecta marcadores `[[canalqb_img:<id>]]` na ultima mensagem do usuario, valida que o arquivo esta em `CanalQb_AI/biblioteca` no Google Drive, e imagem suportada (`png/jpeg/webp/gif/bmp`) e tamanho ate 8 MB, baixa o binario e monta partes `image_url` com data URL base64; remove os marcadores do historico antigo.
  - Filtra candidatos de modelo quando a mensagem tem imagem (`VISION_MODEL_RE`: Gemini, GPT-4o/4.1, Claude, VL, Omni etc.) e retorna erro claro se nenhum modelo do dispositivo suportar visao.
  - `contentToText` passa a tratar conteudo multimodal na deteccao de tarefas longas.
- **Diagnostico no firmware (`firmware/src/main.cpp`):** falha do proxy `/api/sessions` para `/drive-sessions` agora registra `drive-sessions sem resposta` com `sbLastFail`, `code` e heap em `esp32.device_logs`.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.64. **`firmware/src/agent_html.h`:** reconstruido (HTML 872.602 B, gzip 238.344 B, ASCII puro, JS validado). **`releases/v0.8.64/`:** `manifest.json`, `SHA256SUMS.txt`, `RELEASE_NOTES.md` e binarios (`firmware.bin` 1.713.040 B, SHA-256 `f31ae72f4d7ebe5e3a48121558b326a49f0d92d1fd90f5b5e57e1eac876bf9e0`).
### Verificacao
- Teste de UI com Playwright (Chrome headless, backend simulado): evento `paste` com PNG gera chip de previa, envio com texto anexa `[[canalqb_img:...]]`, chama `init_upload_library` e faz `PUT` direto, limpa previas e mostra miniaturas na mensagem; envio so de imagem usa `Analise a imagem anexada.`; remocao de chip e linha **Colar imagem copiada** no menu `+` OK; nenhum erro de pagina.
- Teste ao vivo de visao pelo navegador via ESP32: gerou JPEG 1280x960 (`CANALQB 12345` / `TESTE DE VISAO`), `init_upload_library` com retry OK, `PUT` direto no Google Drive HTTP 200, `/api/chat` com marcador respondeu `"A imagem exibe os textos \"CANALQB\" e \"TESTE DE VISAO\", além do número \"12345\"."` (7,9 s) e limpeza do arquivo de teste OK.
- Teste ao vivo da UI completa no ESP32 0.8.64 (Playwright/Chrome headless): evento `paste` com JPEG 1280x960 gerou chip `imagem-colada-...jpg` (35 KB), envio pelo botao Enviar mostrou miniatura em `.msg.user .uimgs`, respondeu `"A imagem exibe o texto \"CANALQB 54321\" acompanhado pelo número 54321 e pela frase em verde \"TESTE UI COLAR\"."` e nao gerou erros de pagina.
- Teste ao vivo anterior com WebP de 116 KB (multimetro) OK e regressao de chat somente texto OK (`OK.`).
- `python ferramentas/security-check.py`: 0 critico / 10 avisos conhecidos; firmware 0.8.64 compilado (RAM 33,0% / 108.048 B, Flash 85,9% / 1.688.096 B), publicado por OTA e verificado ao vivo.

## [0.8.63] — 2026-12-24
### Adicionado
- **Biblioteca inline no chat + botao "Usar arquivo" (`firmware/web/agent.html`):**
  - Novo botao **Usar arquivo** (`#useFileBtn`) na barra do prompt, com icone SVG de arquivo/upload.
  - Comandos `/biblioteca` e `/biblioteca <filtro>` no prompt: o chat adiciona a mensagem do usuario e abre um modal da Biblioteca dentro do corpo da conversa (`#inlineLibMsg`), com busca, filtros/chips, alternancia Detalhes/Ícones, envio de arquivo, atualizar, abrir pasta no Drive e acao **Usar** por arquivo.
  - A Biblioteca global (`#pBiblioteca`) e o modal inline compartilham estado, filtro, ordenacao, visualizacao e renderizacao (`LIB_IDS`, `libEl`, `libRootEl`, `renderLibraryInto`, `libBound`, `libInitEvents`, `libSetView`).
  - Acao **Usar** (`useLibraryFile`): para arquivos de texto/Google Docs/Sheets/Slides chama `read_library` no backend e insere o conteudo no prompt (`libAppendPrompt`, limite de 1900 caracteres para respeitar o maxlength 2000); para imagens, binarios e pastas insere bloco de referencia com nome, tipo, tamanho e link do Drive. Em ambos os casos adiciona um cartao de importacao no chat (`libImportCard`) com miniatura, metadados e link **Abrir no Drive**.
  - Botoes da barra do prompt, barra de acoes das mensagens (`.mbar`), blocos de codigo, graficos e acoes da Biblioteca (Abrir, Copiar link, Usar, Excluir, Enviar arquivo, Atualizar, Abrir pasta no Drive, Detalhes, Icones) passam a usar icones SVG inline (`ICON_SVG`) no lugar de emojis/caracteres.
  - Placeholder do prompt atualizado para `Digite sua mensagem, @hostname, /biblioteca ou diga CanalQb...`; `resetUiLoggedOut` fecha o modal inline.
- **Backend `read_library` (`supabase/functions/drive-sessions/index.ts`):** nova acao que valida o `file_id` dentro de `CanalQb_AI/biblioteca`, exporta Google Docs/Sheets/Slides para texto/CSV, le arquivos de texto (ate 1800 caracteres, com flag `truncated`) e retorna `text:false` com URL do Drive para binarios/imagens/pastas; `fileInFolder` passa a trazer `mimeType`, `size` e `webViewLink`.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.63. **`firmware/src/agent_html.h`:** reconstruido (HTML 861.547 B, gzip 235.479 B, ASCII puro, JS validado). **`releases/v0.8.63/`:** `manifest.json`, `SHA256SUMS.txt`, `RELEASE_NOTES.md` e binarios (`firmware.bin` 1.709.904 B, SHA-256 `0b12822e8db32a2dd388328a473212e8b836fd80ff3f1f4ed7774d31c20b837c`).
### Verificacao
- Teste de UI com Playwright (Chrome headless): icones SVG na barra do prompt, `#useFileBtn`, modal inline aberto por `/biblioteca` com tabela e botoes **Usar**, importacao de `manual.md` inserindo conteudo no prompt e cartao no chat, importacao de `foto.jpeg` inserindo referencia/link do Drive, filtro `/biblioteca manual`, icones SVG em `.mbar` e nenhum erro de pagina.
- Backend `drive-sessions` publicado no Supabase; teste ao vivo via ESP32: `list_library` 4 arquivos, `read_library` de `PEDIDO-UNIFICADO.md` retornou `text:true` (696 caracteres), pasta e imagem retornaram `text:false` com link do Drive.
- `python firmware/scripts/build_web.py` OK; `python ferramentas/security-check.py` 0 critico / 10 avisos conhecidos; firmware 0.8.63 compilado (RAM 33,0% / 108.048 B, Flash 85,7% / 1.684.968 B), publicado por OTA (`verified:true`) e verificado ao vivo (`fw=0.8.63`, `backend=ready`, HTML servido com os marcadores da Biblioteca inline e icones SVG).

## [0.8.62] — 2026-12-24
### Adicionado
- **Portal Engine automatico integrado ao CanalQb (servico local + Supabase + Google Drive + UI/chat):**
  - **`supabase/functions/portal-engine-sync/index.ts`:** Edge Function que exporta (com POST autenticado por `PORTAL_ENGINE_SYNC_TOKEN` ou chaves de servico) os portais cadastrados com senha descriptografada em memoria e as conexoes Google Drive com refresh token, sem gravar segredos em logs/respostas de erro.
  - **`portal_engine/integration/supabase_sync.py`:** importa/atualiza portais do CanalQb por `supabase_id`/URL/slug, guarda credenciais somente no cofre criptografado, respeita `is_active` (mapeia para permissao `none`/`read` sem rebaixar permissoes manuais) e importa automaticamente o refresh token do Drive ja autorizado no dispositivo; provisiona o token de sincronizacao quando ausente.
  - **`portal_engine/service.py`:** servico local em segundo plano que sincroniza com o Supabase periodicamente, aprende automaticamente portais ativos/pendentes (Playwright + modelo), sincroniza o conhecimento com o Google Drive, sobe a API HTTP em `127.0.0.1:8790` e supervisiona o MCP Streamable HTTP em `127.0.0.1:8788/mcp`; inclui `--once`, `--discover`, `--status`, `--stop`, `--install-autostart`, `--install-only`, `--uninstall-autostart` e registro no autostart do Windows (`CanalQbPortalEngine.vbs`).
  - **`portal_engine/api.py` / `portal_engine/main.py`:** novas rotas `/auto/status`, `/auto/sync`, `/auto/sync-drive`, `/auto/discover`, `/auto/run`, `/resolve`, `/portals/{id}/status`; CORS para `esp32.canalqb.com.br`, `192.168.*`, `10.*`, `localhost`/`127.0.0.1` com `Access-Control-Allow-Private-Network`; `/portals` enriquecido com contagens de paginas/elementos/workflows/regras, status de aprendizado e Drive; subcomandos `service`, `install-autostart` e `uninstall-autostart`.
  - **`portal_engine/iniciar-portal-engine.bat` / `instalar-autostart-portal-engine.bat` / `parar-portal-engine.bat` / `status-portal-engine.bat`:** launchers do servico automatico.
  - **`firmware/web/agent.html`:** cartao **Motor de Portais** em Configuracoes > Portais (Verificar motor, Sincronizar CanalQb, Aprender agora, Sincronizar Drive), status do motor por portal cadastrado com botao **Aprender no motor**, comandos `/motor` (`sincronizar`, `drive`, `aprender <portal>`, `<portal> <pedido>`), frases naturais (`aprender portal X`, `sincronizar motor`, `sincronizar drive`, `motor do portal X: ...`) e enriquecimento do contexto do chat com paginas/workflows/regras aprendidos.
  - **`portal_engine/tests/test_auto_service.py`:** testes de importacao/atualizacao/toggle de portais, importacao do token Drive, worker automatico, API e CORS, e regressao de descoberta em portal sem tela de login.
  - **`docs/PORTAL_ENGINE.md` / `portal_engine/README.md`:** documentacao do fluxo automatico, rotas, CLI, testes e limitacoes.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.62. **`firmware/src/agent_html.h`:** reconstruido (HTML 842.359 B, gzip 231.468 B, ASCII puro, JS validado).
### Corrigido
- **`portal_engine/browser/playwright_driver.py`:** portal cuja pagina inicial nao exige login (ex.: Netflix) chamava `self.storage_state()` em vez de `self.storage_state_now()`, gerando `TypeError: 'NoneType' object is not callable` na descoberta; agora retorna a sessao atual corretamente.
- **`portal_engine/service.py`:** `--install-only` agora instala de fato o autostart (antes iniciava o servico em primeiro plano) e o VBS e gravado com quebras de linha e aspas validas no Windows (`\n` e aspas duplicadas), permitindo a execucao pelo `wscript`/Startup.
- **`portal_engine/service.py`:** a descoberta automatica em lote nao dispara mais uma segunda sincronizacao com o Google Drive ao final do ciclo; o Drive e sincronizado uma unica vez apos as descobertas.
- **`portal_engine/memory/google_drive.py`:** arquivos novos eram enviados com `uploadType=media` e metadados multipart ignorados, criando arquivos `Untitled` na raiz do Drive; agora o cliente cria os metadados (nome/pasta) antes de enviar o conteudo e compara o `md5Checksum` remoto para pular arquivos inalterados (`unchanged`).
### Verificacao
- `python -m unittest portal_engine.tests.test_portal_engine -v` (heuristic): 10/10 OK; `python -m unittest portal_engine.tests.test_auto_service -v`: 4/4 OK.
- Sincronizacao real: 3 portais importados do CanalQb com credenciais no cofre (`auth_ok: true`), token do Drive importado (conta Google autorizada), `sync-drive` OK com 19/88/14 arquivos por portal em `CanalQb_PortalEngine`.
- Descoberta real: Portal Corporativo (`portal_001`) login OK, 3 paginas, 328 elementos, 5 workflows, 7 regras (67,6 s); Portal Corporativo (`portal_003`) login OK, 1 pagina, 3 elementos, 3 workflows, 1 regra (13 s); Netflix (`portal_002`) sem tela de login, 25 paginas, 1591 elementos, 27 workflows, 27 regras (descoberta automatica concluida; analise com fallback heuristico no modo auto).
- Servico automatico em execucao em `127.0.0.1:8790` (API) e MCP em `127.0.0.1:8788/mcp`, com autostart instalado (`CanalQbPortalEngine.vbs`) e ciclo automatico ativo (sync a cada 5 min, descoberta a cada 24 h, Drive automatico); `/portals` confirma 3 portais com `needs_discovery:false`, `auth_ok:true` e `drive_synced_at` preenchido.
- Drive real: estrutura `CanalQb_PortalEngine/portals/<id>/...` populada corretamente; 727 arquivos orfaos `Untitled` (594 JSON + 133 PNG) de sincronizacoes anteriores foram removidos da raiz; segunda sincronizacao do `portal_001` reaproveitou 17/19 arquivos inalterados por MD5.
- Servico/API testados localmente (`/health`, `/auto/status`, `/portals`, `/resolve?q=support_portal`, CORS preflight 200 com `Access-Control-Allow-Private-Network: true`, MCP 8788 ouvindo); nenhuma senha em texto puro em SQLite/conhecimento.
- `python firmware/scripts/build_web.py` OK; `python ferramentas/security-check.py` 0 critico; firmware `0.8.62` compilado, publicado por OTA e verificado ao vivo.

## [Portal Engine 0.2.0] — 2026-12-24
### Adicionado
- **Operacao automatica do Portal Engine:** sincronizacao periodica com o CanalQb (Supabase) via Edge Function `portal-engine-sync`, importacao automatica do refresh token do Google Drive, aprendizado automatico de portais ativos/pendentes, sincronizacao automatica do conhecimento com o Drive, servico local com autostart do Windows, API HTTP em `127.0.0.1:8790` e MCP Streamable HTTP supervisionado em `127.0.0.1:8788/mcp`.
- **Integracao com o chat/UI do CanalQb:** cartao **Motor de Portais** na aba Portais, status por portal, botoes de sincronizar/aprender/Drive e comandos `/motor` no chat.
- **`portal_engine/__init__.py`:** versao 0.2.0.

## [0.8.61] — 2026-12-24
### Corrigido
- **`Erro: sem resposta do servidor.` intermitente no chat (inclusive em "ola"):** o corpo JSON enviado ao `/ai-router` era montado em `String` no heap enquanto o `system_prompt` enviado pelo navegador (até ~19 KB) ainda ocupava outro buffer. Com o heap fragmentado, o maior bloco livre caía para ~31 KB e o handshake mbedTLS falhava na hora (`code=-1`), esgotando as tentativas em ~5 s.
  - **`firmware/src/main.cpp`:** o corpo do `/ai-router` agora é enviado em streaming (`BodyPlan` + `BodyStream` via `HTTPClient::sendRequest("POST", Stream*, size)`), sem alocar o JSON inteiro no heap durante o handshake TLS; o `system_prompt` é reaproveitado como fatia JSON bruta do `chatBuf`, sem decodificar/copiar para outra `String`.
  - **`firmware/src/main.cpp`:** `callAgent` e `streamAgentToHttps` usam o mesmo plano sob `TlsGuard`; `httpsChatHandler` deixou de extrair `system_prompt` para `String`; novo `releaseString()` devolve de fato buffers temporários ao heap (no `WString` do ESP32, atribuir `""` mantém a capacidade alocada).
  - **`firmware/src/main.cpp`:** heartbeat só é disparado quando `!sbTlsActive` e há `deviceToken`, e só marca `lastHeartbeat` quando realmente envia, evitando adiar os logs pendentes por 5 min.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.61.
### Verificacao
- Testes ao vivo com prompts de sistema de 9 KB a 19 KB (antes falhavam acima de ~12 KB), histórico completo, streaming e verificação de heap/`max_alloc`.

## [0.8.59] — 2026-12-24
### Corrigido
- **`Erro: conexao interrompida durante a geracao` no chat em streaming:** o `HTTPClient::writeToStream()` do framework verifica `connected()` antes de drenar o buffer TLS e podia descartar o ultimo chunk da resposta SSE (deltas + evento `done`) quando o Supabase fechava a conexão logo após enviá-lo. O firmware agora lê a resposta SSE diretamente do socket TLS com um leitor próprio (`pumpSseStream`) que drena `available()` antes de tratar EOF, com suporte a `Transfer-Encoding: chunked` e SSE puro.
  - **`firmware/src/main.cpp`:** novo `pumpSseStream` usado no lugar de `http.writeToStream`; `SseForwardStream` contabiliza `bytesForwarded`; quando o stream termina sem `done`, o firmware registra `ai-router stream incompleto: pump=... bytes=... hist=... heap=... max=...` nos logs do dispositivo para diagnóstico.
  - **`firmware/web/agent.html`:** se o evento `done` vier com erro mas já houver texto recebido, o frontend aproveita o texto como resposta parcial em vez de descartar tudo e exibir erro.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.59. **`firmware/src/agent_html.h`:** reconstruído.
### Verificacao
- `python firmware/scripts/build_web.py` OK; `python ferramentas/security-check.py` 0 crítico; firmware `0.8.59` compilado, publicado por OTA e verificado ao vivo com testes de chat em streaming (incluindo respostas maiores e repetidas) sem `stream incompleto`.

## [0.8.58] — 2026-12-24
### Corrigido
- **Chat travado em "ola" retornando `Erro: sem resposta do servidor.`:** causa dupla — (1) o modelo padrão/selecionado apontava para provedores quebrados (`tokenrouter/deepseek` com HTTP 401 e `nvidia_nim/moonshotai/kimi-k3.1-pro`/`minimax` com timeout); (2) o frontend aguardava `loadPortals(true)` antes de enviar a mensagem e repetia a listagem a cada 90 s, enquanto o streaming do ESP32 abria TLS concorrente com chamadas de fundo e esgotava o heap.
  - **`supabase/migrations/0018_gemini_default_model.sql`:** ativa `gemini-2.5-flash` e `gemini-flash-lite-latest` no provedor `gemini` e marca como `deprecated` os modelos ativos de `deepseek` e `tokenrouter`.
  - **`supabase/functions/device-config/index.ts`:** prioridade e modelo preferido passam a usar `gemini-2.5-flash` (depois `gemini-flash-lite-latest` e NVIDIA).
  - **`supabase/functions/ai-router/index.ts`:** `FAST_FALLBACKS` usa apenas os modelos Gemini confiáveis (sem fallback para DeepSeek/TokenRouter com 401).
  - **`firmware/src/main.cpp`:** novo `TlsGuard` serializa o streaming do chat com as demais chamadas TLS de saída (evita dois contextos mbedTLS simultâneos e queda de heap); timeout de keepalive do Drive (`with_config:false`) reduzido para 10 s/1 tentativa e listagem de portais para 15 s/2 tentativas; modelo selecionado inválido é corrigido e persistido em NVS.
  - **`firmware/web/agent.html`:** envio não bloqueia mais em `loadPortals(true)`; removido o `setInterval` de 90 s que atualizava portais; `loadStatus()` valida `prefs.selected_model` contra o catálogo e corrige a preferência local.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.58. **`firmware/src/agent_html.h`:** reconstruído.
### Verificacao
- Migração 0018 aplicada (apenas `gemini-2.5-flash` e `gemini-flash-lite-latest` ativos entre Gemini/DeepSeek/TokenRouter); Edge Functions `device-config` e `ai-router` publicadas; `python firmware/scripts/build_web.py` OK (ASCII puro + JS validado; HTML 827.293 B, gzip 227.367 B); `python ferramentas/security-check.py` 0 crítico; firmware `0.8.58` compilado, publicado por OTA e verificado ao vivo.

## [0.8.57] — 2026-12-24
### Alterado
- **Voz padrão das respostas em áudio do WhatsApp = Puck [Humana HD] - Masculina natural e animada:**
  - **`supabase/functions/_shared/whatsapp.ts`:** novo `DEFAULT_VOICE = 'Puck'`; `cleanVoice` usa Puck quando a voz estiver vazia ou inválida (antes Aoede).
  - **`supabase/functions/whatsapp-config/index.ts`:** configuração padrão e `disconnect` usam `DEFAULT_VOICE` (Puck).
  - **`firmware/web/agent.html`:** seletor **Voz das respostas em áudio** com a opção `Puck [Humana HD] - Masculina natural e animada` e padrão Puck no carregamento/salvamento automático.
  - **`supabase/migrations/0017_whatsapp_voice_puck.sql`:** altera o default da coluna `reply_voice` para `Puck` e migra configurações ainda em `Aoede`/vazias para `Puck`.
  - **`docs/WHATSAPP.md`:** documentada a voz padrão Puck e a migração 0017.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.57. **`firmware/src/agent_html.h`:** reconstruído.
### Verificacao
- `python firmware/scripts/build_web.py` OK (ASCII puro + JS validado; HTML 827.411 B, gzip 227.412 B); `python ferramentas/security-check.py` 0 crítico; migração 0017 aplicada, Edge Functions `whatsapp-config` e `whatsapp-webhook` publicadas; configuração ativa atualizada para `reply_voice=Puck` no Supabase e no Google Drive (`drive_saved: true`, tokens preservados); firmware `0.8.57` compilado, publicado por OTA e verificado ao vivo (`fw=0.8.57`, `backend=ready`, opção e padrões Puck presentes no HTML servido).

## [0.8.56] — 2026-12-24
### Adicionado
- **Relay local OAuth para MCP (`ferramentas/mcp_oauth_relay.py` + `ferramentas/iniciar-mcp-relay.bat`):** resolve o erro `Redirect URI not allowed for this client` do MCP do Base44. O Base44 só aceita OAuth com `redirect_uri` de ferramentas suportadas ou em `localhost`; o relay escuta somente em `127.0.0.1:8787`, expõe `/health` e encaminha `/oauth/callback` para o callback do Supabase preservando apenas `state`, `code` e erros (sem registrar códigos/estado nos logs).
- **`oauth_redirect_url` por servidor MCP (`supabase/functions/_shared/mcp.ts`):** campo opcional validado (apenas `http://localhost:<porta>/...` ou `http://127.0.0.1:<porta>/...`; vazio usa o callback padrão do Supabase). Quando o redirect muda, o cliente DCR antigo é descartado para novo registro; `save_server`/`connect` retornam `warning` quando o Base44 é usado sem relay local. `list` expõe `oauth_redirect_url_default`.
- **UI MCP (`firmware/web/agent.html`):** campo **Redirect URI OAuth (opcional)** no modo personalizado, uso automático de `http://127.0.0.1:8787/oauth/callback` ao conectar `app.base44.com`, verificação de `/health` do relay antes de abrir a autorização e aviso claro quando o relay não responde. `firmware/src/agent_html.h` reconstruído.
### Corrigido
- **Login OAuth no MCP do Base44:** o callback do Supabase era rejeitado pelo Base44 (`invalid_request` / `Redirect URI not allowed for this client`). O fluxo agora usa o relay local em `127.0.0.1:8787`, endereço aceito pelo Base44 via DCR (302 para consentimento). O Device Code Flow do Base44 só aceita o `client_id` da CLI oficial e o Personal Access Token não é documentado para o MCP.
- **`docs/MCP.md`:** documentados o diagnóstico do Base44, o relay local, o campo `oauth_redirect_url` e os passos de uso.
### Verificacao
- `npx -y deno check` OK em `_shared/mcp.ts`, `mcp/index.ts` e `ai-router/index.ts`; testes unitários Deno 7/7 OK (incluindo `normalizeOAuthRedirectUrl`, `resolveMcpRedirectUrl` e aviso Base44); testes do relay Python OK (`/health`, `/oauth/callback`, descarte de parâmetros, CORS, `OPTIONS`) e `/health` validado localmente em `127.0.0.1:8787`; `mcp` Edge Function publicada e teste ao vivo do Base44 OK (servidor sem relay retorna aviso; com relay retorna `auth_url` com `redirect_uri=http://127.0.0.1:8787/oauth/callback`); `python firmware/scripts/build_web.py` OK (ASCII puro + JS validado; HTML 827.392 B, gzip 227.401 B); `python ferramentas/security-check.py` 0 crítico / 10 avisos conhecidos; firmware `0.8.56` compilado, publicado por OTA e verificado ao vivo (`fw=0.8.56`, `backend=ready`, marcadores MCP/relay presentes no HTML servido).

## [Portal Engine 0.1.0] — 2026-12-24
### Adicionado
- **Motor Inteligente de Aprendizado e Automacao de Portais (`portal_engine/`):** servico local em Python, independente do firmware, que cadastra portais, abre com Playwright/Chrome, autentica com credenciais protegidas em cofre local criptografado (Fernet), coleta DOM/acessibilidade/screenshots, usa o modelo de IA instalado (ou heuristica) para gerar resumo, regras e workflows, salva em SQLite + JSON versionado e sincroniza o conhecimento com o Google Drive.
  - **`portal_engine/core/`:** `portal_manager.py` (cadastro/resolucao/permissoes), `discovery_engine.py` (BFS com login, limites de paginas/profundidade, cliques seguros opcionais), `intelligence_engine.py` (analise de paginas/elementos/regras/workflows), `verification_engine.py` (checagens e deteccao de mudanca de pagina), `self_repair_engine.py` (reencontro de elementos e atualizacao de seletores), `execution_engine.py` (navegar, ler, pesquisar, clicar, preencher/enviar, baixar, enviar arquivo, executar workflow, verificar) e `engine.py` (fachada + pedidos em linguagem natural).
  - **`portal_engine/browser/`:** driver Playwright (Chrome/Chromium, `ignore_https_errors` por portal, `storage_state` no cofre), extrator DOM estruturado (texto, titulos, links, botoes, inputs, formularios, tabelas, dialogs, dicas de API), snapshot ARIA, screenshots com OCR opcional e resolvedor de seletores por papel/nome/CSS/id/testid.
  - **`portal_engine/intelligence/`:** roteador de modelos OpenAI-compatible (Ollama local/cloud, Gemini, OpenRouter, TokenRouter, DeepInfra, DeepSeek, NVIDIA NIM) com fallback automatico para heuristica deterministica (`PORTAL_ENGINE_MODEL=heuristic`), prompts tratando paginas como dados e planejamento de pedidos.
  - **`portal_engine/memory/`:** SQLite WAL (`portals`, `pages`, `elements`, `workflows`, `rules`, `history`, `executions`, `tests`, `audit_logs`, `knowledge_versions`), exportacao/importacao JSON (`portal.json`, `structure.json`, `pages/`, `elements/`, `workflows/`, `rules/`, `api_documentation/`, `tests/`, `history/`, `screenshots/`), indice global, busca e cliente Google Drive (OAuth 2.0 com `auth-drive` loopback e refresh token no cofre).
  - **`portal_engine/security/`:** cofre local criptografado, niveis de permissao `none/read/interact/change/critical`, confirmacao obrigatoria para `change`/`critical`, classificacao de risco por texto real do elemento, validacao de URL/dominio, bloqueio de acoes destrutivas e auditoria SQLite + JSONL com redacao de segredos.
  - **`portal_engine/mcp/server.py`:** servidor MCP com as ferramentas `portal_register`, `portal_discover`, `portal_analyze`, `portal_list`, `portal_get_knowledge`, `portal_search`, `portal_navigate`, `portal_read`, `portal_click`, `portal_fill_form`, `portal_execute_workflow`, `portal_download`, `portal_upload`, `portal_verify`, `portal_refresh_knowledge`, `portal_history`, `portal_repair`, alem de `portal_execute_request`, `portal_sync_drive` e `portal_status` (stdio, SSE ou Streamable HTTP).
  - **`portal_engine/api.py` / `portal_engine/main.py`:** API HTTP local (FastAPI) e CLI (`init`, `register`, `list`, `permissions`, `delete`, `discover`, `analyze`, `knowledge`, `search`, `execute`, `request`, `verify`, `repair`, `history`, `sync-drive`, `auth-drive`, `mcp`, `serve`).
  - **`portal_engine/tests/test_portal_engine.py`:** testes ponta a ponta com portal mock local e Chrome headless cobrindo descoberta, leitura, pesquisa, permissoes, confirmacao, formulario, download, upload, autorreparo, deteccao de mudanca, cofre sem texto puro, Drive fake sem segredos, MCP e API.
  - **`docs/PORTAL_ENGINE.md` / `portal_engine/README.md` / `.gitignore`:** documentacao completa, guia rapido e bloqueio de `portal_engine/data/`, `portal_engine/vault/` e `.env` no Git.
### Verificacao
- `python -m unittest portal_engine.tests.test_portal_engine -v` com `PORTAL_ENGINE_MODEL=heuristic`: 10/10 testes OK; handshake MCP real via stdio (`mcp.client.stdio`/`ClientSession`) OK com 20 ferramentas e `portal_status` respondendo; CLI `init`/`status` OK; `python ferramentas/security-check.py`: 0 critico / 10 avisos conhecidos; nenhuma alteracao de firmware/backend.

## [0.8.55] — 2026-12-24
### Corrigido
- **Respostas do chat com contexto de portal (ex.: Portal Corporativo) falhando com `Erro: sem resposta do servidor.`:**
  - **`firmware/src/main.cpp`:** o ESP32 falhava de forma intermitente na primeira tentativa de conexao TLS ao Supabase (`code=-1`, heap/max_alloc baixos) e o streaming do `/ai-router` desistia apos apenas 2 tentativas. Agora o streaming tenta ate **5 vezes** (com pausa de 900 ms e `waitBgTls()` entre tentativas), o `callAgent` tenta ate **4 vezes** e o proxy `POST /api/portals` tenta ate **4 vezes**.
  - **`firmware/src/main.cpp`:** removida uma copia extra do `system_prompt` antes da conexao TLS, o calculo de reserva do corpo JSON passou a considerar o tamanho exato escapado (`jsonEscapedLen`) evitando realocacoes/fragmentacao, e cada tentativa TLS falha agora registra `code`, `heap`, `max_alloc` e tempo nos logs do dispositivo (`device_logs`).
  - **`docs/PORTAL_CREDENTIALS.md`:** documentada a nova politica de tentativas TLS e o diagnostico.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.55.
### Verificacao
- `build_web.py` OK (ASCII puro + JS validado); `security-check.py` 0 critico / 10 avisos conhecidos; firmware compilado, publicado por OTA e verificado ao vivo em `0.8.55`; teste ao vivo do chat `quais informacoes eu tenho do portal Fornecedor` com login real no portal e resposta da IA OK.

## [0.8.54] — 2026-12-24
### Adicionado
- **Ativar/desativar acesso externo por portal em Configuracoes > Portais / Credenciais:**
  - **`firmware/web/agent.html`:** cada item da lista **Portais cadastrados** agora exibe o estado **acesso externo ativado/desativado** e um botao **Desativar acesso externo** / **Ativar acesso externo** (somente admin). Quando desativado, os botoes **Entrar / Navegar**, **Testar acesso** e **Listar arquivos** ficam ocultos; **Abrir portal**, **Editar** e **Excluir** continuam disponiveis. O formulario passou a rotular o campo como **Acesso externo ativado**.
  - **`firmware/web/agent.html`:** novo `setPortalAccess`/`togglePortalAccess` usando `POST /api/portals` com `action: "set_active"` e retry; desativar limpa `portalLastRef` e `portalTicketState` do portal. `testAllPortals` nao testa nem reativa portais desativados; comandos do chat, contexto automatico e abertura de chamado respeitam o bloqueio e informam que o acesso externo esta desativado.
  - **`supabase/functions/portal-credentials/index.ts`:** nova acao `set_active` / `toggle` (admin) para ativar/desativar `is_active`; as acoes externas (`test`, `list_files`, `fetch`, `login`, `browse`, `search_clients`, `exec`) retornam `ok:false` com **"Acesso externo desativado para este portal"** quando o acesso externo esta desativado. Removida a reativacao automatica silenciosa em testes/navegacao.
  - **`docs/PORTAL_CREDENTIALS.md`:** documentados o toggle por item, a acao `set_active` e o bloqueio das acoes externas.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.54. **`firmware/src/agent_html.h`:** reconstruido (HTML 823.584 B, gzip 226.213 B, ASCII puro, JS validado).
### Verificacao
- `build_web.py` OK (ASCII puro + JS validado); `security-check.py` 0 critico / 10 avisos conhecidos; teste CDP local (toggle, botoes ocultos, testAll, comando do chat, contexto, ticket, non-admin) OK; teste ao vivo via ESP32 (desativar Portal de Chamados -> browse/test/search_clients bloqueados -> reativar -> browse real OK) OK; firmware compilado, publicado por OTA e verificado ao vivo em `0.8.54`.

## [0.8.53] — 2026-12-24
### Corrigido
- **Abertura de chamado guiada no Portal de Chamados: login real, pergunta "para quem" e navegacao para Chamados > Solicitar:**
  - **`firmware/web/agent.html`:** `portalTicketOpenIntent` agora tambem reconhece pedidos como `abrir chamado para serie 123456` sem citar o portal; quando existe um portal de chamados cadastrado, ele e usado por padrao. O fluxo `runPortalTicketOpen` faz login real via `browse`, extrai a serie do texto, guarda o estado em `portalTicketState` e pergunta **"Para quem voce quer abrir o chamado?"**, listando projetos e uma amostra dos clientes (nome, CNPJ e id), sem abrir o portal nem iniciar o formulario local de 12 campos.
  - **`firmware/web/agent.html`:** novo `supportTicketAnswer` com correspondencia por nome/CNPJ/id (normalizacao de acentos, tokens e CNPJ), busca no servidor via `search_clients` quando o cliente nao esta na amostra, desambiguacao numerada quando ha mais de um cliente/projeto, confirmacao de projeto e comando `cancelar`. Ao identificar o cliente, abre `https://portal.exemplo.local/` (**Chamados > Solicitar**) em nova aba e mostra o resumo com usuario, empresa do grupo, cliente, projeto, serie e link.
  - **`supabase/functions/_shared/portal.ts`:** novo `supportPortalSearchClients`, que faz login, consulta `/client?groupCompanyId=...`, filtra por nome/CNPJ/id e devolve ate 25 clientes sanitizados (resposta pequena para o proxy do ESP32).
  - **`supabase/functions/portal-credentials/index.ts`:** nova acao `search_clients` / `search_clients` para pesquisar clientes do Portal de Chamados sem baixar a lista completa (que excedia o limite de resposta do ESP32).
  - **`docs/PORTAL_CREDENTIALS.md`:** documentado o fluxo guiado, a acao `search_clients` e a limitacao de criacao via POST no Portal de Chamados.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.53. **`firmware/src/agent_html.h`:** reconstruido (HTML 822.484 B, gzip 225.810 B, ASCII puro, JS validado).
### Verificacao
- `build_web.py` OK (ASCII puro + JS validado); `security-check.py` 0 critico / 10 avisos conhecidos; teste CDP local do fluxo guiado (login, pergunta "para quem", serie, cliente exato, busca `search_clients`, desambiguacao numerada e cancelamento) OK; firmware compilado, publicado por OTA e verificado ao vivo em `0.8.53`.

## [0.8.52] — 2026-12-24
### Corrigido
- **Abertura de chamado por prompt agora faz login no portal citado antes de conduzir o chamado:**
  - **`firmware/web/agent.html`:** novo detector `portalTicketOpenIntent` e fluxo `runPortalTicketOpen`. Frases como `quero abrir um chamado no portal antigo da support_portal`, `abrir chamado <portal>` ou `novo chamado no <portal>` deixam de cair na resposta rapida com apenas o link e passam a: (1) carregar os portais cadastrados; (2) fazer login real no servidor via `browse` com as credenciais protegidas; (3) selecionar a empresa do grupo Portal de Chamados conforme a marca citada (`Empresa A` para Lexmark/Xerox, `Empresa B` para Zebra); (4) abrir o portal em nova aba; (5) exibir usuario autenticado, empresa, projetos, permissoes e funcoes; e (6) iniciar o fluxo de abertura de chamado no chat (aba **Chamados**/Drive) quando o prompt de chamado esta ativo.
  - **`firmware/web/agent.html`:** `supportPortalQuickReply` nao intercepta mais pedidos de abertura de chamado que mencionam portal/Portal de Chamados; `send()` prioriza `pTkt` antes de `ticketCommand`, `portalCommand` e respostas rapidas. Consultas informativas (`como`, `qual`, `link`, `onde` etc.) continuam usando o contexto autenticado do portal.
  - **`docs/PORTAL_CREDENTIALS.md`:** documentado o comando `abrir chamado <portal>` e a limitacao de escrita via API (o login e a navegacao sao reais no servidor; a criacao via POST no Portal de Chamados ainda nao e feita pelo chat).
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.52. **`firmware/src/agent_html.h`:** reconstruido (HTML 810.608 B, gzip 222.768 B, ASCII puro, JS validado).
### Verificacao
- `build_web.py` OK (ASCII puro + JS validado); `security-check.py` 0 critico / 10 avisos conhecidos; teste CDP ao vivo do chat com login real no Portal Corporativo via `/api/portals` (`browse`), abertura do portal e inicio do fluxo de chamado; firmware compilado, publicado por OTA e verificado ao vivo em `0.8.52`.

## [0.8.51] — 2026-12-24
### Adicionado
- **MCP (Model Context Protocol) por usuário, salvo no Google Drive e com chamada automática de ferramentas no agente (M08):**
  - **`supabase/functions/_shared/mcp.ts`:** núcleo MCP em Deno com validação HTTPS/SSRF (bloqueio de localhost, redes privadas, metadata e DNS interno em cada requisição/redirect), transporte Streamable HTTP com fallback SSE, descoberta de ferramentas (`tools/list`), execução (`tools/call`), OAuth 2.1 com DCR/PKCE/refresh e state cifrado (TTL 15 min), segredos cifrados com AES-256-GCM (`enc:mcp1:`), cache de 20 s e persistência no Google Drive pessoal em `CanalQb_AI/config/config_mcp.json`. Imagens retornadas por ferramentas são salvas em `CanalQb_AI/biblioteca/mcp/<servidor>/` (base64 nunca volta ao modelo). Servidores STDIO são bloqueados na nuvem.
  - **`supabase/functions/mcp/index.ts`:** Edge Function com ações `list`, `get`, `audit`, `save_server`, `connect`/`reconnect`/`discover`/`oauth_start`, `toggle_server`, `delete_server`, `set_tool`/`toggle_tool`, `execute` e `oauth_callback`; callback OAuth público em `/functions/v1/mcp/oauth/callback` (ou `?action=oauth_callback`, também em JSON), deploy com `--no-verify-jwt` (as ações continuam exigindo sessão de dispositivo). Ferramentas novas ou alteradas entram desligadas e exigindo aprovação.
  - **`supabase/functions/ai-router/index.ts`:** chamada automática de ferramentas MCP habilitadas sem aprovação (até 2 rodadas de ferramentas + 1 rodada final em texto, máx. 6 chamadas, timeout de 25 s por ferramenta), eventos SSE `status`/`tools` e `reset`, retorno de `mcp_tools` no log/resposta. Preserva `thought_signature` do Gemini 2.5 e achata o histórico de `tool_calls` em texto na rodada final sem `tools`, garantindo resposta mesmo no endpoint OpenAI-compat.
  - **`firmware/src/main.cpp`:** novo proxy `POST /api/mcp` (repasse autenticado ao backend, timeout estendido para `execute`, retry em 401 e mensagem clara em 404).
  - **`firmware/web/agent.html`:** nova seção **Configurações → MCP** (item de menu após Modelos/Extensões e linha em Extensões com botão **Gerenciar**): conexão rápida por URL, formulário personalizado (transporte, autenticação, token, headers, client OAuth), lista de servidores com status, ferramentas com **Habilitada** e **Exige aprovação**, **Executar** manual com argumentos JSON, reconexão/OAuth em popup (fallback mesma aba), exclusão, auditoria e indicador de dono do Drive. O chat mostra **Usando ferramentas MCP...** durante chamadas automáticas.
  - **`docs/MCP.md`:** validação do protótipo `gerenciador-mcp.zip`, arquitetura, modelo de aprovação, ações, esquema do arquivo, segurança, deploy, uso, verificação e limitações. **`docs/API.md`:** documenta `mcp` e `POST /api/mcp`. **`docs/PLANO.md`:** M08 atualizado para `[PARCIAL]` com o FW 0.8.51.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.51. **`firmware/src/agent_html.h`:** reconstruído (HTML 807.209 B, gzip 221.774 B, ASCII puro, JS validado).
### Verificação
- `deno check` OK; testes unitários do módulo MCP 6/6 (SSRF/HTTPS, cifra, normalização, headers, HTML OAuth e servidor mockado); `mcp` e `ai-router` publicados no Supabase; testes ao vivo de `mcp` (callback sem JWT, `list`, bloqueios SSRF/STDIO, `save_server` persistido no Drive, `toggle_server`, `set_tool`, `execute`, `delete_server`) e de regressão do `ai-router` (JSON e SSE) OK.
- Servidor público real **DeepWiki** (`https://mcp.deepwiki.com/mcp`): conexão, 3 ferramentas descobertas, execução manual de `read_wiki_structure` (`facebook/react`, ~0,5 s) e chamada automática pelo chat via `ai-router` (`mcp_tools` com `ok:true` e resposta final em português) OK; limpeza no Drive confirmada.
- `build_web.py` OK (ASCII puro + JS validado); `security-check.py` 0 crítico / 10 avisos conhecidos; firmware compilado, publicado por OTA e verificado ao vivo em `0.8.51`.

## [0.8.50] — 2026-12-24
### Alterado
- **Configurações sem botão Salvar, com salvamento automático em fila e nova tentativa em segundo plano:**
  - **`firmware/web/agent.html`:** removidos os botões **Salvar Geral**, **Salvar Aparência**, **Salvar** (Notificações), **Salvar Voz no Drive**, **Salvar Personalização**, **Salvar no meu Google Drive** (WhatsApp) e **Salvar Cloudflare no Drive**. Foram mantidos os botões de ação que não são de salvar preferências (Restaurar cores padrão, Pedir permissão no navegador, Testar conexão Meta, Desconectar WhatsApp, Passo a passo/Copiar Cloudflare) e os formulários explícitos de CRUD/segredos (Salvar portal no banco, Salvar chave/Adicionar tokens).
  - **`firmware/web/agent.html`:** novo salvamento automático para Geral, Aparência, Notificações, Voz, Personalização, WhatsApp e Cloudflare/AdSense. Combobox/listas, checkboxes, cores e demais controles de clique salvam ao mudar (`change`); campos de texto, senha e textarea salvam ao sair do foco (`focusout`/`change`). O indicador `#cfgSaveSt` no cabeçalho mostra **Salvando...**, **Salvo** ou **Erro ao salvar — tentando novamente em Ns**.
  - **`firmware/web/agent.html`:** fila serial `cfgSaveQueue` com deduplicação por snapshot, agrupamento de alterações pendentes do mesmo tipo, retry automático em segundo plano com backoff exponencial (1,5 s até 30 s) e timeout de 25 s por requisição. Se o servidor falhar, a interface continua livre e as próximas alterações entram na fila; o salvamento é repetido até concluir. Tokens do WhatsApp/Cloudflare só são limpos do formulário após sucesso e edições feitas durante o envio são preservadas.
  - **`firmware/web/agent.html`:** os botões **Testar voz** e **Parar leitura** foram movidos para logo abaixo do seletor `#pVoice` (dentro do mesmo `.fc`). **Restaurar cores padrão** também salva automaticamente.
  - **`docs/WHATSAPP.md`:** atualizado o passo de configuração para refletir o salvamento automático.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.50. **`firmware/src/agent_html.h`:** reconstruído (HTML 783.976 B, gzip 216.215 B, ASCII puro, JS validado).
### Verificação
- `build_web.py` OK (JS validado); teste Node do frontend (eventos de clique/blur, deduplicação, fila serial, agrupamento, retry após erro, WhatsApp/Cloudflare com segredos e preservação de edição em voo) OK; `security-check.py` 0 crítico / 10 avisos conhecidos; firmware compilado, publicado por OTA e verificado ao vivo em `0.8.50` (marcadores de autosave, ausência dos botões Salvar e posição dos botões de voz).

## [0.8.49] — 2026-12-24
### Adicionado
- **WhatsApp na barra lateral com relatório de envios e sessões por telefone/grupo:**
  - **`firmware/web/agent.html`:** novo item **WhatsApp** depois de **Biblioteca** (`#navWhats` / `#branchWhats`), visível apenas com Google Drive conectado. A ramificação lista cada telefone autorizado e cada grupo com atividade (contador de envios) e, abaixo de cada um, as **sessões de conversa** como subitens (`↳`), com status e quantidade de trocas. Clicar no contato/grupo abre o painel **WhatsApp — Relatório de envios** filtrado; clicar na sessão abre o detalhe com as mensagens trocadas.
  - **`firmware/web/agent.html`:** novo painel `#pWhatsapp` com cards de totais (telefones/grupos, envios, recebidas, áudio, texto, sessões ativas/total, erros, última atividade), cards por contato/grupo com tabela de sessões e botão **Ver mensagens**, além de filtro por contato/grupo. Cada número autorizado ganhou o botão **Relatório**, cada linha de auditoria ganhou o botão **Sessão** e o cabeçalho de **Configurações → WhatsApp** ganhou **Relatório de envios**.
  - **`supabase/functions/whatsapp-config/index.ts`:** novas ações `report` (`{ action: "report" }`) — retorna `chat_report` com totais por telefone/grupo e sessões, sem enviar histórico completo ao ESP32 — e `session_messages` (`{ action: "session_messages", id }`) — retorna até 20 mensagens da sessão do próprio dono. A agregação considera allowlist, sessões, mensagens (até 1.000 recentes) e variações do 9º dígito brasileiro.
  - **`supabase/functions/whatsapp-webhook/index.ts`:** na primeira conversa de cada telefone autorizado ou grupo mencionado, envia uma mensagem de ajuda explicando como iniciar a conversa (gatilho ou `@canalqb_esp32`), que a sessão abre automaticamente e como encerrá-la (`fechar`, `encerrar`, `finalizar`, `sair`, `fim`, `close`, `reset`), antes da resposta normal. A ajuda é enviada uma única vez por contato/grupo (controle atômico em `esp32.whatsapp_chat_help`); se o envio falhar, o registro é liberado para nova tentativa.
  - **`supabase/migrations/0016_whatsapp_chat_help.sql`:** tabela `esp32.whatsapp_chat_help` com chave única `(device_id, owner_email, chat_type, chat_id)`, RLS e acesso restrito ao `service_role`.
  - **`docs/WHATSAPP.md`:** documentados o relatório na barra lateral, as ações `report`/`session_messages`, a ajuda automática da primeira conversa e a migração 0016.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.49. **`firmware/src/agent_html.h`:** reconstruído (HTML 775.362 B, gzip 213.600 B, ASCII puro, JS validado).
### Verificação
- Migração 0016 aplicada; `whatsapp-config` e `whatsapp-webhook` publicados no Supabase; ação `report` testada ao vivo (6 contatos/grupos, 21 KB de resposta, sessões e contadores corretos) e `session_messages` validada (200 com sessão real, 404/400 para casos inválidos); unicidade de `whatsapp_chat_help` testada e limpa; teste Node do frontend (ramificação, relatório, filtro, sessão e carregamento) OK; `build_web.py` OK; `security-check.py` 0 crítico / 10 avisos conhecidos; firmware compilado e publicado por OTA.

## [0.8.48] — 2026-12-24
### Corrigido
- **Voz indisponível ao trocar de voz em outros dispositivos (especialmente celulares):**
  - **Causa raiz:** a cota gratuita do Gemini 2.5 Flash TTS é de apenas 10 requisições por dia; cada teste/resposta consumia a cota e o endpoint `tts` passava a responder `502` (`429 RESOURCE_EXHAUSTED`). No celular, o fallback local também falhava porque as vozes carregam de forma assíncrona, o `speechSynthesis` exige gesto do usuário e o `play()` do áudio após o `fetch` é bloqueado pela política de autoplay.
  - **`supabase/functions/_shared/audio.ts`:** fallback automático para o TTS pt-BR do Google Tradutor em MP3 (com divisão em blocos e remoção de ID3), cooldown de 10 minutos ao receber `429` do Gemini e retorno do provedor usado (`gemini` ou `translate`). O `whatsapp-webhook` também passa a usar o fallback.
  - **`supabase/functions/tts/index.ts`:** cache persistente em `esp32.tts_cache` (chave `sha256(voz|texto)`), com headers `X-TTS-Voice`, `X-TTS-Provider` e `X-TTS-Cache`; respostas repetidas não consomem cota e a limpeza remove registros com mais de 30 dias.
  - **`supabase/migrations/0015_tts_cache.sql`:** tabela `esp32.tts_cache` com RLS e acesso restrito ao `service_role`.
  - **`firmware/web/agent.html`:** status de voz honesto (HD ativa, modo alternativo do servidor, voz local ativa, fallback ou indisponível); cache local de áudios; fallback do navegador robusto (`waitForVoices`, divisão em blocos, nova tentativa sem voz explícita, retomada periódica no Chrome Android e detecção de bloqueio); desbloqueio do áudio no primeiro toque/tecla; botão flutuante **Toque para ouvir** quando o autoplay móvel é bloqueado; tratamento de voz local que não existe em outro aparelho (aviso e retorno para voz HD); `onVoiceChange` salva a preferência e `fillPrefs` reaplica a voz sincronizada do Drive.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.48. **`firmware/src/agent_html.h`:** reconstruído (HTML 755.852 B, gzip 209.134 B, ASCII puro, JS validado).
  - **`docs/API.md`:** documentado o `tts` com cache, fallback e headers de resposta.
### Verificação
- Migração 0015 aplicada; `tts` e `whatsapp-webhook` publicados no Supabase; testes ao vivo do `tts` (primeira chamada `provider=translate`, `cache=miss`; segunda `cache=hit`); testes Node da lógica de voz (seleção local, fallback, autoplay bloqueado e aviso de voz ausente) OK; `build_web.py` OK; `security-check.py` 0 crítico / 10 avisos conhecidos; firmware compilado e publicado por OTA.

## [0.8.47] — 2026-12-23
### Alterado
- **Páginas legais (Privacidade e Termos) revisadas com o Prompt Mestre Master Rules 9.6 e links corrigidos:**
  - **`firmware/web/agent.html`:** links de Privacidade, Termos e Contato deixaram de apontar para `https://canalqb.com.br/*.html` (rotas inexistentes no site principal) e passaram a apontar para `https://esp32.canalqb.com.br/privacidade`, `/termos` e `/contato`, com `rel="noopener noreferrer"`.
  - **`site/pages/privacidade.html`:** versão 2.0 com resumo rápido, sumário, escopo separado entre `canalqb.com.br` e `esp32.canalqb.com.br`, inventário de dados do app (dispositivo, Google Drive, sessões, WhatsApp, portais, rede local, provedores de IA), bases legais LGPD/GDPR, cookies e `localStorage`, AdSense, Google Drive/Limited Use, WhatsApp Cloud API, portais cifrados, subprocessadores, transferência internacional, retenção, segurança, direitos do titular, UE/Reino Unido, menores (ECA Digital), alterações e contato/DPO.
  - **`site/pages/termos.html`:** versão 2.0 com resumo rápido, sumário, natureza do conteúdo, uso do site e do app, conta Google/dispositivo/segurança, integrações de terceiros (Google, Meta, Supabase, provedores de IA e portais), conteúdo gerado por IA, propriedade intelectual, conduta, links externos, publicidade, disponibilidade, limitação de responsabilidade, isenções, privacidade, alterações, legislação/foro e contato.
  - **`site/assets/site.css` e `site/build_site.py`:** assinatura `@CanalQb - Exclusive Design License 2026` e estilos para trilha de navegação (`.crumbs`), sumário (`.toc`), destaque (`.callout`) e etiqueta (`.tag`), com fallback para os fragmentos do Blogger.
  - **`firmware/scripts/build_legal.py`:** trilha de navegação e JSON-LD (`PrivacyPolicy` para `/privacidade`; `WebPage` com `BreadcrumbList` para as demais páginas) no layout gerado; `legal_html.h` reconstruído.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.47. **`firmware/src/agent_html.h`** e **`firmware/src/legal_html.h`** reconstruídos.
### Verificação
- `build_web.py`, `build_legal.py` e `build_site.py` executados; `security-check.py` 0 crítico; links internos/externos e metadados conferidos; firmware compilado e publicado por OTA.

## [0.8.46] — 2026-12-23
### Adicionado
- **Prioridade para respostas por voz no WhatsApp (backend; firmware permanece 0.8.45):**
  - **`supabase/functions/_shared/whatsapp.ts`:** novos detectores `isVoiceModeRequest` e `isTextModeRequest` para pedidos explícitos de voz (falar, conversar, responder em áudio, ouvir a resposta, falar em vez de escrever, "fletar" etc.) e de retorno ao texto (em texto, sem áudio, não fale, por escrito etc.).
  - **`supabase/functions/whatsapp-webhook/index.ts`:** preferência de formato por sessão (`reply_mode_pref`) persistida em `whatsapp_sessions`; pedido explícito de voz força áudio (inclusive sobre `reply_mode` `auto`/`text`) e pedido de texto força texto; respostas longas são divididas em blocos de fala; falha de TTS/envio gera aviso claro no texto de fallback e log, sem afirmar que áudio foi enviado; prompt preserva o idioma do usuário e pede formato curto/falado no modo voz.
  - **`supabase/functions/_shared/audio.ts`:** `splitSpeechChunks` para dividir textos longos em blocos de até ~1.100 caracteres e prompt TTS no idioma do texto.
  - **`supabase/functions/whatsapp-config/index.ts`:** `sessions` inclui `reply_mode_pref`.
  - **`supabase/migrations/0014_whatsapp_voice_pref.sql`:** coluna `reply_mode_pref` em `esp32.whatsapp_sessions`.
  - **`docs/WHATSAPP.md`:** documentada a prioridade de voz, persistência na sessão, divisão de textos longos e fallback com aviso.
### Verificação
- Migração 0014 aplicada; `whatsapp-webhook` e `whatsapp-config` publicados no Supabase; testes Node de detecção de intenção voz/texto OK (todos os casos de voz, texto e neutros); `security-check.py` 0 crítico / 10 avisos conhecidos.

## [0.8.45] — 2026-12-23
### Adicionado
- **Apelido nas mensagens de auditoria, saudação pelo apelido e edição de números do WhatsApp:**
  - **`firmware/web/agent.html`:** a auditoria (`waLogList`) agora mostra o **apelido** cadastrado para o número (`waLabelForPhone`) em vez do telefone; cada número autorizado ganhou o botão **Editar** (`editWhatsappNumber`), que permite corrigir apelido e telefone via `update_number`.
  - **`supabase/functions/whatsapp-config/index.ts`:** nova ação `update_number` (`{ action: "update_number", id, phone_e164, label }`) com validação de telefone, bloqueio de duplicidade, atualização do histórico de auditoria quando o telefone muda e sincronização com o Google Drive.
  - **`supabase/functions/whatsapp-webhook/index.ts`:** respostas de texto e áudio (e fechamento de sessão) agora chamam a pessoa pelo apelido cadastrado (em grupos, pelo nome do remetente), com instrução explícita no prompt do modelo.
  - **`docs/WHATSAPP.md`:** documentadas a ação `update_number`, a exibição do apelido na auditoria e a saudação pelo apelido.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.45. **`firmware/src/agent_html.h`:** reconstruído (HTML 743.396 B, gzip 206.068 B, ASCII puro, JS validado).
### Verificação
- `whatsapp-config` e `whatsapp-webhook` publicados no Supabase; `update_number` validado ao vivo com número temporário (alteração de apelido/telefone, conflito 409 e limpeza no banco/Drive); `build_web.py` OK; `security-check.py` 0 crítico / 10 avisos conhecidos.

## [0.8.44] — 2026-12-23
### Adicionado
- **Excluir mensagens de auditoria do WhatsApp:**
  - **`supabase/functions/whatsapp-config/index.ts`:** nova ação `delete_message` (`{ action: "delete_message", id }`) que exclui apenas a mensagem do próprio dono (`device_id` + `owner_email`), valida o UUID e devolve `recent_messages` atualizado.
  - **`firmware/web/agent.html`:** botão **Excluir** em cada linha de **Suas últimas mensagens recebidas (auditoria)** com confirmação (`deleteWhatsappMessage`), atualizando a lista após a exclusão.
  - **`docs/WHATSAPP.md`:** documentada a ação `delete_message` e o botão de exclusão.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.44. **`firmware/src/agent_html.h`:** reconstruído (HTML 741.816 B, gzip 205.768 B, ASCII puro, JS validado).
### Verificação
- `whatsapp-config` publicado no Supabase; exclusão validada ao vivo (linha removida e lista atualizada); `build_web.py` OK; `security-check.py` 0 crítico / 10 avisos conhecidos.

## [0.8.44] — 2026-12-23
### Adicionado
- **Excluir mensagens de auditoria do WhatsApp:**
  - **`supabase/functions/whatsapp-config/index.ts`:** nova ação `delete_message` (`{ action: "delete_message", id }`) que exclui apenas a mensagem do próprio dono (`device_id` + `owner_email`), valida o UUID e devolve `recent_messages` atualizado.
  - **`firmware/web/agent.html`:** botão **Excluir** em cada linha de **Suas últimas mensagens recebidas (auditoria)** com confirmação (`deleteWhatsappMessage`), atualizando a lista após a exclusão.
  - **`docs/WHATSAPP.md`:** documentada a ação `delete_message` e o botão de exclusão.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.44. **`firmware/src/agent_html.h`:** reconstruído (HTML 741.816 B, gzip 205.768 B, ASCII puro, JS validado).
### Verificação
- `whatsapp-config` publicado no Supabase; exclusão validada ao vivo (linha removida e lista atualizada); `build_web.py` OK; `security-check.py` 0 crítico / 10 avisos conhecidos.

## [0.8.43] — 2026-12-23
### Adicionado
- **Login e navegação autenticada nos portais cadastrados com funções no chat (M05 / D03):**
  - **`supabase/functions/_shared/portal.ts`:** adaptador Portal de Chamados (`portal.exemplo.local` / `api.portal.exemplo.local`) com login real via `POST /auth/login`, troca de empresa do grupo (`POST /auth/group-company`), leitura de empresas/projetos/clientes/permissões e allowlist somente leitura (GET) para chamados, mensagens, peças, anexos, suprimentos, despesas, produtos, contratos e faturamento; login genérico por formulário HTML com cookie jar em memória e redirecionamento restrito ao mesmo host; `portalLogin`, `portalBrowse` e `portalExec`; `portalTest`/`portalFetch` atualizados para Portal de Chamados.
  - **`supabase/functions/portal-credentials/index.ts`:** novas ações `login`, `browse`/`navigate` e `exec`/`api` (além de `kind: support_portal`), sempre descriptografando a senha apenas no servidor e sem devolver senha, token ou cookie.
  - **`firmware/web/agent.html`:** `portalContextForPrompt` agora chama `browse`, injeta no prompt usuário autenticado, empresa/grupo, projetos, clientes, permissões, funções/menu, catálogo de consultas/API e dados retornados; detecta intenção e executa consultas de leitura no Portal de Chamados (chamados, mensagens, clientes, suprimentos, contratos, despesas, faturamento); novo botão **Entrar / Navegar**; comandos `acessar`/`entrar` (login e navegação), `navegar`, `funcoes`, `login`, `abrir` (navegador) e `/portal api`; retentativas extras para falhas TLS transitórias do ESP32; prompt base atualizado.
  - **`docs/PORTAL_CREDENTIALS.md`:** documentadas as novas ações, o adaptador Portal de Chamados, a allowlist de leitura, os comandos e o uso automático no chat.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.43. **`firmware/src/agent_html.h`:** reconstruído (HTML 740.896 B, gzip 205.670 B, ASCII puro, JS validado).
### Verificação
- `portal-credentials` publicado no Supabase; `login`/`browse`/`exec` validados ao vivo no Portal Corporativo (Empresa A: 4 projetos, 90 clientes, 5 funções; Empresa B: 1 projeto, 45 clientes, 6 funções; chamados, mensagens, peças, anexos, clientes e fila por data OK) e no Portal Corporativo (Nextcloud/WebDAV OK).
- Testes Node de correspondência/comandos/helpers de portais OK; `build_web.py` OK; `security-check.py` 0 crítico / 10 avisos conhecidos.

## [0.8.42] — 2026-12-23
### Alterado
- **Portais cadastrados conectados automaticamente nas consultas do chat (M05 / D03):**
  - **`firmware/web/agent.html`:** o chat detecta menções a portais cadastrados (nome, apelido, host, `portal_corporativo`/`empresa_b` para o portal de chamados e acompanhamento pelo último portal citado), consulta `/api/portals` no servidor (`fetch`, `test` ou `list_files` conforme a pergunta), injeta o contexto do portal no prompt e responde com base nele sem pedir senha; a resposta rápida antiga de chamados não intercepta mais portais cadastrados.
  - **`firmware/web/agent.html`:** novos botões **Testar todos** (admin) e **Ativar** (portais inativos), reativação automática após teste bem-sucedido, atualização periódica da lista a cada 90 s e retentativa automática (1x) nas chamadas `/api/portals` para absorver falhas TLS transitórias do ESP32.
  - **`supabase/functions/_shared/portal.ts`:** `fetch` agora retorna `login_page` e `authenticated`, permitindo ao agente identificar telas de login (ex.: `portal.exemplo.local`) e orientar o acesso pelo navegador.
  - **`docs/PORTAL_CREDENTIALS.md`:** documentado o uso automático dos portais no chat, a manutenção de portais ativos e o estado publicado da função/segredo.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.42. **`firmware/src/agent_html.h`:** reconstruído (HTML 723.274 B, gzip 200.901 B, ASCII puro, JS validado).
### Verificação
- `portal-credentials` publicado no Supabase; `fetch`/`test` validados ao vivo: Portal Corporativo (`login_page=true`, `authenticated=false`, título `Portal Corporativo`) e Portal Corporativo (`login_page=false`, `authenticated=true`, WebDAV/Nextcloud OK).
- Testes Node das funções de correspondência/comando de portais OK; `security-check.py` 0 crítico / 10 avisos conhecidos.

## [0.8.37] — 2026-12-23
### Alterado
- **WhatsApp Cloud API multiusuário no Google Drive pessoal de cada usuário (M05 / D03 / R03):**
  - **`supabase/migrations/0011_whatsapp.sql`:** isolamento por `owner_email` em `esp32.whatsapp_config` (`unique(device_id, owner_email)` + `unique(phone_number_id)` para impedir conflito entre contas), `esp32.whatsapp_allowed_numbers` (`unique(device_id, owner_email, phone_e164)`) e `esp32.whatsapp_messages` (`unique(device_id, owner_email, wa_message_id)`).
  - **`supabase/functions/whatsapp-config/index.ts`:** liberado para qualquer usuário autenticado no Google Drive (não mais restrito ao admin); salva a configuração cifrada + allowlist no Google Drive pessoal do usuário em `CanalQb_AI/config/config_whatsapp.json` (`persistUserWhatsappToDrive`), restaura automaticamente em outro computador/navegador (`restoreFromDriveIfMissing`), impede sequestro de `phone_number_id` (HTTP 409) e adiciona ação `disconnect`.
  - **`supabase/functions/whatsapp-webhook/index.ts`:** roteia cada `phone_number_id` ao `owner_email` dono, lê fallback cifrado do Drive pessoal quando necessário, isola allowlist/histórico por `owner_email` e grava a sessão `CanalQb_AI/sessoes/whatsapp-<numero>.json` no Google Drive pessoal daquele usuário.
  - **`firmware/web/agent.html`:** aba **Configurações > WhatsApp** (`#cs-whatsapp` e item de menu) liberada para qualquer usuário conectado ao Google Drive (removido `admin-only`), exibe conta Google Drive ativa + caminho `CanalQb_AI/config/config_whatsapp.json`, destaque para ativação (`Ativar WhatsApp nesta conta`) e botão **Desconectar WhatsApp** (`disconnectWhatsapp()`).
  - **`docs/WHATSAPP.md`:** atualizado para o modelo multiusuário no Google Drive pessoal.
  - **`firmware/platformio.ini`:** `FW_VERSION` 0.8.37. **`firmware/src/agent_html.h`:** reconstruido (HTML 705.733 B, gzip 196.429 B, ASCII puro, JS validado).
### Verificação
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B), Flash **82,7%** (1.626.272 B / 1.966.080 B); `build_web.py` OK (`agent_html.h` gzip 196.429 B); 14 suites Node OK (`test_whatsapp_0_8_37.js` valida usuário comum não-admin, bloqueio deslogado, persistência Drive, `disconnect` e isolamento `owner_email`); `security-check.py` 0 critico / 10 avisos conhecidos.
- Ao vivo: `fw=0.8.37`, heap 102.756 B, `max_alloc` 45.044 B, `backend=ready`; HTML LAN/publico com `#cs-whatsapp` disponível a usuários logados (sem `admin-only`).
- Chrome headless/CDP na URL publica: usuário comum (`is_admin:false`) logado no Google Drive vê o menu WhatsApp (enquanto Cloudflare segue oculto), abre `#cs-whatsapp`, vê seu e-mail e `CanalQb_AI/config/config_whatsapp.json`, salva no modo `all` e desconecta; 0 exceções e 0 requisições a `127.0.0.1:8769`.

## [0.8.36] — 2026-12-23
### Adicionado
- **Integração WhatsApp Business Platform (Cloud API — Meta, M05 / D03):**
  - **`supabase/migrations/0011_whatsapp.sql`:** tabelas `esp32.whatsapp_config` (tokens cifrados em AES-256-GCM), `esp32.whatsapp_allowed_numbers` (allowlist do segundo número autorizado) e `esp32.whatsapp_messages` (auditoria, contexto recente e idempotência por `wa_message_id`), com RLS bloqueando `anon`/`authenticated`.
  - **`supabase/functions/_shared/whatsapp.ts`:** criptografia `enc:wa1:` (AES-256-GCM), normalização E.164 com variante do 9º dígito brasileiro (`phoneVariants`), `matchTrigger` (modo gatilho ou responder qualquer mensagem), validação HMAC-SHA256 (`verifyMetaSignature`), divisão segura de respostas longas (`splitWhatsAppReply <= 3800` chars) e cliente Graph API (`sendWhatsAppText`, `checkWhatsAppPhoneMeta`).
  - **`supabase/functions/whatsapp-config/index.ts`:** gerenciamento autenticado por `authDevice` + verificação de administrador no servidor (`get`, `save_config`, `add_number`, `toggle_number`, `delete_number`, `test_connection`, `send_test`, `list_logs`).
  - **`supabase/functions/whatsapp-webhook/index.ts`:** webhook público da Meta (`GET` verify token; `POST` HMAC-SHA256, deduplicação, allowlist estrita ignorando desconhecidos, modo gatilho/tudo configurável, histórico das 6 últimas trocas, resposta via IA e sincronização da sessão em `CanalQb_AI/sessoes/whatsapp-<numero>.json`).
  - **`firmware/src/main.cpp`:** rota `POST /api/whatsapp` (`httpsWhatsappPostHandler`, compartilhando `sbProxyBuf[4096]` sem aumentar RAM), `max_uri_handlers` ampliado para `52`.
  - **`firmware/web/agent.html`:** nova seção **Configurações > WhatsApp** (`#cs-whatsapp`, exclusiva para administrador), exibindo URL do webhook e Verify Token copiáveis, credenciais da Meta, modo de resposta configurável (gatilho ou qualquer mensagem), lista de números autorizados com teste de envio/pausa/remoção e auditoria das últimas mensagens; estado limpo no logout.
  - **`docs/WHATSAPP.md`:** guia passo a passo de deploy no Supabase e configuração no Meta for Developers.
### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.36. **`firmware/src/agent_html.h`:** reconstruido (HTML 704.077 B, gzip 196.100 B, ASCII puro, JS validado).
### Verificação
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B — 0 B extras), Flash **82,7%** (1.625.936 B / 1.966.080 B); `build_web.py` OK (`agent_html.h` gzip 196.100 B); 14 suites Node OK (incluindo `test_whatsapp_0_8_36.js` cobrindo helper TypeScript, HMAC, 9º dígito BR, gatilho/tudo e UI); `security-check.py` 0 critico / 10 avisos conhecidos.
- Ao vivo: `fw=0.8.36`, heap 102.744 B, `max_alloc` 45.044 B, `backend=ready`; HTML LAN/publico com `#cs-whatsapp`; `POST /api/whatsapp` responde JSON diagnosticando deploy pendente no Supabase (PAT atual 401).
- Chrome headless/CDP na URL publica: menu WhatsApp oculto deslogado e visível para admin; `#cs-whatsapp` abre, carrega webhook/verify token/allowlist/auditoria, alterna modo gatilho/tudo e envia `save_config`; 0 exceções e 0 requisições a `127.0.0.1:8769`.

## [0.8.35] — 2026-12-23
### Alterado
- **`firmware/web/agent.html` (card fixo de AdSense no chat):** removido o card placeholder (`Anúncio do Google AdSense` / `Espaço reservado para publicidade` / botao `Abrir configurações`). O `#chatAd` agora só é criado quando há Ad Slot numérico configurado (`chatAdConfig` exige `/^\d{6,20}$/`), permanece oculto (sem `.on`) até o AdSense preencher o bloco e só aparece quando o `<ins>` recebe `data-ad-status="filled"`; com `unfilled` ou falha do script (`adsFailed`) o card é ocultado/removido. A barra inferior `#adBar` também exige Ad Slot numérico válido. CSS `.chat-ad-ph` removido.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.35. **`firmware/src/agent_html.h`:** reconstruido (HTML 688.939 B, gzip 192.625 B, ASCII puro, JS validado); `setup_html.h` gzip 4.797 B. **`scratch/test_chat_ad.js`:** atualizado para o novo comportamento (sem placeholder, oculto até `filled`); `test_0_8_30.js`..`test_0_8_34.js` e `test_wifi_audit.js`: versao 0.8.35.
### Corrigido
- O card de publicidade do chat exibia um placeholder com texto de configuração mesmo sem anuncio preenchido; agora fica totalmente oculto até começar a receber anuncios no domínio público HTTPS.
### Verificação
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B), Flash **82,5%** (1.621.624 B / 1.966.080 B); `build_web.py` OK (`agent_html.h` gzip 192.625 B); 13 suites Node OK; `security-check.py` 0 critico / 10 avisos conhecidos.
- Ao vivo: `fw=0.8.35`, heap 58.312 B, `max_alloc` 31.732 B, `backend=ready`; HTML LAN 688.939 B e publico 689.306 B sem placeholder; `/ads.txt` HTTP 200 com `pub-3614622181047762`.
- Chrome headless/CDP na URL publica: sem `#chatAd` ao carregar (slot vazio); com slot `1234567890` o card nasce oculto (`display:none`), fica visivel ao simular `data-ad-status="filled"`, volta a ocultar em `unfilled` e e removido ao limpar o slot; 0 excecoes e 0 requisicoes a `127.0.0.1:8769`.

## [0.8.34] — 2026-12-23
### Alterado
- **`firmware/web/agent.html`:** logout otimista (`performDriveLogout`/`logoutGoogleOAuth`/`disconnectDrive`): a UI sai imediatamente do estado logado (remove `logged-in`/`is-admin`, oculta botoes/nav, mostra banner e toast `Desconectando conta Google...`), limpa `qb_drive` e envia `POST /api/drive {action:'disconnect'}` direto via `driveFetchNow` com `keepalive:true` (sem depender da fila `apiQueue`); em sucesso limpa os dados da conta (`resetUiLoggedOut`: chat volta ao greeting, sessoes/projetos/biblioteca/portais/`qb_tree` zerados) e mostra `Conta Google desconectada`; em falha restaura `drv`/`drvVerified`/`qb_drive` e mostra `Nao foi possivel desconectar agora. Tente novamente.`.
- **Protecao contra religamento automatico:** flag `manualLoggedOut` (`sessionStorage['qb_manual_logout']`), epoch `driveEpoch` para ignorar respostas antigas de `checkGate`/`keepDriveAlive`/`trySilentOAuth` e guardas `if(!drv.connected)return` nos loaders; `checkGate` com `manualLoggedOut` e backend `connected:true` reenvia disconnect e mantem deslogado; `trySilentOAuth` nao roda com `manualLoggedOut`; flag limpa em `startOAuth`, `oauthComplete(true)`, `saveGateFolder` e `changeSessionsFolder`.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.34. **`firmware/src/agent_html.h`:** reconstruido (HTML 689.872 B, gzip 192.787 B, ASCII puro, JS validado); `setup_html.h` gzip 4.797 B. **`scratch/test_wifi_audit.js`**, `test_0_8_30.js`, `test_0_8_31.js`, `test_0_8_32.js`, `test_0_8_33.js`: versao 0.8.34; `test_0_8_34.js` e `test_nav_hidden.js` cobrem o logout.
### Corrigido
- Ao sair da conta Google, a pagina continuava no estado logado ate dar refresh manual.
### Verificação
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B), Flash **82,5%** (1.621.784 B / 1.966.080 B), `firmware.bin` 1.646.496 B; `build_web.py` OK (`agent_html.h` gzip 192.787 B); suites Node + `test_0_8_34.js` OK; `security-check.py` 0 critico / 10 avisos conhecidos.
- Ao vivo: `fw=0.8.34`, heap 102.876 B, `max_alloc` 42.996 B, `backend=ready`; HTML LAN/publico 689.872 B com os marcadores do logout.
- Chrome headless/CDP na URL publica: antes do `POST /api/drive` de disconnect resolver, a UI ja saiu do estado logado (`logged-in`/`is-admin` removidos, `#openCfgBtn`/`#logoutOAuthBtn`/nav ocultos, banner visivel, `qb_drive` removido, `qb_manual_logout=1`, toast `Desconectando conta Google...`, fetch com `keepalive:true`); apos resolver com sucesso, sessoes/projetos/biblioteca/`qb_tree` zerados, chat no greeting e toast `Conta Google desconectada`; em falha, `drv`/UI/`qb_drive` restaurados, flag limpa e toast de erro; 0 requisicoes a `127.0.0.1:8769` e 0 excecoes.

## [0.8.33] — 2026-12-23
### Alterado
- **`firmware/web/agent.html`:** CSS `body:not(.logged-in) #openCfgBtn{display:none!important}` adicionado a regra de ocultacao sem login; botao `<button class="cfgbtn auth-only" id="openCfgBtn" ...>`; `syncAuthNav()` agora inclui `openCfgBtn` na lista de IDs alternados por `drv.connected` (`['navChamados','navProj','navNet','openCfgBtn']`).
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.33. **`firmware/src/agent_html.h`:** reconstruido (HTML 687.231 B, gzip 192.045 B, ASCII puro, JS validado); `setup_html.h` gzip 4.797 B. **`scratch/test_wifi_audit.js`**, `test_0_8_30.js`, `test_0_8_31.js`, `test_0_8_32.js`: versao 0.8.33; `test_auth_nav.js` e `test_nav_hidden.js` cobrem `openCfgBtn`.
### Corrigido
- Botao "Configuracoes" (`#openCfgBtn`) visivel para visitantes sem login.
### Verificação
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B), Flash **82,5%** (1.621.048 B / 1.966.080 B), `firmware.bin` 1.645.760 B; `build_web.py` OK (`agent_html.h` gzip 192.045 B); suites Node + `test_0_8_33.js` OK; `security-check.py` 0 critico / 10 avisos conhecidos.
- Ao vivo: `fw=0.8.33`, heap 102.896 B, `max_alloc` 45.044 B, `backend=ready`; HTML LAN/publico 687.231 B com a regra CSS, `auth-only` e `openCfgBtn` no `syncAuthNav`.
- Chrome headless/CDP na URL publica: deslogado `#openCfgBtn` com `display:none` e `body` sem `logged-in`; com mock `drv.connected=true` + `syncAuthNav()` o botao aparece; ao voltar para deslogado some novamente; 0 requisicoes a `127.0.0.1:8769`.

## [0.8.32] — 2026-12-23
### Adicionado
- **OAuth silencioso (`firmware/web/agent.html`):** `trySilentOAuth()` chama `/api/drive` `start`, troca `prompt=consent` por `prompt=none` e carrega a URL em iframe oculto (`aria-hidden`, 1x1, fora da tela). Sucesso e detectado por `localStorage`/`BroadcastChannel` (`oauthComplete`); falha e suprimida sem toast/erro. Cooldown de 30 s em `sessionStorage` (`qb_oauth_silent_at`) e limpeza por `onload`/timeout (`silentOAuthCleanup`, `silentOAuthCancel`).
- **Estado de verificacao no gate:** `gateChecking`/`gateCheckPending` + estilo neutro `.gmsg.chk`; status `Verificando conex\u00e3o...` durante o check e `Conectando automaticamente...` durante o OAuth silencioso.
- **Protecao contra eventos antigos:** `oauthComplete(ok,err,ts)` ignora eventos com `ts` anterior ao inicio do fluxo atual e os 3 handlers (`message`, `storage`, `BroadcastChannel`) passam `d.ts`.
- **Testes:** `scratch/test_0_8_32.js`, `scratch/verify_live_0_8_32.py` e `scratch/cdp_gate_0_8_32.py`.
### Alterado
- **Passo 1 do gate (`#gs1`):** removidos o paragrafo `hint` longo e o botao `onclick="checkGate()"`; `#gAuthBtn` nasce oculto (`style="display:none"`).
- **`renderGate()`:** `#gAuthBtn` so fica visivel quando `!ok && !gateChecking && !silentOAuthBusy && drvVerified && !drv.error`; mensagens de status/erro atualizadas conforme o estado.
- **`openGate()` e `checkGate()`:** abrir o gate marca `gateChecking=true` antes do primeiro render e chama `checkGate()`; o `checkGate` incrementa/decrementa `gateCheckPending` em `finally`, chama `trySilentOAuth()` quando `ok && !connected` e mantem o retry automatico de 12 s em falha.
- **`startOAuth()`:** cancela o OAuth silencioso (`silentOAuthCancel()`) e registra `oauthFlowStartedAt` para evitar conflito entre fluxos.
- **`/oauth-done` (`firmware/src/main.cpp`):** detecta `inFrame=window.self!==window.top` e nao executa `location.replace("/")` nem `window.close()` dentro de iframe.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.32. **`firmware/src/agent_html.h`:** reconstruido (HTML 687.175 B, gzip 192.023 B, ASCII puro, JS validado); `setup_html.h` gzip 4.797 B. **`scratch/test_wifi_audit.js`**, `test_0_8_30.js` e `test_0_8_31.js`: versao 0.8.32.
### Corrigido
- Excesso de informacao no passo 1 do gate e botao manual "Verificar conexao" que dependia de clique.
- Botao "Conectar Google Drive" aparecendo mesmo quando a verificacao ainda nao tinha retornado ok ou tinha falhado.
- Tentativa automatica de conexao usando a sessao Google do navegador (quando o Google permite login silencioso), sem poluir a tela com erro quando o Google exige interacao.
### Verificação
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B), Flash **82,4%** (1.621.032 B / 1.966.080 B), `firmware.bin` 1.645.744 B; `build_web.py` OK (`agent_html.h` gzip 192.023 B, `setup_html.h` gzip 4.797 B); suites Node + `test_0_8_32.js` OK; `security-check.py` 0 critico / 10 avisos conhecidos.
- Ao vivo: `fw=0.8.32`, heap 102.856 B, `max_alloc` 47.092 B, `backend=ready`; HTML LAN/publico 687.175 B (gzip) com marcadores do gate simplificado e do OAuth silencioso, sem `onclick="checkGate()"` nem hint antigo; `/oauth-done` HTTP 200 (2.899 B) com `inFrame=window.self!==window.top`; `check` HTTP 200 (5,02 s) e `start` HTTP 200 (4,91 s).
- Chrome headless/CDP na URL publica: boot com check automatico (`drvVerified=true`) e tentativa silenciosa (`silentTried=true`, iframe limpo apos falha); gate aberto mostra `Verificando conex\u00e3o...` durante o check e depois o botao "Conectar Google Drive" visivel (sem botao manual/hint); iframe oculto criado com `prompt=none` e status `Conectando automaticamente...`; falha via `storage` sem toast/erro e com botao de volta; sucesso via `storage` conecta `teste@gmail.com`, fecha o gate e mostra toast "Login Google concluido"; 0 requisicoes a `127.0.0.1:8769`.

## [0.8.31] — 2026-12-23
### Adicionado
- **Diagnostico de falha TLS (`firmware/src/main.cpp`):** `sbRequestRawUnlocked` registra `sbLastFail` (`begin`, `http`, `auth_renovar`, `tls_ocupado`), `sbLastCode`, `sbLastHeap` e `sbLastMaxAlloc`; `sbFailJson()` devolve `{"ok":false,"error":...,"detail":...,"code":...,"heap":...,"max_alloc":...}` em `/api/drive` (`start`, `check`, `status`) e grava aviso em `queueLog`.
- **`/api/status`:** novo campo `max_alloc` (`ESP.getMaxAllocHeap()`).
- **Retry no modal OAuth (`firmware/web/agent.html`):** `startOAuth()` tenta ate 2 vezes em erro transitorio (HTTP >= 500, status 0, excecao de rede ou `sem resposta|resposta vazia|falha|conex|rede|timeout|tente novamente`), exibe `Conexão instável. Tentando novamente...` por 900 ms e respeita cancelamento (`cancelOAuth()` / conclusao por storage) sem deixar `oauthBusy` preso.
- **Testes:** `scratch/test_0_8_31.js`, `scratch/verify_live_0_8_31.py`, `scratch/cdp_oauth_retry_0_8_31.py` e `scratch/probe_chat_0_8_31.py`.
### Alterado
- **Serializacao do TLS de saida:** `sbRequestRaw` virou wrapper com `SemaphoreHandle_t sbTlsMutex` (mutex recursivo, criado em `setup()` e de forma lazy) e contador `sbTlsActive`; todas as chamadas ao Supabase (`deviceAuth`, `fetchDeviceConfig`, `sendHeartbeat`, `/drive-oauth-start`, `/drive-status`) passam por ele. Heartbeat e refresh periodico de config sao pulados enquanto `sbTlsActive > 0`. Timeout de aquisicao do mutex: 30 s (`code=-100`, `detail=tls_ocupado`).
- **Timeouts e tentativas:** `deviceAuth` 20 s/2; `fetchDeviceConfig` 25 s/2; `sendHeartbeat` 15 s/2; `drive-oauth-start` 15 s/4 (+ retry extra apos 700 ms e `waitBgTls()` se `code>=500` ou resposta vazia, e retry 401 apos `deviceAuth(true)`); `drive-status` 25 s/3.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.31. **`firmware/src/agent_html.h`:** reconstruido (HTML 684.427 B, gzip 191.343 B, ASCII puro, JS validado). **`scratch/test_wifi_audit.js`:** versao 0.8.31.
### Corrigido
- Erros `"sem resposta do servidor"` / `"Nao foi possivel iniciar o login: sem resposta do servidor"` ao conectar o Google Drive, causados por falha transitoria de TLS de saida (concorrencia de contextos mbedTLS / renovacao de auth) sem retry suficiente e sem diagnostico.
- Falhas de `/api/drive` agora retornam diagnostico objetivo (`detail`, `code`, `heap`, `max_alloc`).
### Verificação
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B), Flash **82,4%** (1.620.232 B / 1.966.080 B), `firmware.bin` 1.644.944 B; `build_web.py` OK (`agent_html.h` gzip 191.343 B, `setup_html.h` gzip 4.797 B); suites Node + `test_0_8_31.js` OK; `security-check.py` 0 critico / 10 avisos conhecidos.
- Ao vivo: `fw=0.8.31`, heap 103.140 B, `max_alloc` 59.380 B, `backend=ready`; HTML LAN/publico 684.427 B (gzip) com marcadores do retry; **6/6** `POST /api/drive` `start` OK (LAN 3,71–4,68 s; publico 3,85–4,32 s; `max_alloc` 42.996 B); `check` HTTP 200; `POST /api/chat` HTTP 200 em 7,12 s (`reply="Ok."`) e heap recuperado para 100.868 B.
- Chrome headless/CDP na URL publica: primeira chamada mockada com `sem resposta do servidor` mantem o modal aberto com "Conexao instavel. Tentando novamente..."; segunda chamada real abre o popup para `accounts.google.com`, status "Aguardando aprovacao no Google...", `oauthErr` vazio e link "Abrir login nesta aba"; evento `storage` fecha o modal e mostra toast; cancelar durante o retry nao deixa `oauthBusy` preso; 0 requisicoes a `127.0.0.1:8769`.

## [0.8.30] — 2026-12-23
### Adicionado
- **Rodape legal (AdSense / Google Cloud):** `.legalfoot` dentro de `.maincol` com links `/`, `/sobre`, `/contato`, `/privacidade`, `/cookies`, `/termos`, `/disclaimer` e `© 2026 CanalQb · IA no ESP32`.
- **Paginas legais servidas pelo ESP32:** `firmware/scripts/build_legal.py` gera `firmware/src/legal_html.h` (6 paginas autocontidas com CSS inline, gzip total 32.970 B, canonicas em `https://esp32.canalqb.com.br/<slug>`) + `LEGAL_ROBOTS_TXT`, `LEGAL_SITEMAP_XML` e `LEGAL_FAVICON_SVG`. Rotas HTTPS e LAN: `/sobre`, `/contato`, `/privacidade`, `/cookies`, `/termos`, `/disclaimer` (+ aliases `.html`), `/robots.txt`, `/sitemap.xml`, `/favicon.svg` e `/index.html`; `max_uri_handlers` 32 -> 48.
- **Proxy `/oauth-callback`:** `httpsOAuthCallbackHandler` responde 302 para `SB_FUNCTIONS_URL + "/drive-oauth-callback"` preservando a query (preparado para `GOOGLE_REDIRECT_URI=https://esp32.canalqb.com.br/oauth-callback`).
- **Modal de login Google com marca "IA no ESP32":** `#omask` com titulo `Login Google — IA no ESP32`, status, aviso sobre `X-Frame-Options: DENY`, botao para reabrir o popup, verificacao manual, link "Abrir login nesta aba" e area de erro. `startOAuth()` abre o popup ainda no gesto do usuario com pagina de carregamento (`oauthWriteLoading`), navega para o Google quando `/api/drive` retorna `auth_url`, mantem o modal aberto em erro, aplica timeout de 5 min e conclui por `postMessage`, `localStorage` (`qb_oauth_result`) e `BroadcastChannel('qb_oauth')` (compativel com COOP).
- **Pagina `/oauth-done` rebrandada:** "IA no ESP32 - Login Google", grava `qb_oauth_result`, publica no `BroadcastChannel`, chama `window.opener.postMessage` e detecta popup via `window.name === "canalqb_oauth"`.
- **Logos OAuth:** `site/assets/logo-oauth-120.png` e `site/assets/logo-oauth-512.png`.
- **Testes:** `scratch/test_0_8_30.js`, `scratch/verify_live_0_8_30.py` e `scratch/cdp_ui_test_0_8_30.py`.
### Alterado
- **Layout (`agent.html`):** `<main>` contem `<header>` e depois `<div class="shell">` com `<aside class="side" id="side">` e `<div class="maincol">` (banner, area de trabalho, barra de anuncio e rodape); no mobile (`max-width: 820px`) o menu segue como gaveta fixa.
- **OAuth sem fechar popup silenciosamente:** erros de `/api/drive` aparecem no modal e no gate; `enterAgent()` fecha o overlay.
- **Agente Bluetooth local (8769):** removidas as chamadas automaticas `btCheckLocalAgent(false)` de `openBtExplorer` e das varreduras BLE/Classica; a verificacao so ocorre por botao explicito ("Verificar agente local").
- **Site institucional (`site/`):** `site.config.json` preenchido (CanalQb, `qrodrigob@gmail.com`, `pub-3614622181047762`, datas); `build_site.py` corrige nome duplicado do controlador e adiciona token `localizacao`; `privacidade.html` cobre `canalqb.com.br` + `esp32.canalqb.com.br`, escopo real `https://www.googleapis.com/auth/drive`, Supabase e declaracao Google API Services User Data Policy (Limited Use, PT+EN); `cookies.html`, `termos.html` e `sobre.html` atualizados.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.30. **`firmware/src/agent_html.h`:** reconstruido (HTML 683.717 B, gzip 191.105 B, ASCII puro, JS validado). **`firmware/src/legal_html.h`:** novo. **`scratch/test_wifi_audit.js`:** versao 0.8.30.
### Corrigido
- Erros `127.0.0.1:8769/status:1 Failed to load resource: net::ERR_CONNECTION_REFUSED` no boot/abertura do painel Bluetooth.
- Modal de login fechando ao abrir / erro invisivel quando `/api/drive` falhava.
- Politica de privacidade declarava `drive.file`, mas o OAuth solicita `auth/drive` (escopo completo do Drive); agora declara o escopo real e a politica Limited Use.
### Verificação
- Build PlatformIO: RAM **33,0%** (108.016 B), Flash **82,3%** (1.617.876 B / 1.966.080 B), `firmware.bin` 1.642.528 B; `build_web.py` OK (`agent_html.h` gzip 191.105 B) e `build_legal.py` OK (6 paginas, 32.970 B gzip); suites Node + `test_0_8_30.js` OK; `security-check.py` 0 critico / 3 avisos conhecidos.
- Ao vivo: `fw=0.8.30`, heap 103.256 B, HTML LAN 683.717 B / publico 684.084 B (gzip) com marcadores de layout/rodape/modal OAuth; paginas legais (+ `.html`), `/robots.txt`, `/sitemap.xml`, `/favicon.svg` e `/ads.txt` HTTP 200; `/oauth-callback` HTTP 302 para o callback Supabase preservando query; `/oauth-done` HTTP 200.
- Chrome headless/CDP na URL publica: aside dentro de `<main>` e abaixo do header (topo 57 px = base do header, largura 250 px), `.shell`/`.maincol` flex, rodape legal visivel com os 7 links, sem overflow horizontal; 0 requisicoes a `127.0.0.1:8769` e 0 erros de console no boot; erro do OAuth mantem o modal aberto com mensagem; inicio real abre popup para `accounts.google.com` com status "Aguardando aprovacao no Google..." e link "Abrir login nesta aba"; evento `storage` de conclusao fecha o modal e mostra toast; mobile 390 px com aside `position: fixed` fora da tela e header no topo.
- Nome "IA no ESP32" na tela do Google depende de configuracao manual no Google Cloud Console (Google Auth Platform > Branding); deploy de `GOOGLE_REDIRECT_URI`/funcoes no Supabase permanece bloqueado por 401 `Invalid access token` (PAT invalido).

## [0.8.29] — 2026-12-23
### Adicionado
- **Timeouts de resposta ampliados no firmware:** `callAgent` passa de `longTask ? 92000 : 65000` para `longTask ? 95000 : 75000` e `streamAgentToHttps` de `longTask ? 95000 : 65000` para `longTask ? 95000 : 75000` (`secTimeout` 80 s normal / 100 s longa), dando margem para o orcamento do `ai-router` + overhead de TLS/autenticacao/banco.
- **Retry inteligente (`sbRequestRaw` e `streamAgentToHttps`):** falhas rapidas (ate 12 s, como TLS/conexao) continuam tendo nova tentativa; um timeout longo (>12 s) retorna o erro imediatamente, sem repetir a chamada e dobrar a espera (ex.: 75 s + 75 s).
- **Idle timeout ampliado no `ai-router` (codigo local; deploy pendente):** `idleMs` 16 s -> 30 s (normal) e 20 s -> 40 s (tarefas longas); `ttftPrimaryMs` 18 s/22 s -> 20 s/24 s; `ttftFallbackMs` 14 s/16 s -> 15 s/18 s; `totalBudgetMs` de `isLong` 58 s -> 62 s (mantidos 52 s normal e 84 s `explicitLong`). Provedor que responde JSON direto (nao-streaming) troca o timer para `idleMs` antes de `r.text()`, evitando abortar no TTFT uma geracao que so chega no fim.
### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.29. **`scratch/test_wifi_audit.js`:** versao 0.8.29. **`firmware/src/agent_html.h`:** inalterado.
### Verificação
- Build PlatformIO: RAM **33,0%** (108.016 B), Flash **80,2%** (1.576.640 B), `firmware.bin` 1.601.152 B; `test_chat_history.js` e `test_wifi_audit.js` OK.
- Ao vivo: `fw=0.8.29`, heap 106.648 B (final 105.752 B), HTML LAN 676.132 B / publico 676.499 B; chat streaming (HTTP 200, cabecalho 5,09 s, total 7,12 s, `done ok:true` com `gemini-2.5-flash`) e nao-streaming (HTTP 200, 10,23 s, `reply:"Ok."`) OK.
- Deploy `ai-router`: tentativa via `sb_cli.py functions deploy ai-router` retornou **401 `Invalid access token`** (PAT do Supabase invalido/expirado); alteracao local pronta para publicar com PAT valido.

## [0.8.28] — 2026-12-23
### Adicionado
- **Historico de mensagens no campo do chat (setas cima/baixo):** estado `chatHist`/`chatHistIdx`/`chatHistDraft` e helpers `chatHistReset(list)`, `chatHistPush(text)`, `chatHistCancel()`, `chatHistSetValue(q,val)`, `chatHistKeyUp(q,e)` e `chatHistKeyDown(q,e)`. `ArrowUp`/`Up` recupera a ultima mensagem enviada na sessao atual, depois a penultima, ate a primeira mensagem escrita pelo usuario; `ArrowDown`/`Down` avanca e restaura o rascunho anterior. Ignora modificadores (Shift/Ctrl/Meta/Alt) e selecao de texto; em rascunho multilinha so recupera historico com o cursor na primeira linha (ou item recuperado sem edicao) e so avanca com o cursor no fim.
- **Registro e contextos:** `send(ev,opts)` registra o texto enviado em `chatHist` (exceto `opts.noHist`); `continueLongReply()` usa `{noHist:true}` para nao poluir o historico; `pickAtHost()` cancela a navegacao; `openSession(sid)` reconstroi o historico com as mensagens `role==='user'` da sessao; `renderSharedMsg(m)` registra apenas as mensagens do proprio usuario em projetos compartilhados (sem o prefixo `**Voce (email)**`); `newChat()`, `startAuditSession()` e `openSharedProject(p)` limpam o historico; editar o texto recuperado (evento `input`) cancela a navegacao. Funciona logado e deslogado (visitante mantem historico em memoria na conversa atual).
- **Teste `scratch/test_chat_history.js`:** valida ausencia de historico, subida/descida com restauracao de rascunho, edicao que cancela navegacao, mensagem multilinha, protecao de rascunho multilinha, modificadores/selecao, envio como visitante, `noHist`, reconstrucao em `openSession`, limpeza em `newChat`/`startAuditSession`, projeto compartilhado (somente proprias mensagens, sem prefixo) e `openSharedProject`.
### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.28. **`firmware/src/agent_html.h`:** reconstruido por `build_web.py` (HTML 676.132 B, gzip 189.199 B, ASCII puro, JS validado). **`scratch/test_wifi_audit.js`:** versao 0.8.28.
### Verificação
- Build PlatformIO: RAM **33,0%** (108.016 B), Flash **80,2%** (1.576.316 B), `firmware.bin` 1.600.832 B; `test_chat_history.js` + `test_chat_ad.js` + `test_nav_hidden.js` + `test_auth_nav.js` + `test_guest_privacy.js` + `test_session_titles.js` + `test_wifi_audit.js` OK.
- Ao vivo: `fw=0.8.28`, heap 106.648 B (final 103.908 B), HTML LAN 676.132 B / publico 676.499 B com `chatHist`, `chatHistReset`, `chatHistPush`, `chatHistCancel`, `chatHistSetValue`, `chatHistKeyUp`, `chatHistKeyDown`, `send(ev,opts)`, `noHist`, reconstrucao em `openSession`, `renderSharedMsg` e handler `ArrowUp`; Chrome headless/CDP na URL publica confirmou setas cima/baixo com restauracao de rascunho, protecao de rascunho multilinha, envio real como visitante, reconstrucao em `openSession`, projeto compartilhado (somente proprias mensagens) e limpeza em `newChat()`.

## [0.8.27] — 2026-12-23
### Adicionado
- **Card fixo de anuncio AdSense no chat:** `#chatAd` (`.chat-ad`) inserido depois da ultima mensagem `.msg.bot` em `#msgs`, com texto pequeno `Aproveite esse an\u00fancio`, card arredondado (`.chat-ad-card`), selo `An\u00fancio` (`.chat-ad-badge`) e link de opcoes `https://adssettings.google.com/`. Com Ad Slot ID configurado, renderiza `<ins class="adsbygoogle" data-ad-format="auto" data-full-width-responsive="true">`; sem slot, exibe card de espaco reservado com botao para abrir as Configuracoes.
- **Posicionamento fixo e reatividade:** `add()` insere novas mensagens antes do `#chatAd`; `newChat()`, `openSession()`, `startAuditSession()` e `openSharedProject()` chamam `syncChatAd()`; `MutationObserver` em `#msgs` cobre resets/insercoes; `savePrefs()` aplica `initAdSense()` imediatamente; script do AdSense carregado uma vez e `push({})` unico por `<ins>`; `data-ad-status="unfilled"` ou falha do script ocultam o card.
- **Teste `scratch/test_chat_ad.js`:** valida marcadores, ordem apos `.msg.bot`, insercao antes do card, placeholder, slot real, push unico, desativacao, IP local, publisher invalido, `newChat()`, reset de `innerHTML` e falha do script.
### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.27. **`firmware/src/agent_html.h`:** reconstruido por `build_web.py` (HTML 673.613 B, gzip 188.493 B, ASCII puro, JS validado). **`scratch/test_wifi_audit.js`:** versao 0.8.27.
### Verificação
- Build PlatformIO: RAM **33,0%** (108.016 B), Flash **80,1%** (1.575.612 B), `firmware.bin` 1.600.128 B; `test_chat_ad.js` + `test_nav_hidden.js` + `test_auth_nav.js` + `test_guest_privacy.js` + `test_session_titles.js` + `test_wifi_audit.js` OK.
- Ao vivo: `fw=0.8.27`, heap 106.636 B (final 105.144 B), HTML 673.980 B com `chat-ad`, `syncChatAd`, `Aproveite esse an\u00fancio`, `chat-ad-badge`, `adssettings.google.com`, `initChatAdObserver` e `insertBefore(d,ad)`; Chrome headless/CDP na URL publica confirmou o card apos o ultimo `.msg.bot` (placeholder sem slot, `<ins>` com slot configurado, remocao ao desativar, recriacao em `newChat()`) e ausencia em IP local.

## [0.8.26] — 2026-12-23
### Adicionado
- **Botoes Bluetooth restritos a login:** `renderBluetooth()` marca `Autoconectar pareados`, `Explorador GATT / Dispositivos` e `Modulos e perifericos` com a classe `auth-only`, e o botao estatico `Autoconectar pareados` do painel `pBtAdd` recebe a mesma classe; o CSS `body:not(.logged-in) .auth-only{display:none!important}` os oculta para visitantes. `Discovery Bluetooth` e `+ Parear manual` continuam disponiveis.
- **Guardas de funcao:** `autoConnectBt()` e `openBtExplorer()` retornam com aviso `Conecte o Google Drive primeiro` quando `drv.connected` e falso.
- **Teste `scratch/test_nav_hidden.js` (ampliado):** valida os marcadores `auth-only` dos tres botoes, o bloqueio de `openBtExplorer()` e `autoConnectBt()` sem login e a classe aplicada por `renderBluetooth()`.
### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.26. **`firmware/src/agent_html.h`:** reconstruido por `build_web.py` (HTML 667.429 B, gzip 186.893 B, ASCII puro, JS validado).
### Verificação
- Build PlatformIO: RAM **33,0%** (108.016 B), Flash **80,1%** (1.574.012 B), `firmware.bin` 1.598.528 B; `test_nav_hidden.js` + `test_auth_nav.js` + `test_guest_privacy.js` + `test_session_titles.js` + `test_wifi_audit.js` OK.
- Ao vivo: `fw=0.8.26`, heap 106.660 B (final 106.144 B), HTML 667.796 B com `class="act ghost auth-only"` no botao do painel `pBtAdd`, `cBtn/eBtn/mBtn.className='sadd auth-only'` e guardas em `autoConnectBt`/`openBtExplorer`; Chrome headless/CDP na URL publica confirmou os tres botoes ocultos para visitante (ramificacao e painel), `openBtExplorer` bloqueado sem login e botoes visiveis no estado logado simulado.

## [0.8.25] — 2026-12-23
### Adicionado
- **Botao Chamados oculto quando nao logado (reforco):** regra CSS `body:not(.logged-in) #navChamados, #navProj, #navNet, #branchChamados, #branchProj, #branchNet{display:none!important}` garante que os botoes so aparecam com a classe `body.logged-in` (definida por `syncAuthNav()` apenas quando `drv.connected` e verdadeiro).
- **Identidade do computador isolada (`cidValid`/`qb_esp32_cid`):** `getCid()` usa cookie host-only `qb_esp32_cid` + `localStorage` e so aceita valores `pc-...`; um `qb_cid` externo (ex.: `default` de outro app em `*.canalqb.com.br`) e ignorado e um CID novo e gerado, enquanto `qb_cid=pc-...` valido e migrado mantendo o login. `ckSet` nao usa mais `Domain=.canalqb.com.br`.
- **Cache de Drive verificado (`drvVerified`/`downgradeUnverifiedDrive`):** se o boot restaurou `qb_drive` do cache e `checkGate`/`keepDriveAlive` falha, o estado cai para visitante, o cache e removido, o menu some e uma nova checagem e agendada em 12 s (`scheduleGateRetry`). Sessao ja verificada na aba continua tolerante a falha transitoria.
- **Logout verificado:** `logoutGoogleOAuth()` e `disconnectDrive()` so escondem o menu e limpam o estado local apos `ok` do servidor; em falha mostram aviso e mantem o estado real.
- **Banner coerente:** Drive conectado sem pasta `CanalQb_AI` agora informa que falta configurar a pasta em vez de dizer que o Drive esta desconectado.
- **Teste `scratch/test_nav_hidden.js` (novo):** cobre `cidValid`, descarte de `qb_cid=default`, migracao de `qb_cid=pc-...`, downgrade de cache nao verificado, tolerancia de sessao verificada e logout confirmado.
### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.25. **`firmware/src/agent_html.h`:** reconstruido por `build_web.py` (HTML 667.237 B, gzip 186.824 B, ASCII puro, JS validado).
### Verificação
- Build PlatformIO: RAM **33,0%** (108.016 B), Flash **80,1%** (1.573.932 B), `firmware.bin` 1.598.448 B; `test_nav_hidden.js` + `test_auth_nav.js` + `test_guest_privacy.js` + `test_session_titles.js` + `test_wifi_audit.js` OK.
- Ao vivo: `fw=0.8.25`, heap 106.656 B (final 105.096 B), HTML 667.604 B com regra CSS `body:not(.logged-in) #navChamados`, `cidValid`/`qb_esp32_cid`, `downgradeUnverifiedDrive`/`drvVerified` e sem `ckSet('qb_cid',CID)`/`Domain=.canalqb.com.br`; Chrome headless/CDP na URL publica confirmou: visitante novo sem botoes Chamados/Projetos/Rede, `qb_cid=default` externo ignorado, migracao de `qb_cid=pc-...` mantida, cache de Drive nao verificado descartado quando a checagem falha e logout confirmado pelo servidor escondendo o menu.

## [0.8.24] — 2026-12-23
### Adicionado
- **Privacidade para visitantes sem login Google Drive (empresas e dados internos):** `GUEST_NO_COMPANY_RULES` é anexado ao `buildClientPrompt()` quando `drv.connected` é falso, no lugar de `PORTAL_CUSTOM_PROMPT` e da lista de portais cadastrados (ambos só vão para a IA com login). A regra proíbe citar nomes de empresas, marcas, fabricantes, parceiros ou clientes, códigos de unidades, endereços, links internos, roteamento de marcas e dados operacionais internos; orienta descrições genéricas ("Sistema de Chamados e Integrações: abertura guiada de chamados técnicos, registro de ocorrências e direcionamento para portais parceiros" e "Gestão de Unidades e Logística: consulta a dados operacionais e endereços de centros de distribuição e unidades logísticas") e informar que dados internos exigem conectar a conta Google Drive (exceção: dúvida técnica de equipamento com marca/modelo informada pelo próprio usuário).
- **`supportPortalQuickReply()` bloqueado sem login:** retorna `null` quando `drv.connected` é falso, impedindo respostas determinísticas com links da Portal de Chamados (webmail, ponto, portal, reembolso), roteamento Lexmark/Xerox → Empresa A e Zebra → Empresa B e códigos/endereços UNIDADE01, UNIDADE01, UNIDADE01 e UNIDADE01.
- **Fluxo de chamados:** `startTicket()` só anexa o bloco "Portal de Chamados" quando há login; o restante do fluxo (formulário, salvamento local/Drive) permanece igual.
- **Portais:** `runPortalCommand()` responde `Conecte a conta Google Drive para acessar os portais internos.` sem login; `showSec('portais')` redireciona para `geral` com aviso; `syncAuthNav()` alterna `body.logged-in`, limpa o cache `portals` ao deslogar e o CSS `body:not(.logged-in) .auth-only{display:none!important}` oculta o card "Portal de Chamados" da aba Chamados.
- **Ajuda de manuais:** `runKnowledgeCommand()` sem consulta mostra exemplos genéricos (`<modelo>`) para visitantes e mantém os exemplos com marcas para logados.
- **HTML estático:** placeholders de Configurações > Portais, rótulo de tipo de portal e endereço de exemplo do CSV de chamados foram genericados (sem Portal Corporativo/UNIDADE01).
- **Teste `scratch/test_guest_privacy.js` (novo):** valida prompt de visitante sem vazamentos, prompt logado com referências internas, bloqueio de `supportPortalQuickReply`, ajuda de manuais, `runPortalCommand`, `showSec('portais')` e `syncAuthNav` (classe `logged-in` + limpeza de `portals`).
### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.24. **`firmware/src/agent_html.h`:** reconstruído por `build_web.py` (HTML 665.277 B, gzip 186.341 B, ASCII puro, JS validado).
### Verificação
- Build PlatformIO: RAM **33,0%** (108.016 B), Flash **80,0%** (1.573.452 B), `firmware.bin` 1.597.968 B; `test_guest_privacy.js` + `test_auth_nav.js` + `test_session_titles.js` + `test_fw_0_8_16.js` + `test_subnets.js` + `test_wifi_audit.js` + `test_wifi_agent.py` + `node --check supabase/functions/drive-sessions/index.ts` OK.
- Ao vivo: `fw=0.8.24`, heap 106.128 B (final 103.084 B), HTML 665.644 B com marcadores de privacidade de visitante e ausencia de strings estaticas internas; `/api/chat` SSE + JSON OK, corpo 16.702 B OK e 21 KB rejeitado, 4/4 requisicoes rapidas OK, `/api/drive check` conectado, `/api/knowledge` 6 procedimentos; IA visitante sem empresas/marcas/dados internos (recursos genericos + pedido de login para endereco de unidade) e IA logada mantendo link do webmail Portal de Chamados.

## [0.8.23] — 2026-12-23
### Adicionado
- **Botões restritos ocultos sem login Google Drive (`agent.html`):** os itens da barra lateral **Chamados** (`navChamados`), **Projetos** (`navProj`) e **Rede** (`navNet`) e suas ramificações (`branchChamados`, `branchProj`, `branchNet`) só aparecem quando `drv.connected` é verdadeiro; os três botões nascem com `style="display:none"` no HTML.
- **`syncAuthNav()`:** centraliza a visibilidade dos três itens e ramificações; é chamado por `syncDriveBanner()` e `applyAdminUi()` (boot com cache, `checkGate`, `enterAgent`, `keepDriveAlive`, `logoutGoogleOAuth`, `disconnectDrive`). Se o login cair com um painel restrito aberto (`pChamados`, `pProjetos`, `pRede`), fecha o modal e volta ao chat.
- **Guardas de acesso:** `toggleBranch('Chamados'|'Proj'|'Net')` retorna sem abrir a ramificação sem login; `openChamados()` mostra `Conecte o Google Drive primeiro` e não abre o painel. `Sessões` e `Bluetooth` permanecem inalterados.
- **Teste `scratch/test_auth_nav.js` (novo):** valida HTML inicial oculto, `syncAuthNav` logado/deslogado, fechamento de painel restrito no logout, bloqueio de `toggleBranch`/`openChamados` sem login, permissão de `Sess` e chamadas via `syncDriveBanner`/`applyAdminUi`.
### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.23. **`firmware/src/agent_html.h`:** reconstruído por `build_web.py` (HTML 663.332 B, gzip 185.813 B, ASCII puro, JS validado).
### Verificação
- Build PlatformIO: RAM **33,0%** (108.016 B), Flash **80,0%** (1.572.924 B), `firmware.bin` 1.597.440 B; `test_auth_nav.js` + `test_session_titles.js` + `test_fw_0_8_16.js` + `test_subnets.js` + `test_wifi_audit.js` + `test_wifi_agent.py` + `node --check supabase/functions/drive-sessions/index.ts` OK.
- Ao vivo: `fw=0.8.23`, `heap=105.840 B` (final `103.832 B`), `home_restricted=true`; HTML servido (663.699 B) com `syncAuthNav`, botões com `style="display:none"` e guardas; SSE + JSON + corpo de 16.702 B aceito + 21.000 B rejeitado (`corpo invalido`) + 4/4 rajadas OK; `/api/drive` OK; `/api/knowledge` OK (6 procedimentos); nomeação por IA ainda terminou com `**Sessão:** WPA3 protege redes Wi-Fi com criptografia avançada contra ataques`.

## [0.8.22] — 2026-12-23
### Adicionado
- **Nome da sessão gerado pela IA no fim de cada resposta:** `sessionNamingPromptBlock()` é anexado ao final de `buildClientPrompt()`, `buildWifiAuditSystemPrompt()` e do system prompt de Bluetooth; a IA passa a terminar a resposta com `---` e `**Sessão:** <Título>` seguindo as regras de título das Master Rules 9.6 (30 a 60 caracteres, palavra-chave nas 4 primeiras palavras, sem clickbait e sem palavras vetadas: Tutorial, Passo a Passo, Guia, Como Fazer, Dicas, Novidades, Completo, Iniciante, Blog, Post). `sessionTitleRulesFromPrompt()` extrai as regras do digest do documento de formato configurado (fallback `SESSION_TITLE_RULES_DEFAULT`); `docFormatDigestFromText()`/`docFormatRulesForPrompt()` ganharam segunda passada com as linhas de título (inclusive vetados) e o limite do digest subiu de 2300 para 2900 caracteres.
- **Extração e posicionamento do marcador:** `splitSessionTitle()`, `withSessionTitleAtEnd()`, `extractSessionTitleFromReply()`, `cleanSessionTitle()`, `normSessionTitle()` (minúsculas, sem acentos, `-`/`_` removidos antes de virar espaço: "Wi-Fi" == "WiFi"), `fallbackSessionTitle()`; o marcador fica sempre na última linha (inclusive após tabelas de fallback, gráficos, notas de validação e respostas rápidas). `fitSystemPromptForPayload()` e `MAX_SYS=Math.max(6500,Math.min(10000,19800-JSON.stringify(text).length))` ajustam o system prompt ao corpo aceito por `chatBuf[20480]`.
- **Título automático e renomeação:** `saveTurnToSession` usa o título gerado pela IA (`body.title`) em novas sessões (fallback `fallbackSessionTitle(userMsg)`); em sessões existentes repete `curSessTitle` ou renomeia automaticamente (`autoRenameSessionTitle`, `title_source: 'ai'`) quando a IA propõe outro título e o usuário não renomeou manualmente (`curSessTitleManual`); `renameSession` envia `title_source: 'manual'`.
- **Subsessões para títulos duplicados:** `sessionTreeData()`/`sessionTreeRows()` + `renderSessions()` em árvore (sessões com o mesmo título normalizado, inclusive legadas sem metadados, ficam sob a mais antiga como principal; as demais aparecem indentadas com `↳` e badge `Sub N` via CSS `.sit.sub`/`.sit .sbadge`, na barra lateral e no modal; órfãs são promovidas a principais).
- **Backend `drive-sessions`:** `cleanSessionTitle`, `normSessionTitle`, `sessionStampKey`, `sessionFilename` (`prefixo__slug[-subN].jsonl`), `findDuplicateParent` (resolve raízes, escolhe a mais antiga como principal e calcula o próximo índice de subsessão, inclusive para duplicatas legadas); `mapSessionFile`/`load`/`append`/`rename` leem/gravam `parent_id`, `subsession_index` e `title_source` em `appProperties` do Drive e no meta do JSONL; `listSessions` inclui `appProperties`; `createTextFile` aceita `appProperties`; `rename` preserva parent/sub quando o título normalizado não muda e recalcula colisão quando muda.
- **Testes:** `scratch/test_session_titles.js` (novo) cobre normalização, extração/posicionamento do marcador, bloco de prompt, árvore/subsessões (explícitas, legadas, órfãs, aninhadas), renderização, fluxos `saveTurnToSession`/`renameSession`/`openSession`/`deleteSession`/`newChat`, posição do marcador em `runWifiAuditAI`/`send()` e lógica do backend (`findDuplicateParent`, `sessionFilename`, `titleFromFilename`).
### Alterado
- **`firmware/web/agent.html`:** globais `curSessParent`, `curSessSubIndex`, `curSessTitleManual`; `openSession` restaura os metadados; `deleteSession`/`newChat`/`startAuditSession`/`openSharedProject` zeram os metadados; `inspectDevice`, `analyzeWifiWithAI`, `runWifiAuditAI`, `inspectBtDevice` e respostas rápidas usam `splitSessionTitle`/`withSessionTitleAtEnd`; `send()` garante o marcador na última linha após `partialNote`/`validationLine`.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.22. **`firmware/src/agent_html.h`:** reconstruído por `build_web.py`.
### Verificação
- Build PlatformIO: RAM **33,0%** (108.016 B), Flash **80,0%** (1.572.732 B), `firmware.bin` 1.597.248 B; `build_web.py` ASCII puro + JS validado (HTML 662.555 B, gzip 185.615 B); `test_fw_0_8_16.js` + `test_subnets.js` + `test_wifi_audit.js` + `test_session_titles.js` + `test_wifi_agent.py` + `node --check supabase/functions/drive-sessions/index.ts` OK.
- Ao vivo: `fw=0.8.22`, `heap=106.440 B` (final `104.164 B`), `home_restricted=true`; HTML com marcadores de nomeação/subsessões e sem os removidos; SSE + JSON + corpo de 16.702 B aceito + corpo de 21.000 B rejeitado (`corpo invalido`) + 4/4 rajadas OK; `/api/drive` OK; `/api/knowledge` OK (6 procedimentos); teste real de nomeação com o system prompt do cliente (7.253 chars) devolveu `**Sessão:** Protecao avancada do WPA3 em redes Wi-Fi domesticas`.
- **Pendência:** deploy de `drive-sessions` no Supabase bloqueado por PAT expirado (`401 Invalid access token`); frontend já funciona com o backend atual (agrupamento de duplicatas legadas no cliente + `body.title`). Reimplantar quando houver PAT válido: `python scratch/sb_cli.py functions deploy drive-sessions --project-ref ouwaaeiqemiguqdmwnib --no-verify-jwt --yes`.

## [0.8.21] — 2026-12-23
### Adicionado
- **Auditoria Wi-Fi com IA direta no chat (sem modal):** o botão da aba Rede (`wifiBtn`), agora rotulado **Auditoria Wi-Fi com IA (todos os SSIDs)**, chama `runWifiAuditAI()` em vez de `openWifiDiag()` (o modal `#pWifiDiag` e as funções antigas foram preservados, mas não são mais abertos por esse botão). O fluxo verifica o agente local (`127.0.0.1:8775`), chama `GET /wifi/scan`, monta o prompt TSV compacto (`buildWifiAuditPrompt`, limite ~11,2 KB com corte seguro e marcadores de omissão) + system prompt (`buildWifiAuditSystemPrompt`, Master Rules 9.6 + regras de formato de documentos + duas tabelas obrigatórias), envia em streaming (`long_task:true`, `ephemeral:true`, `max_tokens:4800`) com barra de progresso `%` restante e, se a IA falhar ou não devolver tabela Markdown, exibe a tabela local (`buildWifiAuditFallbackTable`). Se o agente estiver offline ou o Windows bloquear a leitura WLAN (Localização), mostra o erro real e o passo a passo, sem inventar SSIDs.
- **Tabelas da auditoria:** Tabela 1 (uma linha por SSID: BSSIDs, bandas, canais, largura, melhor sinal dBm/%, distância estimada, segurança, PMF, WPS, geração Wi-Fi, roaming 11r/k/v, fabricante/OUI, risco) e Tabela 2 (uma linha por BSSID: OUI/fabricante, banda, canal, largura, RSSI, %, qualidade, distância, cifra, AKM/PMF, WPS, 11r/k/v, Wi-Fi, taxa máx., BSS Load, país, observações), além de congestionamento 2,4/5/6 GHz, canais recomendados, riscos e recomendações defensivas.
- **Agente local (`ferramentas/network-local-agent.py` v1.1.0) com dados máximos por SSID/BSSID:** Windows lê `wlanapi.dll` via `ctypes` (`WlanOpenHandle`/`WlanEnumInterfaces`/`WlanScan`/`WlanGetNetworkBssList`) com parsing de IEs 802.11 (RSN/PMF MFPR-MFPC, AKM/cifras, WPA, WPS e trava, HT/VHT/HE/EHT, BSS Load, Country, MDIE 802.11r, Neighbor Report 802.11k, ExtCap 802.11v, WMM, Passpoint, 6 GHz/320 MHz) combinado com `netsh` (`wlanapi+netsh`); Linux com `nmcli` (flags WPA/RSN) e `iw dev scan`; macOS com `airport -s` e `system_profiler SPAirPortDataType -json`; base OUI ampliada para 230 fabricantes com detecção de MAC aleatório; banda/canal/largura/frequência 2,4/5/6 GHz, geração Wi-Fi 4/5/6/7, PMF obrigatório/opcional/desligado, WPA3/WPA2/WPA/OWE/Enterprise, WPS, roaming 11r/k/v, BSS Load, país, Passpoint, WMM, taxa máxima, ruído/SNR, distância estimada, carga por canal (incluindo PSC de 6 GHz), alertas, nota de saúde e `wifi_scan_meta` (`tool`, `platform`, `interface`, `adapter`, `notes`, `scan_ms`, `measured_at`, `hostname`, `aps_total`, `source`).
- **Tecnologias pesquisadas no GitHub:** `joshschmelzle/lswifi` (Python + `ctypes` sobre `wlanapi.dll`), Native Wifi API da Microsoft, `nmcli`/`iw`, `airport`/`system_profiler` e formatos de IEs IEEE 802.11/Wi-Fi Alliance.
### Alterado
- **`firmware/src/main.cpp`:** `chatBuf` ampliado de 10.240 para **20.480 bytes** para aceitar o corpo JSON da auditoria (~11 KB de prompt + system prompt com regras de formato + escapes); corpos acima do limite continuam rejeitados com `corpo invalido`.
### Verificação
- Build PlatformIO: RAM **33,0%** (108.016 B), Flash **79,8%** (1.568.860 B), `firmware.bin` 1.593.376 B; `build_web.py` ASCII puro + JS validado; `test_fw_0_8_16.js` + `test_subnets.js` + `test_wifi_audit.js` + `test_wifi_agent.py` OK.
- Ao vivo: `fw=0.8.21`, `heap=106.124 B` (final `104.116 B`), `home_restricted=true`; HTML com `wifiBtn.onclick=runWifiAuditAI`/`runWifiAuditAI()`/`buildWifiAuditPrompt`/`buildWifiAuditFallbackTable`/`buildWifiAuditSystemPrompt` e sem `wifiBtn.onclick=openWifiDiag`; SSE + JSON + corpo de 15.222 B aceito + corpo de 21.000 B rejeitado (`corpo invalido`) + 4/4 rajadas OK; `/api/drive` OK; `/api/knowledge` OK (6 procedimentos); agente local `/wifi/scan` OK (JSON com `wifi_error`/`wifi_hint` neste PC sem permissão de Localização, sem inventar redes).

## [0.8.20] — 2026-12-23
### Alterado
- **Scanner de rede sem campo manual de faixas/CIDR:** removidos de `#pNetConsent` o input `#netSubnets`, o rótulo "Faixas / CIDR a escanear (separadas por vírgula, máx. /22)" e o hint `#netSubnetsHint` ("Rede atual detectada pelo agente local no dispositivo. A rede de casa do ESP32 fica separada.").
- **Faixa detectada automaticamente pelo IP do computador que está acessando (`netClientSubnets()`):** prioridade para a rede medida ao vivo pelo agente local (`network-local-agent.py`, porta 8775), depois o IP privado do cliente visto pelo `/api/net/context` (acesso direto na LAN), depois a última rede conhecida do agente (`client_network`) e, para admin na mesma rede, a faixa da rede de casa. `runBrowserLayerCScan()` deixou de usar o fallback fixo `192.168.0.0/24` e avisa quando nenhuma faixa do computador é detectada.
- **Rede de casa (admin):** varredura do ESP32 usa `netHomeSubnets()` (`esp_subnet`), preservando o isolamento admin-only; removida a função antiga `netAutoSubnets()` e referências mortas a `#netSubnets`/`#netSubnetsHint`; hint do agente offline atualizado para o botão **Verificar rede**.
### Verificação
- Build PlatformIO: RAM **29,8%** (97.776 B), Flash **79,5%** (1.562.780 B); `build_web.py` ASCII puro e JS validado; `test_fw_0_8_16.js` + `test_subnets.js` OK.
- Ao vivo: `fw=0.8.20`, `heap=116.396 B` (final `114.388 B`), `home_restricted=true`; HTML sem `netSubnets`/`Faixas / CIDR`/hint e com `netClientSubnets()`/`netHomeSubnets()`; SSE + JSON + 4/4 rajadas OK; `/api/drive` OK; `/api/knowledge` OK (6 procedimentos).

## [0.8.19] — 2026-12-23
### Alterado
- **Limpeza de UI no `agent.html`:**
  - Removido o rodapé `<span id="meta">` (IP/RSSI/firmware/Drive) e todas as escritas em `$('meta')` (`refreshStatusLabels()` e pós-envio no chat).
  - Removido o botão **+ Nova conversa** (`.new`) da barra lateral; o item **Chat** agora usa `goChat()`, que apenas fecha modal/sidebar e foca o campo de mensagem, sem iniciar nova conversa.
  - Removido o resumo `Rede atual (dispositivo): ... | Celulares: ... | agente local: ...` (`.smeta`) gerado em `renderNetwork()` e os botões extras de `renderNetCtx()`.
  - **Scanner de rede com um único botão "Verificar rede"** (`#netConsentBtn` → `runFullNetworkCheck()`): executa em sequência contexto/agente local, DLNA + varredura da rede atual (agente local), rede de casa via ESP32 (somente admin) e sondagem Camada C pelo navegador; durante a execução o botão vira **Parar** (`stopScanner()`). Removidos `netStopBtn`, `netLayerCBtn`, `netAgentBtn` e `netHomeScanBtn`.
  - Removidos os botões duplicados `× Fechar` do rodapé dos modais `#pNetConsent`, `#pNetIntel`, `#pBtExplorer` e `#pWifiDiag` (o cabeçalho de cada modal já tem o `×`).
### Verificação
- Build PlatformIO: RAM **29,8%** (97.776 B), Flash **79,5%** (1.563.020 B); `build_web.py` ASCII puro e JS validado; testes unitários OK.
- Ao vivo: `fw=0.8.19`, `heap=116.648 B`, `home_restricted=true`; SSE + JSON + 4/4 rajadas OK; `/api/drive` OK; `/api/knowledge` OK; HTML sem `id="meta"`/`class="new"`/`smeta`/`× Fechar` duplicado e com `goChat()`/`runFullNetworkCheck()`.

## [0.8.18] — 2026-12-22
### Corrigido
- **Fim da sobrecarga/TLS concorrente no chat (`sem resposta do servidor.`):**
  - `firmware/src/main.cpp`: flag `bgTlsBusy` + `waitBgTls()` serializa TLS de fundo (`fetchDeviceConfig`, `sendHeartbeat`) com o `httpd`; substituídos `JsonDocument`/`String` grandes por helpers JSON mínimos (`jsonExtractString/Bool/Int`, `buildAiRouterBody`, `SseForwardStream` sem `JsonDocument`), reduzindo picos de heap e fragmentação durante streaming e respostas extensas.
  - **`Connection: close`** adicionado às respostas HTTPS (`httpsChatHandler`, `streamAgentToHttps`, `httpsRootHandler`, `httpsStatusHandler`, `httpsClearHandler`, `httpsModelHandler`, OAuth/ads/config) para impedir que conexões keep-alive do Cloudflare fiquem presas consumindo sockets/TLS e heap no ESP32.
  - **Buffer de sessões dinâmico:** `httpsSessionsPostHandler` deixou de reservar `sbuf[24576]` estático (alocado sob demanda com `malloc`/`free` + novo `sbRequestRaw`), aumentando o heap livre de boot de ~92 KB para **~116 KB** (RAM estática caiu de 37,3% para 29,8%) e garantindo heap suficiente para TLS de entrada + saída simultâneos (`/api/drive`, `/api/chat`).
  - `chatBuf` ampliado para 10 KB e `dbuf` para 8 KB; `histAdd` limita amostras a 1000/1600 bytes.
### Adicionado
- **Formato obrigatório de criação de documentos (HTML, DOCX, MD, TXT, JSON, CSV, SVG):**
  - `firmware/web/agent.html`: regras embutidas `DOC_FORMAT_RULES_DEFAULT` (resumo compacto do prompt mestre v9.6 — variáveis, 3 arquivos `post-{slug}.html`/`-metadados.md`/`-thumbnails.json`, blocos 1–15, metadados em ordem fixa, 6 miniaturas e consistência entre formatos) injetadas em `buildClientPrompt()` via `docFormatPromptBlock()`, com `MAX_SYS` ampliado para 6500.
  - **Campo configurável em Configurações > Personalização:** `#pDocFormatUrl` permite atualizar o link do Google Docs (`https://docs.google.com/document/u/0/d/1DpfNGU-aw27fQywc-fF_u5Y3H6_zERLaw_kD8LWie2s/mobilebasic` por padrão), botões **Atualizar regras** (baixa `export?format=txt` via CORS, extrai versão/digest e atualiza o cache local) e **Abrir link**, status de sincronização e persistência em Drive/NVS (`doc_format_url`, `doc_format_rules`, `doc_format_rules_url`, `doc_format_version`, `doc_format_rules_at`).
  - Cache em `localStorage` (`qb_doc_format_cache`) com atualização automática ao abrir o app (se ausente, URL alterada ou >24 h) e fallback seguro para as regras embutidas quando o Google Docs estiver indisponível.

## [0.8.17] — 2026-12-22
### Adicionado
- **Streaming SSE ponta a ponta no chat + barra de `%` restante e contador de palavras ao vivo:**
  - `supabase/functions/ai-router/index.ts`: suporte a `stream: true` com `ReadableStream` (`text/event-stream`), loteamento de deltas a ~85 ms / 48 chars, padding anti-buffer, fallback transparente (`reset`) e preservação integral da compatibilidade JSON quando `stream` não é solicitado.
  - `firmware/src/main.cpp`: `SseForwardStream` + `streamAgentToHttps` repassam chunks SSE em tempo real via `HTTPClient::writeToStream` → `httpd_resp_send_chunk`, amostrando apenas até 2 KB para o histórico da RAM (`histAdd`) e eliminando picos de alocação de respostas extensas no heap do ESP32-S3.
  - `firmware/web/agent.html`: barra `.sprog` ao vivo dentro do balão com **`Faltam ~X% (Y%)`**, contagem real de palavras vs. meta estimada (`estimateTargetWords`, adaptativa em respostas longas e continuações automáticas Parte 2/3), cronômetro decorrido e renderização Markdown ao vivo (`renderLiveStreamingMd`) sem duplicar artefatos em `_arts`.

## [0.8.16] — 2026-12-22
### Adicionado
- **Isolamento da rede de casa restrito ao administrador (servidor + UI):** `statusJson`, `/api/status`, `/api/net/context`, `/api/net/discover`, `/api/net/dlna`, `/api/net/inspect`, `/api/wifi/diag`, `/api/wifi/roaming/scan` e `/api/wifi/roaming/results` agora validam `is_admin` no servidor via cache de 8 slots (`adminOkCached`/`adminKnownCached`) alimentado por `/drive-status`. Visitantes não-admin nunca recebem SSID, IP, MAC, gateway, sub-rede ou dispositivos da rede de casa do ESP32, operando exclusivamente no escopo `client` (agente local na porta 8775 ou Camada C do navegador).
- **Validação prévia condicional e cacheada (fim da sobrecarga no chat):** `send()` só consulta a base de manuais (`shouldKnowledgePreValidate`) e o feed do CanalQb (`shouldCanalQbPreValidate`) quando a mensagem tem intenção técnica/manual/erro/peça ou pesquisa no CanalQb, eliminando chamadas desnecessárias em conversas gerais e criações extensas (ex.: `{Crie um post}`). Adicionado cache em memória com deduplicação inflight, consulta única rápida (`2,8 s`), opção `#pPreValidate` em **Configurações > Personalização** e bloqueio de fallback HTTP misto em páginas HTTPS.
- **Novo manual técnico indexado:** `manuais/Manual para abertura de chamados colaboradoes Portal de Chamados.pdf` indexado no Knowledge Agent (`10` documentos, `2.473` chunks, `708` peças, `775` imagens, `0` erros).
- **Importação de planilhas de chamados (`E03`):** importador completo CSV/TSV/TXT (RFC 4180 com detecção automática de delimitador, preservação de vírgulas em endereços e zeros à esquerda em séries/protocolos/incidentes) e leitor nativo `.xlsx` no navegador (`DecompressionStream('deflate-raw')` + `DOMParser`), deduplicação contra conflitos existentes, sincronização com Google Drive e botão **Modelo CSV** em `#pChamados`.
- **Normalização fonética PT-BR para síntese de voz (`V01–V04`):** `normalizePtBrForSpeech()` converte `@CanalQb` → `Canal Quê Bê`, valores em `R$` por extenso, datas `DD/MM/AAAA`, horários `HH:MM`, porcentagens, unidades, siglas técnicas (`ESP32-S3`, `Portal de Chamados`, `Empresa A`, `Empresa B`, `GLPI`, `WPA3` etc.) e dicionário personalizado `#pVoiceDict` em **Configurações > Voz**, mantendo o texto visual intacto.
- **Contexto de fuso e horário local (`G01–G03`):** `getUserTimeContext()` injeta data, hora, fuso IANA e offset UTC do dispositivo no prompt, e `userTimeQuickReply()` responde instantaneamente consultas de hora, dia, amanhã, ontem e prazos relativos.
- **Login OAuth e melhorias de interface (`L01`, `L05`, `U01–U04`, `U06`, `U07`, `U09`, `U10`):** `include_granted_scopes=true` publicado em `drive-oauth-start` (`L01`); botão **Sair (Google)** no rodapé lateral (`L05`); modal de varredura 25% mais largo (`825px`, `U01`); ícone SVG de lixeira (`U02`), botão **Copiar link** (`U04`) e pré-carregamento em segundo plano (`U03`) na Biblioteca; URL da Knowledge API restrita ao admin na UI e no servidor (`U06`); `Enter` no celular cria nova linha sem enviar acidentalmente (`U07`); pasta `CanalQb_AI/sessoes/` clicável para troca validada (`U09`); aviso explícito de limpeza apenas da RAM (preservando o Drive) em `#cs-dados` (`U10`).

## [0.8.15] — 2026-12-22
### Adicionado
- **Migração `0009_network_intelligence.sql` aplicada no Supabase (P9):** criadas as 6 tabelas `esp32.net_*` (`net_devices`, `net_device_inventory`, `net_device_metrics`, `net_device_events`, `net_device_agents`, `net_integrations`) com RLS restrito a `service_role`.
- **Wi-Fi Fast Roaming passivo 802.11r/k/v (`W1–W8`):** novo módulo `firmware/src/wifi_roaming.h` com captura promíscua passiva de Beacons/Probe Responses via fila FreeRTOS (MDIE ID 54, FTIE ID 55, RM Enabled Capabilities ID 70 + Neighbor Report, Extended Capabilities ID 127 bit 19), enum tri-estado (`ANUNCIADO`/`NAO_ANUNCIADO`/`INDETERMINADO`), agrupamento por SSID com alerta de divergência, Modo Compatibilidade (canal atual, sem queda) e Modo Completo (canais 1–11 em 2,4 GHz), rotas `POST /api/wifi/roaming/scan` e `GET /api/wifi/roaming/results`, painel dedicado em `#pWifiDiag` e comando UDP porta `4210` (`WIFI_ROAMING_SCAN`).
- **Scanner do visitante (`S2` / `S4` / `S6` / `S7`):** validação estrita de CIDR RFC1918 até `/22` com bloqueio explícito de `127/8`, `169.254/16` e IPs públicos em `net_scanner.h`; rate limit e log de auditoria em `httpsNetDiscoverHandler`; sondagem Camada C no navegador (`runBrowserLayerCScan`, pool 32 conexões, timeout 850 ms, `AbortController`/Parar); ordenação, filtro em tempo real, exportação CSV (`exportNetworkCsv`) e rótulo honesto `"Sem resposta"` em `#pNetIntel`.

## [0.8.14] — 2026-12-22
### Adicionado
- **Compressão gzip da interface embarcada (`build_web.py` + `main.cpp`):** `AGENT_HTML_GZ` e `SETUP_HTML_GZ` gerados em `gzip -9` determinístico (`mtime=0`) e servidos com `Content-Encoding: gzip` + `Vary: Accept-Encoding`, reduzindo drasticamente o consumo de Flash no ESP32-S3 e acelerando o carregamento web.
- **OTA com verificação de integridade SHA-256, magic `0xE9` e versão anti-downgrade (#17 / P16):** `POST /api/ota` calcula SHA-256 em streaming via `mbedtls_sha256`, valida o byte mágico ESP32 (`0xE9`) no primeiro pacote, bloqueia downgrade quando `ver < FW_VERSION` (salvo `allow_downgrade=1`) e aborta sem gravar/reiniciar em caso de divergência de hash. Interface `#cs-sobre` calcula SHA-256 no navegador via Web Crypto API antes do envio.
- **Som discreto ao receber resposta (P14 / U05):** opção `#pSound` habilitada em Configurações > Notificações com síntese Web Audio API (`playNotifSound`), botão **Testar som** e persistência na NVS (`prefs_store.h`) e Google Drive.
- **Links compartilhados reais (P14):** `#cs-dados` passa a refletir dinamicamente os projetos compartilhados e pasta raiz do Drive com visualização e cópia em um clique.
- **Criptografia em repouso dos tokens OAuth do Drive (#21 / P15):** `encryptDriveToken`/`decryptDriveToken` (AES-256-GCM, `enc:drv1:`) em `supabase/functions/_shared/secrets.ts`, aplicada em `drive-oauth-callback` e `_shared/drive.ts` com migração transparente de registros legados em texto puro.
- **Geração e pesquisa extensa (streaming SSE + continuação automática):** `ai-router` migrado para streaming SSE interno (TTFT 18–22 s, inatividade 16–20 s, orçamento 58 s/84 s, `max_tokens: 16384` + `reasoning_effort: "low"` no Gemini 2.5, preservação parcial e cooldown curto em timeout); `main.cpp` com `max_tokens` até `8192`, timeout de `92 s` em `long_task` e corte UTF-8 seguro em `histAdd` (1500/2000 B); `agent.html` com `isLongTaskPrompt()`, continuação automática em até 2 partes extras e botão **▶ Continuar**.
- **Documentação operacional (P8):** criados `CHANGELOG.md` e `docs/OPERATIONS.md`.

### Corrigido
- **Auditoria Bluetooth (`E01`):** `inspectBtDevice()` agora usa `system_prompt` enxuto dedicado, `ephemeral: true`, `btAuditSummary` limitado, retry automático em falha transitória e relatório local determinístico com diagnóstico real (`rota`, `HTTP`, tempo, payload e heap) caso a IA falhe.
- **Status honesto em MCP e Skills (P13 / M08):** removida a pílula indevida `"Ativo"` em `#cs-extensoes`; exibido `"Em planejamento"` até a publicação do backend correspondente.
- **Integridade do arquivo fonte `firmware/web/agent.html`:** restaurado o trecho final truncado a partir do `agent_html.h` íntegro (580 KB → validação `node --check` 100%).

## [0.8.13] — 2026-12-21 / 2026-12-22
- Agente local de rede `ferramentas/network-local-agent.py` (`127.0.0.1:8775`) para LAN e espectro Wi-Fi no dispositivo visitante (`same_network === false`), separado da rede de casa.
- Chamados aceitando respostas posicionais ou rotuladas separadas por `,` ou `;`.
- Correção do aviso COOP (`window.closed`) no popup OAuth do Google Drive.
- Deploy ao vivo de `drive-sessions` v11 e `portal-credentials` v5 (com `@reclaimprotocol/tls` para certificados autoassinados) + portal `Portal Corporativo` validado ponta a ponta.
- Criação de `docs/PLANO.md` auditado contra o código-fonte.

## [0.8.12] — 2026-12-21
- Validação prévia obrigatória em manuais locais (Knowledge API) + CanalQb antes de responder no chat, com rodapé determinístico de evidência.
- Renomeação de sessões, projetos e chamados; título padrão de chamado com série e data.

## [0.8.11] — 2026-12-21
- Categoria **Configurações > Portais / Credenciais** com cofre AES-256-GCM no Supabase (`0010_portal_credentials.sql`, `portal-credentials`) e suporte a Nextcloud OCS/WebDAV.
- Hardening do repositório (`.gitignore`, `.gitattributes`, `ferramentas/security-check.py`, GitHub Actions, estrutura `releases/vX.Y.Z/`).

## [0.8.10] — 2026-12-21
- Knowledge Agent local (`ferramentas/knowledge-agent.py`, FTS5 + sinônimos PT/EN + imagens) e proxy `/api/knowledge` + `/api/knowledge/image` no ESP32.
- Inteligência de abertura de chamado com extração livre, resumo para confirmação e sugestão de manuais.

## [0.8.5 – 0.8.9] — 2026-12-20 / 2026-12-21
- Aba **Chamados** com detecção automática, consulta por série (alimentar ou novo), relatório na tela e download CSV/JSON/TXT/HTML/MD, 8 colunas padrão, alimentação pelo chat e bloqueio de duplicidade série+protocolo / série+incidente.

## [0.7.0 – 0.8.4] — 2026-12-18 / 2026-12-20
- Projetos compartilhados entre contas Google e ESP32 diferentes, seletor `qMod` com filtro, plataforma Bluetooth (`#pBtExplorer`, `bt-local-agent.py` + bleak), Inteligência de Rede (`#pNetIntel`, `win-update-agent.ps1`), conhecimento Portal de Chamados e preenchimento de endereço via ViaCEP.

## [0.1.0 – 0.6.9] — 2026-12-15 / 2026-12-17
- Portal Wi-Fi AP (`Inteligencia CanalQb`), servidor HTTPS local (`CanalQb Local CA`), integração Supabase Edge Functions (`ai-router` com fallback automático, catálogo NVIDIA 12 h, heartbeat/logs), Google Drive OAuth, modal de configurações e páginas legais em `site/`.
