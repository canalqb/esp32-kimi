# Instalacao

## 1. Pre-requisitos

- PlatformIO Core (Python 3.15+) com framework Arduino ESP32 3.x.
- ESP32-S3 conectado na COM3 (USB-Serial/JTAG).
- Node.js 22+ com `npx` (Supabase CLI) e conta no GitHub.

## 2. Firmware

```bash
platformio run -d firmware            # compilar
platformio run -d firmware -t upload  # gravar (COM3)
```

## 3. Certificados TLS locais

Os arquivos em `firmware/certs/` nao sao versionados. Para recriar:

1. Gerar a CA `CanalQb Local CA` e a chave/certificado do dispositivo com SAN `IP:192.168.0.15, IP:192.168.4.1, DNS:esp32.local`.
2. Converter para `firmware/src/certs.h` (`DEVICE_CERT_PEM`, `DEVICE_KEY_PEM`).
3. Instalar `firmware/certs/ca.crt` como confiavel em cada dispositivo cliente:
   - Windows: `certutil -user -addstore Root firmware\certs\ca.crt`
   - Android: Configuracoes > Seguranca > Instalar certificado > Certificado CA
   - iOS: instalar perfil e ativar em Ajustes > Geral > Sobre > Ajustes de Confianca de Certificados.

## 4. Backend Supabase

```bash
npx supabase@latest functions deploy device-auth   --project-ref ouwaaeiqemiguqdmwnib --no-verify-jwt --yes
npx supabase@latest functions deploy device-config --project-ref ouwaaeiqemiguqdmwnib --no-verify-jwt --yes
npx supabase@latest functions deploy model-catalog --project-ref ouwaaeiqemiguqdmwnib --no-verify-jwt --yes
npx supabase@latest functions deploy model-sync    --project-ref ouwaaeiqemiguqdmwnib --no-verify-jwt --yes
npx supabase@latest functions deploy ai-router     --project-ref ouwaaeiqemiguqdmwnib --no-verify-jwt --yes
```

Segredos: `NVIDIA_API_KEY`, `GEMINI_API_KEY`, `OLLAMA_CLOUD_KEY`, `TOKENROUTER_API_KEY`, `DEEPSEEK_API_KEY`, `OPENROUTER_API_KEY`, `DEEPINFRA_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `PORTAL_CREDENTIALS_KEY`.
Recomendados apos o endurecimento: `USER_KEYS_KEY`, `DEVICE_ENROLL_CODE`, `OAUTH_ALLOWED_ORIGINS` (opcional).
Demais funcoes (`device-heartbeat`, `device-keys`, `drive-oauth-start`, `drive-oauth-callback`, `drive-status`, `drive-sessions`, `portal-credentials`, `tts`) seguem o mesmo comando de deploy.
A migracao inicial esta em `supabase/migrations/0001_init.sql`; as migracoes 0008-0010 estao em `supabase/migrations/`.
Antes de commitar/pushar, rode `python ferramentas/security-check.py` (ver `docs/SECURITY.md`).

## 5. Uso

1. Ligue o ESP32: AP `Inteligencia CanalQb` / `1234567890Qb`.
2. Abra `http://192.168.4.1/`, escolha a rede, informe a senha e conecte.
3. Aguarde o contador de 5 s e o reinicio.
4. Acesse `https://<ip>/` (agente) e `https://<ip>/config` (configuracoes).
