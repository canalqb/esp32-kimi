# Integração WhatsApp Business Cloud API — Multiusuário no Google Drive (M05 / D03)

Esta integração permite que **cada usuário autenticado** conecte e ative o seu próprio número oficial pela **WhatsApp Business Platform (Cloud API da Meta)** em **Configurações → WhatsApp**, salvando o acesso e as preferências no **Google Drive pessoal de cada um** (`CanalQb_AI/config/config_whatsapp.json`), totalmente isolado por conta Google (regra R03).

## Como funciona

1. **Cada usuário** conecta sua conta Google Drive no ESP32 e abre **Configurações → WhatsApp**.
2. Ali ele ativa a integração e cadastra o seu próprio número da Meta (`Phone Number ID`, `Access Token` e `App Secret`), escolhe o **modo de resposta** (gatilho `"Agente"`/`"CanalQb"` ou responder qualquer mensagem) e define a **allowlist** com o(s) segundo(s) número(s) autorizado(s).
3. **Onde fica salvo:**
   - **Google Drive pessoal do usuário:** `CanalQb_AI/config/config_whatsapp.json` guarda toda a configuração + lista de números autorizados + tokens cifrados em AES-256-GCM (`enc:wa1:`). Se o usuário abrir em outro PC/navegador com a mesma conta Google, o sistema restaura automaticamente do Drive dele.
   - **Supabase (`esp32.whatsapp_*`, isolado por `owner_email`):** funciona como índice operacional para o webhook 24/7 da Meta rotear cada `phone_number_id` ao usuário dono correspondente (com `unique(phone_number_id)` impedindo conflito entre contas).
4. Quando alguém envia mensagem para o número daquele usuário:
   - a Meta chama `whatsapp-webhook` no Supabase;
   - o webhook identifica o `owner_email` pelo `phone_number_id`, valida `X-Hub-Signature-256` (HMAC-SHA256) e deduplica por `wa_message_id`;
   - **números fora da allowlist daquele usuário são ignorados silenciosamente**;
   - se o remetente estiver autorizado (com tratamento automático do 9º dígito brasileiro) e passar pelo gatilho configurado, a IA responde com contexto das últimas 6 trocas **da sessão ativa** e sincroniza a sessão em `CanalQb_AI/sessoes/whatsapp-<numero>.json` no **Google Drive pessoal daquele usuário**.

## Sessões de conversa por telefone

Cada número autorizado tem **sessões de conversa** (`esp32.whatsapp_sessions`), isoladas por `(device_id, owner_email, phone_e164)`:

- **Abertura automática:** a primeira mensagem do número cria uma sessão `active` (só pode existir uma ativa por telefone).
- **Conversa da sessão:** cada mensagem e resposta fica vinculada à sessão (`esp32.whatsapp_messages.session_id`) e o contexto enviado à IA considera apenas as últimas 6 trocas da sessão ativa.
- **Fechamento pelo WhatsApp:** o usuário encerra a sessão enviando um comando de fechamento — `fechar`, `encerrar`, `finalizar`, `sair`, `fim`, `close`, `reset`, ou variações como `fechar sessão`, `encerrar conversa`, `finalizar atendimento` (também aceito após o gatilho, ex.: `Agente fechar`). O bot confirma o encerramento e a próxima mensagem abre uma nova sessão com contexto zerado.
- **Drive:** o arquivo `CanalQb_AI/sessoes/whatsapp-<numero>.json` guarda as sessões do telefone (`sessions[]` com `status`, `started_at`, `closed_at`, `closed_by` e `messages[]`) e o `active_session_id`.
- **API (`whatsapp-config`):** a ação `get` retorna `sessions` e `recent_messages[].session_id`; a ação `close_session` (`{ action: "close_session", id }`) encerra uma sessão manualmente.

> Migração: `python ferramentas/sb_admin.py --file supabase/migrations/0012_whatsapp_sessions.sql`

## Passo 1 — Publicar migração e Edge Functions no Supabase (feito uma única vez pelo administrador)

Com um **Personal Access Token (PAT)** válido do Supabase em `leitura/dados_faltantes.txt` (ou via `supabase login`):

```bash
# 1. Aplicar migracao 0011_whatsapp.sql (multiusuario por owner_email)
python ferramentas/sb_admin.py --file supabase/migrations/0011_whatsapp.sql

# 2. (Opcional) Definir chave dedicada de criptografia dos tokens do WhatsApp
supabase secrets set WHATSAPP_TOKEN_KEY="<chave-aleatoria-32-bytes>" --project-ref <PROJECT_REF>

# 3. Publicar as duas Edge Functions
supabase functions deploy whatsapp-config --project-ref <PROJECT_REF>
supabase functions deploy whatsapp-webhook --no-verify-jwt --project-ref <PROJECT_REF>
```

> **Importante:** `whatsapp-webhook` **precisa** de `--no-verify-jwt` porque a Meta envia as requisições diretamente sem cabeçalho JWT do Supabase; a validação é feita por `verify_token` (no `GET`) e por `X-Hub-Signature-256` (no `POST`).

## Passo 2 — Cada usuário conecta o seu WhatsApp

1. Criar um aplicativo Business em [developers.facebook.com](https://developers.facebook.com/) e adicionar o produto **WhatsApp** (Cloud API).
2. Copiar o **Phone Number ID**, gerar um **Access Token permanente** (System User) e copiar o **App Secret**.
3. No ESP32 (`https://esp32.canalqb.com.br/`), entrar com o próprio **Google Drive** e abrir **Configurações → WhatsApp**.
4. Marcar **Ativar WhatsApp nesta conta**, preencher as credenciais, escolher o modo de resposta e clicar em **Salvar no meu Google Drive**.
5. Copiar a **URL de callback** e o **Verify Token** exibidos e colar no painel da Meta (**WhatsApp → Configuração → Webhook → Editar**), assinando o campo **`messages`**.
6. Adicionar o **segundo número autorizado** (ex.: `5511999999999`), clicar em **Testar conexão Meta** e **Testar envio**.

## Segurança e privacidade (R03 / R05 / R06)

- **Isolamento total por conta (`owner_email`):** um usuário nunca vê, altera, testa ou recebe mensagens do WhatsApp de outro usuário.
- **Conflito bloqueado:** se o `Phone Number ID` já estiver vinculado a outra conta, o servidor devolve HTTP 409.
- **Tokens cifrados:** tanto no `CanalQb_AI/config/config_whatsapp.json` do Drive pessoal quanto no banco, `access_token` e `app_secret` ficam cifrados com AES-256-GCM e nunca são salvos na flash/NVS do ESP32.
- **Desconectar:** o botão **Desconectar WhatsApp** desativa e limpa as credenciais do usuário no Drive e no banco.
