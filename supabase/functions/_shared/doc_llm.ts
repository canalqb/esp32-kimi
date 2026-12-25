// doc_llm.ts: cliente LLM dedicado ao orquestrador de documentos.
// Diferente do ai-router (voltado ao chat com streaming curto), aqui as chamadas
// sao de fundo, com max_tokens alto (16384+), timeouts generosos e preservacao
// de conteudo parcial para checkpoint/continuacao.

import { db, log } from './util.ts';
import { decryptUserSecret } from './secrets.ts';

const KEY_ENV: Record<string, string> = {
  nvidia_nim: 'NVIDIA_API_KEY',
  gemini: 'GEMINI_API_KEY',
  ollama_cloud: 'OLLAMA_CLOUD_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  tokenrouter: 'TOKENROUTER_API_KEY',
  deepinfra: 'DEEPINFRA_API_KEY',
};

const FAST_FALLBACKS = [
  { provider: 'gemini', model: 'gemini-2.5-flash' },
  { provider: 'gemini', model: 'gemini-flash-lite-latest' },
];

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

const MAX_CONTENT_CHARS = 300000;
const downUntil = new Map<string, number>();
const keyDownUntil = new Map<string, number>();

type Candidate = { provider: any; modelId: string; keys: string[]; label: string };

export type LlmMessage = { role: string; content: string };
export type LlmResult = {
  ok: boolean;
  content: string;
  finishReason: string;
  partial: boolean;
  provider: string;
  model: string;
  error: string;
  attempts: string[];
  timedOut: boolean;
  usage: any;
};

