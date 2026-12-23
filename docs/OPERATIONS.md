# Manual de Operações — Inteligência CanalQb (ESP32-S3)

Guia prático de operação, gravação, monitoramento, backup e recuperação do sistema em produção.

## 1. Arquitetura em produção

| Camada | Endereço / Local | Função |
|---|---|---|
| **ESP32-S3** | `https://192.168.0.15/` (LAN) · `https://esp32.canalqb.com.br/` (Cloudflare Tunnel) | Interface web HTTPS (gzip), proxy autenticado para backend e agentes locais, scanner LAN local |
| **Supabase (`hunter`)** | Projeto `ouwaaeiqemiguqdmwnib`, schema `esp32` | Edge Functions (`ai-router`, `device-*`, `drive-*`, `portal-credentials`, `model-*`, `tts`) e PostgreSQL com RLS |
| **Google Drive** | Pasta `CanalQb_AI/` por conta Google | Configurações, sessões, chamados, projetos e biblioteca do usuário |
| **Knowledge Agent (opcional)** | `http://192.168.0.2:8772` (`ferramentas/iniciar-knowledge-agent.bat`) | Indexação e busca híbrida FTS5 nos manuais técnicos locais |
| **Network Local Agent (opcional)** | `http://127.0.0.1:8775` (`ferramentas/iniciar-network-local-agent.bat`) | Varredura LAN/DLNA, espectro Wi-Fi e auditoria Wi-Fi com IA (`/wifi/scan`) no dispositivo cliente remoto |
| **Bluetooth Local Agent (opcional)** | `http://127.0.0.1:8769` (`ferramentas/iniciar-bt-local-agent.bat`) | BLE/GATT nativo (`bleak`) e dispositivos pareados no Windows |

## 2. Procedimento de build e gravação de firmware

1. **Validar e empacotar a interface web (gzip + `node --check`):**
   ```powershell
   python firmware/scripts/build_web.py
   ```
2. **Compilar com PlatformIO:**
   ```powershell
   python -m platformio run -d firmware
   ```
3. **Gerar artefatos da release (`releases/vX.Y.Z/`):**
   ```powershell
   python ferramentas/novo-release-firmware.py 0.8.14
   ```
4. **Gravar via USB/COM3 (sem apagar NVS/Wi-Fi):**
   ```powershell
   python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress `
     0x0 releases\v0.8.14\bootloader.bin `
     0x8000 releases\v0.8.14\partitions.bin `
     0x10000 releases\v0.8.14\firmware.bin
   ```
   > **Regra obrigatória:** nunca executar `erase_flash`, salvo reset de fábrica intencional (apaga Wi-Fi e `dev_cfg` na NVS).
5. **Alternativa: atualização OTA verificada por HTTPS:**
   - Em **Configurações > Rede, diagnóstico e sobre** (somente administrador), cole o hash de `releases/vX.Y.Z/SHA256SUMS.txt` (opcional, recomendado), informe a versão e selecione `firmware.bin`.
   - O navegador verifica magic `0xE9` e SHA-256 antes do envio; o ESP32 valida novamente o SHA-256 em streaming e aborta automaticamente sem reiniciar se houver divergência.

## 3. Verificação pós-deploy (smoke test)

```powershell
# 1. Status do firmware, Wi-Fi, heap e modelos
Invoke-RestMethod https://esp32.canalqb.com.br/api/status | ConvertTo-Json -Compress

# 2. Conexão Google Drive
Invoke-RestMethod https://esp32.canalqb.com.br/api/drive | ConvertTo-Json -Compress

# 3. Portais cifrados (portal-credentials)
Invoke-RestMethod -Method Post -Uri https://esp32.canalqb.com.br/api/portals `
  -ContentType 'application/json' -Body '{"action":"list","client_id":"default"}' | ConvertTo-Json -Compress

# 4. Sessões / Chamados (drive-sessions)
Invoke-RestMethod -Method Post -Uri https://esp32.canalqb.com.br/api/sessions `
  -ContentType 'application/json' -Body '{"action":"list_tickets","client_id":"default"}' | ConvertTo-Json -Compress
