// Motor de Inteligencia Emocional: analisa o texto (e o contexto/estado) e
// decide emocao, intensidade, interpretacao (delivery), pausas e segmentos.
// Nao depende de nenhum provedor de voz: entrega VoiceDirection/VoiceSegment
// para o diretor vocal e o orquestrador.

import { cleanHumanReply } from '../humanize.ts';
import {
  DELIVERY_LIBRARY,
  EMOTION_LIBRARY,
  VOICE_PROFILES,
  type DeliveryId,
  type EmotionId,
  type VoiceConfig,
  type VoiceDirection,
  type VoiceEmotionalState,
  type VoiceSegment,
} from './voice_config.ts';

export interface AnalyzeInput {
  text: string;
  config: VoiceConfig;
  state?: Partial<VoiceEmotionalState> | null;
  context?: string;
  voice?: string;
}

export interface AnalyzeResult {
  cleanedText: string;
  direction: VoiceDirection;
  segments: VoiceSegment[];
  state: VoiceEmotionalState;
  technical: boolean;
  story: boolean;
  singing: boolean;
}

function fold(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const TAG_ALIASES: Record<string, { delivery?: DeliveryId; emotion?: EmotionId; pause?: boolean }> = {
  sussurro: { delivery: 'whisper' },
  'sussurro dramatico': { delivery: 'dramatic_whisper' },
  suspense: { delivery: 'suspense' },
  segredo: { delivery: 'secret' },
  grito: { delivery: 'shout' },
  risada: { delivery: 'laugh' },
  choro: { delivery: 'crying', emotion: 'sadness' },
  chorando: { delivery: 'crying', emotion: 'sadness' },
  respiracao: { delivery: 'breathing' },
  suspiro: { delivery: 'breathing' },
  sarcasmo: { delivery: 'sarcastic', emotion: 'irony' },
  ironia: { delivery: 'sarcastic', emotion: 'irony' },
  narracao: { delivery: 'narration' },
  narrador: { delivery: 'narration' },
  locucao: { delivery: 'commercial' },
  comercial: { delivery: 'commercial' },
  canto: { delivery: 'singing' },
  cantar: { delivery: 'singing' },
  musica: { delivery: 'singing' },
  personagem: { delivery: 'character' },
  alegria: { emotion: 'joy' },
  feliz: { emotion: 'joy' },
  tristeza: { emotion: 'sadness' },
  triste: { emotion: 'sadness' },
  raiva: { emotion: 'anger' },
  medo: { emotion: 'fear' },
  surpresa: { emotion: 'surprise' },
  carinho: { emotion: 'affection' },
  calma: { emotion: 'calm' },
  entusiasmo: { emotion: 'enthusiasm' },
  curiosidade: { emotion: 'curiosity' },
  pausa: { pause: true },
};

const TAG_RE = /\[\s*([a-zA-Z\u00C0-\u017F\s]{2,40}?)(?:\s*:\s*(\d{2,5}))?\s*\]/g;

interface TagToken {
  type: 'text' | 'tag';
  text?: string;
  delivery?: DeliveryId;
  emotion?: EmotionId;
  pauseMs?: number;
}

function parseTaggedParagraph(para: string): TagToken[] {
  const tokens: TagToken[] = [];
  let last = 0;
  TAG_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TAG_RE.exec(para))) {
    const rawName = fold(m[1] || '').replace(/\s+/g, ' ').trim();
    const alias = TAG_ALIASES[rawName];
    if (!alias) continue;
    if (m.index > last) {
      const t = para.slice(last, m.index);
      if (t.trim()) tokens.push({ type: 'text', text: t });
    }
    if (alias.pause) {
      const ms = m[2] ? clamp(parseInt(m[2], 10), 100, 4000) : 600;
      tokens.push({ type: 'tag', pauseMs: ms });
    } else {
      tokens.push({ type: 'tag', delivery: alias.delivery, emotion: alias.emotion });
    }
    last = m.index + m[0].length;
  }
  if (last < para.length) {
    const t = para.slice(last);
    if (t.trim()) tokens.push({ type: 'text', text: t });
  }
  return tokens;
}

