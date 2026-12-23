# Firmware 0.8.27

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Insere um card fixo de anuncio do Google AdSense depois da ultima mensagem `.msg.bot` do chat, com o texto pequeno **Aproveite esse anuncio** e visual de card arredondado com selo **Anuncio** e link de opcoes de anuncio. Usa o Ad Slot ID configurado nas Configuracoes (quando vazio, mostra um card de espaco reservado orientando a configuracao), respeita a regra de exibir somente em dominio publico HTTPS (nunca em IP local) e mantem o card no fim da conversa mesmo com novas mensagens, streaming e troca de sessao.

## Mudancas

### Adicionado
- **Card fixo de AdSense no chat:** novo bloco `#chatAd` (`.chat-ad`) inserido depois da ultima mensagem `.msg.bot` em `#msgs`, com texto pequeno `Aproveite esse an\u00fancio`, card arredondado (`.chat-ad-card`), corpo `.chat-ad-body` com `<ins class="adsbygoogle" data-ad-format="auto" data-full-width-responsive="true">` quando ha Ad Slot ID, selo `An\u00fancio` (`.chat-ad-badge`) e link de opcoes de anuncio do Google (`adssettings.google.com`).
- **Funcoes de suporte:** `chatAdConfig()`, `chatAdFootHtml()`, `syncChatAd()`, `scheduleChatAdSync()`, `initChatAdObserver()`, `ensureAdSenseScript()` e `pushAdSense()`. O script do AdSense e carregado uma unica vez e cada `<ins>` recebe um unico `push({})`; `data-ad-status="unfilled"` oculta o card e falha de carregamento do script (`onerror`) tambem evita card vazio.
- **Placeholder configuravel:** sem Ad Slot ID, o card exibe `An\u00fancio do Google AdSense` com orientacao para configurar o Ad Slot ID nas Configuracoes e botao `Abrir configura\u00e7\u00f5es`.
- **Posicionamento fixo:** `add()` insere novas mensagens antes do `#chatAd` (o card permanece no fim da conversa); `newChat()`, `openSession()`, `startAuditSession()` e `openSharedProject()` chamam `syncChatAd()` apos limpar `#msgs`; um `MutationObserver` em `#msgs` cobre resets/insercoes diretas.
- **Atualizacao imediata:** `savePrefs()` chama `initAdSense()` para aplicar mudancas de AdSense sem recarregar a pagina; rotulos das Configuracoes agora mencionam o card fixo do chat.
- **Teste `scratch/test_chat_ad.js`:** valida marcadores, ordem do card apos `.msg.bot`, insercao de mensagens antes do card, placeholder, slot real, push unico, desativacao, IP local, publisher invalido, `newChat()`, reset de `innerHTML` e falha do script.

### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.27.
- **`firmware/src/agent_html.h`:** reconstruido por `firmware/scripts/build_web.py` (HTML puro ASCII, JS validado; HTML 673.613 B, gzip 188.493 B).
- **`scratch/test_wifi_audit.js`:** verificacao de versao atualizada para 0.8.27.

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.016 B / 327.680 B), Flash **80,1%** (1.575.612 B / 1.966.080 B); `firmware.bin` **1.600.128 B**; `build_web.py`: ASCII puro + JS validado.
- Testes automatizados: `test_chat_ad.js`, `test_nav_hidden.js`, `test_auth_nav.js`, `test_guest_privacy.js`, `test_session_titles.js`, `test_wifi_audit.js` — todos OK.

### Verificacao ao vivo
- `/api/status`: `fw=0.8.27`, `heap=106.636 B` (final pos-testes `105.144 B`), `home_restricted=true` para visitante, `backend=ready`.
- HTML servido (gzip, 673.980 B): presentes `chat-ad`, `syncChatAd`, `Aproveite esse an\u00fancio`, `chat-ad-badge`, `adssettings.google.com`, `initChatAdObserver` e `insertBefore(d,ad)`.
- - Navegador real (Chrome headless + CDP, perfil limpo, URL publica): `#chatAd` criado depois da mensagem `.msg.bot` inicial com `display:flex`, `border-radius:16px`, largura 460px, texto `Aproveite esse anúncio` (10.5px), selo `Anúncio` e link `https://adssettings.google.com/`; sem Ad Slot ID exibiu o placeholder `Anúncio do Google AdSense`; apos `add('bot',...)` o card permaneceu logo apos o ultimo `.msg.bot`; apos mensagem do usuario e nova resposta do bot voltou a ficar logo apos o ultimo `.msg.bot`; com slot `1234567890` inseriu `<ins class="adsbygoogle" data-ad-client="ca-pub-3614622181047762" data-ad-slot="1234567890" data-ad-format="auto" data-full-width-responsive="true">`; desativar removeu o card e reativar recriou; `newChat()` manteve o card apos o bot de saudacao; em `https://192.168.0.15` (IP local) o card nao foi exibido.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1.600.128 B | `e720f1e4fe7e4da89824e2a23db4fc3f76a4e7062e5a6c9c5b396be119a97cf0` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
