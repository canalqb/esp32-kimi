# Firmware 0.8.69

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

No WhatsApp, mensagens diretas de telefones nao autorizados (fora da allowlist ou com o numero pausado) agora tem a solicitacao registrada no historico: a mensagem e gravada com status `registered_unauthorized` e vinculada a uma sessao propria do telefone com status `unauthorized` e titulo **Solicitacao nao autorizada**. O WhatsApp continua sem responder, sem enviar ajuda automatica e sem chamar a IA, pois o numero nao esta autorizado. As solicitacoes aparecem no relatorio, na barra lateral e no detalhe da sessao, com o texto/transcricao da mensagem e sem resposta.

## Mudancas

- **Backend (`supabase/functions/whatsapp-webhook/index.ts`, funcao `whatsapp-webhook` publicada):**
  - Novos helpers `findUnauthorizedWhatsappSession` e `recordUnauthorizedWhatsappRequest`: buscam ou criam a sessao `status = 'unauthorized'` do telefone (`title = 'Solicitacao nao autorizada'`, `message_count`, `last_message_at`) e reutilizam a mesma sessao para mensagens seguintes do mesmo numero.
  - No ramo de telefone nao autorizado, a mensagem e atualizada com `session_id`, `status = 'registered_unauthorized'`, texto/transcricao do audio e erro de audio (se houver); em seguida o fluxo faz `continue`, sem `sendWhatsAppText`, sem `sendWhatsAppAudio`, sem ajuda automatica e sem IA.
  - Registro de auditoria `whatsapp solicitacao nao autorizada registrada` em `device_logs`.
- **Backend (`supabase/functions/whatsapp-config/index.ts`, funcao `whatsapp-config` publicada):**
  - `buildChatReport` passa a contar `registered_unauthorized` em `ignored_count`, mantendo compatibilidade com o status legado `ignored_unauthorized`.
  - O relatorio e `session_messages` ja retornam a sessao `unauthorized` e suas mensagens, permitindo abrir o detalhe no painel.
- **Frontend (`firmware/web/agent.html`):**
  - Lista de auditoria e detalhe da sessao: `registered_unauthorized` e `ignored_unauthorized` exibidos como **Registrada (nao autorizado)**.
  - Barra lateral, tabela do relatorio e detalhe da sessao: status `unauthorized` exibido como **Nao autorizada** (em vez de "Encerrada").
  - Card do contato nao autorizado no relatorio ganhou o aviso: "Solicitacoes deste numero ficam registradas, mas o WhatsApp nao responde porque ele nao esta autorizado."
  - Textos de **Configuracoes > WhatsApp** atualizados: numeros fora da lista nao recebem resposta no privado, mas as solicitacoes ficam registradas no historico.
- **Documentacao (`docs/WHATSAPP.md`):** secao de solicitacoes nao autorizadas e textos de allowlist/grupos atualizados.
- **`firmware/platformio.ini`:** `FW_VERSION` 0.8.69. **`firmware/src/agent_html.h`:** reconstruido (HTML 881.955 B, gzip 240.682 B, ASCII puro, JS validado).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1715840 B | `c90ef8685bb95cc97b3c65b6cb00240fa3a522e002fe193b5fe23e11459d50a8` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

## Verificacao

- `python firmware/scripts/build_web.py`: HTML 881.955 B, gzip 240.682 B, ASCII puro, JS validado.
- Teste Node (`test_wa_unauth_0_8_69.js`): fallback de contatos, barra lateral, relatorio, detalhe de sessao e verificacao estatica de que o ramo nao autorizado nao chama envio/ajuda/IA.
- Teste ao vivo assinado (HMAC-SHA256) no `whatsapp-webhook` com telefone de teste fora da allowlist: duas mensagens retornaram `registered_unauthorized`, mesma sessao `unauthorized` reutilizada (`message_count` 2), `reply` vazio, sem linha em `whatsapp_chat_help` e sem inclusao na allowlist; `whatsapp-config` (`report` e `session_messages`) retornou o contato `allowed:false`, `sent_count:0`, a sessao `unauthorized` e as duas mensagens; dados de teste removidos ao final.
- `python ferramentas/security-check.py`: 0 critico / 10 avisos conhecidos.
- Firmware 0.8.69 compilado (RAM 33,0% / 108.048 B, Flash 86,0% / 1.690.868 B), publicado por OTA (`verified:true`) e verificado ao vivo (`fw=0.8.69`, `backend=ready`, HTML com os marcadores das solicitacoes nao autorizadas).
