# Firmware 0.8.88

- Data da release: 2026-12-26
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Correcao do erro "Servidor respondeu HTTP 200 (ESP32 reiniciando ou ocupado; tente novamente)" em Configuracoes > MCP: resposta compacta da Edge Function mcp (sem schema/hash, descricao ate 120 caracteres e auditoria de 15 entradas) e guarda de JSON truncado no proxy /api/mcp do ESP32

## Destaques

- Causa raiz: a acao list da Edge Function mcp devolvia o inputSchema completo das ferramentas (2 servidores Base44 com 72 ferramentas = 31.679 bytes); o proxy /api/mcp do ESP32 cortava a resposta em ~30 KB e o navegador recebia HTTP 200 com JSON invalido.
- Backend (supabase/functions/_shared/mcp.ts, supabase/functions/mcp/index.ts): sanitizeServer/listMcpServers agora usam modo compacto por padrao (sem schema/hash, descricao ate 120 chars); audit limitado a 15 entradas na resposta (Drive continua com 50); schema completo permanece no Drive para o ai-router e pode ser pedido com include_schema: true (POST) ou ?include_schema=1 (GET).
- Resposta live de list caiu de ~31,7 KB truncados para 17.874 bytes JSON validos (3 servidores, 72 ferramentas, 15 entradas de auditoria).
- Firmware (firmware/src/main.cpp): jsonResponseComplete() valida os delimitadores externos do JSON; se a resposta do Supabase vier vazia ou incompleta, /api/mcp devolve JSON de erro claro com truncated: true e bytes.
- UI (firmware/web/agent.html): safeJson() diferencia resposta vazia, JSON incompleto (com bytes), pagina HTML inesperada e resposta invalida, mantendo a orientacao de tentar novamente.
- Documentacao: docs/MCP.md (modo compacto, include_schema, guarda do ESP32 e verificacao), CHANGELOG.md e referencias_solicitacoes.md (#137).

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1776048 B | `9d09e0627eaca00673a55d0361c16e7de5b583ccc40b74602b03e477e48807a8` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

- Nunca usar `erase_flash` para preservar Wi-Fi/NVS, salvo reset de fabrica intencional.
- Conferir os hashes com `SHA256SUMS.txt` antes de gravar.