function cleanVoiceText(raw: string): string {
  let s = cleanHumanReply(String(raw || ''));
  s = s.replace(/```[\s\S]*?```/g, ' ');
  s = s.replace(/`([^`]*)`/g, '$1');
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, ' $1 ');
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
  s = s.replace(/https?:\/\/\S+/gi, ' link ');
  s = s.replace(/[*_#~>|]+/g, ' ');
  s = s.replace(/[ \t]+/g, ' ');
  s = s.replace(/ *\n */g, '\n');
  s = s.replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

const TECH_RE =
  /\b(passo a passo|passo|instalar|instalacao|configurar|configuracao|erro|exception|stack trace|codigo|funcao|api|endpoint|comando|terminal|tutorial|documentacao|procedimento|manual|tabela|relatorio|json|sql|http|https|servidor|log|debug|variavel|parametro|script|firmware|ota|supabase|drive|git|commit|deploy|build|compilar|compilacao|arquivo|caminho|pasta|diretorio|requisicao|resposta http|status code|porta|ip|dns|tcp|udp)\b/;

function isTechnicalText(text: string): boolean {
  const t = fold(text);
  if (!t) return false;
  if (/```/.test(text)) return true;
  if (/https?:\/\//i.test(text)) return true;
  if (TECH_RE.test(t)) {
    const matches = t.match(new RegExp(TECH_RE.source, 'g')) || [];
    if (matches.length >= 2) return true;
    if (text.length > 260 && matches.length >= 1) return true;
  }
  const digits = (text.match(/\d/g) || []).length;
  if (text.length > 80 && digits / text.length > 0.12) return true;
  return false;
}

const EMOTION_PATTERNS: Array<{ id: EmotionId; weight: number; re: RegExp }> = [
  { id: 'joy', weight: 2, re: /\b(alegr\w*|feliz|felicidade|parabens|conseguiu|conseguimos|ganhamos|vitoria|otimo|otima|maravilhos\w*|incrivel|adorei|amei|que bom|eba|viva|obrigad[oa]|sucesso|comemora\w*|celebra\w*|brilhou|arrasou)\b/g },
  { id: 'enthusiasm', weight: 2, re: /\b(incrivel|demais|sensacional|maravilhos\w*|vamos la|bora|top|show|arrasou|explodiu|e isso ai|energia|animad\w*|empolgad\w*)\b/g },
  { id: 'sadness', weight: 2, re: /\b(triste|tristeza|perdi|perdemos|morreu|faleceu|saudade|saudades|chorar|choro|chorando|infelizmente|que pena|lamento|sofrer|sofrimento|depress\w*|vazio|despedida|adeus)\b/g },
  { id: 'anger', weight: 2.2, re: /\b(raiva|odio|absurdo|inaceitavel|revoltante|irritad\w*|furios\w*|nunca mais|desrespeito|palhacada|injusto|vergonha|indignad\w*)\b/g },
  { id: 'fear', weight: 2.2, re: /\b(medo|assustad\w*|assustador|tenho medo|socorro|perigo|cuidado|panico|terror|arrepi\w*|tremendo|tinha alguem|atras de mim|barulho estranho|sombra|vulto)\b/g },
  { id: 'surprise', weight: 2, re: /\b(uau|nossa|serio|nao acredito|que isso|impressionante|surpres\w*|chocad\w*|inacreditavel|meu deus|caramba)\b/g },
  { id: 'affection', weight: 1.8, re: /\b(amor|querid[oa]|carinho|te amo|com carinho|abraco|beijo|saudade de voce|obrigad[oa]|gratidao)\b/g },
  { id: 'irony', weight: 2.2, re: /\b(ironia|ironic\w*|sarcasmo|sarcastic\w*|claro que sim|imagina|com certeza|parabens mesmo|ah claro|que maravilha|so pode)\b/g },
  { id: 'curiosity', weight: 1.5, re: /\b(curios\w*|sera que|por que|porque|como funciona|o que e|quem|quando|onde|qual)\b/g },
  { id: 'calm', weight: 1.2, re: /\b(calma|tranquil\w*|relax\w*|respira|devagar|sem pressa|tudo bem|fique tranquilo)\b/g },
];

const DELIVERY_PATTERNS: Array<{ id: DeliveryId; re: RegExp }> = [
  { id: 'singing', re: /\b(cante|cantar|cantando|musica|melodia|parabens pra voce|parabens para voce|cancoes|refrao|verso|ritmo|melodico)\b/g },
  { id: 'secret', re: /\b(segredo|entre nos|nao conta|baixinho|discret\w*|segredinho)\b/g },
  { id: 'whisper', re: /\b(sussurr\w*|psiu|shh|silencio|fale baixo|voz baixa)\b/g },
  { id: 'laugh', re: /\b(haha+|hahaha+|rsrs+|rss+|kkk+|risada|rindo|piada|engracad\w*|hilariante|lol)\b/g },
  { id: 'crying', re: /\b(chorando|chorar|choro|soluc\w*|lagrimas|embargad\w*)\b/g },
  { id: 'shout', re: /\b(grito|gritando|gritou|socorro|corre|pare|sai da frente|vai embora)\b/g },
  { id: 'breathing', re: /\b(suspiro|suspir\w*|respira\w*|ufa|ai ai|cansad\w*|alivi\w*)\b/g },
  { id: 'sarcastic', re: /\b(sarcasmo|sarcastic\w*|ironia|ironic\w*|claro que sim|imagina|com certeza|parabens mesmo|ah claro)\b/g },
  { id: 'commercial', re: /\b(promocao|oferta|desconto|compre|aproveite|imperdivel|anuncie|propaganda|locucao|comercial)\b/g },
  { id: 'character', re: /\b(personagem|imite|faca a voz|como se fosse|atue como|interprete)\b/g },
  { id: 'suspense', re: /\b(suspense|nao vai acreditar|aconteceu ontem|de repente|quando ouvi|tinha alguem|barulho estranho|misterio|assustador|terror|historia|era uma vez|entao)\b/g },
  { id: 'narration', re: /\b(era uma vez|historia|conto|narracao|capitulo|contei|aconteceu)\b/g },
];

