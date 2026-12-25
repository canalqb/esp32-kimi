# PLANO DE IMPLEMENTAÇÃO — INTELIGÊNCIA CANALQB (ESP32)

- **Endereço ao vivo:** `https://esp32.canalqb.com.br/` (LAN: `https://192.168.0.15/`)
- **Firmware em produção:** `0.8.37` (ESP32-S3, gravado via COM3 e verificado ao vivo em 23/12/2026; WhatsApp Cloud API multiusuário por conta Google Drive pessoal em `CanalQb_AI/config/config_whatsapp.json`, ativação em Configurações > WhatsApp para qualquer usuário logado, proxy `POST /api/whatsapp`, migração `0011_whatsapp.sql` aplicada e Edge Functions `whatsapp-config` + `whatsapp-webhook` publicadas em produção e verificadas ao vivo em 23/12/2026; card fixo de AdSense no chat sem placeholder, oculto até `data-ad-status="filled"` com Ad Slot numérico configurado; logout imediato sem refresh (otimista) com `performDriveLogout`/`resetUiLoggedOut`, flag `qb_manual_logout` e epoch `driveEpoch` contra respostas antigas e OAuth silencioso; botao Configurações `#openCfgBtn` oculto sem login via CSS `body:not(.logged-in)`, classe `auth-only` e `syncAuthNav()`; gate do Google Drive simplificado com verificação automática ao abrir a página/gate, botão "Conectar Google Drive" só após ok e OAuth silencioso `prompt=none` em iframe oculto usando a sessão Google do navegador; login Google Drive com TLS de saída serializado por mutex recursivo (`sbTlsMutex`/`sbTlsActive`), `drive-oauth-start` 15 s/4 com retry extra em 5xx/vazio, retry automático no modal OAuth (`Conexão instável. Tentando novamente...`), diagnóstico `detail`/`code`/`heap`/`max_alloc` em `/api/drive` e `max_alloc` em `/api/status`; menu lateral `<aside id="side">` abaixo do `<header>` dentro do `<main>`; rodape legal com `/sobre`, `/contato`, `/privacidade`, `/cookies`, `/termos`, `/disclaimer` servidas pelo ESP32 em gzip + `robots.txt`, `sitemap.xml`, `favicon.svg` e proxy `/oauth-callback`; modal de login Google "IA no ESP32" que orquestra o popup seguro (Google bloqueia iframe via `X-Frame-Options: DENY`) e conclui por `postMessage`/`localStorage`/`BroadcastChannel`; sem polling automatico ao agente Bluetooth `127.0.0.1:8769`; timeouts ampliados 75 s/95 s; historico de mensagens com setas cima/baixo; card fixo de AdSense no chat; botoes Bluetooth/Chamados/Projetos/Rede ocultos sem login; privacidade de visitantes; nome de sessao pela IA com subsessoes; auditoria Wi-Fi com IA direta, `chatBuf` 20 KB, TLS/heap ~103 KB, SSE estavel e formato obrigatorio de documentos, Flash **~82,5%** com gzip)
- **Fontes consolidadas:** `leitura/Reorganizeioplano.txt`, `leitura/projeto-unificado-canalqb.txt`, `leitura/solucao-anexos-agente-v2.txt` e auditoria direta do código-fonte em 22/12/2026.

## Como ler

**Status**
- `[CONCLUÍDO]` — implementado e confirmado por teste de aceite / verificação ao vivo
- `[PARCIAL]` — parte entregue e verificada; faltam itens específicos
- `[VALIDAR]` — existe no código/interface; exige teste dedicado de aceite
- `[PENDENTE]` — ainda não implementado
- `[DECIDIR]` — exige escolha arquitetural ou de política antes de programar

**Prioridade:** `P0` erro ou segurança · `P1` essencial · `P2` importante · `P3` refinamento

---

## 0. Regras permanentes do projeto

- **R01 GitHub:** código, scripts, módulos, páginas, templates e documentação (`canalqb/esp32-kimi`).
- **R02 Banco de dados (Supabase `hunter`, schema `esp32`):** dados operacionais, permissões, auditoria, metadados e credenciais compartilhadas cifradas.
- **R03 Google Drive:** configurações, preferências, histórico e arquivos de cada usuário, isolados por conta/ID (nunca por nome).
- **R04 ESP32:** ponte leve (Flash já em **97,2%** — 1.934.352 B / 1.966.080 B no FW 0.8.13). Funcionalidades pesadas e páginas públicas devem ficar fora do firmware (GitHub/Cloudflare Pages/Supabase).
- **R05 Segredos:** nenhuma senha, token ou chave no repositório (validado por `ferramentas/security-check.py` e `.github/workflows/security-check.yml`).
- **R06 Permissões:** validadas no servidor (backend/Edge Functions), nunca apenas escondendo botões.
- **R07 Resiliência:** serviço indisponível não pode sobrescrever configuração válida por vazia.
- **R08 Segurança operacional:** verificar se já existe antes de criar; backup antes de migrar; nunca usar `erase_flash` sem reset intencional.
- **R09 Idioma padrão:** português brasileiro (`pt-BR`).
- **R10 Evidência:** repetição aumenta relevância, mas não transforma hipótese em fato.

