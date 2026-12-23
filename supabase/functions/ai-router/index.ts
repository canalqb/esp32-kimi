// ai-router: recebe um pedido do dispositivo e chama o provedor/modelo escolhido,
// com cadeia de fallback e streaming interno (timeout por TTFT + inatividade) para
// suportar pesquisas e criacoes extensas (ex.: posts Master Rules 9.6) sem cortar
// modelos saudaveis no meio da geracao.
// As chaves dos provedores ficam SOMENTE aqui no servidor (secrets das Edge Functions).
// POST { model?, agent?, messages: [{role, content}], temperature?, max_tokens?, long_task? }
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

const COOLDOWN_ERROR_MS = 300000;   // 5 min para erro HTTP/auth/5xx
const COOLDOWN_TIMEOUT_MS = 25000;  // 25 s para timeout (nao pune modelo saudavel por 5 min)
const MAX_REPLY_CHARS = 48000;      // limite seguro para JSON/RAM do ESP32

const LONG_TASK_RE = /\b(crie\s+um\s+post|criar\s+um\s+post|prompt\s*9\.?6|master\s*rules|artigo\s+completo|pesquisa\s+extensa|pesquisa\s+profunda|guia\s+completo|dossi[eê]|relat[oó]rio\s+completo|3000\s*palavras|texto\s+completo|manual\s+completo|documenta[cç][aã]o\s+completa|continue\s+exatamente|continuar\s+gera[cç][aã]o)\b|\{crie\s+um/i;

const downUntil = new Map<string, number>();

type Candidate = { provider: any; modelId: string; label: string };

function detectLongTask(body: Record<string, any>, messages: any[]): { isLong: boolean; explicitLong: boolean } {
  const explicitLong = body.long_task === true || Number(body.max_tokens || 0) > 3200;
  if (explicitLong) return { isLong: true, explicitLong: true };
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === 'user') {
      const txt = String(messages[i]?.content || '');
      if (LONG_TASK_RE.test(txt)) return { isLong: true, explicitLong: false };
      break;
    }
  }
  return { isLong: false, explicitLong: false };
}

type StreamResult = {
  ok: boolean;
  status: number;
  content: string;
  usage: any;
  finishReason: string;
  partial: boolean;
  error: string;
  timedOut: boolean;
};

