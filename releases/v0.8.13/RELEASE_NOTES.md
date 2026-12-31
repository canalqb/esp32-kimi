# Firmware 0.8.13

- Data da release: 2026-12-21
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

**Estado:** **gravado no ESP32 via COM3 e verificado ao vivo** em 21-22/12/2026 (`https://esp32.canalqb.com.br/` e `192.168.0.15`, `/api/status` `fw=0.8.13`, `state=connected`, `backend=ready`). Edge Functions `drive-sessions` (v11) e `portal-credentials` (v5, com `@reclaimprotocol/tls` para TLS autoassinado) publicadas no Supabase, migracao `0010` aplicada, `PORTAL_CREDENTIALS_KEY` configurado e portal `Portal Corporativo` validado ao vivo (`list`, `test`, `list_files`, `fetch`).

### Mudancas

1. **Analisador de rede e espectro Wi-Fi no dispositivo que esta acessando**
   - Novo agente local opcional `ferramentas/network-local-agent.py` (Python 3 stdlib, somente leitura) escutando em `127.0.0.1:8775` (`ferramentas/iniciar-network-local-agent.bat`), com CORS allowlist (`https://esp32.canalqb.com.br`, `https://canalqb.com.br`, `localhost`/`127.0.0.1` e faixas privadas), `Access-Control-Allow-Private-Network` mediante preflight e token opcional (`X-Agent-Token`/`NET_AGENT_TOKEN`).
   - Endpoints: `GET /status`, `GET /network`, `GET /wifi/scan`, `GET /lan/scan`, `GET /dlna`, `POST /inspect` (restrito a IPv4 privado da sub-rede local). Suporte a Windows (`netsh wlan`, `ipconfig /all`, `arp -a`, `ping`, PowerShell `Get-NetConnectionProfile`/WinRT), Linux (`nmcli`/`iw`, `/proc/net/arp`, `ip route`) e macOS (`airport`/`system_profiler`, `route`, `ifconfig`).
   - `firmware/web/agent.html`: detecta `same_network === false` via `/api/net/context` e, quando remoto, usa o agente local para LAN/DLNA/inspect e diagnostico Wi-Fi (`/wifi/scan`, cache 60 s), nunca chamando `/api/wifi/diag` do ESP32. Os dados da rede atual ficam em `netData.client_devices`/`client_network`/`client_last_scan_at`/`client_scan_count`/`client_last_scan_new`, separados de `netData.devices` (rede de casa/ESP32). Quando `same_network === true`, o scanner do ESP32 continua valendo. A rede de casa so e escaneada por acao explicita ("Escanear rede de casa (ESP32)", com confirmacao).
   - Escopo ativo aplicado em `renderNetwork`, `renderNetCtx`, `syncScannerUi`, `netAutoSubnets`, `autoDiscover`, `runNetworkDiscovery`, `runDlnaOnly`, `inspectDevice`, `renderNetIntel`, `niApplyAudit`, `niRefreshDevice`, `niRefreshAll`, `NetIntelAPI`, aba TV/DLNA, `@mencoes` e `netCompactData` (persiste `client_*` no Drive).
   - Diagnostico Wi-Fi honesto: quando o SO bloqueia a varredura (ex.: Windows sem Localizacao/elevacao), retorna `score: null`, `wifi_available: false`, `own.measured: false`, `own.quality_label: "Nao medido"`, `wifi_error` e `wifi_hint` em vez de inventar sinal/canal.
   - `firmware/src/main.cpp` (`/api/net/context`): novos campos `scanner_source` (`esp32` ou `client-local-agent`) e `scanner_note` explicando que o scanner do ESP32 cobre apenas a rede de casa quando o acesso e remoto.

2. **Chamados: respostas com virgula ou ponto e virgula**
   - `ticketMissingPrompt()` e `TICKET_PROMPT` agora pedem todas as respostas faltantes de uma vez, na ordem, separadas por **virgula (,)** ou **ponto e virgula (;)** (ou no formato `Campo: valor`), com exemplo `resposta 1, resposta 2; resposta 3`.
   - `ticketSplitLabeledSeg()` aceita varios pares `Campo: valor` na mesma linha separados por `,`, `;` ou `|`; `ticketApplyText()` aceita respostas posicionais separadas por `,`, `;` ou linha (inclusive apos campos ja extraidos), mantendo o formato `Campo: valor`.

