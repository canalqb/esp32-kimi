# Firmware 0.8.28

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Adiciona historico de mensagens do usuario no campo do chat: ao pressionar **Seta para cima** no campo de texto, o campo recupera a ultima mensagem enviada na sessao atual, depois a penultima, e assim por diante ate a primeira mensagem escrita pelo usuario; **Seta para baixo** avanca no historico e restaura o rascunho que estava sendo digitado. Funciona no chat normal, em sessoes abertas, em projetos compartilhados, com login ou deslogado (visitante), sem capturar mensagens geradas automaticamente (continuacao longa) e sem atrapalhar a edicao de rascunhos multilinha quando o cursor esta em uma linha posterior.

## Mudancas

### Adicionado
- **Historico do campo do chat:** estado `chatHist`, `chatHistIdx` e `chatHistDraft` com os helpers `chatHistReset(list)`, `chatHistPush(text)`, `chatHistCancel()`, `chatHistSetValue(q,val)`, `chatHistKeyUp(q,e)` e `chatHistKeyDown(q,e)`.
- **Navegacao com setas:** `keydown` no campo `#q` intercepta `ArrowUp`/`Up` e `ArrowDown`/`Down` (sem Shift/Ctrl/Meta/Alt e sem selecao de texto) para percorrer o historico; no item mais antigo a seta para cima permanece nele; ao passar do mais recente com seta para baixo, o rascunho anterior e restaurado. O cursor vai para o fim do texto recuperado e o menu `@` e atualizado.
- **Edicao e rascunhos multilinha:** editar o texto recuperado (evento `input` ou mudanca programatica) cancela a navegacao e preserva o novo texto; em rascunho multilinha, a seta para cima so recupera o historico quando o cursor esta na primeira linha, e a seta para baixo so avanca quando o cursor esta no fim do texto (ou o item recuperado nao foi editado).
- **Registro das mensagens enviadas:** `send(ev,opts)` registra o texto enviado em `chatHist` (exceto quando `opts.noHist`); a continuacao automatica `continueLongReply()` usa `{noHist:true}` para nao poluir o historico; `pickAtHost()` cancela a navegacao ao inserir um `@host`.
- **Contextos cobertos:** `openSession(sid)` reconstroi o historico com as mensagens `role==='user'` da sessao carregada; `newChat()`, `startAuditSession()` e `openSharedProject(p)` limpam o historico; `renderSharedMsg(m)` registra apenas as mensagens do proprio usuario em projetos compartilhados (sem o prefixo `**Voce (email)**`); no modo visitante/deslogado o historico fica em memoria na conversa atual.
- **Teste `scratch/test_chat_history.js`:** cobre ausencia de historico, subida/descida com restauracao de rascunho, edicao que cancela navegacao, mensagem multilinha, protecao de rascunho multilinha, modificadores/selecao, envio como visitante, `noHist`, reconstrucao em `openSession`, limpeza em `newChat`/`startAuditSession`, projeto compartilhado (somente proprias mensagens, sem prefixo) e `openSharedProject`.

### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.28.
- **`firmware/src/agent_html.h`:** reconstruido por `firmware/scripts/build_web.py` (HTML puro ASCII, JS validado; HTML 676.132 B, gzip 189.199 B).
- **`scratch/test_wifi_audit.js`:** verificacao de versao atualizada para 0.8.28.

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.016 B / 327.680 B), Flash **80,2%** (1.576.316 B / 1.966.080 B); `firmware.bin` **1.600.832 B**; `build_web.py`: ASCII puro + JS validado.
- Testes automatizados: `test_chat_history.js`, `test_chat_ad.js`, `test_nav_hidden.js`, `test_auth_nav.js`, `test_guest_privacy.js`, `test_session_titles.js`, `test_wifi_audit.js` — todos OK.

### Verificacao ao vivo
- `/api/status`: `fw=0.8.28`, `heap=106.648 B` (final pos-testes `103.908 B`), `home_restricted=true` para visitante, `backend=ready`.
- HTML servido (gzip, LAN 676.132 B / publico 676.499 B): presentes `chatHist`, `chatHistReset`, `chatHistPush`, `chatHistCancel`, `chatHistSetValue`, `chatHistKeyUp`, `chatHistKeyDown`, `send(ev,opts)`, `noHist`, reconstrucao em `openSession`, `renderSharedMsg` e handler `ArrowUp`.
- - Navegador real (Chrome headless + CDP, perfil limpo, URL publica): com historico `['primeira','segunda','terceira']` e rascunho `rascunho`, `ArrowUp` recuperou `terceira` -> `segunda` -> `primeira` (e permaneceu em `primeira` ao repetir), `ArrowDown` voltou `segunda` -> `terceira` -> `rascunho`; entrada multilinha `linha1\nlinha2` foi recuperada e o `ArrowUp` seguinte foi para `antiga`; rascunho multilinha `a\nb` com cursor no fim nao foi substituido, e com cursor na primeira linha recuperou o historico; envio real de `que horas sao` via Enter (resposta rapida de visitante) registrou a mensagem e `ArrowUp` a recuperou; `openSession` com sessao simulada reconstruiu `['sessao 1','sessao 2']`; `renderSharedMsg` com usuario logado simulado registrou apenas a mensagem propria (`msg projeto`) e ignorou a de outro membro; `newChat()` limpou o historico.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1.600.832 B | `8fe96c3948a37bb8d6e460a4101c4d37fc648ccc3d081f765e49e6d1e87a0cae` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
