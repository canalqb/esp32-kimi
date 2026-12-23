# Firmware 0.8.36

- Data da release: 2026-12-23
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Implementa a integracao oficial **WhatsApp Business Platform (Cloud API da Meta)** — Modulo M05 / D03: permite conectar um numero na Meta, autorizar um ou mais segundos numeros (allowlist), escolher na interface se responde qualquer mensagem do numero autorizado ou apenas mensagens iniciadas por gatilho (`Agente`, `CanalQb`), ignorar desconhecidos silenciosamente, manter historico recente e sincronizar a sessao no Google Drive.

## Mudancas

### Adicionado
- **`supabase/migrations/0011_whatsapp.sql`:** tabelas `esp32.whatsapp_config`, `esp32.whatsapp_allowed_numbers` e `esp32.whatsapp_messages` com RLS.
- **`supabase/functions/_shared/whatsapp.ts`:** criptografia AES-256-GCM (`enc:wa1:`), normalizacao E.164 com variante do 9o digito brasileiro, validacao `X-Hub-Signature-256`, `matchTrigger`, divisao de respostas longas (`<= 3800` chars) e cliente Graph API.
- **`supabase/functions/whatsapp-config/index.ts`:** API administrativa autenticada por `authDevice` + verificacao de admin no servidor.
- **`supabase/functions/whatsapp-webhook/index.ts`:** webhook oficial da Meta (deploy `--no-verify-jwt`), idempotencia por `wa_message_id`, allowlist estrita, chamada a IA com historico de 6 trocas e sessao no Google Drive.
- **`firmware/src/main.cpp`:** proxy `POST /api/whatsapp` (`httpsWhatsappPostHandler` compartilhando `sbProxyBuf[4096]`), `max_uri_handlers = 52`.
- **`firmware/web/agent.html`:** aba **Configuracoes > WhatsApp** (`#cs-whatsapp`, exclusiva para admin) com URL do webhook, Verify Token, credenciais cifradas, modo de resposta configuravel, allowlist, testes e auditoria.
- **`docs/WHATSAPP.md`:** guia completo de deploy no Supabase e configuracao no Meta for Developers.

### Verificacao
- Build PlatformIO: RAM **33,0%** (108.048 B / 327.680 B — 0 B extras), Flash **82,7%** (1.625.936 B / 1.966.080 B); `firmware.bin` **1650672 B**; `build_web.py` OK (`agent_html.h` gzip 196.100 B).
- Testes Node: 14 suites OK (`test_whatsapp_0_8_36.js` valida helper TypeScript, HMAC-SHA256, 9o digito BR, gatilho/tudo, split e fluxo completo da UI).
- `ferramentas/security-check.py`: **0 critico(s)**, 10 avisos conhecidos.
- Verificacao ao vivo (`verify_live_0_8_36.py`): `/api/status` `fw=0.8.36`, heap 102.744 B, `max_alloc` 45.044 B, `backend=ready`; HTML LAN/publico com `#cs-whatsapp`; `POST /api/whatsapp` operacional (aguardando deploy no Supabase).
- Chrome headless/CDP (`cdp_whatsapp_0_8_36.py`): menu WhatsApp oculto deslogado e visivel para admin; alternancia de modo gatilho/tudo, salvamento, allowlist e logs validados; 0 excecoes; 0 requisicoes a `127.0.0.1:8769`.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1650672 B | `d03952a72b1dfad9e6cd36ef152f7397e924523fc03abeee238551b18a60358f` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
