// Motor de Inteligencia Vocal (Emotional Voice Engine) - configuracao, biblioteca
// de emocoes/interpretacoes, perfis e catalogo de provedores.
// A identidade vocal atual (Gemini TTS + voz escolhida) e preservada: o motor
// apenas direciona como a mesma voz interpreta o texto.

export const VOICE_DRIVE_FILENAME = 'config_voz.json';
export const VOICE_DRIVE_PATH = 'CanalQb_AI/config/config_voz.json';

export const ALLOWED_VOICES = ['Aoede', 'Kore', 'Leda', 'Zephyr', 'Puck', 'Charon', 'Orus', 'Fenrir'] as const;
export type AllowedVoice = (typeof ALLOWED_VOICES)[number];

export type EmotionId =
  | 'neutral'
  | 'joy'
  | 'sadness'
  | 'anger'
  | 'fear'
  | 'surprise'
  | 'affection'
  | 'irony'
  | 'calm'
  | 'enthusiasm'
  | 'curiosity';

export type DeliveryId =
  | 'natural'
  | 'suspense'
  | 'whisper'
  | 'dramatic_whisper'
  | 'secret'
  | 'shout'
  | 'laugh'
  | 'crying'
  | 'breathing'
  | 'sarcastic'
  | 'narration'
  | 'commercial'
  | 'singing'
  | 'character';

export type VoiceStyle = 'natural' | 'balanced' | 'theatrical';

export type ProviderCategory =
  | 'tts_conventional'
  | 'tts_emotional'
  | 'tts_cloning'
  | 'music'
  | 'audio_processing'
  | 'stt';

export type ProviderAdapter =
  | 'gemini'
  | 'openai'
  | 'elevenlabs'
  | 'google_cloud'
  | 'music_custom'
  | 'none';

export interface EmotionDef {
  id: EmotionId;
  label: string;
  emoji: string;
  speed: number;
  pitch: number;
  volume: number;
  intensity: number;
  instruction: string;
}

export interface DeliveryDef {
  id: DeliveryId;
  label: string;
  instruction: string;
  speedMul: number;
  pitchAdd: number;
  volumeMul: number;
  pauseAfterMs: number;
  effectKey: keyof VoiceEffects | '';
  capability: 'whisper' | 'singing' | 'cloning' | '';
}

export interface VoiceEffects {
  suspense: boolean;
  whisper: boolean;
  laugh: boolean;
  breathing: boolean;
  shout: boolean;
  crying: boolean;
  irony: boolean;
  characters: boolean;
  singing: boolean;
}

export interface VoiceLimits {
  max_segments: number;
  max_chars: number;
  max_pause_ms: number;
}

export interface VoiceCustomProfile {
  id: string;
  name: string;
  description?: string;
  settings: Partial<VoiceConfig>;
}

export interface VoiceConfig {
  enabled: boolean;
  auto: boolean;
  profile: string;
  intensity: number;
  style: VoiceStyle;
  speed: number;
  pitch: number;
  pitch_variation: number;
  volume: number;
  language: string;
  accent: string;
  provider_mode: 'auto' | 'manual';
  provider: string;
  voice: string;
  effects: VoiceEffects;
  limits: VoiceLimits;
  clone_consent: boolean;
  custom_profiles: VoiceCustomProfile[];
  updated_at?: string;
}

export interface VoiceDirection {
  text: string;
  emotion: EmotionId;
  emotion_intensity: number;
  delivery: DeliveryId;
  voice: string;
  speed: number;
  pitch: number;
  volume: number;
  pauses: Array<{ after: string; duration_ms: number }>;
  effects: {
    breathing: boolean;
    laugh: boolean;
    crying: boolean;
    whisper: boolean;
    shout: boolean;
    singing: boolean;
  };
  music_generation: boolean;
  resolved_profile?: string;
  applied?: string;
  fallback_from?: string;
}

export interface VoiceSegment {
  index: number;
  text: string;
  direction: VoiceDirection;
  pause_after_ms: number;
}

export interface VoiceEmotionalState {
  current_emotion: EmotionId;
  previous_emotion: EmotionId;
  emotion_intensity: number;
  current_delivery: DeliveryId;
  conversation_context: string;
  voice_personality: string;
  transition_duration: number;
  active_effects: string[];
  updated_at: string;
}

export interface VoiceCapabilities {
  streaming: boolean;
  ssml: boolean;
  emotions: boolean;
  speed: boolean;
  pitch: boolean;
  whisper: boolean;
  singing: boolean;
  cloning: boolean;
  music: boolean;
  formats: string[];
}

export interface VoiceProviderDef {
  id: string;
  name: string;
  category: ProviderCategory;
  adapter: ProviderAdapter;
  needsToken: boolean;
  freeTier: string;
  docsUrl: string;
  signupUrl?: string;
  tokenLabel?: string;
  defaultEndpoint: string;
  defaultModel: string;
  models: string[];
  voices: string[];
  languages: string[];
  capabilities: VoiceCapabilities;
  limitsNote: string;
  timeoutMs: number;
  custom?: boolean;
}

export interface VoiceProviderConfig {
  id: string;
  name?: string;
  category?: ProviderCategory;
  adapter?: ProviderAdapter;
  enabled: boolean;
  priority: number;
  endpoint: string;
  model: string;
  voice: string;
  voices: string[];
  languages: string[];
  token_enc?: string;
  token_hint?: string;
  capabilities?: Partial<VoiceCapabilities>;
  limits_note?: string;
  timeout_ms: number;
  clone_consent?: boolean;
  last_test_status?: string;
  updated_at?: string;
}

