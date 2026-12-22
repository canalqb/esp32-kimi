// ai-router: recebe um pedido do dispositivo e chama o provedor/modelo escolhido,
// com cadeia de fallback se o provedor estiver sobrecarregado ou fora do ar.
// As chaves dos provedores ficam SOMENTE aqui no servidor (secrets das Edge Functions).
// POST { model?, agent?, messages: [{role, content}], temperature?, max_tokens? }
import { authDevice, cors, db, json, log } from '../_shared/util.ts';
import { decryptUserSecret } from '../_shared/secrets.ts';

const KEY_ENV: Record<string, string> = {
  nvidia_nim: 'NVIDIA_API_KEY',
  gemini: 'GEMINI_API_KEY',
  ollama_cloud: 'OLLAMA_CLOUD_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  tokenrouter: 'TOKENROUTER_API_KEY',
  deepinfra: 'DEEPINFRA_API_KEY',
};

// Fallbacks rapidos e confiaveis (tentados logo apos o modelo escolhido pelo usuario).
const FAST_FALLBACKS = [
  { provider: 'gemini', model: 'gemini-2.5-flash' },
  { provider: 'deepseek', model: 'deepseek-chat' },
  { provider: 'tokenrouter', model: 'deepseek/deepseek-v4.1-flash-1017-free' },
];

// Cadeia secundaria (NVIDIA NIM e demais modelos do catalogo).
const CHAIN = [
  'moonshotai/kimi-k3.1-pro',
  'minimaxai/minimax-m3.1-flash',
  'qwen/qwen4-35b-a3b',
  'poolside/laguna-xs-2.1',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'nvidia/nemotron-3.5-super-vl-120b-a12b',
  'stepfun-ai/step-5-preview',
];

const PRIMARY_TIMEOUT_MS = 12000;   // modelo escolhido pelo usuario (cai rapido se travar)
const FALLBACK_TIMEOUT_MS = 10000;  // cada fallback subsequente
const TOTAL_BUDGET_MS = 34000;      // limite total bem abaixo dos 65s do ESP32/Caddy
const COOLDOWN_MS = 300000;         // 5 min sem tentar um modelo que falhou

const downUntil = new Map<string, number>();

