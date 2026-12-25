# Seguranca

Politica e auditoria de seguranca do repositorio, do firmware e do backend.

## Firmware

- Nenhum token de provedor de IA e nenhuma chave do Supabase no firmware. Apenas a URL das Edge Functions e a CA GTS Root R4 para validar o TLS do backend. A autenticacao usa o token de sessao do dispositivo obtido via `device-auth`.
- Comunicacao com o backend sempre por HTTPS com validacao de certificado (`WiFiClientSecure::setCACert`).
- Modo estacao expoe somente HTTPS (porta 443). O HTTP (porta 80) existe apenas no AP de configuracao.
- Certificado do dispositivo assinado por CA local (`CanalQb Local CA`), com SAN para `192.168.0.15`, `192.168.4.1` e `esp32.local`.
- Token de dispositivo aleatorio (32 bytes) guardado em NVS; no banco fica apenas o hash SHA-256 (`device_sessions`), com expiracao de 30 dias e revogacao a cada nova autenticacao.
- O portal de configuracao fica ativo apenas enquanto nao ha conexao bem-sucedida; apos conectar, o AP e encerrado.
- Reset de fabrica por botao fisico (GPIO0 por 3 s) ou `POST /api/reset`.
- Senha padrao do AP de provisionamento (`1234567890Qb`) e publica/documentada; o AP so existe antes da primeira conexao. Para producao, troque `AP_PASS` em `firmware/src/main.cpp` e `config/device-defaults.json`.

## Backend

- Schema dedicado `esp32` com RLS habilitado em todas as tabelas e acesso restrito a `service_role` (revogado de `anon` e `authenticated`, inclusive `USAGE` no schema desde a migracao `0014_security_hardening.sql`).
- Edge Functions usam `service_role` apenas no servidor; o cliente recebe somente o token de sessao do dispositivo.
- Chaves de provedores (`NVIDIA_API_KEY`, `GEMINI_API_KEY`, `OLLAMA_CLOUD_KEY`, `TOKENROUTER_API_KEY`, `DEEPSEEK_API_KEY`, `OPENROUTER_API_KEY`, `DEEPINFRA_API_KEY`) ficam nos secrets das Edge Functions.
- Portais/credenciais do admin: senha cifrada em AES-GCM no banco (`esp32.portal_credentials`) com `PORTAL_CREDENTIALS_KEY`; nunca retornada pela API nem gravada no Drive/firmware/HTML/logs. Ver `docs/PORTAL_CREDENTIALS.md`.
- Chaves de modelos dos usuarios (`user_model_credentials`): a partir do codigo local endurecido, sao cifradas em AES-256-GCM (`supabase/functions/_shared/secrets.ts`) usando `USER_KEYS_KEY` (recomendado) ou fallback derivado de `SUPABASE_SERVICE_ROLE_KEY`; o Drive recebe apenas `has_key`/`key_hint` em `config_modelos.json` (sem `api_key`).
- `ai-router` descriptografa chaves novas (`enc:v1:...`) e aceita valores legados em texto puro para transicao.

## Repositorio e GitHub

- Repositorios privados: `canalqb/esp32-kimi` (projeto) e `canalqb/hunter` (Supabase).
- Nunca versionar: `leitura/`, `referencias/`, `manuais/`, `technical-knowledge-data/`, `scratch/`, `secrets.local.txt`, `dados_faltantes.txt`, `firmware/certs/`, `firmware/src/certs.h`, arquivos `.pem`, `.key`, `.crt`, `.p12`, `.pfx`, `.env`, `.db`/`.sqlite`, chaves SSH, PDFs, backups e builds.
- `.gitignore` cobre esses padroes e permite apenas binarios em `releases/**/*.bin` (negacao explicita apos `*.bin`).
- `.gitattributes` marca binarios (`.bin`, `.ico`, `.pdf`, imagens, fontes) para o Git nao tentar diff.
- Verificacao automatica: `python ferramentas/security-check.py` (e workflow `.github/workflows/security-check.yml` em push/PR).
- Nunca commitar/pushar segredos; se um segredo vazar, **rotacione primeiro** (revogue token/chave) e so depois limpe o historico (`git filter-repo`/BFG) e forca-push.
- Nao use o token local de `leitura/dados_faltantes.txt` em CI nem em scripts versionados.
- `releases/` contem binarios do firmware (sem chaves/segredos; apenas URL/CA); confira `SHA256SUMS.txt`. O repositorio `canalqb/esp32-kimi` e publico desde 23/12/2026; nunca commitar segredos.

