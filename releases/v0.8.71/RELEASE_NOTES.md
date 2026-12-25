# Firmware 0.8.71

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Esta release corrige a exibicao da imagem anexada no prompt (colada ou enviada) no corpo da conversa e no historico de sessoes, e implementa o motor inteligente de imagens do CanalQb: pesquisa de imagens existentes na internet, geracao por IA com provedores configurados pelo usuario e envio das imagens pelo WhatsApp.

## Mudancas

- **Imagem anexada no prompt (`firmware/web/agent.html`):**
  - Corrigida a causa da imagem quebrada: `clearPendingImgs(keepPreviews)` preserva as URLs de preview usadas em `addUserWithImages` (antes o `URL.revokeObjectURL` era chamado antes de renderizar).
  - `addUserWithImages` usa o preview local com fallback para thumbnail do Google Drive (`drive.google.com/thumbnail` e `lh3.googleusercontent.com`).
  - O historico de sessoes salva os marcadores `[[canalqb_img:<id>]]` (`saveTurnToSession(wireText, ...)`) e `add('user', text)` renderiza as imagens do Drive ao reabrir a sessao.
  - `imgMarkerFigure` e `fmtInline`/`renderMarkdownOnly` renderizam `[[canalqb_img:<id>]]` como figura com thumbnail, fallback e link **Abrir no Drive**.
- **Motor inteligente de imagens (`supabase/functions/_shared/image_engine.ts`, `supabase/functions/image-engine/index.ts`, migracao `0020_image_engine.sql`):**
  - Catalogo com 11 fornecedores: pesquisa `wikimedia` (gratuito, sem token, habilitado por padrao), `unsplash`, `pixabay`, `brave`, `serpapi`; geracao `huggingface`, `gemini`, `fal`, `replicate`, `bfl` e `custom`.
  - Configuracao individual por usuario (`device_id` + `client_id`) salva no Google Drive em `CanalQb_AI/config/config_imagens.json`, com indice em `esp32.image_provider_configs` e biblioteca em `esp32.media_files`.
  - Tokens cifrados com AES-256-GCM (`enc:v1:`), nunca retornados pela API (apenas `has_token`/`token_hint`).
  - Motor de decisao por intencao: "pesquise/procure/encontre/mostre uma foto" -> pesquisa; "crie/desenhe/gere/produza" -> geracao; ambiguo -> pesquisa (quando modo automatico ativo); geracao sem provedor configurado -> mensagem amigavel; nunca usa servico pago sem configuracao do usuario.
  - Validacao de seguranca: HTTPS obrigatorio, bloqueio de localhost/IPs privados (protecao SSRF), limite de tamanho, deteccao de MIME por assinatura (PNG/JPEG/GIF/WEBP/BMP), redirects limitados a 4 saltos.
  - Imagens salvas em `CanalQb_AI/biblioteca/imagens/` com `.txt` de metadados (titulo, autor, licenca, origem) e exibidas na biblioteca.
  - Busca no Wikimedia com hints em portugues (ex.: `papagaio` -> `papagaio ave`) para evitar resultados ambiguos como nomes de lugares.
- **Integracao no chat (`supabase/functions/ai-router/index.ts`):**
  - O `ai-router` executa `runImageIntent` antes da selecao de modelos; respostas de pesquisa/geracao retornam `provider: "image-engine"`, marcador `[[canalqb_img:<id>]]` e metadados da imagem, tanto em streaming (SSE) quanto sem streaming.
- **Integracao no WhatsApp (`supabase/functions/whatsapp-webhook/index.ts`, `supabase/functions/_shared/whatsapp.ts`):**
  - Pedidos de imagem por WhatsApp executam o mesmo motor e enviam a imagem via Cloud API (`sendWhatsAppImage`: upload em `/{phone_number_id}/media` + `type: "image"` com legenda).
  - Respostas normais da IA que contenham marcadores `[[canalqb_img:<id>]]` tambem enviam as imagens e removem os marcadores do texto.
  - Mensagens de telefones nao autorizados continuam registradas sem resposta (comportamento 0.8.69 preservado).
- **Painel (`firmware/web/agent.html`):**
  - Nova secao **Configuracoes > Imagens e Geracao**: toggles de pesquisa, geracao e modo automatico; cadastro de provedores conhecidos com apenas o token e links de documentacao/cadastro; formulario de provedor personalizado (nome, modelo, endpoint, token, metodo, headers, payload); teste de conexao; salvar/remover.
  - A secao exige Google Drive conectado e usa `/api/images` no ESP32 (proxy HTTPS para `image-engine`).
- **ESP32 (`firmware/src/main.cpp`):**
  - Nova rota `POST /api/images` (`httpsImagesPostHandler`) com timeout estendido para pesquisa/geracao (90 s), retry e renovacao de sessao em 401.
- **Biblioteca do Drive (`supabase/functions/drive-sessions/index.ts`):**
  - `list_library`, `read_library` e `delete_library` passam a incluir arquivos da subpasta `biblioteca/imagens`.
- **Banco (`supabase/migrations/0020_image_engine.sql`):**
  - Tabelas `esp32.image_provider_configs` e `esp32.media_files` com indices e `GRANT ALL ... TO service_role`.
- **Documentacao (`docs/IMAGENS.md`, `README.md`, `CHANGELOG.md`):** arquitetura, fornecedores, tokens, endpoints personalizados, seguranca, WhatsApp, testes e limitacoes.

## Arquivos

| Arquivo | Offset | Tamanho | SHA-256 |
|---|---|---|---|
| `bootloader.bin` | `0x0` | 20096 B | `9e32220873b34107b3e49cfb9404c4380c7d6a5863cae337f6552bd619343062` |
| `partitions.bin` | `0x8000` | 3072 B | `0a8b5720e7b77ff11f1462458c3a509dee79224e5279898f26d6a2e3ae0517b7` |
| `firmware.bin` | `0x10000` | 1722976 B | `0926acdfe2a1f0aeeb5bbb022d40a16ab8791d4bd4e95ee4b49395615141addb` |

## Gravacao

```bash
python -m esptool --chip esp32s3 --port COM3 --baud 460800 --no-stub write-flash --no-compress 0x0 bootloader.bin 0x8000 partitions.bin 0x10000 firmware.bin
```

## Verificacao

- `python firmware/scripts/build_web.py`: HTML 903.973 B, gzip 246.529 B, ASCII puro, JS validado.
- Teste ao vivo do motor de imagens: `get` (Drive conectado, 11 fornecedores no catalogo, `wikimedia` habilitado, `gemini` desabilitado, sem vazamento de `token_enc`); `search` "papagaio" retornou "Blue-fronted Amazon (Amazona aestiva)" (Wikimedia Commons, CC BY 2.0) salvo no Drive; `ai-router` com "Procure uma imagem de um papagaio." retornou `provider: image-engine` com marcador; streaming SSE com marcador e `done`; "Crie uma imagem..." com geracao desativada retornou mensagem amigavel; pergunta sem intencao de imagem nao foi interceptada; isolamento por `client_id` confirmado.
- `drive-sessions` `list_library` passou a listar arquivos de `biblioteca/imagens`; limpeza dos arquivos de teste confirmada.
- `python ferramentas/security-check.py`: resultado registrado no commit da release.
- Firmware 0.8.71 compilado (RAM 33,0% / 108.048 B, Flash 86,4% / 1.697.968 B), publicado por OTA (`verified:true`) e verificado ao vivo (`fw=0.8.71`, HTML com os marcadores do painel de imagens e da correcao de anexos).
