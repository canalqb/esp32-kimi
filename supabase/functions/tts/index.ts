// tts: sintetiza voz humana neural (HD) usando Google Gemini 2.5 Flash TTS,
// com fallback automatico (Google Tradutor pt-BR) e cache no Supabase.
// POST { text, voice?, style? } -> audio/mpeg (MP3)
import { cors, db, json, sha256Hex } from '../_shared/util.ts';
import { bytesToBase64, synthesizeSpeechMp3 } from '../_shared/audio.ts';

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

  const rawText = String(body.text || '').trim();
  if (!rawText) return json({ ok: false, error: 'text e obrigatorio' }, 400);
  const text = rawText.slice(0, 1200);

  const reqVoice = String(body.voice || 'Aoede').trim();
  const voiceName = ALLOWED_VOICES.has(reqVoice) ? reqVoice : 'Aoede';
  // v2: ignora cache antigo gerado pelo fallback generico do Google Tradutor.
  const cacheKey = await sha256Hex(`v2|${voiceName}|${text}`);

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
        return audioResponse(bytes, row.mime || 'audio/mpeg', voiceName, row.provider || 'cache', true, row.provider || 'cache');
      }
    }
  } catch (_) {
    /* cache e opcional: segue para sintese */
  }

  // 2) Sintese: Gemini TTS (modelos 3.x com fallback entre modelos e vozes distintas).
  const apiKey = Deno.env.get('GEMINI_API_KEY') || '';
  const tts = await synthesizeSpeechMp3(text, voiceName, apiKey, 64);
  if (!tts.ok || !tts.bytes?.length) {
    return json({ ok: false, error: tts.error || 'falha ao sintetizar audio', fallback: true }, 502);
  }
  const provider = tts.provider || 'gemini';
  const model = tts.model || provider;
  const mime = 'audio/mpeg';

  // 3) Grava no cache (best-effort) e limpa registros antigos de vez em quando.
  try {
    await db.from('tts_cache').upsert(
      {
        cache_key: cacheKey,
        voice: voiceName,
        provider,
        mime,
        audio_b64: bytesToBase64(tts.bytes),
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

  return audioResponse(tts.bytes, mime, voiceName, provider, false, model);
});
