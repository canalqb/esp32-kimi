# Firmware 0.8.87

- Data da release: 2026-12-26
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Portal Engine 0.3.0 (motor universal de 100% dos elementos, auto-descoberta ao inserir portal e desafios de autenticacao 2FA/OAuth/PIN/codigo/link/CAPTCHA para aprovacao do admin) e UI de Portais e Credenciais com Inspecionar elementos, Aprovar acesso, Rejeitar e comandos /motor

## Destaques

- Catalogo universal de elementos (40+ tipos, Shadow DOM aberto, iframes same/cross-origin, ARIA, abas, acordeoes, combobox/listbox, menus, modais, paginacao, midia, canvas/SVG, custom elements, scroll containers, cookies banner, validacao, rotas SPA).
- Exploracao dinamica na descoberta (abas, acordeoes, combobox, botoes seguros de revelacao, scroll lazy, fechamento de modais).
- Acoes universais (click simples/duplo/direito/forcado/modificadores, hover, fill/type/clear, select nativo/custom, check/uncheck/radio/switch, contenteditable, press_key/hotkey, scroll, wait, drag&drop, dialog, popup/abas, upload/file chooser, download, extract, screenshot, evaluate seguro, sequence).
- Auto-descoberta ao inserir/salvar/ativar portal (POST /portals, POST /auto/sync, savePortal, setPortalAccess).
- Desafios de autenticacao (2FA/MFA, OAuth, PIN, codigo por e-mail/SMS, link magico e CAPTCHA) com aprovacao/rejeicao explicita do admin, segredo no cofre criptografado e revalidacao automatica.
- API 0.3.0 (elements, inspect, auth-challenges approve/reject/complete), MCP 0.3.0 (18 novas ferramentas) e CLI (inspect, elements, auth-challenges, auth-approve, auth-reject).
- UI: botoes Inspecionar elementos, Aprovar acesso e Rejeitar; lista de desafios pendentes; comandos /motor inspecionar|elementos|auth|aprovar|rejeitar; contexto do prompt com elementos aprendidos.
- Testes do Portal Engine: 26/26 OK (incluindo test_universal_elements e test_auth_challenges).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1775184 B | `0d89daaae0c8e5d4d72d5b0022efac34eec853fd940dc04e1607aa69c70f0ccf` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