### Checklist antes de commit/push

1. `python ferramentas/security-check.py` retorna `OK` (0 criticos).
2. `git status --short` nao mostra `leitura/`, `referencias/`, `manuais/`, `technical-knowledge-data/`, `scratch/`, `*.bin` fora de `releases/`, certificados ou `.env`.
3. Nenhuma senha/token real em codigo, docs, notas de release ou exemplos.
4. `releases/vX.Y.Z/` tem `SHA256SUMS.txt`, `manifest.json` e `RELEASE_NOTES.md` atualizados.

### Configuracoes recomendadas no GitHub (conta/org `canalqb`)

- Ativar 2FA na conta e revisar sessoes, chaves SSH e PATs em Settings > Developer settings.
- Manter `canalqb/esp32-kimi` e `canalqb/hunter` privados e restringir colaboradores/forks.
- Ativar Secret scanning, Push protection e Dependabot alerts em Settings > Code security.
- Ativar Private vulnerability reporting em Settings > Security.
- Proteger a branch `main`: exigir PR, status check `Security Check`, bloquear force-push e exigir revisao.
- Revisar periodicamente GitHub Apps/OAuth apps autorizados e tokens de Actions.
- Se um token vazar, revogar/rotacionar primeiro e so depois limpar o historico do Git.

## Auditoria de 21/12/2026

- Nenhuma chave de provedor (`sk-`, `AIza`, `ghp_`, `github_pat_`, `AKIA`, `sb_secret_`, `sbp_`), chave privada ou senha de portal encontrada nos arquivos versionados nem no historico Git.
- O unico JWT que existia era a `SB_ANON_KEY` (role `anon`, chave publica de cliente protegida por RLS); removida do firmware na versao 0.8.39. `service_role` so aparece via `Deno.env.get`.
- E-mail pessoal removido de `PROJETO.md` e `referencias_solicitacoes.md` (substituido por `q***@gmail.com`); nunca constava do historico Git.
- `.gitignore` reforcado para WIFs (`wifs_*.txt`, `generate_wifs.py`, `wif_generation_artifact.md`), `ler.pdf`, `scratch/`, bancos, chaves SSH, `.p12/.pfx/.jks/.keystore`, backups e `.local`.
- Arquivos locais sensiveis (`wifs_0x1_to_0x5546F.txt` ~18,86 MB, `ler.pdf`, `leitura/`, `referencias/`, `manuais/`, `technical-knowledge-data/`) permanecem fora do Git.
- `ferramentas/security-check.py` e workflow do GitHub Actions adicionados.
- `docs/RELEASES.md`, `releases/README.md` e `ferramentas/novo-release-firmware.py` criados; release `v0.8.11` documentada em `releases/v0.8.11/`.

## Endurecimento de 23/12/2026

- Firmware 0.8.39: removida a `SB_ANON_KEY` e o cabecalho `apikey` das chamadas as Edge Functions (o gateway nao exige `apikey`; todas as funcoes usam `verify_jwt=false` e autenticacao propria por token de dispositivo).
- Migracao `0014_security_hardening.sql`: RLS habilitado nas tabelas `shared_project_*`, acesso concedido apenas a `service_role` e `USAGE` do schema `esp32` revogado de `anon` e `authenticated`.
- Repositorio tornado publico em 23/12/2026; segredos continuam fora do Git e o `security-check.py` permanece em 0 criticos.

## Endurecimento local (deploy pendente de autorizacao)

Alteracoes feitas no codigo local, ainda nao publicadas no Supabase:

| Funcao | Correcao |
|---|---|
| `model-sync` | Passou a exigir `POST` + `authDevice` (antes qualquer pessoa podia disparar sincronizacao). |
| `device-keys` | Cifra `encrypted_key` em AES-256-GCM (`USER_KEYS_KEY` ou fallback `SUPABASE_SERVICE_ROLE_KEY`) e nao grava mais `api_key` no Drive (`config_modelos.json` so leva `has_key`/`key_hint`). |
| `ai-router` | Descriptografa chaves `enc:v1:...` e mantem fallback para valores legados em texto puro. |
| `drive-oauth-start` / `drive-oauth-callback` | `return_url` validado por allowlist (HTTPS em `esp32.canalqb.com.br`, hosts locais/privados HTTP/HTTPS e `OAUTH_ALLOWED_ORIGINS`), bloqueando open redirect. |
| `device-auth` | Dispositivo existente exige o mesmo MAC salvo no banco; novo dispositivo exige `DEVICE_ENROLL_CODE` (registro fechado se o segredo nao existir). Compativel com o FW 0.8.11, que envia `mac`. |
| `drive-sessions` | Corrigidos IDOR: `delete_library` exige arquivo na pasta `biblioteca`; `load`/`append`/`delete` de sessao exigem arquivo em `sessoes` (ou nome no padrao de sessao); `project_edit` local exige owner; `project_delete` local exige pasta dentro de `CanalQb_AI/projetos` e owner se o projeto for compartilhado. |
| `ferramentas/win-update-agent.ps1` | Adicionados `-BindAddress` e `-Token`/`CANALQB_WIN_AGENT_TOKEN` (cabecalho `X-Agent-Token`); sem token continua compativel com o ESP32, mas emite aviso. |

