# Firmware 0.8.11

- Data da release: 2026-12-21
- Placa: ESP32-S3 (4 MB, flash qio, particoes `min_spiffs.csv`)
- Ambiente PlatformIO: `esp32s3`
- Build: RAM 34,7% (113.552 / 327.680), Flash 96,1% (1.890.252 / 1.966.080)
- HTML embutido: 532.439 bytes (`agent_html.h` 532.676 bytes, `setup_html.h` 14.256 bytes, ASCII puro, JS validado)

## Resumo

Nova categoria **Configuracoes > Portais / Credenciais** (`#cs-portais`) para o
administrador cadastrar nome, link, login, senha, tipo, TLS autoassinado e status
de portais externos (ex.: Portal Corporativo). A senha e cifrada em AES-GCM no banco
(`esp32.portal_credentials`, migracao `0010_portal_credentials.sql`) com o segredo
`PORTAL_CREDENTIALS_KEY` e nunca e exibida, salva em `localStorage`/prefs/Drive/
firmware/HTML/logs ou retornada pela API.

- Backend local: Edge Function `portal-credentials` + `_shared/portal.ts` (validacao
  de URL/SSRF, TLS autoassinado opt-in, OCS/WebDAV Nextcloud, acoes `list`, `get`,
  `save`, `delete`, `test`, `list_files`/`dav_list`, `fetch`; auditoria em
  `esp32.portal_access_logs`).
- Firmware: `POST /api/portals` e comandos de chat (`/portal`, `acessar`, `abrir`,
  `testar`, `listar arquivos`, `o que tem no`, `/portal listar arquivos`, `/portal pagina`).
- UI: cadastro/edicao/exclusao somente para admin; todos os usuarios autenticados
  podem listar, abrir, testar e consultar arquivos/paginas dos portais ativos.
- Documentacao: `docs/PORTAL_CREDENTIALS.md`.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20.096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3.072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1.913.856 B | `a3c3d21df010598f16e6c4e94b368d2be816068829af03af3ae10e33249844b5` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Gravado via COM3 com esptool 5.7.0 (`--no-stub --no-compress`), hash verificado.
- Sem `erase_flash`: Wi-Fi/NVS preservados.
- Conferir hashes com `SHA256SUMS.txt` antes de gravar.

## Verificacao ao vivo (21/12/2026)

- `GET https://esp32.canalqb.com.br/api/status` e `https://192.168.0.15/api/status`:
  `fw=0.8.11`, `state=connected`, `ip=192.168.0.15`, `ssid=Vivian`, `rssi=-52`,
  `backend=ready`, 25 modelos.
- `GET https://esp32.canalqb.com.br/`: HTTP 200, 532.439 bytes; marcadores `cs-portais`,
  `ptPass`, `Portais / Credenciais`, `portalCommand`, `runPortalCommand`, `/api/portals`,
  `PORTAL_CREDENTIALS_KEY`, `Nunca peca a senha do portal no chat.`, `loadPortals`,
  `savePortal`, `testPortal`, `deletePortal`, `openPortal`, `portalFiles` presentes.
- `POST /api/portals`: retorna erro claro
  `endpoint portal-credentials ainda nao publicado no servidor (HTTP 404)` enquanto a
  funcao nao e publicada.
- Knowledge Agent local (`http://127.0.0.1:8772/status`): HTTP 200, `ok=true`.
- Testes: 13/13 testes Node OK; `test_portal_shared.mjs` 27/27 (Node 24) e
  `test_portal_deno.ts` (Deno 2.9.9) OK contra o portal real Portal Corporativo.

## Pendencias

- Aplicar a migracao `0010_portal_credentials.sql` no Supabase (aguardando autorizacao).
- Definir o segredo `PORTAL_CREDENTIALS_KEY` (32 bytes base64, fora do Git).
- Publicar a Edge Function `portal-credentials` (`--no-verify-jwt`).
- Cadastrar o portal Portal Corporativo pela UI admin (senha nunca vai para o Git).
- Publicar as correcoes de seguranca locais descritas em `docs/SECURITY.md`
  (`model-sync`, `device-keys`, `ai-router`, `drive-oauth-start/callback`,
  `device-auth`, `drive-sessions`) e definir `USER_KEYS_KEY` e `DEVICE_ENROLL_CODE`.

## Seguranca

- Binarios sem chaves de provedores de IA; contem apenas URL das Edge Functions,
  `anon key` publica do Supabase e a CA GTS Root R4.
- Repositorio privado `canalqb/esp32-kimi`; manter assim.
- Nenhuma senha de portal, token ou credencial foi incluida nesta release.
