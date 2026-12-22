# Firmware 0.8.12

- Data da release: 2026-12-21
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

**Estado:** build local concluido e testado; **ainda nao gravado no ESP32** (aguardando autorizacao). O HTML e embutido no firmware, entao o site ao vivo `https://esp32.canalqb.com.br/` continua servindo o HTML do FW 0.8.11 ate a gravacao.

### Mudancas

1. **Validacao previa obrigatoria (manuais locais + CanalQb)**
   - Regra no `buildClientPrompt()`: antes de responder, validar os manuais locais (Knowledge API via `/api/knowledge`) e o CanalQb (`https://www.canalqb.com.br/search?q=<termo>`), usar os contextos como evidencia primaria, citar documento/pagina e link, e avisar explicitamente quando nao houver trecho relevante ou a fonte estiver indisponivel, sem inventar procedimentos, codigos ou part numbers.
   - `send()` consulta em paralelo `knowledgeContextForPrompt()` e `canalqbSearchContext()` (feed JSONP publico `https://www.canalqb.com.br/feeds/posts/default?q=...&alt=json-in-script` com URL canonica registrada), filtra relevancia/codigo de erro, injeta no `system_prompt` com orcamento `MAX_SYS=4700` (`trimPromptContext`) e acrescenta rodape deterministico `**Validacao previa:** Manuais: ... - CanalQb: ...` (TTS e notificacao usam a resposta pura).
   - `knowledgeContextForPrompt()` busca primeiro pelo codigo de erro isolado (ex.: `230.03`) e depois pela consulta limpa, porque a busca hibrida com `lexmark` diluia o codigo.
   - Para `23.05` (ausente nos manuais indexados), o chat informa que o codigo nao foi localizado e que o CanalQb nao trouxe resultado relevante; para `230.03`, cita o manual Lexmark M3350 p. 81.
2. **Prompt compacto**
   - `TICKET_PROMPT_SHORT` no `buildClientPrompt()`: prompt real reduzido de 5.239 para 3.278 chars para caber no orcamento do ESP32.
3. **Otimizacao de memoria no firmware (`main.cpp`)**
   - `callAgent()` recebe `customSystem` por valor com `std::move`, handlers chamam `doc.clear()` antes da chamada, `JsonDocument req` fica em bloco local e `sbRequest()` usa `http.POST((uint8_t*)body.c_str(), body.length())`.
   - Achado do FW 0.8.11: prompt real antigo + contextos passava do limite pratico (~5 KB) e falhava no handshake TLS (`code=-1`, "sem resposta do servidor."); o heap cai ~44 KB apos uma chamada (99 KB -> 55 KB), entao chamadas imediatas consecutivas podem falhar.
4. **Renomear sessoes, projetos e chamados**
   - `renameSession()` (botao de editar em cada sessao; acao `rename` em `/api/sessions`), `renameTicket()` (botao de editar na aba Chamados) e edicao de projeto pelo modal `#pProjEdit`.
   - `ticketTitle()` gera o titulo padrao `Chamado - Serie <serial> - dd/mm/aaaa` (ate 80 chars).
   - Backend `supabase/functions/drive-sessions/index.ts`: nova acao `rename` (atualiza `meta.title`/`updated_at` no JSONL, renomeia o arquivo no Drive com prefixo de data/hora e `description`, valida que a sessao esta em `CanalQb_AI/sessoes`). Deploy pendente de autorizacao.

### Testes

- `python firmware/scripts/build_web.py`: OK (HTML 555.335 bytes, `agent_html.h` 555.572 bytes, ASCII puro, JS validado).
- `test_validation.mjs`: 65/65 PASS.
- E2E ao vivo no FW 0.8.11 (antes da gravacao): `quero saber sobre o erro 23.05 nas lexmark` HTTP 200 em 8 s informando ausencia nos manuais/CanalQb + rodape; `erro 230.03 lexmark` HTTP 200 em 14 s citando manual Lexmark M3350 p. 81 + rodape `ok (2 trecho(s))`.
- PlatformIO `SUCCESS`: RAM 34,7% (113.552/327.680 B), Flash 97,3% (1.913.156/1.966.080 B), `firmware.bin` 1.936.752 B.

### Pendencias

- Gravar no ESP32 via COM3 com esptool 5.7.0 `--no-stub --no-compress`, sem `erase_flash`, preservando Wi-Fi/NVS (aguardando autorizacao).
- Publicar `drive-sessions` (rename + hardening) e `portal-credentials` + migracao 0010 + segredo no Supabase (aguardando autorizacao).
- Commitar/pushar as alteracoes locais (aguardando autorizacao).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1936752 B | `c1ca5e46b4afe6b92ef721095b3921b0795e0a6d66c134351e5f1302405b6d62` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
