// tts: sintetiza voz humana neural (HD) usando Google Gemini 2.5 Flash TTS.
// POST { text, voice?, style? } -> audio/wav (PCM 24kHz 16-bit mono com header WAV).
import { cors, json } from '../_shared/util.ts';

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

function buildWav(pcmBytes: Uint8Array, sampleRate = 24000, channels = 1, bitsPerSample = 16): Uint8Array {
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);
  const dataSize = pcmBytes.length;
  const buf = new ArrayBuffer(44 + dataSize);
  const v = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  v.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, channels, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, byteRate, true);
  v.setUint16(32, blockAlign, true);
  v.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  v.setUint32(40, dataSize, true);
  new Uint8Array(buf, 44).set(pcmBytes);
  return new Uint8Array(buf);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);

  const apiKey = Deno.env.get('GEMINI_API_KEY') || '';
  if (!apiKey) return json({ ok: false, error: 'GEMINI_API_KEY nao configurada' }, 500);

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

  const prompt = `Leia o texto a seguir em portugues do Brasil com voz humana, natural, expressiva e conversacional, sem ler simbolos nem comentarios extras:\n\n${text}`;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(apiKey)}`;
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      }),
      signal: AbortSignal.timeout(28000),
    });

    if (!r.ok) {
      const errTxt = await r.text();
      return json({ ok: false, error: `Gemini TTS HTTP ${r.status}: ${errTxt.slice(0, 220)}` }, 502);
    }

    const data = await r.json();
    const part = data?.candidates?.[0]?.content?.parts?.find((p: any) => p?.inlineData?.data);
    if (!part?.inlineData?.data) {
      return json({ ok: false, error: 'Gemini TTS nao retornou audio' }, 502);
    }

    const mime = String(part.inlineData.mimeType || 'audio/L16;rate=24000');
    const rawBytes = base64ToBytes(part.inlineData.data);

    // Se ja vier wav/mp3/ogg, devolve direto; se for PCM L16, envolve em WAV 24kHz.
    let outBytes = rawBytes;
    let outMime = 'audio/wav';
    if (/audio\/(mpeg|mp3|ogg|wav|webm)/i.test(mime)) {
      outMime = mime.split(';')[0];
    } else {
      const rateMatch = mime.match(/rate=(\d+)/i);
      const rate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
      outBytes = buildWav(rawBytes, rate, 1, 16);
      outMime = 'audio/wav';
    }

    return new Response(outBytes, {
      status: 200,
      headers: {
        ...cors,
        'Content-Type': outMime,
        'Cache-Control': 'no-store',
        'X-TTS-Voice': voiceName,
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return json({ ok: false, error: msg.slice(0, 220) }, 502);
  }
});