type Candidate = { provider: any; modelId: string; label: string };

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);
  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const device = auth.device;

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }
  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (!messages.length) return json({ ok: false, error: 'messages e obrigatorio' }, 400);

  const cid = String(body.client_id || 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'default';
  const { data: providers } = await db.from('ai_providers').select('*').eq('is_active', true);
  const { data: models } = await db.from('ai_models').select('*').eq('status', 'active');
  const { data: userCreds } = await db
    .from('user_model_credentials')
    .select('provider_id, encrypted_key')
    .eq('user_id', device.id)
    .eq('client_id', cid)
    .eq('is_active', true);
  const userKeyEntries = await Promise.all(
    (userCreds || []).map(async (c: any) => {
      const key = await decryptUserSecret(c.encrypted_key);
      return [c.provider_id, key] as [string, string];
    }),
  );
  const userKeyByProv = new Map<string, string>(
    userKeyEntries.filter(([, key]) => !!key),
  );
  const provBySlug = new Map<string, any>((providers || []).map((p: any) => [p.slug, p]));
  const provById = new Map<string, any>((providers || []).map((p: any) => [p.id, p]));
  const modelsById = new Map<string, any>((models || []).map((m: any) => [m.model_id, m]));

  const resolveKey = (p: any): string | undefined => {
    if (p.auth_type === 'none') return undefined;
    const uk = userKeyByProv.get(p.id);
    if (uk) return uk;
    const env = KEY_ENV[p.slug];
    return env ? Deno.env.get(env) : undefined;
  };
  const hasKey = (p: any) => p.auth_type === 'none' || !!resolveKey(p);

  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  const add = (modelId: string, providerSlug?: string) => {
    const row = modelsById.get(modelId);
    const provider = row ? provById.get(row.provider_id) : provBySlug.get(providerSlug || '');
    if (!provider || !hasKey(provider)) return;
    const label = `${provider.slug}/${modelId}`;
    if (seen.has(label) || (downUntil.get(label) || 0) > Date.now()) return;
    seen.add(label);
    candidates.push({ provider, modelId, label });
  };

  const wanted = String(body.model || '').trim();
  if (wanted) add(wanted);                               // 1. modelo escolhido pelo usuario
  for (const x of FAST_FALLBACKS) add(x.model, x.provider); // 2. fallbacks rapidos e estaveis
  for (const id of CHAIN) add(id);                       // 3. demais modelos do catalogo

  if (!candidates.length) {
    return json({ ok: false, error: 'nenhum provedor/modelo disponivel no momento; tente em alguns minutos' }, 502);
  }

  const payloadBase: Record<string, unknown> = { messages, stream: false };
  if (body.temperature !== undefined) payloadBase.temperature = Number(body.temperature);
  if (body.max_tokens !== undefined) payloadBase.max_tokens = Number(body.max_tokens);
  if (body.top_p !== undefined) payloadBase.top_p = Number(body.top_p);

  const started = Date.now();
  const attempts: string[] = [];
  let lastError = 'falha desconhecida';

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const remaining = TOTAL_BUDGET_MS - (Date.now() - started);
    if (remaining < 3500) {
      lastError = 'orcamento de tempo esgotado';
      break;
    }
    const perAttempt = Math.min(i === 0 ? PRIMARY_TIMEOUT_MS : FALLBACK_TIMEOUT_MS, remaining - 500);
    const url = `${String(c.provider.base_url).replace(/\/+$/, '')}/chat/completions`;
    const apiKey = resolveKey(c.provider);
    const t0 = Date.now();
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify({ ...payloadBase, model: c.modelId }),
        signal: AbortSignal.timeout(perAttempt),
      });
      const text = await r.text();
      let data: any = null;
      try { data = JSON.parse(text); } catch (_) { data = null; }

      if (!r.ok) {
        const detail = typeof data?.error === 'string' ? data.error : (data?.message || text.slice(0, 160));
        lastError = `${c.label}: HTTP ${r.status} - ${detail}`;
        attempts.push(`${c.label} -> HTTP ${r.status}`);
        downUntil.set(c.label, Date.now() + COOLDOWN_MS);
        await log(device.id, 'warn', 'ai-router fallback', { model: c.label, status: r.status, detail: String(detail).slice(0, 300) });
        continue;
      }

      const content = data?.choices?.[0]?.message?.content ?? '';
      if (!String(content).trim()) {
        lastError = `${c.label}: resposta sem texto`;
        attempts.push(`${c.label} -> vazio`);
        downUntil.set(c.label, Date.now() + COOLDOWN_MS);
        await log(device.id, 'warn', 'ai-router fallback', { model: c.label, status: r.status, detail: 'resposta sem texto' });
        continue;
      }

      await log(device.id, 'info', 'ai-router ok', {
        provider: c.provider.slug, model: c.modelId, ms: Date.now() - t0,
        attempts, usage: data?.usage ?? null,
      });
      return json({
        ok: true,
        provider: c.provider.slug,
        model: c.modelId,
        content,
        usage: data?.usage ?? null,
        ms: Date.now() - started,
        attempts,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      lastError = `${c.label}: ${msg}`;
      attempts.push(`${c.label} -> ${msg.slice(0, 60)}`);
      downUntil.set(c.label, Date.now() + COOLDOWN_MS);
      await log(device.id, 'warn', 'ai-router fallback', { model: c.label, error: msg.slice(0, 300) });
    }
  }

  await log(device.id, 'error', 'ai-router esgotou todos os modelos', { attempts, error: lastError });
  return json({ ok: false, error: lastError, attempts }, 502);
});
