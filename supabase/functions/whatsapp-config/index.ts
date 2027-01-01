// whatsapp-config: gerenciamento multiusuario do WhatsApp Business Cloud API (Meta).
// Cada usuario autenticado no Google Drive conecta e ativa o seu proprio numero,
// salvando a configuracao cifrada no seu Google Drive pessoal
// (CanalQb_AI/config/config_whatsapp.json) com indice operacional isolado por
// (device_id, owner_email) no Supabase para o webhook 24/7 da Meta.

import { authDevice, cors, db, json, log, randomToken } from '../_shared/util.ts';
import {
  cleanClientId,
  ensureSubfolder,
  getDriveAuth,
  readDriveJsonFile,
  upsertDriveJsonFile,
} from '../_shared/drive.ts';
import {
  checkWhatsAppPhoneMeta,
  cleanGraphVersion,
  cleanGroupMention,
  cleanReplyMode,
  cleanTriggers,
  cleanVoice,
  createWhatsAppOfficialGroup,
  DEFAULT_VOICE,
  decryptWhatsappSecret,
  encryptWhatsappSecret,
  joinWhatsAppGroupByInvite,
  maskSecret,
  normalizePhone,
  parseWhatsAppGroupInviteCode,
  phoneVariants,
  sendWhatsAppText,
  updateWhatsAppBusinessProfileImage,
} from '../_shared/whatsapp.ts';
import {
  applyGroupModerationStrike,
  buildCloakedUrls,
  DEFAULT_ALLOWED_TOPIC,
  DEFAULT_GROUP_RULES,
  ensureCloneIfFull,
  evaluateGroupMessageModeration,
  generateUniqueGroupSlug,
  mirrorMasterToClones,
  updateWhatsAppGroupMetaSettings,
} from '../_shared/whatsapp_groups.ts';
import {
  getBrtParts,
  getLocalDatePartsForRegion,
  listAllStateHolidaysForYear,
  listHolidaysForYear,
  resolveMaleVoice,
  resolvePhoneRegion,
  runHolidayAudioBroadcast,
} from '../_shared/holiday_audio.ts';

const DRIVE_CONFIG_FILENAME = 'config_whatsapp.json';

function webhookUrl(): string {
  const base = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  return base ? `${base}/functions/v1/whatsapp-webhook` : '';
}

function sanitizeConfig(row: any, ownerEmail: string) {
  if (!row) {
    return {
      owner_email: ownerEmail,
      enabled: false,
      phone_number_id: '',
      display_phone: '',
      waba_id: '',
      has_access_token: false,
      access_token_hint: '',
      has_app_secret: false,
      app_secret_hint: '',
      verify_token: '',
      require_trigger: true,
      triggers: ['Agente', 'CanalQb'],
      reply_model: '',
      system_prompt: '',
      graph_version: 'v21.0',
      reply_mode: 'auto',
      reply_voice: DEFAULT_VOICE,
      group_enabled: true,
      group_mention: 'canalqb_esp32',
      profile_image_url: '',
      profile_image_file_id: '',
      profile_image_updated_at: '',
      allow_agent_profile_image: true,
      allow_group_join_links: true,
      webhook_url: webhookUrl(),
      drive_path: `CanalQb_AI/config/${DRIVE_CONFIG_FILENAME}`,
      drive_file_id: '',
      updated_at: '',
    };
  }
  return {
    owner_email: ownerEmail,
    enabled: !!row.enabled,
    phone_number_id: row.phone_number_id || '',
    display_phone: row.display_phone || '',
    waba_id: row.waba_id || '',
    has_access_token: !!row.access_token_enc,
    access_token_hint: row.access_token_hint || '',
    has_app_secret: !!row.app_secret_enc,
    app_secret_hint: row.app_secret_hint || '',
    verify_token: row.verify_token || '',
    require_trigger: row.require_trigger !== false,
    triggers: cleanTriggers(row.triggers),
    reply_model: row.reply_model || '',
    system_prompt: row.system_prompt || '',
    graph_version: cleanGraphVersion(row.graph_version),
    reply_mode: cleanReplyMode(row.reply_mode),
    reply_voice: cleanVoice(row.reply_voice),
    group_enabled: row.group_enabled !== false,
    group_mention: cleanGroupMention(row.group_mention),
    profile_image_url: String(row.profile_image_url || ''),
    profile_image_file_id: String(row.profile_image_file_id || ''),
    profile_image_updated_at: row.profile_image_updated_at || '',
    allow_agent_profile_image: row.allow_agent_profile_image !== false,
    allow_group_join_links: row.allow_group_join_links !== false,
    webhook_url: webhookUrl(),
    drive_path: `CanalQb_AI/config/${DRIVE_CONFIG_FILENAME}`,
    drive_file_id: row.drive_file_id || '',
    updated_at: row.updated_at || '',
  };
}

async function resolveUserConfigFolder(drv: any): Promise<string> {
  if (!drv?.access) return '';
  if (drv?.conn?.config_folder_id) return String(drv.conn.config_folder_id);
  if (drv?.conn?.root_folder_id) {
    const id = await ensureSubfolder(drv, String(drv.conn.root_folder_id), 'config');
    return id ? String(id) : '';
  }
  return '';
}

