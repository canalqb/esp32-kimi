// Adaptadores de provedores TTS. Cada adaptador converte a VoiceDirection para
// os parametros aceitos pela API do provedor e devolve PCM 16-bit mono (para
// processamento/concatenacao) ou audio bruto quando o formato ja e o final.

import { parseWavPcm, synthesizeSpeechPcm } from '../audio.ts';
import {
  ALLOWED_VOICES,
  type VoiceCapabilities,
  type VoiceConfig,
  type VoiceDirection,
  type VoiceProviderConfig,
  type VoiceProviderDef,
} from './voice_config.ts';
import { applyGeminiStyleTags, buildSsml, type ResolvedDelivery } from './voice_director.ts';

export interface AdapterRequest {
  provider: VoiceProviderDef;
  cfg: VoiceProviderConfig;
  token: string;
  text: string;
  voice: string;
  direction: VoiceDirection;
  config: VoiceConfig;
  caps: VoiceCapabilities;
  resolved: ResolvedDelivery;
  styleInstruction: string;
  format: 'mp3' | 'ogg';
  geminiKey?: string;
  geminiKeys?: string[];
}

export interface AdapterResult {
  ok: boolean;
  pcm?: Uint8Array;
  rate?: number;
  rawAudio?: Uint8Array;
  rawMime?: string;
  error?: string;
  provider: string;
  model: string;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function b64ToBytes(b64: string): Uint8Array {
  const clean = String(b64 || '').replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function speechUrl(endpoint: string): string {
  const ep = String(endpoint || '').trim().replace(/\/+$/, '');
  if (!ep) return '';
  if (/\/audio\/speech$/i.test(ep)) return ep;
  return ep + '/audio/speech';
}

function parseAudioResponse(buf: Uint8Array, ct: string, format: 'mp3' | 'ogg'): { pcm?: Uint8Array; rate?: number; rawAudio?: Uint8Array; rawMime?: string; error?: string } {
  if (!buf.length) return { error: 'audio vazio' };
  const mime = String(ct || '').toLowerCase();
  const isRiff = buf.length >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46;
  if (isRiff || mime.includes('wav')) {
    const wav = parseWavPcm(buf);
    if (wav && wav.pcm.length) return { pcm: wav.pcm, rate: wav.rate || 24000 };
    return { error: 'WAV invalido retornado pelo provedor' };
  }
  if (mime.includes('mpeg') || mime.includes('mp3') || (buf.length > 2 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33)) {
    if (format === 'mp3') return { rawAudio: buf, rawMime: 'audio/mpeg' };
    return { error: 'provedor retornou MP3; para OGG use um provedor com WAV/PCM ou o Gemini' };
  }
  if (mime.includes('ogg') || (buf.length > 4 && buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53)) {
    if (format === 'ogg') return { rawAudio: buf, rawMime: 'audio/ogg' };
    return { error: 'provedor retornou OGG; para MP3 use WAV/PCM ou o Gemini' };
  }
  if (mime.includes('pcm') || mime.includes('l16') || mime.includes('octet-stream')) {
    const rateMatch = mime.match(/rate=(\d+)/i);
    return { pcm: buf, rate: rateMatch ? parseInt(rateMatch[1], 10) : 24000 };
  }
  return { error: `formato de audio nao suportado (${mime || 'desconhecido'})` };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  return await fetch(url, { ...init, signal: AbortSignal.timeout(Math.max(3000, timeoutMs || 30000)) });
}

async function adapterGemini(req: AdapterRequest): Promise<AdapterResult> {
  const keys = Array.isArray(req.geminiKeys) && req.geminiKeys.length
    ? req.geminiKeys
    : (req.geminiKey ? [req.geminiKey] : []);
  const voiceName = (ALLOWED_VOICES as readonly string[]).includes(req.voice) ? req.voice : 'Aoede';
  // Gemini TTS le todo texto recebido; a direcao vai por tags inline (nao lidas),
  // nunca por instrucoes em texto extra.
  const transcript = applyGeminiStyleTags(req.text, req.direction, req.resolved);
  const r = await synthesizeSpeechPcm(transcript, voiceName, keys, '');
  if (!r.ok || !r.pcm?.length) {
    return { ok: false, error: r.error || 'falha no Gemini TTS', provider: 'gemini', model: r.model || 'gemini' };
  }
  return { ok: true, pcm: r.pcm, rate: r.rate || 24000, provider: 'gemini', model: r.model || 'gemini' };
}

async function adapterOpenAi(req: AdapterRequest): Promise<AdapterResult> {
  const endpoint = speechUrl(req.cfg.endpoint || req.provider.defaultEndpoint);
  if (!endpoint) return { ok: false, error: 'endpoint do provedor nao configurado', provider: req.provider.id, model: req.cfg.model };
  const model = req.cfg.model || req.provider.defaultModel;
  const voice = req.voice || req.cfg.voice || req.provider.voices[0] || 'alloy';
  const body: Record<string, any> = {
    model,
    input: req.text,
    voice,
    response_format: 'wav',
  };
  if (req.caps.speed) body.speed = clamp(req.direction.speed || 1, 0.25, 4);
  if (req.caps.emotions && req.cfg.adapter === 'openai') body.instructions = req.styleInstruction.slice(0, 1200);
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (req.token) headers.Authorization = `Bearer ${req.token}`;
  try {
    const r = await fetchWithTimeout(endpoint, { method: 'POST', headers, body: JSON.stringify(body) }, req.cfg.timeout_ms);
    if (!r.ok) {
      const txt = (await r.text().catch(() => '')).slice(0, 240);
      return { ok: false, error: `${req.provider.name} HTTP ${r.status}${txt ? ': ' + txt : ''}`, provider: req.provider.id, model };
    }
    const ct = r.headers.get('content-type') || '';
    const buf = new Uint8Array(await r.arrayBuffer());
    const parsed = parseAudioResponse(buf, ct, req.format);
    if (parsed.error) return { ok: false, error: parsed.error, provider: req.provider.id, model };
    return { ok: true, pcm: parsed.pcm, rate: parsed.rate, rawAudio: parsed.rawAudio, rawMime: parsed.rawMime, provider: req.provider.id, model };
  } catch (e) {
    return { ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 240), provider: req.provider.id, model };
  }
}

async function adapterElevenLabs(req: AdapterRequest): Promise<AdapterResult> {
  const base = String(req.cfg.endpoint || req.provider.defaultEndpoint || 'https://api.elevenlabs.io/v1/text-to-speech').replace(/\/+$/, '');
  const voiceId = req.voice || req.cfg.voice || req.provider.voices[0] || '';
  const model = req.cfg.model || req.provider.defaultModel;
  if (!voiceId) return { ok: false, error: 'informe o voice_id no campo Voz do provedor ElevenLabs', provider: req.provider.id, model };
  if (!req.token) return { ok: false, error: 'token do ElevenLabs nao configurado', provider: req.provider.id, model };
  const url = `${base}/${encodeURIComponent(voiceId)}?output_format=pcm_24000`;
  const intensity = clamp((req.direction.emotion_intensity || 50) / 100, 0, 1);
  const voiceSettings: Record<string, any> = {
    stability: req.resolved.applied === 'prompt' ? clamp(0.55 - intensity * 0.25, 0.2, 0.8) : 0.5,
    similarity_boost: 0.78,
    style: req.caps.emotions ? clamp(intensity * 0.85, 0, 0.9) : 0,
    use_speaker_boost: true,
  };
  if (req.caps.speed) voiceSettings.speed = clamp(req.direction.speed || 1, 0.7, 1.2);
  try {
    const r = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'xi-api-key': req.token, 'Content-Type': 'application/json', Accept: 'audio/pcm' },
      body: JSON.stringify({ text: req.text, model_id: model, voice_settings: voiceSettings }),
    }, req.cfg.timeout_ms);
    if (!r.ok) {
      const txt = (await r.text().catch(() => '')).slice(0, 240);
      return { ok: false, error: `ElevenLabs HTTP ${r.status}${txt ? ': ' + txt : ''}`, provider: req.provider.id, model };
    }
    const ct = r.headers.get('content-type') || 'audio/pcm';
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.length) return { ok: false, error: 'ElevenLabs retornou audio vazio', provider: req.provider.id, model };
    if (ct.includes('pcm') || ct.includes('octet-stream')) {
      return { ok: true, pcm: buf, rate: 24000, provider: req.provider.id, model };
    }
    const parsed = parseAudioResponse(buf, ct, req.format);
    if (parsed.error) return { ok: false, error: parsed.error, provider: req.provider.id, model };
    return { ok: true, pcm: parsed.pcm, rate: parsed.rate, rawAudio: parsed.rawAudio, rawMime: parsed.rawMime, provider: req.provider.id, model };
  } catch (e) {
    return { ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 240), provider: req.provider.id, model };
  }
}

