# Firmware 0.8.74

- Data da release: 2026-12-25
- Placa: ESP32-S3 (4 MB, flash qio, particoes min_spiffs.csv)
- Ambiente PlatformIO: esp32s3

## Resumo

Esta release permite cadastrar varias chaves de API por provedor (ate 10), com apelido opcional e remocao individual, e adiciona rotacao automatica de chaves no roteador de IA (chat) e no webhook do WhatsApp quando uma chave falha ou atinge o limite.

## Mudancas

- **Banco de dados (`supabase/migrations/0021_multi_model_keys.sql`):**
  - Removida a restricao unica por usuario/cliente/provedor em `esp32.user_model_credentials`.
  - Adicionada a coluna `label` (apelido da chave) e indice parcial para consulta das chaves ativas.
- **Chaves de API por provedor (`supabase/functions/device-keys/index.ts`):**
  - `list` retorna `key_count`, `keys` (id, hint, label, datas) e `max_keys_per_provider: 10`.
  - `set` aceita `label`, evita duplicar a mesma chave (atualiza o apelido se reenviada) e limita a 10 chaves por provedor.
  - `del` aceita `credential_id` para remover apenas uma chave; sem `credential_id` remove todas as chaves do provedor.
  - `CanalQb_AI/config/config_modelos.json` no Google Drive passa a listar `keys_count` e `keys` (apenas hints e apelidos, sem segredos).
- **Rotacao automatica de chaves (`supabase/functions/ai-router/index.ts` e `supabase/functions/whatsapp-webhook/index.ts`):**
  - Em falha de autenticacao/limite (401/402/403/429/quota), a chave entra em cooldown (5 min para auth, 1 min para limite) e a proxima chave do mesmo provedor e tentada automaticamente, tanto em streaming quanto sem streaming.
  - Nenhuma chave e gravada em logs; os registros usam apenas o indice (`chave i/N`).
- **Painel web (`firmware/web/agent.html`, `firmware/src/agent_html.h`):**
  - Secao "Tokens, APIs e senhas" e painel "Modelos ativos" agora tem campo de apelido, lista de chaves cadastradas por provedor, botao "Remover" individual e "Remover todas" quando ha mais de uma.
  - Textos atualizados informando o limite de 10 chaves por provedor e a troca automatica.
- **Firmware 0.8.74:** HTML embutido reconstruido (`agent_html.h`).