/** Grava a configuracao cifrada + allowlist do usuario em CanalQb_AI/config/config_whatsapp.json. */
async function persistUserWhatsappToDrive(
  drv: any,
  ownerEmail: string,
  cfgRow: any,
  allowedRows: any[],
): Promise<{ saved: boolean; fileId: string; error?: string }> {
  try {
    const cfgFolderId = await resolveUserConfigFolder(drv);
    if (!cfgFolderId) {
      return { saved: false, fileId: '', error: 'Pasta CanalQb_AI/config/ nao encontrada no Google Drive' };
    }
    const doc = {
      schema_version: 1,
      owner_email: ownerEmail,
      enabled: !!cfgRow.enabled,
      phone_number_id: cfgRow.phone_number_id || '',
      display_phone: cfgRow.display_phone || '',
      waba_id: cfgRow.waba_id || '',
      access_token_enc: cfgRow.access_token_enc || '',
      access_token_hint: cfgRow.access_token_hint || '',
      app_secret_enc: cfgRow.app_secret_enc || '',
      app_secret_hint: cfgRow.app_secret_hint || '',
      verify_token: cfgRow.verify_token || '',
      require_trigger: cfgRow.require_trigger !== false,
      triggers: cleanTriggers(cfgRow.triggers),
      reply_model: cfgRow.reply_model || '',
      system_prompt: cfgRow.system_prompt || '',
      graph_version: cleanGraphVersion(cfgRow.graph_version),
      reply_mode: cleanReplyMode(cfgRow.reply_mode),
      reply_voice: cleanVoice(cfgRow.reply_voice),
      group_enabled: cfgRow.group_enabled !== false,
      group_mention: cleanGroupMention(cfgRow.group_mention),
      profile_image_url: String(cfgRow.profile_image_url || ''),
      profile_image_file_id: String(cfgRow.profile_image_file_id || ''),
      profile_image_updated_at: cfgRow.profile_image_updated_at || '',
      allow_agent_profile_image: cfgRow.allow_agent_profile_image !== false,
      allow_group_join_links: cfgRow.allow_group_join_links !== false,
      allowed_numbers: (allowedRows || []).map((n: any) => ({
        phone_e164: n.phone_e164,
        label: n.label || '',
        is_active: n.is_active !== false,
      })),
      updated_at: new Date().toISOString(),
    };
    const up = await upsertDriveJsonFile(drv, cfgFolderId, DRIVE_CONFIG_FILENAME, doc);
    if (!up.ok) return { saved: false, fileId: '', error: up.error || 'Falha ao salvar no Drive' };
    return { saved: true, fileId: String(up.id || '') };
  } catch (e) {
    return { saved: false, fileId: '', error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Se o usuario ainda nao tem registro no banco (ex.: novo computador/navegador),
 * restaura automaticamente de CanalQb_AI/config/config_whatsapp.json no Drive pessoal.
 */
async function restoreFromDriveIfMissing(deviceId: string, ownerEmail: string, cid: string, drv: any) {
  const { data: existing } = await db
    .from('whatsapp_config')
    .select('id')
    .eq('device_id', deviceId)
    .eq('owner_email', ownerEmail)
    .maybeSingle();
  if (existing) return false;

  const cfgFolderId = await resolveUserConfigFolder(drv);
  if (!cfgFolderId) return false;
  const saved = await readDriveJsonFile(drv, cfgFolderId, DRIVE_CONFIG_FILENAME);
  if (!saved || typeof saved !== 'object') return false;

  const phoneNumberId = String(saved.phone_number_id || '').trim().replace(/[^0-9]/g, '').slice(0, 32);
  let safePhoneId = phoneNumberId;
  if (safePhoneId) {
    const { data: conflict } = await db
      .from('whatsapp_config')
      .select('owner_email')
      .eq('phone_number_id', safePhoneId)
      .maybeSingle();
    if (conflict && String(conflict.owner_email || '').toLowerCase() !== ownerEmail) {
      safePhoneId = '';
    }
  }

  const row = {
    device_id: deviceId,
    owner_email: ownerEmail,
    drive_client_id: cid,
    enabled: !!saved.enabled && !!safePhoneId,
    phone_number_id: safePhoneId,
    display_phone: String(saved.display_phone || '').trim().slice(0, 32),
    waba_id: String(saved.waba_id || '').trim().replace(/[^0-9]/g, '').slice(0, 32),
    access_token_enc: String(saved.access_token_enc || ''),
    access_token_hint: String(saved.access_token_hint || ''),
    app_secret_enc: String(saved.app_secret_enc || ''),
    app_secret_hint: String(saved.app_secret_hint || ''),
    verify_token: String(saved.verify_token || '').trim() || `cqb_wa_${randomToken(16)}`,
    require_trigger: saved.require_trigger !== false,
    triggers: cleanTriggers(saved.triggers),
    reply_model: String(saved.reply_model || '').trim().slice(0, 120),
    system_prompt: String(saved.system_prompt || '').trim().slice(0, 2000),
    graph_version: cleanGraphVersion(saved.graph_version),
    reply_mode: cleanReplyMode(saved.reply_mode),
    reply_voice: cleanVoice(saved.reply_voice),
    group_enabled: saved.group_enabled !== false,
    group_mention: cleanGroupMention(saved.group_mention),
  };
  await db.from('whatsapp_config').upsert(row, { onConflict: 'device_id,owner_email' });

  if (Array.isArray(saved.allowed_numbers)) {
    for (const item of saved.allowed_numbers.slice(0, 25)) {
      const p = normalizePhone(item?.phone_e164);
      if (!p) continue;
      await db.from('whatsapp_allowed_numbers').upsert(
        {
          device_id: deviceId,
          owner_email: ownerEmail,
          phone_e164: p,
          label: String(item?.label || '').trim().slice(0, 60),
          is_active: item?.is_active !== false,
          drive_client_id: cid,
        },
        { onConflict: 'device_id,owner_email,phone_e164' },
      );
    }
  }
  return true;
}

async function loadManagedGroups(deviceId: string, ownerEmail: string) {
  try {
    const { data: rows } = await db
      .from('whatsapp_groups')
      .select('*')
      .eq('device_id', deviceId)
      .eq('owner_email', ownerEmail)
      .order('created_at', { ascending: false })
      .limit(100);
    const list = rows || [];
    if (!list.length) return [];
    const ids = list.map((g: any) => g.id);
    const [{ data: members }, { data: modLogs }] = await Promise.all([
      db.from('whatsapp_group_members').select('*').in('group_id', ids).order('updated_at', { ascending: false }).limit(200),
      db.from('whatsapp_group_moderation_logs').select('*').in('group_id', ids).order('created_at', { ascending: false }).limit(80),
    ]);
    const memByGroup = new Map<string, any[]>();
    for (const m of (members || [])) {
      const arr = memByGroup.get(m.group_id) || [];
      arr.push(m);
      memByGroup.set(m.group_id, arr);
    }
    const logByGroup = new Map<string, any[]>();
    for (const l of (modLogs || [])) {
      const arr = logByGroup.get(l.group_id) || [];
      if (arr.length < 10) arr.push(l);
      logByGroup.set(l.group_id, arr);
    }
    const masters = list.filter((g: any) => !g.parent_group_id);
    const clonesByMaster = new Map<string, any[]>();
    for (const g of list) {
      if (g.parent_group_id) {
        const arr = clonesByMaster.get(g.parent_group_id) || [];
        arr.push({
          ...g,
          cloaked_urls: buildCloakedUrls(g.cloaked_slug),
          members: memByGroup.get(g.id) || [],
          moderation_logs: logByGroup.get(g.id) || [],
        });
        clonesByMaster.set(g.parent_group_id, arr);
      }
    }
    return masters.map((g: any) => {
      const clones = (clonesByMaster.get(g.id) || []).sort((a, b) => Number(a.clone_index || 0) - Number(b.clone_index || 0));
      return {
        ...g,
        cloaked_urls: buildCloakedUrls(g.cloaked_slug),
        members: memByGroup.get(g.id) || [],
        moderation_logs: logByGroup.get(g.id) || [],
        clones,
      };
    });
  } catch (_) {
    return [];
  }
}

async function loadState(deviceId: string, ownerEmail: string) {
  const [{ data: cfg }, { data: nums }, { data: msgs }, { data: sessions }, grpLinksRes, managedGroups] = await Promise.all([
    db.from('whatsapp_config').select('*').eq('device_id', deviceId).eq('owner_email', ownerEmail).maybeSingle(),
    db
      .from('whatsapp_allowed_numbers')
      .select('id, phone_e164, label, is_active, last_message_at, message_count, created_at')
      .eq('device_id', deviceId)
      .eq('owner_email', ownerEmail)
      .order('created_at', { ascending: true }),
    db
      .from('whatsapp_messages')
      .select('id, from_phone, body, reply, status, model, error, session_id, chat_type, group_id, chat_id, sender_name, reply_mode, audio_file_id, audio_transcript, media_file_id, media_type, media_mime, created_at')
      .eq('device_id', deviceId)
      .eq('owner_email', ownerEmail)
      .order('created_at', { ascending: false })
      .limit(20),
    db
      .from('whatsapp_sessions')
      .select('id, phone_e164, chat_type, chat_name, status, title, reply_mode_pref, message_count, started_at, last_message_at, closed_at, closed_by, created_at')
      .eq('device_id', deviceId)
      .eq('owner_email', ownerEmail)
      .order('created_at', { ascending: false })
      .limit(20),
    db
      .from('whatsapp_group_links')
      .select('id, invite_url, invite_code, label, group_id, status, last_error, joined_at, created_at')
      .eq('device_id', deviceId)
      .eq('owner_email', ownerEmail)
      .order('created_at', { ascending: false })
      .limit(50)
      .then((r: any) => r, () => ({ data: [] })),
    loadManagedGroups(deviceId, ownerEmail),
  ]);
  return {
    rawConfig: cfg || null,
    config: sanitizeConfig(cfg, ownerEmail),
    allowed_numbers: nums || [],
    sessions: sessions || [],
    group_links: (grpLinksRes && Array.isArray(grpLinksRes.data)) ? grpLinksRes.data : [],
    managed_groups: managedGroups,
    recent_messages: (msgs || []).map((m: any) => ({
      id: m.id,
      from_phone: m.from_phone,
      body: String(m.body || '').slice(0, 180),
      reply: String(m.reply || '').slice(0, 180),
      status: m.status,
      model: m.model || '',
      error: m.error || '',
      session_id: m.session_id || null,
      chat_type: m.chat_type || 'direct',
      group_id: m.group_id || '',
      chat_id: m.chat_id || '',
      sender_name: m.sender_name || '',
      reply_mode: m.reply_mode || 'text',
      audio_file_id: m.audio_file_id || '',
      audio_transcript: String(m.audio_transcript || '').slice(0, 180),
      media_file_id: m.media_file_id || '',
      media_type: m.media_type || '',
      media_mime: m.media_mime || '',
      created_at: m.created_at,
    })),
  };
}

async function resolveUserTokenAndPhone(deviceId: string, ownerEmail: string) {
  const { data: cfg } = await db
    .from('whatsapp_config')
    .select('*')
    .eq('device_id', deviceId)
    .eq('owner_email', ownerEmail)
    .maybeSingle();
  const phoneId = String(cfg?.phone_number_id || '').trim();
  const token = cfg?.access_token_enc ? await decryptWhatsappSecret(cfg.access_token_enc) : '';
  const ver = cleanGraphVersion(cfg?.graph_version);
  return { cfg, phoneId, token, ver };
}


function digitsOnly(raw: unknown): string {
  return String(raw || '').replace(/\D+/g, '');
}

function reportChatKey(chatType: string, id: string): string {
  return `${chatType === 'group' ? 'group' : 'direct'}:${id}`;
}

function buildPositiveReminderMessage(phoneE164: string, userName?: string): {
  text: string;
  ddd: string;
  region: string;
  localTime: string;
  weekday: string;
} {
  const digits = digitsOnly(phoneE164);
  const ddd = digits.startsWith('55') && digits.length >= 12 ? digits.slice(2, 4) : (digits.length >= 10 && digits.length <= 11 ? digits.slice(0, 2) : '');
  const dddRegions: Record<string, string> = {
    '11': 'São Paulo (SP)', '12': 'Vale do Paraíba (SP)', '13': 'Baixada Santista (SP)', '14': 'Bauru e região (SP)',
    '15': 'Sorocaba (SP)', '16': 'Ribeirão Preto (SP)', '17': 'São José do Rio Preto (SP)', '18': 'Presidente Prudente (SP)', '19': 'Campinas (SP)',
    '21': 'Rio de Janeiro (RJ)', '22': 'Campos e Lagos (RJ)', '24': 'Volta Redonda e Serra (RJ)',
    '27': 'Vitória (ES)', '28': 'Cachoeiro (ES)',
    '31': 'Belo Horizonte (MG)', '32': 'Juiz de Fora (MG)', '33': 'Governador Valadares (MG)', '34': 'Uberlândia (MG)',
    '35': 'Poços de Caldas (MG)', '37': 'Divinópolis (MG)', '38': 'Montes Claros (MG)',
    '41': 'Curitiba (PR)', '42': 'Ponta Grossa (PR)', '43': 'Londrina (PR)', '44': 'Maringá (PR)', '45': 'Foz do Iguaçu (PR)', '46': 'Pato Branco (PR)',
    '47': 'Joinville e Blumenau (SC)', '48': 'Florianópolis (SC)', '49': 'Chapecó (SC)',
    '51': 'Porto Alegre (RS)', '53': 'Pelotas (RS)', '54': 'Caxias do Sul (RS)', '55': 'Santa Maria (RS)',
    '61': 'Brasília (DF)', '62': 'Goiânia (GO)', '63': 'Palmas (TO)', '64': 'Rio Verde (GO)',
    '65': 'Cuiabá (MT)', '66': 'Rondonópolis (MT)', '67': 'Campo Grande (MS)', '68': 'Rio Branco (AC)', '69': 'Porto Velho (RO)',
    '71': 'Salvador (BA)', '73': 'Ilhéus e Itabuna (BA)', '74': 'Juazeiro (BA)', '75': 'Feira de Santana (BA)', '77': 'Vitória da Conquista (BA)', '79': 'Aracaju (SE)',
    '81': 'Recife (PE)', '82': 'Maceió (AL)', '83': 'João Pessoa (PB)', '84': 'Natal (RN)', '85': 'Fortaleza (CE)',
    '86': 'Teresina (PI)', '87': 'Petrolina (PE)', '88': 'Juazeiro do Norte (CE)', '89': 'Picos (PI)',
    '91': 'Belém (PA)', '92': 'Manaus (AM)', '93': 'Santarém (PA)', '94': 'Marabá (PA)', '95': 'Boa Vista (RR)',
    '96': 'Macapá (AP)', '97': 'Interior do Amazonas (AM)', '98': 'São Luís (MA)', '99': 'Imperatriz (MA)',
  };
  const utcOffsetHours = ddd === '68' ? -5 : (['65', '66', '67', '69', '92', '95', '97'].includes(ddd) ? -4 : -3);
  const localNow = new Date(Date.now() + utcOffsetHours * 3600 * 1000);
  const hour = localNow.getUTCHours();
  const min = localNow.getUTCMinutes();
  const dow = localNow.getUTCDay();
  const weekdays = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const weekday = weekdays[dow] || 'hoje';
  const localTime = `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  const greeting = hour >= 5 && hour < 12 ? 'Bom dia' : (hour >= 12 && hour < 18 ? 'Boa tarde' : 'Boa noite');
  const cleanName = String(userName || '').trim();
  const isRawPhone = !cleanName || /^\+?\d[\d\s()-]{6,}$/.test(cleanName);
  const who = isRawPhone ? '' : `, ${cleanName}`;
  const region = dddRegions[ddd] || (ddd ? `DDD ${ddd}` : 'sua região');

  const dayHints: Record<number, string> = {
    0: 'Aproveite este domingo para recarregar as energias com leveza e tranquilidade.',
    1: 'Que esta segunda-feira traga foco, clareza e um ótimo começo de semana para você.',
    2: 'Que esta terça-feira renda boas conquistas e decisões tranquilas.',
    3: 'Meio da semana chegando com força — siga firme nos seus objetivos de hoje.',
    4: 'Que esta quinta-feira seja produtiva e abra caminho para fechar a semana com chave de ouro.',
    5: 'Sexta-feira no ar! Que o seu dia seja leve e gratificante.',
    6: 'Um excelente sábado para descansar, cuidar de você e aproveitar bons momentos.',
  };
  const periodHint = hour >= 5 && hour < 12
    ? 'Lembre-se de começar o dia no seu ritmo, com água por perto e uma boa energia.'
    : (hour >= 12 && hour < 18
      ? 'Faça uma breve pausa, respire fundo e siga com confiança no restante da sua tarde.'
      : 'Reserve um momento para desacelerar e valorizar tudo o que você realizou hoje.');
  const locLine = ddd ? ` (${region} · ${localTime})` : ` (${localTime})`;
  const text = `${greeting}${who}! Passando nesta ${weekday}${locLine} para deixar um lembrete positivo: ${dayHints[dow] || ''} ${periodHint} Conte comigo sempre que precisar por aqui!`;
  return { text, ddd, region, localTime, weekday };
}

function newChatReportEntry(
  chatType: 'direct' | 'group',
  chatId: string,
  label: string,
  opts?: {
    allowed?: boolean;
    is_active?: boolean;
    access_status?: string;
    number_id?: string | null;
    cooldown_until?: string | null;
    linked_oauth_email?: string;
    portal_email?: string;
    contact_name?: string;
    department?: string;
    phone_e164?: string;
    total_messages?: number;
    last_message_at?: string | null;
  },
) {
  return {
    key: reportChatKey(chatType, chatId),
    chat_type: chatType,
    chat_id: chatId,
    phone_e164: opts?.phone_e164 || chatId,
    label: label || chatId,
    allowed: opts?.allowed !== false,
    is_active: opts?.is_active !== false,
    access_status: opts?.access_status || (opts?.allowed === false ? 'unauthorized' : (opts?.is_active === false ? 'blocked' : 'allowed')),
    number_id: opts?.number_id || null,
    cooldown_until: opts?.cooldown_until || null,
    linked_oauth_email: opts?.linked_oauth_email || '',
    portal_email: opts?.portal_email || '',
    contact_name: opts?.contact_name || '',
    department: opts?.department || '',
    total_messages: Number(opts?.total_messages || 0),
    received_count: 0,
    sent_count: 0,
    replied_count: 0,
    closed_count: 0,
    audio_count: 0,
    text_count: 0,
    error_count: 0,
    ignored_count: 0,
    session_count: 0,
    active_sessions: 0,
    last_message_at: opts?.last_message_at || null,
    last_sent_at: null as string | null,
    sessions: [] as any[],
  };
}

function buildChatReport(cfg: any, nums: any[], sessions: any[], aggMsgs: any[]) {
  const contacts = new Map<string, any>();
  const directIndex = new Map<string, any>();

  for (const n of nums || []) {
    const d = digitsOnly(n.phone_e164);
    if (!d) continue;
    const rawStatus = String(n.access_status || '').trim().toLowerCase();
    const accessStatus = rawStatus === 'banned' ? 'banned' : (rawStatus === 'blocked' || n.is_active === false ? 'blocked' : 'allowed');
    const entry = newChatReportEntry('direct', d, String(n.label || '').trim() || String(n.phone_e164 || d), {
      allowed: true,
      is_active: accessStatus === 'allowed' && n.is_active !== false,
      access_status: accessStatus,
      number_id: n.id || null,
      cooldown_until: n.cooldown_until || null,
      linked_oauth_email: String(n.linked_oauth_email || '').trim(),
      portal_email: String(n.portal_email || '').trim(),
      contact_name: String(n.contact_name || '').trim(),
      department: String(n.department || '').trim(),
      phone_e164: String(n.phone_e164 || d),
      total_messages: Number(n.message_count || 0),
      last_message_at: n.last_message_at || null,
    });
    contacts.set(entry.key, entry);
    for (const v of phoneVariants(d)) directIndex.set(v, entry);
    directIndex.set(d, entry);
  }

  const groupEnabled = cfg?.group_enabled !== false;

  for (const s of sessions || []) {
    const isGroup = String(s.chat_type || '') === 'group';
    let entry: any = null;
    if (isGroup) {
      const gid = String(s.phone_e164 || '').trim();
      if (!gid) continue;
      const key = reportChatKey('group', gid);
      entry = contacts.get(key);
      if (!entry) {
        const label = String(s.chat_name || '').trim() || String(s.title || '').trim() || `Grupo ${gid}`;
        entry = newChatReportEntry('group', gid, label, {
          allowed: groupEnabled,
          is_active: groupEnabled,
          phone_e164: gid,
        });
        contacts.set(key, entry);
      } else if (s.chat_name && (!entry.label || entry.label.startsWith('Grupo '))) {
        entry.label = String(s.chat_name).trim();
      }
    } else {
      const d = digitsOnly(s.phone_e164);
      if (!d) continue;
      entry = directIndex.get(d) || contacts.get(reportChatKey('direct', d));
      if (!entry) {
        entry = newChatReportEntry('direct', d, String(s.chat_name || '').trim() || d, {
          allowed: false,
          is_active: false,
          phone_e164: d,
        });
        contacts.set(entry.key, entry);
        for (const v of phoneVariants(d)) directIndex.set(v, entry);
      }
    }
    entry.sessions.push({
      id: s.id,
      status: s.status || 'closed',
      title: s.title || '',
      message_count: Number(s.message_count || 0),
      started_at: s.started_at || null,
      last_message_at: s.last_message_at || null,
      closed_at: s.closed_at || null,
      closed_by: s.closed_by || '',
      reply_mode_pref: s.reply_mode_pref || '',
      created_at: s.created_at || null,
    });
    entry.session_count++;
    if (s.status === 'active') entry.active_sessions++;
    const stamp = s.last_message_at || s.created_at || s.started_at;
    if (stamp && (!entry.last_message_at || String(stamp) > String(entry.last_message_at))) {
      entry.last_message_at = stamp;
    }
  }

  for (const m of aggMsgs || []) {
    const isGroup = String(m.chat_type || '') === 'group' || !!String(m.group_id || '').trim();
    let entry: any = null;
    if (isGroup) {
      const gid = String(m.group_id || m.chat_id || m.from_phone || '').trim();
      if (!gid) continue;
      const key = reportChatKey('group', gid);
      entry = contacts.get(key);
      if (!entry) {
        entry = newChatReportEntry('group', gid, `Grupo ${gid}`, {
          allowed: groupEnabled,
          is_active: groupEnabled,
          phone_e164: gid,
        });
        contacts.set(key, entry);
      }
    } else {
      const d = digitsOnly(m.chat_id || m.from_phone);
      if (!d) continue;
      entry = directIndex.get(d) || contacts.get(reportChatKey('direct', d));
      if (!entry) {
        entry = newChatReportEntry('direct', d, String(m.sender_name || '').trim() || d, {
          allowed: false,
          is_active: false,
          phone_e164: d,
        });
        contacts.set(entry.key, entry);
        for (const v of phoneVariants(d)) directIndex.set(v, entry);
      }
    }
    entry.received_count++;
    const st = String(m.status || '');
    const sentOk = st === 'replied' || st === 'session_closed';
    if (sentOk) {
      entry.sent_count++;
      if (st === 'replied') entry.replied_count++;
      if (st === 'session_closed') entry.closed_count++;
      if (String(m.reply_mode || '') === 'audio') entry.audio_count++;
      else entry.text_count++;
      if (m.created_at && (!entry.last_sent_at || String(m.created_at) > String(entry.last_sent_at))) {
        entry.last_sent_at = m.created_at;
      }
    }
    if (st === 'error') entry.error_count++;
    if (st.startsWith('ignored') || st === 'registered_unauthorized') entry.ignored_count++;
    if (m.created_at && (!entry.last_message_at || String(m.created_at) > String(entry.last_message_at))) {
      entry.last_message_at = m.created_at;
    }
  }

  const out = Array.from(contacts.values()).map((c: any) => {
    c.total_messages = Math.max(Number(c.total_messages || 0), Number(c.received_count || 0));
    c.sessions.sort((a: any, b: any) =>
      String(b.created_at || b.started_at || '').localeCompare(String(a.created_at || a.started_at || ''))
    );
    return c;
  });
  out.sort((a: any, b: any) => {
    const ta = String(a.last_message_at || '');
    const tb = String(b.last_message_at || '');
    if (ta !== tb) return tb.localeCompare(ta);
    return String(a.label || '').localeCompare(String(b.label || ''));
  });
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);

  // Disparo automatico do pg_cron (datas comemorativas em audio) autenticado por x-cron-token interno
  const cronTok = String(req.headers.get('x-cron-token') || '').trim();
  if (cronTok) {
    let cbody: Record<string, any> = {};
    try { cbody = await req.json(); } catch (_) { return json({ ok: false, error: 'JSON invalido' }, 400); }
    const { data: tokRow } = await db
      .from('system_cron_tokens')
      .select('token')
      .eq('name', 'wa_holiday_audio')
      .maybeSingle();
    if (!tokRow?.token || tokRow.token !== cronTok) {
      return json({ ok: false, error: 'cron token invalido' }, 401);
    }
    const cact = String(cbody.action || 'cron_holiday_audio_check').trim();
    if (cact === 'cron_holiday_audio_check') {
      const res = await runHolidayAudioBroadcast({
        triggerSource: String(cbody.trigger_source || 'pg_cron'),
        forceHolidayKey: cbody.force_holiday_key ? String(cbody.force_holiday_key) : undefined,
        forceYear: cbody.force_year ? Number(cbody.force_year) : undefined,
        ownerEmailFilter: cbody.owner_email ? String(cbody.owner_email) : undefined,
        phoneFilter: cbody.phone ? String(cbody.phone) : undefined,
        dryRun: cbody.dry_run === true,
      });
      return json(res, 200);
    }
    return json({ ok: false, error: `acao cron desconhecida: ${cact}` }, 400);
  }

  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = auth.device.id;

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  const cid = cleanClientId(body.client_id || req.headers.get('x-client-id'));
  const drv = await getDriveAuth(deviceId, cid);
  const ownerEmail = String(drv?.conn?.account_email || '').trim().toLowerCase();
  if (!drv || !ownerEmail) {
    return json({ ok: false, error: 'Conecte sua conta Google Drive primeiro para configurar seu WhatsApp.' }, 403);
  }

  const action = String(body.action || 'get').trim().toLowerCase();

  try {
    if (action === 'get' || action === 'list_logs') {
      const restored = await restoreFromDriveIfMissing(deviceId, ownerEmail, cid, drv);
      const st = await loadState(deviceId, ownerEmail);
      // Atualiza drive_client_id para manter o webhook apontando para a sessao Drive ativa do usuario
      if (st.rawConfig && st.rawConfig.drive_client_id !== cid) {
        await db
          .from('whatsapp_config')
          .update({ drive_client_id: cid })
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail);
      }
      return json({
        ok: true,
        owner_email: ownerEmail,
        restored_from_drive: restored,
        config: st.config,
        allowed_numbers: st.allowed_numbers,
        sessions: st.sessions,
        group_links: st.group_links,
        recent_messages: st.recent_messages,
      });
    }

    if (action === 'save_config') {
      const { data: existing } = await db
        .from('whatsapp_config')
        .select('*')
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();

      const phoneNumberId = String(body.phone_number_id ?? existing?.phone_number_id ?? '')
        .trim()
        .replace(/[^0-9]/g, '')
        .slice(0, 32);

      // Impede que outro usuario vincule um Phone Number ID ja pertencente a outra conta
      if (phoneNumberId) {
        const { data: conflict } = await db
          .from('whatsapp_config')
          .select('owner_email')
          .eq('phone_number_id', phoneNumberId)
          .maybeSingle();
        if (conflict && String(conflict.owner_email || '').toLowerCase() !== ownerEmail) {
          return json({ ok: false, error: 'Este Phone Number ID ja esta conectado em outra conta.' }, 409);
        }
      }

      const displayPhone = String(body.display_phone ?? existing?.display_phone ?? '').trim().slice(0, 32);
      const wabaId = String(body.waba_id ?? existing?.waba_id ?? '').trim().replace(/[^0-9]/g, '').slice(0, 32);
      const enabled = body.enabled !== undefined ? !!body.enabled : !!existing?.enabled;
      const requireTrigger =
        body.require_trigger !== undefined ? !!body.require_trigger : (existing ? !!existing.require_trigger : true);
      const triggers = body.triggers !== undefined ? cleanTriggers(body.triggers) : cleanTriggers(existing?.triggers);
      const replyModel = String(body.reply_model ?? existing?.reply_model ?? '').trim().slice(0, 120);
      const systemPrompt = String(body.system_prompt ?? existing?.system_prompt ?? '').trim().slice(0, 2000);
      const graphVersion = cleanGraphVersion(body.graph_version ?? existing?.graph_version ?? 'v21.0');
      const replyMode = cleanReplyMode(body.reply_mode ?? existing?.reply_mode);
      const replyVoice = cleanVoice(body.reply_voice ?? existing?.reply_voice);
      const groupEnabled = body.group_enabled !== undefined ? !!body.group_enabled : (existing ? existing.group_enabled !== false : true);
      const groupMention = cleanGroupMention(body.group_mention ?? existing?.group_mention);

      let verifyToken = String(existing?.verify_token || '').trim();
      if (!verifyToken || body.rotate_verify_token === true) {
        verifyToken = `cqb_wa_${randomToken(16)}`;
      }

      let accessTokenEnc = String(existing?.access_token_enc || '');
      let accessTokenHint = String(existing?.access_token_hint || '');
      const newToken = String(body.access_token || '').trim();
      if (newToken) {
        accessTokenEnc = await encryptWhatsappSecret(newToken);
        accessTokenHint = maskSecret(newToken);
      } else if (body.clear_access_token === true) {
        accessTokenEnc = '';
        accessTokenHint = '';
      }

      let appSecretEnc = String(existing?.app_secret_enc || '');
      let appSecretHint = String(existing?.app_secret_hint || '');
      const newSecret = String(body.app_secret || '').trim();
      if (newSecret) {
        appSecretEnc = await encryptWhatsappSecret(newSecret);
        appSecretHint = maskSecret(newSecret);
      } else if (body.clear_app_secret === true) {
        appSecretEnc = '';
        appSecretHint = '';
      }

      const row = {
        device_id: deviceId,
        owner_email: ownerEmail,
        drive_client_id: cid,
        enabled,
        phone_number_id: phoneNumberId,
        display_phone: displayPhone,
        waba_id: wabaId,
        access_token_enc: accessTokenEnc,
        access_token_hint: accessTokenHint,
        app_secret_enc: appSecretEnc,
        app_secret_hint: appSecretHint,
        verify_token: verifyToken,
        require_trigger: requireTrigger,
        triggers,
        reply_model: replyModel,
        system_prompt: systemPrompt,
        graph_version: graphVersion,
        reply_mode: replyMode,
        reply_voice: replyVoice,
        group_enabled: groupEnabled,
        group_mention: groupMention,
        allow_agent_profile_image: body.allow_agent_profile_image !== undefined ? !!body.allow_agent_profile_image : (existing?.allow_agent_profile_image !== false),
        allow_group_join_links: body.allow_group_join_links !== undefined ? !!body.allow_group_join_links : (existing?.allow_group_join_links !== false),
      };

      let { error } = await db.from('whatsapp_config').upsert(row, { onConflict: 'device_id,owner_email' });
      if (error && /(allow_agent_profile_image|allow_group_join_links)/i.test(String(error.message || ''))) {
        const rowFallback = { ...row } as any;
        delete rowFallback.allow_agent_profile_image;
        delete rowFallback.allow_group_join_links;
        const retry = await db.from('whatsapp_config').upsert(rowFallback, { onConflict: 'device_id,owner_email' });
        error = retry.error;
      }
      if (error) return json({ ok: false, error: `Falha ao salvar configuracao: ${error.message}` }, 500);

      const stAfter = await loadState(deviceId, ownerEmail);
      const driveRes = await persistUserWhatsappToDrive(drv, ownerEmail, row, stAfter.allowed_numbers);
      if (driveRes.saved && driveRes.fileId) {
        await db
          .from('whatsapp_config')
          .update({ drive_file_id: driveRes.fileId })
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail);
        stAfter.config.drive_file_id = driveRes.fileId;
      }

      await log(deviceId, 'info', 'whatsapp usuario salvo', {
        owner: ownerEmail,
        enabled,
        require_trigger: requireTrigger,
        drive_saved: driveRes.saved,
      });

      return json({
        ok: true,
        owner_email: ownerEmail,
        drive_saved: driveRes.saved,
        drive_error: driveRes.error || '',
        message: driveRes.saved
          ? 'Configuracao salva no seu Google Drive (CanalQb_AI/config/config_whatsapp.json).'
          : `Configuracao salva no servidor (aviso Drive: ${driveRes.error || 'pasta indisponivel'}).`,
        config: stAfter.config,
        allowed_numbers: stAfter.allowed_numbers,
        sessions: stAfter.sessions,
        recent_messages: stAfter.recent_messages,
      });
    }

    if (action === 'disconnect') {
      const emptyRow = {
        device_id: deviceId,
        owner_email: ownerEmail,
        drive_client_id: cid,
        enabled: false,
        phone_number_id: '',
        display_phone: '',
        waba_id: '',
        access_token_enc: '',
        access_token_hint: '',
        app_secret_enc: '',
        app_secret_hint: '',
        verify_token: '',
        require_trigger: true,
        triggers: ['Agente', 'CanalQb'],
        reply_model: '',
        system_prompt: '',
        graph_version: 'v21.0',
        reply_mode: 'auto',
        reply_voice: DEFAULT_VOICE,
        group_enabled: true,
        group_mention: 'canalqb_esp32',
      };
      await db.from('whatsapp_config').upsert(emptyRow, { onConflict: 'device_id,owner_email' });
      const stAfter = await loadState(deviceId, ownerEmail);
      const driveRes = await persistUserWhatsappToDrive(drv, ownerEmail, emptyRow, stAfter.allowed_numbers);
      await log(deviceId, 'info', 'whatsapp desconectado pelo usuario', { owner: ownerEmail, drive_saved: driveRes.saved });
      return json({
        ok: true,
        owner_email: ownerEmail,
        drive_saved: driveRes.saved,
        message: 'WhatsApp desconectado desta conta.',
        config: stAfter.config,
        allowed_numbers: stAfter.allowed_numbers,
        sessions: stAfter.sessions,
        recent_messages: stAfter.recent_messages,
      });
    }

    if (action === 'add_number') {
      const phone = normalizePhone(body.phone_e164 || body.phone);
      if (!phone) return json({ ok: false, error: 'Informe um numero valido com DDI + DDD (ex.: 5511999999999)' }, 400);
      const label = String(body.label || '').trim().slice(0, 60);
      const isActive = body.is_active !== false;
      const variants = Array.from(new Set([phone, ...phoneVariants(phone), `+${phone}`].filter(Boolean)));
      const { data: dup } = await db
        .from('whatsapp_allowed_numbers')
        .select('id, phone_e164, label')
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .in('phone_e164', variants)
        .maybeSingle();
      if (dup?.id) {
        const who = String(dup.label || dup.phone_e164 || phone).trim();
        return json({
          ok: false,
          duplicate: true,
          existing_id: dup.id,
          existing_phone: dup.phone_e164,
          error: `Este numero ja esta cadastrado (${who} - ${dup.phone_e164}). Numeros repetidos nao sao permitidos.`,
        }, 409);
      }
      const { error } = await db.from('whatsapp_allowed_numbers').insert({
        device_id: deviceId,
        owner_email: ownerEmail,
        phone_e164: phone,
        label,
        is_active: isActive,
        drive_client_id: cid,
      });
      if (error) {
        const low = String(error.message || '').toLowerCase();
        if (low.includes('duplicate') || low.includes('unique')) {
          return json({ ok: false, duplicate: true, error: 'Este numero ja esta cadastrado. Numeros repetidos nao sao permitidos.' }, 409);
        }
        return json({ ok: false, error: `Falha ao salvar numero: ${error.message}` }, 500);
      }

      const st = await loadState(deviceId, ownerEmail);
      const driveRes = st.rawConfig
        ? await persistUserWhatsappToDrive(drv, ownerEmail, st.rawConfig, st.allowed_numbers)
        : { saved: false, fileId: '' };

      return json({
        ok: true,
        owner_email: ownerEmail,
        drive_saved: driveRes.saved,
        message: `Numero ${phone} autorizado na sua conta.`,
        config: st.config,
        allowed_numbers: st.allowed_numbers,
        sessions: st.sessions,
        group_links: st.group_links,
        recent_messages: st.recent_messages,
      });
    }

    if (action === 'update_number') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'id obrigatorio' }, 400);
      const { data: cur } = await db
        .from('whatsapp_allowed_numbers')
        .select('id, phone_e164, label, is_active')
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();
      if (!cur) return json({ ok: false, error: 'numero nao encontrado' }, 404);
      const phone = normalizePhone(body.phone_e164 || body.phone || cur.phone_e164);
      if (!phone) return json({ ok: false, error: 'Informe um numero valido com DDI + DDD (ex.: 5511999999999)' }, 400);
      const label = body.label !== undefined ? String(body.label || '').trim().slice(0, 60) : String(cur.label || '');
      const variants = Array.from(new Set([phone, ...phoneVariants(phone), `+${phone}`].filter(Boolean)));
      const { data: conflict } = await db
        .from('whatsapp_allowed_numbers')
        .select('id, phone_e164, label')
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .in('phone_e164', variants)
        .neq('id', id)
        .maybeSingle();
      if (conflict) {
        const who = String(conflict.label || conflict.phone_e164 || phone).trim();
        return json({
          ok: false,
          duplicate: true,
          error: `Este numero ja esta cadastrado em outro contato (${who} - ${conflict.phone_e164}). Numeros repetidos nao sao permitidos.`,
        }, 409);
      }
      const { error } = await db
        .from('whatsapp_allowed_numbers')
        .update({ phone_e164: phone, label, drive_client_id: cid })
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail);
      if (error) return json({ ok: false, error: `Falha ao atualizar numero: ${error.message}` }, 500);
      if (phone !== cur.phone_e164) {
        await db
          .from('whatsapp_messages')
          .update({ from_phone: phone })
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .eq('from_phone', cur.phone_e164);
      }
      const st = await loadState(deviceId, ownerEmail);
      const driveRes = st.rawConfig
        ? await persistUserWhatsappToDrive(drv, ownerEmail, st.rawConfig, st.allowed_numbers)
        : { saved: false, fileId: '' };
      await log(deviceId, 'info', 'whatsapp numero atualizado', {
        owner: ownerEmail,
        id,
        phone_changed: phone !== cur.phone_e164,
        label_changed: label !== String(cur.label || ''),
        drive_saved: driveRes.saved,
      });
      return json({
        ok: true,
        owner_email: ownerEmail,
        drive_saved: driveRes.saved,
        message: 'Numero autorizado atualizado.',
        config: st.config,
        allowed_numbers: st.allowed_numbers,
        sessions: st.sessions,
        group_links: st.group_links,
        recent_messages: st.recent_messages,
      });
    }

    if (action === 'toggle_number') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'id obrigatorio' }, 400);
      const { data: cur } = await db
        .from('whatsapp_allowed_numbers')
        .select('id, is_active')
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();
      if (!cur) return json({ ok: false, error: 'numero nao encontrado' }, 404);
      const next = body.is_active !== undefined ? !!body.is_active : !cur.is_active;
      await db
        .from('whatsapp_allowed_numbers')
        .update({ is_active: next })
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail);
      const st = await loadState(deviceId, ownerEmail);
      if (st.rawConfig) await persistUserWhatsappToDrive(drv, ownerEmail, st.rawConfig, st.allowed_numbers);
      return json({
        ok: true,
        owner_email: ownerEmail,
        config: st.config,
        allowed_numbers: st.allowed_numbers,
        sessions: st.sessions,
        group_links: st.group_links,
        recent_messages: st.recent_messages,
      });
    }

    if (action === 'delete_number' || action === 'delete_contact') {
      const id = String(body.id || '').trim();
      const rawId = String(body.chat_id || body.phone_e164 || String(body.key || '').replace(/^(direct|group):/, '') || '').trim();
      const clearMsgs = body.clear_messages === true;
      let removedPhone = '';
      if (id) {
        const { data: found } = await db
          .from('whatsapp_allowed_numbers')
          .select('id, phone_e164')
          .eq('id', id)
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .maybeSingle();
        removedPhone = String(found?.phone_e164 || '');
        await db
          .from('whatsapp_allowed_numbers')
          .delete()
          .eq('id', id)
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail);
      } else if (rawId) {
        const d = normalizePhone(rawId) || digitsOnly(rawId);
        removedPhone = d;
        const variants = Array.from(new Set([rawId, d, ...(d ? [`+${d}`, ...phoneVariants(d)] : [])].filter(Boolean)));
        if (variants.length) {
          await db
            .from('whatsapp_allowed_numbers')
            .delete()
            .eq('device_id', deviceId)
            .eq('owner_email', ownerEmail)
            .in('phone_e164', variants);
        }
      } else {
        return json({ ok: false, error: 'id ou telefone obrigatorio para apagar contato' }, 400);
      }
      if (clearMsgs && removedPhone) {
        const variants = Array.from(new Set([removedPhone, `+${removedPhone}`, ...phoneVariants(removedPhone)].filter(Boolean)));
        await db.from('whatsapp_messages').delete().eq('device_id', deviceId).eq('owner_email', ownerEmail).in('from_phone', variants);
        await db.from('whatsapp_messages').delete().eq('device_id', deviceId).eq('owner_email', ownerEmail).in('chat_id', variants);
        await db.from('whatsapp_sessions').delete().eq('device_id', deviceId).eq('owner_email', ownerEmail).in('phone_e164', variants);
      }
      const st = await loadState(deviceId, ownerEmail);
      if (st.rawConfig) await persistUserWhatsappToDrive(drv, ownerEmail, st.rawConfig, st.allowed_numbers);
      await log(deviceId, 'info', 'whatsapp contato apagado', { owner: ownerEmail, id: id || removedPhone, clear_messages: clearMsgs });
      return json({
        ok: true,
        owner_email: ownerEmail,
        message: clearMsgs
          ? 'Contato e todas as mensagens dele foram apagados.'
          : 'Contato apagado da sua lista autorizada.',
        config: st.config,
        allowed_numbers: st.allowed_numbers,
        sessions: st.sessions,
        group_links: st.group_links,
        recent_messages: st.recent_messages,
      });
    }

    if (action === 'delete_message') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'id obrigatorio' }, 400);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        return json({ ok: false, error: 'id invalido' }, 400);
      }
      const { error } = await db
        .from('whatsapp_messages')
        .delete()
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail);
      if (error) return json({ ok: false, error: `Falha ao excluir mensagem: ${error.message}` }, 500);
      const st = await loadState(deviceId, ownerEmail);
      await log(deviceId, 'info', 'whatsapp mensagem de auditoria excluida', { owner: ownerEmail, id });
      return json({
        ok: true,
        owner_email: ownerEmail,
        message: 'Mensagem excluida do historico de auditoria.',
        config: st.config,
        allowed_numbers: st.allowed_numbers,
        sessions: st.sessions,
        group_links: st.group_links,
        recent_messages: st.recent_messages,
      });
    }

    if (action === 'close_session') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'id obrigatorio' }, 400);
      const { data: sess } = await db
        .from('whatsapp_sessions')
        .select('id, status')
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();
      if (!sess) return json({ ok: false, error: 'sessao nao encontrada' }, 404);
      if (sess.status === 'active') {
        await db
          .from('whatsapp_sessions')
          .update({ status: 'closed', closed_at: new Date().toISOString(), closed_by: 'user' })
          .eq('id', id);
      }
      const st = await loadState(deviceId, ownerEmail);
      return json({
        ok: true,
        owner_email: ownerEmail,
        message: 'Sessao encerrada.',
        config: st.config,
        allowed_numbers: st.allowed_numbers,
        sessions: st.sessions,
        group_links: st.group_links,
        recent_messages: st.recent_messages,
      });
    }

    if (action === 'delete_session') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'id obrigatorio' }, 400);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        return json({ ok: false, error: 'id invalido' }, 400);
      }
      await db
        .from('whatsapp_messages')
        .delete()
        .eq('session_id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail);
      const { error } = await db
        .from('whatsapp_sessions')
        .delete()
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail);
      if (error) return json({ ok: false, error: `Falha ao excluir sessao: ${error.message}` }, 500);
      const st = await loadState(deviceId, ownerEmail);
      await log(deviceId, 'info', 'whatsapp sessao excluida', { owner: ownerEmail, id });
      return json({
        ok: true,
        owner_email: ownerEmail,
        message: 'Conversa excluida.',
        config: st.config,
        allowed_numbers: st.allowed_numbers,
        sessions: st.sessions,
        group_links: st.group_links,
        recent_messages: st.recent_messages,
      });
    }

    if (action === 'clear_chat_messages' || action === 'delete_chat') {
      // Apagar todas as mensagens de um contato NUNCA apaga o contato (acao separada: delete_contact / delete_number).
      const rawKey = String(body.key || '').trim();
      const isGroup = String(body.chat_type || '') === 'group' || rawKey.startsWith('group:');
      const rawId = String(body.chat_id || body.phone_e164 || rawKey.replace(/^(direct|group):/, '') || '').trim();
      if (!rawId) return json({ ok: false, error: 'identificador obrigatorio' }, 400);
      if (isGroup) {
        await db
          .from('whatsapp_messages')
          .delete()
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .or(`group_id.eq.${rawId},chat_id.eq.${rawId},from_phone.eq.${rawId}`);
        await db
          .from('whatsapp_sessions')
          .delete()
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .eq('chat_type', 'group')
          .eq('phone_e164', rawId);
      } else {
        const d = normalizePhone(rawId) || digitsOnly(rawId);
        const variants = Array.from(new Set([rawId, d, ...(d ? [`+${d}`, ...phoneVariants(d)] : [])].filter(Boolean)));
        if (variants.length) {
          await db
            .from('whatsapp_messages')
            .delete()
            .eq('device_id', deviceId)
            .eq('owner_email', ownerEmail)
            .in('from_phone', variants);
          await db
            .from('whatsapp_messages')
            .delete()
            .eq('device_id', deviceId)
            .eq('owner_email', ownerEmail)
            .in('chat_id', variants);
          await db
            .from('whatsapp_sessions')
            .delete()
            .eq('device_id', deviceId)
            .eq('owner_email', ownerEmail)
            .in('phone_e164', variants);
          await db
            .from('whatsapp_allowed_numbers')
            .update({ message_count: 0 })
            .eq('device_id', deviceId)
            .eq('owner_email', ownerEmail)
            .in('phone_e164', variants)
            .then(() => {}, () => {});
        }
      }
      const st = await loadState(deviceId, ownerEmail);
      await log(deviceId, 'info', 'whatsapp mensagens do contato apagadas', { owner: ownerEmail, key: rawKey || rawId, isGroup });
      return json({
        ok: true,
        owner_email: ownerEmail,
        message: isGroup
          ? 'Todas as mensagens do grupo foram apagadas.'
          : 'Todas as mensagens deste contato foram apagadas (contato mantido na lista).',
        config: st.config,
        allowed_numbers: st.allowed_numbers,
        sessions: st.sessions,
        group_links: st.group_links,
        recent_messages: st.recent_messages,
      });
    }

    if (action === 'report') {
      await restoreFromDriveIfMissing(deviceId, ownerEmail, cid, drv);
      const [{ data: cfg }, { data: nums }, { data: sessions }, { data: aggMsgs }, { data: recentMsgs }] = await Promise.all([
        db.from('whatsapp_config').select('*').eq('device_id', deviceId).eq('owner_email', ownerEmail).maybeSingle(),
        db
          .from('whatsapp_allowed_numbers')
          .select('*')
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .order('created_at', { ascending: true }),
        db
          .from('whatsapp_sessions')
          .select('id, phone_e164, chat_type, chat_name, status, title, reply_mode_pref, message_count, started_at, last_message_at, closed_at, closed_by, created_at')
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .order('created_at', { ascending: false })
          .limit(150),
        db
          .from('whatsapp_messages')
          .select('from_phone, status, session_id, chat_type, group_id, chat_id, sender_name, reply_mode, created_at')
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .order('created_at', { ascending: false })
          .limit(1000),
        db
          .from('whatsapp_messages')
          .select('id, from_phone, body, reply, status, model, error, session_id, chat_type, group_id, chat_id, sender_name, reply_mode, audio_file_id, audio_transcript, media_file_id, media_type, media_mime, created_at')
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);
      if (cfg && cfg.drive_client_id !== cid) {
        await db
          .from('whatsapp_config')
          .update({ drive_client_id: cid })
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail);
      }
      const chatReport = buildChatReport(cfg, nums || [], sessions || [], aggMsgs || []);
      return json({
        ok: true,
        owner_email: ownerEmail,
        generated_at: new Date().toISOString(),
        config: sanitizeConfig(cfg, ownerEmail),
        allowed_numbers: nums || [],
        chat_report: chatReport,
        recent_messages: (recentMsgs || []).map((m: any) => ({
          id: m.id,
          from_phone: m.from_phone,
          body: String(m.body || '').slice(0, 180),
          reply: String(m.reply || '').slice(0, 180),
          status: m.status,
          model: m.model || '',
          error: m.error || '',
          session_id: m.session_id || null,
          chat_type: m.chat_type || 'direct',
          group_id: m.group_id || '',
          chat_id: m.chat_id || '',
          sender_name: m.sender_name || '',
          reply_mode: m.reply_mode || 'text',
          audio_file_id: m.audio_file_id || '',
          audio_transcript: String(m.audio_transcript || '').slice(0, 180),
          media_file_id: m.media_file_id || '',
          media_type: m.media_type || '',
          media_mime: m.media_mime || '',
          created_at: m.created_at,
        })),
      });
    }

    if (action === 'session_messages') {
      const id = String(body.id || '').trim();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
        return json({ ok: false, error: 'id invalido' }, 400);
      }
      const { data: sess } = await db
        .from('whatsapp_sessions')
        .select('id, phone_e164, chat_type, chat_name, status, title, reply_mode_pref, message_count, started_at, last_message_at, closed_at, closed_by, created_at')
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();
      if (!sess) return json({ ok: false, error: 'sessao nao encontrada' }, 404);
      const { data: msgs } = await db
        .from('whatsapp_messages')
        .select('id, from_phone, body, reply, status, model, error, session_id, chat_type, group_id, chat_id, sender_name, reply_mode, audio_file_id, audio_transcript, media_file_id, media_type, media_mime, created_at')
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .eq('session_id', id)
        .order('created_at', { ascending: false })
        .limit(20);
      const messages = (msgs || []).slice().reverse().map((m: any) => ({
        id: m.id,
        from_phone: m.from_phone,
        body: String(m.body || '').slice(0, 300),
        reply: String(m.reply || '').slice(0, 500),
        status: m.status,
        model: m.model || '',
        error: String(m.error || '').slice(0, 300),
        session_id: m.session_id || null,
        chat_type: m.chat_type || 'direct',
        group_id: m.group_id || '',
        chat_id: m.chat_id || '',
        sender_name: m.sender_name || '',
        reply_mode: m.reply_mode || 'text',
        audio_file_id: m.audio_file_id || '',
        audio_transcript: String(m.audio_transcript || '').slice(0, 200),
        media_file_id: m.media_file_id || '',
        media_type: m.media_type || '',
        media_mime: m.media_mime || '',
        created_at: m.created_at,
      }));
      return json({ ok: true, owner_email: ownerEmail, session: sess, messages });
    }

    if (action === 'test_connection') {
      const { phoneId, token, ver } = await resolveUserTokenAndPhone(deviceId, ownerEmail);
      if (!phoneId) return json({ ok: false, error: 'Informe e salve o seu Phone Number ID primeiro.' }, 400);
      if (!token) return json({ ok: false, error: 'Informe e salve o seu Access Token da Meta primeiro.' }, 400);
      const res = await checkWhatsAppPhoneMeta(phoneId, token, ver);
      if (!res.ok) return json({ ok: false, status: res.status, error: res.error || 'Falha na Graph API' }, 502);
      if (res.data?.display_phone_number) {
        await db
          .from('whatsapp_config')
          .update({ display_phone: String(res.data.display_phone_number).slice(0, 32) })
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail);
        const st = await loadState(deviceId, ownerEmail);
        if (st.rawConfig) await persistUserWhatsappToDrive(drv, ownerEmail, st.rawConfig, st.allowed_numbers);
      }
      return json({
        ok: true,
        status: 200,
        display_phone_number: res.data?.display_phone_number || '',
        verified_name: res.data?.verified_name || '',
        quality_rating: res.data?.quality_rating || '',
        message: `Conexao Meta OK (${res.data?.verified_name || 'WhatsApp'} · ${res.data?.display_phone_number || phoneId})`,
      });
    }

    if (action === 'join_group_link') {
      const { cfg, phoneId, token, ver } = await resolveUserTokenAndPhone(deviceId, ownerEmail);
      if (cfg && cfg.allow_group_join_links === false) {
        return json({ ok: false, error: 'A entrada em grupos por link esta desativada em Configuracoes > WhatsApp.' }, 403);
      }
      const parsed = parseWhatsAppGroupInviteCode(String(body.invite_url || body.url || body.invite_code || ''));
      if (!parsed.code) {
        return json({ ok: false, error: 'Link de convite invalido. Use um link no formato https://chat.whatsapp.com/...' }, 400);
      }
      const label = String(body.label || '').trim().slice(0, 80);
      let joinRes: { ok: boolean; status: number; groupId?: string; error?: string } = {
        ok: false,
        status: 400,
        error: 'Configure Phone Number ID e Access Token do WhatsApp primeiro.',
      };
      if (phoneId && token) {
        joinRes = await joinWhatsAppGroupByInvite(phoneId, token, parsed.code, ver);
      }
      const nowIso = new Date().toISOString();
      try {
        await db.from('whatsapp_group_links').upsert(
          {
            device_id: deviceId,
            owner_email: ownerEmail,
            invite_url: parsed.url,
            invite_code: parsed.code,
            label: label || `Grupo ${parsed.code.slice(0, 8)}`,
            group_id: joinRes.ok ? String(joinRes.groupId || '') : '',
            status: joinRes.ok ? 'joined' : 'failed',
            last_error: joinRes.ok ? '' : String(joinRes.error || 'Falha na Meta API').slice(0, 320),
            joined_at: joinRes.ok ? nowIso : null,
            updated_at: nowIso,
          },
          { onConflict: 'device_id,owner_email,invite_code' },
        );
      } catch (_) { /* tabela opcional antes da migracao 0035 */ }
      const st = await loadState(deviceId, ownerEmail);
      await log(deviceId, joinRes.ok ? 'info' : 'warn', 'whatsapp tentativa entrada em grupo por link', {
        owner: ownerEmail,
        invite_code: parsed.code,
        ok: joinRes.ok,
        error: joinRes.error || '',
      });
      return json({
        ok: joinRes.ok,
        joined: joinRes.ok,
        group_id: joinRes.groupId || '',
        message: joinRes.ok
          ? `Entrada no grupo confirmada pela Meta (${joinRes.groupId || parsed.code}).`
          : `Link salvo, mas a Meta Cloud API recusou a entrada automatica: ${joinRes.error || 'Groups API nao habilitada para este numero.'}`,
        error: joinRes.ok ? undefined : (joinRes.error || 'Groups API nao habilitada'),
        group_links: st.group_links,
      }, 200);
    }

    if (action === 'delete_group_link') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'id obrigatorio' }, 400);
      await db
        .from('whatsapp_group_links')
        .delete()
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail);
      const st = await loadState(deviceId, ownerEmail);
      return json({
        ok: true,
        message: 'Link de grupo removido.',
        group_links: st.group_links,
      });
    }

    if (action === 'create_group') {
      const { phoneId, token, ver } = await resolveUserTokenAndPhone(deviceId, ownerEmail);
      const subject = String(body.subject || body.name || body.label || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 128);
      if (!subject) {
        return json({ ok: false, error: 'Informe o nome do grupo.' }, 400);
      }
      const description = String(body.description || '').trim().slice(0, 1024);
      const iconUrl = String(body.icon_url || '').trim().slice(0, 1000);
      const initialPhone = normalizePhone(String(body.initial_phone || '').trim());
      if (!initialPhone || initialPhone.length < 10) {
        return json({ ok: false, error: 'Selecione um telefone autorizado inicial para formar o grupo (minimo de 2 telefones: Agente + participante inicial).' }, 400);
      }
      const mode = body.join_approval_mode === 'approval_required' ? 'approval_required' : 'auto_approve';
      const agentOnlyAdmin = body.agent_only_admin !== false;
      const onlyAdminsSend = !!body.only_admins_send;
      const onlyAdminsEdit = body.only_admins_edit_info !== false;
      const rulesText = String(body.rules_text || '').trim().slice(0, 3000) || DEFAULT_GROUP_RULES;
      const allowedTopic = String(body.allowed_topic || '').trim().slice(0, 240) || DEFAULT_ALLOWED_TOPIC;
      const blockProfanity = body.block_profanity !== false;
      const blockPolitics = body.block_politics !== false;
      const blockReligion = body.block_religion !== false;
      const blockOffTopic = body.block_off_topic !== false;
      const maxStrikes = Math.min(10, Math.max(1, Number(body.max_strikes || 3) || 3));
      const maxMembers = Math.min(1024, Math.max(2, Number(body.max_members || 1024) || 1024));
      const extInvite = parseWhatsAppGroupInviteCode(String(body.external_invite_url || body.invite_url || '').trim());

      let metaGroupId = '';
      let inviteUrl = extInvite.url || '';
      let inviteCode = extInvite.code || '';
      let status = inviteUrl ? 'local_ready' : 'local_ready';
      let lastError = '';
      let metaOk = false;

      if (phoneId && token && !inviteUrl) {
        const createRes = await createWhatsAppOfficialGroup(phoneId, token, subject, description, mode, ver);
        if (createRes.ok) {
          metaOk = true;
          metaGroupId = createRes.groupId || '';
          const parsedInv = parseWhatsAppGroupInviteCode(createRes.inviteLink || '');
          inviteUrl = parsedInv.url || createRes.inviteLink || '';
          inviteCode = parsedInv.code || '';
          status = 'active_meta';
        } else {
          lastError = String(createRes.error || 'Meta recusou a criacao automatica.');
          status = /131215|not eligible/i.test(lastError) ? 'meta_ineligible' : 'local_ready';
        }
      }

      const slug = await generateUniqueGroupSlug(subject);
      const { data: created, error: insErr } = await db
        .from('whatsapp_groups')
        .insert({
          device_id: deviceId,
          owner_email: ownerEmail,
          parent_group_id: null,
          clone_index: 1,
          cloaked_slug: slug,
          name: subject,
          description,
          icon_url: iconUrl,
          initial_phone: initialPhone,
          meta_group_id: metaGroupId,
          invite_url: inviteUrl,
          invite_code: inviteCode,
          join_approval_mode: mode,
          agent_only_admin: agentOnlyAdmin,
          only_admins_send: onlyAdminsSend,
          only_admins_edit_info: onlyAdminsEdit,
          rules_text: rulesText,
          allowed_topic: allowedTopic,
          block_profanity: blockProfanity,
          block_politics: blockPolitics,
          block_religion: blockReligion,
          block_off_topic: blockOffTopic,
          max_strikes: maxStrikes,
          max_members: maxMembers,
          member_count: 2,
          is_full: false,
          status,
          last_error: lastError,
        })
        .select('*')
        .single();
      if (insErr || !created) {
        return json({ ok: false, error: insErr?.message || 'Falha ao salvar grupo no banco.' }, 500);
      }

      await db.from('whatsapp_group_members').upsert({
        group_id: created.id,
        phone_e164: initialPhone,
        display_name: String(body.initial_phone_label || 'Membro Inicial Autorizado').slice(0, 80),
        role: 'initial_member',
        status: 'invited',
        strikes: 0,
      }, { onConflict: 'group_id,phone_e164' });

      const urls = buildCloakedUrls(slug);
      let inviteSent = false;
      if (phoneId && token && body.send_initial_invite !== false) {
        const welcomeLines = [
          `Grupo criado e configurado: *${subject}*`,
          description ? `Descricao: ${description}` : '',
          `Link camuflado oficial (com clonagem automatica se lotar): ${urls.esp_url}`,
          `Link alternativo na nuvem: ${urls.cloud_url}`,
          inviteUrl ? `Link direto WhatsApp: ${inviteUrl}` : 'Nota: sua conta WABA retornou #131215 na Groups API da Meta; assim que a Meta liberar (ou ao colar um link chat.whatsapp.com no painel), o link camuflado acima ja redirecionara automaticamente.',
          '',
          rulesText,
        ].filter(Boolean).join('\n');
        const sendRes = await sendWhatsAppText(phoneId, token, initialPhone, welcomeLines, ver, 'individual').catch(() => ({ ok: false }));
        inviteSent = !!sendRes?.ok;
      }

      const st = await loadState(deviceId, ownerEmail);
      await log(deviceId, metaOk ? 'info' : 'warn', 'whatsapp grupo gerenciado criado', {
        owner: ownerEmail,
        subject,
        slug,
        initial_phone: initialPhone,
        meta_ok: metaOk,
        invite_sent: inviteSent,
        status,
      });
      return json({
        ok: true,
        meta_ok: metaOk,
        invite_sent: inviteSent,
        group: { ...created, cloaked_urls: urls },
        cloaked_urls: urls,
        warning: metaOk ? '' : (lastError ? `Grupo criado no painel com link camuflado e regras; aviso da Meta API: ${lastError}` : ''),
        message: metaOk
          ? `Grupo "${subject}" criado na Meta e link camuflado pronto (${urls.esp_url})!`
          : `Grupo "${subject}" salvo com link camuflado (${urls.esp_url})${inviteSent ? ` e convite enviado para ${initialPhone}` : ''}. A Meta ainda restringe Groups API neste numero (#131215), mas voce pode colar um link chat.whatsapp.com ou sincronizar assim que liberado.`,
        managed_groups: st.managed_groups,
        group_links: st.group_links,
      });
    }

    if (action === 'update_managed_group') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'id do grupo obrigatorio.' }, 400);
      const { data: existing } = await db
        .from('whatsapp_groups')
        .select('*')
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();
      if (!existing) return json({ ok: false, error: 'Grupo nao encontrado.' }, 404);
      const masterId = existing.parent_group_id || existing.id;

      const patch: Record<string, any> = { updated_at: new Date().toISOString() };
      if (body.name !== undefined || body.subject !== undefined) {
        const nm = String(body.name ?? body.subject ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 128);
        if (nm) patch.name = nm;
      }
      if (body.description !== undefined) patch.description = String(body.description || '').trim().slice(0, 1024);
      if (body.icon_url !== undefined) patch.icon_url = String(body.icon_url || '').trim().slice(0, 1000);
      if (body.initial_phone !== undefined) {
        const ph = normalizePhone(String(body.initial_phone || '').trim());
        if (ph && ph.length >= 10) patch.initial_phone = ph;
      }
      if (body.join_approval_mode !== undefined) {
        patch.join_approval_mode = body.join_approval_mode === 'approval_required' ? 'approval_required' : 'auto_approve';
      }
      if (body.agent_only_admin !== undefined) patch.agent_only_admin = !!body.agent_only_admin;
      if (body.only_admins_send !== undefined) patch.only_admins_send = !!body.only_admins_send;
      if (body.only_admins_edit_info !== undefined) patch.only_admins_edit_info = !!body.only_admins_edit_info;
      if (body.rules_text !== undefined) patch.rules_text = String(body.rules_text || '').trim().slice(0, 3000);
      if (body.allowed_topic !== undefined) patch.allowed_topic = String(body.allowed_topic || '').trim().slice(0, 240);
      if (body.block_profanity !== undefined) patch.block_profanity = !!body.block_profanity;
      if (body.block_politics !== undefined) patch.block_politics = !!body.block_politics;
      if (body.block_religion !== undefined) patch.block_religion = !!body.block_religion;
      if (body.block_off_topic !== undefined) patch.block_off_topic = !!body.block_off_topic;
      if (body.max_strikes !== undefined) patch.max_strikes = Math.min(10, Math.max(1, Number(body.max_strikes || 3) || 3));
      if (body.max_members !== undefined) patch.max_members = Math.min(1024, Math.max(2, Number(body.max_members || 1024) || 1024));
      if (body.invite_url !== undefined || body.external_invite_url !== undefined) {
        const rawInv = String(body.invite_url ?? body.external_invite_url ?? '').trim();
        if (!rawInv) {
          patch.invite_url = '';
          patch.invite_code = '';
        } else {
          const parsed = parseWhatsAppGroupInviteCode(rawInv);
          patch.invite_url = parsed.url || rawInv;
          patch.invite_code = parsed.code || '';
          if (existing.status === 'meta_ineligible') patch.status = 'local_ready';
        }
      }

      await db.from('whatsapp_groups').update(patch).eq('id', existing.id);

      const { token, ver } = await resolveUserTokenAndPhone(deviceId, ownerEmail);
      if (existing.meta_group_id && token && (patch.name || patch.description !== undefined)) {
        await updateWhatsAppGroupMetaSettings(ver, existing.meta_group_id, token, {
          subject: patch.name,
          description: patch.description,
        });
      }

      // Se editou o grupo original, espelha automaticamente todas as configuracoes nos clones
      let mirrored = 0;
      if (!existing.parent_group_id) {
        mirrored = await mirrorMasterToClones(masterId, token ? { accessToken: token, graphVersion: ver } : undefined);
      }

      const st = await loadState(deviceId, ownerEmail);
      return json({
        ok: true,
        mirrored_clones: mirrored,
        message: mirrored > 0
          ? `Grupo atualizado e espelhado automaticamente em ${mirrored} clone(s)!`
          : 'Configuracoes do grupo atualizadas com sucesso!',
        managed_groups: st.managed_groups,
      });
    }

    if (action === 'set_group_member_count') {
      const id = String(body.id || '').trim();
      const count = Math.max(0, Number(body.member_count ?? 0) || 0);
      if (!id) return json({ ok: false, error: 'id obrigatorio.' }, 400);
      const { data: grp } = await db
        .from('whatsapp_groups')
        .select('*')
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();
      if (!grp) return json({ ok: false, error: 'Grupo nao encontrado.' }, 404);
      const isFull = count >= Number(grp.max_members || 1024);
      await db.from('whatsapp_groups').update({
        member_count: count,
        is_full: isFull,
        status: isFull ? 'full' : grp.status,
        updated_at: new Date().toISOString(),
      }).eq('id', grp.id);

      const { phoneId, token, ver } = await resolveUserTokenAndPhone(deviceId, ownerEmail);
      const cloneRes = await ensureCloneIfFull(
        grp.id,
        phoneId && token ? { phoneId, accessToken: token, graphVersion: ver } : undefined,
      );
      const st = await loadState(deviceId, ownerEmail);
      return json({
        ok: true,
        cloned: cloneRes.cloned,
        new_clone: cloneRes.newClone || null,
        message: cloneRes.cloned
          ? `Limite atingido (${count}/${grp.max_members})! Grupo clone "${cloneRes.newClone?.name}" criado automaticamente espelhando o original e adicionando ${grp.initial_phone}.`
          : `Contagem atualizada (${count}/${grp.max_members}). Clone so sera criado quando atingir o limite.`,
        managed_groups: st.managed_groups,
      });
    }

    if (action === 'invite_group_member') {
      const id = String(body.id || '').trim();
      const phone = normalizePhone(String(body.phone_e164 || body.phone || '').trim());
      const name = String(body.name || body.display_name || '').trim().slice(0, 80);
      if (!id || !phone || phone.length < 10) return json({ ok: false, error: 'Grupo e telefone validos obrigatorios.' }, 400);
      const { data: grp } = await db
        .from('whatsapp_groups')
        .select('*')
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();
      if (!grp) return json({ ok: false, error: 'Grupo nao encontrado.' }, 404);
      const masterId = grp.parent_group_id || grp.id;
      const { data: master } = await db.from('whatsapp_groups').select('cloaked_slug, name, description, rules_text').eq('id', masterId).maybeSingle();
      const urls = buildCloakedUrls(master?.cloaked_slug || grp.cloaked_slug);
      const { phoneId, token, ver } = await resolveUserTokenAndPhone(deviceId, ownerEmail);
      if (!phoneId || !token) return json({ ok: false, error: 'Configure WhatsApp primeiro.' }, 400);
      const msg = [
        `Ola${name ? ', ' + name : ''}! Voce foi convidado para o grupo *${master?.name || grp.name}*.`,
        (master?.description || grp.description) ? `Sobre: ${master?.description || grp.description}` : '',
        `Acesse pelo link oficial: ${urls.esp_url}`,
        `Link alternativo: ${urls.cloud_url}`,
        '',
        master?.rules_text || grp.rules_text || DEFAULT_GROUP_RULES,
      ].filter(Boolean).join('\n');
      const sendRes = await sendWhatsAppText(phoneId, token, phone, msg, ver, 'individual');
      if (!sendRes.ok) return json({ ok: false, error: sendRes.error || 'Falha ao enviar convite no WhatsApp.' }, 502);

      await db.from('whatsapp_group_members').upsert({
        group_id: grp.id,
        phone_e164: phone,
        display_name: name || phone,
        role: 'member',
        status: 'invited',
      }, { onConflict: 'group_id,phone_e164' });

      const st = await loadState(deviceId, ownerEmail);
      return json({
        ok: true,
        message: `Convite com link camuflado enviado no WhatsApp para ${phone}!`,
        managed_groups: st.managed_groups,
      });
    }

    if (action === 'sync_managed_group_meta') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'id obrigatorio.' }, 400);
      const { data: grp } = await db
        .from('whatsapp_groups')
        .select('*')
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();
      if (!grp) return json({ ok: false, error: 'Grupo nao encontrado.' }, 404);
      const { phoneId, token, ver } = await resolveUserTokenAndPhone(deviceId, ownerEmail);
      if (!phoneId || !token) return json({ ok: false, error: 'Configure WhatsApp primeiro.' }, 400);
      const createRes = await createWhatsAppOfficialGroup(
        phoneId,
        token,
        grp.name,
        grp.description || '',
        grp.join_approval_mode === 'approval_required' ? 'approval_required' : 'auto_approve',
        ver,
      );
      if (!createRes.ok) {
        await db.from('whatsapp_groups').update({
          status: /131215|not eligible/i.test(String(createRes.error || '')) ? 'meta_ineligible' : grp.status,
          last_error: String(createRes.error || '').slice(0, 350),
          updated_at: new Date().toISOString(),
        }).eq('id', grp.id);
        const stErr = await loadState(deviceId, ownerEmail);
        return json({ ok: false, error: createRes.error || 'Meta recusou sincronizacao.', managed_groups: stErr.managed_groups }, 200);
      }
      const parsed = parseWhatsAppGroupInviteCode(createRes.inviteLink || '');
      await db.from('whatsapp_groups').update({
        meta_group_id: createRes.groupId || '',
        invite_url: parsed.url || createRes.inviteLink || grp.invite_url,
        invite_code: parsed.code || grp.invite_code,
        status: 'active_meta',
        last_error: '',
        updated_at: new Date().toISOString(),
      }).eq('id', grp.id);
      const st = await loadState(deviceId, ownerEmail);
      return json({ ok: true, message: `Grupo "${grp.name}" sincronizado com a Meta Groups API!`, managed_groups: st.managed_groups });
    }

    if (action === 'test_group_moderation') {
      const id = String(body.id || '').trim();
      const phone = normalizePhone(String(body.phone_e164 || '').trim());
      const sampleText = String(body.text || '').trim();
      if (!id || !phone || !sampleText) return json({ ok: false, error: 'Informe grupo, telefone e mensagem de teste.' }, 400);
      const { data: grp } = await db
        .from('whatsapp_groups')
        .select('*')
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();
      if (!grp) return json({ ok: false, error: 'Grupo nao encontrado.' }, 404);
      const ev = evaluateGroupMessageModeration(grp, sampleText);
      if (!ev.violated) {
        return json({ ok: true, violated: false, message: 'Mensagem aprovada pelas regras do grupo (nenhum strike aplicado).' });
      }
      const { phoneId, token, ver } = await resolveUserTokenAndPhone(deviceId, ownerEmail);
      const res = await applyGroupModerationStrike({
        group: grp,
        phoneE164: phone,
        displayName: String(body.display_name || ''),
        category: ev.category,
        reason: ev.reason,
        messageExcerpt: sampleText,
        metaAuth: phoneId && token ? { phoneId, accessToken: token, graphVersion: ver } : undefined,
      });
      if (body.send_whatsapp && phoneId && token) {
        await sendWhatsAppText(phoneId, token, phone, res.noticeText, ver, 'individual').catch(() => {});
      }
      const st = await loadState(deviceId, ownerEmail);
      return json({
        ok: true,
        violated: true,
        strike_number: res.strikeNumber,
        max_strikes: res.maxStrikes,
        removed: res.removed,
        notice_text: res.noticeText,
        message: `Strike ${res.strikeNumber}/${res.maxStrikes} aplicado (${ev.category}).`,
        managed_groups: st.managed_groups,
      });
    }

    if (action === 'reset_member_strikes') {
      const groupId = String(body.group_id || '').trim();
      const phone = normalizePhone(String(body.phone_e164 || '').trim());
      if (!groupId || !phone) return json({ ok: false, error: 'group_id e phone_e164 obrigatorios.' }, 400);
      await db.from('whatsapp_group_members').update({
        strikes: 0,
        status: 'active',
        last_strike_reason: '',
        removed_at: null,
        updated_at: new Date().toISOString(),
      }).eq('group_id', groupId).eq('phone_e164', phone);
      const st = await loadState(deviceId, ownerEmail);
      return json({ ok: true, message: `Strikes de ${phone} zerados.`, managed_groups: st.managed_groups });
    }

    if (action === 'delete_managed_group') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'id obrigatorio.' }, 400);
      await db.from('whatsapp_groups').delete().eq('id', id).eq('device_id', deviceId).eq('owner_email', ownerEmail);
      const st = await loadState(deviceId, ownerEmail);
      return json({ ok: true, message: 'Grupo removido.', managed_groups: st.managed_groups });
    }

    if (action === 'update_profile_image') {
      const fromAgent = !!body.from_agent;
      const { cfg, phoneId, token, ver } = await resolveUserTokenAndPhone(deviceId, ownerEmail);
      if (!phoneId || !token) {
        return json({ ok: false, error: 'Configure Phone Number ID e Access Token do WhatsApp primeiro.' }, 400);
      }
      if (fromAgent && cfg && cfg.allow_agent_profile_image === false) {
        return json({ ok: false, error: 'A troca automatica da imagem pelo agente/WhatsApp esta desativada em Configuracoes > WhatsApp.' }, 403);
      }
      let bytes: Uint8Array | null = null;
      let mime = String(body.image_mime || 'image/jpeg').trim().toLowerCase();
      let savedUrl = String(body.image_url || '').trim();
      const rawB64 = String(body.image_base64 || '').trim();
      if (rawB64) {
        const m = rawB64.match(/^data:([^;]+);base64,(.+)$/i);
        const cleanB64 = m ? m[2] : rawB64;
        if (m && m[1]) mime = m[1].toLowerCase();
        try {
          const bin = atob(cleanB64.replace(/\s+/g, ''));
          const arr = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
          bytes = arr;
          if (!savedUrl && rawB64.length <= 160000) {
            savedUrl = m ? rawB64 : `data:${mime};base64,${cleanB64}`;
          }
        } catch (_) {
          return json({ ok: false, error: 'Imagem base64 invalida.' }, 400);
        }
      } else if (savedUrl && /^https?:\/\//i.test(savedUrl)) {
        try {
          const imgRes = await fetch(savedUrl);
          if (!imgRes.ok) return json({ ok: false, error: `Falha ao baixar imagem da URL (HTTP ${imgRes.status}).` }, 400);
          const ct = String(imgRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          if (ct && ct.startsWith('image/')) mime = ct;
          bytes = new Uint8Array(await imgRes.arrayBuffer());
        } catch (e) {
          return json({ ok: false, error: `Erro ao baixar URL da imagem: ${e instanceof Error ? e.message : String(e)}` }, 400);
        }
      }
      if (!bytes || !bytes.length) {
        return json({ ok: false, error: 'Envie um arquivo de imagem (JPEG/PNG) ou uma URL valida.' }, 400);
      }
      const res = await updateWhatsAppBusinessProfileImage(phoneId, token, bytes, mime, ver);
      if (!res.ok) {
        return json({ ok: false, status: res.status, error: res.error || 'Falha ao atualizar foto de perfil na Meta.' }, 502);
      }
      const nowIso = new Date().toISOString();
      try {
        await db
          .from('whatsapp_config')
          .update({
            profile_image_url: savedUrl.slice(0, 180000),
            profile_image_updated_at: nowIso,
          })
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail);
      } catch (_) { /* colunas opcionais antes da migracao 0034 */ }
      const st = await loadState(deviceId, ownerEmail);
      if (st.rawConfig) await persistUserWhatsappToDrive(drv, ownerEmail, st.rawConfig, st.allowed_numbers);
      await log(deviceId, 'info', 'whatsapp imagem de perfil atualizada', { owner: ownerEmail, from_agent: fromAgent, bytes: bytes.length });
      return json({
        ok: true,
        message: 'Imagem de perfil do WhatsApp atualizada com sucesso!',
        config: st.config,
      });
    }

    if (action === 'holiday_audio_status') {
      const brt = getBrtParts();
      const targetYear = Number(body.year || (brt.month === 12 ? brt.year + 1 : brt.year));
      const { data: cfgRow } = await db
        .from('whatsapp_config')
        .select('reply_voice, enabled')
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();
      const { data: contacts } = await db
        .from('whatsapp_allowed_numbers')
        .select('phone_e164, label, contact_name, is_active')
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .eq('is_active', true);
      const { data: deliveries } = await db
        .from('whatsapp_holiday_deliveries')
        .select('holiday_key, holiday_name, holiday_scope, festive_theme, holiday_year, phone_e164, contact_name, ddi, ddd, region_uf, region_label, voice_name, sent_mode, status, sent_at')
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .order('sent_at', { ascending: false })
        .limit(20);
      const enrichedContacts = (contacts || []).map((c: any) => {
        const reg = resolvePhoneRegion(c.phone_e164);
        const clk = getLocalDatePartsForRegion(reg);
        const regHols = listHolidaysForYear(targetYear, reg);
        return {
          ...c,
          ddi: `+${reg.ddi}`,
          ddd: reg.ddd,
          country_code: reg.countryCode,
          country_name: reg.countryName,
          uf: reg.uf,
          state_name: reg.stateName,
          region_label: reg.regionLabel,
          local_clock: clk.clockStr,
          state_holidays: regHols.filter((h) => h.scope === 'state' || h.scope === 'regional'),
          total_holidays_year: regHols.length,
        };
      });
      return json({
        ok: true,
        local_clock: brt.clockStr,
        voice_male: resolveMaleVoice(cfgRow?.reply_voice),
        active_contacts: enrichedContacts.length,
        contacts: enrichedContacts,
        upcoming_year: targetYear,
        upcoming_2027: listHolidaysForYear(2027),
        state_holidays_catalog_count: listAllStateHolidaysForYear(targetYear).length,
        deliveries: deliveries || [],
      });
    }

    if (action === 'test_holiday_audio') {
      const res = await runHolidayAudioBroadcast({
        triggerSource: 'manual_test',
        forceHolidayKey: String(body.holiday_key || 'ano_novo'),
        forceYear: Number(body.year || 2027),
        ownerEmailFilter: ownerEmail,
        phoneFilter: body.phone ? String(body.phone) : undefined,
        dryRun: body.send_now !== true,
      });
      return json(res, res.ok ? 200 : 502);
    }

    if (action === 'send_positive_reminder') {
      const rawPhone = String(body.phone_e164 || body.chat_id || body.to || '').trim();
      const d = digitsOnly(rawPhone);
      if (!d || d.length < 8) return json({ ok: false, error: 'Telefone invalido para envio de lembrete.' }, 400);
      const rawName = String(body.name || body.label || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60);
      const { phoneId, token, ver } = await resolveUserTokenAndPhone(deviceId, ownerEmail);
      if (!phoneId || !token) return json({ ok: false, error: 'Configure Phone Number ID e Access Token primeiro.' }, 400);
      const reminder = buildPositiveReminderMessage(d, rawName);
      const res = await sendWhatsAppText(phoneId, token, d, reminder.text, ver, 'individual');
      if (!res.ok) return json({ ok: false, status: res.status, error: res.error || 'Falha ao enviar lembrete positivo' }, 502);
      try {
        await db.from('whatsapp_messages').insert({
          device_id: deviceId,
          owner_email: ownerEmail,
          wa_message_id: `reminder_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          from_phone: d,
          chat_type: 'direct',
          chat_id: d,
          body: '[Lembrete positivo enviado pelo painel]',
          reply: reminder.text.slice(0, 1000),
          status: 'replied',
          model: 'positive_reminder',
          reply_mode: 'text',
        });
      } catch (_) { /* log opcional */ }
      await log(deviceId, 'info', 'whatsapp lembrete positivo enviado', { owner: ownerEmail, to: d, ddd: reminder.ddd, region: reminder.region });
      return json({
        ok: true,
        message: `Lembrete positivo enviado (${reminder.region} · ${reminder.localTime}).`,
        sent_text: reminder.text,
        ddd: reminder.ddd,
        region: reminder.region,
        local_time: reminder.localTime,
      });
    }

    if (action === 'authorize_contact') {
      const rawPhone = String(body.phone_e164 || body.chat_id || '').trim();
      const d = normalizePhone(rawPhone) || digitsOnly(rawPhone);
      if (!d || d.length < 8) return json({ ok: false, error: 'Telefone invalido.' }, 400);
      const label = String(body.label || body.name || '').trim().slice(0, 60) || d;
      const linkedOauth = String(body.linked_oauth_email || '').trim().toLowerCase().slice(0, 120);
      const portalEmail = String(body.portal_email || '').trim().toLowerCase().slice(0, 120);
      const contactName = String(body.contact_name || '').trim().slice(0, 80);
      const department = String(body.department || '').trim().slice(0, 80);
      const profilePatch: Record<string, any> = {};
      if (body.linked_oauth_email !== undefined) profilePatch.linked_oauth_email = linkedOauth;
      if (body.portal_email !== undefined) profilePatch.portal_email = portalEmail;
      if (body.contact_name !== undefined) profilePatch.contact_name = contactName;
      if (body.department !== undefined) profilePatch.department = department;
      const variants = Array.from(new Set([rawPhone, d, `+${d}`, ...phoneVariants(d)].filter(Boolean)));
      const { data: existing } = await db
        .from('whatsapp_allowed_numbers')
        .select('id, phone_e164')
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .in('phone_e164', variants)
        .maybeSingle();
      if (existing?.id) {
        const up = await db
          .from('whatsapp_allowed_numbers')
          .update({ label, is_active: true, access_status: 'allowed', cooldown_until: null, drive_client_id: cid, ...profilePatch })
          .eq('id', existing.id);
        if (up.error) {
          await db.from('whatsapp_allowed_numbers').update({ label, is_active: true, drive_client_id: cid }).eq('id', existing.id);
        }
      } else {
        const ins = await db
          .from('whatsapp_allowed_numbers')
          .insert({
            device_id: deviceId,
            owner_email: ownerEmail,
            phone_e164: d,
            label,
            is_active: true,
            access_status: 'allowed',
            drive_client_id: cid,
            ...profilePatch,
          });
        if (ins.error) {
          const ins2 = await db
            .from('whatsapp_allowed_numbers')
            .insert({ device_id: deviceId, owner_email: ownerEmail, phone_e164: d, label, is_active: true, drive_client_id: cid });
          if (ins2.error) return json({ ok: false, error: `Falha ao autorizar telefone: ${ins2.error.message}` }, 500);
        }
      }
      await db
        .from('whatsapp_sessions')
        .update({ chat_name: label })
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .in('phone_e164', variants);
      const st = await loadState(deviceId, ownerEmail);
      if (st.rawConfig) await persistUserWhatsappToDrive(drv, ownerEmail, st.rawConfig, st.allowed_numbers);
      await log(deviceId, 'info', 'whatsapp contato autorizado', { owner: ownerEmail, phone: d, label });
      return json({
        ok: true,
        owner_email: ownerEmail,
        message: `Telefone autorizado como "${label}".`,
        config: st.config,
        allowed_numbers: st.allowed_numbers,
        sessions: st.sessions,
        group_links: st.group_links,
        recent_messages: st.recent_messages,
      });
    }

    if (action === 'edit_contact') {
      const rawKey = String(body.key || '').trim();
      const isGroup = String(body.chat_type || '') === 'group' || rawKey.startsWith('group:');
      const rawId = String(body.phone_e164 || body.chat_id || rawKey.replace(/^(direct|group):/, '') || '').trim();
      const label = String(body.label || body.name || '').trim().slice(0, 60);
      if (!rawId || !label) return json({ ok: false, error: 'Informe o identificador e o nome do contato.' }, 400);
      if (isGroup) {
        await db
          .from('whatsapp_sessions')
          .update({ chat_name: label })
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .eq('chat_type', 'group')
          .eq('phone_e164', rawId);
      } else {
        const d = digitsOnly(rawId);
        const variants = Array.from(new Set([rawId, d, ...(d ? [`+${d}`, ...phoneVariants(d)] : [])].filter(Boolean)));
        const editPatch: Record<string, any> = { label };
        if (body.linked_oauth_email !== undefined) editPatch.linked_oauth_email = String(body.linked_oauth_email || '').trim().toLowerCase().slice(0, 120);
        if (body.portal_email !== undefined) editPatch.portal_email = String(body.portal_email || '').trim().toLowerCase().slice(0, 120);
        if (body.contact_name !== undefined) editPatch.contact_name = String(body.contact_name || '').trim().slice(0, 80);
        if (body.department !== undefined) editPatch.department = String(body.department || '').trim().slice(0, 80);
        const upEd = await db
          .from('whatsapp_allowed_numbers')
          .update(editPatch)
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .in('phone_e164', variants);
        if (upEd.error) {
          await db.from('whatsapp_allowed_numbers').update({ label }).eq('device_id', deviceId).eq('owner_email', ownerEmail).in('phone_e164', variants);
        }
        await db
          .from('whatsapp_sessions')
          .update({ chat_name: label })
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .in('phone_e164', variants);
      }
      const st = await loadState(deviceId, ownerEmail);
      if (!isGroup && st.rawConfig) await persistUserWhatsappToDrive(drv, ownerEmail, st.rawConfig, st.allowed_numbers);
      await log(deviceId, 'info', 'whatsapp contato editado', { owner: ownerEmail, id: rawId, label, isGroup });
      return json({
        ok: true,
        owner_email: ownerEmail,
        message: `Nome atualizado para "${label}".`,
        config: st.config,
        allowed_numbers: st.allowed_numbers,
        sessions: st.sessions,
        group_links: st.group_links,
        recent_messages: st.recent_messages,
      });
    }

    if (action === 'set_contact_status') {
      const rawPhone = String(body.phone_e164 || body.chat_id || String(body.key || '').replace(/^direct:/, '') || '').trim();
      const d = normalizePhone(rawPhone) || digitsOnly(rawPhone);
      const nextStatus = String(body.status || '').trim().toLowerCase();
      if (!d || d.length < 8) return json({ ok: false, error: 'Telefone invalido.' }, 400);
      if (!['allowed', 'blocked', 'banned'].includes(nextStatus)) {
        return json({ ok: false, error: 'status invalido (use allowed, blocked ou banned).' }, 400);
      }
      const isActive = nextStatus === 'allowed';
      const label = String(body.label || body.name || '').trim().slice(0, 60) || d;
      const reason = String(body.reason || '').trim().slice(0, 160);
      const variants = Array.from(new Set([rawPhone, d, `+${d}`, ...phoneVariants(d)].filter(Boolean)));
      const { data: existing } = await db
        .from('whatsapp_allowed_numbers')
        .select('id, label')
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .in('phone_e164', variants)
        .maybeSingle();
      if (existing?.id) {
        const up = await db
          .from('whatsapp_allowed_numbers')
          .update({
            is_active: isActive,
            access_status: nextStatus,
            ban_reason: nextStatus === 'banned' ? reason : '',
            cooldown_until: isActive ? null : undefined,
          })
          .eq('id', existing.id);
        if (up.error) {
          await db.from('whatsapp_allowed_numbers').update({ is_active: isActive }).eq('id', existing.id);
        }
      } else {
        const ins = await db
          .from('whatsapp_allowed_numbers')
          .insert({
            device_id: deviceId,
            owner_email: ownerEmail,
            phone_e164: d,
            label,
            is_active: isActive,
            access_status: nextStatus,
            ban_reason: nextStatus === 'banned' ? reason : '',
            drive_client_id: cid,
          });
        if (ins.error) {
          await db.from('whatsapp_allowed_numbers').insert({
            device_id: deviceId,
            owner_email: ownerEmail,
            phone_e164: d,
            label,
            is_active: isActive,
            drive_client_id: cid,
          });
        }
      }
      const st = await loadState(deviceId, ownerEmail);
      if (st.rawConfig) await persistUserWhatsappToDrive(drv, ownerEmail, st.rawConfig, st.allowed_numbers);
      const msgMap: Record<string, string> = {
        allowed: 'Usuario liberado novamente.',
        blocked: 'Usuario bloqueado.',
        banned: 'Usuario banido.',
      };
      await log(deviceId, 'info', `whatsapp contato ${nextStatus}`, { owner: ownerEmail, phone: d });
      return json({
        ok: true,
        owner_email: ownerEmail,
        message: msgMap[nextStatus] || 'Status atualizado.',
        config: st.config,
        allowed_numbers: st.allowed_numbers,
        sessions: st.sessions,
        group_links: st.group_links,
        recent_messages: st.recent_messages,
      });
    }

    if (action === 'send_auth_test') {
      const chatType = String(body.chat_type || 'direct').trim().toLowerCase() === 'group' ? 'group' : 'direct';
      const rawName = String(body.name || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60);
      const { cfg, phoneId, token, ver } = await resolveUserTokenAndPhone(deviceId, ownerEmail);
      if (!phoneId || !token) return json({ ok: false, error: 'Configure Phone Number ID e Access Token primeiro.' }, 400);

      let target = '';
      let displayName = rawName;
      let recipientType: 'individual' | 'group' = 'individual';

      if (chatType === 'group') {
        if (cfg?.group_enabled === false) {
          return json({ ok: false, error: 'Envio em grupos est\u00e1 desativado nas configura\u00e7\u00f5es do WhatsApp.' }, 403);
        }
        target = String(body.chat_id || body.group_id || body.phone_e164 || '').trim();
        if (!target.endsWith('@g.us')) return json({ ok: false, error: 'ID de grupo invalido.' }, 400);
        recipientType = 'group';
        if (!displayName) displayName = 'pessoal';
      } else {
        const toRaw = normalizePhone(body.phone_e164 || body.chat_id || body.to);
        if (!toRaw) return json({ ok: false, error: 'N\u00famero de destino inv\u00e1lido' }, 400);
        const variants = phoneVariants(toRaw);
        const { data: allowed } = await db
          .from('whatsapp_allowed_numbers')
          .select('id, phone_e164, label, is_active')
          .eq('device_id', deviceId)
          .eq('owner_email', ownerEmail)
          .in('phone_e164', variants)
          .eq('is_active', true)
          .maybeSingle();
        if (!allowed) {
          return json({
            ok: false,
            error: 'Este contato ainda n\u00e3o est\u00e1 autorizado. Autorize o n\u00famero na lista de n\u00fameros permitidos antes de enviar o teste.',
          }, 403);
        }
        target = String(allowed.phone_e164 || toRaw);
        if (!displayName) displayName = String(allowed.label || '').trim() || target;
      }

      const msgText = chatType === 'group'
        ? `Ol\u00e1, ${displayName}! O acesso ao ESP32 pelo WhatsApp foi autorizado. Por favor, enviem uma nova mensagem agora para validar o acesso.`
        : `Ol\u00e1, ${displayName}! Voc\u00ea foi autorizado a usar o ESP32 pelo WhatsApp. Por favor, envie uma nova mensagem agora para validar o acesso.`;

      const res = await sendWhatsAppText(phoneId, token, target, msgText, ver, recipientType);
      if (!res.ok) {
        const raw = String(res.error || '').trim();
        const low = raw.toLowerCase();
        let friendly = raw || `Meta Graph API HTTP ${res.status}`;
        if (res.status === 401 || res.status === 403) {
          friendly = `Credenciais da Meta rejeitadas (HTTP ${res.status}). Verifique o Access Token e o Phone Number ID.`;
        } else if (low.includes('24') || low.includes('re-engagement') || low.includes('template') || low.includes('outside')) {
          friendly = `A Meta exige um template aprovado fora da janela de 24h. Pe\u00e7a ao contato para enviar uma mensagem primeiro ou use um template aprovado. Detalhe: ${raw}`;
        }
        return json({ ok: false, status: res.status, error: friendly }, 502);
      }

      await log(deviceId, 'info', 'whatsapp teste de autorizacao enviado', {
        owner: ownerEmail,
        chat_type: chatType,
        chat_id: target,
        session_id: String(body.session_id || '').slice(0, 64),
        message_id: res.messageId || '',
      });

      return json({
        ok: true,
        message_id: res.messageId || '',
        chat_type: chatType,
        to: target,
        message: `Mensagem de teste de autoriza\u00e7\u00e3o enviada para ${displayName}.`,
      });
    }

    if (action === 'send_test') {
      const toRaw = normalizePhone(body.to || body.phone_e164);
      if (!toRaw) return json({ ok: false, error: 'Numero de destino invalido' }, 400);
      const variants = phoneVariants(toRaw);
      const { data: allowed } = await db
        .from('whatsapp_allowed_numbers')
        .select('id, phone_e164, is_active')
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .in('phone_e164', variants)
        .eq('is_active', true)
        .maybeSingle();
      if (!allowed) return json({ ok: false, error: 'Envio de teste permitido apenas para numeros ativos na sua allowlist.' }, 403);
      const { phoneId, token, ver } = await resolveUserTokenAndPhone(deviceId, ownerEmail);
      if (!phoneId || !token) return json({ ok: false, error: 'Configure Phone Number ID e Access Token primeiro.' }, 400);
      const msgText =
        String(body.text || '').trim().slice(0, 500) ||
        'Teste do Intelig\u00eancia CanalQb (ESP32): sua integra\u00e7\u00e3o pessoal WhatsApp Cloud API est\u00e1 ativa.';
      const res = await sendWhatsAppText(phoneId, token, allowed.phone_e164, msgText, ver);
      if (!res.ok) return json({ ok: false, status: res.status, error: res.error }, 502);
      return json({ ok: true, message_id: res.messageId || '', message: `Mensagem de teste enviada para ${allowed.phone_e164}.` });
    }

    return json({ ok: false, error: `acao desconhecida: ${action}` }, 400);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await log(deviceId, 'error', 'whatsapp-config erro', { owner: ownerEmail, action, error: msg.slice(0, 300) });
    return json({ ok: false, error: msg.slice(0, 300) }, 500);
  }
});
