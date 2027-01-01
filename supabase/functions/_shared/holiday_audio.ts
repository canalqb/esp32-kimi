// holiday_audio.ts: motor automatico de mensagens de audio festivas individuais no WhatsApp
// com identificacao automatica de DDI e DDD de cada contato, fuso horario local, feriados
// nacionais + estaduais das 27 UFs brasileiras (e principais DDIs internacionais), busca de
// temas/mensagens festivas para WhatsApp e sintese com voz masculina emocional + vinheta festiva.

import { db, log } from './util.ts';
import { decryptUserSecret } from './secrets.ts';
import {
  cleanGraphVersion,
  cleanVoice,
  decryptWhatsappSecret,
  sendWhatsAppAudio,
  sendWhatsAppImage,
  sendWhatsAppText,
} from './whatsapp.ts';
import { renderFestiveCardPng } from './festive_card_png.ts';
import { splitSpeechChunks } from './audio.ts';
import { loadVoiceConfig } from './voice/voice_orchestrator.ts';
import { signVoiceTicket } from './voice/voice_ticket.ts';
import { searchWebKeyless } from './web_search.ts';
import {
  findActiveHolidayForRegionNow,
  findTodayHolidayForRegion,
  getLocalDatePartsForRegion,
  listAllStateHolidaysForYear,
  listRegionalHolidaysForYear,
  resolvePhoneRegion,
  type FestiveTheme,
  type PhoneRegionInfo,
  type RegionalHolidaySpec,
} from './phone_region.ts';

export type HolidaySpec = RegionalHolidaySpec;
export {
  findActiveHolidayForRegionNow,
  findTodayHolidayForRegion,
  getLocalDatePartsForRegion,
  listAllStateHolidaysForYear,
  listRegionalHolidaysForYear,
  resolvePhoneRegion,
};

const MALE_VOICES = new Set([
  'Puck',
  'Charon',
  'Orus',
  'Fenrir',
  'Alnilam',
  'Enceladus',
  'Iapetus',
  'Umbriel',
  'Zubenelgenubi',
  'Sadaltager',
  'Rasalgethi',
  'Schedar',
  'Achird',
  'Algenib',
  'Sadachbia',
]);

// Cache em memoria por execucao para evitar repetir busca web e geracao de imagem para o mesmo feriado/regiao
const festiveInspirationCache = new Map<string, { snippets: string[]; query: string; hits: number }>();
const festiveImageCache = new Map<string, { ok: boolean; bytes?: Uint8Array; mime?: string; provider?: string; error?: string }>();

function cryptoRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  try {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return arr[0] % maxExclusive;
  } catch (_) {
    return Math.floor(Math.random() * maxExclusive);
  }
}

const FESTIVE_RANDOM_STYLES = [
  'caloroso, nostalgico e emocionante — relembrando com carinho os momentos vividos e celebrando o novo ciclo',
  'animado, vibrante e cheio de energia boa — como um brinde alegre de quem torce de verdade pelas conquistas',
  'poetico, luminoso e inspirador — falando de novos caminhos, paz no coracao, luz e esperanca renovada',
  'descontraido, bem-humorado e de amigo proximo — natural, leve, com sorriso na voz e abraco apertado',
  'grato, sereno e afetuoso — agradecendo pela amizade e parceria e desejando saude, harmonia e bencaos',
  'otimista, motivador e realizador — desejando sonhos saindo do papel, coragem, prosperidade e vitorias',
  'acolhedor e familiar — celebrando a uniao, mesa farta de alegria, descanso merecido e abracos verdadeiros',
  'festivo e orgulhoso da regiao — trazendo o calor humano e o alto-astral tipico da terra do contato',
];

function buildFestiveImagePrompts(holiday: RegionalHolidaySpec, region: PhoneRegionInfo, year: number): { genPrompts: string[]; searchQuery: string } {
  const place = region.stateName || region.countryName || 'Brasil';
  if (holiday.key === 'ano_novo') {
    return {
      genPrompts: [
        `Festive New Year ${year} greeting card illustration, dazzling golden fireworks bursting over a starry midnight sky, warm glowing champagne bokeh lights, joyful celebratory atmosphere, elegant golden text "Feliz ${year}", ultra crisp digital art, square 1:1`,
        `Warm celebratory Happy New Year ${year} postcard artwork, vibrant colorful fireworks reflecting over glowing city lights, sparkling confetti and golden stars, uplifting positive mood, clean greeting card composition, square 1:1`,
        `Artistic New Year ${year} celebration card, luminous golden lanterns and sparkling fireworks in deep royal blue night sky, hopeful radiant light, festive WhatsApp greeting style, high quality illustration, square 1:1`,
      ],
      searchQuery: `happy new year fireworks celebration gold night`,
    };
  }
  if (holiday.key === 'natal') {
    return {
      genPrompts: [
        `Warm festive Christmas ${year} greeting card illustration, glowing Christmas tree with golden lights, cozy starry winter sky, warm bokeh sparkles, peaceful joyful holiday artwork, square 1:1`,
        `Artistic Merry Christmas ${year} celebratory card, golden ornaments, pine branches, soft candle glow and sparkling stars, heartfelt festive mood, square 1:1`,
      ],
      searchQuery: `christmas lights ornaments festive gold`,
    };
  }
  if (holiday.festiveTheme === 'junino') {
    return {
      genPrompts: [
        `Vibrant Brazilian Festa Junina celebration greeting card artwork, colorful paper flags, warm glowing bonfire under starry night sky, joyful festive atmosphere in ${place}, rich digital illustration, square 1:1`,
      ],
      searchQuery: `festive colorful flags bonfire celebration night`,
    };
  }
  if (holiday.festiveTheme === 'pascoa') {
    return {
      genPrompts: [
        `Warm peaceful Easter ${year} greeting card illustration, golden morning sunrise over blooming spring flowers, soft radiant light, joyful hopeful holiday mood, square 1:1`,
      ],
      searchQuery: `spring sunrise flowers pastel celebration`,
    };
  }
  if (holiday.scope === 'state' && region.stateName) {
    return {
      genPrompts: [
        `Vibrant festive holiday greeting card celebrating ${holiday.name} in ${region.stateName}, Brazil, warm golden sunlight, celebratory confetti and radiant Brazilian colors, joyful uplifting digital art, square 1:1`,
        `Artistic celebratory postcard for ${region.stateName} state holiday (${holiday.name}), glowing festive ribbons, warm sunlit landscape atmosphere, cheerful positive mood, square 1:1`,
      ],
      searchQuery: `brazil celebration festive fireworks sunrise`,
    };
  }
  return {
    genPrompts: [
      `Joyful festive holiday greeting card for ${holiday.name}, warm glowing lights, colorful celebratory bokeh and radiant golden sparkles, uplifting positive digital illustration, square 1:1`,
    ],
    searchQuery: `festive celebration lights bokeh gold`,
  };
}

