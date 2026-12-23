# Firmware 0.8.30

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Reorganiza o layout (menu lateral `<aside id="side">` agora fica **abaixo do `<header>` dentro do `<main>`**), adiciona **rodapé legal** com as páginas exigidas pelo AdSense e pelo Google Cloud OAuth (`/sobre`, `/contato`, `/privacidade`, `/cookies`, `/termos`, `/disclaimer`), servidas publicamente pelo próprio ESP32 com gzip, `robots.txt`, `sitemap.xml` e `favicon.svg`. O login Google passa a usar um **modal com a marca "IA no ESP32"** que orquestra a janela segura do Google (o Google bloqueia iframe com `X-Frame-Options: DENY`), mantém o modal aberto em caso de erro, mostra status e oferece "Abrir login nesta aba". O polling automático ao agente Bluetooth local `127.0.0.1:8769/status` foi removido (elimina os erros `ERR_CONNECTION_REFUSED` no console). Foi adicionada a rota `/oauth-callback` no ESP32 (proxy 302 para o callback do Supabase) para permitir, no futuro, usar `https://esp32.canalqb.com.br/oauth-callback` como redirect URI sem exibir `supabase.co` no fluxo.

## Mudancas

### Adicionado
- **Rodapé legal (AdSense / Google Cloud):** `agent.html` ganhou `.legalfoot` dentro de `.maincol` com links `/`, `/sobre`, `/contato`, `/privacidade`, `/cookies`, `/termos`, `/disclaimer` e `© 2026 CanalQb · IA no ESP32`.
- **Páginas legais no ESP32 (`firmware/scripts/build_legal.py` + `firmware/src/legal_html.h`):** gera 6 páginas autocontidas (CSS inline, gzip, canônicas em `https://esp32.canalqb.com.br/<slug>`) e os arquivos `LEGAL_ROBOTS_TXT`, `LEGAL_SITEMAP_XML` e `LEGAL_FAVICON_SVG` (gzip total 32.970 B). Rotas HTTPS e LAN: `/sobre`, `/contato`, `/privacidade`, `/cookies`, `/termos`, `/disclaimer` (+ aliases `.html`), `/robots.txt`, `/sitemap.xml`, `/favicon.svg` e `/index.html`; `max_uri_handlers` 32 → 48.
- **Proxy `/oauth-callback`:** `httpsOAuthCallbackHandler` responde `302` para `SB_FUNCTIONS_URL + "/drive-oauth-callback"` preservando a query string (preparado para `GOOGLE_REDIRECT_URI=https://esp32.canalqb.com.br/oauth-callback`).
- **Modal de login Google com marca "IA no ESP32":** `#omask` com título `Login Google — IA no ESP32`, status, aviso sobre `X-Frame-Options: DENY`, botão para reabrir o popup, botão de verificação manual, link "Abrir login nesta aba" e área de erro. `startOAuth()` abre a janela ainda no gesto do usuário com página de carregamento (`oauthWriteLoading`), navega para o Google quando `/api/drive` responde `auth_url`, mantém o modal aberto em erro, aplica timeout de 5 minutos e conclui por `postMessage`, `localStorage` (`qb_oauth_result`) e `BroadcastChannel('qb_oauth')` (compatível com COOP).
- **Página `/oauth-done` rebrandada:** "IA no ESP32 - Login Google", grava `qb_oauth_result`, publica no `BroadcastChannel`, chama `window.opener.postMessage` e detecta popup via `window.name === "canalqb_oauth"`.
- **Logos OAuth:** `site/assets/logo-oauth-120.png` e `site/assets/logo-oauth-512.png` para upload no Google Cloud Branding.
- **Testes:** `scratch/test_0_8_30.js`, `scratch/verify_live_0_8_30.py` e `scratch/cdp_ui_test_0_8_30.py`.

### Alterado
- **Layout (`agent.html`):** `<main>` contém `<header>`, depois `<div class="shell">` com `<aside class="side" id="side">` e `<div class="maincol">` (banner, área de trabalho, barra de anúncio e rodapé). No mobile (`max-width: 820px`) o menu continua como gaveta fixa (`position: fixed`, fora da tela até abrir).
- **OAuth sem fechar popup silenciosamente:** erros de `/api/drive` agora aparecem no modal e na tela de login (antes ficavam ocultos no gate); `enterAgent()` fecha o overlay.
- **Agente Bluetooth local (8769):** removidas as chamadas automáticas `btCheckLocalAgent(false)` de `openBtExplorer` e das varreduras BLE/Clássica; a verificação só ocorre por botão explícito ("Verificar agente local"), eliminando `127.0.0.1:8769/status ERR_CONNECTION_REFUSED` no console.
- **Site institucional (`site/`):** `site.config.json` preenchido (CanalQb, `qrodrigob@gmail.com`, `pub-3614622181047762`, datas); `build_site.py` corrige nome duplicado do controlador e adiciona token `localizacao`; `privacidade.html` cobre `canalqb.com.br` + `esp32.canalqb.com.br`, escopo real `https://www.googleapis.com/auth/drive`, Supabase e declaração Google API Services User Data Policy (Limited Use, PT+EN); `cookies.html`, `termos.html` e `sobre.html` atualizados.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.30. **`firmware/src/agent_html.h`:** reconstruído (HTML 683.717 B, gzip 191.105 B, ASCII puro, JS validado). **`scratch/test_wifi_audit.js`:** versão 0.8.30.

