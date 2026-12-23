# Firmware 0.8.22

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Cada resposta da IA no chat passa a terminar com o nome da sessao gerado pela propria IA (`**Sessao:** <Titulo>`), seguindo as regras de titulo das Master Rules 9.6 (30-60 caracteres, palavra-chave nas primeiras palavras, sem clickbait/vetados); sessoes com o mesmo titulo normalizado viram subsessoes dentro da sessao principal (mais antiga), com agrupamento no frontend e persistencia via `appProperties` do Google Drive no backend `drive-sessions`.

## Mudancas

### Adicionado
- **Nome da sessao gerado pela IA no fim de cada resposta (`agent.html`):**
  - `sessionNamingPromptBlock()` e anexado ao final de `buildClientPrompt()`, `buildWifiAuditSystemPrompt()` e do system prompt de Bluetooth; o bloco instrui a IA a terminar a resposta com `---` e `**Sessao:** <Titulo>` usando as regras de titulo das Master Rules 9.6 (30 a 60 caracteres, palavra-chave nas 4 primeiras palavras, sem clickbait e sem palavras vetadas: Tutorial, Passo a Passo, Guia, Como Fazer, Dicas, Novidades, Completo, Iniciante, Blog, Post), reaproveitando o titulo atual quando a sessao ja existe ou propondo um novo quando o assunto muda.
  - `sessionTitleRulesFromPrompt()` extrai as regras de titulo do digest do documento de formato configurado (com fallback `SESSION_TITLE_RULES_DEFAULT`); `docFormatDigestFromText()` e `docFormatRulesForPrompt()` ganharam uma segunda passada que inclui as linhas de titulo (inclusive a linha de vetados) e o limite do digest subiu de 2300 para 2900 caracteres.
  - `splitSessionTitle()`, `withSessionTitleAtEnd()`, `extractSessionTitleFromReply()`, `cleanSessionTitle()`, `normSessionTitle()`, `fallbackSessionTitle()`: extraem o marcador do fim da resposta (ultimas 4 linhas nao vazias, removendo tambem o `---` anterior), garantem que o marcador fique sempre na ultima linha (inclusive apos tabelas de fallback, graficos, notas de validacao e respostas rapidas) e normalizam titulos (minusculas, sem acentos, `-`/`_` removidos antes de virar espaco: "Wi-Fi" == "WiFi").
  - `fitSystemPromptForPayload()` e `MAX_SYS=Math.max(6500,Math.min(10000,19800-JSON.stringify(text).length))` ajustam o system prompt ao corpo JSON aceito por `chatBuf[20480]`, evitando rejeicao por tamanho.
- **Titulo automatico e renomeacao (`saveTurnToSession`, `autoRenameSessionTitle`):**
  - Nova sessao: usa o titulo gerado pela IA (`body.title`), com fallback `fallbackSessionTitle(userMsg)`.
  - Sessao existente: repete o titulo atual (`curSessTitle`) se a IA nao propuser outro; se a IA propor um titulo diferente e o usuario nao tiver renomeado manualmente (`curSessTitleManual`), a sessao e renomeada automaticamente (`title_source: 'ai'`).
  - Renomeacao manual (`renameSession`) envia `title_source: 'manual'` e marca `curSessTitleManual=true`.
- **Subsessoes para titulos duplicados:**
  - Frontend: `sessionTreeData()`/`sessionTreeRows()` + `renderSessions()` reorganizados em arvore: sessoes com o mesmo titulo normalizado (inclusive sessoes legadas sem metadados) sao agrupadas sob a mais antiga (principal), as demais aparecem indentadas com seta `\u21b3` e badge `Sub N` (CSS `.sit.sub`, `.sit .sbadge`), tanto na barra lateral quanto no modal de sessoes. Sessoes orfas (pai ausente) sao promovidas a principais.
  - Backend (`supabase/functions/drive-sessions/index.ts`): novos `cleanSessionTitle`, `normSessionTitle`, `sessionStampKey`, `sessionFilename` (`prefixo__slug[-subN].jsonl`), `findDuplicateParent` (resolve raizes, escolhe a mais antiga como principal e calcula o proximo indice de subsessao, inclusive para duplicatas legadas); `mapSessionFile`/`load`/`append`/`rename` passam a ler/gravar `parent_id`, `subsession_index` e `title_source` em `appProperties` do Drive e no meta do JSONL; `listSessions` inclui `appProperties`; `createTextFile` aceita `appProperties`; `rename` preserva parent/sub quando o titulo normalizado nao muda e recalcula colisao quando muda.
