// Helpers de audio para o WhatsApp: transcricao (Gemini multimodal) e sintese
// de voz em MP3 (Gemini TTS + encoder lamejs puro em JS) para envio como audio
// nativo da WhatsApp Cloud API.

import { Mp3Encoder } from 'npm:@breezystack/lamejs@1.2.7';
import { cleanHumanReply } from './humanize.ts';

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
  let s = cleanHumanReply(String(text || ''));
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

// Modelos Gemini TTS. O gemini-2.5-flash-preview-tts tem cota gratuita muito
// baixa (poucas requisicoes/dia); os modelos 3.x tem cotas separadas, sao mais
// rapidos e suportam as mesmas vozes. Tentamos na ordem e pulamos o modelo que
// retornar 429 (cota) por alguns minutos.
const GEMINI_TTS_MODELS = [
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-3.1-flash-tts-preview',
];
// 429 do Gemini costuma ser limite por minuto (RPM); 60s evita bloquear por
// 10 minutos apos um pico de requisicoes.
const MODEL_COOLDOWN_MS = 60 * 1000;
const MODEL_TIMEOUT_COOLDOWN_MS = 2 * 60 * 1000;
const GEMINI_TTS_DEADLINE_MS = 24000;
const GEMINI_TTS_CALL_TIMEOUT_MS = 15000;
const modelCooldownUntil: Record<string, number> = {};

/** Extrai PCM 16-bit mono e taxa de amostragem de um WAV (Gemini 3.x retorna audio/wav). */
export function parseWavPcm(bytes: Uint8Array): { pcm: Uint8Array; rate: number } | null {
  if (bytes.length < 44) return null;
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  let off = 12;
  let fmt: { audioFormat: number; channels: number; rate: number; bits: number } | null = null;
  let dataOff = -1;
  let dataLen = 0;
  while (off + 8 <= bytes.length) {
    const id = tag(off);
    const size = dv.getUint32(off + 4, true);
    const body = off + 8;
    if (id === 'fmt ' && body + 16 <= bytes.length) {
      fmt = {
        audioFormat: dv.getUint16(body, true),
        channels: dv.getUint16(body + 2, true),
        rate: dv.getUint32(body + 4, true),
        bits: dv.getUint16(body + 14, true),
      };
    } else if (id === 'data') {
      dataOff = body;
      dataLen = Math.min(size, bytes.length - body);
      break;
    }
    off = body + size + (size % 2);
  }
  if (!fmt || dataOff < 0 || dataLen <= 0) return null;
  const channels = Math.max(1, fmt.channels || 1);
  const bits = fmt.bits || 16;
  const raw = bytes.subarray(dataOff, dataOff + dataLen);
  if (bits === 16 && channels === 1) return { pcm: raw, rate: fmt.rate || 24000 };
  if (bits === 16 && channels > 1) {
    const frames = Math.floor(raw.length / (2 * channels));
    const out = new Int16Array(frames);
    const rdv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      for (let c = 0; c < channels; c++) sum += rdv.getInt16((i * channels + c) * 2, true);
      out[i] = Math.max(-32768, Math.min(32767, Math.round(sum / channels)));
    }
    return { pcm: new Uint8Array(out.buffer), rate: fmt.rate || 24000 };
  }
  if (bits === 8) {
    const frames = Math.floor(raw.length / channels);
    const out = new Int16Array(frames);
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      for (let c = 0; c < channels; c++) sum += (raw[i * channels + c] - 128) * 256;
      out[i] = Math.max(-32768, Math.min(32767, Math.round(sum / channels)));
    }
    return { pcm: new Uint8Array(out.buffer), rate: fmt.rate || 24000 };
  }
  if (bits === 24) {
    const bytesPerFrame = 3 * channels;
    const frames = Math.floor(raw.length / bytesPerFrame);
    const out = new Int16Array(frames);
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      for (let c = 0; c < channels; c++) {
        const o = i * bytesPerFrame + c * 3;
        let v = raw[o] | (raw[o + 1] << 8) | (raw[o + 2] << 16);
        if (v & 0x800000) v |= ~0xffffff;
        sum += v >> 8;
      }
      out[i] = Math.max(-32768, Math.min(32767, Math.round(sum / channels)));
    }
    return { pcm: new Uint8Array(out.buffer), rate: fmt.rate || 24000 };
  }
  if (bits === 32) {
    const bytesPerFrame = 4 * channels;
    const frames = Math.floor(raw.length / bytesPerFrame);
    const out = new Int16Array(frames);
    const rdv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      for (let c = 0; c < channels; c++) {
        const o = (i * channels + c) * 4;
        const val = fmt.audioFormat === 3 ? rdv.getFloat32(o, true) * 32767 : rdv.getInt32(o, true) / 65536;
        sum += val;
      }
      out[i] = Math.max(-32768, Math.min(32767, Math.round(sum / channels)));
    }
    return { pcm: new Uint8Array(out.buffer), rate: fmt.rate || 24000 };
  }
  return null;
}

