# Firmware 0.8.24

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Para visitantes sem login Google Drive, o assistente deixa de mencionar empresas/marcas parceiras e dados internos (Techub, Mercado Livre, codigos de unidades, enderecos e links internos): `TECHUB_PROMPT` e a lista de portais saem do prompt, respostas rapidas deterministicas e o bloco Techub do fluxo de chamados ficam bloqueados, portais exigem login e uma regra de visitante orienta descricoes genericas de recursos.

## Mudancas

### Adicionado
- **`GUEST_NO_COMPANY_RULES` + `buildClientPrompt()`:** quando `drv.connected` e falso, `TECHUB_PROMPT` e a lista de portais cadastrados nao sao enviados a IA; no lugar entra a regra de visitante que proibe citar nomes de empresas, marcas, fabricantes, parceiros ou clientes, codigos de unidades, enderecos, links internos, roteamento de marcas e dados operacionais internos. A regra orienta descricoes genericas ("Sistema de Chamados e Integracoes: abertura guiada de chamados tecnicos, registro de ocorrencias e direcionamento para portais parceiros" e "Gestao de Unidades e Logistica: consulta a dados operacionais e enderecos de centros de distribuicao e unidades logisticas") e, se o usuario pedir dados internos, informar que e necessario conectar a conta Google Drive; excecao apenas para duvidas tecnicas de equipamento quando o proprio usuario informar marca/modelo.
- **`techubQuickReply()`:** retorna `null` sem login, bloqueando respostas deterministicas com links da Techub (webmail, ponto, portal, reembolso), roteamento Lexmark/Xerox -> TECNOSET e Zebra -> TRSERVICE e codigos/enderecos BRXSP18, BRSP33, BRSP31 e BRSP38.
- **Fluxo de chamados:** `startTicket()` so anexa o bloco "Portal Techub" quando ha login; o restante do fluxo (formulario, salvamento local/Drive) permanece igual.
- **Portais:** `runPortalCommand()` responde `Conecte a conta Google Drive para acessar os portais internos.` sem login; `showSec('portais')` redireciona para `geral` com aviso; `syncAuthNav()` alterna `body.logged-in`, limpa o cache `portals` ao deslogar e o CSS `body:not(.logged-in) .auth-only{display:none!important}` oculta o card "Portal Techub" da aba Chamados.
- **Ajuda de manuais:** `runKnowledgeCommand()` sem consulta mostra exemplos genericos (`<modelo>`) para visitantes e mantem os exemplos com marcas para usuarios logados.
- **HTML estatico:** placeholders de Configuracoes > Portais, rotulo de tipo de portal e endereco de exemplo do CSV de chamados foram genericados (sem Almaq/TECHUB/BRSP38).
- **Teste `scratch/test_guest_privacy.js` (novo):** valida prompt de visitante sem vazamentos, prompt logado com referencias internas, bloqueio de `techubQuickReply`, ajuda de manuais, `runPortalCommand`, `showSec('portais')` e `syncAuthNav` (classe `logged-in` + limpeza de `portals`).

### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.24.
- **`firmware/src/agent_html.h`:** reconstruido por `firmware/scripts/build_web.py` (HTML puro ASCII, JS validado; HTML 665.277 B, gzip 186.341 B).

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.016 B / 327.680 B), Flash **80,0%** (1.573.452 B / 1.966.080 B); `firmware.bin` **1.597.968 B**; `build_web.py`: ASCII puro + JS validado.
- Testes automatizados: `test_guest_privacy.js` (novo), `test_auth_nav.js`, `test_session_titles.js`, `test_fw_0_8_16.js`, `test_subnets.js`, `test_wifi_audit.js`, `test_wifi_agent.py`, `node --check supabase/functions/drive-sessions/index.ts` — todos OK.

### Verificacao ao vivo
- `/api/status`: `fw=0.8.24`, `heap=106.128 B` (final pos-testes `103.084 B`), `home_restricted=true` para visitante, `backend=ready`.
- HTML servido (gzip, 665.644 B): presentes `GUEST_NO_COMPANY_RULES`, prompt condicional (`TECHUB_PROMPT` so logado), `techubQuickReply` bloqueado sem login, `techubInfo` condicional, guarda de portais, `body:not(.logged-in) .auth-only` e card `auth-only`; ausentes `BRSP38 - Rua Maria Loprete, 20, Batistini`, `Almaq / TECHUB`, `Almaq/TECHUB` e `Nextcloud/TECHUB`.
- - `/api/chat` SSE (`text/event-stream`, 8 deltas, 652 chars, `done.ok=true`, provider `gemini`/`gemini-2.5-flash`) e JSON nao-stream (`ok=true`) OK; corpo grande de 16.702 B aceito (`ok=true`) e 21 KB rejeitado (`corpo invalido`); 4/4 requisicoes rapidas (stream/non-stream) OK em 4,6-5,9 s; `/api/drive check` conectado; `/api/knowledge` 6 procedimentos.
- IA com prompt de visitante (7.033 chars, sem `TECHUB_PROMPT`/portais): pergunta sobre recursos e integracoes respondeu sem nenhuma empresa/marca/unidade (`techub`, `mercado livre`, `brxsp18`, `brsp33`, `brsp31`, `brsp38`, `lexmark`, `xerox`, `zebra`, `tecnoset`, `trservice`, `claramail`, `cloudtotvs`, `portal.techub`) e com titulo de sessao; pergunta "Qual o endereco do BRSP38?" respondeu que dados internos exigem conectar a conta Google Drive, sem endereco/empresa.
- IA com prompt logado (7.253 chars, com `TECHUB_PROMPT`): pergunta do webmail da Techub retornou `https://webmail.claramail.com.br/`.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1597968 B | `c81068ee07d528e56cb8f17e18b8c6fbdc1716875c6b384ee9212c862a86b524` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
