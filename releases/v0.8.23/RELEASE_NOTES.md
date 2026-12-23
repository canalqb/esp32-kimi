# Firmware 0.8.23

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Quando nao ha login Google Drive (`drv.connected=false`), os botoes da barra lateral **Chamados**, **Projetos** e **Rede** (e suas ramificacoes) deixam de ser exibidos; ao conectar a conta Google, eles aparecem, e ao sair/desconectar eles somem e qualquer painel restrito aberto volta ao chat.

## Mudancas

### Adicionado
- **`syncAuthNav()` em `firmware/web/agent.html`:** mostra/esconde `navChamados`, `navProj`, `navNet` e as ramificacoes `branchChamados`, `branchProj`, `branchNet` conforme `drv.connected`; se um painel restrito (`pChamados`, `pProjetos`, `pRede`) estiver aberto quando o login cai, fecha o modal e volta ao chat.
- **Estado inicial oculto:** os tres botoes agora nascem com `style="display:none"` no HTML; `syncAuthNav()` e chamado por `syncDriveBanner()` e `applyAdminUi()` (boot com cache, `checkGate`, `enterAgent`, `keepDriveAlive`, `logoutGoogleOAuth`, `disconnectDrive`), garantindo que aparecam somente com login ativo.
- **Guardas de acesso:** `toggleBranch('Chamados'|'Proj'|'Net')` retorna sem abrir a ramificacao quando nao ha login; `openChamados()` mostra o aviso `Conecte o Google Drive primeiro` e nao abre o painel. `Sessoes` e `Bluetooth` continuam inalterados.
- **Teste `scratch/test_auth_nav.js` (novo):** valida HTML inicial oculto, `syncAuthNav` logado/deslogado, fechamento de painel restrito no logout, bloqueio de `toggleBranch`/`openChamados` sem login, permissao de `Sess` e chamadas via `syncDriveBanner`/`applyAdminUi`.

### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.23.
- **`firmware/src/agent_html.h`:** reconstruido por `firmware/scripts/build_web.py` (HTML puro ASCII, JS validado; HTML 663.332 B, gzip 185.813 B).

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.016 B / 327.680 B), Flash **80,0%** (1.572.924 B / 1.966.080 B); `firmware.bin` **1.597.440 B**; `build_web.py`: ASCII puro + JS validado.
- Testes automatizados: `test_auth_nav.js` (novo), `test_session_titles.js`, `test_fw_0_8_16.js`, `test_subnets.js`, `test_wifi_audit.js`, `test_wifi_agent.py`, `node --check supabase/functions/drive-sessions/index.ts` — todos OK.

### Verificacao ao vivo
- `/api/status`: `fw=0.8.23`, `heap=105.840 B` (final pos-testes `103.832 B`), `home_restricted=true` para visitante, `backend=ready`.
- HTML servido (gzip, 663.699 B): presentes `function syncAuthNav(){`, `['navChamados','navProj','navNet'].forEach`, `['branchChamados','branchProj','branchNet'].forEach`, os tres botoes com `style="display:none"`, guardas de `toggleBranch`/`openChamados` e `syncDriveBanner` chamando `syncAuthNav()`; ausentes os marcadores removidos em versoes anteriores.
- - SSE `text/event-stream` com 8 deltas + `done.ok=true` (691 chars, Gemini 2.5 Flash); JSON nao-stream OK; corpo grande de **16.702 B** aceito (`ok=true`) e corpo de **21.000 B** rejeitado com `corpo invalido`; 4/4 requisicoes rapidas alternadas OK; `/api/drive` check OK (`connected=true`); `/api/knowledge` OK (6 procedimentos); teste real de nomeacao com o system prompt do cliente (7.253 chars, payload 7.834 B) devolveu `**Sessao:** WPA3 protege redes Wi-Fi com criptografia avancada contra ataques`.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1597440 B | `5f459d544c6bf63d31d7864a28c86c43a4889aa2c264ed132df3f0674e1806c5` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
