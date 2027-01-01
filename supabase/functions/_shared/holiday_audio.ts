// holiday_audio.ts: motor automatico de mensagens de audio individuais em datas comemorativas
// para todos os contatos ativos cadastrados no WhatsApp, usando a voz masculina configurada
// com expressividade/emocao e energia positiva.

import { db, log } from './util.ts';
import { decryptUserSecret } from './secrets.ts';
import {
  cleanGraphVersion,
  cleanVoice,
  decryptWhatsappSecret,
  sendWhatsAppAudio,
  sendWhatsAppText,
} from './whatsapp.ts';
import { splitSpeechChunks } from './audio.ts';
import { loadVoiceConfig } from './voice/voice_orchestrator.ts';
import { signVoiceTicket } from './voice/voice_ticket.ts';

export interface HolidaySpec {
  key: string;
  name: string;
  month: number; // 1-12
  day: number; // 1-31
  targetHourBrt: number; // 0-23 (horario de Brasilia America/Sao_Paulo)
  emotionTone: string;
  themeHint: string;
}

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

// Algoritmo de Meeus/Jones/Butcher para domingo de Pascoa
function easterSunday(year: number): { month: number; day: number } {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

function nthWeekdayOfMonth(year: number, month: number, weekday: number, nth: number): number {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const offset = (weekday - firstDow + 7) % 7;
  return 1 + offset + (nth - 1) * 7;
}

export function listHolidaysForYear(year: number): HolidaySpec[] {
  const easter = easterSunday(year);
  const mothersDay = nthWeekdayOfMonth(year, 5, 0, 2); // 2o domingo de maio
  const fathersDay = nthWeekdayOfMonth(year, 8, 0, 2); // 2o domingo de agosto
  return [
    {
      key: 'ano_novo',
      name: `Ano Novo ${year}`,
      month: 1,
      day: 1,
      targetHourBrt: 0,
      emotionTone: 'alegre, emocionante, inspirador e vibrante de celebracao da virada',
      themeHint: `Celebracao da virada para ${year}, renovacao, saude, realizacoes, prosperidade e gratidao`,
    },
    {
      key: 'dia_da_mulher',
      name: 'Dia Internacional da Mulher',
      month: 3,
      day: 8,
      targetHourBrt: 9,
      emotionTone: 'caloroso, admirado, respeitoso e positivo',
      themeHint: 'Homenagem de respeito, admiracao, forca e reconhecimento no Dia da Mulher',
    },
    {
      key: 'pascoa',
      name: `Pascoa ${year}`,
      month: easter.month,
      day: easter.day,
      targetHourBrt: 9,
      emotionTone: 'sereno, acolhedor, esperancoso e afetuoso',
      themeHint: 'Renovacao, paz, uniao familiar e novos comecos nesta Pascoa',
    },
    {
      key: 'dia_do_trabalhador',
      name: 'Dia do Trabalhador',
      month: 5,
      day: 1,
      targetHourBrt: 9,
      emotionTone: 'animado, grato e motivador',
      themeHint: 'Reconhecimento pela dedicacao diaria, conquistas e merecido descanso',
    },
    {
      key: 'dia_das_maes',
      name: 'Dia das Maes',
      month: 5,
      day: mothersDay,
      targetHourBrt: 9,
      emotionTone: 'carinhoso, emocionado e cheio de ternura',
      themeHint: 'Amor, gratidao e bencaos especiais para as maes e familias',
    },
    {
      key: 'dia_dos_namorados',
      name: 'Dia dos Namorados',
      month: 6,
      day: 12,
      targetHourBrt: 9,
      emotionTone: 'leve, afetuoso e alegre',
      themeHint: 'Celebracao do amor, parceria, carinho e momentos especiais',
    },
    {
      key: 'dia_dos_pais',
      name: 'Dia dos Pais',
      month: 8,
      day: fathersDay,
      targetHourBrt: 9,
      emotionTone: 'caloroso, grato e emocionante',
      themeHint: 'Homenagem de gratidao, exemplo, cuidado e orgulho no Dia dos Pais',
    },
    {
      key: 'independencia',
      name: 'Dia da Independencia',
      month: 9,
      day: 7,
      targetHourBrt: 9,
      emotionTone: 'positivo, esperancoso e entusiasmado',
      themeHint: 'Feriado de paz, otimismo e boas energias para aproveitar o dia',
    },
    {
      key: 'dia_das_criancas',
      name: 'Dia das Criancas',
      month: 10,
      day: 12,
      targetHourBrt: 9,
      emotionTone: 'sorridente, leve e inspirador',
      themeHint: 'Alegria, leveza, sonhos e paz para toda a familia',
    },
    {
      key: 'natal',
      name: `Natal ${year}`,
      month: 12,
      day: 25,
      targetHourBrt: 0,
      emotionTone: 'emocionado, acolhedor, luminoso e cheio de gratidao',
      themeHint: 'Paz, luz, amor em familia, gratidao e esperança nesta noite especial de Natal',
    },
  ];
}

export function getBrtParts(now = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  clockStr: string;
} {
  // America/Sao_Paulo (UTC-3 fixo)
  const brt = new Date(now.getTime() - 3 * 3600 * 1000);
  const year = brt.getUTCFullYear();
  const month = brt.getUTCMonth() + 1;
  const day = brt.getUTCDate();
  const hour = brt.getUTCHours();
  const minute = brt.getUTCMinutes();
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    year,
    month,
    day,
    hour,
    minute,
    clockStr: `${year}-${pad(month)}-${pad(day)} ${pad(hour)}:${pad(minute)} BRT`,
  };
}