---

## 1. Decisões arquiteturais (D01–D05)

| ID | Status | Resumo e evidência atual no código |
|---|---|---|
| **D01** | `[PARCIAL]` | **Varredura da rede do dispositivo visitante:** Opção A (agente local opcional) **já implementada no FW 0.8.13** com `ferramentas/network-local-agent.py` (`127.0.0.1:8775`, somente leitura, Windows/Linux/macOS, CORS allowlist + PNA + token opcional). Falta decidir se haverá detecção avançada de invasores/spoofing (N04) e autorização formal por rede. |
| **D02** | `[PARCIAL]` | **Armazenamento de credenciais:** Compartilhadas pelo admin **já implementadas no Supabase** (`esp32.portal_credentials` + AES-256-GCM com `PORTAL_CREDENTIALS_KEY` + Edge Function `portal-credentials` v5 ao vivo; o ESP32 atua apenas como proxy autenticado). Pessoais cifradas no Drive do usuário ainda pendentes (M07/A03). |
| **D03** | `[CONCLUÍDO]` | **WhatsApp:** escolhido **WhatsApp Business Platform (Cloud API da Meta)** com Supabase Edge Functions (`whatsapp-config` + `whatsapp-webhook`) e modo de resposta configurável na interface (alternar entre gatilho `"Agente"`/`"CanalQb"` ou responder qualquer mensagem do segundo número autorizado). Ver `docs/WHATSAPP.md`. |
| **D04** | `[DECIDIR]` | **Anúncios fixos (AdSense):** `ca-pub-3614622181047762` já existe em `firmware/web/agent.html` e `/ads.txt` em `firmware/src/main.cpp`. Confirmar remoção de edição pela UI e conformidade com políticas do AdSense em telas autenticadas/ferramentas. |
| **D05** | `[DECIDIR]` | **Histórico:** hoje a RAM do ESP32 mantém 6 trocas (`main.cpp`) e o Drive salva sessões via `drive-sessions`. Decidir se amplia contexto local para 10 trocas em `localStorage` mantendo a RAM do ESP32 enxuta (recomendado por conta do heap ~54 KB). |

---

## M01. Correção de erros

| ID | Prio | Status | Diagnóstico e evidência |
|---|---|---|---|
| **E01** | P0 | `[VALIDAR]` | **Auditorias de Bluetooth ("Erro: sem resposta do servidor."):** corrigido no **FW 0.8.14 ao vivo** (`firmware/web/agent.html` `inspectBtDevice` + `ai-router` streaming): prompt enxuto dedicado + `ephemeral:true`, limite de 2200 chars em `btAuditSummary(d)`, retry automático e fallback local com diagnóstico real (`rota`, `HTTP`, tempo, payload e heap). Testar com pareamento Bluetooth real para encerrar como `CONCLUÍDO`. |
| **E02** | P0 | `[CONCLUÍDO]` | **`portal-credentials` (HTTP 404):** resolvido e verificado ao vivo em 22/12/2026. Migração `0010_portal_credentials.sql` aplicada, `PORTAL_CREDENTIALS_KEY` definido, Edge Function `portal-credentials` v5 publicada (com `@reclaimprotocol/tls` para TLS autoassinado) e validada via `POST https://esp32.canalqb.com.br/api/portals` (`list`, `test` Nextcloud/OCS, `list_files` WebDAV 207, `fetch` HTTP 200). |
| **E03** | P1 | `[CONCLUÍDO]` | **Importação de planilhas de chamados (CSV, TSV, XLSX):** implementado no **FW 0.8.16** (`parseSpreadsheetRows` RFC 4180 + leitor `.xlsx` nativo via `DecompressionStream('deflate-raw')` + `DOMParser`, deduplicação, sincronização com Drive e botão Modelo CSV em `#pChamados`), validado por testes automatizados com vírgulas em endereços e zeros à esquerda. |

---

## M02. Login, OAuth e páginas públicas

