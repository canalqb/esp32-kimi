# Firmware 0.8.21

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Botao **Auditoria Wi-Fi com IA (todos os SSIDs)** executa a auditoria direta no chat (sem abrir modal): escaneia o Wi-Fi do computador que esta acessando via agente local (porta 8775), envia os dados reais para a IA e gera tabelas Markdown com todos os SSIDs e BSSIDs visiveis; agente local ampliado com WLAN API nativa do Windows, IEs 802.11 (PMF/WPA3/WPS/roaming/BSS Load/Wi-Fi 6/7), OUI e fallback por SO.

## Mudancas

### Adicionado
- **Auditoria Wi-Fi com IA direta no chat (sem modal):** o botao da aba Rede (`wifiBtn`, rotulo **Auditoria Wi-Fi com IA (todos os SSIDs)**) agora chama `runWifiAuditAI()` em vez de `openWifiDiag()`. O modal `#pWifiDiag` e as funcoes antigas foram preservados no codigo, mas nao sao mais abertos por esse botao.
- **Fluxo da auditoria (`agent.html`):**
  1. Verifica o agente local (`http://127.0.0.1:8775/status`); se offline, orienta a executar `ferramentas/network-local-agent.py --port 8775` ou `ferramentas/iniciar-network-local-agent.bat` e nao inventa dados.
  2. Chama `GET /wifi/scan` (timeout 30 s); se o Windows bloquear a leitura WLAN (Localizacao desativada / falta de elevacao), mostra o erro real, a dica do agente e o passo a passo do Windows, sem simular SSIDs.
  3. Monta o prompt (`buildWifiAuditPrompt`) com dados reais em formato TSV compacto (limite ~11,2 KB com corte seguro e marcadores `SSIDS_OMITIDOS_POR_LIMITE`/`BSSIDS_OMITIDOS_POR_LIMITE`) e o system prompt (`buildWifiAuditSystemPrompt`) com Master Rules 9.6 + regras de formato de documentos + duas tabelas obrigatorias.
  4. Envia para `/api/chat` em streaming (`long_task:true`, `ephemeral:true`, `max_tokens:4800`) com barra de progresso e percentual restante (`sprog`, "Faltam ~X% (Y%)").
  5. Se a IA falhar ou nao devolver tabela Markdown, anexa/exibe a tabela local (`buildWifiAuditFallbackTable`) montada com os dados reais e registra o erro.
  6. Salva o turno na sessao (`saveTurnToSession`) e guarda o ultimo diagnostico em `clientWifiDiag`/`lastWifiDiag`.
- **Tabelas geradas:** Tabela 1 (uma linha por SSID: BSSIDs, bandas, canais, largura, melhor sinal dBm/%, distancia estimada, seguranca, PMF, WPS, geracao Wi-Fi, roaming 11r/k/v, fabricante/OUI, risco) e Tabela 2 (uma linha por BSSID com cifra, AKM/PMF, WPS, 11r/k/v, Wi-Fi, taxa maxima, BSS Load, pais, observacoes), seguidas de analise de congestionamento 2,4/5/6 GHz, canais recomendados, riscos por SSID e recomendacoes defensivas.
- **Agente local (`ferramentas/network-local-agent.py` v1.1.0) — dados maximos por SSID/BSSID:**
  - **Windows:** leitura nativa via `wlanapi.dll` (`ctypes`: `WlanOpenHandle`, `WlanEnumInterfaces`, `WlanScan`, `WlanGetNetworkBssList`) com parsing completo dos Information Elements (SSID, rates, DS Channel, Country, BSS Load, HT 40 MHz, RSN com PMF MFPR/MFPC, AKM e cifras, WPA, WPS e trava, Mobility Domain 802.11r, Neighbor Report 802.11k, Extended Capabilities 802.11v, VHT 80/160, vendor WMM/Passpoint, extensoes HE 6 GHz e EHT 320 MHz/Wi-Fi 7), combinado com `netsh wlan show networks mode=bssid` (`wlanapi+netsh`).
  - **Linux:** `nmcli` (com flags WPA/RSN) e fallback/parsing de `iw dev scan` (RSN/WPA/WPS/HT/VHT/HE/EHT/BSS Load/Country/Mobility Domain/RM/Extended capabilities/WMM/rates).
  - **macOS:** `airport -s` e `system_profiler SPAirPortDataType -json` (canal/largura, sinal/ruido, pais, modo PHY).
  - **Enriquecimento comum (`analyze_wifi`):** base OUI ampliada para 230 fabricantes (`wifi_vendor_from_bssid`, opcional `oui.csv`/`manuf`/`oui.txt`), deteccao de MAC aleatorio, banda/canal/largura/frequencia (2,4/5/6 GHz), geracao Wi-Fi (Wi-Fi 4/5/6/7), PMF obrigatorio/opcional/desligado, WPA3/WPA2/WPA/OWE/Enterprise, WPS e bloqueio, roaming 11r/k/v, BSS Load, pais, Passpoint, WMM, taxa maxima, ruido/SNR, distancia estimada, carga por canal 2,4/5/6 GHz com canais PSC de 6 GHz, alertas e nota de saude.
  - **Metadados da varredura:** `wifi_scan_meta` (`tool`, `platform`, `interface`, `adapter`, `notes`, `scan_ms`, `measured_at`, `hostname`, `aps_total`, `source`).