async function callProviderStreaming(
  url: string,
  apiKey: string | undefined,
  payload: Record<string, unknown>,
  ttftMs: number,
  idleMs: number,
  deadlineMs: number,
  onDelta?: (delta: string) => void,
): Promise<StreamResult> {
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
        : (data?.error?.message || data?.message || text.slice(0, 180));
      return { ok: false, status, content: '', usage: null, finishReason: '', partial: false, error: `HTTP ${status} - ${detail}`, timedOut: false };
    }

    // Provedor respondeu JSON direto (nao-streaming): usa o idle timeout (nao o TTFT),
    // pois a geracao inteira chega de uma vez antes do corpo ser lido.
    if (!ctype.includes('text/event-stream') || !r.body) {
      resetTimer(idleMs, 'idle_timeout');
      const text = await r.text();
      let data: any = null;
      try { data = JSON.parse(text); } catch (_) { data = null; }
      const c = String(data?.choices?.[0]?.message?.content ?? '');
      const fr = String(data?.choices?.[0]?.finish_reason ?? '');
      const capped = c.length > MAX_REPLY_CHARS;
      const finalContent = capped ? c.slice(0, MAX_REPLY_CHARS) : c;
      if (finalContent && onDelta) onDelta(finalContent);
      return {
        ok: !!finalContent.trim(),
        status,
        content: finalContent,
        usage: data?.usage ?? null,
        finishReason: capped ? 'size_cap' : fr,
        partial: capped || fr === 'length',
        error: finalContent.trim() ? '' : 'resposta sem texto',
        timedOut: false,
      };
    }

    // Leitura SSE em streaming com reset de inatividade por chunk
    const reader = r.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let sizeCapped = false;

    const processSseLine = (rawLine: string): boolean => {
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
        const room = MAX_REPLY_CHARS - content.length;
        const piece = delta.length > room ? delta.slice(0, Math.max(0, room)) : delta;
        if (piece.length) {
          content += piece;
          if (onDelta) onDelta(piece);
        }
        if (content.length >= MAX_REPLY_CHARS) {
          content = content.slice(0, MAX_REPLY_CHARS);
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
          for (const rawLine of buf.split('\n')) processSseLine(rawLine);
        }
        break;
      }
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      let sawDone = false;
      for (const rawLine of lines) {
        if (processSseLine(rawLine)) {
          sawDone = true;
          break;
        }
      }
      if (sizeCapped) {
        try { await reader.cancel(); } catch (_) {}
        break;
      }
      if (sawDone) break;
    }

    if (!content.trim()) {
      return { ok: false, status, content: '', usage, finishReason, partial: false, error: 'resposta sem texto', timedOut: false };
    }
    const partial = sizeCapped || finishReason === 'length' || (!finishReason && content.length > 800);
    return { ok: true, status, content, usage, finishReason: finishReason || (partial ? 'truncated' : 'stop'), partial, error: '', timedOut: false };
  } catch (e) {
    const timedOut = abortReason === 'ttft_timeout' || abortReason === 'idle_timeout' || abortReason === 'time_budget' || (e instanceof Error && e.name === 'AbortError');
    // Preserva conteudo substancial ja gerado em vez de descartar todo o post!
    if (content.trim().length >= 500) {
      return {
        ok: true,
        status: status || 200,
        content,
        usage,
        finishReason: abortReason || 'time_budget',
        partial: true,
        error: '',
        timedOut,
      };
    }
    const msg = abortReason
      ? `timeout (${abortReason})`
      : (e instanceof Error ? e.message : String(e));
    return { ok: false, status, content: '', usage: null, finishReason: '', partial: false, error: msg, timedOut };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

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

  const { isLong, explicitLong } = detectLongTask(body, messages);
  // Orcamento seguro: 84s quando cliente envia long_task (FW 0.8.29 timeout 95s / Cloudflare 100s);
  // 62s/52s para respostas normais (FW 0.8.29 timeout 75s). O idle timeout foi ampliado
  // (40s em tarefas longas / 30s no chat normal) para modelos que fazem pausas longas
  // entre tokens (raciocinio) nao serem abortados e cair em fallback ate esgotar o tempo.
  const totalBudgetMs = explicitLong ? 84000 : (isLong ? 62000 : 52000);
  const ttftPrimaryMs = isLong ? 24000 : 20000;
  const ttftFallbackMs = isLong ? 18000 : 15000;
  const idleMs = isLong ? 40000 : 30000;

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

  const payloadBase: Record<string, unknown> = { messages };
  if (body.temperature !== undefined) payloadBase.temperature = Number(body.temperature);
  let maxTok = body.max_tokens !== undefined ? Number(body.max_tokens) : 3200;
  if (!Number.isFinite(maxTok) || maxTok < 64) maxTok = 3200;
  if (isLong && maxTok <= 3200) maxTok = 6000;
  if (maxTok > 8192) maxTok = 8192;
  payloadBase.max_tokens = maxTok;
  if (body.top_p !== undefined) payloadBase.top_p = Number(body.top_p);

  const started = Date.now();
  const deadline = started + totalBudgetMs;
  const attempts: string[] = [];
  let lastError = 'falha desconhecida';
  const wantStream = body.stream === true;

  if (wantStream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        const emitRaw = (txt: string) => {
          if (closed) return;
          try { controller.enqueue(encoder.encode(txt)); } catch (_) { closed = true; }
        };
        const emit = (obj: Record<string, unknown>) => emitRaw(`data: ${JSON.stringify(obj)}\n\n`);

        // Padding inicial para desabilitar buffering intermediario (Deno/ESP32/Cloudflare)
        emitRaw(`: ${' '.repeat(256)}\n\n`);
        emit({ type: 'status', stage: 'connecting', long_task: isLong });

        for (let i = 0; i < candidates.length; i++) {
          if (closed) break;
          const c = candidates[i];
          const remaining = deadline - Date.now();
          if (remaining < 4000) {
            lastError = 'orcamento de tempo esgotado';
            break;
          }
          const ttft = Math.min(i === 0 ? ttftPrimaryMs : ttftFallbackMs, remaining - 1000);
          const url = `${String(c.provider.base_url).replace(/\/+$/, '')}/chat/completions`;
          const apiKey = resolveKey(c.provider);
          const t0 = Date.now();

          const reqPayload: Record<string, unknown> = { ...payloadBase, model: c.modelId };
          if (c.provider.slug === 'gemini' && isLong) {
            reqPayload.max_tokens = Math.max(Number(payloadBase.max_tokens || 6000), 16384);
            if (/gemini-2\.5/i.test(c.modelId)) reqPayload.reasoning_effort = 'low';
          }

          emit({ type: 'status', stage: 'connecting', provider: c.provider.slug, model: c.modelId });

          let pendingDelta = '';
          let lastFlush = Date.now();
          let emittedChars = 0;
          const flushDelta = (force = false) => {
            if (!pendingDelta) return;
            const now = Date.now();
            if (force || pendingDelta.length >= 48 || (now - lastFlush) >= 85) {
              emittedChars += pendingDelta.length;
              emit({ type: 'delta', d: pendingDelta, chars: emittedChars });
              pendingDelta = '';
              lastFlush = now;
            }
          };

          const res = await callProviderStreaming(
            url,
            apiKey,
            reqPayload,
            ttft,
            idleMs,
            deadline - 500,
            (piece) => {
              pendingDelta += piece;
              flushDelta(false);
            },
          );
          flushDelta(true);

          if (res.ok) {
            await log(device.id, 'info', 'ai-router ok', {
              provider: c.provider.slug,
              model: c.modelId,
              ms: Date.now() - t0,
              long_task: isLong,
              stream: true,
              partial: res.partial,
              finish_reason: res.finishReason,
              chars: res.content.length,
              attempts,
              usage: res.usage ?? null,
            });
            emit({
              type: 'done',
              ok: true,
              provider: c.provider.slug,
              model: c.modelId,
              partial: res.partial,
              finish_reason: res.finishReason || 'stop',
              chars: res.content.length,
              ms: Date.now() - started,
            });
            try { controller.close(); } catch (_) {}
            closed = true;
            return;
          }

          if (emittedChars > 0) {
            emit({ type: 'reset' });
          }
          lastError = `${c.label}: ${res.error}`;
          attempts.push(`${c.label} -> ${res.error.slice(0, 60)}`);
          downUntil.set(c.label, Date.now() + (res.timedOut ? COOLDOWN_TIMEOUT_MS : COOLDOWN_ERROR_MS));
          await log(device.id, 'warn', 'ai-router fallback', {
            model: c.label,
            status: res.status,
            timed_out: res.timedOut,
            stream: true,
            detail: res.error.slice(0, 300),
          });
        }

        await log(device.id, 'error', 'ai-router esgotou todos os modelos', { attempts, error: lastError, long_task: isLong, stream: true });
        emit({ type: 'done', ok: false, error: lastError, attempts });
        try { controller.close(); } catch (_) {}
        closed = true;
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        ...cors,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    });
  }

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const remaining = deadline - Date.now();
    if (remaining < 4000) {
      lastError = 'orcamento de tempo esgotado';
      break;
    }
    const ttft = Math.min(i === 0 ? ttftPrimaryMs : ttftFallbackMs, remaining - 1000);
    const url = `${String(c.provider.base_url).replace(/\/+$/, '')}/chat/completions`;
    const apiKey = resolveKey(c.provider);
    const t0 = Date.now();

    const reqPayload: Record<string, unknown> = { ...payloadBase, model: c.modelId };
    // Gemini 2.5 contabiliza tokens de pensamento (thinking) dentro de max_tokens;
    // em tarefas extensas, amplia max_tokens e usa reasoning_effort baixo para nao cortar o texto.
    if (c.provider.slug === 'gemini' && isLong) {
      reqPayload.max_tokens = Math.max(Number(payloadBase.max_tokens || 6000), 16384);
      if (/gemini-2\.5/i.test(c.modelId)) reqPayload.reasoning_effort = 'low';
    }

    const res = await callProviderStreaming(
      url,
      apiKey,
      reqPayload,
      ttft,
      idleMs,
      deadline - 500,
    );

    if (res.ok) {
      await log(device.id, 'info', 'ai-router ok', {
        provider: c.provider.slug,
        model: c.modelId,
        ms: Date.now() - t0,
        long_task: isLong,
        partial: res.partial,
        finish_reason: res.finishReason,
        chars: res.content.length,
        attempts,
        usage: res.usage ?? null,
      });
      return json({
        ok: true,
        provider: c.provider.slug,
        model: c.modelId,
        content: res.content,
        partial: res.partial,
        finish_reason: res.finishReason || 'stop',
        usage: res.usage ?? null,
        ms: Date.now() - started,
        attempts,
      });
    }

    lastError = `${c.label}: ${res.error}`;
    attempts.push(`${c.label} -> ${res.error.slice(0, 60)}`);
    downUntil.set(c.label, Date.now() + (res.timedOut ? COOLDOWN_TIMEOUT_MS : COOLDOWN_ERROR_MS));
    await log(device.id, 'warn', 'ai-router fallback', {
      model: c.label,
      status: res.status,
      timed_out: res.timedOut,
      detail: res.error.slice(0, 300),
    });
  }

  await log(device.id, 'error', 'ai-router esgotou todos os modelos', { attempts, error: lastError, long_task: isLong });
  return json({ ok: false, error: lastError, attempts }, 502);
});