| ID | Prio | Status | Evidência / Próximo passo |
|---|---|---|---|
| **L01** | P1 | `[CONCLUÍDO]` | Autorização incremental (`include_granted_scopes=true`) publicada em produção em `supabase/functions/drive-oauth-start/index.ts`. |
| **L02** | P2 | `[PENDENTE]` | Associar conta de faturamento no Google Cloud (ação manual no console GCP). |
| **L03** | P1 | `[CONCLUÍDO]` | **Páginas legais no ESP32 (FW 0.8.30):** `firmware/scripts/build_legal.py` gera `firmware/src/legal_html.h` (6 páginas autocontidas em gzip, 32.970 B, CSS inline) e o ESP32 serve em HTTPS e LAN `/sobre`, `/contato`, `/privacidade`, `/cookies`, `/termos`, `/disclaimer` (+ aliases `.html`), `/robots.txt`, `/sitemap.xml` e `/favicon.svg`; rodapé `.legalfoot` no `agent.html` com os links. `site/` (canalqb.com.br) atualizado e pronto para publicação no Blogger. |
| **L04** | P1 | `[PARCIAL]` | Links do "Sobre" e rodapé legal corrigidos (FW 0.8.30), logos `site/assets/logo-oauth-120.png` e `logo-oauth-512.png` gerados, páginas públicas em `https://esp32.canalqb.com.br/{privacidade,termos,cookies,contato,sobre,disclaimer}`. **Pendente (manual):** configurar Google Cloud Console > Google Auth Platform > Branding (Nome do app `IA no ESP32`, e-mail `qrodrigob@gmail.com`, logotipo, Página inicial `https://esp32.canalqb.com.br/`, Privacidade `/privacidade`, Termos `/termos`, domínio `canalqb.com.br` autorizado e verificado no Search Console); o nome atual `ouwaaeiqemiguqdmwnib.supabase.co` vem dessa configuração, não do código. |
| **L05** | P1 | `[CONCLUÍDO]` | Botão visível **"Sair (Google)"** (`#logoutOAuthBtn`) posicionado no rodapé lateral abaixo de `#openCfgBtn` no **FW 0.8.16**, encerrando a sessão no servidor (`disconnect`) e limpando tokens locais. |
| **L06** | P2 | `[PARCIAL]` | Nome/e-mail Google já previstos no OAuth (falta deploy de `drive-oauth-callback` com `name`/`account_name` e campo manual/opcional de telefone). |

---

## M03. Rede, IPv4/IPv6 e segurança da rede local

| ID | Prio | Status | Evidência / Próximo passo |
|---|---|---|---|
| **N01** | P1 | `[PARCIAL]` | `firmware/src/main.cpp` já possui referências parciais a IPv6; validar obtenção de IPv6 do roteador no ESP32-S3 e comparação dual-stack IPv4/IPv6 em `/api/net/context`. |
| **N02** | P1 | `[CONCLUÍDO]` | **Faixa do computador de acesso (não do ESP32):** implementado no FW 0.8.13 via `ferramentas/network-local-agent.py` + detecção `same_network === false` em `agent.html`, separando `client_devices` de `devices` (rede de casa). |
| **N03** | P1 | `[PENDENTE]` | Varredura automática nos dois tipos (IPv4 e IPv6) sem exigir confirmação extra (manter consentimento legal/autorização por rede). |
| **N04** | P2 | `[DECIDIR]` | Detecção de invasores, sniffing e spoofing (avaliar NetAlertX, arpwatch, Nmap, Scapy, Suricata, Zeek no agente local). |

---

## M04. Interface e usabilidade

| ID | Prio | Status | Evidência / Próximo passo |
|---|---|---|---|
| **U01** | P2 | `[CONCLUÍDO]` | Modal de varredura (`#pNetConsent`) ampliado em 25% (`max-width: 825px`) no **FW 0.8.16**. |
| **U02** | P2 | `[CONCLUÍDO]` | Ícone SVG vetorial de excluir aplicado na Biblioteca no **FW 0.8.16**. |
| **U03** | P2 | `[CONCLUÍDO]` | Biblioteca pré-carregada em segundo plano ao autenticar no Drive (`enterAgent`) no **FW 0.8.16**. |
| **U04** | P2 | `[CONCLUÍDO]` | Botão **"Copiar link"** adicionado ao lado de Abrir e Excluir na Biblioteca no **FW 0.8.16**. |
| **U05** | P2 | `[CONCLUÍDO]` | **Som discreto ao receber resposta:** em produção no **FW 0.8.14** (`#pSound` habilitado, `playNotifSound()` via Web Audio API, botão "Testar som", persistência em `prefs_store.h` NVS verificada em `/api/prefs`). |
| **U06** | P1 | `[CONCLUÍDO]` | **"Base de manuais (Knowledge API)"** (`pKbUrl`) restrita ao admin na UI (`.admin-only`) e validada no servidor (`kbHandleRequestJson` exige admin para URL customizada) no **FW 0.8.16**. |
| **U07** | P1 | `[CONCLUÍDO]` | Teclado no celular (`isMobileKeyboard()`): `Enter` cria nova linha sem enviar acidentalmente no **FW 0.8.16**. |
| **U08** | P2 | `[VALIDAR]` | Atalhos no computador (Enter, Shift+Enter, Esc, Ctrl+,) — validar em desktop. |
| **U09** | P2 | `[CONCLUÍDO]` | Pasta de sessões (`CanalQb_AI/sessoes/`) clicável (`changeSessionsFolder()`) com validação prévia via `setup_folder` no **FW 0.8.16**. |
| **U10** | P2 | `[CONCLUÍDO]` | Texto explícito em `#cs-dados` ("Limpar RAM agora") informando que limpa apenas as 6 trocas da RAM do ESP32 e preserva o histórico do Google Drive (**FW 0.8.16**). |