### Secrets do Supabase (conferir no painel/CLI)

Obrigatorios/atuais: `SUPABASE_SERVICE_ROLE_KEY` (automatico), `NVIDIA_API_KEY`, `GEMINI_API_KEY`, `OLLAMA_CLOUD_KEY`, `TOKENROUTER_API_KEY`, `DEEPSEEK_API_KEY`, `OPENROUTER_API_KEY`, `DEEPINFRA_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`, `PORTAL_CREDENTIALS_KEY`.

Opcionais do orquestrador de documentos (`doc-job`): `GITHUB_TOKEN` (token com permissao de conteudo no repositorio de destino), `DOC_ANCHOR_GITHUB_REPO` (`owner/repo` padrao) e `DOC_ANCHOR_WEBHOOK_URL` (HTTPS). Sem esses secrets, a ancora fica apenas no Supabase (`esp32.doc_jobs`) e nada e publicado externamente. Nenhum desses valores vai para o firmware, painel ou knowledge.

Recomendados apos o deploy do endurecimento: `USER_KEYS_KEY` (32 bytes base64/aleatorios), `DEVICE_ENROLL_CODE` (codigo forte de provisionamento), `OAUTH_ALLOWED_ORIGINS` (opcional, origens extras separadas por virgula).

## Pendencias de seguranca (nao deployadas / firmware futuro)

1. **`tts` sem autenticacao (alto)**: qualquer pessoa com a `anon key` publica pode chamar a funcao e consumir a cota do Gemini. O frontend atual chama `TTS_URL` direto sem token; para exigir `authDevice` e preciso enviar o token do dispositivo no frontend (ou criar proxy/token de curta duracao) em um proximo firmware (ex.: 0.8.12) e publicar a funcao junto.
2. **`device-auth` (alto, mitigado parcialmente)**: o vinculo por MAC e o fechamento de novos registros reduzem o risco, mas um atacante que descubra `device_uid` + MAC na rede ainda pode tentar reivindicar o dispositivo. Proximo passo: segredo por dispositivo em NVS + aprovacao de provisionamento (migracao 0011 + FW 0.8.12). Antes de publicar o `device-auth` endurecido, defina `DEVICE_ENROLL_CODE`.
3. **Chaves legadas em texto puro (alto)**: apos publicar `device-keys`/`ai-router`, rotacione as chaves de provedores ja cadastradas, defina `USER_KEYS_KEY` e apague copias antigas de `CanalQb_AI/config/config_modelos.json` no Drive que ainda contenham `api_key`.
4. **Knowledge Agent local (medio)**: roda em `0.0.0.0:8772` sem `KNOWLEDGE_TOKEN` e o proxy do ESP32 nao envia token. Restrinja por firewall/rede local; para ativar token, atualizar o proxy no firmware e reiniciar o servico com `KNOWLEDGE_TOKEN`.
5. **Agente Windows 8768 (medio)**: sem token por padrao para manter compatibilidade com o ESP32; use `-Token`/`CANALQB_WIN_AGENT_TOKEN` e/ou restrinja a porta 8768 ao IP do ESP32 no firewall.
6. **`drive-sessions` e demais funcoes**: publicar as correcoes locais junto com as pendencias P1/P23 e revisar RLS/permissoes apos o deploy.
7. **Senha padrao do AP**: trocar em builds de producao se o provisionamento puder ser feito em ambiente controlado.

## Como reportar vulnerabilidade

- Use o **GitHub Private Vulnerability Reporting** (Settings > Security > Private vulnerability reporting) no repositorio privado `canalqb/esp32-kimi`.
- Nao abra issue publica com detalhes de exploracao, tokens ou dados pessoais.
- Informe versao do firmware, funcao/endpoint afetado e passos de reproducao sem incluir segredos reais.
