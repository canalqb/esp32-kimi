// Diretor vocal: converte VoiceDirection em instrucoes de estilo (prompt),
// SSML ou parametros de API, respeitando as capacidades reais do provedor.
// Nunca finge um recurso nao suportado: marca applied/approximate.

import {
  DELIVERY_LIBRARY,
  EMOTION_LIBRARY,
  VOCAL_INTELLIGENCE_SYSTEM_INSTRUCTION,
  VOICE_PROFILES,
  type DeliveryId,
  type VoiceCapabilities,
  type VoiceConfig,
  type VoiceDirection,
  type VoiceProviderConfig,
  type VoiceProviderDef,
} from './voice_config.ts';

export interface ResolvedDelivery {
  delivery: DeliveryId;
  applied: 'native' | 'prompt' | 'ssml' | 'processing' | 'fallback';
  approximate: boolean;
  note: string;
}

export function resolveCapabilities(def?: VoiceProviderDef | null, cfg?: VoiceProviderConfig | null): VoiceCapabilities {
  const base: VoiceCapabilities = def?.capabilities || {
    streaming: false, ssml: false, emotions: false, speed: false, pitch: false,
    whisper: false, singing: false, cloning: false, music: false, formats: ['mp3'],
  };
  const c = cfg?.capabilities && typeof cfg.capabilities === 'object' ? cfg.capabilities : {};
  return {
    streaming: c.streaming !== undefined ? !!c.streaming : base.streaming,
    ssml: c.ssml !== undefined ? !!c.ssml : base.ssml,
    emotions: c.emotions !== undefined ? !!c.emotions : base.emotions,
    speed: c.speed !== undefined ? !!c.speed : base.speed,
    pitch: c.pitch !== undefined ? !!c.pitch : base.pitch,
    whisper: c.whisper !== undefined ? !!c.whisper : base.whisper,
    singing: c.singing !== undefined ? !!c.singing : base.singing,
    cloning: c.cloning !== undefined ? !!c.cloning : base.cloning,
    music: c.music !== undefined ? !!c.music : base.music,
    formats: Array.isArray(c.formats) && c.formats.length ? c.formats : base.formats,
  };
}

export function resolveDelivery(direction: VoiceDirection, config: VoiceConfig, caps: VoiceCapabilities): ResolvedDelivery {
  const delivery = direction.delivery;
  if (delivery === 'natural') {
    return { delivery: 'natural', applied: 'native', approximate: false, note: '' };
  }
  const needsEmotion = delivery !== 'natural';
  if (delivery === 'singing') {
    if (!config.effects.singing) {
      return { delivery: 'natural', applied: 'fallback', approximate: false, note: 'Canto desativado nas configuracoes; usando fala natural.' };
    }
    if (caps.singing && caps.emotions) {
      return { delivery: 'singing', applied: 'prompt', approximate: true, note: 'Estilo cantado aplicado via instrucao no TTS (pode soar como fala melodica, nao canto profissional).' };
    }
    if (caps.music) {
      return { delivery: 'singing', applied: 'native', approximate: false, note: 'Geracao musical pelo provedor configurado.' };
    }
    return { delivery: 'natural', applied: 'fallback', approximate: false, note: 'Provedor sem suporte a canto; usando fala natural.' };
  }
  if (delivery === 'whisper' || delivery === 'dramatic_whisper' || delivery === 'secret') {
    if (caps.whisper && caps.emotions) {
      return { delivery, applied: 'prompt', approximate: false, note: 'Sussurro aplicado via instrucao de estilo na mesma voz.' };
    }
    if (caps.whisper) {
      return { delivery, applied: 'native', approximate: false, note: 'Sussurro nativo do provedor.' };
    }
    if (caps.emotions) {
      return { delivery, applied: 'prompt', approximate: true, note: 'Sussurro aproximado via instrucao de estilo.' };
    }
    return { delivery, applied: 'processing', approximate: true, note: 'Provedor sem sussurro nativo; reduzindo volume e aproximando o efeito (nao e sussurro real).' };
  }
  if (needsEmotion) {
    if (caps.emotions) {
      return { delivery, applied: 'prompt', approximate: false, note: 'Interpretacao aplicada via direcao de estilo (instrucao/tags) na mesma voz.' };
    }
    if (caps.ssml) {
      return { delivery, applied: 'ssml', approximate: true, note: 'Provedor sem emocoes nativas; usando SSML (ritmo, tom e pausas) como alternativa compativel.' };
    }
    return { delivery, applied: 'processing', approximate: true, note: 'Provedor sem emocoes nativas; usando ritmo, volume e pausas como alternativa compativel.' };
  }
  return { delivery: 'natural', applied: 'native', approximate: false, note: '' };
}

