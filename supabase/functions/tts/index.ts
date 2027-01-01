// tts: sintetiza voz humana (HD) com o Motor de Inteligencia Vocal.
// POST {
//   text?, chunks?, voice?, format? ('mp3'|'ogg'),
//   voice_config?, state?, context?, voice_ticket?
// } -> audio/mpeg (padrao) ou audio/ogg (Opus, voz WhatsApp)
//
// Por padrao preserva a identidade vocal atual (Gemini TTS + voz escolhida) e
// aplica direcao emocional/interpretacao por frase. Provedores configurados pelo
// usuario (Configuracoes > Inteligencia Vocal) sao usados quando habilitados.
import { authDevice, cors, db, json, sha256Hex } from '../_shared/util.ts';
import { bytesToBase64 } from '../_shared/audio.ts';
import { compactState } from '../_shared/voice/emotional_engine.ts';
import {
  describeDirection,
  resolveCapabilities,
  resolveDelivery,
} from '../_shared/voice/voice_director.ts';
import {
  loadDeviceGeminiKeys,
  prepareVoiceRun,
  synthesizePreparedVoiceRun,
} from '../_shared/voice/voice_orchestrator.ts';

function base64ToBytes(b64: string): Uint8Array {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function clampChunks(raw: string[], maxTotal: number): string[] {
  const out: string[] = [];
  let total = 0;
  for (const c of raw) {
    const clean = String(c || '').replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const room = maxTotal - total;
    if (room <= 0) break;
    const part = clean.length > room ? clean.slice(0, room).trim() : clean;
    if (!part) break;
    out.push(part);
    total += part.length + 1;
  }
  return out;
}

function encHeader(v: string): string {
  return encodeURIComponent(String(v || '')).slice(0, 320);
}

function audioResponse(
  bytes: Uint8Array,
  mime: string,
  opts: {
    voice: string;
    provider: string;
    model: string;
    cacheHit: boolean;
    direction?: any;
    resolved?: any;
    segments?: number;
    singingMode?: string;
    stateLine?: string;
    note?: string;
    durationMs?: number;
    chars?: number;
  },
): Response {
  const dir = opts.direction || {};
  const res = opts.resolved || {};
  return new Response(bytes, {
    status: 200,
    headers: {
      ...cors,
      'Access-Control-Expose-Headers':
        'X-TTS-Voice, X-TTS-Provider, X-TTS-Model, X-TTS-Cache, X-TTS-Duration-Ms, X-TTS-Chars, X-Voice-Emotion, X-Voice-Emotion-Label, X-Voice-Delivery, X-Voice-Delivery-Label, X-Voice-Intensity, X-Voice-Segments, X-Voice-Applied, X-Voice-Approximate, X-Voice-Singing, X-Voice-Provider, X-Voice-Model, X-Voice-State, X-Voice-Note',
      'Content-Type': mime || 'audio/mpeg',
      'Cache-Control': 'no-store',
      'X-TTS-Voice': opts.voice,
      'X-TTS-Provider': opts.provider,
      'X-TTS-Model': opts.model || opts.provider,
      'X-TTS-Cache': opts.cacheHit ? 'hit' : 'miss',
      'X-TTS-Duration-Ms': String(Math.max(0, Math.round(opts.durationMs || 0))),
      'X-TTS-Chars': String(Math.max(0, Math.round(opts.chars || 0))),
      'X-Voice-Emotion': String(dir.emotion || 'neutral'),
      'X-Voice-Emotion-Label': encHeader(String(dir.emotion_label || '')),
      'X-Voice-Delivery': String(dir.delivery || 'natural'),
      'X-Voice-Delivery-Label': encHeader(String(dir.delivery_label || '')),
      'X-Voice-Intensity': String(dir.intensity ?? dir.emotion_intensity ?? 0),
      'X-Voice-Segments': String(opts.segments ?? 0),
      'X-Voice-Applied': String(res.applied || dir.applied || 'native'),
      'X-Voice-Approximate': res.approximate || dir.approximate ? '1' : '0',
      'X-Voice-Singing': String(opts.singingMode || ''),
      'X-Voice-Provider': String(opts.provider || 'gemini'),
      'X-Voice-Model': String(opts.model || opts.provider || 'gemini'),
      'X-Voice-State': encHeader(String(opts.stateLine || '')),
      'X-Voice-Note': encHeader(String(opts.note || res.note || '')),
    },
  });
}

Deno.serve(async (req) => {
  try {
    return await handleRequest(req);
  } catch (e) {
    return json(
      { ok: false, error: `erro interno no motor vocal: ${(e instanceof Error ? e.message : String(e)).slice(0, 240)}` },
      500,
    );
  }
});

async function handleRequest(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);

  // Endurecimento P28: valida token de dispositivo quando enviado ou quando TTS_REQUIRE_AUTH=1
  const requireAuth = (Deno.env.get('TTS_REQUIRE_AUTH') || '').trim() === '1';
  const hasAuthHeader = !!(req.headers.get('authorization') || req.headers.get('x-device-token'));
  if (requireAuth || hasAuthHeader) {
    const auth = await authDevice(req);
    if ('error' in auth || !auth.device) return json({ ok: false, error: ('error' in auth && auth.error) || 'nao autorizado' }, 401);
  }

  const t0 = Date.now();
  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  const format = String(body.format || '').trim().toLowerCase() === 'ogg' ? 'ogg' : 'mp3';
  const rawChunks = Array.isArray(body.chunks)
    ? (body.chunks as unknown[]).map((c) => String(c || '').trim()).filter(Boolean).slice(0, 8)
    : [];
  const rawText = String(body.text || '').trim();
  const joined = rawChunks.length ? rawChunks.join(' ') : rawText;
  if (!joined) return json({ ok: false, error: 'text e obrigatorio' }, 400);
  const chunks = rawChunks.length ? clampChunks(rawChunks, 1200) : [];
  const text = (chunks.length ? chunks.join(' ') : joined).slice(0, 1200);

  const apiKey = Deno.env.get('GEMINI_API_KEY') || '';

  // 1) Prepara a direcao emocional (sem sintetizar) para calcular a chave de cache.
  const prep = await prepareVoiceRun({
    text,
    voice: body.voice,
    voice_config: body.voice_config,
    state: body.state,
    context: body.context,
    voice_ticket: body.voice_ticket,
    geminiKey: apiKey,
  });
  if (!prep.ok) return json({ ok: false, error: prep.error }, 400);
  const run = prep.run;
  const caps = resolveCapabilities(run.providerDef, run.providerCfg);
  const resolved = resolveDelivery(run.analysis.direction, run.config, caps);
  const dirDesc = describeDirection(run.analysis.direction, resolved);
  const stateLine = compactState(run.analysis.state);
  const providerId = run.providerDef.id;
  const modelId = run.providerCfg.model || run.providerDef.defaultModel;

  const VALID_FESTIVE = new Set(['ano_novo', 'natal', 'estadual', 'junino', 'carnaval', 'pascoa', 'celebracao']);
  const rawFestive = String(body.festive_theme || '').trim().toLowerCase();
  const festiveTheme = VALID_FESTIVE.has(rawFestive) ? (rawFestive as any) : undefined;

  // v5: inclui direcao emocional (emocao/interpretacao/estilo/efeitos), provedor/modelo e tema festivo.
  // v5 evita reutilizar audios antigos gerados com instrucoes lidas em voz alta.
  const cacheKey = await sha256Hex(
    `v5|${format}|${run.voice}|${providerId}|${modelId}|${run.signature}|${festiveTheme || ''}|${run.analysis.cleanedText}`,
  );

  // 2) Cache: evita gastar cota com textos/direcoes repetidos.
  try {
    const { data: row } = await db
      .from('tts_cache')
      .select('audio_b64,mime,provider')
      .eq('cache_key', cacheKey)
      .maybeSingle();
    if (row?.audio_b64) {
      const bytes = base64ToBytes(row.audio_b64);
      if (bytes.length) {
        db.from('tts_cache')
          .update({ last_used_at: new Date().toISOString() })
          .eq('cache_key', cacheKey)
          .then(() => {}, () => {});
        return audioResponse(bytes, row.mime || (format === 'ogg' ? 'audio/ogg' : 'audio/mpeg'), {
          voice: run.voice,
          provider: row.provider || providerId,
          model: modelId,
          cacheHit: true,
          direction: dirDesc,
          resolved,
          segments: run.analysis.segments.length,
          singingMode: run.analysis.direction.delivery === 'singing' && resolved.applied === 'prompt' ? 'prompt' : '',
          stateLine,
          note: resolved.note || '',
          durationMs: Date.now() - t0,
          chars: run.analysis.cleanedText.length,
        });
      }
    }
  } catch (_) { /* cache e opcional: segue para sintese */ }

  // 3) Sintese com o motor vocal (segmentos, provedor, fallback, pos-processamento).
  // Carrega chaves Gemini adicionais cadastradas para o dispositivo (rotacao em 429/cota).
  const geminiKeys = await loadDeviceGeminiKeys(run.deviceId, apiKey);
  let res;
  try {
    res = await synthesizePreparedVoiceRun(run, {
      format,
      geminiKey: apiKey,
      geminiKeys,
      kbps: format === 'mp3' ? 64 : 24,
      festiveTheme,
    });
  } catch (e) {
    return json(
      { ok: false, error: `falha na sintese: ${(e instanceof Error ? e.message : String(e)).slice(0, 240)}`, fallback: true },
      502,
    );
  }
  if (!res.ok || !res.bytes?.length) {
    return json({ ok: false, error: res.error || 'falha ao sintetizar audio', fallback: true }, 502);
  }

  // 4) Grava no cache (best-effort) e limpa registros antigos de vez em quando.
  // Nao grava quando o resultado veio do fallback gratuito (translate), para que a
  // voz principal volte automaticamente assim que a cota for liberada.
  if (res.provider !== 'translate') {
    try {
      await db.from('tts_cache').upsert(
        {
          cache_key: cacheKey,
          voice: run.voice,
          provider: res.provider || providerId,
          mime: res.mime || (format === 'ogg' ? 'audio/ogg' : 'audio/mpeg'),
          audio_b64: bytesToBase64(res.bytes),
          chars: run.analysis.cleanedText.length,
          last_used_at: new Date().toISOString(),
        },
        { onConflict: 'cache_key' },
      );
      if (Math.random() < 0.05) {
        const cutoff = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
        db.from('tts_cache').delete().lt('created_at', cutoff).then(() => {}, () => {});
      }
    } catch (_) { /* falha de cache nao impede a resposta */ }
  }

  const finalDir = describeDirection(res.direction, {
    delivery: res.direction.delivery,
    applied: res.applied,
    approximate: res.approximate,
    note: res.note,
  });
  return audioResponse(res.bytes, res.mime || (format === 'ogg' ? 'audio/ogg' : 'audio/mpeg'), {
    voice: run.voice,
    provider: res.provider,
    model: res.model,
    cacheHit: false,
    direction: finalDir,
    resolved: { applied: res.applied, approximate: res.approximate, note: res.note },
    segments: res.segments.length,
    singingMode: res.singing_mode || '',
    stateLine: compactState(res.state),
    note: res.note || '',
    durationMs: Date.now() - t0,
    chars: run.analysis.cleanedText.length,
  });
}