---

## M05. WhatsApp

| ID | Prio | Status | Evidência / Próximo passo |
|---|---|---|---|
| **W01–W03** | P2 | `[CONCLUÍDO]` | Publicado e verificado ao vivo em 23/12/2026 (**FW 0.8.37** + Supabase produção): migração `0011_whatsapp.sql` aplicada (3 tabelas + RLS), Edge Functions `whatsapp-config` e `whatsapp-webhook` (`--no-verify-jwt`) publicadas no projeto `hunter` (`ouwaaeiqemiguqdmwnib`) e validadas via `POST https://esp32.canalqb.com.br/api/whatsapp` (`ok: true` autenticado / `403` sem Drive) e `GET /functions/v1/whatsapp-webhook`. Cada usuário logado ativa e conecta seu próprio WhatsApp em **Configurações > WhatsApp**, salvando cifrado em `CanalQb_AI/config/config_whatsapp.json` no Google Drive pessoal (HMAC-SHA256, 9º dígito BR, modo gatilho/tudo configurável, allowlist ignorando desconhecidos, sessão no Drive pessoal). |

---

## M06. Memória persistente entre sessões

| ID | Prio | Status | Evidência / Próximo passo |
|---|---|---|---|
| **MEM1–MEM6** | P2 | `[PENDENTE]` | Estrutura persistente de memória (índice SQLite/Supabase + arquivos por usuário no Drive), captura sem duplicação, recuperação pré-resposta, controles de privacidade ("não memorize isso", sem senhas, isolamento por usuário). |

---

## M07. Portais e credenciais

| ID | Prio | Status | Evidência / Próximo passo |
|---|---|---|---|
| **Portais compartilhados (Admin)** | P1 | `[CONCLUÍDO]` | Implementado e validado ao vivo (`esp32.portal_credentials` + `esp32.portal_access_logs`, AES-256-GCM com `PORTAL_CREDENTIALS_KEY`, `portal-credentials` v5, `#cs-portais` no FW 0.8.13, portal `Almaq / TECHUB` testado em OCS/WebDAV). |
| **Credenciais pessoais** | P1 | `[PENDENTE]` | Fluxo de credenciais pessoais cifradas no Drive do usuário (com campo seguro dedicado, nunca passando em texto puro para histórico/log/modelo). |

---

## M08. MCP e Skills

| ID | Prio | Status | Evidência / Próximo passo |
|---|---|---|---|
| **MCP/Skills** | P2 | `[PARCIAL]` | **MCP ativado no FW 0.8.51:** Edge Function `mcp` (`_shared/mcp.ts`) + `ai-router` com tool calling + proxy `/api/mcp` + UI **Configurações > MCP**; config e segredos cifrados em `CanalQb_AI/config/config_mcp.json` no Drive do usuário, SSRF/HTTPS/STDIO bloqueado, OAuth stateless, ferramentas novas desligadas e com aprovação, imagens salvas em `CanalQb_AI/biblioteca/mcp/`. Validado ao vivo com o servidor público DeepWiki e testes unitários/mockados. Skills seguem em planejamento; faltam políticas administrativas (`ALL_USERS`, `SELECTED_USERS`, `PRIVATE_ADMIN`, `DISABLED_BY_ADMIN`) e testes OAuth ao vivo em provedores terceiros. Guia em `docs/MCP.md`. |

---

## M09. Voz em português brasileiro

| ID | Prio | Status | Evidência / Próximo passo |
|---|---|---|---|
| **V01–V04** | P1–P2 | `[CONCLUÍDO]` | Implementado no **FW 0.8.16** (`normalizePtBrForSpeech()` + `#pVoiceDict` em Configurações > Voz): `@CanalQb` → `Canal Quê Bê`, valores `R$` por extenso, datas, horários, porcentagens, unidades, siglas técnicas e dicionário customizável, preservando o texto original na tela. `V05` (testes adicionais de prosódia) em refinamento contínuo. |

---

## M10. Localização, fuso e horário

| ID | Prio | Status | Evidência / Próximo passo |
|---|---|---|---|
| **G01–G03** | P1–P2 | `[CONCLUÍDO]` | Implementado no **FW 0.8.16**: `getUserTimeContext()` envia data/hora local, fuso IANA (`Intl.DateTimeFormat().resolvedOptions().timeZone`) e offset UTC no prompt, e `userTimeQuickReply()` responde instantaneamente horas, data de hoje/amanhã/ontem e intervalos relativos. |

---

## M11. Arquitetura, configurações e anexos (`solucao-anexos-agente-v2.txt`)