### Corrigido
- Erros `127.0.0.1:8769/status:1 Failed to load resource: net::ERR_CONNECTION_REFUSED` no boot/abertura do painel Bluetooth.
- Modal de login fechando ao abrir / erro invisível quando `/api/drive` falhava.
- Página de privacidade declarava `drive.file`, mas o OAuth solicita `auth/drive` (escopo completo do Drive) — agora declara o escopo real e a política Limited Use.

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.016 B / 327.680 B), Flash **82,3%** (1.617.876 B / 1.966.080 B); `firmware.bin` **1.642.528 B**; `build_web.py` OK (`agent_html.h` gzip 191.105 B) e `build_legal.py` OK (6 páginas, 32.970 B gzip).
- Testes Node existentes (`test_chat_history.js`, `test_chat_ad.js`, `test_nav_hidden.js`, `test_auth_nav.js`, `test_guest_privacy.js`, `test_session_titles.js`, `test_wifi_audit.js`) + `scratch/test_0_8_30.js`: OK.
- `ferramentas/security-check.py`: **0 crítico(s)**, 3 avisos conhecidos (`senha_padrao_ap` documentada e 2 `email_pessoal` no `site.config.json`).
- Verificação ao vivo (`verify_live_0_8_30.py`): `/api/status` `fw=0.8.30`, `heap=103.256 B`, `backend=ready`; HTML LAN 683.717 B / público 684.084 B (gzip) com todos os marcadores de layout, rodapé legal, modal OAuth e ausência de `btCheckLocalAgent(false)`; páginas legais `/privacidade`, `/termos`, `/cookies`, `/contato`, `/sobre`, `/disclaimer` (+ `.html`) HTTP 200 gzip; `/robots.txt`, `/sitemap.xml`, `/favicon.svg`, `/ads.txt` HTTP 200; `/oauth-callback` HTTP 302 para o callback Supabase preservando query; `/oauth-done` HTTP 200 com marcadores.
- Teste de UI em Chrome headless/CDP (`cdp_ui_test_0_8_30.py`): layout desktop (aside dentro de `<main>` e abaixo do header, topo 57 px = base do header, largura 250 px, `.shell`/`.maincol` flex, rodapé dentro de `.maincol`, links legais visíveis, sem overflow horizontal); **0 requisições a `127.0.0.1:8769` e 0 erros de console no boot**; caminho de erro do OAuth mantém o modal aberto e exibe a mensagem; início real do OAuth abre popup que navega para `accounts.google.com`, modal com status "Aguardando aprovação no Google..." e link "Abrir login nesta aba"; evento `storage` de conclusão fecha o modal e mostra o toast; layout mobile (390 px) com aside `position: fixed` fora da tela e header no topo.

## Configuracao manual no Google Cloud (Branding / tela de consentimento)

O nome exibido na tela do Google (`ouwaaeiqemiguqdmwnib.supabase.co`) vem do **Google Cloud Console → Google Auth Platform → Branding**, não do código. Configurar:

- **Nome do app:** `IA no ESP32`
- **E-mail para suporte do usuário:** `qrodrigob@gmail.com`
- **Logotipo do app:** upload de `site/assets/logo-oauth-120.png` (ou `logo-oauth-512.png`)
- **Página inicial do aplicativo:** `https://esp32.canalqb.com.br/`
- **Link da Política de Privacidade:** `https://esp32.canalqb.com.br/privacidade`
- **Link dos Termos de Serviço:** `https://esp32.canalqb.com.br/termos`
- **Domínios autorizados:** `canalqb.com.br` (e `esp32.canalqb.com.br` se houver segundo slot); verificar `canalqb.com.br` no Google Search Console.
- **Dados de contato do desenvolvedor:** `qrodrigob@gmail.com`

Observações:
- O Google bloqueia a incorporação da tela de login em iframe (`X-Frame-Options: DENY` + `Cross-Origin-Opener-Policy: same-origin`); por isso o modal orquestra a janela segura do Google em vez de embutir a página.
- O Cloudflare (Scrape Shield → Email Address Obfuscation) reescreve o e-mail nas páginas públicas para `[email protected]` via JS; usuários veem o endereço normalmente. Se a verificação do Google reclamar, desativar essa opção no painel do Cloudflare para `esp32.canalqb.com.br`/`canalqb.com.br`.
- O redirect URI atual ainda aponta para `https://ouwaaeiqemiguqdmwnib.supabase.co/functions/v1/drive-oauth-callback` (definido em `drive-oauth-start`/secret `GOOGLE_REDIRECT_URI`). Para usar `https://esp32.canalqb.com.br/oauth-callback` (rota já pronta no ESP32), é necessário adicionar esse URI nas "URIs de redirecionamento autorizadas" do cliente OAuth e definir o secret `GOOGLE_REDIRECT_URI` no Supabase; o deploy está bloqueado porque o PAT atual retorna **401 `Invalid access token`**.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1642528 B | `4038f2fe62def54c8e029aca421e8b1c1b4be23f2dd98bfb278c73ec35d5386a` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