function keyTag(providerId: string, key: string): string {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${providerId}:${(h >>> 0).toString(36)}`;
}

function isKeyFailure(status: number, error: string): boolean {
  if (status === 401 || status === 402 || status === 403 || status === 429) return true;
  const e = String(error || '').toLowerCase();
  return /(api[\s_-]?key|invalid key|unauthorized|forbidden|quota|rate[\s_-]?limit|too many requests|insufficient|billing|credit|exceeded|limit reached|resource_exhausted)/.test(e);
}

function cleanClientId(v: unknown): string {
  return String(v || 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'default';
}

async function resolveCandidates(deviceId: string, clientId: string, wantedModel: string): Promise<Candidate[]> {
  const cid = cleanClientId(clientId);
  const [{ data: providers }, { data: models }, { data: userCreds }] = await Promise.all([
    db.from('ai_providers').select('*').eq('is_active', true),
    db.from('ai_models').select('*').eq('status', 'active'),
    db
      .from('user_model_credentials')
      .select('id, provider_id, encrypted_key, created_at')
      .eq('user_id', deviceId)
      .eq('client_id', cid)
      .eq('is_active', true)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true }),
  ]);
  const provBySlug = new Map<string, any>((providers || []).map((p: any) => [p.slug, p]));
  const provById = new Map<string, any>((providers || []).map((p: any) => [p.id, p]));
  const modelsById = new Map<string, any>((models || []).map((m: any) => [m.model_id, m]));
  const encByProv = new Map<string, string[]>();
  for (const c of userCreds || []) {
    if (!c?.encrypted_key) continue;
    const arr = encByProv.get(c.provider_id) || [];
    arr.push(String(c.encrypted_key));
    encByProv.set(c.provider_id, arr);
  }
  const keyCache = new Map<string, string[]>();
  const keysFor = async (p: any): Promise<string[]> => {
    if (p.auth_type === 'none') return [];
    const cached = keyCache.get(p.id);
    if (cached) return cached;
    const out: string[] = [];
    const seen = new Set<string>();
    for (const enc of encByProv.get(p.id) || []) {
      const key = await decryptUserSecret(enc);
      if (key && !seen.has(key)) {
        seen.add(key);
        out.push(key);
      }
    }
    if (!out.length) {
      const env = KEY_ENV[p.slug];
      const envKey = env ? Deno.env.get(env) : '';
      if (envKey) out.push(envKey);
    }
    keyCache.set(p.id, out);
    return out;
  };
  const hasKey = (p: any) => {
    if (p.auth_type === 'none') return true;
    if ((encByProv.get(p.id) || []).length > 0) return true;
    const env = KEY_ENV[p.slug];
    return !!(env && Deno.env.get(env));
  };
  const out: Candidate[] = [];
  const seen = new Set<string>();
  const add = async (modelId: string, providerSlug?: string) => {
    const row = modelsById.get(modelId);
    const provider = row ? provById.get(row.provider_id) : provBySlug.get(providerSlug || '');
    if (!provider || !hasKey(provider)) return;
    const label = `${provider.slug}/${modelId}`;
    if (seen.has(label) || (downUntil.get(label) || 0) > Date.now()) return;
    seen.add(label);
    out.push({ provider, modelId, keys: await keysFor(provider), label });
  };
  const wanted = String(wantedModel || '').trim();
  if (wanted) await add(wanted);
  for (const x of FAST_FALLBACKS) await add(x.model, x.provider);
  for (const id of CHAIN) await add(id);
  return out;
}

type ProviderResult = {
  ok: boolean;
  status: number;
  content: string;
  finishReason: string;
  partial: boolean;
  error: string;
  timedOut: boolean;
  usage: any;
};

async function callProvider(opts: {
  url: string;
  apiKey: string | undefined;
  payload: Record<string, unknown>;
  ttftMs: number;
  idleMs: number;
  deadlineMs: number;
}): Promise<ProviderResult> {
  const { url, apiKey, payload, ttftMs, idleMs, deadlineMs } = opts;
  const ctrl = new AbortController();
  let abortReason = '';
  let timer: ReturnType<typeof setTimeout> | null = null;
  const resetTimer = (ms: number, reason: string) => {
    if (timer) clearTimeout(timer);
    const left = deadlineMs - Date.now();
    const wait = Math.max(500, Math.min(ms, left));
    timer = setTimeout(() => {
      abortReason = left <= ms ? 'time_budget' : reason;
      ctrl.abort();
    }, wait);
  };
  let content = '';
  let usage: any = null;
  let finishReason = '';
  let status = 0;
  try {
    resetTimer(ttftMs, 'ttft_timeout');
    const r = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({ ...payload, stream: true }),
      signal: ctrl.signal,
    });
    status = r.status;
    const ctype = (r.headers.get('content-type') || '').toLowerCase();
    if (!r.ok) {
      const text = await r.text().catch(() => '');
      let data: any = null;
      try { data = JSON.parse(text); } catch (_) { data = null; }
      const detail = typeof data?.error === 'string'
        ? data.error
        : (data?.error?.message || data?.message || text.slice(0, 240));
      return { ok: false, status, content: '', finishReason: '', partial: false, error: `HTTP ${status} - ${detail}`, timedOut: false, usage: null };
    }
    if (!ctype.includes('text/event-stream') || !r.body) {
      resetTimer(idleMs, 'idle_timeout');
      const text = await r.text();
      let data: any = null;
      try { data = JSON.parse(text); } catch (_) { data = null; }
      const msg = data?.choices?.[0]?.message || {};
      const c = String(msg?.content ?? '');
      const fr = String(data?.choices?.[0]?.finish_reason ?? '');
      const capped = c.length > MAX_CONTENT_CHARS;
      const finalContent = capped ? c.slice(0, MAX_CONTENT_CHARS) : c;
      return {
        ok: !!finalContent.trim(),
        status,
        content: finalContent,
        finishReason: capped ? 'size_cap' : fr,
        partial: capped || fr === 'length',
        error: finalContent.trim() ? '' : 'resposta sem texto',
        timedOut: false,
        usage: data?.usage ?? null,
      };
    }
    const reader = r.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let sizeCapped = false;
    const processLine = (rawLine: string): boolean => {
      const line = rawLine.trim();
      if (!line || line.startsWith(':') || !line.startsWith('data:')) return false;
      const dataStr = line.slice(5).trim();
      if (dataStr === '[DONE]') return true;
      let obj: any = null;
      try { obj = JSON.parse(dataStr); } catch (_) { return false; }
      if (obj?.usage) usage = obj.usage;
      const ch = obj?.choices?.[0];
      if (!ch) return false;
      const delta = ch?.delta?.content;
      if (typeof delta === 'string' && delta.length) {
        const room = MAX_CONTENT_CHARS - content.length;
        const piece = delta.length > room ? delta.slice(0, Math.max(0, room)) : delta;
        content += piece;
        if (content.length >= MAX_CONTENT_CHARS) {
          content = content.slice(0, MAX_CONTENT_CHARS);
          sizeCapped = true;
          finishReason = 'size_cap';
          return true;
        }
      }
      if (ch?.finish_reason) finishReason = String(ch.finish_reason);
      return false;
    };
    while (true) {
      resetTimer(content.length ? idleMs : ttftMs, content.length ? 'idle_timeout' : 'ttft_timeout');
      const { value, done } = await reader.read();
      if (done) {
        buf += decoder.decode();
        if (buf.trim()) {
          for (const line of buf.split('\n')) processLine(line);
        }
        break;
      }
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      let sawDone = false;
      for (const line of lines) {
        if (processLine(line)) {
          sawDone = true;
          break;
        }
      }
      if (sizeCapped) {
        try { await reader.cancel(); } catch (_) { /* ignora */ }
        break;
      }
      if (sawDone) break;
    }
    if (!content.trim()) {
      return { ok: false, status, content: '', finishReason, partial: false, error: 'resposta sem texto', timedOut: false, usage };
    }
    const partial = sizeCapped || finishReason === 'length' || (!finishReason && content.length > 800);
    return {
      ok: true,
      status,
      content,
      finishReason: finishReason || (partial ? 'truncated' : 'stop'),
      partial,
      error: '',
      timedOut: false,
      usage,
    };
  } catch (e) {
    const timedOut = abortReason === 'ttft_timeout' || abortReason === 'idle_timeout' || abortReason === 'time_budget' || (e instanceof Error && e.name === 'AbortError');
    if (content.trim().length >= 200) {
      return {
        ok: true,
        status: status || 200,
        content,
        finishReason: abortReason || 'time_budget',
        partial: true,
        error: '',
        timedOut,
        usage,
      };
    }
    const msg = abortReason ? `timeout (${abortReason})` : (e instanceof Error ? e.message : String(e));
    return { ok: false, status, content: '', finishReason: '', partial: false, error: msg, timedOut, usage: null };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function completeLong(opts: {
  deviceId: string;
  clientId?: string;
  model?: string;
  messages: LlmMessage[];
  maxTokens?: number;
  temperature?: number;
  deadlineMs: number;
  ttftMs?: number;
  idleMs?: number;
  logLabel?: string;
}): Promise<LlmResult> {
  const started = Date.now();
  const attempts: string[] = [];
  const candidates = await resolveCandidates(opts.deviceId, opts.clientId || 'default', opts.model || '');
  if (!candidates.length) {
    return {
      ok: false,
      content: '',
      finishReason: '',
      partial: false,
      provider: '',
      model: '',
      error: 'nenhum provedor/modelo disponivel no momento',
      attempts,
      timedOut: false,
      usage: null,
    };
  }
  const requestedMax = Math.max(1024, Math.min(32768, Number(opts.maxTokens) || 16384));
  const ttftMs = opts.ttftMs || 30000;
  const idleMs = opts.idleMs || 60000;
  let lastError = 'falha desconhecida';

  for (const c of candidates) {
    const remaining = opts.deadlineMs - Date.now();
    if (remaining < 5000) {
      lastError = 'orcamento de tempo esgotado';
      break;
    }
    const url = `${String(c.provider.base_url).replace(/\/+$/, '')}/chat/completions`;
    const keySlots: (string | undefined)[] = c.provider.auth_type === 'none' ? [undefined] : c.keys;
    const nowKey = Date.now();
    const usable = keySlots.filter((k) => k === undefined || (keyDownUntil.get(keyTag(c.provider.id, k)) || 0) <= nowKey);
    if (!usable.length) {
      attempts.push(`${c.label} -> chaves em cooldown`);
      continue;
    }
    for (let ki = 0; ki < usable.length; ki++) {
      const apiKey = usable[ki];
      const keyLabel = usable.length > 1 ? ` chave ${ki + 1}/${usable.length}` : '';
      const reqPayload: Record<string, unknown> = {
        model: c.modelId,
        messages: opts.messages,
        max_tokens: requestedMax,
      };
      if (opts.temperature !== undefined) reqPayload.temperature = Number(opts.temperature);
      if (c.provider.slug === 'gemini') {
        reqPayload.max_tokens = Math.max(requestedMax, 16384);
        if (/gemini-2\.5/i.test(c.modelId)) reqPayload.reasoning_effort = 'low';
      }
      let res = await callProvider({
        url,
        apiKey,
        payload: reqPayload,
        ttftMs,
        idleMs,
        deadlineMs: opts.deadlineMs - 1000,
      });
      // Alguns provedores rejeitam max_tokens muito alto: repete com 8192.
      if (!res.ok && (res.status === 400 || res.status === 422) && /max_tokens|max_output|maximum.*tokens|too many tokens/i.test(res.error) && Number(reqPayload.max_tokens) > 8192) {
        reqPayload.max_tokens = 8192;
        res = await callProvider({
          url,
          apiKey,
          payload: reqPayload,
          ttftMs,
          idleMs,
          deadlineMs: opts.deadlineMs - 1000,
        });
      }
      if (res.ok) {
        await log(opts.deviceId, 'info', 'doc-job llm ok', {
          label: opts.logLabel || '',
          provider: c.provider.slug,
          model: c.modelId,
          chars: res.content.length,
          finish_reason: res.finishReason,
          partial: res.partial,
          ms: Date.now() - started,
          attempts,
        });
        return {
          ok: true,
          content: res.content,
          finishReason: res.finishReason,
          partial: res.partial,
          provider: c.provider.slug,
          model: c.modelId,
          error: '',
          attempts,
          timedOut: false,
          usage: res.usage,
        };
      }
      attempts.push(`${c.label}${keyLabel} -> ${res.error.slice(0, 100)}`);
      if (apiKey !== undefined && isKeyFailure(res.status, res.error)) {
        keyDownUntil.set(keyTag(c.provider.id, apiKey), Date.now() + (res.status === 429 ? 60000 : 300000));
      }
      break;
    }
    downUntil.set(c.label, Date.now() + 25000);
    lastError = attempts[attempts.length - 1] || lastError;
  }
  await log(opts.deviceId, 'error', 'doc-job llm falhou', {
    label: opts.logLabel || '',
    error: lastError,
    attempts,
    ms: Date.now() - started,
  });
  return {
    ok: false,
    content: '',
    finishReason: '',
    partial: false,
    provider: '',
    model: '',
    error: lastError,
    attempts,
    timedOut: false,
    usage: null,
  };
}