export function findActiveHolidayNow(now = new Date()): { holiday: HolidaySpec; year: number; clockStr: string } | null {
  const p = getBrtParts(now);
  const list = listHolidaysForYear(p.year);
  // Aceita a hora exata (targetHourBrt) ou ate +1h de tolerancia caso algum disparo atrasar,
  // protegido pela tabela whatsapp_holiday_deliveries (UNIQUE por contato/data/ano).
  const match = list.find(
    (h) => h.month === p.month && h.day === p.day && (p.hour === h.targetHourBrt || p.hour === h.targetHourBrt + 1),
  );
  if (!match) return null;
  return { holiday: match, year: p.year, clockStr: p.clockStr };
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

function fallbackHolidayText(holiday: HolidaySpec, year: number, contactName: string, contactIndex: number): string {
  const fn = firstNameOf(contactName);
  const greet = fn ? `Ei ${fn}` : 'Olá, meu amigo';
  if (holiday.key === 'ano_novo') {
    const variants = [
      `${greet}! Chegou ${year}! Que alegria poder passar aqui bem na virada pra te desejar um Ano Novo extraordinário, cheio de saúde, paz no coração, sonhos realizados e conquistas incríveis. Que cada dia deste novo ciclo traga luz, boas surpresas e motivos de sobra pra sorrir. Um grande abraço e um feliz ${year}!`,
      `${greet}, feliz ${year}! Que emoção celebrar mais uma virada com você! Desejo do fundo do coração que este novo ano abra portas maravilhosas na sua vida, com muita saúde, prosperidade, coragem para realizar seus projetos e momentos inesquecíveis ao lado de quem você ama. Aproveite muito essa noite especial!`,
      `${greet}! Feliz Ano Novo! ${year} acabou de começar e eu quero deixar um abraço bem forte e cheio de energia boa pra você. Que seja um ano leve, abençoado, repleto de vitórias, aprendizado e felicidade verdadeira. Conte sempre comigo nessa nova jornada. Um lindo ${year} pra você!`,
    ];
    return variants[contactIndex % variants.length];
  }
  if (holiday.key === 'natal') {
    return `${greet}, feliz Natal! Que essa noite especial ilumine a sua casa com muita paz, amor, saúde e abraços verdadeiros. Que o espírito natalino renove suas forças e encha o seu coração de gratidão e esperança. Um grande abraço!`;
  }
  return `${greet}! Passando especialmente para comemorar com você o ${holiday.name}. Desejo que o seu dia seja iluminado, cheio de boas energias, alegrias e momentos especiais ao lado de quem faz bem ao seu coração. Um forte abraço!`;
}

export async function generateIndividualHolidayMessage(opts: {
  deviceId: string;
  clientId: string;
  holiday: HolidaySpec;
  year: number;
  contactName: string;
  contactIndex: number;
}): Promise<string> {
  const fallback = fallbackHolidayText(opts.holiday, opts.year, opts.contactName, opts.contactIndex);
  const apiKey = await resolveGeminiKeyForDevice(opts.deviceId, opts.clientId);
  if (!apiKey) return fallback;

  const fn = firstNameOf(opts.contactName);
  const prompt = [
    `Escreva UMA mensagem falada curta e emocionante em portugues do Brasil para ser lida em voz alta em um audio de WhatsApp.`,
    `Data comemorativa: ${opts.holiday.name} (ano ${opts.year}).`,
    `Tema: ${opts.holiday.themeHint}.`,
    `Tom emocional: ${opts.holiday.emotionTone}.`,
    fn
      ? `Destinatario individual: chame a pessoa pelo nome "${fn}" de forma natural, calorosa e proxima.`
      : `Destinatario individual: comece com uma saudacao calorosa e pessoal.`,
    `Variacao unica #${opts.contactIndex + 1}: crie uma mensagem original e exclusiva para esta pessoa, sem soar generica ou copiada.`,
    `Regras obrigatorias para fala natural (TTS):`,
    `- Entre 45 e 75 palavras (cerca de 20 a 30 segundos de audio).`,
    `- Use pontuacao expressiva (virgulas, exclamacoes, pausas naturais) para dar emocao verdadeira na voz masculina.`,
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
            temperature: 0.9,
            maxOutputTokens: 260,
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

export async function runHolidayAudioBroadcast(opts: {
  triggerSource: string;
  forceHolidayKey?: string;
  forceYear?: number;
  ownerEmailFilter?: string;
  phoneFilter?: string;
  dryRun?: boolean;
}) {
  const startedAt = new Date().toISOString();
  const brt = getBrtParts();
  let holiday: HolidaySpec | null = null;
  let year = Number(opts.forceYear || brt.year);

  if (opts.forceHolidayKey) {
    holiday = listHolidaysForYear(year).find((h) => h.key === opts.forceHolidayKey) || null;
  } else {
    const active = findActiveHolidayNow();
    if (active) {
      holiday = active.holiday;
      year = active.year;
    }
  }

  if (!holiday) {
    if (!opts.dryRun) {
      try {
        await db.from('whatsapp_holiday_cron_runs').insert({
          started_at: startedAt,
          finished_at: new Date().toISOString(),
          trigger_source: opts.triggerSource,
          local_clock: brt.clockStr,
          matched_holiday: '',
          summary: `Nenhuma data comemorativa no horario (${brt.clockStr}).`,
        });
      } catch (_) {}
    }
    return {
      ok: true,
      matched: false,
      local_clock: brt.clockStr,
      summary: `Nenhuma data comemorativa ativa agora (${brt.clockStr}).`,
    };
  }

  let cfgQuery = db
    .from('whatsapp_config')
    .select('device_id, owner_email, drive_client_id, phone_number_id, access_token_enc, graph_version, reply_voice, enabled')
    .eq('enabled', true);
  if (opts.ownerEmailFilter) cfgQuery = cfgQuery.eq('owner_email', opts.ownerEmailFilter.toLowerCase());
  const { data: configs } = await cfgQuery;

  let contactsChecked = 0;
  let sentAudio = 0;
  let sentTextFallback = 0;
  let skippedAlreadySent = 0;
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

    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      const phone = String(c.phone_e164 || '').replace(/\D+/g, '');
      if (!phone || phone.length < 10) continue;
      contactsChecked++;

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
          continue;
        }
      }

      const personName = String(c.contact_name || c.label || '').trim();
      const messageText = await generateIndividualHolidayMessage({
        deviceId,
        clientId,
        holiday,
        year,
        contactName: personName,
        contactIndex: i,
      });

      const ttsRes = await synthesizeEmotionalMaleHolidayAudio({
        deviceId,
        clientId,
        text: messageText,
        voice: maleVoice,
      });

      if (opts.dryRun) {
        previews.push({
          phone,
          contact_name: personName,
          voice: maleVoice,
          message_text: messageText,
          audio_ok: ttsRes.ok,
          audio_bytes: ttsRes.bytes?.byteLength || 0,
          audio_mime: ttsRes.mime || '',
          audio_provider: ttsRes.provider || '',
          audio_error: ttsRes.error || '',
        });
        continue;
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
            holiday_key: holiday.key,
            holiday_name: holiday.name,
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
            body: `[Comemoracao automatica: ${holiday.name}]`,
            reply: messageText.slice(0, 1000),
            status: 'replied',
            model: `holiday_audio/${maleVoice}`,
            reply_mode: sentMode,
          });
        } catch (_) {}
      }

      await log(deviceId, ok ? 'info' : 'warn', `whatsapp comemoracao ${holiday.name}`, {
        owner: ownerEmail,
        phone,
        voice: maleVoice,
        mode: sentMode,
        error: ok ? '' : sendErr.slice(0, 200),
      });
    }
  }

  const summary = opts.dryRun
    ? `Dry-run ${holiday.name}: ${previews.length} contato(s) testado(s).`
    : `${holiday.name}: ${sentAudio} audio(s), ${sentTextFallback} texto(s), ${skippedAlreadySent} ja enviado(s), ${errors.length} erro(s).`;

  if (!opts.dryRun) {
    try {
      await db.from('whatsapp_holiday_cron_runs').insert({
        started_at: startedAt,
        finished_at: new Date().toISOString(),
        trigger_source: opts.triggerSource,
        local_clock: brt.clockStr,
        matched_holiday: `${holiday.key}:${year}`,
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
    matched: true,
    holiday: holiday.name,
    holiday_key: holiday.key,
    year,
    local_clock: brt.clockStr,
    contacts_checked: contactsChecked,
    sent_audio: sentAudio,
    sent_text_fallback: sentTextFallback,
    skipped_already_sent: skippedAlreadySent,
    errors,
    summary,
    ...(opts.dryRun ? { previews } : {}),
  };
}
