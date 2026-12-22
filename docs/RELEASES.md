# Releases de Firmware

## Estrutura

Cada versao fica em `releases/vX.Y.Z/`:

| Arquivo | Descricao |
|---|---|
| `bootloader.bin` | Bootloader do ESP32-S3 (offset `0x0`) |
| `partitions.bin` | Tabela de particoes `min_spiffs.csv` (offset `0x8000`) |
| `firmware.bin` | Aplicacao (offset `0x10000`) |
| `SHA256SUMS.txt` | Hashes SHA-256 dos tres binarios |
| `manifest.json` | Versao, data, tamanho, offset, hash, comando de gravacao e commit Git |
| `RELEASE_NOTES.md` | Resumo das mudancas, verificacoes e pendencias da versao |

O indice consolidado fica em [releases/README.md](../releases/README.md).

## Processo para cada novo firmware

1. **Versao**: atualize `FW_VERSION` em `firmware/platformio.ini` (ex.: `0.8.12`).
2. **Web**: se alterou `firmware/web/agent.html`, rode `python firmware/scripts/build_web.py` (ASCII puro, LF, JS validado).
3. **Testes**: rode os testes Node em `scratch/test_*.js` (ou a suite local) e o build:
   ```bash
   platformio run -d firmware
   ```
4. **Release**: crie a pasta da versao com o script:
   ```bash
   python ferramentas/novo-release-firmware.py --summary "Resumo curto das mudancas"
   ```
   Para notas detalhadas:
   ```bash
   python ferramentas/novo-release-firmware.py --notes-file caminho/notas.md
   ```
   O script copia `bootloader.bin`, `partitions.bin` e `firmware.bin` de
   `firmware/.pio/build/esp32s3/`, gera `SHA256SUMS.txt`, `manifest.json`,
   `RELEASE_NOTES.md` e atualiza a tabela de `releases/README.md`.
5. **Conferencia**: revise `releases/vX.Y.Z/RELEASE_NOTES.md`, `manifest.json` e `SHA256SUMS.txt`.
   Rode `python ferramentas/security-check.py` antes de commitar.
6. **Gravacao** (COM3, esptool 5.7.0, sem `erase_flash` para preservar Wi-Fi/NVS):
   ```bash
   python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 releases/vX.Y.Z/bootloader.bin 0x8000 releases/vX.Y.Z/partitions.bin 0x10000 releases/vX.Y.Z/firmware.bin
   ```
7. **Verificacao ao vivo**:
   - `GET https://esp32.canalqb.com.br/api/status` (ou `https://192.168.0.15/api/status`) com `fw` igual a versao nova, `state=connected` e `backend=ready`.
   - `GET https://esp32.canalqb.com.br/` HTTP 200 com o tamanho esperado do HTML e os marcadores da versao.
   - Testes especificos da versao (endpoints, chat, Drive, portais etc.).
8. **Registro**: atualize `PROJETO.md` e `referencias_solicitacoes.md` com o resultado real.

## Rollback

Para voltar a uma release anterior, grave os binarios da pasta `releases/vX.Y.Z/`
com o mesmo comando do passo 6. Confira os hashes em `SHA256SUMS.txt`.

## Seguranca

- Os binarios nao contem chaves de provedores de IA; contem apenas URL das Edge Functions, `anon key` publica do Supabase e a CA GTS Root R4.
- O `.gitignore` ignora `*.bin`, mas permite `releases/**/*.bin` (negacao explicita).
- Mantenha o repositorio privado (`canalqb/esp32-kimi`) e nunca anexe senhas/tokens nas notas.
- O `manifest.json` registra `git_commit` e `git_dirty` para rastreabilidade.