- **Testes:** `scratch/test_session_titles.js` (novo) cobre normalizacao, extracao/posicionamento do marcador, bloco de prompt, arvore/subsessoes (explicitas, legadas, orfas, aninhadas), renderizacao, fluxos `saveTurnToSession`/`renameSession`/`openSession`/`deleteSession`/`newChat`, posicao do marcador em `runWifiAuditAI`/`send()` e logica do backend (`findDuplicateParent`, `sessionFilename`, `titleFromFilename`).

### Alterado
- **`firmware/web/agent.html`:** globais `curSessParent`, `curSessSubIndex`, `curSessTitleManual`; `openSession` restaura os metadados; `deleteSession`/`newChat`/`startAuditSession`/`openSharedProject` zeram os metadados; `inspectDevice`, `analyzeWifiWithAI`, `runWifiAuditAI`, `inspectBtDevice` e respostas rapidas usam `splitSessionTitle`/`withSessionTitleAtEnd`; `send()` garante o marcador na ultima linha apos `partialNote`/`validationLine`.
- **`supabase/functions/drive-sessions/index.ts`:** suporte a subsessoes e `title_source` via `appProperties` (ver acima).
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.22.
- **`firmware/src/agent_html.h`:** reconstruido por `firmware/scripts/build_web.py` (HTML puro ASCII, JS validado).

### Observacao sobre o backend
- O deploy da funcao `drive-sessions` no Supabase **nao foi concluido** nesta sessao: o PAT disponivel em `leitura/` retornou `401 Invalid access token` (expirado/revogado). O frontend ja funciona com o backend atual (agrupamento de duplicatas legadas no cliente e titulo enviado em `body.title`); para ativar a persistencia de `parent_id`/`subsession_index`/`title_source` em `appProperties`, rode com um PAT valido:
  `python scratch/sb_cli.py functions deploy drive-sessions --project-ref ouwaaeiqemiguqdmwnib --no-verify-jwt --yes`
  ou `supabase functions deploy drive-sessions --project-ref ouwaaeiqemiguqdmwnib --no-verify-jwt`.

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.016 B / 327.680 B), Flash **80,0%** (1.572.732 B / 1.966.080 B); `firmware.bin` **1.597.248 B**; `build_web.py`: ASCII puro + JS validado (HTML 662.555 B, gzip 185.615 B).
- Testes automatizados: `test_fw_0_8_16.js`, `test_subnets.js`, `test_wifi_audit.js`, `test_session_titles.js`, `test_wifi_agent.py`, `py_compile ferramentas/network-local-agent.py`, `node --check supabase/functions/drive-sessions/index.ts` — todos OK.

### Verificacao ao vivo
- `/api/status`: `fw=0.8.22`, `heap=106.440 B` (final pos-testes `104.164 B`), `home_restricted=true` para visitante, `backend=ready`.
- HTML servido (gzip, 662.922 B): presentes `SESSION_TITLE_LINE_RE`, `splitSessionTitle`, `withSessionTitleAtEnd`, `extractSessionTitleFromReply`, `sessionNamingPromptBlock`, `sessionTreeData`, `sessionTreeRows`, `autoRenameSessionTitle`, `curSessParent`, `curSessTitleManual`, `NOME DA SESSAO`, `fitSystemPromptForPayload`, `MAX_SYS=Math.max(6500,Math.min(10000`, `className='sbadge'`, `sit.sub{`; ausentes todos os marcadores removidos em 0.8.19/0.8.20/0.8.21.
- SSE `text/event-stream` com 8 deltas + `done.ok=true` (623 chars, Gemini 2.5 Flash); JSON nao-stream OK; corpo grande de **16.702 B** aceito (`ok=true`) e corpo de **21.000 B** rejeitado com `corpo invalido`; 4/4 requisicoes rapidas alternadas OK; `/api/drive` check OK (`connected=true`); `/api/knowledge` OK (6 procedimentos).
- Teste real de nomeacao com o system prompt do cliente (7.253 chars, payload 7.834 B): a IA respondeu terminando com `**Sessao:** Protecao avancada do WPA3 em redes Wi-Fi domesticas` (titulo valido, 52 caracteres).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1597248 B | `0738984e7a9867b843038c78fbc1541fd16cdd8b56b5fbcaab2e2ec44cb33d85` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