const STORY_RE = /\b(terror|assustador|suspense|misterio|historia|conto|era uma vez|fantasma|monstro|escuro|noite|barulho|sombra|medo)\b/;
const CELEBRATION_RE = /\b(parabens|comemorar|comemoracao|festa|aniversario|vitoria|ganhamos|conseguiu|sucesso|celebrar)\b/;

function countMatches(re: RegExp, text: string): number {
  const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  const m = text.match(r);
  return m ? m.length : 0;
}

function capsRatio(s: string): number {
  const letters = s.replace(/[^A-Za-z\u00C0-\u017F]/g, '');
  if (letters.length < 4) return 0;
  const upper = letters.replace(/[^A-Z\u00C0-\u017F]/g, '').length;
  return upper / letters.length;
}

function resolveDeliveryForEmotion(emotion: EmotionId, delivery: DeliveryId, config: VoiceConfig): { delivery: DeliveryId; fallback_from?: DeliveryId } {
  void emotion;
  const def = DELIVERY_LIBRARY[delivery];
  if (!def) return { delivery: 'natural' };
  if (delivery === 'singing' && !config.effects.singing) return { delivery: 'natural', fallback_from: delivery };
  if (delivery === 'suspense' && !config.effects.suspense) return { delivery: 'natural', fallback_from: delivery };
  if ((delivery === 'whisper' || delivery === 'dramatic_whisper' || delivery === 'secret') && !config.effects.whisper) {
    return { delivery: 'natural', fallback_from: delivery };
  }
  if (delivery === 'laugh' && !config.effects.laugh) return { delivery: 'natural', fallback_from: delivery };
  if (delivery === 'crying' && !config.effects.crying) return { delivery: 'natural', fallback_from: delivery };
  if (delivery === 'breathing' && !config.effects.breathing) return { delivery: 'natural', fallback_from: delivery };
  if (delivery === 'shout' && !config.effects.shout) return { delivery: 'natural', fallback_from: delivery };
  if (delivery === 'sarcastic' && !config.effects.irony) return { delivery: 'natural', fallback_from: delivery };
  if (delivery === 'character' && !config.effects.characters) return { delivery: 'natural', fallback_from: delivery };
  return { delivery };
}

interface SentenceInfo {
  text: string;
  explicitDelivery?: DeliveryId;
  explicitEmotion?: EmotionId;
  pauseBeforeMs?: number;
  pauseAfterMs?: number;
  paragraphEnd?: boolean;
}

function splitSentences(text: string): string[] {
  const out: string[] = [];
  const re = /[^.!?\u2026]+(?:[.!?\u2026]+|$)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const s = m[0].trim();
    if (s) out.push(s);
  }
  return out.length ? out : (text.trim() ? [text.trim()] : []);
}

interface SentenceAnalysis {
  emotion: EmotionId;
  delivery: DeliveryId;
  intensity: number;
  strength: number;
  explicit: boolean;
  fallback_from?: DeliveryId;
  pauseAfterMs: number;
}