- **Firmware (`firmware/src/main.cpp`):** `chatBuf` ampliado de 10.240 para **20.480 bytes** para aceitar o corpo JSON da auditoria (prompt ~11 KB + system_prompt com regras de formato + escapes JSON); corpos acima do limite continuam rejeitados com `corpo invalido`.

### Tecnologias pesquisadas no GitHub / referencias
- **`joshschmelzle/lswifi`** (Python + `ctypes` sobre `wlanapi.dll`): referencia para leitura nativa do Windows WLAN API com IEs, AKMs/cifras, PMF, 802.11r e Reduced Neighbor Report — abordagem adaptada em `_windows_wlanapi_scan()` e `_parse_wifi_ies()`.
- **Microsoft Learn — Native Wifi API** (`WlanGetNetworkBssList`, `WLAN_BSS_ENTRY`, `DOT11_SSID`): estruturas e offsets usados no binding `ctypes`.
- **NetworkManager (`nmcli`) e `iw`** (Linux wireless): campos `WPA-FLAGS`/`RSN-FLAGS` e blocos de `iw dev scan`.
- **Apple `airport` / `system_profiler SPAirPortDataType`** (macOS): formato de canal/largura e sinal/ruido.
- **IEEE 802.11 / Wi-Fi Alliance:** formatos dos IEs (RSN 48, WPS 221, HT 45/61, VHT 191/192, HE 35/36, EHT 106/108, BSS Load 11, Country 7, MDIE 54, RM 70, ExtCap 127) e canais PSC de 6 GHz.

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.016 B), Flash **79,8%** (1.568.860 B); `firmware.bin` **1.593.376 B**; `build_web.py` ASCII puro + JS validado (HTML 649.270 B, gzip 181.751 B).

### Verificacao ao vivo
- `/api/status`: `fw=0.8.21`, `heap=106.124 B` (final pos-testes `104.116 B`), `home_restricted=true` para visitante, `backend=ready`.
- HTML servido (gzip, 649.637 B): presentes `wifiBtn.onclick=runWifiAuditAI`, `runWifiAuditAI()`, `buildWifiAuditPrompt`, `buildWifiAuditFallbackTable`, `buildWifiAuditSystemPrompt`, `long_task:true,ephemeral:true` e `id="pWifiDiag"`; ausentes `wifiBtn.onclick=openWifiDiag` e o rotulo antigo `Diagnostico Wi-Fi (potencia / canal / WPA3)`.
- SSE `text/event-stream` com 8 deltas + `done.ok=true` (672 chars, Gemini 2.5 Flash); JSON nao-stream OK; corpo grande de **15.222 B** aceito (`ok=true`, reply `OK`) e corpo de **21.000 B** rejeitado com `corpo invalido` (limite `chatBuf[20480]`); 4/4 requisicoes rapidas alternadas OK; `/api/drive` check OK (`connected=true`); `/api/knowledge` OK (busca Lexmark 230.03 retornou 6 procedimentos).

### Testes automatizados
- `build_web.py`: ASCII puro e JS validado.
- `test_fw_0_8_16.js`, `test_subnets.js`: OK.
- `test_wifi_audit.js` (novo): prompt/system prompt, corte por limite, tabela local, fluxo offline/erro/sucesso/falha da IA/sem tabela/vazio/busy e garantia de que `openWifiDiag`/modal nunca sao chamados — OK.
- `test_wifi_agent.py` (novo): 230 OUIs sem duplicatas, banda/canal/frequencia, parser `netsh`, IEs sinteticos (RSN/WPA/WPS/HT/VHT/HE/EHT/BSS Load/Country/11r/k/v/WMM/Passpoint), parser `iw`, helpers macOS, `analyze_wifi` sintetico (2,4/5/6 GHz, oculta, WPS, PMF, roaming, MAC aleatorio), `_windows_wlanapi_scan()` e `scan_wifi_payload()` — OK.
- Agente local ao vivo (`127.0.0.1:8775`): `/status` `ok=true`, `version=1.1.0`, `wifi_tool=wlanapi+netsh`; `/wifi/scan` retornou JSON completo com `wifi_error`/`wifi_hint` neste PC (Windows bloqueou leitura WLAN por Localizacao desativada), sem inventar redes.

## Arquivos

| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1593376 B | `20b80765a057e2e66a6d480fa2256a41a5965ce743ccfc81854a0e7f7c0c4fd7` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
