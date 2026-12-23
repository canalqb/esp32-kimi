# Firmware 0.8.37

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Evolui a integracao WhatsApp Business Cloud API para o modelo **multiusuario isolado no Google Drive pessoal de cada usuario**: qualquer usuario logado no Google Drive pode ativar e conectar o seu proprio numero em **Configuracoes > WhatsApp**, salvando configuracao, allowlist e tokens cifrados em `CanalQb_AI/config/config_whatsapp.json` no proprio Google Drive (com restauracao automatica em outro computador/navegador) e gravando as sessoes no seu Drive pessoal.

## Mudancas

### Alterado
- **`supabase/migrations/0011_whatsapp.sql`:** isolamento por `owner_email` nas 3 tabelas (`unique(device_id, owner_email)`, `unique(phone_number_id)` contra conflito entre contas, allowlist e mensagens isoladas por dono).
- **`supabase/functions/whatsapp-config/index.ts`:** aberto para qualquer usuario autenticado no Google Drive; persiste e restaura `CanalQb_AI/config/config_whatsapp.json` (tokens cifrados AES-256-GCM), bloqueia conflito de `phone_number_id` (HTTP 409) e adiciona acao `disconnect`.
- **`supabase/functions/whatsapp-webhook/index.ts`:** roteia `phone_number_id` -> `owner_email`, usa fallback cifrado do Drive pessoal e grava sessoes em `CanalQb_AI/sessoes/whatsapp-<numero>.json` do dono.
- **`firmware/web/agent.html`:** aba **Configuracoes > WhatsApp** disponivel para todos os usuarios logados no Drive (sem `admin-only`), mostra conta Google Drive e caminho do arquivo, destaque na ativacao e botao **Desconectar WhatsApp**.
- **`docs/WHATSAPP.md`:** atualizado para o modelo multiusuario no Drive pessoal.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.37. **`firmware/src/agent_html.h`:** reconstruido (HTML 705.733 B, gzip 196.429 B, ASCII puro, JS validado).

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B), Flash **82,7%** (1.626.272 B / 1.966.080 B); `firmware.bin` **1651008 B**; `build_web.py` OK.
- Testes Node: 14 suites OK (`test_whatsapp_0_8_37.js` cobre usuario comum nao-admin, bloqueio deslogado, persistencia Drive, `disconnect` e isolamento `owner_email`).
- `ferramentas/security-check.py`: **0 critico(s)**, 10 avisos conhecidos.
- Verificacao ao vivo (`verify_live_0_8_37.py`): `/api/status` `fw=0.8.37`, heap 102.756 B, `max_alloc` 45.044 B, `backend=ready`; HTML LAN/publico sem `admin-only` em WhatsApp.
- Chrome headless/CDP (`cdp_whatsapp_0_8_37.py`): usuario comum (`is_admin:false`) logado no Google Drive acessa **Configuracoes > WhatsApp** (enquanto Cloudflare segue oculto), ve seu e-mail e `CanalQb_AI/config/config_whatsapp.json`, salva e desconecta; 0 excecoes e 0 requisicoes a `127.0.0.1:8769`.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1651008 B | `a8afcafd99da2fa8cb158b737827684e303ee20c86d10ea3411133c9bc1ca890` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