function analyzeSentence(
  info: SentenceInfo,
  config: VoiceConfig,
  opts: {
    technical: boolean;
    story: boolean;
    celebration: boolean;
    prevEmotion: EmotionId;
    prevDelivery: DeliveryId;
    prevIntensity: number;
    storyProgress: number;
    sentenceIndex: number;
  },
): SentenceAnalysis {
  const raw = info.text;
  const t = fold(raw);
  const styleCap = config.style === 'natural' ? 0.6 : config.style === 'theatrical' ? 1.15 : 1;
  const exclam = (raw.match(/!/g) || []).length;
  const quest = (raw.match(/\?/g) || []).length;
  const ellipsis = /\.\.\.|\u2026/.test(raw);
  const caps = capsRatio(raw);
  const hasExplicit = !!(info.explicitDelivery || info.explicitEmotion);

  let pauseAfterMs = 160;
  if (ellipsis) pauseAfterMs = 420;
  if (/[;:]$/.test(raw.trim())) pauseAfterMs = 220;
  if (/[!?]$/.test(raw.trim())) pauseAfterMs = 180;
  if (info.paragraphEnd) pauseAfterMs = Math.max(pauseAfterMs, 320);

  if (opts.technical && !hasExplicit) {
    const delivery = 'natural' as DeliveryId;
    const intensity = Math.round(clamp(Math.min(config.intensity, 35), 10, 45));
    return { emotion: 'calm', delivery, intensity, strength: 0.2, explicit: false, pauseAfterMs: 160 };
  }

  // 1) Emocao: pontuar lexico
  const scores: Partial<Record<EmotionId, number>> = {};
  for (const p of EMOTION_PATTERNS) {
    const c = countMatches(p.re, t);
    if (c > 0) scores[p.id] = (scores[p.id] || 0) + c * p.weight;
  }
  if (exclam > 0) {
    scores.enthusiasm = (scores.enthusiasm || 0) + exclam * 0.8;
    scores.joy = (scores.joy || 0) + exclam * 0.5;
  }
  if (quest > 0) scores.curiosity = (scores.curiosity || 0) + quest * 0.8;
  if (caps > 0.55 && raw.length >= 6) {
    scores.anger = (scores.anger || 0) + 0.8;
  }
  if (opts.story && ellipsis) {
    scores.fear = (scores.fear || 0) + 0.5;
  }
  if (opts.celebration) {
    scores.joy = (scores.joy || 0) + 0.8;
  }

  let bestEmotion: EmotionId = 'neutral';
  let bestScore = 0;
  for (const [id, sc] of Object.entries(scores)) {
    if (sc > bestScore) {
      bestScore = sc;
      bestEmotion = id as EmotionId;
    }
  }

  // 2) Delivery: pontuar tecnicas
  const dScores: Partial<Record<DeliveryId, number>> = {};
  for (const p of DELIVERY_PATTERNS) {
    const c = countMatches(p.re, t);
    if (c > 0) dScores[p.id] = (dScores[p.id] || 0) + c;
  }
  if (ellipsis) dScores.suspense = (dScores.suspense || 0) + 0.8;
  if (caps > 0.6 && exclam > 0) dScores.shout = (dScores.shout || 0) + 1.2;
  if (opts.story) {
    dScores.suspense = (dScores.suspense || 0) + 0.4 + opts.storyProgress * 1.2;
    dScores.narration = (dScores.narration || 0) + 0.5;
  }
  if (exclam >= 2) dScores.commercial = (dScores.commercial || 0) + 0.3;

  let bestDelivery: DeliveryId = 'natural';
  let bestDScore = 0;
  for (const [id, sc] of Object.entries(dScores)) {
    if (sc > bestDScore) {
      bestDScore = sc;
      bestDelivery = id as DeliveryId;
    }
  }

  // 3) Explicito vence
  let explicit = false;
  if (info.explicitDelivery) {
    bestDelivery = info.explicitDelivery;
    explicit = true;
  }
  if (info.explicitEmotion) {
    bestEmotion = info.explicitEmotion;
    explicit = true;
  } else if (info.explicitDelivery && bestEmotion === 'neutral') {
    if (info.explicitDelivery === 'whisper' || info.explicitDelivery === 'dramatic_whisper' || info.explicitDelivery === 'secret') {
      bestEmotion = opts.story || opts.prevEmotion === 'fear' ? 'fear' : 'calm';
    } else if (info.explicitDelivery === 'suspense') bestEmotion = 'fear';
    else if (info.explicitDelivery === 'shout') bestEmotion = 'anger';
    else if (info.explicitDelivery === 'laugh') bestEmotion = 'joy';
    else if (info.explicitDelivery === 'crying') bestEmotion = 'sadness';
    else if (info.explicitDelivery === 'sarcastic') bestEmotion = 'irony';
    else if (info.explicitDelivery === 'singing') bestEmotion = 'joy';
    else if (info.explicitDelivery === 'commercial') bestEmotion = 'enthusiasm';
    else if (info.explicitDelivery === 'character') bestEmotion = 'neutral';
  }

  // 4) Continuidade emocional quando a frase e neutra
  const neutral = bestEmotion === 'neutral' && bestScore < 0.7 && !explicit;
  if (neutral) {
    if (opts.story) {
      bestEmotion = opts.storyProgress > 0.6 ? 'fear' : 'neutral';
      if (bestDelivery === 'natural') bestDelivery = opts.storyProgress > 0.55 ? 'suspense' : 'narration';
    } else if (opts.prevEmotion !== 'neutral' && opts.prevEmotion !== 'calm') {
      bestEmotion = opts.prevEmotion;
      if (bestDelivery === 'natural') bestDelivery = opts.prevDelivery;
    } else if (opts.celebration) {
      bestEmotion = 'joy';
    }
  }

  // 5) Ajustes especificos
  if (bestEmotion === 'fear' && bestDelivery === 'whisper') bestDelivery = 'dramatic_whisper';
  if (bestEmotion === 'fear' && (opts.story && ellipsis) && bestDelivery === 'natural') bestDelivery = 'suspense';
  if (bestEmotion === 'irony' && bestDelivery === 'natural') bestDelivery = 'sarcastic';
  if (bestEmotion === 'joy' && exclam >= 2 && bestDelivery === 'natural' && config.style !== 'natural') bestDelivery = 'laugh';
  if (bestEmotion === 'sadness' && (ellipsis || /chor|lagrim/i.test(t)) && bestDelivery === 'natural') bestDelivery = 'breathing';
  if (bestEmotion === 'anger' && caps > 0.6 && exclam > 0 && bestDelivery === 'natural') bestDelivery = 'shout';

  // 6) Efeito desabilitado -> fallback honesto
  const resolved = resolveDeliveryForEmotion(bestEmotion, bestDelivery, config);
  bestDelivery = resolved.delivery;

  // 7) Intensidade
  const emoDef = EMOTION_LIBRARY[bestEmotion] || EMOTION_LIBRARY.neutral;
  const strength = clamp(bestScore / 3 + (exclam ? 0.15 : 0) + (ellipsis ? 0.1 : 0) + (hasExplicit ? 0.35 : 0), 0, 1);
  let intensity = config.intensity * (0.55 + 0.45 * strength) + emoDef.intensity * 0.25;
  if (hasExplicit) intensity = Math.max(intensity, config.intensity * 0.9);
  if (bestEmotion === 'calm' || bestEmotion === 'neutral') intensity = Math.min(intensity, 40 + 25 * styleCap);
  if (config.style === 'natural') intensity = Math.min(intensity, 55);
  if (config.style === 'theatrical') intensity *= 1.1;
  if (neutral && !opts.story && opts.prevEmotion !== 'neutral') intensity *= 0.85;
  intensity = Math.round(clamp(intensity, 5, 100));

  const delDef = DELIVERY_LIBRARY[bestDelivery] || DELIVERY_LIBRARY.natural;
  pauseAfterMs = Math.max(pauseAfterMs, Math.round(delDef.pauseAfterMs * (config.style === 'natural' ? 0.6 : 1)));
  if (bestDelivery === 'dramatic_whisper' || bestDelivery === 'suspense') pauseAfterMs = Math.max(pauseAfterMs, 520);

  return {
    emotion: bestEmotion,
    delivery: bestDelivery,
    intensity,
    strength,
    explicit: hasExplicit,
    fallback_from: resolved.fallback_from,
    pauseAfterMs,
  };
}