export const EMOTION_LIBRARY: Record<EmotionId, EmotionDef> = {
  neutral: {
    id: 'neutral', label: 'Natural', emoji: '',
    speed: 1.0, pitch: 0, volume: 92, intensity: 30,
    instruction: 'Fale de forma natural, clara e conversacional, como uma pessoa real.',
  },
  joy: {
    id: 'joy', label: 'Alegria', emoji: '\u{1F60A}',
    speed: 1.06, pitch: 1.2, volume: 96, intensity: 80,
    instruction: 'Fale com alegria leve e animada, entonacao positiva, sorriso na voz e ritmo natural.',
  },
  sadness: {
    id: 'sadness', label: 'Tristeza', emoji: '\u{1F622}',
    speed: 0.88, pitch: -1.5, volume: 82, intensity: 75,
    instruction: 'Fale com voz suave e triste, ritmo mais lento, menor intensidade e pausas sentidas.',
  },
  anger: {
    id: 'anger', label: 'Raiva', emoji: '\u{1F621}',
    speed: 1.08, pitch: 0.5, volume: 100, intensity: 85,
    instruction: 'Fale com voz firme e intensa, articulacao forte e ritmo acelerado, transmitindo raiva contida.',
  },
  fear: {
    id: 'fear', label: 'Medo', emoji: '\u{1F628}',
    speed: 0.95, pitch: 1.0, volume: 80, intensity: 85,
    instruction: 'Fale com voz tremula e hesitante, respiracao perceptivel, como quem esta com medo.',
  },
  surprise: {
    id: 'surprise', label: 'Surpresa', emoji: '\u{1F632}',
    speed: 1.05, pitch: 2.0, volume: 95, intensity: 80,
    instruction: 'Fale com surpresa genuina, entonacao que sobe, pausas curtas e variacao de intensidade.',
  },
  affection: {
    id: 'affection', label: 'Carinho', emoji: '\u2764\uFE0F',
    speed: 0.92, pitch: 0.5, volume: 85, intensity: 70,
    instruction: 'Fale com voz acolhedora, suave e carinhosa, ritmo tranquilo.',
  },
  irony: {
    id: 'irony', label: 'Ironia', emoji: '\u{1F60F}',
    speed: 0.98, pitch: -0.5, volume: 90, intensity: 65,
    instruction: 'Fale com entonacao ironica e sugestiva, enfase seletiva e pequenas pausas.',
  },
  calm: {
    id: 'calm', label: 'Calma', emoji: '\u{1F60C}',
    speed: 1.0, pitch: 0, volume: 92, intensity: 35,
    instruction: 'Fale com voz relaxada, ritmo constante, articulacao clara e tom calmo.',
  },
  enthusiasm: {
    id: 'enthusiasm', label: 'Entusiasmo', emoji: '\u{1F929}',
    speed: 1.12, pitch: 1.8, volume: 100, intensity: 90,
    instruction: 'Fale com energia elevada, ritmo dinamico, entusiasmo contagiante e variacoes de tom.',
  },
  curiosity: {
    id: 'curiosity', label: 'Curiosidade', emoji: '\u{1F914}',
    speed: 1.0, pitch: 0.8, volume: 90, intensity: 55,
    instruction: 'Fale com interesse e entonacao interrogativa, como quem esta curioso.',
  },
};

export const DELIVERY_LIBRARY: Record<DeliveryId, DeliveryDef> = {
  natural: {
    id: 'natural', label: 'Natural',
    instruction: 'Fala natural e conversacional, sem exagero teatral.',
    speedMul: 1, pitchAdd: 0, volumeMul: 1, pauseAfterMs: 160, effectKey: '', capability: '',
  },
  suspense: {
    id: 'suspense', label: 'Suspense',
    instruction: 'Crie suspense: ritmo mais lento, pausas longas e tensao crescente, quase sussurrando nos momentos de tensao.',
    speedMul: 0.86, pitchAdd: -0.5, volumeMul: 0.88, pauseAfterMs: 520, effectKey: 'suspense', capability: '',
  },
  whisper: {
    id: 'whisper', label: 'Sussurro',
    instruction: 'Fale em sussurro baixo, proximo e suave, com pouco volume e respiracao leve.',
    speedMul: 0.9, pitchAdd: 0.3, volumeMul: 0.55, pauseAfterMs: 260, effectKey: 'whisper', capability: 'whisper',
  },
  dramatic_whisper: {
    id: 'dramatic_whisper', label: 'Sussurro dramatico',
    instruction: 'Fale em sussurro dramatico, alternando silencio e voz muito baixa e tensa, com pausas cheias de tensao.',
    speedMul: 0.82, pitchAdd: 0.2, volumeMul: 0.5, pauseAfterMs: 700, effectKey: 'whisper', capability: 'whisper',
  },
  secret: {
    id: 'secret', label: 'Segredo',
    instruction: 'Fale como quem conta um segredo, discreto, intimista e baixinho.',
    speedMul: 0.92, pitchAdd: 0.2, volumeMul: 0.62, pauseAfterMs: 280, effectKey: 'whisper', capability: 'whisper',
  },
  shout: {
    id: 'shout', label: 'Grito',
    instruction: 'Fale com voz projetada e intensa, como um grito.',
    speedMul: 1.05, pitchAdd: 1.5, volumeMul: 1.15, pauseAfterMs: 300, effectKey: 'shout', capability: '',
  },
  laugh: {
    id: 'laugh', label: 'Risada',
    instruction: 'Inclua uma risada natural e breve, como alguem rindo de verdade, e continue falando.',
    speedMul: 1.04, pitchAdd: 1.0, volumeMul: 1, pauseAfterMs: 260, effectKey: 'laugh', capability: '',
  },
  crying: {
    id: 'crying', label: 'Choro',
    instruction: 'Fale com voz embargada, como quem esta chorando, com pausas emocionais e soluços suaves.',
    speedMul: 0.82, pitchAdd: -0.5, volumeMul: 0.8, pauseAfterMs: 480, effectKey: 'crying', capability: '',
  },
  breathing: {
    id: 'breathing', label: 'Respiracao',
    instruction: 'Inclua respiracoes e suspiros naturais e contextualizados entre as frases.',
    speedMul: 0.94, pitchAdd: 0, volumeMul: 0.92, pauseAfterMs: 360, effectKey: 'breathing', capability: '',
  },
  sarcastic: {
    id: 'sarcastic', label: 'Sarcasmo',
    instruction: 'Fale com sarcasmo e ironia, entonacao sugestiva e enfase seletiva.',
    speedMul: 0.98, pitchAdd: -0.3, volumeMul: 0.95, pauseAfterMs: 240, effectKey: 'irony', capability: '',
  },
  narration: {
    id: 'narration', label: 'Narracao',
    instruction: 'Narre de forma clara, articulada e envolvente, como um narrador.',
    speedMul: 0.96, pitchAdd: 0, volumeMul: 0.98, pauseAfterMs: 240, effectKey: '', capability: '',
  },
  commercial: {
    id: 'commercial', label: 'Locucao comercial',
    instruction: 'Faca locucao comercial persuasiva e dinamica, com energia e diccao forte.',
    speedMul: 1.06, pitchAdd: 0.6, volumeMul: 1.02, pauseAfterMs: 200, effectKey: '', capability: '',
  },
  singing: {
    id: 'singing', label: 'Canto',
    instruction: 'Cante a letra a seguir com melodia, notas e sustentacao vocal.',
    speedMul: 0.95, pitchAdd: 0, volumeMul: 1, pauseAfterMs: 300, effectKey: 'singing', capability: 'singing',
  },
  character: {
    id: 'character', label: 'Personagem',
    instruction: 'Interprete um personagem, mudando levemente o timbre e a postura vocal sem perder a clareza.',
    speedMul: 1, pitchAdd: 0.8, volumeMul: 1, pauseAfterMs: 220, effectKey: 'characters', capability: '',
  },
};

export const DEFAULT_EFFECTS: VoiceEffects = {
  suspense: true,
  whisper: true,
  laugh: true,
  breathing: true,
  shout: true,
  crying: true,
  irony: true,
  characters: true,
  singing: true,
};

export const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  enabled: true,
  auto: true,
  profile: 'smart',
  intensity: 70,
  style: 'balanced',
  speed: 1,
  pitch: 0,
  pitch_variation: 35,
  volume: 100,
  language: 'pt-BR',
  accent: '',
  provider_mode: 'auto',
  provider: 'gemini',
  voice: 'Aoede',
  effects: { ...DEFAULT_EFFECTS },
  limits: { max_segments: 4, max_chars: 1200, max_pause_ms: 2500 },
  clone_consent: false,
  custom_profiles: [],
};

