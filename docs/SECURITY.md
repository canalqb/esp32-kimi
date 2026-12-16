# Seguranca

## Firmware

- Nenhum token de provedor de IA no firmware. Apenas a URL das Edge Functions, a `anon key` publica do Supabase e a CA GTS Root R4 para validar o TLS do backend.
- Comunicacao com o backend sempre por HTTPS com validacao de certificado (`WiFiClientSecure::setCACert`).
- Modo estacao expoe somente HTTPS (porta 443). O HTTP (porta 80) existe apenas no AP de configuracao.
- Certificado do dispositivo assinado por CA local (`CanalQb Local CA`), com SAN para `192.168.0.15`, `192.168.4.1` e `esp32.local`.
- Token de dispositivo aleatorio (32 bytes) guardado em NVS; no banco fica apenas o hash SHA-256 (`device_sessions`), com expiracao de 30 dias e revogacao a cada nova autenticacao.
- O portal de configuracao fica ativo apenas enquanto nao ha conexao bem-sucedida; apos conectar, o AP e encerrado.
- Reset de fabrica por botao fisico (GPIO0 por 3 s) ou `POST /api/reset`.

## Backend

- Schema dedicado `esp32` com RLS habilitado e acesso restrito a `service_role` (revogado de `anon` e `authenticated`).
- Edge Functions usam `service_role` apenas no servidor; o cliente recebe somente o token de sessao do dispositivo.
- Chaves de provedores (`NVIDIA_API_KEY`, `GEMINI_API_KEY`, `OLLAMA_CLOUD_KEY`, `TOKENROUTER_API_KEY`, `DEEPSEEK_API_KEY`) ficam nos secrets das Edge Functions.
- Credenciais de usuarios de modelos (`user_model_credentials`) previstas para cofre criptografado.

## Repositorio

- Nunca versionar: `leitura/secrets.local.txt`, `leitura/dados_faltantes.txt`, `firmware/certs/`, `firmware/src/certs.h`, arquivos `.pem`, `.key`, `.crt`, `.env` e builds.
- Repositorios privados: `canalqb/esp32-kimi` (projeto) e `canalqb/hunter` (Supabase).