function decodeGeminiAudio(
  b64: string,
  mimeRaw: string,
  kbps: number,
): { ok: boolean; bytes?: Uint8Array; error?: string } {
  const mime = String(mimeRaw || '').toLowerCase();
  const raw = base64ToBytes(b64);
  if (!raw.length) return { ok: false, error: 'audio vazio' };
  const isRiff = raw.length >= 12 && raw[0] === 0x52 && raw[1] === 0x49 && raw[2] === 0x46 && raw[3] === 0x46;
  if (isRiff || mime.includes('wav')) {
    const wav = parseWavPcm(raw);
    if (wav) {
      const mp3 = pcmToMp3(wav.pcm, wav.rate, kbps);
      if (mp3.length) return { ok: true, bytes: mp3 };
      return { ok: false, error: 'falha ao codificar WAV em MP3' };
    }
    if (isRiff || mime.includes('wav')) return { ok: false, error: 'WAV invalido' };
  }
  if (mime.includes('mpeg') || mime.includes('mp3')) return { ok: true, bytes: raw };
  const rateMatch = mime.match(/rate=(\d+)/i);
  const rate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
  const mp3 = pcmToMp3(raw, rate, kbps);
  if (mp3.length) return { ok: true, bytes: mp3 };
  return { ok: false, error: 'falha ao codificar PCM em MP3' };
}

function buildGeminiPrompt(spoken: string, _style = ''): string {
  // Modelos Gemini TTS leem TODO o texto recebido como fala. Por isso nunca
  // enviamos instrucoes de estilo como texto extra (elas seriam lidas em voz
  // alta, gerando audio longo e lento). A direcao emocional e aplicada por
  // tags inline no proprio transcript (ver voice_adapters.ts) e/ou por
  // processamento PCM no orquestrador. Aqui vai apenas o texto a falar.
  return String(spoken || '').trim();
}

async function callGeminiTts(
  model: string,
  spoken: string,
  voiceName: string,
  apiKey: string,
  kbps: number,
  style = '',
  timeoutMs = GEMINI_TTS_CALL_TIMEOUT_MS,
): Promise<{ ok: boolean; bytes?: Uint8Array; error?: string; quota?: boolean; timeout?: boolean }> {
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const prompt = buildGeminiPrompt(spoken, style);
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
      signal: AbortSignal.timeout(Math.max(3000, timeoutMs)),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = String(j?.error?.message || `Gemini TTS HTTP ${r.status}`);
      const quota = r.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg);
      if (quota) modelCooldownUntil[model] = Date.now() + MODEL_COOLDOWN_MS;
      return { ok: false, error: msg.slice(0, 240), quota };
    }
    const parts = j?.candidates?.[0]?.content?.parts || [];
    const part = parts.find((p: any) => p?.inlineData?.data || p?.inline_data?.data);
    const data = part?.inlineData?.data || part?.inline_data?.data || '';
    const mime = String(part?.inlineData?.mimeType || part?.inline_data?.mime_type || 'audio/l16;rate=24000');
    if (!data) return { ok: false, error: 'Gemini TTS nao retornou audio' };
    const dec = decodeGeminiAudio(data, mime, kbps);
    if (!dec.ok || !dec.bytes?.length) return { ok: false, error: dec.error || 'falha ao decodificar audio' };
    return { ok: true, bytes: dec.bytes };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 240);
    const timeout = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError' || /aborted|timeout/i.test(msg));
    return { ok: false, error: msg, timeout };
  }
}