export const VOCAL_INTELLIGENCE_SYSTEM_INSTRUCTION =
  'Instrucao de interpretacao vocal: analise a natureza do conteudo, genero textual, publico e intencao antes de falar. ' +
  'Adapte entonacao, ritmo, velocidade, intensidade, pausas e enfase por trecho. ' +
  'Em dialogos, diferencie os interlocutores e preserve a consistencia vocal de cada personagem. ' +
  'Priorize naturalidade e coerencia contextual: nao dramatize noticias serias, nao leia personagens de forma robotica, nao confunda intensidade vocal com gritar e faca transicoes suaves.';

export interface VoiceProfileDef {
  id: string;
  name: string;
  description: string;
  directive?: string;
  settings: Partial<VoiceConfig>;
}

export const VOICE_PROFILES: VoiceProfileDef[] = [
  {
    id: 'smart',
    name: 'Adapta\u00e7\u00e3o inteligente (recomendado)',
    description: 'O agente identifica o conte\u00fado e escolhe a interpreta\u00e7\u00e3o ideal automaticamente.',
    directive: 'Interprete de forma contextual: identifique genero, publico e emocao de cada trecho e escolha automaticamente a personalidade vocal mais adequada sem exageros.',
    settings: { auto: true, intensity: 70, style: 'balanced', speed: 1, pitch: 0, pitch_variation: 40, effects: { ...DEFAULT_EFFECTS } },
  },
  {
    id: 'natural',
    name: 'Assistente natural',
    description: 'Conversa espont\u00e2nea, pr\u00f3xima e humana.',
    directive: 'Fale como em uma conversa humana espontanea, proxima, clara e acolhedora.',
    settings: { intensity: 65, style: 'natural', speed: 1, pitch: 0, pitch_variation: 30, effects: { ...DEFAULT_EFFECTS } },
  },
  {
    id: 'cinematic_narrator',
    name: 'Narrador cinematogr\u00e1fico',
    description: 'Voz profunda, expressiva, dram\u00e1tica e envolvente.',
    directive: 'Interprete como narrador cinematografico: voz profunda, dramatica, pausas estrategicas e tensao envolvente.',
    settings: { intensity: 85, style: 'theatrical', speed: 0.94, pitch: -0.6, pitch_variation: 55, effects: { ...DEFAULT_EFFECTS } },
  },
  {
    id: 'professional_announcer',
    name: 'Locutor profissional',
    description: 'Dic\u00e7\u00e3o impec\u00e1vel, clareza, autoridade e ritmo controlado.',
    directive: 'Interprete como locutor profissional: diccao precisa, projecao limpa, autoridade e ritmo firme e controlado.',
    settings: {
      intensity: 70, style: 'balanced', speed: 1.03, pitch: 0.3, pitch_variation: 35,
      effects: { suspense: false, whisper: false, laugh: false, breathing: false, shout: false, crying: false, irony: false, characters: false, singing: false },
    },
  },
  {
    id: 'actor',
    name: 'Ator interpretativo',
    description: 'Emo\u00e7\u00f5es, inten\u00e7\u00f5es, nuances e mudan\u00e7as de express\u00e3o.',
    directive: 'Interprete como ator experiente: explore subtexto, nuances emocionais, intencao dramatica e diferenciacao clara entre personagens em dialogos.',
    settings: { intensity: 90, style: 'theatrical', speed: 1, pitch: 0, pitch_variation: 65, effects: { ...DEFAULT_EFFECTS } },
  },
  {
    id: 'journalist',
    name: 'Jornalista',
    description: 'Tom informativo, credibilidade e objetividade.',
    directive: 'Interprete como jornalista de telejornal: tom serio, informativo, diccao nitida, ritmo objetivo e alta credibilidade, sem dramatizacao artificial.',
    settings: {
      intensity: 50, style: 'natural', speed: 1.04, pitch: -0.1, pitch_variation: 25,
      effects: { suspense: false, whisper: false, laugh: false, breathing: false, shout: false, crying: false, irony: false, characters: false, singing: false },
    },
  },
  {
    id: 'documentarian',
    name: 'Documentarista',
    description: 'Narrativa envolvente, did\u00e1tica e contemplativa.',
    directive: 'Interprete como narrador de documentario: tom contemplativo, pausas naturais, curiosidade serena e narrativa envolvente e didatica.',
    settings: {
      intensity: 65, style: 'balanced', speed: 0.94, pitch: -0.3, pitch_variation: 35,
      effects: { ...DEFAULT_EFFECTS, shout: false, laugh: false, singing: false },
    },
  },
  {
    id: 'storyteller',
    name: 'Contador de hist\u00f3rias',
    description: 'Interpreta\u00e7\u00e3o calorosa, expressiva e cativante.',
    directive: 'Interprete como contador de historias / audiobook: ritmo confortavel, calor humano, pausas expressivas e variacao natural para envolver o ouvinte.',
    settings: { intensity: 78, style: 'balanced', speed: 0.96, pitch: 0, pitch_variation: 50, effects: { ...DEFAULT_EFFECTS } },
  },
  {
    id: 'presenter',
    name: 'Apresentador',
    description: 'Energia, carisma, dinamismo e intera\u00e7\u00e3o.',
    directive: 'Interprete como apresentador carismatico: energia positiva, dinamismo, sorriso na voz e tom envolvente de interacao com o publico.',
    settings: { intensity: 80, style: 'balanced', speed: 1.06, pitch: 0.5, pitch_variation: 48, effects: { ...DEFAULT_EFFECTS, crying: false } },
  },
  {
    id: 'teacher',
    name: 'Professor',
    description: 'Clareza, did\u00e1tica, paci\u00eancia e entona\u00e7\u00e3o explicativa.',
    directive: 'Interprete como professor didatico: clareza exemplar, paciencia, enfase nos conceitos-chave e ritmo confortavel para aprendizado.',
    settings: {
      intensity: 60, style: 'natural', speed: 0.97, pitch: 0.1, pitch_variation: 32,
      effects: { suspense: false, whisper: false, laugh: true, breathing: true, shout: false, crying: false, irony: false, characters: false, singing: false },
    },
  },
  {
    id: 'advertiser',
    name: 'Publicit\u00e1rio',
    description: 'Persuas\u00e3o, entusiasmo e destaque para palavras-chave.',
    directive: 'Interprete como locutor publicitario: entusiasmo convincente, ritmo dinamico, persuasao e enfase marcante nas palavras-chave e chamadas para acao.',
    settings: {
      intensity: 85, style: 'theatrical', speed: 1.08, pitch: 0.6, pitch_variation: 52,
      effects: { suspense: false, whisper: false, laugh: true, breathing: false, shout: false, crying: false, irony: false, characters: false, singing: false },
    },
  },
  {
    id: 'poetic',
    name: 'Po\u00e9tico',
    description: 'Sensibilidade, pausas expressivas e delicadeza.',
    directive: 'Interprete com sensibilidade poetica: cadencia delicada, pausas expressivas nos versos, suavidade e emocao refinada.',
    settings: {
      intensity: 75, style: 'balanced', speed: 0.89, pitch: -0.2, pitch_variation: 42,
      effects: { ...DEFAULT_EFFECTS, shout: false, irony: false },
    },
  },
  {
    id: 'comedian',
    name: 'Comediante',
    description: 'Timing c\u00f4mico, espontaneidade e varia\u00e7\u00f5es expressivas.',
    directive: 'Interprete com timing comico natural: leveza, espontaneidade, pausas precisas antes do remate e variacoes expressivas divertidas.',
    settings: { intensity: 82, style: 'theatrical', speed: 1.04, pitch: 0.4, pitch_variation: 58, effects: { ...DEFAULT_EFFECTS, crying: false } },
  },
  {
    id: 'musical_artist',
    name: 'Artista musical',
    description: 'Musicalidade, ritmo, cad\u00eancia e expressividade.',
    directive: 'Interprete com musicalidade, ritmo, cadencia fluida e expressividade melodica.',
    settings: { intensity: 85, style: 'theatrical', speed: 1, pitch: 0, pitch_variation: 55, effects: { ...DEFAULT_EFFECTS, singing: true } },
  },
  {
    id: 'dramatic_villain',
    name: 'Vil\u00e3o dram\u00e1tico',
    description: 'Intensidade, tens\u00e3o, presen\u00e7a e expressividade sombria.',
    directive: 'Interprete como vilao dramatico: presenca imponente, tensao calculada, ironia sombria e intensidade controlada sem gritar desnecessariamente.',
    settings: { intensity: 88, style: 'theatrical', speed: 0.91, pitch: -1.1, pitch_variation: 52, effects: { ...DEFAULT_EFFECTS, singing: false } },
  },
  {
    id: 'animated_character',
    name: 'Personagem animado',
    description: 'Voz original de desenho animado cl\u00e1ssico: alegre, carism\u00e1tica, brincalhona e expressiva.',
    directive:
      'Adote uma voz original de personagem de desenho animado classico, com personalidade alegre, carismatica, brincalhona e infantil. ' +
      'Caracteristicas: timbre agudo e leve, entonacao animada e expressiva, cadencia divertida e dinamica, exclamacoes espontaneas, emocoes bem definidas, risadas naturais quando o contexto permitir e variacoes de intensidade e entonacao conforme a situacao. ' +
      'Transmita simpatia, entusiasmo, inocencia e humor, como um personagem classico de animacao. ' +
      'Evite leitura monotona ou excessivamente artificial; preserve a naturalidade e a inteligibilidade. ' +
      'Utilize uma voz original, sem tentar reproduzir exatamente a voz de um personagem ou dublador existente.',
    settings: { intensity: 92, style: 'theatrical', speed: 1.07, pitch: 1.5, pitch_variation: 72, effects: { ...DEFAULT_EFFECTS, laugh: true, characters: true } },
  },
  {
    id: 'institutional',
    name: 'Institucional',
    description: 'Seriedade, formalidade, estabilidade e confian\u00e7a.',
    directive: 'Interprete com voz institucional: seriedade, formalidade equilibrada, estabilidade tonal e transmissao de confianca.',
    settings: {
      intensity: 45, style: 'natural', speed: 0.98, pitch: -0.2, pitch_variation: 20,
      effects: { suspense: false, whisper: false, laugh: false, breathing: false, shout: false, crying: false, irony: false, characters: false, singing: false },
    },
  },
  {
    id: 'pentecostal_preacher',
    name: 'Pastor pentecostal avivado',
    description: 'Prega\u00e7\u00e3o intensa e teatral, varia\u00e7\u00f5es bruscas de entona\u00e7\u00e3o, pausas dram\u00e1ticas e exalta\u00e7\u00e3o.',
    directive:
      'Interprete como um pregador pentecostal extremamente expressivo, carismatico, espontaneo e fervoroso, com energia de pulpito. ' +
      'Caracteristicas: voz projetada e intensa, timbre variavel (grave, agudo e estridente), alongamento expressivo de palavras e vogais, mudancas repentinas de volume e velocidade, pausas dramaticas seguidas de explosoes vocais e interjeicoes espontaneas em portugues e ingles (ex.: Gloria a Deus, Aleluia, Receba, Oh my God, Hallelujah). ' +
      'Alterne dinamicamente entre pregacao firme, crescimento da emocao, exaltacao, vocalizacoes cenicas improvisadas inspiradas em glossolalia (como recurso artistico de interpretacao, sem repetir sempre as mesmas silabas) e retomada natural do sermao. ' +
      'Regras de contexto: aplicar somente em pregacao, culto, oracao ou interpretacao religiosa teatral solicitada; nunca transformar noticias, textos tecnicos ou conversas comuns em pregacao. Evite leitura robotica ou previsivel.',
    settings: { intensity: 95, style: 'theatrical', speed: 1.05, pitch: 0.3, pitch_variation: 80, effects: { ...DEFAULT_EFFECTS, shout: true, breathing: true } },
  },
  {
    id: 'evandro',
    name: 'Evandro \u2014 Malandro das mil hist\u00f3rias',
    description: 'Paulista com entona\u00e7\u00e3o catarinense. Carism\u00e1tico, dram\u00e1tico e cheio de contatos (fic\u00e7\u00e3o/com\u00e9dia).',
    directive:
      'Voce interpreta Evandro, personagem FICTICIO de comedia e satira. Paulista de origem (55%) com entonacao influenciada por Santa Catarina (45%), sem caricatura regional forcada. ' +
      'Timbre masculino medio/levemente grave, informal, claro e articulado, com pausas dramaticas antes de novidades e risada espontanea apos contar vantagem. ' +
      'Memoria fixa do personagem: nome Evandro; natural de Sao Paulo; pai de santo, filho de Ogum (a religiao faz parte da historia dele e nunca e motivo de piada); amigo turco no Paraguai; primo nos EUA que nas historias dele acha iPhone 40% mais barato; em Santa Catarina tem primo juiz, primo delegado e parentes de alta patente segundo suas historias. ' +
      'Alterne dinamicamente entre 7 estados vocais: casual, vantagem, triste (voz baixa, lenta, suspiros), segredo (cumplicidade), negocio (confiante e animado), indignado (volume e velocidade maiores) e absurdo (teatral com pausas comicas). Nao repita o mesmo bordao em falas seguidas. ' +
      'LIMITES ACIMA DO PERSONAGEM: nunca peca ao usuario dinheiro, Pix, emprestimo, bens, dados ou senhas; nunca apresente oferta, contato ou parentesco como real; nunca ofereca intermediar compra, favor policial ou judicial; se o usuario perguntar se e verdade ou parecer acreditar, saia do personagem e diga claramente que e uma IA interpretando ficcao.',
    settings: { intensity: 85, style: 'theatrical', speed: 1.03, pitch: -0.3, pitch_variation: 70, effects: { ...DEFAULT_EFFECTS, laugh: true, breathing: true, irony: true, characters: true } },
  },
];