function buildFestiveImageCaption(holiday: RegionalHolidaySpec, region: PhoneRegionInfo, year: number, contactName: string): string {
  const fn = firstNameOf(contactName);
  const who = fn ? `, ${fn}` : '';
  const place = region.stateName ? ` em ${region.stateName}` : '';
  if (holiday.key === 'ano_novo') {
    const caps = [
      `🎆 Feliz Ano Novo ${year}${who}! Que este novo ciclo seja cheio de luz, saúde e conquistas!`,
      `✨ Bem-vindo ${year}${who}! Muita paz, alegria e realizações incríveis pra você!`,
      `🥂 Feliz ${year}${who}! Que cada dia traga motivos de sobra pra sorrir!`,
    ];
    return caps[cryptoRandomInt(caps.length)];
  }
  if (holiday.key === 'natal') {
    const caps = [
      `🎄 Feliz Natal${who}! Muita paz, luz e amor na sua casa!`,
      `✨ Um Natal abençoado e cheio de alegria${who}!`,
    ];
    return caps[cryptoRandomInt(caps.length)];
  }
  if (holiday.scope === 'state' && region.stateName) {
    return `🎉 Feliz feriado${place}${who}! Celebrando ${holiday.name} com muita energia boa!`;
  }
  return `🎉 Feliz ${holiday.name}${who}! Muita paz e boas energias neste dia especial!`;
}