function buildDirection(
  text: string,
  a: SentenceAnalysis,
  config: VoiceConfig,
  voice: string,
  pauseAfterMs: number,
): VoiceDirection {
  const emo = EMOTION_LIBRARY[a.emotion] || EMOTION_LIBRARY.neutral;
  const del = DELIVERY_LIBRARY[a.delivery] || DELIVERY_LIBRARY.natural;
  const styleFactor = config.style === 'natural' ? 0.5 : config.style === 'theatrical' ? 1.2 : 1;
  const intensityFactor = 0.35 + 0.65 * (a.intensity / 100);
  let speed = config.speed * (1 + (emo.speed - 1) * styleFactor * intensityFactor) * (1 + (del.speedMul - 1) * styleFactor * intensityFactor);
  let pitch = config.pitch + (emo.pitch + del.pitchAdd) * styleFactor * intensityFactor;
  let volume = config.volume * (emo.volume / 100) * (1 + (del.volumeMul - 1) * styleFactor * intensityFactor);
  if (a.emotion === 'neutral' && a.delivery === 'natural') {
    speed = config.speed;
    pitch = config.pitch;
    volume = config.volume;
  }
  speed = round2(clamp(speed, 0.7, 1.35));
  pitch = round2(clamp(pitch, -6, 6));
  volume = Math.round(clamp(volume, 15, 100));
  const fx = config.effects;
  const dir: VoiceDirection = {
    text,
    emotion: a.emotion,
    emotion_intensity: a.intensity,
    delivery: a.delivery,
    voice,
    speed,
    pitch,
    volume,
    pauses: pauseAfterMs > 0 ? [{ after: 'segment', duration_ms: pauseAfterMs }] : [],
    effects: {
      breathing: fx.breathing && (a.delivery === 'breathing' || a.emotion === 'fear' || a.emotion === 'sadness'),
      laugh: fx.laugh && a.delivery === 'laugh',
      crying: fx.crying && a.delivery === 'crying',
      whisper: fx.whisper && (a.delivery === 'whisper' || a.delivery === 'dramatic_whisper' || a.delivery === 'secret'),
      shout: fx.shout && a.delivery === 'shout',
      singing: fx.singing && a.delivery === 'singing',
    },
    music_generation: a.delivery === 'singing',
  };
  if (a.fallback_from) dir.fallback_from = a.fallback_from;
  return dir;
}

