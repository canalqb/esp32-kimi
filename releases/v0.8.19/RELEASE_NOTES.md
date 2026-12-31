# Firmware 0.8.19

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Limpeza de UI no `agent.html` (remove rodape `#meta`, botao **+ Nova conversa** da sidebar, linha `smeta` da rede e botoes duplicados `x Fechar`) + scanner de rede com um unico botao **Verificar rede** que executa toda a verificacao (agente local, DLNA/LAN, rede de casa via ESP32 para admin e Camada C pelo navegador) e alterna para **Parar** durante a execucao

## Mudancas

### Alterado
- **Sem rodape de metadados (`#meta`):** removido `<span id="meta">` (IP/RSSI/firmware/Drive) do rodape do chat e todas as escritas em `$('meta')` (`refreshStatusLabels()` e pos-envio no chat).
- **Botao Chat nao cria nova conversa:** o item **Chat** da sidebar agora chama `goChat()`, que apenas fecha modal/sidebar e foca o campo de mensagem, preservando a conversa atual. Removido o botao **+ Nova conversa** (`.new`) da sidebar; novas conversas continuam disponiveis em **Sessoes > + Nova conversa** e **Limpar conversa atual**.
- **Sem linha de contexto `smeta` na rede:** removido o bloco `Rede atual (dispositivo): ... | Celulares: ... | agente local: ...` gerado em `renderNetwork()` e os botoes extras de `renderNetCtx()`.
- **Scanner de rede com um unico botao "Verificar rede" (`#netConsentBtn` -> `runFullNetworkCheck()`):**
  - Carrega contexto/agente local e, para usuario comum/remoto com agente online, executa DLNA + varredura da rede atual (`runNetworkDiscovery({target:'client'})`); se o agente estiver offline, segue para a Camada C pelo navegador.
  - Para administrador, executa DLNA + varredura da rede de casa pelo ESP32 (`target:'esp32'`), respeitando o isolamento admin-only.
  - Em seguida executa a sondagem Camada C pelo navegador (`runBrowserLayerCScan(true)`, sem confirmacao duplicada).
  - Durante a execucao o proprio botao vira **Parar** (`stopScanner()`), interrompendo a etapa corrente e as seguintes.
  - Removidos os botoes `netStopBtn`, `netLayerCBtn`, `netAgentBtn` e `netHomeScanBtn` (e referencias mortas no JS).
- **Fim dos `x Fechar` duplicados:** removidos os botoes de rodape `x Fechar` dos modais `#pNetConsent`, `#pNetIntel`, `#pBtExplorer` e `#pWifiDiag`; o `x` do cabecalho de cada modal permanece.

### Verificacao ao vivo
- `/api/status`: `fw=0.8.19`, `heap=116.648 B` (final pos-testes `114.896 B`), `home_restricted=true` para visitante, `backend=ready`.
- HTML servido (gzip): ausentes `id="meta"`, `class="new"`, `netStopBtn`, `netAgentBtn`, `netHomeScanBtn`, `netLayerCBtn`, `Rede atual (dispositivo):`; presentes `goChat()`, `runFullNetworkCheck()`, `id="netConsentBtn"`, `Verificar rede`; `#pNetConsent` com 1 botao no `.btnrow` e sem `x Fechar`.
- SSE `text/event-stream` com 8 deltas + `done.ok=true` (621 chars); JSON nao-stream OK; 4/4 requisicoes rapidas alternadas OK; `/api/drive` check OK (`connected=true`); `/api/knowledge` OK (proxy e busca no manual Portal de Chamados retornando `procedures`).
- Build PlatformIO: RAM **29,8%** (97.776 B), Flash **79,5%** (1.563.020 B); `build_web.py` ASCII puro + JS validado; testes unitarios `ALL UNIT TESTS PASSED!`.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1587536 B | `93878c1ddeb19a8c556d60ba9e71c30425b3cd9ac9001c6fa83e464cba1a8889` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