| ID | Prio | Status | Evidência / Próximo passo |
|---|---|---|---|
| **A01** | P1 | `[CONCLUÍDO]` | Diagnóstico concluído (código em `firmware/`, `supabase/`, `ferramentas/`, `site/`; dados operacionais em Supabase schema `esp32`; dados de usuário no Drive `CanalQb_AI/`). |
| **A02–A05** | P1–P2 | `[PENDENTE]` | `CONFIGURATION_MANAGER` único, chaves individuais cifradas (`P24`: publicar endurecimento de `device-keys`/`ai-router`/`drive-oauth-*`/`device-auth`/`model-sync` com `USER_KEYS_KEY` e `DEVICE_ENROLL_CODE`), migração com backup. |
| **Anexos Ctrl+V + Menu `+`** | P1 | `[PENDENTE]` | Especificação e protótipo validado em `leitura/solucao-anexos-agente-v2.txt` (`anexos.css`, `anexos.js` — Ctrl+V global, drag-and-drop, prévia modal, captura de tela, texto longo > 4000 chars → `.txt`, menu `+` acessível, progresso + cancelamento). **Atenção:** como a flash do ESP32 está em **97,2%**, o envio de arquivos deve ir direto ao backend (Supabase/agente local) e o front deve ser servido de forma compacta ou externa (ver R04). |
| **DOC01** | P1 | `[CONCLUÍDO]` | **Formato obrigatório de criação de documentos (FW 0.8.18):** todos os documentos gerados (HTML, DOCX, MD, TXT, JSON, CSV, SVG) seguem o prompt mestre do Google Docs (`https://docs.google.com/document/u/0/d/1DpfNGU-aw27fQywc-fF_u5Y3H6_zERLaw_kD8LWie2s/mobilebasic`), com regras embutidas `DOC_FORMAT_RULES_DEFAULT` (v9.6), download/cache via `export?format=txt` e campo `#pDocFormatUrl` em **Configurações > Personalização** para atualizar o link e sincronizar as regras. **FW 0.8.79:** o `ai-router` injeta o texto integral (Google Docs -> cache `esp32.doc_format_cache` -> fallback `MASTER_RULES_9_6_TEXT`), o painel envia núcleo estruturado leve (~10,1 KB) e valida/corrige automaticamente a entrega dos 3 arquivos. |
| **DOC02** | P1 | `[CONCLUÍDO]` | **Validação e correção automática da entrega Master Rules 9.6 (FW 0.8.79):** `docExtractFiles`, `docSalvageHtml`, `docEnsureHtmlSignature`, `docNormalizeMd`, `docValidateFiles` e `docAutoFix` (até 5 tentativas, continuação de respostas parciais e correção direcionada por arquivo) garantem os 3 arquivos (`post-{slug}.html`, `post-{slug}-metadados.md`, `post-{slug}-thumbnails.json`), fragmento Blogger com 3000+ palavras, blocos 1–15, 8+ H2, 5+ FAQ, 5+ cards, Fontes e Referências com 4+ fontes reais/2+ domínios oficiais/HTTPS/datas, H1 30–60, 3 marcadores não vetados, 3+ hashtags com `#canalqb` na posição 3 e 6 formatos de thumbnail; sem busca ao vivo, declara indisponibilidade e usa `{verificar}` sem inventar dados. |
| **DOC03** | P1 | `[CONCLUÍDO]` | **Progresso em linha única e entrega de arquivos com download/preview (FW 0.8.80):** `FileProgressManager` global (estados `idle`/`starting`/`processing`/`validating`/`completed`/`failed`/`cancelled`, id único, atualização na mesma linha, sem duplicação, cancelamento com `AbortController` e histórico de metadados em `localStorage`). Durante a criação de arquivos o chat mostra apenas o processo atual em uma linha; ao concluir, o indicador é removido e os arquivos aparecem em cards `.fcard` com **Baixar** e **Preview** explícito (HTML, MD, TXT, JSON, CSV, SVG, XML, YAML e código; binários sem suporte somente download), sem `<pre>` nem iframe automático. A entrega é persistida na sessão via marcadores `[[qb_files]]`/`[[qb_validated]]` e reconstruída ao reabrir; voz/notificação usam apenas o resumo. |
| **DOC04** | P1 | `[CONCLUÍDO]` | **Orquestrador em segundo plano de documentos Master Rules 9.6 (FW 0.8.81):** Edge Function `doc-job` + tabela `esp32.doc_jobs` (migracao 0026) com acoes `start`/`status`/`continue`/`result`/`cancel`/`list`, ancora persistente (slug, H1 30-60 sem clickbait, keyword, descricao <=150, 3 marcadores, hashtags com `#canalqb` na posicao 3, 8-10 secoes, FAQ/erros e fontes HTTPS), geracao faseada (HTML 2 partes + MD + JSON), deduplicacao de continuacoes, validacao estrita de completude e reparo direcionado em ate 3 rodadas. Firmware expoe `POST /api/doc-job`; o painel acompanha o progresso em linha unica, busca o resultado em chunks e cai no fluxo classico se a funcao nao estiver disponivel. Publicacao externa opcional via GitHub Contents API ou webhook. |
| **DOC05** | P1 | `[CONCLUÍDO]` | **Auto-salvamento na Biblioteca e data/hora no nome da sessão (FW 0.8.82):** entregas com arquivos (Master Rules 9.6/`doc-job`, code fences com nome, SVG, relatórios de chamados e análises de rede) são salvas automaticamente em `CanalQb_AI/biblioteca/` (`upload_library` com `replace:true` até 7000 bytes ou `init_upload_library` + `PUT` resumable acima disso), sem reenviar histórico/compartilhado. `drive-sessions` substitui o arquivo de mesmo nome (mesmo id) com `replace:true`. Sessões criadas/renomeadas recebem prefixo `YYYY-MM-DD HH:MM - `; o nome é revisado a cada resposta (inclusive sobre renomeação manual) e sessões legadas são corrigidas; `normSessionTitle` e o slug ignoram o prefixo. |
| **UI01** | P1 | `[CONCLUÍDO]` | **Limpeza de UI e scanner unificado (FW 0.8.19):** removidos o rodapé `#meta`, o botão **+ Nova conversa** da sidebar (Chat usa `goChat()` sem nova conversa), a linha `smeta` da rede e o `× Fechar` duplicado nos modais; scanner de rede com botão único **Verificar rede** (`runFullNetworkCheck()`) que executa agente local, DLNA/LAN, rede de casa ESP32 (admin) e Camada C, alternando para **Parar**. |
| **UI02** | P1 | `[CONCLUÍDO]` | **Faixa do scanner automática pelo IP do computador (FW 0.8.20):** removidos o campo `#netSubnets`, o rótulo "Faixas / CIDR a escanear" e o hint `#netSubnetsHint`; `netClientSubnets()` detecta a faixa do computador que está acessando (agente local ao vivo → IP privado do cliente → última rede conhecida → mesma rede do ESP32 para admin) e `runBrowserLayerCScan()` não usa mais fallback fixo `192.168.0.0/24`; `netHomeSubnets()` mantém a rede de casa admin-only. |
| **UI03** | P1 | `[CONCLUÍDO]` | **Auditoria Wi-Fi com IA sem modal (FW 0.8.21):** o botão da aba Rede (`wifiBtn`) passou a executar `runWifiAuditAI()` diretamente no chat (o modal `#pWifiDiag` foi preservado, mas não é mais aberto por esse botão); o fluxo usa o agente local (`127.0.0.1:8775/wifi/scan`) e a IA em streaming para gerar Tabela 1 (todos os SSIDs) e Tabela 2 (detalhe por BSSID) com PMF/WPA3/WPS/roaming/BSS Load/Wi-Fi 6/7/OUI, além de congestionamento e recomendações defensivas; o agente local v1.1.0 lê `wlanapi.dll` + IEs 802.11 no Windows, `nmcli`/`iw` no Linux e `airport`/`system_profiler` no macOS; `chatBuf` ampliado para 20 KB. |
| **UI04** | P1 | `[CONCLUÍDO]` | **Nome de sessão pela IA no fim da resposta + subsessões (FW 0.8.22):** `sessionNamingPromptBlock()` instrui a IA a terminar cada resposta com `---` e `**Sessão:** <Título>` usando as regras de título das Master Rules 9.6 (30–60 caracteres, palavra-chave nas 4 primeiras palavras, sem clickbait/vetados); o título é extraído e mantido na última linha (mesmo após tabelas/notas), salvo em `body.title` e usado para renomear automaticamente a sessão quando a IA propõe outro título (salvo renomeação manual); sessões com o mesmo título normalizado são agrupadas em subsessões (`↳ Sub N`) sob a principal mais antiga, com persistência via `appProperties` (`parent_id`, `subsession_index`, `title_source`) no `drive-sessions`. |
| **UI05** | P1 | `[CONCLUÍDO]` | **Itens restritos ocultos sem login (FW 0.8.23):** `navChamados`, `navProj` e `navNet` (e ramificações) só são exibidos quando `drv.connected` é verdadeiro; `syncAuthNav()` é chamado por `syncDriveBanner()` e `applyAdminUi()`, fecha painel restrito aberto ao perder login e `toggleBranch`/`openChamados` têm guardas para o estado deslogado. |
| **UI06** | P1 | `[CONCLUÍDO]` | **Privacidade de visitantes sem login (FW 0.8.24):** `buildClientPrompt()` troca `TECHUB_PROMPT`/portais por `GUEST_NO_COMPANY_RULES` (sem empresas, marcas, códigos de unidades, endereços ou links internos; descrições genéricas de recursos e orientação para conectar o Google Drive); `techubQuickReply`, bloco Techub do chamado, comandos/seção de portais e card Techub ficam bloqueados/ocultos sem login; exemplos de manuais e placeholders genericados. |
| **UI07** | P1 | `[CONCLUÍDO]` | **Botao Chamados oculto sem login (FW 0.8.25):** CSS `body:not(.logged-in)` com `!important` para `#navChamados/#navProj/#navNet/#branch*`; `getCid()` em cookie host-only `qb_esp32_cid` com validação `pc-...` (ignora `qb_cid` externo como `default`, migra `pc-...` legado); `drvVerified`/`downgradeUnverifiedDrive` removem cache `qb_drive` não verificado se a checagem falhar; logout só efetiva com `ok` do servidor; banner correto para Drive conectado sem pasta. |
| **UI08** | P1 | `[CONCLUÍDO]` | **Botoes Bluetooth restritos a login (FW 0.8.26):** `Autoconectar pareados`, `Explorador GATT / Dispositivos` e `Modulos e perifericos` recebem `auth-only` (ramificacao lateral e painel `pBtAdd`) e ficam ocultos sem login; `autoConnectBt()` e `openBtExplorer()` bloqueados sem `drv.connected`. |
| **UI09** | P1 | `[CONCLUÍDO]` | **Card fixo de AdSense no chat (FW 0.8.27):** `#chatAd` apos o ultimo `.msg.bot` com texto `Aproveite esse anúncio`, card arredondado, selo `Anúncio` e opcoes `adssettings.google.com`; `<ins class="adsbygoogle" data-ad-format="auto" data-full-width-responsive="true">` quando ha Ad Slot ID, placeholder configuravel quando vazio; somente dominio publico HTTPS (nunca IP local); `add()` insere antes do card e resets chamam `syncChatAd()`. |
| **UI10** | P1 | `[CONCLUÍDO]` | **Historico de mensagens no campo do chat (FW 0.8.28):** seta para cima recupera a ultima mensagem escrita na sessao, depois a penultima, ate a primeira; seta para baixo avanca e restaura o rascunho; funciona em chat normal, sessoes abertas, projetos compartilhados, logado e deslogado; continuacao automatica nao entra no historico; rascunho multilinha protegido quando o cursor esta em linha posterior. |
| **UI11** | P1 | `[PARCIAL]` | **Timeouts de resposta ampliados (FW 0.8.29):** `callAgent`/`streamAgentToHttps` 65 s -> 75 s (95 s longa) e retry inteligente (nao repete apos timeout longo >12 s); `ai-router` local com `idleMs` 16 s/20 s -> 30 s/40 s, TTFT 20 s/24 s e 15 s/18 s, orcamento `isLong` 62 s e provedor JSON direto usando `idleMs` (deploy pendente: PAT Supabase atual retorna 401 `Invalid access token`). |
| **UI12** | P1 | `[CONCLUÍDO]` | **Layout, rodapé legal, modal OAuth e fim do poll 8769 (FW 0.8.30):** `<aside id="side">` abaixo do `<header>` dentro do `<main>` (`.shell` + `.maincol`, mobile em gaveta fixa); `.legalfoot` com 7 links; páginas legais gzip servidas pelo ESP32 + `robots.txt`/`sitemap.xml`/`favicon.svg`/`/oauth-callback`; modal `#omask` "Login Google — IA no ESP32" com status/erro, popup no gesto do usuário, link "Abrir login nesta aba" e conclusão por `postMessage`/`localStorage`/`BroadcastChannel`; sem `btCheckLocalAgent(false)` automático (0 erros `127.0.0.1:8769`). Verificado ao vivo e em Chrome headless/CDP desktop e mobile. |
| **UI13** | P1 | `[CONCLUÍDO]` | **Retry e serializacao TLS no login Google (FW 0.8.31):** `sbRequestRaw` com mutex recursivo (`sbTlsMutex`) + contador `sbTlsActive` serializa todas as chamadas TLS de saida ao Supabase (heartbeat/config pulam quando `sbTlsActive > 0`); `drive-oauth-start` 15 s/4 com retry extra (700 ms + `waitBgTls()`) em 5xx/vazio e retry 401 apos `deviceAuth(true)`; `sbFailJson` devolve `detail`/`code`/`heap`/`max_alloc` em `/api/drive` e `/api/status` expoe `max_alloc`; `startOAuth()` tenta 2 vezes em erro transitorio com status "Conexao instavel. Tentando novamente..." e cancelamento seguro. Verificado ao vivo (6/6 `start` OK LAN/publico, `check` e `chat` 200) e em Chrome headless/CDP (retry mockado, popup Google, storage, cancelamento, 0 erros 8769). |
| **UI14** | P1 | `[CONCLUÍDO]` | **Gate simplificado, verificação automática e OAuth silencioso (FW 0.8.32):** `#gs1` sem hint longo e sem botão manual; `#gAuthBtn` só aparece após `checkGate` ok; `openGate()`/`boot()` verificam automaticamente com status `Verificando conexão...`; `trySilentOAuth()` usa iframe oculto com `prompt=none` para aproveitar a sessão Google do navegador, com falha silenciosa e cooldown de 30 s; `/oauth-done` detecta iframe; `oauthComplete` ignora eventos antigos. Verificado ao vivo e em Chrome headless/CDP. |
| **UI15** | P1 | `[CONCLUÍDO]` | **Botão Configurações oculto sem login (FW 0.8.33):** `#openCfgBtn` com `auth-only` e CSS `body:not(.logged-in) #openCfgBtn{display:none!important}`; `syncAuthNav()` alterna `openCfgBtn` junto com Chamados/Projetos/Rede. Verificado ao vivo e em Chrome headless/CDP (deslogado oculto, logado visível, volta a ocultar ao deslogar). |
| **UI16** | P1 | `[CONCLUÍDO]` | **Logout imediato sem refresh (FW 0.8.34):** `performDriveLogout` sai da UI logada na hora, limpa `qb_drive`, envia disconnect com `keepalive:true` e em sucesso chama `resetUiLoggedOut` (chat greeting, sessoes/projetos/biblioteca/`qb_tree` zerados); em falha restaura o estado logado. Flag `qb_manual_logout` + epoch `driveEpoch` impedem respostas antigas e OAuth silencioso de religar. Verificado ao vivo e em Chrome headless/CDP. |
| **UI17** | P1 | `[CONCLUÍDO]` | **Card de AdSense sem placeholder (FW 0.8.35):** removido o texto `Anúncio do Google AdSense`/`Espaço reservado`/`Abrir configurações` e o CSS `.chat-ad-ph`; `chatAdConfig` só aceita Ad Slot numérico, `syncChatAd` nasce oculto e só recebe `.on` quando o `<ins>` reporta `data-ad-status="filled"` (oculta em `unfilled`/`adsFailed`); `#adBar` também exige slot numérico. Verificado ao vivo e em Chrome headless/CDP. |