```

## 4. Segurança e checagem antes de commit

Sempre executar antes de `git commit` / `git push`:
```powershell
python ferramentas/security-check.py
```
- Nenhum segredo (`.env`, `leitura/secrets.local.txt`, `leitura/dados_faltantes.txt`, chaves SSH/certificados) pode entrar no Git.
- Segredos de produção residem exclusivamente em **Supabase Edge Function Secrets** (`PORTAL_CREDENTIALS_KEY`, `DRIVE_TOKEN_KEY`, `USER_KEYS_KEY`, chaves de provedores IA e OAuth Google).

## 5. Diagnóstico rápido de incidentes

- **HTTP 502 Bad Gateway em `esp32.canalqb.com.br`:** verificar se o ESP32 responde em `https://192.168.0.15/api/status` e se o serviço `cloudflared` está ativo. Se a placa estiver em loop de boot, regravar via COM3 com `--no-stub --no-compress` e reset físico (`EN/RST`).
- **`Erro: sem resposta do servidor.` em chamadas consecutivas:** a partir do **FW 0.8.16**, a validação prévia em manuais locais e CanalQb é **condicional e cacheada** (executada apenas em perguntas técnicas/manuais ou pesquisas explícitas no CanalQb, controlada também por `#pPreValidate` em *Configurações > Personalização*), eliminando a sobrecarga de rede/heap em conversas gerais e geração de posts extensos. No **FW 0.8.18**, o TLS de fundo (`sendHeartbeat`/config) foi serializado com o `httpd` (`bgTlsBusy`/`waitBgTls`), as respostas HTTPS passaram a enviar `Connection: close` (impede conexões keep-alive do Cloudflare de prenderem TLS/heap no ESP32) e o buffer de sessões virou dinâmico, elevando o heap livre de boot para ~116 KB. Em rajadas intensas, monitorar `heap` em `/api/status`. No **FW 0.8.29**, o timeout normal do ESP32 para o `ai-router` subiu de 65 s para 75 s (95 s em tarefas longas) e o retry deixou de repetir apos timeout longo (>12 s), evitando dobrar a espera; no `ai-router` local, o idle timeout subiu de 16 s/20 s para 30 s/40 s (TTFT 20 s/24 s, orcamento `isLong` 62 s), alteracao que aguarda deploy com PAT valido do Supabase (o atual retorna 401 `Invalid access token`).
- **Isolamento da rede de casa (admin-only, FW 0.8.16+):** `/api/status`, `/api/net/context`, `/api/net/discover`, `/api/net/dlna`, `/api/net/inspect`, `/api/wifi/diag` e `/api/wifi/roaming/*` exigem sessão Google do administrador (`admin_email` do dispositivo, validada no servidor com cache de 8 slots). Usuários não-admin veem somente a rede do próprio dispositivo visitante via `ferramentas/network-local-agent.py` (`127.0.0.1:8775`) ou sondagem Camada C.
- **Scanner de rede com botão único (FW 0.8.19+):** o modal *Scanner da rede* (`#pNetConsent`) tem apenas o botão **Verificar rede** (`runFullNetworkCheck()`), que executa em sequência: contexto/agente local, DLNA + varredura da rede atual (agente local), rede de casa via ESP32 (somente admin) e sondagem Camada C pelo navegador; durante a execução o botão vira **Parar** (`stopScanner()`). Os botões separados antigos (Iniciar varredura, Parar, Camada C, Só DLNA, Verificar agente local, Escanear rede de casa) e o `× Fechar` duplicado no rodapé dos modais foram removidos.
- **Faixa do scanner automática (FW 0.8.20+):** o modal *Scanner da rede* não tem mais campo manual de faixas/CIDR; a faixa escaneada é a do computador que está acessando, detectada por `netClientSubnets()` (rede ao vivo do agente local na porta 8775 → IP privado do cliente em `/api/net/context` → última rede conhecida do agente → mesma rede do ESP32 para admin). Se nenhuma faixa do computador for detectada (ex.: acesso remoto sem agente local), a Camada C avisa e não usa faixa fixa. A varredura da rede de casa pelo ESP32 continua restrita ao admin (`netHomeSubnets()`).
- **Auditoria Wi-Fi com IA (FW 0.8.21+):** o botão **Auditoria Wi-Fi com IA (todos os SSIDs)** da aba Rede não abre mais o modal `#pWifiDiag`: ele executa `runWifiAuditAI()`, que consulta o agente local (`http://127.0.0.1:8775/wifi/scan`), envia os dados reais ao `/api/chat` em streaming (`long_task:true`, `ephemeral:true`, `max_tokens:4800`) e gera no chat as tabelas Markdown de todos os SSIDs (Tabela 1) e de cada BSSID (Tabela 2). Requer o agente local em execução no computador que está acessando; no Windows, ative *Localização* e, se necessário, execute como administrador. Se a IA falhar, a tabela local (`buildWifiAuditFallbackTable`) é exibida com os dados reais; se o agente estiver offline ou a leitura WLAN for bloqueada, o chat mostra o erro real e o passo a passo, sem inventar SSIDs. O `chatBuf` do firmware foi ampliado para **20 KB** (corpos acima disso retornam `corpo invalido`).
- **Nome de sessão gerado pela IA e subsessões (FW 0.8.22+):** cada resposta da IA termina com `---` e `**Sessão:** <Título>` (regras de título das Master Rules 9.6: 30–60 caracteres, palavra-chave nas 4 primeiras palavras, sem clickbait e sem palavras vetadas). O frontend extrai o título (`splitSessionTitle`) e o mantém na última linha mesmo após tabelas/notas; novas sessões usam o título da IA e sessões existentes são renomeadas automaticamente quando a IA propõe outro título (salvo renomeação manual). Sessões com o mesmo título normalizado (`normSessionTitle`: sem acentos, minúsculas, `-`/`_` ignorados) viram **subsessões** (`↳` + badge `Sub N`) dentro da sessão principal (a mais antiga), na barra lateral e no modal de sessões. O backend `drive-sessions` persiste `parent_id`, `subsession_index` e `title_source` em `appProperties` do Drive e no meta do JSONL; enquanto o deploy com essa versão não for feito, o agrupamento de duplicatas legadas ocorre no cliente. Para reimplantar: `python scratch/sb_cli.py functions deploy drive-sessions --project-ref ouwaaeiqemiguqdmwnib --no-verify-jwt --yes` (requer PAT válido do Supabase; o PAT atual retorna `401 Invalid access token`). O system prompt é ajustado ao limite de `chatBuf[20480]` por `fitSystemPromptForPayload()` e `MAX_SYS` dinâmico.
- **Itens restritos sem login (FW 0.8.23+):** os botões **Chamados**, **Projetos** e **Rede** da barra lateral (`navChamados`, `navProj`, `navNet`) e suas ramificações só aparecem quando há login Google Drive (`drv.connected`). `syncAuthNav()` é chamado por `syncDriveBanner()` e `applyAdminUi()`; ao sair/desconectar, os itens somem e um painel restrito aberto (`pChamados`, `pProjetos`, `pRede`) é fechado. `toggleBranch` e `openChamados` também recusam a ação sem login (`Conecte o Google Drive primeiro`).
- **Visitantes sem login e dados internos (FW 0.8.24+):** quando não há login Google Drive (`drv.connected=false`), o `buildClientPrompt()` não envia `TECHUB_PROMPT` nem a lista de portais; em vez disso envia `GUEST_NO_COMPANY_RULES`, que proíbe citar empresas, marcas, fabricantes, parceiros ou clientes (Techub, Mercado Livre, Lexmark, Xerox, Zebra etc.), códigos de unidades (BRXSP18/BRSP33/BRSP31/BRSP38), endereços, links internos e roteamento, orientando descrições genéricas e a conectar a conta Google Drive. Também ficam bloqueados/ocultos sem login: `techubQuickReply()`, o bloco Portal Techub do `startTicket()`, `runPortalCommand()` (incluindo `/portal`), a seção Configurações > Portais e o card Techub da aba Chamados (`.auth-only`). Com login, o comportamento anterior permanece. Observação: como o HTML é estático servido pelo ESP32, as strings internas continuam existindo no arquivo-fonte público; o bloqueio vale para prompts, respostas rápidas e UI.
- **Botao Chamados sem login (FW 0.8.25+):** além de `syncAuthNav()` (que alterna `body.logged-in` e `display` inline), o CSS `body:not(.logged-in) #navChamados, #navProj, #navNet, #branchChamados, #branchProj, #branchNet{display:none!important}` garante que os itens restritos não apareçam sem login. A identidade do computador usa o cookie host-only `qb_esp32_cid` + `localStorage` e só aceita `pc-...` (`cidValid`), ignorando `qb_cid` externo (ex.: `default`) e migrando `qb_cid=pc-...` válido. `drvVerified`/`downgradeUnverifiedDrive` descartam `qb_drive` restaurado do cache quando `checkGate`/`keepDriveAlive` falha (com retry em 12 s); `logoutGoogleOAuth()`/`disconnectDrive()` só limpam o estado local após `ok` do servidor.
- **Botoes Bluetooth sem login (FW 0.8.26+):** `Autoconectar pareados`, `Explorador GATT / Dispositivos` e `Modulos e perifericos` usam a classe `auth-only` (ocultos por `body:not(.logged-in) .auth-only{display:none!important}`) tanto na ramificacao lateral (`renderBluetooth`) quanto no painel `pBtAdd`; `autoConnectBt()` e `openBtExplorer()` respondem `Conecte o Google Drive primeiro` sem login. `Discovery Bluetooth` e `+ Parear manual` continuam disponiveis a visitantes.
- **Card fixo de AdSense no chat (FW 0.8.27+):** o `#chatAd` fica sempre no fim de `#msgs`, apos a ultima mensagem `.msg.bot`; `add()` insere novas mensagens antes dele e `syncChatAd()` recria o card apos `newChat()`, `openSession()`, `startAuditSession()`, `openSharedProject()` ou mudanca de config em `savePrefs()`. Usa `pAdsPub`/`pAdsSlot` (o mesmo Ad Slot ID do rodape); sem slot mostra um card de espaco reservado com botao para Configuracoes. So aparece em dominio publico HTTPS (`isPublicInternet()`), nunca em IP local, e oculta o card se `data-ad-status="unfilled"` ou se o script do AdSense falhar.
- **Historico do campo do chat (FW 0.8.28+):** no `#q`, `ArrowUp` recupera a ultima mensagem enviada na sessao atual e segue para as anteriores ate a primeira; `ArrowDown` avanca e restaura o rascunho. O historico e reconstruido em `openSession()` com as mensagens `role==='user'` da sessao, recebe apenas as mensagens proprias em `renderSharedMsg()` (projetos compartilhados) e e limpo em `newChat()`, `startAuditSession()` e `openSharedProject()`. `send(ev,opts)` registra o texto enviado; `continueLongReply()` usa `{noHist:true}` e `pickAtHost()` chama `chatHistCancel()`. Em rascunho multilinha, a seta para cima so recupera historico quando o cursor esta na primeira linha (ou o item recuperado esta sem edicao), preservando a edicao normal do texto. Visitantes deslogados tem historico em memoria apenas na conversa atual.
- **Manuais técnicos (`Knowledge Agent`, porta 8772):** para indexar novos PDFs colocados em `manuais/` (como `Manual para abertura de chamados colaboradoes Techub.pdf`), basta manter `ferramentas/iniciar-knowledge-agent.bat` em execução (`--watch-interval 30` reindexa automaticamente) ou rodar `python ferramentas/knowledge-agent.py --index`.
- **Google Drive desconectado após ~7 dias:** comportamento esperado enquanto o app OAuth do Google Cloud estiver em modo *Testing*; reconectar pela interface ou publicar o app OAuth em produção.
- **Wi-Fi Fast Scan bloqueado no Windows 11:** ativar *Configurações > Privacidade e segurança > Localização* (permitir aplicativos da área de trabalho) e executar `ferramentas/iniciar-network-local-agent.bat`.
- **Layout, rodape legal e paginas publicas (FW 0.8.30+):** o `<aside id="side">` fica abaixo do `<header>` dentro do `<main>` (`.shell` + `.maincol`; no mobile `max-width: 820px` vira gaveta fixa). O rodape `.legalfoot` traz `/`, `/sobre`, `/contato`, `/privacidade`, `/cookies`, `/termos` e `/disclaimer`. As paginas sao geradas por `firmware/scripts/build_legal.py` em `firmware/src/legal_html.h` (gzip) e servidas pelo ESP32 em HTTPS e LAN, junto com `/robots.txt`, `/sitemap.xml` e `/favicon.svg`. Para alterar textos legais: editar `site/pages/*.html`, rodar `python site/build_site.py --blogger` e `python firmware/scripts/build_legal.py`, depois rebuild/gravacao.
- **Login Google em modal (FW 0.8.30+):** o Google bloqueia a tela de login em iframe (`X-Frame-Options: DENY` + `Cross-Origin-Opener-Policy: same-origin`); o modal `#omask` ("Login Google — IA no ESP32") abre o popup seguro ainda no gesto do usuario com pagina de carregamento, exibe status/erro, mantem o modal aberto em falha, oferece "Abrir login nesta aba" e conclui por `postMessage`, `localStorage` (`qb_oauth_result`) e `BroadcastChannel('qb_oauth')` (compativel com COOP). Erros de `/api/drive` agora aparecem no modal e no gate.
- **Nome "IA no ESP32" na tela do Google:** vem do Google Cloud Console > Google Auth Platform > Branding, nao do codigo. Configurar Nome do app `IA no ESP32`, e-mail de suporte `qrodrigob@gmail.com`, logotipo `site/assets/logo-oauth-120.png` (ou `logo-oauth-512.png`), Pagina inicial `https://esp32.canalqb.com.br/`, Politica de Privacidade `https://esp32.canalqb.com.br/privacidade`, Termos de Servico `https://esp32.canalqb.com.br/termos`, dominio autorizado `canalqb.com.br` verificado no Google Search Console e contato do desenvolvedor `qrodrigob@gmail.com`. O Cloudflare (Scrape Shield > Email Address Obfuscation) reescreve o e-mail nas paginas publicas via JS (`[email protected]`); desativar essa opcao se a verificacao do Google exigir o e-mail literal no HTML.
- **Redirect URI proprio (`/oauth-callback`):** o ESP32 responde `302` de `https://esp32.canalqb.com.br/oauth-callback` para `SB_FUNCTIONS_URL + "/drive-oauth-callback"` preservando a query. Para o Google redirecionar para o dominio proprio (sem exibir `supabase.co`), adicionar `https://esp32.canalqb.com.br/oauth-callback` nas URIs de redirecionamento autorizadas do cliente OAuth e definir o secret `GOOGLE_REDIRECT_URI` no Supabase; o deploy esta pendente porque o PAT atual retorna 401 `Invalid access token`.
- **Erros `127.0.0.1:8769/status ERR_CONNECTION_REFUSED` (FW 0.8.30+):** o polling automatico ao agente Bluetooth local foi removido de `openBtExplorer` e das varreduras BLE/Classica; a verificacao so acontece pelo botao explicito "Verificar agente local".
- **Falha transitoria "sem resposta do servidor" no login Google (FW 0.8.31+):** todas as chamadas TLS de saida ao Supabase passam por `sbRequestRaw`, protegido pelo mutex recursivo `sbTlsMutex` (30 s de espera; `detail=tls_ocupado`, `code=-100`) e pelo contador `sbTlsActive`; heartbeat e refresh de config sao pulados enquanto ha TLS ativo. O `POST /api/drive` `action=start` usa `15 s / 4` tentativas, faz retry extra apos 700 ms + `waitBgTls()` quando `code>=500` ou resposta vazia e repete apos `deviceAuth(true)` em 401. O modal OAuth tenta novamente uma vez em erro transitorio (mostra "Conexao instavel. Tentando novamente...") e respeita cancelamento sem prender `oauthBusy`.
- **Diagnostico de falhas de OAuth/TLS:** respostas de erro de `/api/drive` trazem `detail` (`begin`, `http`, `auth_renovar`, `tls_ocupado`), `code`, `heap` e `max_alloc`; `/api/status` agora expoe `max_alloc` (`ESP.getMaxAllocHeap()`). Use esses campos para distinguir falta de memoria contigua de falha HTTP/TLS do Supabase. Logs de aviso tambem entram em `queueLog` ("drive-oauth-start sem resposta: ...").
- **Gate do Google Drive (FW 0.8.32+):** o passo 1 nao tem mais o texto longo nem o botao manual "Verificar conexao". `boot()` e `openGate()` chamam `checkGate()` automaticamente; enquanto verifica, o gate mostra `Verificando conexao...` (`.gmsg.chk`) e mantem `#gAuthBtn` oculto. O botao "Conectar Google Drive" so aparece quando `drvVerified && !drv.error && !gateChecking && !silentOAuthBusy`. Em falha o retry automatico ocorre a cada 12 s (`scheduleGateRetry`).
- **OAuth silencioso (FW 0.8.32+):** quando o check retorna ok e a conta ainda nao esta conectada, `trySilentOAuth()` chama `/api/drive` `start`, troca `prompt=consent` por `prompt=none` e carrega a URL em iframe oculto. Se o navegador tiver sessao Google e consentimento previo, o Google redireciona para `/oauth-done`, que notifica o pai por `localStorage`/`BroadcastChannel` e conecta sozinho; se exigir interacao, a falha e silenciosa e o botao aparece. Cooldown de 30 s em `sessionStorage` (`qb_oauth_silent_at`); `startOAuth()` cancela a tentativa silenciosa. A pagina `/oauth-done` detecta iframe (`window.self!==window.top`) e nao redireciona nem fecha a janela nesse caso.
- **Botao Configuracoes sem login (FW 0.8.33+):** `#openCfgBtn` tem a classe `auth-only` e a regra CSS `body:not(.logged-in) #openCfgBtn{display:none!important}`; `syncAuthNav()` tambem alterna `openCfgBtn` conforme `drv.connected`. Se precisar liberar para visitantes no futuro, remover o ID da regra CSS, a classe `auth-only` e a entrada na lista do `syncAuthNav()`.