function fmtSigned(n: number, digits = 2): string {
  const v = Number(n.toFixed(digits));
  return (v > 0 ? '+' : '') + String(v);
}

export function buildStyleInstruction(
  direction: VoiceDirection,
  config: VoiceConfig,
  caps: VoiceCapabilities,
  resolved?: ResolvedDelivery,
): string {
  const emo = EMOTION_LIBRARY[direction.emotion] || EMOTION_LIBRARY.neutral;
  const del = DELIVERY_LIBRARY[direction.delivery] || DELIVERY_LIBRARY.natural;
  const r = resolved || resolveDelivery(direction, config, caps);
  const parts: string[] = [];
  parts.push(
    'Voce e a mesma voz de sempre: mantenha exatamente o timbre, a identidade vocal, o sotaque e o idioma. ' +
      'Nao leia estas instrucoes em voz alta; apenas interprete o texto a seguir com naturalidade humana.',
  );
  const activeProfileId = direction.resolved_profile || config.profile || 'smart';
  const activeProfile = VOICE_PROFILES.find((p) => p.id === activeProfileId);
  if (activeProfile) {
    parts.push(`Personalidade vocal ativa: ${activeProfile.name}.${activeProfile.directive ? ' ' + activeProfile.directive : ''}`);
  }
  parts.push(VOCAL_INTELLIGENCE_SYSTEM_INSTRUCTION);
  parts.push(`Idioma: ${config.language || 'pt-BR'}${config.accent ? ` (sotaque/regionalismo: ${config.accent})` : ''}.`);
  if (direction.emotion !== 'neutral' || direction.emotion_intensity >= 30) {
    parts.push(`Emocao: ${emo.label} (intensidade ${direction.emotion_intensity}%). ${emo.instruction}`);
  }
  parts.push(`Interpretacao: ${del.label}. ${del.instruction}`);
  if (r.approximate && r.note) parts.push(`Observacao tecnica: ${r.note}`);
  const speedTxt = direction.speed < 0.95 ? 'mais lento que o normal' : direction.speed > 1.05 ? 'mais rapido que o normal' : 'ritmo normal';
  parts.push(`Ritmo: velocidade ${direction.speed}x (${speedTxt}); tom ${fmtSigned(direction.pitch)} semitons; volume ${direction.volume}%.`);
  if (direction.effects.breathing) parts.push('Inclua respiracoes e suspiros naturais e sutis quando fizer sentido.');
  if (direction.effects.laugh) parts.push('Inclua uma risada natural e breve, como alguem rindo de verdade, sem exagero.');
  if (direction.effects.crying) parts.push('Deixe a voz embargada, como quem esta chorando, com pausas emocionais.');
  if (direction.effects.whisper) parts.push('Fale em sussurro baixo, proximo e suave, com pouco volume e ar.');
  if (direction.effects.shout) parts.push('Projete a voz com intensidade, como um grito.');
  if (direction.effects.singing) parts.push('Cante a letra com melodia, notas e sustentacao vocal.');
  const pauseMs = direction.pauses?.[0]?.duration_ms || 0;
  if (pauseMs >= 300) parts.push(`Faca uma pausa natural de cerca de ${Math.min(1500, pauseMs)} ms ao final da frase.`);
  if (config.style === 'natural') parts.push('Estilo geral: sutil, natural e conversacional, sem exagero teatral.');
  else if (config.style === 'theatrical') parts.push('Estilo geral: teatral e expressivo, com variacoes claras de tom, ritmo e intencao.');
  else parts.push('Estilo geral: expressivo e equilibrado, como uma pessoa real contando algo.');
  return parts.join(' ');
}

