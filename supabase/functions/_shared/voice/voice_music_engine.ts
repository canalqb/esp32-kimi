// Motor de canto e geracao musical. Canto real exige um provedor musical
// configurado (endpoint proprio). Sem provedor, o orquestrador pode tentar o
// estilo cantado via prompt no Gemini TTS, marcando singing_mode="prompt" e
// avisando que nao e canto profissional.

import { parseWavPcm } from '../audio.ts';
import type { VoiceConfig, VoiceDirection, VoiceProviderConfig, VoiceProviderDef } from './voice_config.ts';

export interface MusicRequest {
  text: string;
  direction: VoiceDirection;
  config: VoiceConfig;
  provider?: VoiceProviderDef | null;
  cfg?: VoiceProviderConfig | null;
  token?: string;
  format: 'mp3' | 'ogg';
}

export interface MusicResult {
  ok: boolean;
  supported: boolean;
  pcm?: Uint8Array;
  rate?: number;
  rawAudio?: Uint8Array;
  rawMime?: string;
  error?: string;
  provider: string;
  model: string;
}

export async function generateMusic(req: MusicRequest): Promise<MusicResult> {
  const def = req.provider;
  const cfg = req.cfg;
  if (!def || !cfg || cfg.adapter !== 'music_custom' || !cfg.enabled) {
    return {
      ok: false,
      supported: false,
      error: 'Nenhum provedor de geracao musical configurado. Configure um endpoint em Configuracoes > Inteligencia Vocal > Provedores (categoria Geracao musical) para canto real.',
      provider: '',
      model: '',
    };
  }
  const endpoint = String(cfg.endpoint || def.defaultEndpoint || '').trim();
  if (!endpoint || !/^https?:\/\//i.test(endpoint)) {
    return { ok: false, supported: false, error: 'Endpoint do provedor musical invalido ou vazio', provider: cfg.id, model: cfg.model || def.defaultModel };
  }
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (req.token) headers.Authorization = `Bearer ${req.token}`;
  const body = {
    prompt: req.text,
    lyrics: req.text,
    style: req.config.profile || 'natural',
    instrumental: false,
    voice_gender: /^(Puck|Charon|Orus|Fenrir)$/i.test(req.config.voice || '') ? 'male' : 'female',
    emotion: req.direction.emotion,
    intensity: req.direction.emotion_intensity,
    language: req.config.language || 'pt-BR',
  };
  try {
    const r = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(Math.max(10000, cfg.timeout_ms || 90000)),
    });
    if (!r.ok) {
      const txt = (await r.text().catch(() => '')).slice(0, 240);
      return { ok: false, supported: true, error: `Provedor musical HTTP ${r.status}${txt ? ': ' + txt : ''}`, provider: cfg.id, model: cfg.model || def.defaultModel };
    }
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.length) return { ok: false, supported: true, error: 'Provedor musical retornou audio vazio', provider: cfg.id, model: cfg.model || def.defaultModel };
    const isRiff = buf.length >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46;
    if (isRiff || ct.includes('wav')) {
      const wav = parseWavPcm(buf);
      if (wav && wav.pcm.length) return { ok: true, supported: true, pcm: wav.pcm, rate: wav.rate || 24000, provider: cfg.id, model: cfg.model || def.defaultModel };
      return { ok: false, supported: true, error: 'WAV invalido do provedor musical', provider: cfg.id, model: cfg.model || def.defaultModel };
    }
    if (ct.includes('mpeg') || ct.includes('mp3') || (buf.length > 2 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33)) {
      if (req.format === 'mp3') return { ok: true, supported: true, rawAudio: buf, rawMime: 'audio/mpeg', provider: cfg.id, model: cfg.model || def.defaultModel };
      return { ok: false, supported: true, error: 'Provedor musical retornou MP3; para voz do WhatsApp (OGG) use um provedor que devolva WAV', provider: cfg.id, model: cfg.model || def.defaultModel };
    }
    if (ct.includes('ogg') || (buf.length > 4 && buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53)) {
      if (req.format === 'ogg') return { ok: true, supported: true, rawAudio: buf, rawMime: 'audio/ogg', provider: cfg.id, model: cfg.model || def.defaultModel };
      return { ok: false, supported: true, error: 'Provedor musical retornou OGG; para o chat (MP3) use um provedor que devolva WAV/MP3', provider: cfg.id, model: cfg.model || def.defaultModel };
    }
    return { ok: false, supported: true, error: `Formato musical nao suportado (${ct || 'desconhecido'})`, provider: cfg.id, model: cfg.model || def.defaultModel };
  } catch (e) {
    return { ok: false, supported: true, error: (e instanceof Error ? e.message : String(e)).slice(0, 240), provider: cfg.id, model: cfg.model || def.defaultModel };
  }
}