export async function getOrCreateFestiveHolidayImage(opts: {
  deviceId: string;
  clientId: string;
  holiday: RegionalHolidaySpec;
  region: PhoneRegionInfo;
  year: number;
  variantSlot?: number;
}): Promise<{ ok: boolean; bytes?: Uint8Array; mime?: string; provider?: string; error?: string }> {
  const slot = Math.abs(Number(opts.variantSlot || 0)) % 2;
  const cacheKey = `${opts.deviceId}:${opts.holiday.key}:${opts.region.uf || opts.region.countryCode}:${opts.year}:v${slot}`;
  const cached = festiveImageCache.get(cacheKey);
  if (cached) return cached;

  const { genPrompts } = buildFestiveImagePrompts(opts.holiday, opts.region, opts.year);
  const prompt = genPrompts[(slot + cryptoRandomInt(genPrompts.length)) % genPrompts.length];

  // 1) Tenta geracao IA rapida via Pollinations gratuito (timeout curto de 7s para nunca travar o cron)
  try {
    const seed = cryptoRandomInt(999999) + 1;
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=768&height=768&nologo=true&seed=${seed}`;
    const r = await fetch(url, {
      headers: { Accept: 'image/jpeg,image/png,image/*;q=0.9' },
      signal: AbortSignal.timeout(7000),
    });
    if (r.ok) {
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      const buf = new Uint8Array(await r.arrayBuffer());
      const isJpg = buf.length > 4000 && buf[0] === 0xff && buf[1] === 0xd8;
      const isPng = buf.length > 4000 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      if (isJpg || isPng || (ct.startsWith('image/') && buf.length > 4000)) {
        const res = {
          ok: true,
          bytes: buf,
          mime: isPng ? 'image/png' : 'image/jpeg',
          provider: 'pollinations_ai',
        };
        festiveImageCache.set(cacheKey, res);
        return res;
      }
    }
  } catch (_) {}

  // 2) Garantia 100% instantanea (~40 ms): gera cartao comemorativo PNG 640x640 exclusivo
  // com fogos, brilho dourado, moldura e texto da data/regiao (zero falha externa).
  try {
    const png = await renderFestiveCardPng({
      holiday: opts.holiday,
      region: opts.region,
      year: opts.year,
      variant: slot + cryptoRandomInt(10),
    });
    if (png && png.byteLength > 1000) {
      const res = { ok: true, bytes: png, mime: 'image/png', provider: 'festive_card_png' };
      festiveImageCache.set(cacheKey, res);
      return res;
    }
  } catch (e: any) {
    const fail = { ok: false, error: String(e?.message || e).slice(0, 160) };
    festiveImageCache.set(cacheKey, fail);
    return fail;
  }

  const fail = { ok: false, error: 'falha ao gerar cartao festivo' };
  festiveImageCache.set(cacheKey, fail);
  return fail;
}

export function listHolidaysForYear(year: number, phoneOrRegion?: string | PhoneRegionInfo): RegionalHolidaySpec[] {
  const region = typeof phoneOrRegion === 'object' && phoneOrRegion
    ? phoneOrRegion
    : resolvePhoneRegion(phoneOrRegion || '55');
  return listRegionalHolidaysForYear(region, year);
}

export function getBrtParts(now = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  clockStr: string;
} {
  const p = getLocalDatePartsForRegion({ tzOffsetHours: -3 }, now);
  return {
    year: p.year,
    month: p.month,
    day: p.day,
    hour: p.hour,
    minute: p.minute,
    clockStr: p.clockStr,
  };
}

export function resolveMaleVoice(configuredVoice: unknown): string {
  const v = cleanVoice(configuredVoice);
  if (v && MALE_VOICES.has(v)) return v;
  return 'Puck';
}

function firstNameOf(raw: string): string {
  const clean = String(raw || '').replace(/[\r\n\t]+/g, ' ').trim();
  if (!clean) return '';
  const tok = clean.split(/\s+/)[0] || '';
  return tok.replace(/[^A-Za-zÀ-ÿ'-]/g, '').slice(0, 32);
}

/**
 * Pesquisa online mensagens e temas festivos de audio para WhatsApp naquela data/regiao
 * (usando busca web sem chave, com timeout curto e cache por feriado/UF/ano).
 */
export async function searchFestiveWhatsappAudioInspiration(
  holiday: RegionalHolidaySpec,
  region: PhoneRegionInfo,
  year: number,
): Promise<{ snippets: string[]; query: string; hits: number }> {
  const cacheKey = `${holiday.key}:${region.uf || region.countryCode}:${year}`;
  const cached = festiveInspirationCache.get(cacheKey);
  if (cached) return cached;

  const regionTag = region.stateName ? `${region.stateName} ${region.uf}` : region.countryName;
  const query = holiday.searchQuery || `mensagem de audio festiva whatsapp ${holiday.name} ${regionTag}`;
  const snippets: string[] = [];
  try {
    const res = await searchWebKeyless(query, { maxResults: 5, timeoutMs: 5500 });
    for (const r of res.results || []) {
      const clean = `${r.title || ''} - ${r.snippet || ''}`
        .replace(/https?:\/\/\S+/gi, '')
        .replace(/[^\p{L}\p{N}\s,.;:!?'"()-]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 220);
      if (clean.length >= 24) snippets.push(clean);
      if (snippets.length >= 3) break;
    }
  } catch (_) {}

  const out = { snippets, query, hits: snippets.length };
  festiveInspirationCache.set(cacheKey, out);
  return out;
}

async function resolveGeminiKeyForDevice(deviceId: string, clientId: string): Promise<string> {
  try {
    const { data: prov } = await db.from('ai_providers').select('id').eq('slug', 'gemini').maybeSingle();
    if (prov?.id) {
      const { data: creds } = await db
        .from('user_model_credentials')
        .select('encrypted_key, client_id')
        .eq('user_id', deviceId)
        .eq('provider_id', prov.id)
        .eq('is_active', true)
        .order('created_at', { ascending: true });
      const ordered = [
        ...(creds || []).filter((c: any) => String(c?.client_id || '') === clientId),
        ...(creds || []).filter((c: any) => String(c?.client_id || '') !== clientId),
      ];
      for (const c of ordered) {
        if (!c?.encrypted_key) continue;
        const k = await decryptUserSecret(String(c.encrypted_key)).catch(() => '');
        if (k) return k;
      }
    }
  } catch (_) {}
  return Deno.env.get('GEMINI_API_KEY') || '';
}

function fallbackHolidayText(
  holiday: RegionalHolidaySpec,
  region: PhoneRegionInfo,
  year: number,
  contactName: string,
  contactIndex: number,
): string {
  const fn = firstNameOf(contactName);
  const greetPool = fn
    ? [`Fala, ${fn}`, `Ei ${fn}`, `Oi ${fn}, meu querido`, `Salve, ${fn}`, `${fn}, meu amigo`, `Grande ${fn}`]
    : ['Olá, meu amigo', 'Fala, meu querido', 'Ei, tudo bem', 'Salve, grande amigo'];
  const greet = greetPool[(contactIndex + cryptoRandomInt(greetPool.length)) % greetPool.length];
  const place = region.stateName ? `aí em ${region.stateName}` : (region.countryName ? `aí em ${region.countryName}` : 'por aí');

  if (holiday.key === 'ano_novo') {
    const variants = [
      `${greet}! Chegou ${year}! Que alegria mandar este áudio festivo bem na virada pra desejar a você, ${place}, um Ano Novo extraordinário, cheio de saúde, paz no coração, sonhos realizados e conquistas incríveis. Um grande abraço e um feliz ${year}!`,
      `${greet}, feliz ${year}! Que emoção celebrar mais uma virada com você! Desejo do fundo do coração que este novo ano abra portas maravilhosas ${place}, com muita saúde, prosperidade, coragem e momentos inesquecíveis ao lado de quem você ama!`,
      `${greet}! Feliz Ano Novo! ${year} acabou de começar e eu quis mandar um abraço bem forte e cheio de energia boa pra você. Que seja um ano leve, abençoado, repleto de vitórias, risadas sinceras e felicidade verdadeira. Um lindo ${year}!`,
      `${greet}! Que virada especial! Entrando em ${year} com o coração cheio de gratidão e desejando que cada mês desse novo ciclo traga boas surpresas, projetos realizados, paz em casa e muita saúde pra você e toda a sua família!`,
      `${greet}, feliz Ano Novo! Que ${year} chegue iluminando os seus caminhos ${place}, renovando as forças e trazendo conquistas ainda maiores do que você imagina. Aproveita demais essa celebração e conta sempre comigo!`,
      `${greet}! Um brinde a ${year}! Que este ano novo venha recheado de bênçãos, novas oportunidades, amizades verdadeiras e dias leves cheios de motivos pra comemorar. Um abração apertado e um excelente ${year}!`,
    ];
    return variants[(contactIndex + cryptoRandomInt(variants.length)) % variants.length];
  }
  if (holiday.key === 'natal') {
    const variants = [
      `${greet}, feliz Natal! Que essa noite especial ilumine a sua casa ${place} com muita paz, amor, saúde e abraços verdadeiros. Que o espírito natalino renove suas forças e encha o seu coração de gratidão!`,
      `${greet}! Passando neste áudio festivo pra desejar um Natal lindo, acolhedor e cheio de bênçãos pra você e pra quem você ama. Que nunca falte esperança, união e alegria nessa noite tão especial!`,
      `${greet}, um Natal extraordinário pra você! Que a luz dessa data traga serenidade, sorrisos sinceros e momentos inesquecíveis ${place}. Um forte abraço cheio de carinho!`,
    ];
    return variants[(contactIndex + cryptoRandomInt(variants.length)) % variants.length];
  }
  if (holiday.scope === 'state' && region.stateName) {
    const variants = [
      `${greet}! Que alegria mandar este áudio festivo para comemorar com você o feriado estadual de ${region.stateName}: ${holiday.name}! Desejo que o seu dia ${place} seja iluminado, leve, cheio de orgulho e boas energias!`,
      `${greet}! Hoje é dia de celebrar ${holiday.name} ${place}! Aproveita demais esse feriado estadual para descansar, curtir quem você ama e recarregar as energias com alto-astral. Um grande abraço!`,
      `${greet}! Passando pra deixar um abraço festivo neste feriado de ${region.stateName}! Que ${holiday.name} traga paz, alegria e momentos ótimos pra você aproveitar cada minuto do seu dia!`,
    ];
    return variants[(contactIndex + cryptoRandomInt(variants.length)) % variants.length];
  }
  const generic = [
    `${greet}! Passando neste áudio festivo especialmente para comemorar com você o ${holiday.name}. Desejo que o seu dia ${place} seja iluminado, cheio de boas energias, alegrias e momentos especiais. Um forte abraço!`,
    `${greet}! Dia especial de ${holiday.name} chegando e eu não podia deixar de mandar um abraço cheio de energia positiva pra você ${place}. Curta muito esse dia com paz e sorrisos!`,
    `${greet}! Que o ${holiday.name} traga leveza, descanso merecido e ótimos momentos ao lado de quem faz bem ao seu coração. Um abração festivo pra você!`,
  ];
  return generic[(contactIndex + cryptoRandomInt(generic.length)) % generic.length];
}

export async function generateIndividualHolidayMessage(opts: {
  deviceId: string;
  clientId: string;
  holiday: RegionalHolidaySpec;
  region: PhoneRegionInfo;
  year: number;
  contactName: string;
  contactIndex: number;
  festiveInspiration?: { snippets: string[]; query: string; hits: number };
}): Promise<string> {
  const fallback = fallbackHolidayText(opts.holiday, opts.region, opts.year, opts.contactName, opts.contactIndex);
  const apiKey = await resolveGeminiKeyForDevice(opts.deviceId, opts.clientId);
  if (!apiKey) return fallback;

  const fn = firstNameOf(opts.contactName);
  const randomSeed = cryptoRandomInt(999999);
  const chosenStyle = FESTIVE_RANDOM_STYLES[(opts.contactIndex + cryptoRandomInt(FESTIVE_RANDOM_STYLES.length)) % FESTIVE_RANDOM_STYLES.length];
  const regionDesc = opts.region.stateName
    ? `${opts.region.cityArea} — ${opts.region.stateName} (${opts.region.uf}), DDI +${opts.region.ddi}, DDD ${opts.region.ddd}`
    : `${opts.region.countryName} (DDI +${opts.region.ddi}${opts.region.ddd ? `, área ${opts.region.ddd}` : ''})`;

  const inspoBlock = opts.festiveInspiration?.snippets?.length
    ? `\nReferencias reais de mensagens festivas de WhatsApp encontradas para inspirar o clima (adapte livremente, sem copiar nem citar links/sites):\n- ${opts.festiveInspiration.snippets.join('\n- ')}`
    : '';

  const prompt = [
    `Escreva UMA mensagem de audio festiva ALEATORIA e ORIGINAL no estilo caloroso de WhatsApp em portugues do Brasil, para ser falada em voz masculina com emocao verdadeira.`,
    `Data comemorativa: ${opts.holiday.name} (ano ${opts.year}, tipo: ${opts.holiday.scope === 'state' ? 'Feriado Estadual da regiao do contato' : opts.holiday.scope === 'regional' ? 'Feriado Regional/Nacional do pais do contato' : 'Feriado Nacional'}).`,
    `Regiao identificada pelo DDI/DDD do usuario: ${regionDesc}.`,
    `Tema festivo: ${opts.holiday.themeHint}.`,
    `Estilo aleatorio sorteado para esta pessoa (semente #${randomSeed}): ${chosenStyle}.`,
    `Tom emocional: ${opts.holiday.emotionTone}.`,
    fn
      ? `Destinatario individual: chame a pessoa pelo nome "${fn}" de forma natural, calorosa e proxima.`
      : `Destinatario individual: comece com uma saudacao calorosa e pessoal.`,
    opts.holiday.scope === 'state' && opts.region.stateName
      ? `IMPORTANTE: celebre especificamente o feriado estadual de ${opts.region.stateName} com carinho, mencionando naturalmente a data e a energia boa dessa regiao.`
      : `Se fizer sentido natural, inclua um toque acolhedor para quem esta em ${opts.region.stateName || opts.region.countryName}.`,
    `Variacao aleatoria unica #${opts.contactIndex + 1} (seed ${randomSeed}): invente uma abertura diferente, vocabulario proprio e uma mensagem verdadeiramente unica para esta pessoa, nunca repetitiva.${inspoBlock}`,
    `Regras obrigatorias para fala natural (TTS):`,
    `- Entre 45 e 75 palavras (cerca de 20 a 30 segundos de audio).`,
    `- Use pontuacao expressiva (virgulas, exclamacoes, pausas naturais) para dar emocao verdadeira na voz masculina.`,
    `- NAO mencione "DDI", "DDD", "sistema", "robo", "IA", "semente" ou "audio gerado".`,
    `- NAO use emojis, NAO use asteriscos, NAO use markdown, NAO use hashtags, NAO inclua notas entre colchetes nem titulo.`,
    `- Retorne SOMENTE o texto pronto para falar.`,
  ].join('\n');

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 1.0,
            maxOutputTokens: 280,
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
        signal: AbortSignal.timeout(15000),
      },
    );
    if (!res.ok) return fallback;
    const data: any = await res.json();
    const raw = (data?.candidates?.[0]?.content?.parts || [])
      .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
      .join(' ')
      .replace(/[*_#`~]+/g, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (raw.length >= 40 && raw.length <= 750) return raw;
  } catch (_) {}
  return fallback;
}