async function adapterGoogleCloud(req: AdapterRequest): Promise<AdapterResult> {
  const base = String(req.cfg.endpoint || req.provider.defaultEndpoint || 'https://texttospeech.googleapis.com/v1/text:synthesize').trim();
  if (!req.token) return { ok: false, error: 'API Key do Google Cloud TTS nao configurada', provider: req.provider.id, model: req.cfg.model };
  const url = base + (base.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(req.token);
  const model = req.cfg.model || req.provider.defaultModel;
  const voiceName = req.voice || req.cfg.voice || req.provider.voices[0] || 'pt-BR-Neural2-A';
  const ssml = buildSsml(req.text, req.direction, req.config);
  const volDb = req.direction.volume > 0 ? clamp(20 * Math.log10(req.direction.volume / 100), -20, 6) : -20;
  const body = {
    input: { ssml },
    voice: { languageCode: req.config.language || 'pt-BR', name: voiceName },
    audioConfig: {
      audioEncoding: 'LINEAR16',
      sampleRateHertz: 24000,
      speakingRate: clamp(req.direction.speed || 1, 0.25, 4),
      pitch: clamp(req.direction.pitch || 0, -20, 20),
      volumeGainDb: Math.round(volDb * 10) / 10,
    },
  };
  try {
    const r = await fetchWithTimeout(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, req.cfg.timeout_ms);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      return { ok: false, error: `Google Cloud TTS HTTP ${r.status}: ${String(j?.error?.message || '').slice(0, 200)}`, provider: req.provider.id, model };
    }
    const b64 = String(j?.audioContent || '');
    if (!b64) return { ok: false, error: 'Google Cloud TTS nao retornou audio', provider: req.provider.id, model };
    const wav = parseWavPcm(b64ToBytes(b64));
    if (!wav || !wav.pcm.length) return { ok: false, error: 'WAV invalido do Google Cloud TTS', provider: req.provider.id, model };
    return { ok: true, pcm: wav.pcm, rate: wav.rate || 24000, provider: req.provider.id, model };
  } catch (e) {
    return { ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 240), provider: req.provider.id, model };
  }
}

export async function synthesizeWithAdapter(req: AdapterRequest): Promise<AdapterResult> {
  const adapter = req.cfg.adapter || req.provider.adapter;
  if (adapter === 'gemini') return await adapterGemini(req);
  if (adapter === 'openai') return await adapterOpenAi(req);
  if (adapter === 'elevenlabs') return await adapterElevenLabs(req);
  if (adapter === 'google_cloud') return await adapterGoogleCloud(req);
  return { ok: false, error: `adaptador "${adapter}" nao suportado para sintese`, provider: req.provider.id, model: req.cfg.model };
}