---

## M12. Monetização (AdSense)

| ID | Prio | Status | Evidência / Próximo passo |
|---|---|---|---|
| **S01–S05** | P1–P3 | `[VALIDAR]` | `ca-pub-3614622181047762` presente em `agent.html` e `/ads.txt` presente em `main.cpp`; card fixo do chat (FW 0.8.27) exibe AdSense apos o ultimo `.msg.bot` somente em domínio público HTTPS, com placeholder quando o Ad Slot ID esta vazio. FW 0.8.35 removeu o placeholder do chat (card só aparece com Ad Slot numérico e `data-ad-status="filled"`); S02/S03 validados ao vivo (domínio público HTTPS e `/ads.txt` 200). Falta remover edição pela UI (S01/D04) e cobrir consentimento (S05). |

---

## M13. Preview Manager

| ID | Prio | Status | Evidência / Próximo passo |
|---|---|---|---|
| **P01–P05** | P0–P2 | `[PENDENTE]` | Integrar com `solucao-anexos-agente-v2.txt`: prévia ao colar link ou anexar arquivo (imagem, vídeo, áudio, PDF, TXT/MD, código com detecção de linguagem), proteção SSRF/isolamento HTML-SVG e limites de tamanho/tempo. |

---

## Próxima ordem de execução recomendada