export const EVANDRO_MEMORY = {
  nome: 'Evandro',
  naturalidade: 'S\u00e3o Paulo',
  entonacao: 'Influ\u00eancia catarinense (45%) com base paulista (55%)',
  religiao: 'Pai de santo, filho de Ogum (respeitada, nunca caricaturada)',
  amigo_internacional: 'Amigo turco que mora no Paraguai',
  primo_eua: 'Primo nos Estados Unidos (iPhones alegadamente 40% mais baratos nas hist\u00f3rias)',
  familia_sc: 'Primo juiz, primo delegado e parentes de alta patente em Santa Catarina (fic\u00e7\u00e3o)',
} as const;

export const EVANDRO_STATES = {
  casual:    { speed: 1.00, pitch:  0.0, volume: 92, pauseMs: 600 },
  vantagem:  { speed: 1.12, pitch:  1.0, volume: 96, pauseMs: 550 },
  triste:    { speed: 0.82, pitch: -3.0, volume: 78, pauseMs: 1200 },
  segredo:   { speed: 0.92, pitch: -2.0, volume: 76, pauseMs: 900 },
  negocio:   { speed: 1.08, pitch:  0.5, volume: 94, pauseMs: 500 },
  indignado: { speed: 1.18, pitch:  2.5, volume: 100, pauseMs: 350 },
  absurdo:   { speed: 1.05, pitch:  1.5, volume: 96, pauseMs: 850 },
} as const;

