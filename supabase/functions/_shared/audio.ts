// Helpers de audio para o WhatsApp: transcricao (Gemini multimodal) e sintese
// de voz em MP3 (Gemini TTS + encoder lamejs puro em JS) para envio como audio
// nativo da WhatsApp Cloud API.

import { Mp3Encoder } from 'npm:@breezystack/lamejs@1.2.7';

const ALLOWED_VOICES = new Set(['Aoede', 'Kore', 'Leda', 'Zephyr', 'Puck', 'Charon', 'Orus', 'Fenrir']);

export function normalizeAudioMime(raw: unknown): string {
  const m = String(raw || '').split(';')[0].trim().toLowerCase();
  if (!m) return 'audio/ogg';
  if (m === 'audio/x-m4a' || m === 'audio/m4a') return 'audio/mp4';
  if (m === 'audio/mp3') return 'audio/mpeg';
  if (m === 'audio/x-wav' || m === 'audio/wave') return 'audio/wav';
  if (m === 'audio/opus') return 'audio/ogg';
  return m;
}

export function audioExtension(mime: string): string {
  const m = normalizeAudioMime(mime);
  if (m === 'audio/ogg') return 'ogg';
  if (m === 'audio/mpeg') return 'mp3';
  if (m === 'audio/mp4') return 'm4a';
  if (m === 'audio/aac') return 'aac';
  if (m === 'audio/amr') return 'amr';
  if (m === 'audio/wav') return 'wav';
  if (m === 'audio/webm') return 'webm';
  if (m === 'audio/flac') return 'flac';
  return 'bin';
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Remove markdown/URLs para a fala ficar natural na sintese de voz. */
export function stripForSpeech(text: string, maxLen = 1200): string {
  let s = String(text || '');
  s = s.replace(/```[\s\S]*?```/g, ' ');
  s = s.replace(/`([^`]*)`/g, '$1');
  s = s.replace(/https?:\/\/\S+/gi, '');
  s = s.replace(/[*_~#>|]+/g, ' ');
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  s = s.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '');
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length > maxLen) s = s.slice(0, maxLen).trim();
  return s;
}

/** Divide um texto longo em blocos de fala (frases/paragrafos) para sintese em audio. */
export function splitSpeechChunks(text: string, maxLen = 1100): string[] {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];
  const sentences = clean.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];
  let cur = '';
  for (const s of sentences) {
    if (!cur) cur = s;
    else if ((cur + ' ' + s).length <= maxLen) cur += ' ' + s;
    else {
      chunks.push(cur);
      cur = s;
    }
  }
  if (cur) chunks.push(cur);
  const out: string[] = [];
  for (const c of chunks) {
    if (c.length <= maxLen) {
      out.push(c);
      continue;
    }
    const words = c.split(/\s+/);
    let part = '';
    for (const w of words) {
      if (!part) part = w;
      else if ((part + ' ' + w).length <= maxLen) part += ' ' + w;
      else {
        out.push(part);
        part = w;
      }
    }
    if (part) out.push(part);
  }
  return out;
}

/** Transcreve um audio recebido usando o Gemini (mesma chave GEMINI_API_KEY do projeto). */
export async function transcribeAudio(
  bytes: Uint8Array,
  mimeType: string,
  apiKey: string,
  model = 'gemini-2.5-flash',
): Promise<{ ok: boolean; text: string; error?: string }> {
  if (!apiKey) return { ok: false, text: '', error: 'GEMINI_API_KEY nao configurada' };
  if (!bytes || !bytes.length) return { ok: false, text: '', error: 'audio vazio' };
  if (bytes.length > 14 * 1024 * 1024) {
    return { ok: false, text: '', error: 'audio maior que 14 MB' };
  }
  const mime = normalizeAudioMime(mimeType);
  const b64 = bytesToBase64(bytes);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text:
                  'Transcreva fielmente este audio em portugues do Brasil. ' +
                  'Retorne apenas a transcricao em texto, sem comentarios, sem aspas e sem descricao do audio. ' +
                  'Se houver silencio ou ruido sem fala, retorne vazio.',
              },
              { inline_data: { mime_type: mime, data: b64 } },
            ],
          },
        ],
        generationConfig: { temperature: 0, maxOutputTokens: 2048 },
      }),
      signal: AbortSignal.timeout(45000),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = j?.error?.message || `Gemini STT HTTP ${r.status}`;
      return { ok: false, text: '', error: String(msg).slice(0, 240) };
    }
    const parts = j?.candidates?.[0]?.content?.parts || [];
    const text = parts
      .map((p: any) => String(p?.text || ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) return { ok: false, text: '', error: 'Gemini nao retornou transcricao' };
    return { ok: true, text };
  } catch (e) {
    return { ok: false, text: '', error: (e instanceof Error ? e.message : String(e)).slice(0, 240) };
  }
}

/** Converte PCM 16-bit little-endian mono em MP3 (usado apos o Gemini TTS).
 *  32 kbps mono: metade do tamanho de 64 kbps e ainda muito claro para voz humana. */
export function pcmToMp3(pcmBytes: Uint8Array, sampleRate = 24000, kbps = 32): Uint8Array {
  const n = Math.floor(pcmBytes.length / 2);
  const samples = new Int16Array(n);
  const dv = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength);
  for (let i = 0; i < n; i++) samples[i] = dv.getInt16(i * 2, true);

  const enc = new Mp3Encoder(1, sampleRate, kbps);
  const chunks: Uint8Array[] = [];
  const block = 1152;
  for (let i = 0; i < samples.length; i += block) {
    const buf = enc.encodeBuffer(samples.subarray(i, Math.min(i + block, samples.length)));
    if (buf && buf.length) chunks.push(new Uint8Array(buf));
  }
  const tail = enc.flush();
  if (tail && tail.length) chunks.push(new Uint8Array(tail));

  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

/** Remove cabecalho ID3v2 de um MP3 (se existir) para permitir concatenacao. */
function stripMp3Id3(bytes: Uint8Array): Uint8Array {
  if (bytes.length > 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const size = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
    const start = Math.min(10 + size, bytes.length);
    return bytes.subarray(start);
  }
  return bytes;
}

/** Divide o texto em blocos curtos (limite do TTS alternativo do Google Tradutor). */
function splitTranslateChunks(text: string, maxLen = 170): string[] {
  const clean = stripForSpeech(text, 1200);
  if (!clean) return [];
  const sentences = clean.split(/(?<=[.!?;:])\s+/);
  const chunks: string[] = [];
  let cur = '';
  const push = () => {
    if (cur.trim()) chunks.push(cur.trim());
    cur = '';
  };
  for (const s of sentences) {
    if ((cur + ' ' + s).trim().length <= maxLen) {
      cur = cur ? cur + ' ' + s : s;
      continue;
    }
    push();
    if (s.length <= maxLen) {
      cur = s;
      continue;
    }
    let part = '';
    for (const w of s.split(/\s+/)) {
      if ((part + ' ' + w).trim().length <= maxLen) part = part ? part + ' ' + w : w;
      else {
        if (part) chunks.push(part);
        part = w;
      }
    }
    if (part) cur = part;
  }
  push();
  return chunks;
}

/** TTS alternativo (Google Tradutor, MP3 pt-BR) usado quando o Gemini TTS falha/estoura cota. */
export async function translateSpeechMp3(
  text: string,
  lang = 'pt-BR',
): Promise<{ ok: boolean; bytes?: Uint8Array; error?: string }> {
  const chunks = splitTranslateChunks(text, 170);
  if (!chunks.length) return { ok: false, error: 'texto vazio para sintese' };
  const parts: Uint8Array[] = [];
  for (const c of chunks.slice(0, 8)) {
    const url =
      `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(c)}`;
    try {
      const r = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'audio/mpeg,audio/*;q=0.9,*/*;q=0.5',
        },
        signal: AbortSignal.timeout(12000),
      });
      if (!r.ok) return { ok: false, error: `TTS alternativo HTTP ${r.status}` };
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (!ct.startsWith('audio/')) return { ok: false, error: 'TTS alternativo sem audio' };
      const buf = new Uint8Array(await r.arrayBuffer());
      if (!buf.length) return { ok: false, error: 'TTS alternativo vazio' };
      parts.push(stripMp3Id3(buf));
    } catch (e) {
      return { ok: false, error: `TTS alternativo: ${(e instanceof Error ? e.message : String(e)).slice(0, 160)}` };
    }
  }
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  if (!total) return { ok: false, error: 'TTS alternativo sem audio' };
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return { ok: true, bytes: out };
}

// Cota gratuita do Gemini TTS e de 10 requisicoes/dia; apos um 429, evita
// insistir no Gemini por alguns minutos e usa direto o TTS alternativo.
let geminiTtsCooldownUntil = 0;
const GEMINI_TTS_COOLDOWN_MS = 10 * 60 * 1000;

/** Sintetiza voz humana em MP3 (Gemini TTS com fallback automatico pt-BR). */
export async function synthesizeSpeechMp3(
  text: string,
  voice: string,
  apiKey: string,
  kbps = 32,
): Promise<{ ok: boolean; bytes?: Uint8Array; error?: string; provider?: string }> {
  const spoken = stripForSpeech(text, 1200);
  if (!spoken) return { ok: false, error: 'texto vazio para sintese' };
  const voiceName = ALLOWED_VOICES.has(String(voice || '')) ? String(voice) : 'Aoede';
  const prompt =
    'Leia o texto a seguir no idioma em que ele esta escrito, com voz humana, natural, expressiva e conversacional, ' +
    `sem ler simbolos nem comentarios extras:\n\n${spoken}`;
  let geminiErr = '';
  if (!apiKey) {
    geminiErr = 'GEMINI_API_KEY nao configurada';
  } else if (Date.now() < geminiTtsCooldownUntil) {
    geminiErr = 'Gemini TTS em espera apos limite de cota (429)';
  } else {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(apiKey)}`;
    try {
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName } } },
          },
        }),
        signal: AbortSignal.timeout(28000),
      });
      const j = await r.json().catch(() => ({}));
      if (r.ok) {
        geminiTtsCooldownUntil = 0;
        const parts = j?.candidates?.[0]?.content?.parts || [];
        const part = parts.find((p: any) => p?.inlineData?.data || p?.inline_data?.data);
        const data = part?.inlineData?.data || part?.inline_data?.data || '';
        const mime = String(part?.inlineData?.mimeType || part?.inline_data?.mime_type || 'audio/L16;rate=24000');
        if (data) {
          const raw = base64ToBytes(data);
          const rateMatch = mime.match(/rate=(\d+)/i);
          const rate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
          const mp3 = pcmToMp3(raw, rate, kbps);
          if (mp3.length) return { ok: true, bytes: mp3, provider: 'gemini' };
          geminiErr = 'falha ao codificar MP3';
        } else {
          geminiErr = 'Gemini TTS nao retornou audio';
        }
      } else {
        const msg = j?.error?.message || `Gemini TTS HTTP ${r.status}`;
        geminiErr = String(msg).slice(0, 240);
        if (r.status === 429) geminiTtsCooldownUntil = Date.now() + GEMINI_TTS_COOLDOWN_MS;
      }
    } catch (e) {
      geminiErr = (e instanceof Error ? e.message : String(e)).slice(0, 240);
    }
  }

  const fb = await translateSpeechMp3(spoken, 'pt-BR');
  if (fb.ok && fb.bytes?.length) return { ok: true, bytes: fb.bytes, provider: 'translate' };
  const fbErr = fb.error || 'falha no TTS alternativo';
  return { ok: false, error: `${geminiErr || 'Gemini TTS indisponivel'} | ${fbErr}`.slice(0, 320) };
}