1. **Etapa 1 (P0/P1 — Erros imediatos):**
   - **E01:** corrigir `"Erro: sem resposta do servidor."` nas auditorias Bluetooth (compactar payload, liberar heap / diagnosticar rota, HTTP e heap).
   - **E03:** implementar importação de planilhas de chamados (CSV/TSV/XLSX) validada no caso de teste de 7 colunas.
   - **Alerta de Flash (97,2%):** antes de adicionar novos blocos grandes em `agent.html` (como `solucao-anexos-agente-v2.txt` ou M13), definir estratégia de espaço (minificação mais forte no `build_web.py`, servir assets estáticos via GitHub/Cloudflare Pages ou particionamento).
2. **Etapa 2 (Decisões D01–D05 + Segurança P24):** confirmar D03/D04/D05 e publicar endurecimento já pronto no repositório (`device-keys`, `ai-router`, `model-sync`, `device-auth`, `drive-oauth-*`).
3. **Etapa 3 (Login e páginas L01–L06):** botão Sair (`L05`), escopo incremental (`L01`) e publicação das páginas legais de `site/` (`L03`/`L04`).
4. **Etapa 4 (Ajustes rápidos U01–U10, G01–G02, V01–V04 + Anexos v2):** correções rápidas de UX, fuso IANA, pronúncia `Canal Quê Bê` e integração de `solucao-anexos-agente-v2.txt`.
5. **Etapas 5–9:** M06 (Memória), M13 (Preview Manager), M08 (MCP/Skills reais), M03/W1–W9 (Fast Roaming / IPv6), M05 (WhatsApp), M12 (AdSense).