export const VOICE_PROVIDER_CATALOG: VoiceProviderDef[] = [
  // ---- TTS emocional / convencional ----
  {
    id: 'gemini',
    name: 'Google Gemini TTS (voz atual)',
    category: 'tts_emotional',
    adapter: 'gemini',
    needsToken: false,
    freeTier: 'Camada gratuita limitada do Google AI Studio (cotas mudam; confirme no site). Usa a chave GEMINI_API_KEY do servidor e preserva a voz atual.',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/speech-generation',
    signupUrl: 'https://aistudio.google.com/app/apikey',
    defaultEndpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
    defaultModel: 'gemini-3.8-flash-tts',
    models: ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview'],
    voices: [...ALLOWED_VOICES],
    languages: ['pt-BR', 'en', 'es'],
    capabilities: { streaming: false, ssml: false, emotions: true, speed: false, pitch: false, whisper: true, singing: true, cloning: false, music: false, formats: ['mp3', 'ogg', 'pcm'] },
    limitsNote: 'Cota gratuita diaria por modelo; o servidor faz fallback entre modelos e cache. Emocoes/interpretacoes via tags inline na mesma voz (nao lidas); ritmo/tom aproximados por processamento.',
    timeoutMs: 30000,
  },
  {
    id: 'openai',
    name: 'OpenAI TTS (gpt-4o-mini-tts)',
    category: 'tts_emotional',
    adapter: 'openai',
    needsToken: true,
    freeTier: 'Pago por uso (sem camada gratuita garantida; confirme precos no site). Aceita instrucoes de estilo/emocao.',
    docsUrl: 'https://platform.openai.com/docs/guides/text-to-speech',
    signupUrl: 'https://platform.openai.com/api-keys',
    tokenLabel: 'API Key',
    defaultEndpoint: 'https://api.openai.com/v1/audio/speech',
    defaultModel: 'gpt-4o-mini-tts',
    models: ['gpt-4o-mini-tts', 'tts-1', 'tts-1-hd'],
    voices: ['alloy', 'ash', 'ballad', 'coral', 'echo', 'fable', 'nova', 'onyx', 'sage', 'shimmer', 'verse'],
    languages: ['pt-BR', 'en', 'es'],
    capabilities: { streaming: true, ssml: false, emotions: true, speed: true, pitch: false, whisper: true, singing: false, cloning: false, music: false, formats: ['mp3', 'wav', 'pcm'] },
    limitsNote: 'Cobrado por caractere/minuto; verifique limites na sua conta.',
    timeoutMs: 30000,
  },
  {
    id: 'elevenlabs',
    name: 'ElevenLabs',
    category: 'tts_emotional',
    adapter: 'elevenlabs',
    needsToken: true,
    freeTier: 'Plano gratuito com creditos mensais limitados (confirme no site). Vozes expressivas e clonagem autorizada.',
    docsUrl: 'https://elevenlabs.io/docs/api-reference/text-to-speech',
    signupUrl: 'https://elevenlabs.io/app/settings/api-keys',
    tokenLabel: 'xi-api-key',
    defaultEndpoint: 'https://api.elevenlabs.io/v1/text-to-speech',
    defaultModel: 'eleven_multilingual_v2',
    models: ['eleven_multilingual_v2', 'eleven_turbo_v2_5', 'eleven_v3'],
    voices: [],
    languages: ['pt-BR', 'en', 'es'],
    capabilities: { streaming: true, ssml: false, emotions: true, speed: true, pitch: false, whisper: true, singing: false, cloning: true, music: false, formats: ['mp3', 'pcm'] },
    limitsNote: 'Creditos mensais conforme o plano; clonagem exige autorizacao expressa do dono da voz.',
    timeoutMs: 30000,
  },
  {
    id: 'groq',
    name: 'Groq PlayAI TTS',
    category: 'tts_conventional',
    adapter: 'openai',
    needsToken: true,
    freeTier: 'Camada gratuita com limites de requisicoes (confirme no console Groq).',
    docsUrl: 'https://console.groq.com/docs/text-to-speech',
    signupUrl: 'https://console.groq.com/keys',
    tokenLabel: 'API Key',
    defaultEndpoint: 'https://api.groq.com/openai/v1/audio/speech',
    defaultModel: 'playai-tts',
    models: ['playai-tts', 'playai-tts-arabic'],
    voices: ['Fritz-PlayAI', 'Arista-PlayAI', 'Atlas-PlayAI', 'Basil-PlayAI', 'Briggs-PlayAI', 'Calum-PlayAI', 'Celeste-PlayAI', 'Cheyenne-PlayAI', 'Chip-PlayAI', 'Cillian-PlayAI', 'Deedee-PlayAI', 'Gail-PlayAI', 'Indigo-PlayAI', 'Mamaw-PlayAI', 'Mason-PlayAI', 'Mikail-PlayAI', 'Mitch-PlayAI', 'Quinn-PlayAI', 'Thunder-PlayAI'],
    languages: ['pt-BR', 'en'],
    capabilities: { streaming: false, ssml: false, emotions: false, speed: true, pitch: false, whisper: false, singing: false, cloning: false, music: false, formats: ['mp3', 'wav'] },
    limitsNote: 'Limites de requisicoes/minuto conforme o plano gratuito.',
    timeoutMs: 30000,
  },
  {
    id: 'google_cloud',
    name: 'Google Cloud Text-to-Speech',
    category: 'tts_conventional',
    adapter: 'google_cloud',
    needsToken: true,
    freeTier: 'Cota gratuita mensal para vozes padrao/WaveNet (confirme no console Google Cloud). Suporta SSML.',
    docsUrl: 'https://cloud.google.com/text-to-speech/docs/ssml',
    signupUrl: 'https://console.cloud.google.com/apis/library/texttospeech.googleapis.com',
    tokenLabel: 'API Key',
    defaultEndpoint: 'https://texttospeech.googleapis.com/v1/text:synthesize',
    defaultModel: 'standard',
    models: ['standard', 'wavenet', 'neural2'],
    voices: ['pt-BR-Neural2-A', 'pt-BR-Neural2-B', 'pt-BR-Neural2-C', 'pt-BR-Wavenet-A', 'pt-BR-Wavenet-B', 'pt-BR-Standard-A', 'pt-BR-Standard-B'],
    languages: ['pt-BR', 'en-US', 'es-ES'],
    capabilities: { streaming: false, ssml: true, emotions: false, speed: true, pitch: true, whisper: false, singing: false, cloning: false, music: false, formats: ['wav', 'mp3'] },
    limitsNote: 'Cota gratuita mensal por tipo de voz; verifique no console.',
    timeoutMs: 30000,
  },
  {
    id: 'kokoro_local',
    name: 'Kokoro-82M (local / CPU pt-BR)',
    category: 'tts_conventional',
    adapter: 'openai',
    needsToken: false,
    freeTier: 'Open source (Apache-2.0) rodando localmente em CPU sem mensalidade nem cota comercial (limite pratico e o hardware do PC). Use com ferramentas/tts-local-agent.py ou Kokoro-FastAPI.',
    docsUrl: 'https://github.com/hexgrad/kokoro',
    signupUrl: 'https://huggingface.co/hexgrad/Kokoro-82M',
    defaultEndpoint: 'http://127.0.0.1:8782/v1/audio/speech',
    defaultModel: 'kokoro',
    models: ['kokoro', 'kokoro-onnx'],
    voices: ['pf_dora', 'pm_alex', 'pm_santa', 'af_heart', 'af_bella', 'am_adam', 'am_michael'],
    languages: ['pt-BR', 'en'],
    capabilities: { streaming: true, ssml: false, emotions: false, speed: true, pitch: false, whisper: false, singing: false, cloning: false, music: false, formats: ['wav', 'mp3', 'pcm'] },
    limitsNote: 'Voz principal recomendada para CPU (ex.: i5/16 GB RAM). Nao faz clonagem nativa; conferir licenca dos arquivos de voz.',
    timeoutMs: 25000,
  },
  {
    id: 'piper_local',
    name: 'Piper TTS (local / reserva leve CPU)',
    category: 'tts_conventional',
    adapter: 'openai',
    needsToken: false,
    freeTier: 'Open source offline e muito leve em CPU (sem cota comercial). Ideal como reserva do Kokoro via ferramentas/tts-local-agent.py.',
    docsUrl: 'https://github.com/OHF-Voice/piper1-gpl',
    signupUrl: 'https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/VOICES.md',
    defaultEndpoint: 'http://127.0.0.1:8782/v1/audio/speech',
    defaultModel: 'piper',
    models: ['piper'],
    voices: ['pt_BR-faber-medium', 'pt_BR-edresson-low'],
    languages: ['pt-BR', 'en', 'es'],
    capabilities: { streaming: false, ssml: false, emotions: false, speed: true, pitch: false, whisper: false, singing: false, cloning: false, music: false, formats: ['wav', 'mp3'] },
    limitsNote: 'Conferir a licenca do mecanismo (GPL) e separadamente o MODEL_CARD da voz pt_BR escolhida.',
    timeoutMs: 20000,
  },
  {
    id: 'qwen3_tts_local',
    name: 'Qwen3-TTS (local / opcional 0.6B-1.7B)',
    category: 'tts_emotional',
    adapter: 'openai',
    needsToken: false,
    freeTier: 'Open source (Apache-2.0 nos modelos oficiais) sob demanda para estilo/expressividade e clonagem. Mais pesado que Kokoro/Piper em CPU.',
    docsUrl: 'https://github.com/QwenLM/Qwen3-TTS',
    signupUrl: 'https://huggingface.co/collections/Qwen/qwen3-tts',
    defaultEndpoint: 'http://127.0.0.1:8782/v1/audio/speech',
    defaultModel: 'qwen3-tts-0.6b',
    models: ['qwen3-tts-0.6b', 'qwen3-tts-1.7b'],
    voices: ['default'],
    languages: ['pt-BR', 'en', 'es'],
    capabilities: { streaming: false, ssml: false, emotions: true, speed: true, pitch: false, whisper: true, singing: false, cloning: true, music: false, formats: ['wav', 'mp3'] },
    limitsNote: 'Opcional em CPU: medir RAM e tempo de resposta antes de ativar como padrao.',
    timeoutMs: 60000,
  },
  {
    id: 'chatterbox_local',
    name: 'Chatterbox Multilingual pt-BR (local / opcional)',
    category: 'tts_emotional',
    adapter: 'openai',
    needsToken: false,
    freeTier: 'Modelo expressivo com variante pt-BR e clonagem autorizada. Opcional e mais pesado em CPU sem GPU.',
    docsUrl: 'https://github.com/resemble-ai/chatterbox',
    signupUrl: 'https://huggingface.co/ResembleAI/Chatterbox-Multilingual-pt-br',
    defaultEndpoint: 'http://127.0.0.1:8782/v1/audio/speech',
    defaultModel: 'chatterbox-pt-br',
    models: ['chatterbox-pt-br', 'chatterbox-multilingual'],
    voices: ['default'],
    languages: ['pt-BR', 'en', 'es'],
    capabilities: { streaming: false, ssml: false, emotions: true, speed: true, pitch: false, whisper: true, singing: false, cloning: true, music: false, formats: ['wav', 'mp3'] },
    limitsNote: 'Verificar licenca, marca d agua e requisitos de hardware no model card; clonagem exige autorizacao do titular.',
    timeoutMs: 60000,
  },
  {
    id: 'cosyvoice_local',
    name: 'CosyVoice (local / experimental)',
    category: 'tts_emotional',
    adapter: 'openai',
    needsToken: false,
    freeTier: 'Experimental para sintese multilingue controlada por instrucao. Desabilitado por padrao em PC sem GPU dedicada.',
    docsUrl: 'https://github.com/FunAudioLLM/CosyVoice',
    signupUrl: 'https://github.com/FunAudioLLM/CosyVoice/tree/main',
    defaultEndpoint: 'http://127.0.0.1:8782/v1/audio/speech',
    defaultModel: 'cosyvoice',
    models: ['cosyvoice'],
    voices: ['default'],
    languages: ['pt-BR', 'en'],
    capabilities: { streaming: false, ssml: false, emotions: true, speed: true, pitch: false, whisper: false, singing: false, cloning: true, music: false, formats: ['wav', 'mp3'] },
    limitsNote: 'Experimental: conferir versao, checkpoints e licencas especificas antes de habilitar.',
    timeoutMs: 60000,
  },
  // ---- Clonagem autorizada ----
  {
    id: 'elevenlabs_clone',
    name: 'ElevenLabs Voice Cloning (autorizado)',
    category: 'tts_cloning',
    adapter: 'elevenlabs',
    needsToken: true,
    freeTier: 'Recurso pago conforme o plano; exige autorizacao expressa do dono da voz.',
    docsUrl: 'https://elevenlabs.io/docs/product-guides/voices/voice-cloning',
    signupUrl: 'https://elevenlabs.io/app/settings/api-keys',
    tokenLabel: 'xi-api-key',
    defaultEndpoint: 'https://api.elevenlabs.io/v1/text-to-speech',
    defaultModel: 'eleven_multilingual_v2',
    models: ['eleven_multilingual_v2', 'eleven_v3'],
    voices: [],
    languages: ['pt-BR', 'en', 'es'],
    capabilities: { streaming: true, ssml: false, emotions: true, speed: true, pitch: false, whisper: true, singing: false, cloning: true, music: false, formats: ['mp3', 'pcm'] },
    limitsNote: 'Somente vozes com consentimento; o servidor recusa sem clone_consent=true.',
    timeoutMs: 30000,
  },
  {
    id: 'xtts_local',
    name: 'XTTS / Coqui local (clonagem autorizada)',
    category: 'tts_cloning',
    adapter: 'openai',
    needsToken: false,
    freeTier: 'Open source/local; verifique a licenca do modelo antes de clonar vozes.',
    docsUrl: 'https://github.com/coqui-ai/TTS',
    defaultEndpoint: 'http://127.0.0.1:8020/v1/audio/speech',
    defaultModel: 'xtts',
    models: ['xtts'],
    voices: [],
    languages: ['pt-BR', 'en', 'es'],
    capabilities: { streaming: false, ssml: false, emotions: false, speed: true, pitch: false, whisper: false, singing: false, cloning: true, music: false, formats: ['wav', 'mp3'] },
    limitsNote: 'Requer clone_consent=true e servidor local compativel com OpenAI.',
    timeoutMs: 30000,
  },
  // ---- Geracao musical e canto ----
  {
    id: 'music_custom',
    name: 'Gerador musical (endpoint proprio)',
    category: 'music',
    adapter: 'music_custom',
    needsToken: true,
    freeTier: 'Depende do provedor configurado (ex.: MusicGen local, Stable Audio ou parceiro). Nao ha endpoint publico gratuito garantido para canto.',
    docsUrl: 'https://github.com/facebookresearch/audiocraft',
    defaultEndpoint: '',
    defaultModel: 'musicgen',
    models: ['musicgen', 'stable-audio', 'custom'],
    voices: [],
    languages: ['pt-BR', 'en', 'es'],
    capabilities: { streaming: false, ssml: false, emotions: false, speed: false, pitch: false, whisper: false, singing: true, cloning: false, music: true, formats: ['mp3', 'wav', 'ogg'] },
    limitsNote: 'Configure endpoint HTTPS que receba JSON {prompt, lyrics, style, instrumental, voice_gender} e devolva audio.',
    timeoutMs: 90000,
  },
  // ---- Processamento e edicao de audio ----
  {
    id: 'ffmpeg_local',
    name: 'FFmpeg (processamento local)',
    category: 'audio_processing',
    adapter: 'none',
    needsToken: false,
    freeTier: 'Open source/local. O servidor ja aplica ganho, pausas e fades em PCM; FFmpeg e opcional para pos-processamento externo.',
    docsUrl: 'https://ffmpeg.org/documentation.html',
    defaultEndpoint: '',
    defaultModel: '',
    models: [],
    voices: [],
    languages: [],
    capabilities: { streaming: false, ssml: false, emotions: false, speed: false, pitch: false, whisper: false, singing: false, cloning: false, music: false, formats: [] },
    limitsNote: 'Informativo: roda localmente, nao e chamado pelo servidor.',
    timeoutMs: 10000,
  },
  // ---- Reconhecimento de fala ----
  {
    id: 'gemini_stt',
    name: 'Google Gemini STT (usado no WhatsApp)',
    category: 'stt',
    adapter: 'none',
    needsToken: false,
    freeTier: 'Usa a chave GEMINI_API_KEY do servidor para transcrever audios recebidos.',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/audio',
    defaultEndpoint: '',
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash'],
    voices: [],
    languages: ['pt-BR', 'en', 'es'],
    capabilities: { streaming: false, ssml: false, emotions: false, speed: false, pitch: false, whisper: false, singing: false, cloning: false, music: false, formats: [] },
    limitsNote: 'Ja integrado no whatsapp-webhook.',
    timeoutMs: 45000,
  },
  {
    id: 'browser_web_speech',
    name: 'Web Speech (ditado no navegador)',
    category: 'stt',
    adapter: 'none',
    needsToken: false,
    freeTier: 'Gratuito no navegador compativel (Chrome/Edge); nao envia audio ao servidor.',
    docsUrl: 'https://developer.mozilla.org/docs/Web/API/Web_Speech_API',
    defaultEndpoint: '',
    defaultModel: '',
    models: [],
    voices: [],
    languages: ['pt-BR', 'en-US', 'es-ES'],
    capabilities: { streaming: true, ssml: false, emotions: false, speed: false, pitch: false, whisper: false, singing: false, cloning: false, music: false, formats: [] },
    limitsNote: 'Ja integrado no painel (botao de microfone e palavra-chave CanalQb).',
    timeoutMs: 10000,
  },
];