/** Decodifica a resposta do Gemini TTS em PCM 16-bit mono (WAV ou L16), sem converter para MP3. */
function decodeGeminiPcm(
  b64: string,
  mimeRaw: string,
): { ok: boolean; pcm?: Uint8Array; rate?: number; error?: string } {
  const mime = String(mimeRaw || '').toLowerCase();
  const raw = base64ToBytes(b64);
  if (!raw.length) return { ok: false, error: 'audio vazio' };
  const isRiff = raw.length >= 12 && raw[0] === 0x52 && raw[1] === 0x49 && raw[2] === 0x46 && raw[3] === 0x46;
  if (isRiff || mime.includes('wav')) {
    const wav = parseWavPcm(raw);
    if (wav) return { ok: true, pcm: wav.pcm, rate: wav.rate };
    return { ok: false, error: 'WAV invalido' };
  }
  if (mime.includes('mpeg') || mime.includes('mp3')) {
    return { ok: false, error: 'Gemini retornou MP3 (sem PCM para OGG)' };
  }
  const rateMatch = mime.match(/rate=(\d+)/i);
  const rate = rateMatch ? parseInt(rateMatch[1], 10) : 24000;
  return { ok: true, pcm: raw, rate };
}

async function callGeminiTtsPcm(
  model: string,
  spoken: string,
  voiceName: string,
  apiKey: string,
  style = '',
  timeoutMs = GEMINI_TTS_CALL_TIMEOUT_MS,
): Promise<{ ok: boolean; pcm?: Uint8Array; rate?: number; error?: string; quota?: boolean; timeout?: boolean }> {
  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const prompt = buildGeminiPrompt(spoken, style);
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
      signal: AbortSignal.timeout(Math.max(3000, timeoutMs)),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = String(j?.error?.message || `Gemini TTS HTTP ${r.status}`);
      const quota = r.status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg);
      if (quota) modelCooldownUntil[model] = Date.now() + MODEL_COOLDOWN_MS;
      return { ok: false, error: msg.slice(0, 240), quota };
    }
    const parts = j?.candidates?.[0]?.content?.parts || [];
    const part = parts.find((p: any) => p?.inlineData?.data || p?.inline_data?.data);
    const data = part?.inlineData?.data || part?.inline_data?.data || '';
    const mime = String(part?.inlineData?.mimeType || part?.inline_data?.mime_type || 'audio/l16;rate=24000');
    if (!data) return { ok: false, error: 'Gemini TTS nao retornou audio' };
    const dec = decodeGeminiPcm(data, mime);
    if (!dec.ok || !dec.pcm?.length) return { ok: false, error: dec.error || 'falha ao decodificar PCM' };
    return { ok: true, pcm: dec.pcm, rate: dec.rate || 24000 };
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).slice(0, 240);
    const timeout = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError' || /aborted|timeout/i.test(msg));
    return { ok: false, error: msg, timeout };
  }
}

/** Sintetiza voz humana em PCM 16-bit mono (usado para gerar OGG/Opus de voz no WhatsApp). */
export async function synthesizeSpeechPcm(
  text: string,
  voice: string,
  apiKey: string,
  style = '',
): Promise<{ ok: boolean; pcm?: Uint8Array; rate?: number; error?: string; provider?: string; model?: string }> {
  const spoken = stripForSpeech(text, 1200);
  if (!spoken) return { ok: false, error: 'texto vazio para sintese' };
  const voiceName = ALLOWED_VOICES.has(String(voice || '')) ? String(voice) : 'Aoede';
  if (!apiKey) return { ok: false, error: 'GEMINI_API_KEY nao configurada' };

  const errors: string[] = [];
  const now = Date.now();
  const ordered = GEMINI_TTS_MODELS.filter((m) => (modelCooldownUntil[m] || 0) <= now);
  if (!ordered.length) {
    return { ok: false, error: 'Gemini TTS temporariamente sem cota (aguarde alguns minutos)' };
  }
  const deadline = Date.now() + GEMINI_TTS_DEADLINE_MS;
  for (const model of ordered) {
    const remaining = deadline - Date.now();
    if (remaining < 3000) {
      errors.push('tempo limite total atingido');
      break;
    }
    const r = await callGeminiTtsPcm(model, spoken, voiceName, apiKey, style, Math.min(GEMINI_TTS_CALL_TIMEOUT_MS, remaining));
    if (r.ok && r.pcm?.length) return { ok: true, pcm: r.pcm, rate: r.rate || 24000, provider: 'gemini', model };
    errors.push(`${model}: ${r.error || 'falha'}`);
    if (r.timeout) modelCooldownUntil[model] = Date.now() + MODEL_TIMEOUT_COOLDOWN_MS;
    if (/HTTP 404|not found|not supported/i.test(String(r.error || ''))) {
      modelCooldownUntil[model] = Date.now() + 24 * 3600 * 1000;
    }
  }
  return { ok: false, error: (errors.join(' | ') || 'Gemini TTS indisponivel').slice(0, 320) };
}

