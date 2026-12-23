# Firmware 0.8.25

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Endurece a ocultacao do botao **Chamados** (e de Projetos/Rede) quando o usuario nao esta logado no Google Drive: regra CSS `body:not(.logged-in)` com `!important`, identidade do computador em cookie proprio `qb_esp32_cid` sem colisao com outros apps em `*.canalqb.com.br`, descarte de cache local de Drive nao verificado quando a checagem falha, logout so efetivado apos confirmacao do servidor e texto de banner correto quando o Drive esta conectado sem pasta configurada.

## Mudancas

### Adicionado
- **CSS de reforco (`body:not(.logged-in)`):** `#navChamados`, `#navProj`, `#navNet` e as ramificacoes `#branchChamados`, `#branchProj`, `#branchNet` ficam com `display:none!important` sempre que o `body` nao tem a classe `logged-in` (definida apenas por `syncAuthNav()` quando `drv.connected` e verdadeiro).
- **Identidade do computador isolada (`getCid`/`cidValid`):** passa a usar o cookie host-only `qb_esp32_cid` + `localStorage` e so aceita valores no formato `pc-...`; valores estranhos de `qb_cid` (como `default` de outro app/site em `*.canalqb.com.br`) sao ignorados e um CID novo e gerado. Um `qb_cid` antigo valido no formato `pc-...` e migrado para manter o login existente. `ckSet` nao usa mais `Domain=.canalqb.com.br`.
- **Cache de Drive verificado (`drvVerified` + `downgradeUnverifiedDrive`):** se o boot restaurou `qb_drive` do cache e a checagem (`checkGate`/`keepDriveAlive`) falha, o estado cai para visitante, o cache `qb_drive` e removido, o botao Chamados some e uma nova checagem e agendada em 12 s (`scheduleGateRetry`). Sessao ja verificada nesta aba continua tolerante a falha transitoria.
- **Logout verificado:** `logoutGoogleOAuth()` e `disconnectDrive()` so limpam o estado local e escondem o menu apos resposta `ok` do servidor; se a desconexao falhar, mostram aviso e mantem o estado real (evita "deslogar" na tela e religar sozinho no reload).
- **Banner coerente:** quando `drv.connected` e verdadeiro mas a pasta `CanalQb_AI` ainda nao foi configurada, o banner informa "Google Drive conectado, mas a pasta CanalQb_AI ainda nao foi configurada" em vez de dizer que o Drive esta desconectado.
- **Teste `scratch/test_nav_hidden.js` (novo):** valida `cidValid`, descarte de `qb_cid=default`, migracao de `qb_cid=pc-...`, downgrade de cache nao verificado, tolerancia de sessao verificada e logout confirmado pelo servidor.

### Alterado
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.25.
- **`firmware/src/agent_html.h`:** reconstruido por `firmware/scripts/build_web.py` (HTML puro ASCII, JS validado; HTML 667.237 B, gzip 186.824 B).

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.016 B / 327.680 B), Flash **80,1%** (1.573.932 B / 1.966.080 B); `firmware.bin` **1.598.448 B**; `build_web.py`: ASCII puro + JS validado.
- Testes automatizados: `test_nav_hidden.js` (novo), `test_auth_nav.js`, `test_guest_privacy.js`, `test_session_titles.js`, `test_wifi_audit.js` — todos OK.

### Verificacao ao vivo
- `/api/status`: `fw=0.8.25`, `heap=106.656 B` (final pos-testes `105.096 B`), `home_restricted=true` para visitante, `backend=ready`.
- HTML servido (gzip, 667.604 B): presentes regra CSS `body:not(.logged-in) #navChamados`, `cidValid`, `qb_esp32_cid`, `downgradeUnverifiedDrive`, `drvVerified` e textos novos; ausentes `ckSet('qb_cid',CID)` e `Domain=.canalqb.com.br`; botao `navChamados` inicia com `style="display:none"`.
- - Navegador real (Chrome headless + CDP, perfil limpo, URL publica): (1) visitante novo -> `CID=pc-...`, `drv.connected=false`, `navChamados/navProj/navNet=none`, `body.logged-in=false`, banner "Google Drive nao conectado"; (2) cookie externo `qb_cid=default` (colisao com conexao admin) ignorado -> novo `pc-...`, visitante, botoes ocultos; (3) `qb_cid=pc-legacy1234` valido migrado para `qb_esp32_cid` mantendo o mesmo CID; (4) cache `qb_drive` falso + `/api/drive` bloqueado -> `downgradeUnverifiedDrive` limpa o cache, `drv.connected=false` e botoes ocultos; (5) logout com desconexao confirmada -> `drv.connected=false` e botoes ocultos.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1598448 B | `146db37554d6977f45add463425e15cff16fe804cd71406ddb871a0fe3b801e1` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