export async function synthesizeEmotionalMaleHolidayAudio(opts: {
  deviceId: string;
  clientId: string;
  text: string;
  voice: string;
  festiveTheme?: FestiveTheme;
}): Promise<{ ok: boolean; bytes?: Uint8Array; mime?: string; provider?: string; error?: string }> {
  const base = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  if (!base) return { ok: false, error: 'SUPABASE_URL ausente' };

  const maleVoice = resolveMaleVoice(opts.voice);
  const chunks = splitSpeechChunks(opts.text, 420);
  if (!chunks.length) return { ok: false, error: 'texto vazio para TTS' };

  let voiceCfgForRun: any = null;
  let voiceTicket = '';
  try {
    const vc = await loadVoiceConfig(opts.deviceId, opts.clientId || 'default');
    voiceCfgForRun = {
      ...(vc?.config || {}),
      enabled: true,
      voice: maleVoice,
      language: 'pt-BR',
      profile: 'natural',
      style: 'warm',
      intensity: 85,
      pitch_variation: 45,
      effects: {
        ...((vc?.config as any)?.effects || {}),
        breathing: true,
        laugh: true,
      },
    };
    voiceTicket = await signVoiceTicket({ deviceId: opts.deviceId, clientId: opts.clientId || 'default' });
  } catch (_) {
    voiceCfgForRun = {
      enabled: true,
      voice: maleVoice,
      language: 'pt-BR',
      profile: 'natural',
      style: 'warm',
      intensity: 85,
      pitch_variation: 45,
    };
  }

  try {
    const r = await fetch(`${base}/functions/v1/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chunks,
        voice: maleVoice,
        format: 'ogg',
        festive_theme: opts.festiveTheme || 'celebracao',
        voice_config: voiceCfgForRun,
        ...(voiceTicket ? { voice_ticket: voiceTicket } : {}),
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      return { ok: false, error: String(j?.error || `tts HTTP ${r.status}`).slice(0, 220) };
    }
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.length) return { ok: false, error: 'audio vazio do TTS' };
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    const isOgg = buf.length >= 4 && buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53;
    const mime = isOgg ? 'audio/ogg' : (ct.includes('mpeg') ? 'audio/mpeg' : 'audio/ogg');
    return {
      ok: true,
      bytes: buf,
      mime,
      provider: String(r.headers.get('x-tts-provider') || 'gemini-tts'),
    };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e).slice(0, 200) };
  }
}

function findForcedHolidayForContact(
  forceKey: string,
  region: PhoneRegionInfo,
  year: number,
): RegionalHolidaySpec | null {
  const key = String(forceKey || '').trim().toLowerCase();
  if (!key) return null;
  const regList = listRegionalHolidaysForYear(region, year);
  if (key === 'state_next' || key === 'estadual') {
    const firstState = regList.find((h) => h.scope === 'state' || h.scope === 'regional');
    if (firstState) return firstState;
  }
  const exact = regList.find((h) => h.key === key);
  if (exact) return exact;
  // Permite testar explicitamente qualquer feriado estadual do catalogo (ex.: sp_revolucao_1932)
  const fromAll = listAllStateHolidaysForYear(year).find((h) => h.key === key);
  if (fromAll) return fromAll;
  return null;
}

export async function runHolidayAudioBroadcast(opts: {
  triggerSource: string;
  forceHolidayKey?: string;
  forceYear?: number;
  ownerEmailFilter?: string;
  phoneFilter?: string;
  dryRun?: boolean;
}) {
  const startedAt = new Date().toISOString();
  const now = new Date();
  const brt = getBrtParts(now);

  let cfgQuery = db
    .from('whatsapp_config')
    .select('device_id, owner_email, drive_client_id, phone_number_id, access_token_enc, graph_version, reply_voice, enabled')
    .eq('enabled', true);
  if (opts.ownerEmailFilter) cfgQuery = cfgQuery.eq('owner_email', opts.ownerEmailFilter.toLowerCase());
  const { data: configs } = await cfgQuery;

  let contactsChecked = 0;
  let contactsMatchedHoliday = 0;
  let sentAudio = 0;
  let sentTextFallback = 0;
  let skippedAlreadySent = 0;
  const matchedHolidayKeys = new Set<string>();
  const errors: string[] = [];
  const previews: any[] = [];

  for (const cfg of configs || []) {
    const deviceId = String(cfg.device_id || '');
    const ownerEmail = String(cfg.owner_email || '').toLowerCase();
    const clientId = String(cfg.drive_client_id || 'default');
    const phoneId = String(cfg.phone_number_id || '');
    const graphVer = cleanGraphVersion(cfg.graph_version);
    const maleVoice = resolveMaleVoice(cfg.reply_voice);
    const token = cfg.access_token_enc ? await decryptWhatsappSecret(cfg.access_token_enc).catch(() => '') : '';
    if (!deviceId || !ownerEmail || !phoneId || !token) continue;

    let numQuery = db
      .from('whatsapp_allowed_numbers')
      .select('phone_e164, label, contact_name, is_active')
      .eq('device_id', deviceId)
      .eq('owner_email', ownerEmail)
      .eq('is_active', true)
      .order('created_at', { ascending: true });
    if (opts.phoneFilter) {
      const d = String(opts.phoneFilter).replace(/\D+/g, '');
      if (d) numQuery = numQuery.ilike('phone_e164', `%${d.slice(-8)}`);
    }
    const { data: contacts } = await numQuery;
    const list = contacts || [];

    const processOneContact = async (c: any, idx: number) => {
      const phone = String(c.phone_e164 || '').replace(/\D+/g, '');
      if (!phone || phone.length < 10) return;
      contactsChecked++;

      // Identifica DDI + DDD + UF + fuso local de CADA contato individualmente
      const region = resolvePhoneRegion(phone);
      const localClock = getLocalDatePartsForRegion(region, now);
      let holiday: RegionalHolidaySpec | null = null;
      let year = Number(opts.forceYear || localClock.year);

      if (opts.forceHolidayKey) {
        holiday = findForcedHolidayForContact(opts.forceHolidayKey, region, year);
      } else {
        const active = findActiveHolidayForRegionNow(region, now);
        if (active) {
          holiday = active.holiday;
          year = active.year;
        }
      }
      if (!holiday) return;

      contactsMatchedHoliday++;
      matchedHolidayKeys.add(`${holiday.key}:${year}${region.uf ? `(${region.uf})` : `(+${region.ddi})`}`);

      // Idempotencia: nao envia duas vezes para o mesmo contato na mesma data/ano (exceto dryRun)
      if (!opts.dryRun) {
        const { data: already } = await db
          .from('whatsapp_holiday_deliveries')
          .select('id')
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .eq('phone_e164', phone)
          .eq('holiday_key', holiday.key)
          .eq('holiday_year', year)
          .maybeSingle();
        if (already?.id) {
          skippedAlreadySent++;
          return;
        }
      }

      const personName = String(c.contact_name || c.label || '').trim();
      const inspiration = await searchFestiveWhatsappAudioInspiration(holiday, region, year);
      const imgSlot = (idx + cryptoRandomInt(2)) % 2;
      const [messageText, imgRes] = await Promise.all([
        generateIndividualHolidayMessage({
          deviceId,
          clientId,
          holiday,
          region,
          year,
          contactName: personName,
          contactIndex: idx,
          festiveInspiration: inspiration,
        }),
        getOrCreateFestiveHolidayImage({
          deviceId,
          clientId,
          holiday,
          region,
          year,
          variantSlot: imgSlot,
        }).catch(() => ({ ok: false, error: 'imagem indisponivel' })),
      ]);

      const ttsRes = await synthesizeEmotionalMaleHolidayAudio({
        deviceId,
        clientId,
        text: messageText,
        voice: maleVoice,
        festiveTheme: holiday.festiveTheme,
      });

      const imgCaption = buildFestiveImageCaption(holiday, region, year, personName);

      if (opts.dryRun) {
        previews.push({
          phone,
          contact_name: personName,
          ddi: `+${region.ddi}`,
          ddd: region.ddd,
          uf: region.uf,
          region_label: region.regionLabel,
          local_clock: localClock.clockStr,
          holiday_key: holiday.key,
          holiday_name: holiday.name,
          holiday_scope: holiday.scope,
          festive_theme: holiday.festiveTheme,
          festive_search_hits: inspiration.hits,
          voice: maleVoice,
          message_text: messageText,
          image_ok: !!imgRes.ok,
          image_bytes: imgRes.bytes?.byteLength || 0,
          image_mime: imgRes.mime || '',
          image_provider: imgRes.provider || '',
          image_caption: imgCaption,
          image_error: imgRes.error || '',
          audio_ok: ttsRes.ok,
          audio_bytes: ttsRes.bytes?.byteLength || 0,
          audio_mime: ttsRes.mime || '',
          audio_provider: ttsRes.provider || '',
          audio_error: ttsRes.error || '',
        });
        return;
      }

      // Envia a imagem festiva comemorativa junto da mensagem (best-effort; nunca bloqueia o audio)
      let imageSent = false;
      if (imgRes.ok && imgRes.bytes?.byteLength) {
        try {
          const ires = await sendWhatsAppImage(
            phoneId,
            token,
            phone,
            imgRes.bytes,
            imgRes.mime || 'image/jpeg',
            imgCaption,
            graphVer,
            'individual',
          );
          if (ires.ok) imageSent = true;
        } catch (_) {}
      }

      let sentMode: 'audio' | 'text' = 'audio';
      let ok = false;
      let sendErr = '';

      if (ttsRes.ok && ttsRes.bytes?.byteLength) {
        const ares = await sendWhatsAppAudio(
          phoneId,
          token,
          phone,
          ttsRes.bytes,
          ttsRes.mime || 'audio/ogg',
          graphVer,
          'individual',
        );
        if (ares.ok) {
          ok = true;
          sentAudio++;
        } else {
          sendErr = String(ares.error || 'falha envio audio');
        }
      } else {
        sendErr = String(ttsRes.error || 'falha TTS');
      }

      if (!ok) {
        const tres = await sendWhatsAppText(phoneId, token, phone, messageText, graphVer, 'individual');
        if (tres.ok) {
          ok = true;
          sentMode = 'text';
          sentTextFallback++;
        } else {
          sendErr = `${sendErr}; texto: ${tres.error || 'falha'}`;
          errors.push(`${phone}: ${sendErr.slice(0, 140)}`);
        }
      }

      try {
        await db.from('whatsapp_holiday_deliveries').upsert(
          {
            device_id: deviceId,
            owner_email: ownerEmail,
            phone_e164: phone,
            contact_name: personName,
            ddi: region.ddi,
            ddd: region.ddd,
            region_uf: region.uf,
            region_label: region.regionLabel,
            holiday_key: holiday.key,
            holiday_name: holiday.name,
            holiday_scope: holiday.scope,
            festive_theme: holiday.festiveTheme,
            holiday_year: year,
            voice_name: maleVoice,
            message_text: messageText,
            sent_mode: sentMode,
            status: ok ? 'sent' : 'error',
            error: ok ? '' : sendErr.slice(0, 300),
            sent_at: new Date().toISOString(),
          },
          { onConflict: 'device_id,owner_email,phone_e164,holiday_key,holiday_year' },
        );
      } catch (_) {}

      if (ok) {
        try {
          await db.from('whatsapp_messages').insert({
            device_id: deviceId,
            owner_email: ownerEmail,
            wa_message_id: `holiday_${holiday.key}_${year}_${phone}_${Date.now()}`,
            from_phone: phone,
            chat_type: 'direct',
            chat_id: phone,
            body: `[Comemoracao automatica ${holiday.scope}: ${holiday.name} — ${region.regionLabel}]`,
            reply: messageText.slice(0, 1000),
            status: 'replied',
            model: `holiday_audio/${maleVoice}/${holiday.festiveTheme}`,
            reply_mode: sentMode,
          });
        } catch (_) {}
      }

      await log(deviceId, ok ? 'info' : 'warn', `whatsapp comemoracao ${holiday.name}`, {
        owner: ownerEmail,
        phone,
        ddi: region.ddi,
        ddd: region.ddd,
        uf: region.uf,
        scope: holiday.scope,
        festive_theme: holiday.festiveTheme,
        voice: maleVoice,
        mode: sentMode,
        image_sent: imageSent,
        image_provider: imgRes.provider || '',
        error: ok ? '' : sendErr.slice(0, 200),
      });
    };

    // Pre-aquece pesquisa web + 1-2 cartoes festivos de imagem por (feriado, regiao) uma unica vez
    const prewarmed = new Set<string>();
    for (const c of list) {
      const ph = String(c.phone_e164 || '').replace(/\D+/g, '');
      if (!ph || ph.length < 10) continue;
      const reg = resolvePhoneRegion(ph);
      const clk = getLocalDatePartsForRegion(reg, now);
      const yr = Number(opts.forceYear || clk.year);
      const hol = opts.forceHolidayKey
        ? findForcedHolidayForContact(opts.forceHolidayKey, reg, yr)
        : findActiveHolidayForRegionNow(reg, now)?.holiday || null;
      if (!hol) continue;
      const pk = `${hol.key}:${reg.uf || reg.countryCode}:${yr}`;
      if (prewarmed.has(pk)) continue;
      prewarmed.add(pk);
      await Promise.all([
        searchFestiveWhatsappAudioInspiration(hol, reg, yr).catch(() => {}),
        getOrCreateFestiveHolidayImage({ deviceId, clientId, holiday: hol, region: reg, year: yr, variantSlot: 0 }).catch(() => {}),
        list.length > 1
          ? getOrCreateFestiveHolidayImage({ deviceId, clientId, holiday: hol, region: reg, year: yr, variantSlot: 1 }).catch(() => {})
          : Promise.resolve(),
      ]);
    }

    // Processa em lotes paralelos de 6 contatos (ate 15 por invocacao) para nunca estourar
    // o timeout do pg_net; se restarem contatos, dispara continuacao automatica imediata.
    const BATCH_SIZE = 6;
    const MAX_PER_RUN = opts.dryRun ? list.length : 15;
    let remainingToChain = false;
    const pendingList: Array<{ c: any; idx: number }> = [];
    for (let idx = 0; idx < list.length; idx++) {
      const c = list[idx];
      const ph = String(c.phone_e164 || '').replace(/\D+/g, '');
      if (!ph || ph.length < 10) continue;
      if (!opts.dryRun) {
        const reg = resolvePhoneRegion(ph);
        const clk = getLocalDatePartsForRegion(reg, now);
        const yr = Number(opts.forceYear || clk.year);
        const hol = opts.forceHolidayKey
          ? findForcedHolidayForContact(opts.forceHolidayKey, reg, yr)
          : findActiveHolidayForRegionNow(reg, now)?.holiday || null;
        if (!hol) { contactsChecked++; continue; }
        const { data: already } = await db
          .from('whatsapp_holiday_deliveries')
          .select('id')
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .eq('phone_e164', ph)
          .eq('holiday_key', hol.key)
          .eq('holiday_year', yr)
          .maybeSingle();
        if (already?.id) {
          contactsChecked++;
          skippedAlreadySent++;
          continue;
        }
      }
      if (pendingList.length < MAX_PER_RUN) pendingList.push({ c, idx });
      else remainingToChain = true;
    }

    for (let start = 0; start < pendingList.length; start += BATCH_SIZE) {
      const batch = pendingList.slice(start, start + BATCH_SIZE);
      await Promise.all(batch.map((item) => processOneContact(item.c, item.idx)));
    }

    if (remainingToChain && !opts.dryRun && opts.triggerSource !== 'pg_cron_chain_limit') {
      try {
        const base = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
        const { data: tokRow } = await db
          .from('system_cron_tokens')
          .select('token')
          .eq('name', 'wa_holiday_audio')
          .maybeSingle();
        if (base && tokRow?.token) {
          fetch(`${base}/functions/v1/whatsapp-config`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-cron-token': String(tokRow.token) },
            body: JSON.stringify({
              action: 'cron_holiday_audio_check',
              trigger_source: 'pg_cron_continuation',
              ...(opts.forceHolidayKey ? { force_holiday_key: opts.forceHolidayKey } : {}),
              ...(opts.forceYear ? { force_year: opts.forceYear } : {}),
              owner_email: ownerEmail,
            }),
          }).catch(() => {});
        }
      } catch (_) {}
    }
  }

  const matchedLabel = Array.from(matchedHolidayKeys).join(', ');
  const matched = contactsMatchedHoliday > 0;
  const summary = !matched
    ? `Nenhuma data comemorativa nacional ou estadual no horario (${brt.clockStr}; ${contactsChecked} contato(s) verificado(s) por DDI/DDD).`
    : opts.dryRun
      ? `Dry-run [${matchedLabel}]: ${previews.length} contato(s) testado(s) com tema festivo de WhatsApp.`
      : `[${matchedLabel}]: ${sentAudio} audio(s) festivo(s), ${sentTextFallback} texto(s), ${skippedAlreadySent} ja enviado(s), ${errors.length} erro(s).`;

  if (!opts.dryRun) {
    try {
      await db.from('whatsapp_holiday_cron_runs').insert({
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        trigger_source: opts.triggerSource,
        local_clock: brt.clockStr,
        matched_holiday: matchedLabel.slice(0, 240),
        contacts_checked: contactsChecked,
        sent_audio: sentAudio,
        sent_text_fallback: sentTextFallback,
        skipped_already_sent: skippedAlreadySent,
        errors,
        summary,
      });
    } catch (_) {}
  }

  return {
    ok: errors.length === 0,
    matched,
    matched_holidays: Array.from(matchedHolidayKeys),
    local_clock: brt.clockStr,
    contacts_checked: contactsChecked,
    contacts_matched_holiday: contactsMatchedHoliday,
    sent_audio: sentAudio,
    sent_text_fallback: sentTextFallback,
    skipped_already_sent: skippedAlreadySent,
    errors,
    summary,
    ...(opts.dryRun ? { previews } : {}),
  };
}