function detectContextualProfile(
  cleanedText: string,
  fullCtx: string,
  flags: { technical: boolean; story: boolean; celebration: boolean; singing: boolean },
): string {
  const f = fold(cleanedText);
  const all = `${f} ${fullCtx}`;
  if (flags.singing) return 'musical_artist';
  if (!flags.technical && /\b(evandro|malandro\s+das\s+mil\s+historias|amigo\s+turco\s+no\s+paraguai|primo\s+juiz.*santa\s+catarina)\b/.test(all)) {
    return 'evandro';
  }
  if (!flags.technical && /\b(pastor\s+pentecostal|pastor\s+avivado|pregacao|pregar|sermao|pulpito|culto\s+avivado|glossolalia|aleluia|gloria\s+a\s+deus|recebaaa|e\s+fogo)\b/.test(all)) {
    return 'pentecostal_preacher';
  }
  if (/\b(noticia|noticias|reportagem|jornal|telejornal|boletim|urgente|plantao|ultimas\s+noticias|segundo\s+fontes|confirmou\s+hoje|divulgou\s+nesta)\b/.test(all)) {
    return 'journalist';
  }
  if (/\b(vilao|antagonista|maligno|sombrio|dominar\s+o\s+mundo|vinganca|ha\s*ha\s*ha|muahaha|tolos)\b/.test(all)) {
    return 'dramatic_villain';
  }
  if (/\b(desenho|animacao|personagem\s+animado|cartoon|desenho\s+animado|turma|mascote|infantil)\b/.test(all)) {
    return 'animated_character';
  }
  const hasDialogue = /(?:^|\n)\s*(?:[-—]\s*\S|[A-ZÀ-Ú][a-zà-ú]{1,18}\s*:)/.test(cleanedText) || /"[^"]{4,}"\s*(?:disse|falou|respondeu|perguntou|gritou|sussurrou)/i.test(cleanedText);
  if (hasDialogue || /\b(roteiro|cena|dialogo|personagem|personagens|ator|atuacao)\b/.test(all)) {
    return 'actor';
  }
  if (/\b(documentario|natureza|ecossistema|civilizacao|seculos\s+atras|planeta|universo|ciencia\s+revela|biografia)\b/.test(all)) {
    return 'documentarian';
  }
  if (/\b(suspense|terror|misterio|sombra|assombrado|trailer|epico|cinematografico)\b/.test(all)) {
    return 'cinematic_narrator';
  }
  if (flags.story || /\b(audiobook|capitulo|era\s+uma\s+vez|conto|fabula|lenda|historia)\b/.test(all)) {
    return 'storyteller';
  }
  if (/\b(oferta|promocao|desconto|compre\s+agora|aproveite|imperdivel|garanta\s+ja|lancamento|black\s+friday|frete\s+gratis)\b/.test(all)) {
    return 'advertiser';
  }
  if (/\b(poema|poesia|verso|versos|estrofe|soneto|lirico)\b/.test(all) || (cleanedText.split('\n').length >= 4 && cleanedText.length < 500 && !flags.technical)) {
    return 'poetic';
  }
  if (/\b(piada|comedia|stand-up|engracado|humor|trocadilho|kkkkkkkk|haha)\b/.test(all)) {
    return 'comedian';
  }
  if (/\b(bem-vindos|ola\s+pessoal|fala\s+galera|no\s+programa\s+de\s+hoje|podcast|live|apresentacao)\b/.test(all)) {
    return 'presenter';
  }
  if (/\b(aula|aprenda|passo\s+a\s+passo|explicacao|conceito|definicao|exercicio|modulo|professor|didatico)\b/.test(all)) {
    return 'teacher';
  }
  if (/\b(comunicado\s+oficial|nota\s+oficial|institucional|politica\s+de\s+privacidade|termos\s+de\s+uso|compliance|lgpd|governanca)\b/.test(all)) {
    return 'institutional';
  }
  if (/\b(locucao|radio|vinheta|anuncio\s+oficial)\b/.test(all)) {
    return 'professional_announcer';
  }
  return 'natural';
}