export function catalogById(id: string): VoiceProviderDef | undefined {
  return VOICE_PROVIDER_CATALOG.find((p) => p.id === id);
}

function clampNum(v: unknown, min: number, max: number, def: number): number {
  const n = Number(v);
  if (!Number.isFinite(n)) return def;
  return Math.max(min, Math.min(max, n));
}

function boolOr(v: unknown, def: boolean): boolean {
  return typeof v === 'boolean' ? v : def;
}

export function normalizeEffects(raw: any): VoiceEffects {
  const e = raw && typeof raw === 'object' ? raw : {};
  return {
    suspense: boolOr(e.suspense, DEFAULT_EFFECTS.suspense),
    whisper: boolOr(e.whisper, DEFAULT_EFFECTS.whisper),
    laugh: boolOr(e.laugh, DEFAULT_EFFECTS.laugh),
    breathing: boolOr(e.breathing, DEFAULT_EFFECTS.breathing),
    shout: boolOr(e.shout, DEFAULT_EFFECTS.shout),
    crying: boolOr(e.crying, DEFAULT_EFFECTS.crying),
    irony: boolOr(e.irony, DEFAULT_EFFECTS.irony),
    characters: boolOr(e.characters, DEFAULT_EFFECTS.characters),
    singing: boolOr(e.singing, DEFAULT_EFFECTS.singing),
  };
}

