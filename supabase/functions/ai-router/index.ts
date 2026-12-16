// ai-router: recebe um pedido do dispositivo e chama o provedor/modelo escolhido.
// As chaves dos provedores ficam SOMENTE aqui no servidor (secrets das Edge Functions).
// POST { model?, agent?, messages: [{role, content}], temperature?, max_tokens? }
import { authDevice, cors, db, json, log } from '../_shared/util.ts';

const KEY_ENV: Record<string, string> = {
  nvidia_nim: 'NVIDIA_API_KEY',
  gemini: 'GEMINI_API_KEY',
  ollama_cloud: 'OLLAMA_CLOUD_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  tokenrouter: 'TOKENROUTER_API_KEY',
  deepinfra: 'DEEPINFRA_API_KEY',
};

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

  // Descobre provedor + modelo
  let provider: any = null;
  let modelRow: any = null;
  const { data: providers } = await db.from('ai_providers').select('*').eq('is_active', true);
  const provBySlug = new Map<string, any>((providers || []).map((p: any) => [p.slug, p]));

  const wanted = String(body.model || '').trim();
  if (wanted) {
    const { data } = await db.from('ai_models').select('*').eq('model_id', wanted).eq('status', 'active').limit(1).maybeSingle();
    modelRow = data;
    if (modelRow) provider = (providers || []).find((p: any) => p.id === modelRow.provider_id);
  }
  if (!modelRow) {
    // padrao: Kimi K3 se ativo, senao o primeiro modelo NVIDIA ativo
    const { data: pref } = await db.from('ai_models').select('*').eq('model_id', 'moonshotai/kimi-k3.1-pro').eq('status', 'active').maybeSingle();
    modelRow = pref;
    if (!modelRow) {
      const { data: any1 } = await db.from('ai_models').select('*').eq('status', 'active').eq('source', 'nvidia_sync').limit(1).maybeSingle();
      modelRow = any1;
    }
    if (modelRow) provider = (providers || []).find((p: any) => p.id === modelRow.provider_id);
  }
  if (!modelRow || !provider) return json({ ok: false, error: 'nenhum modelo ativo disponivel; rode model-sync' }, 400);

  const envName = KEY_ENV[provider.slug];
  const apiKey = envName ? Deno.env.get(envName) : undefined;
  if (provider.auth_type !== 'none' && !apiKey) return json({ ok: false, error: `chave do provedor ${provider.slug} nao configurada` }, 500);

  const url = `${String(provider.base_url).replace(/\/+$/, '')}/chat/completions`;
  const payload: Record<string, unknown> = {
    model: modelRow.model_id,
    messages,
    stream: false,
  };
  if (body.temperature !== undefined) payload.temperature = Number(body.temperature);
  if (body.max_tokens !== undefined) payload.max_tokens = Number(body.max_tokens);
  if (body.top_p !== undefined) payload.top_p = Number(body.top_p);

  const t0 = Date.now();
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(90000),
    });
    const text = await r.text();
    let data: any = null;
    try {
      data = JSON.parse(text);
    } catch (_) {
      data = null;
    }
    if (!r.ok) {
      await log(device.id, 'error', 'ai-router falhou', { provider: provider.slug, model: modelRow.model_id, status: r.status, body: text.slice(0, 500) });
      return json({ ok: false, error: `provedor retornou HTTP ${r.status}`, detail: data ?? text.slice(0, 500) }, 502);
    }
    const content = data?.choices?.[0]?.message?.content ?? '';
    await log(device.id, 'info', 'ai-router ok', { provider: provider.slug, model: modelRow.model_id, ms: Date.now() - t0, usage: data?.usage ?? null });
    return json({
      ok: true,
      provider: provider.slug,
      model: modelRow.model_id,
      content,
      usage: data?.usage ?? null,
      ms: Date.now() - t0,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await log(device.id, 'error', 'ai-router excecao', { provider: provider.slug, model: modelRow.model_id, error: msg });
    return json({ ok: false, error: msg }, 502);
  }
});