export function analyzeVoiceText(input: AnalyzeInput): AnalyzeResult {
  const baseConfig = input.config;
  const voice = String(input.voice || baseConfig.voice || 'Aoede');
  const cleanedText = cleanVoiceText(input.text);
  const contextText = fold(String(input.context || ''));
  const stateCtx = fold(String(input.state?.conversation_context || ''));
  const fullCtx = `${contextText} ${stateCtx}`;
  const technical = isTechnicalText(cleanedText) && !/\[(sussurro|suspense|grito|risada|choro|canto|segredo|sarcasmo|ironia|personagem|narracao|locucao)/i.test(input.text);
  const story = STORY_RE.test(fold(cleanedText)) || STORY_RE.test(fullCtx);
  const celebration = CELEBRATION_RE.test(fold(cleanedText)) || CELEBRATION_RE.test(fullCtx);
  const singing = /\b(cante|cantar|cantando|musica|melodia|parabens pra voce|parabens para voce|cancoes|refrao)\b/.test(fold(cleanedText)) || /\[(?:canto|cantar|musica)\]/i.test(input.text);
  const isSmart = !baseConfig.profile || baseConfig.profile === 'smart';
  const resolvedProfile = isSmart
    ? detectContextualProfile(cleanedText, fullCtx, { technical, story, celebration, singing })
    : baseConfig.profile;
  const profDef = isSmart ? VOICE_PROFILES.find((p) => p.id === resolvedProfile) : undefined;
  const config: VoiceConfig = (isSmart && profDef?.settings)
    ? {
        ...baseConfig,
        style: profDef.settings.style || baseConfig.style,
        speed: profDef.settings.speed ?? baseConfig.speed,
        pitch: profDef.settings.pitch ?? baseConfig.pitch,
        intensity: profDef.settings.intensity ?? baseConfig.intensity,
        effects: profDef.settings.effects ? { ...baseConfig.effects, ...profDef.settings.effects } : baseConfig.effects,
      }
    : baseConfig;

  if (!cleanedText) {
    const dir = buildDirection('', { emotion: 'neutral', delivery: 'natural', intensity: 20, strength: 0, explicit: false, pauseAfterMs: 0 }, config, voice, 0);
    const state: VoiceEmotionalState = {
      current_emotion: 'neutral',
      previous_emotion: (input.state?.current_emotion as EmotionId) || 'neutral',
      emotion_intensity: 20,
      current_delivery: 'natural',
      conversation_context: String(input.state?.conversation_context || ''),
      voice_personality: config.profile,
      transition_duration: 180,
      active_effects: [],
      updated_at: new Date().toISOString(),
    };
    return { cleanedText: '', direction: dir, segments: [], state, technical: false, story: false, singing: false };
  }

  const paragraphs = cleanedText.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  const sentences: SentenceInfo[] = [];
  for (const para of paragraphs) {
    const tokens = parseTaggedParagraph(para);
    let activeDelivery: DeliveryId | undefined;
    let activeEmotion: EmotionId | undefined;
    let pendingPause = 0;
    const paraSentences: SentenceInfo[] = [];
    for (const tok of tokens) {
      if (tok.type === 'tag') {
        if (tok.pauseMs) {
          if (paraSentences.length) {
            paraSentences[paraSentences.length - 1].pauseAfterMs = Math.max(paraSentences[paraSentences.length - 1].pauseAfterMs || 0, tok.pauseMs);
          } else {
            pendingPause = Math.max(pendingPause, tok.pauseMs);
          }
        } else {
          activeDelivery = tok.delivery;
          activeEmotion = tok.emotion;
        }
        continue;
      }
      const parts = splitSentences(tok.text || '');
      for (const s of parts) {
        const info: SentenceInfo = {
          text: s,
          explicitDelivery: activeDelivery,
          explicitEmotion: activeEmotion,
          pauseBeforeMs: pendingPause || undefined,
        };
        pendingPause = 0;
        paraSentences.push(info);
      }
    }
    if (paraSentences.length) {
      paraSentences[paraSentences.length - 1].paragraphEnd = true;
      sentences.push(...paraSentences);
    }
  }

  if (!sentences.length) {
    sentences.push({ text: cleanedText, paragraphEnd: true });
  }

  const prevStateEmotion = (input.state?.current_emotion as EmotionId) || 'neutral';
  const prevStateDelivery = (input.state?.current_delivery as DeliveryId) || 'natural';
  const prevStateIntensity = Number(input.state?.emotion_intensity || 0) || 0;
  let prevEmotion: EmotionId = prevStateEmotion;
  let prevDelivery: DeliveryId = prevStateDelivery;
  let prevIntensity = prevStateIntensity;
  const analyzed: Array<{ info: SentenceInfo; a: SentenceAnalysis }> = [];
  const total = sentences.length;
  for (let i = 0; i < total; i++) {
    const info = sentences[i];
    const storyProgress = story ? i / Math.max(1, total - 1) : 0;
    const a = analyzeSentence(info, config, {
      technical,
      story,
      celebration,
      prevEmotion,
      prevDelivery,
      prevIntensity,
      storyProgress,
      sentenceIndex: i,
    });
    analyzed.push({ info, a });
    prevEmotion = a.emotion;
    prevDelivery = a.delivery;
    prevIntensity = a.intensity;
  }

  let segments: VoiceSegment[] = analyzed.map(({ info, a }, i) => {
    const pauseAfter = clamp(
      Math.max(info.pauseAfterMs || 0, a.pauseAfterMs || 0, info.paragraphEnd ? 320 : 0),
      0,
      config.limits.max_pause_ms,
    );
    const dir = buildDirection(info.text, a, config, voice, pauseAfter);
    dir.resolved_profile = resolvedProfile;
    dir.pauses = pauseAfter > 0 ? [{ after: info.text.slice(-24), duration_ms: pauseAfter }] : [];
    return { index: i, text: info.text, direction: dir, pause_after_ms: pauseAfter };
  });

  const merged: VoiceSegment[] = [];
  for (const seg of segments) {
    const last = merged[merged.length - 1];
    if (
      last &&
      last.direction.emotion === seg.direction.emotion &&
      last.direction.delivery === seg.direction.delivery &&
      Math.abs(last.direction.emotion_intensity - seg.direction.emotion_intensity) <= 12 &&
      (last.text + ' ' + seg.text).length <= 240 &&
      !seg.direction.fallback_from &&
      !last.direction.fallback_from
    ) {
      last.text = last.text + ' ' + seg.text;
      last.direction.text = last.text;
      last.pause_after_ms = seg.pause_after_ms;
      last.direction.pauses = seg.direction.pauses;
      last.direction.emotion_intensity = Math.round((last.direction.emotion_intensity + seg.direction.emotion_intensity) / 2);
    } else {
      merged.push({ ...seg, direction: { ...seg.direction, text: seg.text } });
    }
  }

  while (merged.length > config.limits.max_segments) {
    let bestIdx = 0;
    let bestLen = Infinity;
    for (let i = 0; i < merged.length - 1; i++) {
      const len = merged[i].text.length + merged[i + 1].text.length;
      if (len < bestLen) {
        bestLen = len;
        bestIdx = i;
      }
    }
    const a = merged[bestIdx];
    const b = merged[bestIdx + 1];
    a.text = a.text + ' ' + b.text;
    a.direction.text = a.text;
    a.pause_after_ms = b.pause_after_ms;
    a.direction.pauses = b.direction.pauses;
    merged.splice(bestIdx + 1, 1);
  }
  segments = merged.map((s, i) => ({ ...s, index: i }));

  const dominant = segments.reduce((best, s) => {
    const score = s.text.length * (s.direction.emotion === 'neutral' ? 0.5 : 1) * (1 + s.direction.emotion_intensity / 100);
    const bestScore = best.text.length * (best.direction.emotion === 'neutral' ? 0.5 : 1) * (1 + best.direction.emotion_intensity / 100);
    return score > bestScore ? s : best;
  }, segments[0]);
  const direction: VoiceDirection = {
    ...dominant.direction,
    text: cleanedText,
    pauses: segments.flatMap((s) => s.direction.pauses),
  };

  const activeEffects: string[] = [];
  for (const d of segments) {
    for (const [k, v] of Object.entries(d.direction.effects)) {
      if (v && !activeEffects.includes(k)) activeEffects.push(k);
    }
  }
  const state: VoiceEmotionalState = {
    current_emotion: direction.emotion,
    previous_emotion: prevStateEmotion,
    emotion_intensity: direction.emotion_intensity,
    current_delivery: direction.delivery,
    conversation_context: story ? 'story' : technical ? 'technical' : celebration ? 'celebration' : 'conversation',
    voice_personality: resolvedProfile,
    transition_duration: 180,
    active_effects: activeEffects,
    updated_at: new Date().toISOString(),
  };

  return { cleanedText, direction, segments, state, technical, story, singing };
}

export function compactState(state: VoiceEmotionalState): string {
  return [
    state.current_emotion,
    state.current_delivery,
    String(Math.round(state.emotion_intensity || 0)),
    state.conversation_context || 'conversation',
    state.voice_personality || 'natural',
  ].join('|');
}

export function parseCompactState(raw: string): Partial<VoiceEmotionalState> | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  const parts = s.split('|');
  if (parts.length < 3) return null;
  return {
    current_emotion: (parts[0] || 'neutral') as EmotionId,
    current_delivery: (parts[1] || 'natural') as DeliveryId,
    emotion_intensity: Number(parts[2]) || 0,
    conversation_context: parts[3] || 'conversation',
    voice_personality: parts[4] || 'natural',
  };
}