## 6. Backup e recuperação

- **Formato de criação de documentos (FW 0.8.18):** todos os documentos gerados pelo agente (HTML, DOCX, MD, TXT, JSON, CSV, SVG) seguem o prompt mestre configurado. Em **Configurações > Personalização**, o campo **Formato de criação de documentos (Google Docs)** (`#pDocFormatUrl`) guarda o link (padrão `https://docs.google.com/document/u/0/d/1DpfNGU-aw27fQywc-fF_u5Y3H6_zERLaw_kD8LWie2s/mobilebasic`); o botão **Atualizar regras** baixa `export?format=txt` (CORS público), extrai versão/digest e salva o cache em `localStorage` e no Drive/NVS; **Abrir link** abre o documento. Se o Google Docs estiver indisponível, as regras embutidas (`DOC_FORMAT_RULES_DEFAULT`, v9.6) continuam valendo.
- **Backup de dados do usuário:** *Configurações > Controlar dados > Exportar JSON* + cópia automática em `Google Drive / CanalQb_AI/`.
- **Backup do firmware:** todas as versões gravadas permanecem versionadas em `releases/vX.Y.Z/` com `SHA256SUMS.txt` e `manifest.json`.
- **Rollback de firmware:** regravar a pasta `releases/vX.Y.Z/` anterior via `esptool --no-stub --no-compress` (ou via OTA com `allow_downgrade=1`).