3. **Aviso COOP no OAuth do Google Drive**
   - Removido o polling de `oauthWin.closed` apos navegar para dominio externo (`oauthNavigated`, `oauthTimeout` de fallback de 5 min, helpers `oauthPopupAlive()`/`oauthClosePopup()`), eliminando o aviso `Cross-Origin-Opener-Policy policy would block the window.closed call`. O retorno continua por `postMessage` da pagina `/oauth-done` com validacao de origem.

4. **Compactacao segura no build (espaco em flash)**
   - `firmware/scripts/build_web.py` passa a remover a indentacao inicial das linhas fora de `<pre>`/`<textarea>` ao gerar `agent_html.h` (o HTML embutido caiu de 585.017 para 552.430 bytes, -32.587 bytes), mantendo `agent.html` legivel e o JS validado por `node --check`.
   - Sem isso o `firmware.bin` (1.966.944 B) excederia a particao app0 do `min_spiffs.csv` (1.966.080 B) em 864 B; com a compactacao ficou em 1.934.352 B (Flash 97,2%).

### Testes

- `python -m py_compile ferramentas/network-local-agent.py`: OK.
- Agente local em `127.0.0.1:8775` (12/12 PASS): `/status` 0,03 s; `/network` 0,91 s (`192.168.0.2`, gw `192.168.0.1`, DNS `1.1.1.1`, MAC `E8:BF:E1:88:C7:50`, interface Wi-Fi); `/wifi/scan` 0,38 s (`wifi_available=false`, `wifi_connected=true`, `score=null`, `own.measured=false`); `/lan/scan` 2,76 s (8 dispositivos); `/dlna` 2,27 s; `/inspect 192.168.0.15` 1,04 s (Espressif, MAC `64:E8:33:72:6D:C0`); `/inspect 8.8.8.8` rejeitado; `OPTIONS` 204 com CORS/PNA permitidos; `Origin: https://evil.example` 403; `analyze_wifi` bloqueado/sem Wi-Fi/medido (score 88, 2,4+5 GHz, canal recomendado 1, canal 5 GHz 36).
- `python firmware/scripts/build_web.py`: OK (`setup_html.h` 13.716 B / HTML 13.469 B; `agent_html.h` 552.667 B / HTML 552.430 B; ASCII puro, JS validado).
- `test_validation.mjs`: 65/65 PASS; `test_ticket_ai_parse.js`: OK; `test_fw0813_changes.js`: OK (prompt/parser/posicional de chamados com virgula/ponto e virgula, helpers de escopo de rede, correcao COOP do OAuth, escopo no NetIntel).
- PlatformIO `SUCCESS`: RAM 34,7% (113.552/327.680 B), Flash 97,2% (1.910.760/1.966.080 B), `firmware.bin` 1.934.352 B.

### Verificacao ao vivo (21-22/12/2026)

- Gravacao via COM3 com esptool 5.7.0 `--no-stub --no-compress` (sem `erase_flash`, hashes verificados).
- `GET https://esp32.canalqb.com.br/api/status`: `fw=0.8.13`, `state=connected`, `backend=ready`, `ip=192.168.0.15`, 25 modelos.
- `GET https://esp32.canalqb.com.br/api/drive`: `connected=true`, `fw=0.8.13`.
- `POST https://esp32.canalqb.com.br/api/sessions` (`list_tickets`): HTTP 200 `{"ok":true,"tickets":[]}` (`drive-sessions` v11).
- `POST https://esp32.canalqb.com.br/api/portals` (`portal-credentials` v5): `list` HTTP 200 (`Portal Corporativo`), `test` HTTP 200 (`authenticated=true`, `kind=nextcloud`, `dav_ok=true`), `list_files` HTTP 200 (`status=207`, `Tecnicos/`), `fetch` HTTP 200 (`Arquivos - PORTAL_CHAMADOS`, 42.934 B).
- Funcao temporaria `tls-probe` removida do Supabase e do repositorio.
- Observacao: chamadas HTTPS consecutivas muito rapidas pelo proxy do ESP32 podem derrubar o heap livre para ~54 KB e causar `"sem resposta do servidor"` na 4a requisicao imediata (monitorado em `docs/PLANO.md` E01).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1934352 B | `8ef3bb73dcf96116b8f5eba127ce3f57aa02fff0af0ae98a18f980e84c6b11d4` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