function escapeXml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildSsml(text: string, direction: VoiceDirection, config: VoiceConfig): string {
  const rate = Math.round((direction.speed || 1) * 100);
  const pitch = Math.round((direction.pitch || 0) * 100) / 100;
  const volDb = direction.volume > 0 ? Math.round(20 * Math.log10(Math.max(0.05, direction.volume / 100)) * 10) / 10 : -20;
  const pauseMs = Math.min(2000, Math.max(0, direction.pauses?.[0]?.duration_ms || 0));
  const inner = `<prosody rate="${rate}%" pitch="${pitch >= 0 ? '+' : ''}${pitch}st" volume="${volDb >= 0 ? '+' : ''}${volDb}dB">${escapeXml(text)}</prosody>` +
    (pauseMs >= 100 ? `<break time="${Math.round(pauseMs)}ms"/>` : '');
  void config;
  return `<speak>${inner}</speak>`;
}

// Tags inline do Gemini TTS: o modelo interpreta e NAO le as tags (verificado
// com transcricao). Sao a forma correta de direcionar a mesma voz sem enviar
// instrucoes em texto extra (que o Gemini leria em voz alta).
const GEMINI_DELIVERY_TAGS: Partial<Record<DeliveryId, string>> = {
  whisper: '[whispering]',
  dramatic_whisper: '[whispering]',
  ['secret']: '[whispering]',
  shout: '[shouting]',
  laugh: '[laughs]',
  crying: '[crying]',
  breathing: '[sighs]',
  singing: '[singing]',
  suspense: '[suspenseful]',
  narration: '[narrating]',
  sarcastic: '[sarcastic]',
};

// Apenas tags verificadas por transcricao (nao lidas pelo modelo). Emocoes
// neutras/calmas nao recebem tag: a voz natural ja e calma.
const GEMINI_EMOTION_TAGS: Partial<Record<string, string>> = {
  joy: '[excited]',
  enthusiasm: '[excited]',
  sadness: '[sad]',
  anger: '[angry]',
  fear: '[scared]',
  surprise: '[surprised]',
  affection: '[affectionate]',
  irony: '[sarcastic]',
};

/** Monta o transcript do Gemini com tags inline de direcao (nunca lidas). */
export function applyGeminiStyleTags(
  text: string,
  direction: VoiceDirection,
  resolved?: ResolvedDelivery,
): string {
  const clean = String(text || '').trim();
  if (!clean) return clean;
  // Se o diretor decidiu nao usar prompt (ex.: canto desativado/fallback), nao injeta tags.
  if (resolved && resolved.applied !== 'prompt' && resolved.applied !== 'native') return clean;
  const tags: string[] = [];
  const add = (t?: string) => {
    if (t && !tags.includes(t)) tags.push(t);
  };
  add(GEMINI_DELIVERY_TAGS[direction.delivery]);
  if (!tags.length) add(GEMINI_EMOTION_TAGS[direction.emotion]);
  if (direction.effects.whisper) add('[whispering]');
  if (direction.effects.laugh) add('[laughs]');
  if (direction.effects.crying) add('[crying]');
  if (direction.effects.breathing) add('[sighs]');
  if (direction.effects.shout) add('[shouting]');
  if (direction.effects.singing) add('[singing]');
  if (!tags.length) return clean;
  return `${tags.join(' ')} ${clean}`;
}

export function directionSignature(direction: VoiceDirection, config: VoiceConfig): string {
  return [
    direction.emotion,
    direction.emotion_intensity,
    direction.delivery,
    direction.speed,
    direction.pitch,
    direction.volume,
    config.style,
    config.intensity,
    config.profile,
    config.effects.whisper ? 'w' : '-',
    config.effects.singing ? 's' : '-',
    direction.effects.breathing ? 'b' : '-',
    direction.effects.laugh ? 'l' : '-',
    direction.effects.crying ? 'c' : '-',
    direction.effects.whisper ? 'h' : '-',
    direction.effects.shout ? 'g' : '-',
  ].join(',');
}

export function describeDirection(direction: VoiceDirection, resolved?: ResolvedDelivery): Record<string, any> {
  const emo = EMOTION_LIBRARY[direction.emotion] || EMOTION_LIBRARY.neutral;
  const del = DELIVERY_LIBRARY[direction.delivery] || DELIVERY_LIBRARY.natural;
  return {
    emotion: direction.emotion,
    emotion_label: emo.label,
    delivery: direction.delivery,
    delivery_label: del.label,
    intensity: direction.emotion_intensity,
    speed: direction.speed,
    pitch: direction.pitch,
    volume: direction.volume,
    applied: resolved?.applied || 'prompt',
    approximate: !!resolved?.approximate,
    note: resolved?.note || '',
    fallback_from: direction.fallback_from || '',
  };
}