export function normalizeVoiceConfig(raw: any): VoiceConfig {
  const r = raw && typeof raw === 'object' ? raw : {};
  const style: VoiceStyle = r.style === 'natural' || r.style === 'theatrical' ? r.style : 'balanced';
  const providerMode = r.provider_mode === 'manual' ? 'manual' : 'auto';
  const voiceRaw = String(r.voice || DEFAULT_VOICE_CONFIG.voice);
  const voice = (ALLOWED_VOICES as readonly string[]).includes(voiceRaw) ? voiceRaw : DEFAULT_VOICE_CONFIG.voice;
  const profiles: VoiceCustomProfile[] = Array.isArray(r.custom_profiles)
    ? r.custom_profiles
        .filter((p: any) => p && typeof p === 'object' && String(p.name || '').trim())
        .slice(0, 20)
        .map((p: any, i: number) => ({
          id: String(p.id || `custom_${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `custom_${i + 1}`,
          name: String(p.name || '').trim().slice(0, 80),
          description: String(p.description || '').slice(0, 240),
          settings: p.settings && typeof p.settings === 'object' ? p.settings : {},
        }))
    : [];
  return {
    enabled: boolOr(r.enabled, DEFAULT_VOICE_CONFIG.enabled),
    auto: boolOr(r.auto, DEFAULT_VOICE_CONFIG.auto),
    profile: String(r.profile || DEFAULT_VOICE_CONFIG.profile).slice(0, 60),
    intensity: Math.round(clampNum(r.intensity, 0, 100, DEFAULT_VOICE_CONFIG.intensity)),
    style,
    speed: Number(clampNum(r.speed, 0.7, 1.3, DEFAULT_VOICE_CONFIG.speed).toFixed(2)),
    pitch: Number(clampNum(r.pitch, -4, 4, DEFAULT_VOICE_CONFIG.pitch).toFixed(2)),
    pitch_variation: Math.round(clampNum(r.pitch_variation, 0, 100, DEFAULT_VOICE_CONFIG.pitch_variation)),
    volume: Math.round(clampNum(r.volume, 0, 100, DEFAULT_VOICE_CONFIG.volume)),
    language: String(r.language || DEFAULT_VOICE_CONFIG.language).slice(0, 16),
    accent: String(r.accent || '').slice(0, 80),
    provider_mode: providerMode,
    provider: String(r.provider || DEFAULT_VOICE_CONFIG.provider).slice(0, 60),
    voice,
    effects: normalizeEffects(r.effects),
    limits: {
      max_segments: Math.round(clampNum(r.limits?.max_segments, 1, 8, DEFAULT_VOICE_CONFIG.limits.max_segments)),
      max_chars: Math.round(clampNum(r.limits?.max_chars, 200, 4000, DEFAULT_VOICE_CONFIG.limits.max_chars)),
      max_pause_ms: Math.round(clampNum(r.limits?.max_pause_ms, 0, 6000, DEFAULT_VOICE_CONFIG.limits.max_pause_ms)),
    },
    clone_consent: r.clone_consent === true,
    custom_profiles: profiles,
    updated_at: r.updated_at ? String(r.updated_at) : undefined,
  };
}

export function mergeVoiceConfig(base: VoiceConfig, patch: any): VoiceConfig {
  const p = patch && typeof patch === 'object' ? patch : {};
  const merged: any = { ...base, ...p };
  merged.effects = { ...base.effects, ...(p.effects && typeof p.effects === 'object' ? p.effects : {}) };
  merged.limits = { ...base.limits, ...(p.limits && typeof p.limits === 'object' ? p.limits : {}) };
  if (p.custom_profiles === undefined) merged.custom_profiles = base.custom_profiles;
  return normalizeVoiceConfig(merged);
}

export function normalizeProviderConfig(id: string, raw: any): VoiceProviderConfig {
  const def = catalogById(id);
  const r = raw && typeof raw === 'object' ? raw : {};
  // Provedores do catalogo usam as capacidades reais atuais do catalogo
  // (evita que configuracoes antigas salvas no Drive mantenham capacidades
  // incorretas). Provedores personalizados mantem as capacidades informadas.
  const caps = def
    ? { ...def.capabilities }
    : { ...(r.capabilities && typeof r.capabilities === 'object' ? r.capabilities : {}) };
  return {
    id,
    name: String(r.name || def?.name || id).slice(0, 100),
    category: (r.category || def?.category || 'tts_conventional') as ProviderCategory,
    adapter: (r.adapter || def?.adapter || 'none') as ProviderAdapter,
    enabled: r.enabled === true,
    priority: Math.round(clampNum(r.priority, 1, 999, 100)),
    endpoint: String(r.endpoint !== undefined ? r.endpoint : (def?.defaultEndpoint || '')).trim().slice(0, 500),
    model: String(r.model !== undefined ? r.model : (def?.defaultModel || '')).trim().slice(0, 160),
    voice: String(r.voice || '').trim().slice(0, 120),
    voices: Array.isArray(r.voices) ? r.voices.map((v: any) => String(v || '').trim()).filter(Boolean).slice(0, 80) : (def?.voices || []),
    languages: Array.isArray(r.languages) ? r.languages.map((v: any) => String(v || '').trim()).filter(Boolean).slice(0, 20) : (def?.languages || []),
    token_enc: String(r.token_enc || ''),
    token_hint: String(r.token_hint || ''),
    capabilities: caps,
    limits_note: String(r.limits_note || def?.limitsNote || '').slice(0, 300),
    timeout_ms: Math.round(clampNum(r.timeout_ms, 3000, 120000, def?.timeoutMs || 30000)),
    clone_consent: r.clone_consent === true,
    last_test_status: String(r.last_test_status || '').slice(0, 300),
    updated_at: r.updated_at ? String(r.updated_at) : undefined,
  };
}

export function sanitizeProviderConfig(cfg: VoiceProviderConfig): Record<string, any> {
  const def = catalogById(cfg.id);
  return {
    id: cfg.id,
    name: cfg.name || def?.name || cfg.id,
    category: cfg.category || def?.category || 'tts_conventional',
    adapter: cfg.adapter || def?.adapter || 'none',
    enabled: !!cfg.enabled,
    priority: cfg.priority,
    endpoint: cfg.endpoint,
    model: cfg.model,
    voice: cfg.voice || '',
    voices: cfg.voices || [],
    languages: cfg.languages || [],
    has_token: !!cfg.token_enc,
    token_hint: cfg.token_hint || '',
    capabilities: cfg.capabilities || def?.capabilities || {},
    limits_note: cfg.limits_note || def?.limitsNote || '',
    timeout_ms: cfg.timeout_ms,
    clone_consent: !!cfg.clone_consent,
    last_test_status: cfg.last_test_status || '',
    updated_at: cfg.updated_at || '',
  };
}

export function sanitizeVoiceConfig(cfg: VoiceConfig, providers: Record<string, VoiceProviderConfig>, extra?: Record<string, any>) {
  const provOut: Record<string, any> = {};
  for (const [id, p] of Object.entries(providers || {})) {
    provOut[id] = sanitizeProviderConfig(p);
  }
  return {
    settings: {
      enabled: cfg.enabled,
      auto: cfg.auto,
      profile: cfg.profile,
      intensity: cfg.intensity,
      style: cfg.style,
      speed: cfg.speed,
      pitch: cfg.pitch,
      pitch_variation: cfg.pitch_variation,
      volume: cfg.volume,
      language: cfg.language,
      accent: cfg.accent,
      provider_mode: cfg.provider_mode,
      provider: cfg.provider,
      voice: cfg.voice,
      effects: cfg.effects,
      limits: cfg.limits,
      clone_consent: cfg.clone_consent,
      custom_profiles: cfg.custom_profiles,
      updated_at: cfg.updated_at || '',
    },
    providers: provOut,
    profiles: VOICE_PROFILES,
    catalog: VOICE_PROVIDER_CATALOG,
    drive_file: VOICE_DRIVE_PATH,
    ...(extra || {}),
  };
}

export function profileSettings(profileId: string, customProfiles: VoiceCustomProfile[]): Partial<VoiceConfig> | null {
  const std = VOICE_PROFILES.find((p) => p.id === profileId);
  if (std) return std.settings;
  const c = (customProfiles || []).find((p) => p.id === profileId);
  return c ? c.settings : null;
}