export function resamplePcm16Mono(pcm: Uint8Array, fromRate: number, toRate: number): Uint8Array {
  if (fromRate === toRate || fromRate <= 0 || toRate <= 0) return pcm;
  const inN = Math.floor(pcm.length / 2);
  if (inN <= 1) return pcm;
  const outN = Math.max(1, Math.round(inN * toRate / fromRate));
  const src = new Int16Array(inN);
  const dv = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  for (let i = 0; i < inN; i++) src[i] = dv.getInt16(i * 2, true);
  const dst = new Int16Array(outN);
  const ratio = (inN - 1) / Math.max(1, outN - 1);
  for (let i = 0; i < outN; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(inN - 1, i0 + 1);
    const frac = pos - i0;
    dst[i] = Math.max(-32768, Math.min(32767, Math.round(src[i0] * (1 - frac) + src[i1] * frac)));
  }
  return new Uint8Array(dst.buffer);
}

/** Concatena blocos de PCM 16-bit mono, reamostrando se as taxas forem diferentes. */
export function concatPcmParts(parts: Array<{ pcm: Uint8Array; rate: number }>): { pcm: Uint8Array; rate: number } {
  const valid = parts.filter((p) => p && p.pcm && p.pcm.length);
  if (!valid.length) return { pcm: new Uint8Array(0), rate: 24000 };
  const rate = valid[0].rate || 24000;
  const norm = valid.map((p) => (p.rate && p.rate !== rate) ? resamplePcm16Mono(p.pcm, p.rate, rate) : p.pcm);
  const total = norm.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of norm) {
    out.set(p, off);
    off += p.length;
  }
  return { pcm: out, rate };
}

/** Sintetiza voz humana em MP3 usando Gemini TTS (modelos 3.x com fallback entre modelos).
 *  O TTS alternativo do Google Tradutor so e usado se TTS_ALLOW_TRANSLATE_FALLBACK=1,
 *  pois ele tem uma unica voz generica para todos os nomes de voz. */
export async function synthesizeSpeechMp3(
  text: string,
  voice: string,
  apiKey: string,
  kbps = 32,
  style = '',
): Promise<{ ok: boolean; bytes?: Uint8Array; error?: string; provider?: string; model?: string }> {
  const spoken = stripForSpeech(text, 1200);
  if (!spoken) return { ok: false, error: 'texto vazio para sintese' };
  const voiceName = ALLOWED_VOICES.has(String(voice || '')) ? String(voice) : 'Aoede';
  if (!apiKey) return { ok: false, error: 'GEMINI_API_KEY nao configurada' };

  const errors: string[] = [];
  const now = Date.now();
  const ordered = GEMINI_TTS_MODELS.filter((m) => (modelCooldownUntil[m] || 0) <= now);
  const deadline = Date.now() + GEMINI_TTS_DEADLINE_MS;
  for (const model of ordered) {
    const remaining = deadline - Date.now();
    if (remaining < 3000) {
      errors.push('tempo limite total atingido');
      break;
    }
    const r = await callGeminiTts(model, spoken, voiceName, apiKey, kbps, style, Math.min(GEMINI_TTS_CALL_TIMEOUT_MS, remaining));
    if (r.ok && r.bytes?.length) return { ok: true, bytes: r.bytes, provider: 'gemini', model };
    errors.push(`${model}: ${r.error || 'falha'}`);
    if (r.timeout) modelCooldownUntil[model] = Date.now() + MODEL_TIMEOUT_COOLDOWN_MS;
    if (/HTTP 404|not found|not supported/i.test(String(r.error || ''))) {
      modelCooldownUntil[model] = Date.now() + 24 * 3600 * 1000;
    }
  }

  // Fallback opcional e explicito: voz unica do Google Tradutor (nao usar por padrao).
  if (Deno.env.get('TTS_ALLOW_TRANSLATE_FALLBACK') === '1') {
    const fb = await translateSpeechMp3(spoken, 'pt-BR');
    if (fb.ok && fb.bytes?.length) return { ok: true, bytes: fb.bytes, provider: 'translate', model: 'translate' };
    errors.push(fb.error || 'falha no TTS alternativo');
  }
  return { ok: false, error: (errors.join(' | ') || 'Gemini TTS indisponivel').slice(0, 320) };
}

/** Junta varios MP3 (mesmo formato) em um unico audio, removendo ID3v2 de cada parte. */
export function concatMp3(parts: Uint8Array[]): Uint8Array {
  const clean = parts.filter((p) => p && p.length).map((p) => stripMp3Id3(p));
  const total = clean.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of clean) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}
