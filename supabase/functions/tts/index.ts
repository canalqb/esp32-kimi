// tts: sintetiza voz humana neural (HD) usando Google Gemini TTS, com cache no Supabase.
// POST { text, voice?, chunks?, format? } -> audio/mpeg (padrao) ou audio/ogg (Opus, voz WhatsApp)
import { cors, db, json, sha256Hex } from '../_shared/util.ts';
import { bytesToBase64, concatPcmParts, synthesizeSpeechMp3, synthesizeSpeechPcm } from '../_shared/audio.ts';
import { encodePcmToOggOpus } from '../_shared/ogg_opus.ts';

const ALLOWED_VOICES = new Set([
  'Aoede',   // Feminina suave e natural
  'Kore',    // Feminina clara e firme
  'Leda',    // Feminina jovem e expressiva
  'Zephyr',  // Feminina leve e simpatica
  'Puck',    // Masculina natural e animada
  'Charon',  // Masculina informativa e calma
  'Orus',    // Masculina madura e firme
  'Fenrir',  // Masculina energetica
]);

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

function audioResponse(
  bytes: Uint8Array,
  mime: string,
  voice: string,
  provider: string,
  cacheHit: boolean,
  model = '',
): Response {
  return new Response(bytes, {
    status: 200,
    headers: {
      ...cors,
      'Content-Type': mime || 'audio/mpeg',
      'Cache-Control': 'no-store',
      'X-TTS-Voice': voice,
      'X-TTS-Provider': provider,
      'X-TTS-Model': model || provider,
      'X-TTS-Cache': cacheHit ? 'hit' : 'miss',
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);

  let body: Record<string, unknown> = {};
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
  const text = joined.slice(0, 1200);
  const chunks = rawChunks.length ? clampChunks(rawChunks, 1200) : [];

  const reqVoice = String(body.voice || 'Aoede').trim();
  const voiceName = ALLOWED_VOICES.has(reqVoice) ? reqVoice : 'Aoede';
  // v2 (MP3): ignora cache antigo do fallback generico do Google Tradutor.
  // v3 (OGG): separa o cache de voz Opus do cache MP3.
  const cacheKey = await sha256Hex(format === 'ogg' ? `v3|ogg|${voiceName}|${text}` : `v2|${voiceName}|${text}`);

  // 1) Cache: evita gastar a cota gratuita do Gemini TTS com textos repetidos.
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
        return audioResponse(
          bytes,
          row.mime || (format === 'ogg' ? 'audio/ogg' : 'audio/mpeg'),
          voiceName,
          row.provider || 'cache',
          true,
          row.provider || 'cache',
        );
      }
    }
  } catch (_) {
    /* cache e opcional: segue para sintese */
  }

  const apiKey = Deno.env.get('GEMINI_API_KEY') || '';
  let bytes: Uint8Array | null = null;
  let provider = 'gemini';
  let model = 'gemini';
  let mime = 'audio/mpeg';

  if (format === 'ogg') {
    // 2a) Sintese em PCM e codificacao OGG/Opus (voz nativa do WhatsApp).
    try {
      if (chunks.length > 1) {
        const results: Array<{ ok: boolean; pcm?: Uint8Array; rate?: number; error?: string; provider?: string; model?: string }> =
          new Array(chunks.length);
        let nextChunk = 0;
        const worker = async () => {
          while (true) {
            const idx = nextChunk++;
            if (idx >= chunks.length) return;
            results[idx] = await synthesizeSpeechPcm(chunks[idx], voiceName, apiKey);
          }
        };
        await Promise.all(Array.from({ length: Math.min(3, chunks.length) }, () => worker()));
        const bad = results.find((r) => !r || !r.ok || !r.pcm?.length);
        if (bad) {
          return json({ ok: false, error: bad?.error || 'falha ao sintetizar audio', fallback: true }, 502);
        }
        const merged = concatPcmParts(results.map((r) => ({ pcm: r.pcm as Uint8Array, rate: r.rate || 24000 })));
        bytes = await encodePcmToOggOpus(merged.pcm, merged.rate, { bitrate: 24000 });
        provider = results[0].provider || 'gemini';
        model = results[0].model || provider;
      } else {
        const tts = await synthesizeSpeechPcm(chunks[0] || text, voiceName, apiKey);
        if (!tts.ok || !tts.pcm?.length) {
          return json({ ok: false, error: tts.error || 'falha ao sintetizar audio', fallback: true }, 502);
        }
        bytes = await encodePcmToOggOpus(tts.pcm, tts.rate || 24000, { bitrate: 24000 });
        provider = tts.provider || 'gemini';
        model = tts.model || provider;
      }
      mime = 'audio/ogg';
    } catch (e) {
      return json(
        { ok: false, error: `falha ao gerar OGG/Opus: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`, fallback: true },
        502,
      );
    }
  } else {
    // 2b) Sintese MP3 (chat/padrao).
    const tts = await synthesizeSpeechMp3(text, voiceName, apiKey, 64);
    if (!tts.ok || !tts.bytes?.length) {
      return json({ ok: false, error: tts.error || 'falha ao sintetizar audio', fallback: true }, 502);
    }
    bytes = tts.bytes;
    provider = tts.provider || 'gemini';
    model = tts.model || provider;
    mime = 'audio/mpeg';
  }

  if (!bytes || !bytes.length) {
    return json({ ok: false, error: 'falha ao sintetizar audio', fallback: true }, 502);
  }

  // 3) Grava no cache (best-effort) e limpa registros antigos de vez em quando.
  try {
    await db.from('tts_cache').upsert(
      {
        cache_key: cacheKey,
        voice: voiceName,
        provider,
        mime,
        audio_b64: bytesToBase64(bytes),
        chars: text.length,
        last_used_at: new Date().toISOString(),
      },
      { onConflict: 'cache_key' },
    );
    if (Math.random() < 0.05) {
      const cutoff = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
      db.from('tts_cache').delete().lt('created_at', cutoff).then(() => {}, () => {});
    }
  } catch (_) {
    /* falha de cache nao impede a resposta */
  }

  return audioResponse(bytes, mime, voiceName, provider, false, model);
});
