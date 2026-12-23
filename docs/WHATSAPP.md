# Integração WhatsApp Business Cloud API (Módulo M05 / D03)

Esta integração conecta um número de telefone oficial pela **WhatsApp Business Platform (Cloud API da Meta)** ao projeto **Inteligência CanalQb (ESP32)**, usando Edge Functions do Supabase para operar **24/7 sem risco de banimento**.

## Como funciona

1. Um número do bot é vinculado no **Meta for Developers (WhatsApp Cloud API)**.
2. No painel do ESP32 (**Configurações > WhatsApp**, exclusivo do administrador), você cadastra:
   - `Phone Number ID`, `Access Token` e `App Secret` (salvos cifrados em AES-256-GCM no banco `esp32.whatsapp_config`, nunca na flash do ESP32);
   - o **modo de resposta** (exigir gatilho como `"Agente"` / `"CanalQb"` ou responder qualquer mensagem do número autorizado);
   - a **allowlist** com o(s) segundo(s) número(s) autorizado(s) em formato E.164 (ex.: `5511999999999`).
3. Quando alguém envia mensagem para o número do bot:
   - a Meta chama `whatsapp-webhook` no Supabase;
   - o webhook valida `X-Hub-Signature-256` (HMAC-SHA256) e deduplica por `wa_message_id`;
   - **números fora da allowlist são ignorados silenciosamente** (nenhuma resposta é enviada);
   - se o número estiver autorizado (com tratamento automático do 9º dígito brasileiro) e passar pelo gatilho configurado, o agente gera a resposta com histórico recente das últimas 6 trocas, envia pelo WhatsApp e sincroniza a sessão em `CanalQb_AI/sessoes/whatsapp-<numero>.json` no Google Drive do administrador (quando conectado).

## Passo 1 — Publicar migração e Edge Functions no Supabase

Com um **Personal Access Token (PAT)** válido do Supabase em `leitura/dados_faltantes.txt` (ou via `supabase login`):

```bash
# 1. Aplicar migracao 0011_whatsapp.sql
python ferramentas/sb_admin.py --file supabase/migrations/0011_whatsapp.sql

# 2. (Opcional) Definir chave dedicada de criptografia dos tokens do WhatsApp
supabase secrets set WHATSAPP_TOKEN_KEY="<chave-aleatoria-32-bytes>" --project-ref <PROJECT_REF>

# 3. Publicar as duas Edge Functions
supabase functions deploy whatsapp-config --project-ref <PROJECT_REF>
supabase functions deploy whatsapp-webhook --no-verify-jwt --project-ref <PROJECT_REF>
```

> **Importante:** `whatsapp-webhook` **precisa** de `--no-verify-jwt` porque a Meta envia as requisições diretamente sem cabeçalho JWT do Supabase; a autenticação das requisições da Meta é feita pelo `Verify Token` (no `GET`) e pela assinatura `X-Hub-Signature-256` com o `App Secret` (no `POST`).

## Passo 2 — Criar o app na Meta (WhatsApp Cloud API)

1. Acesse [developers.facebook.com](https://developers.facebook.com/) → **Meus Aplicativos** → **Criar aplicativo** → **Outro** → **Negócios (Business)**.
2. Adicione o produto **WhatsApp** ao aplicativo.
3. Em **WhatsApp → Configuração da API**:
   - Copie o **Identificador do número de telefone** (`Phone Number ID`).
   - Para produção, crie um **Usuário do Sistema (System User)** no Gerenciador de Negócios com permissão `whatsapp_business_messaging` e `whatsapp_business_management` e gere um **Token Permanente** (o token temporário da tela de testes expira em 24h).
4. Em **Configurações do aplicativo → Básico**:
   - Copie a **Chave secreta do aplicativo** (`App Secret`) para validar `X-Hub-Signature-256`.

## Passo 3 — Configurar no ESP32 e ativar o Webhook

1. Abra `https://esp32.canalqb.com.br/` com a conta **administrador** conectada ao Google Drive.
2. Vá em **Configurações → WhatsApp**.
3. Preencha `Phone Number ID`, `Access Token`, `App Secret`, escolha o **Modo de resposta**, ative a opção **Ativar respostas automáticas** e clique em **Salvar configuração**.
4. Copie a **URL do Webhook** e o **Verify Token** exibidos na tela.
5. No painel da Meta (**WhatsApp → Configuração → Webhook → Editar**):
   - Cole a **URL de callback** e o **Token de verificação**;
   - Clique em **Verificar e salvar**;
   - Em **Campos do webhook**, assine **`messages`**.
6. De volta no ESP32, adicione o **segundo número autorizado** (DDI + DDD + número, ex.: `5511999999999`), clique em **Testar conexão Meta** e depois em **Testar envio** (ou mande uma mensagem do segundo número para o número do bot).

## Segurança (R05 / R06)

- Nenhum token da Meta fica no repositório ou na flash/NVS do ESP32.
- `whatsapp-config` valida dispositivo (`authDevice`) e administrador (`admin_email`) no servidor.
- Todas as tabelas (`whatsapp_config`, `whatsapp_allowed_numbers`, `whatsapp_messages`) têm RLS habilitado com acesso restrito a `service_role`.
- Respostas longas (> 3.800 caracteres) são divididas automaticamente para respeitar o limite da Cloud API (4.096 caracteres).
