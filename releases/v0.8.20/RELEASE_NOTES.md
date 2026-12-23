# Firmware 0.8.20

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Scanner de rede sem campo manual de faixas/CIDR: removido o bloco "Faixas / CIDR a escanear" (e o aviso "Rede atual detectada pelo agente local no dispositivo...") e a faixa escaneada passa a ser detectada automaticamente pelo IP do computador que esta acessando, mantendo o botao unico **Verificar rede**

## Mudancas

### Alterado
- **Campo manual de faixas removido do modal do scanner (`#pNetConsent`):** removidos o `<input id="netSubnets">`, o rotulo "Faixas / CIDR a escanear (separadas por virgula, max. /22)" e o hint `#netSubnetsHint` ("Rede atual detectada pelo agente local no dispositivo. A rede de casa do ESP32 fica separada."). O modal mantem apenas o toggle **Scanner ativo**, **Profundidade**, **Plug-and-Play DLNA/UPnP**, a area de progresso e o botao unico **Verificar rede**.
- **Faixa automatica pelo IP do computador que esta acessando (`netClientSubnets()`):** a faixa usada nas varreduras da rede atual e na sondagem Camada C do navegador agora e derivada automaticamente, nesta ordem de prioridade:
  1. rede medida ao vivo pelo agente local no computador (`network-local-agent.py`, porta 8775: `subnet`/`cidr`/`local_ip`);
  2. IP do computador que esta acessando quando privado (ex.: acesso direto na LAN `https://192.168.0.15/`, via `client_subnet`/`client_ip` do `/api/net/context`);
  3. ultima rede conhecida do agente local (persistida em `client_network`);
  4. para administrador na mesma rede do ESP32, a faixa da rede de casa (equivalente a do computador).
- **Sem faixa arbitraria:** `runBrowserLayerCScan()` nao usa mais o fallback fixo `192.168.0.0/24`; se nenhuma faixa do computador for detectada, exibe mensagem clara pedindo o agente local ou acesso pela rede local.
- **Rede de casa (admin):** a varredura do ESP32 usa `netHomeSubnets()` (`esp_subnet`), mantendo o isolamento admin-only; no acesso pela mesma LAN, a faixa coincide com a do computador.
- **Textos e codigo limpos:** removida a funcao antiga `netAutoSubnets()` e todas as referencias a `#netSubnets`/`#netSubnetsHint`; o hint do agente local offline agora indica o botao **Verificar rede**; `netActiveSubnet()` usa os novos helpers.

### Verificacao ao vivo
- `/api/status`: `fw=0.8.20`, `heap=116.396 B` (final pos-testes `114.388 B`), `home_restricted=true` para visitante, `backend=ready`.
- HTML servido (gzip): ausentes `id="netSubnets"`, `netSubnetsHint`, `Faixas / CIDR`, `Rede atual detectada pelo agente local`, `netAutoSubnets`, `id="meta"`, `class="new"`, `netStopBtn`; presentes `netClientSubnets()`, `netHomeSubnets()`, `netSubnetPrefix(`, `runFullNetworkCheck()`, `Verificar rede`; `#pNetConsent` sem `<input>` e com 1 botao no `.btnrow`.
- SSE `text/event-stream` com 8 deltas + `done.ok=true` (676 chars); JSON nao-stream OK; 4/4 requisicoes rapidas alternadas OK; `/api/drive` check OK (`connected=true`); `/api/knowledge` OK (busca Lexmark 230.03 retornou 6 procedimentos).
- Testes unitarios: `test_fw_0_8_16.js` OK + novo `test_subnets.js` (7 cenarios de deteccao da faixa do computador) OK; `build_web.py` ASCII puro + JS validado.
- Build PlatformIO: RAM **29,8%** (97.776 B), Flash **79,5%** (1.562.780 B).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1587296 B | `1edc2a28c12e9ead36602681956c14d10c7d35f1a7f562237204da0282368d25` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
