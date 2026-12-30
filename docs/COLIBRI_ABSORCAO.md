# Absorcao Tecnologica do Projeto Colibri (#176 / P46)

Levantamento tecnico das tecnologias aproveitadas de `C:\Users\Qb\Desktop\colibri` diretamente na arquitetura em nuvem (Chat Web + WhatsApp) **sem necessidade de executar o Colibri como provedor local no PC do usuario**.

## 1. Tecnologias Absorvidas e Implementadas

| Origem no Colibri | Tecnologia / Padrao | Onde foi absorvido no CanalQb |
| --- | --- | --- |
| `ui/web.py` | Busca web gratuita sem API key (SearXNG opcional + fallback DuckDuckGo HTML com unwrap `uddg=`, snippets enxutos para economia de tokens e protecao SSRF contra IPs privados/loopback). | `supabase/functions/_shared/web_search.ts` + integrado ao Chat Web (`ai-router/index.ts` via UIUE) e ao WhatsApp (`whatsapp-webhook/index.ts`). |
| `ui/agents.py` + `decide` | Roteamento leve de intencoes/decisoes antes de acionar modelos pesados. | `supabase/functions/_shared/intent_engine.ts` e `core/intent_engine/interpreter.py` (UIUE). |
| `ui/responses_shim.py` | Normalizacao de respostas/tool-calls entre multiplos provedores OpenAI-compativeis com fallback resiliente. | `supabase/functions/ai-router/index.ts` (cadeia `PROVIDER_RANK` + fallbacks). |

## 2. O que NAO foi adotado (conforme orientacao)
- Execucao local de modelos MoE/GGUF em CPU no PC do usuario (mantemos 100% do processamento de IA na nuvem via Edge Functions + provedores configurados).
