// whatsapp-webhook: webhook oficial multiusuario da WhatsApp Business Cloud API (Meta).
// Deploy com --no-verify-jwt (a Meta chama este endpoint diretamente).
// Cada phone_number_id pertence a um owner_email isolado (salvo no Google Drive
// pessoal do usuario em CanalQb_AI/config/config_whatsapp.json).
// Seguranca:
//   - GET valida hub.verify_token contra esp32.whatsapp_config.verify_token ou env WHATSAPP_VERIFY_TOKEN.
//   - POST valida X-Hub-Signature-256 (HMAC-SHA256) com o app_secret do dono daquela conta.
//   - Conversas diretas: somente numeros ativos na allowlist daquele owner_email recebem resposta;
//     numeros desconhecidos tem a solicitacao registrada (mensagem + sessao 'unauthorized'),
//     mas nao recebem resposta nem ajuda automatica (W03).
//   - Grupos: responde quando mencionado com @<group_mention> (padrao @canalqb_esp32) ou
//     @<numero do bot>, para qualquer participante do grupo; mensagens diretas continuam
//     exigindo numero autorizado.
//   - Audios recebidos sao salvos em CanalQb_AI/biblioteca/whatsapp/<contato|grupo>/,
//     transcritos com Gemini e respondidos em texto ou voz (OGG/Opus, mensagem de voz nativa).
//   - Imagens PNG/JPEG (ate 4 MP) tem QR Code e codigos de barras decodificados localmente
//     (_shared/code_image.ts) e o valor exato entra no contexto da IA (com fallback local).
//   - Idempotencia por (device_id, owner_email, wa_message_id).

import { cors, db, json, log } from '../_shared/util.ts';
import { buildUiueSystemDirective, interpretIntent } from '../_shared/intent_engine.ts';
import { composeTaskHarnessDirective } from '../_shared/harness2.ts';
import { formatMemoriesPrompt, loadUserMemories } from '../_shared/memory.ts';
import { loadDailyPortalBriefing } from '../_shared/portal_daily_intel.ts';
import {
  applyGroupModerationStrike,
  ensureCloneIfFull,
  evaluateGroupMessageModeration,
} from '../_shared/whatsapp_groups.ts';
import {
  cleanClientId,
  ensureSubfolder,
  getDriveAuth,
  readDriveJsonFile,
  upsertDriveJsonFile,
  upsertDriveTextFile,
  uploadDriveBinaryFile,
} from '../_shared/drive.ts';
import { executeTool, loadMcpConfig } from '../_shared/mcp.ts';
import { runNotebookLmVideoAnalysis } from '../_shared/video_describe.ts';
import { decryptUserSecret } from '../_shared/secrets.ts';
import {
  audioExtension,
  bytesToBase64,
  normalizeAudioMime,
  splitSpeechChunks,
  transcribeAudio,
} from '../_shared/audio.ts';
import { cleanHumanReply } from '../_shared/humanize.ts';
import {
  findTodayHolidayForRegion,
  getLocalDatePartsForRegion,
  resolvePhoneRegion,
  type FestiveTheme,
} from '../_shared/phone_region.ts';
import {
  getOrCreateFestiveHolidayImage,
  resolveMaleVoice,
  searchFestiveWhatsappAudioInspiration,
} from '../_shared/holiday_audio.ts';
import {
  checkAndRecordMapsQuota,
  detectMapsIntent,
  formatMapsAnswerPtBr,
  runMapsNaturalQuery,
} from '../_shared/maps.ts';
import { parseCompactState } from '../_shared/voice/emotional_engine.ts';
import { loadVoiceConfig } from '../_shared/voice/voice_orchestrator.ts';
import { signVoiceTicket } from '../_shared/voice/voice_ticket.ts';
import {
  cleanGraphVersion,
  cleanGroupMention,
  cleanReplyMode,
  cleanTriggers,
  cleanVoice,
  decryptWhatsappSecret,
  downloadWhatsAppMedia,
  extractGroupId,
  extractSenderId,
  isCloseSessionCommand,
  isProfileImageChangeRequest,
  isTextModeRequest,
  isVoiceModeRequest,
  isWhatsAppDocRequest,
  isWhatsAppPostRequest,
  matchGroupMention,
  matchTrigger,
  normalizePhone,
  parseAiReplyTags,
  phoneVariants,
  sendWhatsAppAudio,
  sendWhatsAppDocument,
  sendWhatsAppImage,
  sendWhatsAppInteractiveButtons,
  sendWhatsAppInteractiveList,
  sendWhatsAppText,
  sendWhatsAppVideo,
  sendWhatsAppTyping,
  updateWhatsAppBusinessProfileImage,
  verifyMetaSignature,
} from '../_shared/whatsapp.ts';
import { DEFAULT_DOC_FORMAT_URL, getMasterRulesText, isDocMode, trimMasterRules } from '../_shared/master_rules.ts';
import { docParseFences } from '../_shared/doc_validate.ts';
import {
  extractImageMarkers,
  loadDriveImageBytes,
  runImageIntent,
  stripImageMarkers,
} from '../_shared/image_engine.ts';
import {
  buildFileReportForAi,
  buildImageCodeReport,
  detectCodePayload,
  lookupProductByBarcode,
  MAX_WHATSAPP_DOC_BYTES,
  readAnyFile,
  type CodeDetection,
  type ReadAnyFileResult,
} from '../_shared/file_reader.ts';
import { decodeCodesFromImage } from '../_shared/code_image.ts';
import {
  detectWebOrPriceSearchIntent,
  formatWebSearchContext,
  searchWebKeyless,
} from '../_shared/web_search.ts';
import { decryptPortalPassword, type PortalConfig } from '../_shared/portal.ts';
import {
  detectAutoPortalQuery,
  fetchPortalLiveContext,
  formatPersistentPortalsPrompt,
  loadPersistentPortals,
} from '../_shared/portal_persistent.ts';
import {
  attachMediaToTicket,
  closeTicketFromWhatsApp,
  findDriveTicketByQuery,
  findMonitorByQuery,
  formatTicketListWhatsApp,
  formatTicketStatusWhatsApp,
  getMonitorDetail,
  listMonitors,
  openTicketFromWhatsApp,
  parseWhatsAppTicketCommand,
  searchAndTrackTickets,
  updateTicketFromWhatsApp,
} from '../_shared/ticket_monitor.ts';
import {
  computeTicketAnalytics,
  detectTicketAnalyticsQuery,
  formatTicketAnalyticsWhatsApp,
  loadAllTicketsForAnalytics,
} from '../_shared/ticket_analytics.ts';
import {
  parseWhatsAppParityCommand,
  runWhatsAppParityCommand,
} from '../_shared/wa_chat_parity.ts';

const KEY_ENV: Record<string, string> = {
  nvidia_nim: 'NVIDIA_API_KEY',
  gemini: 'GEMINI_API_KEY',
  ollama_cloud: 'OLLAMA_CLOUD_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  tokenrouter: 'TOKENROUTER_API_KEY',
  deepinfra: 'DEEPINFRA_API_KEY',
};

const FAST_CHAIN = [
  { provider: 'gemini', model: 'gemini-2.5-flash' },
  { provider: 'gemini', model: 'gemini-flash-lite-latest' },
  { provider: 'deepseek', model: 'deepseek-chat' },
  { provider: 'tokenrouter', model: 'deepseek/deepseek-v4.1-flash-1017-free' },
  { provider: 'nvidia_nim', model: 'moonshotai/kimi-k3.1-pro' },
  { provider: 'nvidia_nim', model: 'minimaxai/minimax-m3.1-flash' },
];

const VISION_MODEL_RE = /(gemini|gpt-4o|gpt-4\.1|claude|vision|(^|[\/_-])vl([\/_-]|$)|omni)/i;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_MIME_RE = /^image\/(png|jpeg|jpg|webp|gif|bmp)$/i;

// Cooldown por chave de API: quando uma chave atinge limite/401/429, as proximas
// mensagens tentam primeiro as outras chaves do mesmo provedor.
const keyDownUntil = new Map<string, number>();
const KEY_COOLDOWN_AUTH_MS = 300000; // 5 min para 401/402/403/quota
const KEY_COOLDOWN_RATE_MS = 60000;  // 60 s para 429/rate limit

function keyTag(providerId: string, key: string): string {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${providerId}:${(h >>> 0).toString(36)}`;
}

function isKeyFailure(status: number, error: string): boolean {
  if (status === 401 || status === 402 || status === 403 || status === 429) return true;
  const e = String(error || '').toLowerCase();
  return /(api[\s_-]?key|invalid key|unauthorized|forbidden|quota|rate[\s_-]?limit|too many requests|insufficient|billing|credit|exceeded|limit reached|resource_exhausted)/.test(e);
}

function keyCooldownMs(status: number, error: string): number {
  if (status === 429) return KEY_COOLDOWN_RATE_MS;
  const e = String(error || '').toLowerCase();
  if (status !== 401 && status !== 402 && status !== 403 && /(rate[\s_-]?limit|too many requests|quota|resource_exhausted)/.test(e)) {
    return KEY_COOLDOWN_RATE_MS;
  }
  return KEY_COOLDOWN_AUTH_MS;
}

type ChatType = 'direct' | 'group';

type ChatCtx = {
  chatType: ChatType;
  chatId: string;
  chatName: string;
  groupId: string;
  senderRaw: string;
  senderPhone: string;
  senderName: string;
};

function sanitizeId(raw: unknown, maxLen = 80): string {
  return String(raw || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, maxLen);
}

function sanitizeFilename(raw: unknown, maxLen = 120): string {
  return String(raw || '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, maxLen);
}

function compactTimestamp(tsSec?: number): string {
  const d = tsSec && Number.isFinite(tsSec) && tsSec > 0 ? new Date(tsSec * 1000) : new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

function normalizeImageMime(raw: unknown): string {
  const m = String(raw || '').split(';')[0].trim().toLowerCase();
  if (m === 'image/jpg') return 'image/jpeg';
  if (IMAGE_MIME_RE.test(m)) return m;
  return '';
}

function formatLocalCodeFallback(dets: CodeDetection[]): string {
  const d = dets[0];
  if (!d) return '';
  const fmt = d.format ? ` (${d.format})` : '';
  if (d.kind === 'product_barcode') {
    return `Li o c\u00f3digo de barras${fmt}: ${d.value}. Voc\u00ea est\u00e1 pesquisando pre\u00e7o desse produto?`;
  }
  if (d.kind === 'url') return `Li o QR Code${fmt}: ${d.value} (link).`;
  if (d.kind === 'pix') return `Li o QR Code PIX${fmt}: ${d.details || 'pagamento PIX'}.`;
  if (d.kind === 'wifi') return `Li o QR Code de Wi-Fi${fmt}: ${d.details || d.value}.`;
  if (d.kind === 'vcard') return `Li o QR Code de contato${fmt}: ${d.details || d.value}.`;
  if (d.kind === 'boleto') return `Li o c\u00f3digo de boleto${fmt}: ${d.value}.`;
  return `Li o c\u00f3digo na imagem${fmt}: ${d.value} (${d.label || 'c\u00f3digo'}).`;
}

function imageExtension(mime: string): string {
  const m = normalizeImageMime(mime) || 'image/jpeg';
  if (m === 'image/png') return 'png';
  if (m === 'image/webp') return 'webp';
  if (m === 'image/gif') return 'gif';
  if (m === 'image/bmp') return 'bmp';
  return 'jpg';
}

async function resolveOwnerDrive(deviceId: string, ownerEmail: string, preferredClientId: string) {
  if (preferredClientId) {
    const d = await getDriveAuth(deviceId, preferredClientId);
    if (d && String(d.conn?.account_email || '').toLowerCase() === ownerEmail) return d;
  }
  const { data: conn } = await db
    .from('drive_connections')
    .select('client_id')
    .eq('device_id', deviceId)
    .ilike('account_email', ownerEmail)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!conn?.client_id) return null;
  const d = await getDriveAuth(deviceId, String(conn.client_id));
  if (d && String(d.conn?.account_email || '').toLowerCase() === ownerEmail) return d;
  return null;
}

/** Le config_whatsapp.json do Drive pessoal do usuario como fallback de credenciais cifradas. */
async function readOwnerDriveWhatsappConfig(drv: any) {
  try {
    if (!drv?.access) return null;
    const folderId = drv.conn?.config_folder_id ||
      (drv.conn?.root_folder_id ? await ensureSubfolder(drv, String(drv.conn.root_folder_id), 'config') : '');
    if (!folderId) return null;
    return await readDriveJsonFile(drv, String(folderId), 'config_whatsapp.json');
  } catch (_) {
    return null;
  }
}

/** Monta a lista de chaves por provedor (env + credenciais do usuario), preferindo client 'default'. */
async function resolveProviderKeys(deviceId: string) {
  const { data: providers } = await db.from('ai_providers').select('*').eq('is_active', true);
  const { data: userCreds } = await db
    .from('user_model_credentials')
    .select('id, provider_id, encrypted_key, client_id, created_at')
    .eq('user_id', deviceId)
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });
  const provMap = new Map<string, any>();
  const provById = new Map<string, any>();
  for (const p of providers || []) {
    provMap.set(p.slug, p);
    provById.set(p.id, p);
  }
  // Prefere chaves do client 'default' e mantem a ordem de cadastro dentro de cada grupo.
  const sortedCreds = [...(userCreds || [])].sort((a: any, b: any) => {
    const ca = a.client_id === 'default' ? 0 : 1;
    const cb = b.client_id === 'default' ? 0 : 1;
    if (ca !== cb) return ca - cb;
    const ta = Date.parse(a.created_at || '') || 0;
    const tb = Date.parse(b.created_at || '') || 0;
    return ta - tb;
  });
  const encBySlug = new Map<string, string[]>();
  for (const uc of sortedCreds) {
    if (!uc.encrypted_key) continue;
    const p = provById.get(uc.provider_id);
    if (!p) continue;
    const arr = encBySlug.get(p.slug) || [];
    arr.push(String(uc.encrypted_key));
    encBySlug.set(p.slug, arr);
  }
  const decryptedBySlug = new Map<string, string[]>();
  const resolveKeys = async (p: any): Promise<string[]> => {
    if (p.auth_type === 'none') return [];
    const cached = decryptedBySlug.get(p.slug);
    if (cached) return cached;
    const out: string[] = [];
    const seen = new Set<string>();
    for (const enc of encBySlug.get(p.slug) || []) {
      const plain = await decryptUserSecret(enc);
      if (plain && !seen.has(plain)) {
        seen.add(plain);
        out.push(plain);
      }
    }
    if (!out.length) {
      const envKey = Deno.env.get(KEY_ENV[p.slug] || '') || (p.api_key_env ? Deno.env.get(p.api_key_env) : '') || '';
      if (envKey) out.push(envKey);
    }
    decryptedBySlug.set(p.slug, out);
    return out;
  };
  const hasKey = (p: any) => {
    if (p.auth_type === 'none') return true;
    if ((encBySlug.get(p.slug) || []).length > 0) return true;
    return !!(Deno.env.get(KEY_ENV[p.slug] || '') || (p.api_key_env ? Deno.env.get(p.api_key_env) : ''));
  };
  return { providers: providers || [], provMap, resolveKeys, hasKey };
}

async function resolveGeminiKey(deviceId: string): Promise<string> {
  const envKey = Deno.env.get('GEMINI_API_KEY') || '';
  if (envKey) return envKey;
  try {
    const { provMap, resolveKeys } = await resolveProviderKeys(deviceId);
    const p = provMap.get('gemini');
    if (!p) return '';
    const keys = await resolveKeys(p);
    const now = Date.now();
    const usable = keys.find((k) => (keyDownUntil.get(keyTag(p.id, k)) || 0) <= now);
    return usable || keys[0] || '';
  } catch (_) {
    return '';
  }
}

async function generateAiReply(
  device: any,
  messages: { role: string; content: any }[],
  preferredModel: string,
  opts?: { hasImage?: boolean; maxTokens?: number; long?: boolean },
): Promise<{ ok: boolean; content: string; model: string; error?: string }> {
  const { providers, provMap, resolveKeys, hasKey } = await resolveProviderKeys(device.id);

  const candidates: { provider: any; modelId: string }[] = [];
  const seen = new Set<string>();
  const push = (slug: string, modelId: string) => {
    const p = provMap.get(slug);
    if (!p || !modelId) return;
    if (!hasKey(p)) return;
    if (opts?.hasImage && !VISION_MODEL_RE.test(modelId)) return;
    const key = `${slug}:${modelId}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ provider: p, modelId });
  };

  if (preferredModel) {
    const { data: mod } = await db.from('ai_models').select('model_id, provider_id').eq('model_id', preferredModel).maybeSingle();
    if (mod) {
      const p = (providers || []).find((x: any) => x.id === mod.provider_id);
      if (p) push(p.slug, mod.model_id);
    }
  }
  for (const item of FAST_CHAIN) push(item.provider, item.model);

  if (!candidates.length) {
    return {
      ok: false,
      content: '',
      model: '',
      error: opts?.hasImage
        ? 'nenhum provedor de IA com visao configurado no servidor'
        : 'nenhum provedor de IA configurado no servidor',
    };
  }

  const deadline = Date.now() + (opts?.hasImage ? 30000 : (opts?.long ? 55000 : 26000));
  const perTryMs = opts?.hasImage ? 18000 : (opts?.long ? 28000 : 14000);
  let lastErr = 'falha nos provedores de IA';

  for (const c of candidates) {
    const left = deadline - Date.now();
    if (left < 3500) break;
    const allKeys = await resolveKeys(c.provider);
    const keySlots: (string | undefined)[] = c.provider.auth_type === 'none' ? [undefined] : allKeys;
    const nowKey = Date.now();
    const usableKeys = keySlots.filter((k) => k === undefined || (keyDownUntil.get(keyTag(c.provider.id, k)) || 0) <= nowKey);
    if (!usableKeys.length) {
      lastErr = `${c.provider.slug}: chaves em cooldown`;
      continue;
    }
    for (let ki = 0; ki < usableKeys.length; ki++) {
      const leftKey = deadline - Date.now();
      if (leftKey < 3500) break;
      const key = usableKeys[ki];
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), Math.min(perTryMs, leftKey - 500));
      try {
        const url = `${String(c.provider.base_url).replace(/\/+$/, '')}/chat/completions`;
        const r = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(key ? { Authorization: `Bearer ${key}` } : {}),
          },
          body: JSON.stringify({
            model: c.modelId,
            messages,
            temperature: 0.4,
            max_tokens: opts?.maxTokens || 1400,
            stream: false,
          }),
          signal: ctrl.signal,
        });
        const j = await r.json().catch(() => ({}));
        const txt = String(j?.choices?.[0]?.message?.content || '').trim();
        if (r.ok && txt) {
          return { ok: true, content: txt, model: `${c.provider.slug}/${c.modelId}` };
        }
        const errMsg = String(j?.error?.message || j?.error || `HTTP ${r.status}`).slice(0, 180);
        lastErr = errMsg;
        if (key !== undefined && isKeyFailure(r.status, errMsg)) {
          keyDownUntil.set(keyTag(c.provider.id, key), Date.now() + keyCooldownMs(r.status, errMsg));
          if (ki + 1 < usableKeys.length) continue;
        }
      } catch (e) {
        lastErr = e instanceof Error ? e.message : String(e);
      } finally {
        clearTimeout(timer);
      }
      break;
    }
  }

  return { ok: false, content: '', model: '', error: lastErr };
}

/** Busca a sessao ativa do contato (direto) ou do grupo. */
async function findActiveWhatsappSession(
  deviceId: string,
  ownerEmail: string,
  chatId: string,
  chatType: ChatType,
  variants: string[],
) {
  let q = db
    .from('whatsapp_sessions')
    .select('*')
    .eq('device_id', deviceId)
    .eq('owner_email', ownerEmail)
    .eq('status', 'active');
  if (chatType === 'group') {
    q = q.eq('phone_e164', chatId);
  } else {
    q = q.in('phone_e164', variants.length ? variants : [chatId]);
  }
  const { data } = await q.order('created_at', { ascending: false }).limit(1).maybeSingle();
  return data || null;
}

/** Retorna a sessao ativa do contato/grupo ou cria uma nova (status active). */
async function getOrCreateActiveWhatsappSession(
  deviceId: string,
  ownerEmail: string,
  chat: ChatCtx,
  variants: string[],
) {
  const existing = await findActiveWhatsappSession(deviceId, ownerEmail, chat.chatId, chat.chatType, variants);
  if (existing) return existing;
  const title = chat.chatType === 'group'
    ? `Grupo ${chat.chatName || chat.chatId}`
    : (chat.chatName || chat.chatId);
  const ins = await db
    .from('whatsapp_sessions')
    .insert({
      device_id: deviceId,
      owner_email: ownerEmail,
      phone_e164: chat.chatId,
      chat_type: chat.chatType,
      chat_name: chat.chatName || '',
      title,
      status: 'active',
      started_at: new Date().toISOString(),
    })
    .select('*')
    .single();
  if (ins.data) return ins.data;
  // Corrida: outra mensagem pode ter criado a sessao ativa ao mesmo tempo.
  return await findActiveWhatsappSession(deviceId, ownerEmail, chat.chatId, chat.chatType, variants);
}

/** Busca a sessao de solicitacoes nao autorizadas do contato (status unauthorized). */
async function findUnauthorizedWhatsappSession(
  deviceId: string,
  ownerEmail: string,
  variants: string[],
) {
  const { data } = await db
    .from('whatsapp_sessions')
    .select('*')
    .eq('device_id', deviceId)
    .eq('owner_email', ownerEmail)
    .eq('status', 'unauthorized')
    .in('phone_e164', variants.length ? variants : [''])
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  return data || null;
}

/**
 * Registra uma solicitacao de telefone nao autorizado numa sessao propria
 * (status 'unauthorized'), sem enviar resposta, ajuda automatica ou chamar a IA.
 * Reutiliza a sessao de solicitacoes do mesmo telefone quando ja existe.
 */
async function recordUnauthorizedWhatsappRequest(
  deviceId: string,
  ownerEmail: string,
  chat: ChatCtx,
  variants: string[],
) {
  const nowIso = new Date().toISOString();
  try {
    const existing = await findUnauthorizedWhatsappSession(deviceId, ownerEmail, variants);
    if (existing?.id) {
      const upd = await db
        .from('whatsapp_sessions')
        .update({
          message_count: Number(existing.message_count || 0) + 1,
          last_message_at: nowIso,
          chat_name: existing.chat_name || chat.chatName || '',
        })
        .eq('id', existing.id)
        .select('*')
        .single();
      if (upd.data) return upd.data;
      return existing;
    }
    const ins = await db
      .from('whatsapp_sessions')
      .insert({
        device_id: deviceId,
        owner_email: ownerEmail,
        phone_e164: chat.chatId,
        chat_type: chat.chatType,
        chat_name: chat.chatName || '',
        title: 'Solicita\u00e7\u00e3o n\u00e3o autorizada',
        status: 'unauthorized',
        started_at: nowIso,
        last_message_at: nowIso,
        message_count: 1,
        closed_by: '',
      })
      .select('*')
      .single();
    if (ins.data) return ins.data;
    return await findUnauthorizedWhatsappSession(deviceId, ownerEmail, variants);
  } catch (_) {
    return null;
  }
}

/**
 * Grava/atualiza a sessao do WhatsApp na pasta CanalQb_AI/sessoes/ do Drive
 * pessoal do usuario dono. Arquivo:
 *   - direto: whatsapp-<telefone>.json
 *   - grupo:  whatsapp-grupo-<id>.json
 */
async function syncWhatsappSessionToDrive(
  drv: any,
  allowedRow: any,
  chat: ChatCtx,
  session: any,
  userText: string,
  botReply: string,
  model: string,
  opts?: {
    closeInfo?: { closedBy: string; closedAt: string };
    replyMode?: 'text' | 'audio' | 'document';
    audioFileId?: string;
    mediaFileId?: string;
    mediaType?: string;
  },
): Promise<string> {
  try {
    if (!drv?.access || !drv?.conn?.root_folder_id) return '';
    const sessFolderId = await ensureSubfolder(drv, String(drv.conn.root_folder_id), 'sessoes');
    if (!sessFolderId) return '';

    const filename = chat.chatType === 'group'
      ? `whatsapp-grupo-${sanitizeId(chat.chatId, 60) || 'grupo'}.json`
      : `whatsapp-${sanitizeId(chat.chatId, 40) || 'contato'}.json`;
    const existing = await readDriveJsonFile(drv, sessFolderId, filename);
    const nowIso = new Date().toISOString();
    const label = chat.chatType === 'group'
      ? `Grupo ${chat.chatName || chat.chatId}`
      : (allowedRow?.label ? `${allowedRow.label} (${chat.chatId})` : chat.chatId);

    let prevSessions: any[] = Array.isArray(existing?.sessions) ? existing.sessions : [];
    // Migra o formato antigo (messages no topo) para uma sessao legada fechada.
    if (!prevSessions.length && Array.isArray(existing?.messages) && existing.messages.length) {
      prevSessions = [{
        id: 'legacy',
        status: 'closed',
        started_at: existing.created_at || nowIso,
        closed_at: existing.updated_at || nowIso,
        closed_by: 'system',
        message_count: existing.messages.length,
        messages: existing.messages,
      }];
    }

    const sessionId = String(session?.id || '');
    const idx = prevSessions.findIndex((s: any) => String(s?.id || '') === sessionId);
    const base = idx >= 0 ? prevSessions[idx] : {
      id: sessionId,
      status: 'active',
      started_at: session?.started_at || nowIso,
      message_count: 0,
      messages: [],
    };
    const prevMsgs = Array.isArray(base.messages) ? base.messages : [];
    const userEntry: any = {
      role: 'user',
      content: userText,
      ts: nowIso,
      channel: 'whatsapp',
    };
    if (chat.chatType === 'group') {
      userEntry.sender = chat.senderName || chat.senderPhone;
      userEntry.sender_phone = chat.senderPhone;
    }
    if (opts?.mediaFileId) {
      userEntry.media_file_id = opts.mediaFileId;
      userEntry.media_type = opts.mediaType || 'image';
    }
    const assistantEntry: any = {
      role: 'assistant',
      content: botReply,
      model: opts?.closeInfo ? 'system' : model,
      ts: nowIso,
      channel: 'whatsapp',
      reply_mode: opts?.replyMode || 'text',
      preferred_reply_mode: session?.reply_mode_pref || '',
    };
    if (opts?.audioFileId) assistantEntry.audio_file_id = opts.audioFileId;
    const nextMsgs = [...prevMsgs, userEntry, assistantEntry].slice(-80);

    const entry = {
      ...base,
      id: sessionId,
      status: opts?.closeInfo ? 'closed' : 'active',
      started_at: base.started_at || session?.started_at || nowIso,
      updated_at: nowIso,
      last_message_at: nowIso,
      closed_at: opts?.closeInfo ? opts.closeInfo.closedAt : (base.closed_at || ''),
      closed_by: opts?.closeInfo ? opts.closeInfo.closedBy : (base.closed_by || ''),
      message_count: Number(base.message_count || 0) + 1,
      messages: nextMsgs,
    };
    if (idx >= 0) prevSessions[idx] = entry;
    else prevSessions.unshift(entry);
    const sessions = prevSessions.slice(0, 20);
    const active = sessions.find((s: any) => s.status === 'active');

    const doc: any = {
      title: existing?.title || `WhatsApp - ${label}`,
      channel: 'whatsapp',
      chat_type: chat.chatType,
      phone: chat.chatType === 'direct' ? chat.chatId : '',
      group_id: chat.chatType === 'group' ? chat.groupId : '',
      group_name: chat.chatType === 'group' ? chat.chatName : '',
      active_session_id: active?.id || '',
      created_at: existing?.created_at || nowIso,
      updated_at: nowIso,
      sessions,
      messages: active?.messages || [],
    };
    const up = await upsertDriveJsonFile(drv, sessFolderId, filename, doc);
    return up.ok ? String(up.id || '') : '';
  } catch (_) {
    return '';
  }
}

/**
 * Salva o audio recebido na biblioteca do Google Drive:
 *   CanalQb_AI/biblioteca/whatsapp/<contato-...|grupo-...>/<timestamp>_<remetente>_<id>.<ext>
 * e, quando houver transcricao, um .txt ao lado com o texto e metadados.
 */
async function saveAudioToLibrary(
  drv: any,
  o: {
    chatType: ChatType;
    chatId: string;
    groupId: string;
    senderPhone: string;
    senderName: string;
    waMsgId: string;
    bytes: Uint8Array;
    mimeType: string;
    transcript: string;
    tsSec?: number;
  },
): Promise<string> {
  try {
    if (!drv?.access || !drv?.conn?.root_folder_id || !o.bytes?.length) return '';
    const bibFolder = await ensureSubfolder(drv, String(drv.conn.root_folder_id), 'biblioteca');
    if (!bibFolder) return '';
    const waFolder = await ensureSubfolder(drv, bibFolder, 'whatsapp');
    if (!waFolder) return '';
    const folderName = o.chatType === 'group'
      ? `grupo-${sanitizeId(o.groupId || o.chatId, 60) || 'grupo'}`
      : `contato-${sanitizeId(o.senderPhone || o.chatId, 40) || 'desconhecido'}`;
    const subFolder = await ensureSubfolder(drv, waFolder, folderName);
    if (!subFolder) return '';

    const mime = normalizeAudioMime(o.mimeType);
    const ext = audioExtension(mime);
    const shortId = sanitizeId(o.waMsgId, 40).slice(-12) || String(Date.now());
    const base = sanitizeFilename(
      `${compactTimestamp(o.tsSec)}_${sanitizeId(o.senderPhone || 'audio', 24)}_${shortId}`,
      100,
    );
    const up = await uploadDriveBinaryFile(drv, subFolder, `${base}.${ext}`, o.bytes, mime);
    if (!up.ok || !up.id) return '';

    if (o.transcript) {
      const meta =
        `Audio recebido pelo WhatsApp\n` +
        `Data: ${new Date().toISOString()}\n` +
        `Tipo: ${o.chatType === 'group' ? 'grupo' : 'contato'}\n` +
        `Chat: ${o.chatId}\n` +
        `Remetente: ${o.senderName || o.senderPhone || 'desconhecido'} (${o.senderPhone || '-'})\n` +
        `Mensagem WhatsApp: ${o.waMsgId}\n` +
        `Arquivo: ${base}.${ext}\n\n` +
        `Transcricao:\n${o.transcript}\n`;
      await upsertDriveTextFile(drv, subFolder, `${base}.txt`, meta, 'text/plain');
    }
    return String(up.id || '');
  } catch (_) {
    return '';
  }
}

/**
 * Salva uma imagem recebida na biblioteca do Google Drive:
 *   CanalQb_AI/biblioteca/whatsapp/<contato-...|grupo-...>/<timestamp>_<remetente>_<id>.<ext>
 * e um .txt ao lado com metadados e legenda.
 */
async function saveImageToLibrary(
  drv: any,
  o: {
    chatType: ChatType;
    chatId: string;
    groupId: string;
    senderPhone: string;
    senderName: string;
    waMsgId: string;
    bytes: Uint8Array;
    mimeType: string;
    caption: string;
    tsSec?: number;
  },
): Promise<string> {
  try {
    if (!drv?.access || !drv?.conn?.root_folder_id || !o.bytes?.length) return '';
    const bibFolder = await ensureSubfolder(drv, String(drv.conn.root_folder_id), 'biblioteca');
    if (!bibFolder) return '';
    const waFolder = await ensureSubfolder(drv, bibFolder, 'whatsapp');
    if (!waFolder) return '';
    const folderName = o.chatType === 'group'
      ? `grupo-${sanitizeId(o.groupId || o.chatId, 60) || 'grupo'}`
      : `contato-${sanitizeId(o.senderPhone || o.chatId, 40) || 'desconhecido'}`;
    const subFolder = await ensureSubfolder(drv, waFolder, folderName);
    if (!subFolder) return '';

    const mime = normalizeImageMime(o.mimeType) || 'image/jpeg';
    const ext = imageExtension(mime);
    const shortId = sanitizeId(o.waMsgId, 40).slice(-12) || String(Date.now());
    const base = sanitizeFilename(
      `${compactTimestamp(o.tsSec)}_${sanitizeId(o.senderPhone || 'imagem', 24)}_${shortId}`,
      100,
    );
    const up = await uploadDriveBinaryFile(drv, subFolder, `${base}.${ext}`, o.bytes, mime);
    if (!up.ok || !up.id) return '';

    const meta =
      `Imagem recebida pelo WhatsApp\n` +
      `Data: ${new Date().toISOString()}\n` +
      `Tipo: ${o.chatType === 'group' ? 'grupo' : 'contato'}\n` +
      `Chat: ${o.chatId}\n` +
      `Remetente: ${o.senderName || o.senderPhone || 'desconhecido'} (${o.senderPhone || '-'})\n` +
      `Mensagem WhatsApp: ${o.waMsgId}\n` +
      `Arquivo: ${base}.${ext}\n\n` +
      `Legenda:\n${o.caption || '(sem legenda)'}\n`;
    await upsertDriveTextFile(drv, subFolder, `${base}.txt`, meta, 'text/plain');
    return String(up.id || '');
  } catch (_) {
    return '';
  }
}

/**
 * Salva qualquer documento/arquivo recebido na biblioteca do Google Drive:
 *   CanalQb_AI/biblioteca/whatsapp/<contato-...|grupo-...>/<timestamp>_<remetente>_<nome>
 * e um .txt ao lado com metadados e o relatorio/conteudo extraido.
 */
async function saveDocumentToLibrary(
  drv: any,
  o: {
    chatType: ChatType;
    chatId: string;
    groupId: string;
    senderPhone: string;
    senderName: string;
    waMsgId: string;
    filename: string;
    bytes: Uint8Array;
    mimeType: string;
    caption: string;
    report: string;
    tsSec?: number;
  },
): Promise<string> {
  try {
    if (!drv?.access || !drv?.conn?.root_folder_id || !o.bytes?.length) return '';
    const bibFolder = await ensureSubfolder(drv, String(drv.conn.root_folder_id), 'biblioteca');
    if (!bibFolder) return '';
    const waFolder = await ensureSubfolder(drv, bibFolder, 'whatsapp');
    if (!waFolder) return '';
    const folderName = o.chatType === 'group'
      ? `grupo-${sanitizeId(o.groupId || o.chatId, 60) || 'grupo'}`
      : `contato-${sanitizeId(o.senderPhone || o.chatId, 40) || 'desconhecido'}`;
    const subFolder = await ensureSubfolder(drv, waFolder, folderName);
    if (!subFolder) return '';

    const mime = String(o.mimeType || 'application/octet-stream').split(';')[0].trim().toLowerCase() || 'application/octet-stream';
    const shortId = sanitizeId(o.waMsgId, 40).slice(-10) || String(Date.now());
    const cleanOrig = sanitizeFilename(o.filename || 'arquivo', 80) || 'arquivo';
    const storedName = sanitizeFilename(
      `${compactTimestamp(o.tsSec)}_${sanitizeId(o.senderPhone || 'doc', 20)}_${shortId}_${cleanOrig}`,
      120,
    );
    const up = await uploadDriveBinaryFile(drv, subFolder, storedName, o.bytes, mime);
    if (!up.ok || !up.id) return '';

    const meta =
      `Arquivo recebido pelo WhatsApp\n` +
      `Data: ${new Date().toISOString()}\n` +
      `Tipo: ${o.chatType === 'group' ? 'grupo' : 'contato'}\n` +
      `Chat: ${o.chatId}\n` +
      `Remetente: ${o.senderName || o.senderPhone || 'desconhecido'} (${o.senderPhone || '-'})\n` +
      `Mensagem WhatsApp: ${o.waMsgId}\n` +
      `Arquivo original: ${o.filename || 'arquivo'}\n` +
      `Arquivo salvo: ${storedName}\n` +
      `MIME: ${mime}\n` +
      `Legenda: ${o.caption || '(sem legenda)'}\n\n` +
      `${o.report || ''}\n`;
    await upsertDriveTextFile(drv, subFolder, `${storedName}.txt`, meta.slice(0, 60000), 'text/plain');
    return String(up.id || '');
  } catch (_) {
    return '';
  }
}

/**
 * Sintetiza uma mensagem de voz nativa (OGG/Opus) chamando a Edge Function `tts`
 * (que tem orcamento de CPU proprio, cache e o encoder libopus-wasm).
 * Evita estourar o limite de CPU do whatsapp-webhook e garante o formato exigido
 * pelo WhatsApp para renderizar como gravacao de voz (voice: true).
 */
async function synthesizeVoiceNoteViaTts(
  chunks: string[],
  voice: string,
  opts?: { voice_config?: any; voice_ticket?: string; state?: any; festive_theme?: FestiveTheme },
): Promise<{ ok: boolean; bytes?: Uint8Array; mime?: string; provider?: string; error?: string; state?: any }> {
  const base = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  if (!base) return { ok: false, error: 'SUPABASE_URL nao configurada' };
  try {
    const r = await fetch(`${base}/functions/v1/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chunks,
        voice,
        format: 'ogg',
        ...(opts?.festive_theme ? { festive_theme: opts.festive_theme } : {}),
        ...(opts?.voice_config ? { voice_config: opts.voice_config } : {}),
        ...(opts?.voice_ticket ? { voice_ticket: opts.voice_ticket } : {}),
        ...(opts?.state ? { state: opts.state } : {}),
      }),
      signal: AbortSignal.timeout(90000),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      return { ok: false, error: String(j?.error || `tts HTTP ${r.status}`).slice(0, 240) };
    }
    const buf = new Uint8Array(await r.arrayBuffer());
    if (!buf.length) return { ok: false, error: 'tts retornou audio vazio' };
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    const isOgg = buf.length >= 4 && buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53;
    const isMp3 =
      ct.includes('mpeg') ||
      ct.includes('mp3') ||
      (buf.length >= 3 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) ||
      (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
    if (!isOgg && !isMp3) {
      return { ok: false, error: `tts retornou formato inesperado (${ct || 'desconhecido'})` };
    }
    const mime = isOgg ? 'audio/ogg' : 'audio/mpeg';
    const provider = String(r.headers.get('x-tts-provider') || '').trim();
    let state: any = undefined;
    try {
      const rawState = r.headers.get('x-voice-state') || '';
      if (rawState) {
        const parsed = parseCompactState(decodeURIComponent(rawState));
        if (parsed) state = parsed;
      }
    } catch (_) { /* estado emocional e opcional */ }
    return { ok: true, bytes: buf, mime, provider, state };
  } catch (e) {
    return { ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 240) };
  }
}

function resolveSenderName(val: any, senderRaw: string): string {
  const contacts = Array.isArray(val?.contacts) ? val.contacts : [];
  const variants = phoneVariants(senderRaw);
  for (const c of contacts) {
    const waId = String(c?.wa_id || c?.user_id || '').trim();
    if (!waId) continue;
    if (waId === senderRaw || variants.includes(normalizePhone(waId))) {
      return String(c?.profile?.name || '').trim().slice(0, 80);
    }
  }
  return '';
}

function resolveGroupName(val: any, m: any, groupId: string): string {
  const candidates = [
    m?.context?.group_name,
    m?.group_name,
    val?.groups?.[0]?.subject,
    val?.groups?.[0]?.name,
  ];
  for (const c of candidates) {
    const s = String(c || '').trim();
    if (s) return s.slice(0, 100);
  }
  return groupId;
}


function buildFirstHelpText(opts: {
  isGroup: boolean;
  personName: string;
  cfg: any;
  groupMention: string;
}): string {
  const who = String(opts.personName || '').trim();
  const greet = who ? `Ol\u00e1, ${who}!` : 'Ol\u00e1!';
  const triggers = cleanTriggers(opts.cfg?.triggers);
  const requireTrigger = opts.cfg?.require_trigger !== false;
  const mention = `@${cleanGroupMention(opts.groupMention || opts.cfg?.group_mention)}`;
  const lines: string[] = [];
  lines.push(`${greet} Eu sou o assistente da Intelig\u00eancia CanalQb no WhatsApp.`);
  lines.push('');
  lines.push('Como funciona esta conversa:');
  if (opts.isGroup) {
    lines.push(`\u2022 Para falar comigo no grupo, mencione ${mention} na mensagem (ex.: "${mention} qual a previs\u00e3o do tempo?").`);
  } else if (requireTrigger) {
    const list = triggers.map((t) => `"${t}"`).join(', ');
    lines.push(`\u2022 Para falar comigo, comece a mensagem com um gatilho: ${list} (ex.: "${triggers[0] || 'Agente'} sua pergunta").`);
  } else {
    lines.push('\u2022 Pode enviar sua mensagem diretamente, sem precisar de gatilho.');
  }
  lines.push('\u2022 A sess\u00e3o de conversa abre automaticamente na primeira mensagem e mant\u00e9m o contexto das mensagens seguintes.');
  if (opts.isGroup) {
    lines.push(`\u2022 Para encerrar a sess\u00e3o do grupo, envie ${mention} fechar (ou encerrar, finalizar, sair, fim, close, reset).`);
  } else {
    lines.push('\u2022 Para encerrar a sess\u00e3o e come\u00e7ar do zero, envie: fechar (ou encerrar, finalizar, sair, fim, close, reset).');
  }
  lines.push('\u2022 Voc\u00ea pode escrever, enviar \u00e1udio, imagem (inclusive QR Code / c\u00f3digo de barras) ou arquivos de qualquer extens\u00e3o (CSV, PDF, XLSX, DOCX, ZIP etc.).');
  lines.push('\u2022 Comandos r\u00e1pidos: `abrir chamado ...`, `status chamado <s\u00e9rie>`, `atualizar chamado ...`, `encerrar chamado ...`, `listar chamados`, `/mcp`, `listar portais`, `/biblioteca`, `/projetos`, `/modelos`.');
  lines.push('');
  lines.push('Agora vou responder a sua mensagem.');
  return lines.join('\n');
}

async function claimFirstChatHelp(
  deviceId: string,
  ownerEmail: string,
  chat: ChatCtx,
  personName: string,
  helpChatId: string,
): Promise<{ claimed: boolean; id: string }> {
  const ins = await db
    .from('whatsapp_chat_help')
    .insert({
      device_id: deviceId,
      owner_email: ownerEmail,
      chat_type: chat.chatType,
      chat_id: helpChatId,
      phone_e164: chat.chatType === 'group' ? chat.groupId : helpChatId,
      label: String(personName || '').slice(0, 120),
    })
    .select('id')
    .single();
  if (!ins.error && ins.data?.id) return { claimed: true, id: String(ins.data.id) };
  const code = String((ins.error as any)?.code || '');
  if (code !== '23505') {
    await log(deviceId, 'error', 'whatsapp ajuda inicial claim falhou', {
      owner: ownerEmail,
      chat_type: chat.chatType,
      chat_id: helpChatId,
      error: String(ins.error?.message || 'sem id').slice(0, 200),
    });
  }
  return { claimed: false, id: '' };
}

async function releaseFirstChatHelp(id: string) {
  if (!id) return;
  try {
    await db.from('whatsapp_chat_help').delete().eq('id', id);
  } catch (_) {}
}

async function sendFirstChatHelpIfNeeded(
  deviceId: string,
  ownerEmail: string,
  chat: ChatCtx,
  personName: string,
  allowedRow: any,
  cfg: any,
  phoneNumberId: string,
  accessToken: string,
  target: string,
  graphVer: string,
  recipientType: 'individual' | 'group',
): Promise<boolean> {
  // Para conversa direta usa o numero canonico da allowlist (evita ajuda duplicada
  // quando a Meta alterna entre a variante com e sem o 9o digito brasileiro).
  const helpChatId = chat.chatType === 'group'
    ? chat.chatId
    : (String(allowedRow?.phone_e164 || '').trim() || chat.chatId);
  const claim = await claimFirstChatHelp(deviceId, ownerEmail, chat, personName, helpChatId);
  if (!claim.claimed) return false;
  if (!accessToken) {
    await releaseFirstChatHelp(claim.id);
    return false;
  }
  const helpText = buildFirstHelpText({
    isGroup: chat.chatType === 'group',
    personName,
    cfg,
    groupMention: cleanGroupMention(cfg?.group_mention),
  });
  const res = await sendWhatsAppText(phoneNumberId, accessToken, target, helpText, graphVer, recipientType);
  if (!res.ok) {
    await releaseFirstChatHelp(claim.id);
    await log(deviceId, 'warn', 'whatsapp ajuda inicial falhou', {
      owner: ownerEmail,
      chat_type: chat.chatType,
      chat_id: helpChatId,
      error: String(res.error || 'falha ao enviar').slice(0, 200),
    });
    return false;
  }
  await log(deviceId, 'info', 'whatsapp ajuda inicial enviada', {
    owner: ownerEmail,
    chat_type: chat.chatType,
    chat_id: helpChatId,
    label: String(personName || '').slice(0, 80),
  });
  return true;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  // 1. Verificacao do webhook pela Meta (GET)
  if (req.method === 'GET') {
    const u = new URL(req.url);
    const mode = u.searchParams.get('hub.mode') || '';
    const token = u.searchParams.get('hub.verify_token') || '';
    const challenge = u.searchParams.get('hub.challenge') || '';
    if (mode !== 'subscribe' || !token || !challenge) {
      return new Response('Parametros invalidos', { status: 400 });
    }
    const envToken = String(Deno.env.get('WHATSAPP_VERIFY_TOKEN') || '').trim();
    let ok = !!envToken && token === envToken;
    if (!ok) {
      const { data } = await db
        .from('whatsapp_config')
        .select('id')
        .eq('verify_token', token)
        .limit(1)
        .maybeSingle();
      ok = !!data?.id;
    }
    if (!ok) return new Response('Verify token invalido', { status: 403 });
    return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  if (req.method !== 'POST') return json({ ok: false, error: 'metodo nao suportado' }, 405);

  const rawBody = await req.text();
  let payload: any = null;
  try {
    payload = JSON.parse(rawBody);
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  const sigHeader = req.headers.get('x-hub-signature-256');
  let processed = 0;
  let queued = 0;

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const ch of changes) {
      const val = ch?.value || {};
      const phoneNumberId = String(val?.metadata?.phone_number_id || '').trim();
      const messages = Array.isArray(val?.messages) ? val.messages : [];
      if (!phoneNumberId || !messages.length) continue;

      // Roteia pelo phone_number_id para a conta pessoal (owner_email) correspondente
      const { data: cfg } = await db
        .from('whatsapp_config')
        .select('*')
        .eq('phone_number_id', phoneNumberId)
        .maybeSingle();
      if (!cfg || !cfg.owner_email) continue;

      const ownerEmail = String(cfg.owner_email).toLowerCase();
      const { data: device } = await db.from('devices').select('*').eq('id', cfg.device_id).maybeSingle();
      if (!device) continue;

      // Conecta ao Drive pessoal do dono (usado para fallback de credenciais, sessoes e biblioteca)
      const ownerDrv = await resolveOwnerDrive(device.id, ownerEmail, String(cfg.drive_client_id || ''));
      let driveCfg: any = null;
      if ((!cfg.access_token_enc || !cfg.app_secret_enc) && ownerDrv) {
        driveCfg = await readOwnerDriveWhatsappConfig(ownerDrv);
      }

      // Valida assinatura HMAC-SHA256 usando o app_secret daquela conta
      const appSecretEnc = cfg.app_secret_enc || driveCfg?.app_secret_enc || '';
      const appSecret = appSecretEnc ? await decryptWhatsappSecret(appSecretEnc) : '';
      if (appSecret) {
        const validSig = await verifyMetaSignature(rawBody, sigHeader, appSecret);
        if (!validSig) {
          await log(device.id, 'warn', 'whatsapp webhook assinatura invalida', { owner: ownerEmail, phone_number_id: phoneNumberId });
          return json({ ok: false, error: 'assinatura invalida' }, 401);
        }
      }

      const accessTokenEnc = cfg.access_token_enc || driveCfg?.access_token_enc || '';
      const accessToken = accessTokenEnc ? await decryptWhatsappSecret(accessTokenEnc) : '';
      const graphVer = cleanGraphVersion(cfg.graph_version);
      const requireTrigger = cfg.require_trigger !== false;
      const triggers = cleanTriggers(cfg.triggers);
      const replyModeCfg = cleanReplyMode(cfg.reply_mode);
      const replyVoice = cleanVoice(cfg.reply_voice);
      const groupEnabled = cfg.group_enabled !== false;
      const botPhoneDigits =
        normalizePhone(cfg.display_phone) || normalizePhone(val?.metadata?.display_phone_number) || '';
      const geminiKey = await resolveGeminiKey(device.id);

      const processChange = async () => {
        // Limpa mensagens que ficaram presas em 'processing' (ex.: limite de CPU do Edge).
        try {
          const cutoffIso = new Date(Date.now() - 3 * 60 * 1000).toISOString();
          await db
            .from('whatsapp_messages')
            .update({ status: 'error', error: 'processamento interrompido (limite de CPU/tempo)' })
            .eq('device_id', device.id)
            .eq('owner_email', ownerEmail)
            .eq('status', 'processing')
            .lt('created_at', cutoffIso);
        } catch (_) {}
        let processed = 0;
        for (const m of messages) {
        const waMsgId = String(m?.id || '').trim();
        const rawFrom = String(m?.from || '').trim();
        if (!waMsgId || !rawFrom) continue;

        const groupId = extractGroupId(m);
        const isGroup = !!groupId;
        const chatType: ChatType = isGroup ? 'group' : 'direct';
        const senderRaw = extractSenderId(m, isGroup);
        const senderPhone = normalizePhone(senderRaw) || sanitizeId(senderRaw, 80);
        if (!senderPhone) continue;
        const directPhone = normalizePhone(rawFrom);
        if (!isGroup && !directPhone) continue;

        const chatId = isGroup ? groupId : directPhone;
        const variants = isGroup ? [] : phoneVariants(directPhone);
        const senderName = resolveSenderName(val, senderRaw) || (isGroup ? senderPhone : '');
        const chatName = isGroup
          ? resolveGroupName(val, m, groupId)
          : (senderName || directPhone);
        const chat: ChatCtx = {
          chatType,
          chatId,
          chatName,
          groupId: isGroup ? groupId : '',
          senderRaw,
          senderPhone: isGroup ? senderPhone : directPhone,
          senderName,
        };
        const target = isGroup ? groupId : directPhone;
        const recipientType: 'individual' | 'group' = isGroup ? 'group' : 'individual';

        const msgType = String(m?.type || '');
        const audioObj = msgType === 'audio'
          ? (m?.audio || null)
          : (msgType === 'document' && String(m?.document?.mime_type || '').toLowerCase().startsWith('audio/')
            ? m.document
            : null);
        const isAudio = !!audioObj && !!String(audioObj?.id || '').trim();
        const imageObj = (() => {
          if (msgType === 'image' && m?.image?.id) return m.image;
          if (msgType === 'sticker' && m?.sticker?.id) return m.sticker;
          if (msgType === 'document' && m?.document?.id && String(m?.document?.mime_type || '').toLowerCase().startsWith('image/')) {
            return m.document;
          }
          return null;
        })();
        const isImage = !!imageObj && !!String(imageObj?.id || '').trim();
        const docObj = (msgType === 'document' && !isAudio && !isImage && m?.document?.id) ? m.document : null;
        const isDocFile = !!docObj && !!String(docObj?.id || '').trim();
        const docFilename = isDocFile ? (sanitizeFilename(docObj?.filename || 'arquivo', 120) || 'arquivo') : '';
        const docMimeRaw = isDocFile ? String(docObj?.mime_type || '').split(';')[0].trim().toLowerCase() : '';
        const docSizeHint = isDocFile ? (Number(docObj?.file_size || 0) || 0) : 0;
        const interactiveObj = msgType === 'interactive' ? (m?.interactive || null) : null;
        const interactiveReplyId = String(
          interactiveObj?.list_reply?.id || interactiveObj?.button_reply?.id || '',
        ).trim();
        const interactiveReplyTitle = String(
          interactiveObj?.list_reply?.title || interactiveObj?.button_reply?.title || '',
        ).trim();
        const isInteractive = msgType === 'interactive' && !!interactiveReplyId;
        const textBody = msgType === 'text'
          ? String(m?.text?.body || '').trim()
          : (isInteractive
            ? (interactiveReplyTitle || interactiveReplyId)
            : String(audioObj?.caption || imageObj?.caption || m?.document?.caption || m?.video?.caption || '').trim());
        const mediaId = isAudio
          ? String(audioObj?.id || '').trim()
          : (isImage ? String(imageObj?.id || '').trim() : (isDocFile ? String(docObj?.id || '').trim() : ''));
        const audioMime = isAudio ? String(audioObj?.mime_type || 'audio/ogg') : '';
        const imageMimeRaw = isImage ? String(imageObj?.mime_type || 'image/jpeg') : '';
        const mediaType = isAudio ? 'audio' : (isImage ? 'image' : (isDocFile ? 'document' : ''));
        let mediaMime = isAudio
          ? normalizeAudioMime(audioMime)
          : (isImage ? normalizeImageMime(imageMimeRaw) : (isDocFile ? (docMimeRaw || 'application/octet-stream') : ''));

        const baseRow: any = {
          device_id: device.id,
          owner_email: ownerEmail,
          wa_message_id: waMsgId,
          from_phone: chat.senderPhone,
          chat_type: chatType,
          group_id: chat.groupId,
          chat_id: chatId,
          sender_name: senderName,
          wa_media_id: mediaId,
          media_type: mediaType,
          media_mime: mediaMime,
        };

        // Claim atomico: a restricao unica (device_id, owner_email, wa_message_id)
        // impede que retentativas simultaneas da Meta processem a mesma mensagem duas vezes.
        const initialBodyLabel = textBody ||
          (isAudio ? '[audio]' : (isImage ? '[imagem]' : (isDocFile ? `[arquivo: ${docFilename}]` : `[${msgType || 'midia'}]`)));
        const claim = await db
          .from('whatsapp_messages')
          .insert({
            ...baseRow,
            body: initialBodyLabel.slice(0, 1000),
            status: 'processing',
          })
          .select('id')
          .single();
        if (claim.error || !claim.data?.id) {
          const code = String((claim.error as any)?.code || '');
          if (code !== '23505') {
            await log(device.id, 'error', 'whatsapp claim falhou', {
              wa_message_id: waMsgId,
              error: String(claim.error?.message || 'sem id').slice(0, 200),
            });
          }
          continue;
        }
        const rowId = String(claim.data.id);
        const updateRow = async (patch: Record<string, any>) => {
          await db.from('whatsapp_messages').update(patch).eq('id', rowId);
        };
        const showTyping = async () => {
          if (!accessToken) return;
          try {
            const tr = await sendWhatsAppTyping(phoneNumberId, accessToken, waMsgId, graphVer);
            if (!tr.ok) {
              await log(device.id, 'warn', 'whatsapp typing falhou', {
                error: String(tr.error || `HTTP ${tr.status}`).slice(0, 160),
              });
            }
          } catch (_) { /* indicador e opcional */ }
        };

        if (!cfg.enabled) {
          await updateRow({
            body: initialBodyLabel.slice(0, 1000),
            status: 'ignored_disabled',
          });
          continue;
        }

        // ---- Audio recebido: baixar, salvar na biblioteca e transcrever ----
        let audioFileId = '';
        let transcript = '';
        let audioErr = '';
        if (isAudio) {
          if (!accessToken) {
            audioErr = 'Access Token da Meta nao configurado';
          } else {
            const dl = await downloadWhatsAppMedia(mediaId, accessToken, graphVer);
            if (!dl.ok || !dl.bytes?.length) {
              audioErr = dl.error || 'falha ao baixar audio';
            } else {
              const mime = normalizeAudioMime(dl.mimeType || audioMime);
              const tsSec = Number(m?.timestamp || 0) || undefined;
              const tr = await transcribeAudio(dl.bytes, mime, geminiKey);
              if (tr.ok && tr.text) {
                transcript = tr.text;
              } else {
                audioErr = tr.error || 'falha ao transcrever audio';
              }
              // Salva todos os audios recebidos na biblioteca (mesmo de grupos/contatos nao autorizados)
              audioFileId = await saveAudioToLibrary(ownerDrv, {
                chatType,
                chatId,
                groupId: chat.groupId,
                senderPhone: chat.senderPhone,
                senderName,
                waMsgId,
                bytes: dl.bytes,
                mimeType: mime,
                transcript,
                tsSec,
              });
            }
          }
        }

        const effectiveText = isAudio ? (transcript || textBody) : textBody;
        let bodyForLog = isAudio
          ? (transcript || textBody || '[audio]')
          : (isImage
            ? (textBody || '[imagem]')
            : (isDocFile
              ? (textBody ? `[arquivo: ${docFilename}] ${textBody}` : `[arquivo: ${docFilename}]`)
              : (textBody || `[${msgType || 'midia'}]`)));

        // ---- Documento/arquivo de qualquer extensao: baixar, identificar, ler e salvar na biblioteca ----
        let docFileId = '';
        let docRead: ReadAnyFileResult | null = null;
        let docReport = '';
        let docErr = '';
        let docCodeDetections: CodeDetection[] = [];
        if (isDocFile) {
          if (!accessToken) {
            docErr = 'Access Token da Meta nao configurado';
          } else if (docSizeHint > MAX_WHATSAPP_DOC_BYTES) {
            docErr = `arquivo excede o limite de ${Math.round(MAX_WHATSAPP_DOC_BYTES / (1024 * 1024))} MB`;
            docReport =
              `[Arquivo recebido via WhatsApp]\n` +
              `Nome: ${docFilename}\n` +
              `MIME informado: ${docMimeRaw || 'desconhecido'}\n` +
              `Tamanho informado: ${(docSizeHint / (1024 * 1024)).toFixed(2)} MB\n` +
              `Leitura direta: NAO (arquivo acima do limite de ${Math.round(MAX_WHATSAPP_DOC_BYTES / (1024 * 1024))} MB para download no servidor).\n` +
              `O que e necessario para ler: envie uma amostra menor (ate ${Math.round(MAX_WHATSAPP_DOC_BYTES / (1024 * 1024))} MB) ou divida o arquivo em partes.`;
          } else {
            const dl = await downloadWhatsAppMedia(mediaId, accessToken, graphVer);
            if (!dl.ok || !dl.bytes) {
              docErr = dl.error || 'falha ao baixar arquivo';
            } else if (dl.bytes.length > MAX_WHATSAPP_DOC_BYTES) {
              docErr = `arquivo excede o limite de ${Math.round(MAX_WHATSAPP_DOC_BYTES / (1024 * 1024))} MB`;
              docReport =
                `[Arquivo recebido via WhatsApp]\n` +
                `Nome: ${docFilename}\n` +
                `MIME informado: ${dl.mimeType || docMimeRaw || 'desconhecido'}\n` +
                `Tamanho: ${(dl.bytes.length / (1024 * 1024)).toFixed(2)} MB\n` +
                `Leitura direta: NAO (acima do limite de ${Math.round(MAX_WHATSAPP_DOC_BYTES / (1024 * 1024))} MB).\n` +
                `O que e necessario para ler: envie uma amostra menor ou divida o arquivo em partes.`;
            } else {
              docRead = await readAnyFile(dl.bytes, docFilename, dl.mimeType || docMimeRaw);
              if (docRead.mime) mediaMime = docRead.mime;
              docReport = buildFileReportForAi(docRead);
              if (docRead.category === 'image') {
                try {
                  const cd = await decodeCodesFromImage(dl.bytes, docFilename, docRead.mime || dl.mimeType || docMimeRaw);
                  if (cd.codes.length) {
                    const built = await buildImageCodeReport(cd.codes);
                    if (built.report) {
                      docReport += `\n\n${built.report}`;
                      docCodeDetections = built.detections;
                    }
                  }
                } catch (_) { /* decodificacao local opcional */ }
              }
              if (!textBody && docRead.summary) {
                bodyForLog = `[arquivo: ${docFilename}] ${docRead.summary}`;
              }
              docFileId = await saveDocumentToLibrary(ownerDrv, {
                chatType,
                chatId,
                groupId: chat.groupId,
                senderPhone: chat.senderPhone,
                senderName,
                waMsgId,
                filename: docFilename,
                bytes: dl.bytes,
                mimeType: docRead.mime || dl.mimeType || docMimeRaw || 'application/octet-stream',
                caption: textBody,
                report: docReport,
                tsSec: Number(m?.timestamp || 0) || undefined,
              });
            }
          }
        }

        // ---- Imagem recebida: baixar e salvar na biblioteca ----
        let imageFileId = '';
        let imageBytes: Uint8Array | null = null;
        let imageMime = imageMimeRaw ? normalizeImageMime(imageMimeRaw) : '';
        let imageErr = '';
        if (isImage) {
          if (!accessToken) {
            imageErr = 'Access Token da Meta nao configurado';
          } else {
            const dl = await downloadWhatsAppMedia(mediaId, accessToken, graphVer);
            if (!dl.ok || !dl.bytes?.length) {
              imageErr = dl.error || 'falha ao baixar imagem';
            } else if (dl.bytes.length > MAX_IMAGE_BYTES) {
              imageErr = 'imagem maior que 5 MB';
            } else {
              const mime = normalizeImageMime(dl.mimeType) || normalizeImageMime(imageMimeRaw);
              if (!mime) {
                imageErr = `formato de imagem nao suportado (${dl.mimeType || imageMimeRaw || 'desconhecido'})`;
              } else {
                imageBytes = dl.bytes;
                imageMime = mime;
                imageFileId = await saveImageToLibrary(ownerDrv, {
                  chatType,
                  chatId,
                  groupId: chat.groupId,
                  senderPhone: chat.senderPhone,
                  senderName,
                  waMsgId,
                  bytes: dl.bytes,
                  mimeType: mime,
                  caption: textBody,
                  tsSec: Number(m?.timestamp || 0) || undefined,
                });
              }
            }
          }
        }

        // ---- Decodificacao local de QR Code / codigo de barras em imagens (PNG/JPEG ate 4 MP) ----
        let imageCodeReport = '';
        let imageCodeDetections: CodeDetection[] = [];
        if (isImage && imageBytes && imageMime) {
          try {
            const cd = await decodeCodesFromImage(imageBytes, `imagem.${imageExtension(imageMime)}`, imageMime);
            if (cd.codes.length) {
              const built = await buildImageCodeReport(cd.codes);
              imageCodeReport = built.report;
              imageCodeDetections = built.detections;
            }
          } catch (_) { /* decodificacao local opcional; visao continua analisando a imagem */ }
        }
        const localCodeDetections = isImage ? imageCodeDetections : (isDocFile ? docCodeDetections : []);

        const mediaFileId = docFileId || imageFileId;
        const mediaErr = audioErr || imageErr || docErr;

        // ---- Autorizacao / bloqueio / banimento / grupo ----
        let allowed: any = null;
        if (!isGroup) {
          const { data: allowedRow } = await db
            .from('whatsapp_allowed_numbers')
            .select('*')
            .eq('device_id', device.id)
            .eq('owner_email', ownerEmail)
            .in('phone_e164', variants)
            .maybeSingle();
          const accStatus = String(allowedRow?.access_status || '').trim().toLowerCase();
          if (allowedRow && (accStatus === 'banned' || accStatus === 'blocked' || allowedRow.is_active === false)) {
            const stCode = accStatus === 'banned' ? 'ignored_banned' : 'ignored_blocked';
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              audio_file_id: audioFileId,
              audio_transcript: transcript.slice(0, 4000),
              media_file_id: mediaFileId,
              media_type: mediaType,
              media_mime: mediaMime,
              status: stCode,
              error: mediaErr.slice(0, 300),
            });
            await log(device.id, 'info', `whatsapp mensagem ignorada (${stCode})`, {
              owner: ownerEmail,
              chat_id: chatId,
              wa_message_id: waMsgId,
            });
            continue;
          }
          allowed = allowedRow || null;
          if (!allowed) {
            const reqSession = await recordUnauthorizedWhatsappRequest(device.id, ownerEmail, chat, variants);
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              audio_file_id: audioFileId,
              audio_transcript: transcript.slice(0, 4000),
              media_file_id: mediaFileId,
              media_type: mediaType,
              media_mime: mediaMime,
              session_id: reqSession?.id || null,
              status: 'registered_unauthorized',
              error: mediaErr.slice(0, 300),
            });
            await log(device.id, 'info', 'whatsapp solicitacao nao autorizada registrada', {
              owner: ownerEmail,
              chat_type: chatType,
              chat_id: chatId,
              session_id: reqSession?.id || '',
              wa_message_id: waMsgId,
            });
            continue;
          }
        } else {
          if (!groupEnabled) {
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              audio_file_id: audioFileId,
              audio_transcript: transcript.slice(0, 4000),
              media_file_id: mediaFileId,
              media_type: mediaType,
              media_mime: mediaMime,
              status: 'ignored_group_disabled',
              error: mediaErr.slice(0, 300),
            });
            continue;
          }

          // ---- Moderacao automatica de grupo (3 strikes -> remocao) + clonagem por lotacao ----
          try {
            const { data: mg } = await db
              .from('whatsapp_groups')
              .select('*')
              .eq('device_id', device.id)
              .eq('owner_email', ownerEmail)
              .eq('meta_group_id', groupId)
              .maybeSingle();
            if (mg) {
              // Herda sempre as regras do grupo original quando for um clone
              let ruleSource = mg;
              if (mg.parent_group_id) {
                const { data: masterRow } = await db
                  .from('whatsapp_groups')
                  .select('*')
                  .eq('id', mg.parent_group_id)
                  .maybeSingle();
                if (masterRow) ruleSource = { ...mg, ...masterRow, id: mg.id, name: mg.name, meta_group_id: mg.meta_group_id };
              }
              // Registra membro ativo e verifica lotacao para clonagem automatica
              if (fromPhone) {
                await db.from('whatsapp_group_members').upsert({
                  group_id: mg.id,
                  phone_e164: fromPhone,
                  display_name: senderName || fromPhone,
                  status: 'active',
                  updated_at: new Date().toISOString(),
                }, { onConflict: 'group_id,phone_e164' });
                const { count: activeMembers } = await db
                  .from('whatsapp_group_members')
                  .select('id', { count: 'exact', head: true })
                  .eq('group_id', mg.id)
                  .neq('status', 'removed');
                const realCnt = Math.max(Number(mg.member_count || 1), Number(activeMembers || 0) + 1);
                if (realCnt !== Number(mg.member_count || 0)) {
                  await db.from('whatsapp_groups').update({
                    member_count: realCnt,
                    is_full: realCnt >= Number(ruleSource.max_members || 1024),
                    updated_at: new Date().toISOString(),
                  }).eq('id', mg.id);
                }
                if (realCnt >= Number(ruleSource.max_members || 1024)) {
                  await ensureCloneIfFull(mg.id, { phoneId: phoneNumberId, accessToken, graphVersion: graphVer });
                }
              }

              const textToCheck = String(bodyForLog || transcript || '').trim();
              const modEval = evaluateGroupMessageModeration(ruleSource, textToCheck);
              if (modEval.violated && fromPhone) {
                const strikeRes = await applyGroupModerationStrike({
                  group: ruleSource,
                  phoneE164: fromPhone,
                  displayName: senderName || '',
                  category: modEval.category,
                  reason: modEval.reason,
                  messageExcerpt: textToCheck,
                  metaAuth: { phoneId: phoneNumberId, accessToken, graphVersion: graphVer },
                });
                if (accessToken) {
                  await sendWhatsAppText(phoneNumberId, accessToken, target, strikeRes.noticeText, graphVer, recipientType);
                }
                await updateRow({
                  body: bodyForLog.slice(0, 1000),
                  reply: strikeRes.noticeText,
                  status: strikeRes.removed ? 'group_member_removed' : `group_strike_${strikeRes.strikeNumber}`,
                  model: 'group_moderation',
                });
                await log(device.id, 'warn', 'whatsapp moderacao de grupo acionada', {
                  owner: ownerEmail,
                  group_id: groupId,
                  phone: fromPhone,
                  strike: strikeRes.strikeNumber,
                  removed: strikeRes.removed,
                  category: modEval.category,
                });
                continue;
              }
            }
          } catch (_) { /* moderacao nao pode derrubar o webhook */ }
        }

        // ---- Anti-spam: 10 mensagens seguidas em 1 minuto -> punicao de 15 minutos ----
        if (!isGroup) {
          const nowMs = Date.now();
          const cooldownMs = allowed?.cooldown_until ? Date.parse(String(allowed.cooldown_until)) : 0;
          let inCooldown = !!(cooldownMs && cooldownMs > nowMs);
          if (!inCooldown) {
            const fifteenMinAgoIso = new Date(nowMs - 15 * 60 * 1000).toISOString();
            const { data: recentPunish } = await db
              .from('whatsapp_messages')
              .select('id, created_at')
              .eq('device_id', device.id)
              .eq('owner_email', ownerEmail)
              .in('from_phone', variants)
              .eq('status', 'punished_15m_notified')
              .gte('created_at', fifteenMinAgoIso)
              .limit(1);
            if (recentPunish && recentPunish.length > 0) inCooldown = true;
          }
          if (inCooldown) {
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              status: 'punished_15m',
              error: 'Punicao anti-spam ativa (15 min)',
            });
            continue;
          }
          const oneMinAgoIso = new Date(nowMs - 60 * 1000).toISOString();
          const { count: recentCount } = await db
            .from('whatsapp_messages')
            .select('id', { count: 'exact', head: true })
            .eq('device_id', device.id)
            .eq('owner_email', ownerEmail)
            .in('from_phone', variants)
            .gte('created_at', oneMinAgoIso);
          if (Number(recentCount || 0) >= 10) {
            const untilIso = new Date(nowMs + 15 * 60 * 1000).toISOString();
            if (allowed?.id) {
              try {
                await db
                  .from('whatsapp_allowed_numbers')
                  .update({ cooldown_until: untilIso, cooldown_notified_at: new Date(nowMs).toISOString() })
                  .eq('id', allowed.id);
              } catch (_) { /* coluna opcional antes da migracao 0033 */ }
            }
            const warnText = 'Você enviou 10 ou mais mensagens em menos de 1 minuto. Por segurança, seu atendimento foi pausado temporariamente e você só poderá enviar novas mensagens depois de 15 minutos.';
            await sendWhatsAppText(phoneNumberId, accessToken, target, warnText, graphVer, recipientType);
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              reply: warnText,
              status: 'punished_15m_notified',
              error: 'Flood detectado (10+ msgs/min) -> punicao 15 min',
            });
            await log(device.id, 'warn', 'whatsapp punicao anti-spam 15 min aplicada', {
              owner: ownerEmail,
              chat_id: chatId,
              recent_count: recentCount,
              cooldown_until: untilIso,
            });
            continue;
          }
        }

        const personName = isGroup
          ? (senderName || chat.senderPhone)
          : (String(allowed?.label || '').trim() || senderName || directPhone);

        if (!isAudio && !isImage && !isDocFile && !isInteractive && msgType !== 'text') {
          await updateRow({
            body: `[${msgType || 'midia'}]`,
            media_file_id: mediaFileId,
            media_type: mediaType,
            media_mime: mediaMime,
            status: 'ignored_non_text',
          });
          continue;
        }

        // ---- Gatilho / mencao @ ----
        // Imagem ou arquivo sem legenda: usa como pergunta a ultima mensagem de texto recente do mesmo chat
        // (ex.: o usuario escreveu "analise esse arquivo" ou "fale sobre essa imagem" e enviou em seguida).
        let imagePromptFromPrev = '';
        if ((isImage || isDocFile) && !textBody) {
          try {
            const sinceIso = new Date(Date.now() - 180 * 1000).toISOString();
            const { data: recent } = await db
              .from('whatsapp_messages')
              .select('body, status, created_at')
              .eq('device_id', device.id)
              .eq('owner_email', ownerEmail)
              .eq('chat_id', chatId)
              .gte('created_at', sinceIso)
              .in('status', ['processing', 'replied', 'error', 'ignored_no_trigger'])
              .order('created_at', { ascending: false })
              .limit(8);
            for (const r of recent || []) {
              const b = String(r?.body || '').trim();
              if (!b || b.startsWith('[') || b.length > 500) continue;
              if (isCloseSessionCommand(b) || isTextModeRequest(b) || isVoiceModeRequest(b)) continue;
              imagePromptFromPrev = b;
              break;
            }
          } catch (_) {}
        }
        const triggerText = ((isImage || isDocFile) && !textBody && imagePromptFromPrev) ? imagePromptFromPrev : effectiveText;
        const defaultMediaPrompt = isImage
          ? 'Analise a imagem enviada.'
          : (isDocFile ? `Analise o arquivo enviado (${docFilename}).` : 'Ol\u00e1! Como voc\u00ea pode me ajudar?');
        let userPrompt = '';
        let wantClose = false;
        if (isGroup) {
          const mention = matchGroupMention(triggerText, cfg, m, botPhoneDigits);
          if (!mention.mentioned) {
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              audio_file_id: audioFileId,
              audio_transcript: transcript.slice(0, 4000),
              media_file_id: mediaFileId,
              media_type: mediaType,
              media_mime: mediaMime,
              status: 'ignored_no_mention',
              error: mediaErr.slice(0, 300),
            });
            continue;
          }
          userPrompt = mention.cleanText || defaultMediaPrompt;
          wantClose = isCloseSessionCommand(mention.cleanText);
        } else {
          const trig = matchTrigger(triggerText, requireTrigger, triggers);
          wantClose = isCloseSessionCommand(triggerText) || (trig.matched && isCloseSessionCommand(trig.cleanText));
          if (!trig.matched && !((isImage || isDocFile) && !requireTrigger)) {
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              audio_file_id: audioFileId,
              audio_transcript: transcript.slice(0, 4000),
              media_file_id: mediaFileId,
              media_type: mediaType,
              media_mime: mediaMime,
              status: 'ignored_no_trigger',
              error: mediaErr.slice(0, 300),
            });
            continue;
          }
          userPrompt = trig.cleanText || defaultMediaPrompt;
        }

        // ---- Primeira conversa do telefone/grupo: envia ajuda antes de responder ----
        await sendFirstChatHelpIfNeeded(
          device.id,
          ownerEmail,
          chat,
          personName,
          allowed,
          cfg,
          phoneNumberId,
          accessToken,
          target,
          graphVer,
          recipientType,
        );

        // Documento que nao pode ser baixado: avisa o usuario e registra o erro.
        if (isDocFile && !docReport) {
          const errText = `Desculpe, n\u00e3o consegui baixar o arquivo "${docFilename}" agora. Pode enviar novamente?`;
          let errSendMsg = docErr || 'nao foi possivel baixar o arquivo';
          if (accessToken) {
            const r = await sendWhatsAppText(phoneNumberId, accessToken, target, errText, graphVer, recipientType);
            if (!r.ok) errSendMsg = r.error || errSendMsg;
          }
          await updateRow({
            body: bodyForLog.slice(0, 1000),
            reply: errText,
            media_file_id: mediaFileId,
            media_type: mediaType,
            media_mime: mediaMime,
            model: 'system',
            reply_mode: 'text',
            status: 'error',
            error: errSendMsg.slice(0, 300),
          });
          processed++;
          continue;
        }

        // Imagem enviada com pedido para trocar a imagem de perfil do WhatsApp
        if (isImage && imageBytes && imageMime && !isGroup && isProfileImageChangeRequest(userPrompt || bodyText || '')) {
          if (cfg && cfg.allow_agent_profile_image === false) {
            const denyTxt = 'A troca da imagem de perfil pelo WhatsApp est\u00e1 desativada em Configura\u00e7\u00f5es > WhatsApp.';
            if (accessToken) await sendWhatsAppText(phoneNumberId, accessToken, target, denyTxt, graphVer, recipientType);
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              reply: denyTxt,
              media_file_id: mediaFileId,
              media_type: mediaType,
              media_mime: mediaMime,
              model: 'system',
              reply_mode: 'text',
              status: 'replied',
            });
            processed++;
            continue;
          }
          const profRes = await updateWhatsAppBusinessProfileImage(phoneNumberId, accessToken, imageBytes, imageMime, graphVer);
          const replyTxt = profRes.ok
            ? 'Imagem de perfil do WhatsApp atualizada com sucesso!'
            : `N\u00e3o consegui atualizar a imagem de perfil do WhatsApp: ${profRes.error || 'erro na Meta API'}.`;
          if (profRes.ok) {
            try {
              await db
                .from('whatsapp_config')
                .update({
                  profile_image_file_id: mediaFileId || '',
                  profile_image_updated_at: new Date().toISOString(),
                })
                .eq('device_id', device.id)
                .eq('owner_email', ownerEmail);
            } catch (_) { /* colunas opcionais antes da migracao 0034 */ }
          }
          if (accessToken) await sendWhatsAppText(phoneNumberId, accessToken, target, replyTxt, graphVer, recipientType);
          await updateRow({
            body: bodyForLog.slice(0, 1000),
            reply: replyTxt,
            media_file_id: mediaFileId,
            media_type: mediaType,
            media_mime: mediaMime,
            model: 'whatsapp_profile_image',
            reply_mode: 'text',
            status: profRes.ok ? 'replied' : 'error',
            error: profRes.ok ? '' : String(profRes.error || '').slice(0, 300),
          });
          processed++;
          continue;
        }

        // Imagem que nao pode ser processada: avisa o usuario e registra o erro.
        if (isImage && (!imageBytes || !imageMime)) {
          const errText = 'Desculpe, n\u00e3o consegui ler a sua imagem agora. Pode enviar novamente ou descrever o que precisa?';
          let errSendMsg = imageErr || 'nao foi possivel baixar a imagem';
          if (accessToken) {
            const r = await sendWhatsAppText(phoneNumberId, accessToken, target, errText, graphVer, recipientType);
            if (!r.ok) errSendMsg = r.error || errSendMsg;
          }
          await updateRow({
            body: bodyForLog.slice(0, 1000),
            reply: errText,
            media_file_id: mediaFileId,
            media_type: mediaType,
            media_mime: mediaMime,
            model: 'system',
            reply_mode: 'text',
            status: 'error',
            error: errSendMsg.slice(0, 300),
          });
          processed++;
          continue;
        }

        // Audio que nao pode ser ouvido: avisa o usuario e registra o erro.
        if (isAudio && !effectiveText) {
          const errText = 'Desculpe, n\u00e3o consegui ouvir o seu \u00e1udio agora. Pode enviar novamente ou escrever a mensagem?';
          let errSent = false;
          let errSendMsg = audioErr || 'nao foi possivel transcrever o audio';
          if (accessToken) {
            const r = await sendWhatsAppText(phoneNumberId, accessToken, target, errText, graphVer, recipientType);
            errSent = r.ok;
            if (!r.ok) errSendMsg = r.error || errSendMsg;
          }
          await updateRow({
            body: '[audio]',
            reply: errText,
            audio_file_id: audioFileId,
            media_file_id: mediaFileId,
            media_type: mediaType,
            media_mime: mediaMime,
            model: 'system',
            reply_mode: 'text',
            status: 'error',
            error: errSendMsg.slice(0, 300),
          });
          processed++;
          continue;
        }

        // ---- Imagem enviada pelo WhatsApp para abrir ou anexar a um chamado ----
        if (isImage && userPrompt) {
          const tUserKey = String(ownerEmail || 'default').trim().toLowerCase() || 'default';
          const imgUrl = imageFileId ? `https://drive.google.com/file/d/${imageFileId}/view` : '';
          const imgName = `chamado_${Date.now()}.${imageExtension(imageMime || 'image/jpeg')}`;
          const openWithImg = parseWhatsAppTicketCommand(userPrompt);
          const attM = userPrompt.match(/^\s*(?:anexar|foto|imagem|enviar\s+(?:foto|imagem)|evid[e\u00ea]ncia)?\s*(?:ao\s+|no\s+|do\s+|para\s+o\s+)?chamado(?:\s+(?:da\s+)?(?:s[e\u00e9]rie|incidente))?\s+([A-Za-z0-9._-]{3,40})(?:[\s,;:.\-]+([\s\S]+))?$/i);
          if (openWithImg && openWithImg.action === 'open') {
            const rOpen = await openTicketFromWhatsApp(device.id, tUserKey, openWithImg, personName || '');
            let attNote = '';
            if (rOpen.ok && rOpen.monitor) {
              await attachMediaToTicket(device.id, tUserKey, rOpen.monitor.id, {
                name: imgName,
                url: imgUrl,
                drive_id: imageFileId || '',
                mime: imageMime || 'image/jpeg',
                source: 'whatsapp',
                caption: userPrompt.slice(0, 260),
              }).catch(() => null);
              attNote = `\n\n*Imagem anexada ao chamado*${imgUrl ? `: ${imgUrl}` : ''} (pronta para subir no bot\u00e3o *Escolha* da tela Solicitar do portal de chamados).`;
            }
            const imgReply = rOpen.reply + attNote;
            let sentOk = false;
            let sendErr = '';
            if (accessToken) {
              const sr = await sendWhatsAppText(phoneNumberId, accessToken, target, imgReply, graphVer, recipientType);
              sentOk = sr.ok;
              sendErr = sr.ok ? '' : String(sr.error || 'falha ao enviar').slice(0, 300);
            }
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              reply: imgReply,
              model: 'ticket-monitor',
              reply_mode: 'text',
              media_file_id: mediaFileId,
              media_type: mediaType,
              media_mime: mediaMime,
              status: sentOk ? 'replied' : 'error',
              error: sentOk ? '' : sendErr,
            });
            processed++;
            continue;
          } else if (attM) {
            const qRef = attM[1].trim();
            const cap = String(attM[2] || '').trim();
            const rAtt = await attachMediaToTicket(device.id, tUserKey, qRef, {
              name: imgName,
              url: imgUrl,
              drive_id: imageFileId || '',
              mime: imageMime || 'image/jpeg',
              source: 'whatsapp',
              caption: cap,
            });
            const attReply = rAtt.ok
              ? `*Imagem anexada ao chamado ${rAtt.monitor?.serial || qRef}!*${imgUrl ? `\nLink: ${imgUrl}` : ''}\nJ\u00e1 aparece na sidebar de Acompanhamento (pronta para anexar no bot\u00e3o *Escolha* da tela Solicitar do portal de chamados).`
              : `N\u00e3o encontrei o chamado *${qRef}* para anexar a imagem. Envie \`listar chamados\` ou \`abrir chamado zebra serie ${qRef} <defeito>\` com a foto.`;
            let sentOk = false;
            let sendErr = '';
            if (accessToken) {
              const sr = await sendWhatsAppText(phoneNumberId, accessToken, target, attReply, graphVer, recipientType);
              sentOk = sr.ok;
              sendErr = sr.ok ? '' : String(sr.error || 'falha ao enviar').slice(0, 300);
            }
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              reply: attReply,
              model: 'ticket-monitor',
              reply_mode: 'text',
              media_file_id: mediaFileId,
              media_type: mediaType,
              media_mime: mediaMime,
              status: sentOk ? 'replied' : 'error',
              error: sentOk ? '' : sendErr,
            });
            processed++;
            continue;
          }
        }

        // ---- Portais persistentes (Diretriz 8): credenciais autorizadas do dispositivo/conta OAuth ----
        const persistentPortals = await loadPersistentPortals(device.id, ownerEmail).catch(() => []);

        // ---- Analise operacional e relatorio automatico de chamados/pecas/indicadores ----
        const waAnalyticsQ = (!isImage && !isDocFile && userPrompt) ? detectTicketAnalyticsQuery(userPrompt) : null;
        if (waAnalyticsQ) {
          const tUserKey = String(ownerEmail || 'default').trim().toLowerCase() || 'default';
          let aReply = '';
          try {
            const loaded = await loadAllTicketsForAnalytics(device.id, tUserKey, ownerDrv);
            const rep = computeTicketAnalytics(loaded.records, waAnalyticsQ, loaded.sources);
            aReply = formatTicketAnalyticsWhatsApp(rep);
          } catch (ae: any) {
            aReply = `Erro ao gerar relat\u00f3rio de chamados: ${String(ae?.message || ae).slice(0, 200)}`;
          }
          let aSentOk = false;
          let aSendErr = '';
          if (accessToken && aReply) {
            const sendRes = await sendWhatsAppText(phoneNumberId, accessToken, target, aReply, graphVer, recipientType);
            aSentOk = sendRes.ok;
            aSendErr = sendRes.ok ? '' : String(sendRes.error || 'falha ao enviar').slice(0, 300);
          } else if (!accessToken) {
            aSendErr = 'Access Token da Meta nao configurado';
          }
          await updateRow({
            body: bodyForLog.slice(0, 1000),
            reply: aReply,
            model: 'ticket-analytics',
            reply_mode: 'text',
            status: aSentOk ? 'replied' : 'error',
            error: aSentOk ? '' : aSendErr,
          });
          processed++;
          continue;
        }

        // ---- Helper: E-mail dono do chamado (perfil do numero -> login do portal de chamados -> OAuth vinculado) ----
        const supportPortalRec = persistentPortals.find((p) => String(p.kind || '').toLowerCase() === 'support_portal')
          || persistentPortals.find((p) => /#\/(?:user\/login|app\/requests)/i.test(String(p.url || '')))
          || persistentPortals.find((p) => /chamado|suporte|ticket/i.test(String(p.slug || p.name || '')));
        const senderOauthEmail = String(allowed?.linked_oauth_email || '').trim().toLowerCase();
        const senderPortalEmail = String(allowed?.portal_email || '').trim().toLowerCase();
        const senderContactName = String(allowed?.contact_name || '').trim();
        const portalOwnerEmail = senderPortalEmail || String(supportPortalRec?.username || '').trim();
        const effectiveTicketUserKey = senderOauthEmail || String(ownerEmail || 'default').trim().toLowerCase() || 'default';

        const formatFullTicketDetail = (mon: any, events: any[], drvTkt: any): string => {
          const code = String(mon?.incident_number || mon?.protocolo || mon?.serial || drvTkt?.data?.serie || mon?.id || '').trim();
          const d = (drvTkt && drvTkt.data && typeof drvTkt.data === 'object') ? drvTkt.data : {};
          const lines: string[] = [];
          const title = String(drvTkt?.title || mon?.title || `Chamado #${code}`).trim();
          lines.push(`*${title}*`);
          lines.push(`Status atual: *${mon?.status || 'Monitorando'}*`);
          if (portalOwnerEmail) lines.push(`Dono (Portal de Chamados): ${portalOwnerEmail}`);
          const dtOpen = drvTkt?.createdAt || mon?.created_at || '';
          if (dtOpen) {
            try { lines.push(`Data de abertura: ${new Date(dtOpen).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}`); } catch (_) {}
          }
          const serie = String(d.serie || mon?.serial || '').trim();
          if (serie) lines.push(`Série: \`${serie}\`${mon?.brand ? ` (${mon.brand})` : ''}`);
          const inc = String(d.numero_incidente || mon?.incident_number || '').trim();
          if (inc) lines.push(`Número do Incidente: ${inc}`);
          const prot = String(d.protocolo || mon?.protocolo || '').trim();
          if (prot) lines.push(`Protocolo: ${prot}`);
          if (d.contato) lines.push(`Contato no local: ${d.contato}`);
          if (d.tel) lines.push(`Tel.: ${d.tel}`);
          if (d.contato2) lines.push(`Segundo contato: ${d.contato2}`);
          if (d.cnpj) lines.push(`CNPJ: ${d.cnpj}`);
          if (d.defeito || mon?.problem) lines.push(`Problema / Defeito: ${d.defeito || mon?.problem}`);
          if (d.descricao && d.descricao !== d.defeito) lines.push(`Descrição: ${d.descricao}`);
          if (d.testes) lines.push(`Testes Realizados: ${d.testes}`);
          if (d.departamento) lines.push(`Departamento: ${d.departamento}`);
          if (typeof d.backup === 'boolean') lines.push(`Desvio/Backup ativado: ${d.backup ? 'Sim' : 'Não'}`);
          if (d.horario) lines.push(`Horário de atendimento: ${d.horario}`);
          const localEnd = String(d.endereco || d.local || mon?.unit || '').trim();
          if (localEnd) lines.push(`Local / Endereço: ${localEnd}`);
          if (d.complemento) lines.push(`Complemento: ${d.complemento}`);
          if (typeof d.integracao === 'boolean') lines.push(`Integração/Liberação: ${d.integracao ? 'Sim' : 'Não'}`);
          if (typeof d.presencial === 'boolean') lines.push(`Atendimento Presencial: ${d.presencial ? 'Sim' : 'Não'}`);
          if (d.solucao) lines.push(`Solução: ${d.solucao}`);
          if (d.data_solucao) lines.push(`Data de solução: ${d.data_solucao}`);
          if (!Object.keys(d).length && drvTkt?.script) {
            lines.push('');
            lines.push(String(drvTkt.script).trim().slice(0, 1400));
          }
          lines.push('');
          lines.push('*Histórico:*');
          let step = 1;
          lines.push(`${step++}. *Abertura do chamado* — ${d.defeito || mon?.problem || title || 'Solicitação registrada.'}`);
          for (const ev of (events || []).slice(-6)) {
            const dt = ev.created_at ? new Date(ev.created_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '';
            const msg = String(ev.message || ev.content || ev.title || ev.event_type || 'Atualização').trim().slice(0, 140);
            lines.push(`${step++}. ${dt ? `[${dt}] ` : ''}${msg}`);
          }
          lines.push(`${step}. *Status atual:* ${mon?.status || 'Monitorando'}`);
          return lines.join('\n');
        };

        // ---- Helper: Lista Interativa de Chamados (Meta Cloud API List Message, paginacao ate 10 opcoes) ----
        const sendTicketsInteractivePage = async (
          monitors: any[],
          pageIdx: number,
        ): Promise<{ sent: boolean; err: string; logReply: string }> => {
          const safeMonitors = Array.isArray(monitors) ? monitors : [];
          const portalNames = persistentPortals.map((p) => p.name).filter(Boolean);
          const ownerLabel = portalOwnerEmail || ownerEmail;
          if (isGroup || !accessToken || !safeMonitors.length) {
            const baseList = formatTicketListWhatsApp(safeMonitors);
            const footerTxt = [
              portalOwnerEmail ? `Portal de Chamados: ${portalOwnerEmail}` : `Conta OAuth vinculada: ${ownerEmail}`,
              portalNames.length ? `Portais ativos (${portalNames.length}): ${portalNames.join(', ')}` : '',
            ].filter(Boolean).join('\n');
            const fullTxt = footerTxt ? `${baseList}\n\n_${footerTxt}_` : baseList;
            if (!accessToken) return { sent: false, err: 'Access Token da Meta nao configurado', logReply: fullTxt };
            const sr = await sendWhatsAppText(phoneNumberId, accessToken, target, fullTxt, graphVer, recipientType);
            return { sent: sr.ok, err: sr.ok ? '' : String(sr.error || 'falha ao enviar'), logReply: fullTxt };
          }
          const hasMorePages = safeMonitors.length > 10;
          const pageSize = hasMorePages ? 9 : 10;
          const totalPages = Math.max(1, Math.ceil(safeMonitors.length / pageSize));
          const p = Math.max(0, Math.min(pageIdx, totalPages - 1));
          const slice = safeMonitors.slice(p * pageSize, (p + 1) * pageSize);
          const rows = slice.map((mon: any) => {
            const code = String(mon.incident_number || mon.protocolo || mon.serial || mon.id || '').trim();
            const title = `Chamado #${code}`.slice(0, 24);
            const st = String(mon.status || 'Em andamento').trim();
            const extra = [mon.brand || mon.model || '', mon.unit || ''].filter(Boolean).join(' ');
            const desc = `${st}${extra ? ` · ${extra}` : ''} — Consultar historico`.slice(0, 72);
            return { id: `chamado_id_${mon.id}`, title, description: desc };
          });
          if (hasMorePages) {
            const nextPage = (p + 1) % totalPages;
            rows.push({
              id: `chamado_page_${nextPage}`,
              title: nextPage === 0 ? 'Voltar ao inicio' : 'Proximos chamados',
              description: `Pagina ${p + 1}/${totalPages} (${safeMonitors.length} chamados no total)`,
            });
          }
          const bodyTxt =
            `Encontrei *${safeMonitors.length}* chamado(s) (${portalOwnerEmail ? `Portal: ${portalOwnerEmail}` : ownerLabel}). Selecione abaixo para ver todos os dados e o histórico:` +
            (portalNames.length ? `\nPortais ativos: ${portalNames.join(', ')}` : '');
          const listRes = await sendWhatsAppInteractiveList(
            phoneNumberId,
            accessToken,
            target,
            {
              header: 'Consulta de chamados',
              body: bodyTxt,
              footer: totalPages > 1 ? `Pagina ${p + 1} de ${totalPages}` : 'Toque em Ver chamados',
              button: 'Ver chamados',
              sections: [{ title: 'Seus chamados', rows }],
            },
            graphVer,
          );
          if (listRes.ok) {
            return { sent: true, err: '', logReply: `[Lista interativa: ${slice.length}/${safeMonitors.length} chamados]` };
          }
          // Fallback transparente para texto se a API interativa recusar
          const fallback = formatTicketListWhatsApp(safeMonitors);
          const sr = await sendWhatsAppText(phoneNumberId, accessToken, target, fallback, graphVer, recipientType);
          return { sent: sr.ok, err: sr.ok ? '' : String(sr.error || listRes.error || 'falha ao enviar'), logReply: fallback };
        };

        // ---- Cliques interativos de chamados (List Reply / Button Reply) ----
        if (isInteractive && /^(?:chamado_id_|chamado_page_|chamado_list_)/i.test(interactiveReplyId)) {
          const tUserKey = effectiveTicketUserKey;
          let sentOk = false;
          let sendErr = '';
          let logReply = '';
          try {
            if (/^chamado_(?:page|list)_(\d+)$/i.test(interactiveReplyId)) {
              const pageNum = parseInt(interactiveReplyId.match(/(\d+)$/)?.[1] || '0', 10) || 0;
              const ls = await listMonitors(device.id, tUserKey);
              const r = await sendTicketsInteractivePage(ls.monitors || [], pageNum);
              sentOk = r.sent;
              sendErr = r.err;
              logReply = r.logReply;
            } else if (interactiveReplyId.startsWith('chamado_id_')) {
              const monId = interactiveReplyId.slice('chamado_id_'.length).trim();
              const det = await getMonitorDetail(device.id, tUserKey, monId, false);
              if (!det.ok || !det.monitor) {
                logReply = 'Chamado nao encontrado ou nao pertence a sua conta vinculada.';
                if (accessToken) {
                  const sr = await sendWhatsAppText(phoneNumberId, accessToken, target, logReply, graphVer, recipientType);
                  sentOk = sr.ok;
                  sendErr = sr.ok ? '' : String(sr.error || '');
                }
              } else {
                const mon = det.monitor;
                const events = Array.isArray(det.events) ? det.events : [];
                const code = String(mon.incident_number || mon.protocolo || mon.serial || mon.id).trim();
                const drvTkt = await findDriveTicketByQuery(ownerDrv, String(mon.serial || mon.incident_number || mon.protocolo || code)).catch(() => ({ found: false }));
                logReply = formatFullTicketDetail(mon, events, drvTkt);

                if (accessToken) {
                  const btns = [
                    { id: 'chamado_list_0', title: 'Outros chamados' },
                    { id: `chamado_id_${mon.id}`, title: 'Atualizar' },
                  ];
                  const footerOwner = portalOwnerEmail || ownerEmail;
                  if (logReply.length <= 1000 && !isGroup) {
                    const br = await sendWhatsAppInteractiveButtons(
                      phoneNumberId,
                      accessToken,
                      target,
                      { header: `Chamado #${code}`.slice(0, 60), body: logReply, footer: footerOwner, buttons: btns },
                      graphVer,
                    );
                    sentOk = br.ok;
                    sendErr = br.ok ? '' : String(br.error || '');
                  }
                  if (!sentOk) {
                    const sr = await sendWhatsAppText(phoneNumberId, accessToken, target, logReply, graphVer, recipientType);
                    sentOk = sr.ok;
                    sendErr = sr.ok ? '' : String(sr.error || '');
                    if (sentOk && !isGroup) {
                      await sendWhatsAppInteractiveButtons(
                        phoneNumberId,
                        accessToken,
                        target,
                        { body: `Ações rápidas para o chamado #${code}:`, footer: footerOwner, buttons: btns },
                        graphVer,
                      ).catch(() => {});
                    }
                  }
                } else {
                  sendErr = 'Access Token da Meta nao configurado';
                }
              }
            }
          } catch (ie: any) {
            sendErr = String(ie?.message || ie).slice(0, 200);
          }
          await updateRow({
            body: bodyForLog.slice(0, 1000),
            reply: logReply.slice(0, 4000),
            model: 'ticket-interactive',
            reply_mode: 'text',
            status: sentOk ? 'replied' : 'error',
            error: sentOk ? '' : sendErr,
          });
          processed++;
          continue;
        }

        // ---- Plugin NotebookLM + Analise/Descricao de Videos (YouTube / MCP) ----
        if (!isImage && !isDocFile && userPrompt) {
          const nbCid = cleanClientId(cfg?.drive_client_id || 'default');
          const nbRes = await runNotebookLmVideoAnalysis({
            deviceId: device.id,
            clientId: nbCid,
            prompt: userPrompt,
          }).catch(() => null);
          if (nbRes && nbRes.handled) {
            const nbReply = nbRes.reply || 'Nao foi possivel processar via NotebookLM agora.';
            let sendErr = '';
            if (accessToken) {
              const sr = await sendWhatsAppText(phoneNumberId, accessToken, target, nbReply, graphVer, recipientType);
              if (!sr.ok) sendErr = String(sr.error || 'falha ao enviar');
            }
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              reply: nbReply.slice(0, 4000),
              model: nbRes.model || 'plugin-notebooklm',
              reply_mode: 'text',
              status: sendErr ? 'error' : 'replied',
              error: sendErr,
            });
            processed++;
            continue;
          }
        }

        // ---- Chamados via WhatsApp (abrir, consultar status, atualizar, encerrar) ----
        const waTicketCmd = (!isImage && !isDocFile && userPrompt) ? parseWhatsAppTicketCommand(userPrompt) : null;
        if (waTicketCmd) {
          const tUserKey = effectiveTicketUserKey;
          if (waTicketCmd.action === 'list') {
            let sentOk = false;
            let sendErr = '';
            let logReply = '';
            try {
              const ls = await listMonitors(device.id, tUserKey);
              const r = await sendTicketsInteractivePage(ls.monitors || [], 0);
              sentOk = r.sent;
              sendErr = r.err;
              logReply = r.logReply;
            } catch (le: any) {
              sendErr = String(le?.message || le).slice(0, 200);
              logReply = `Erro ao listar chamados: ${sendErr}`;
            }
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              reply: logReply.slice(0, 4000),
              model: 'ticket-interactive',
              reply_mode: 'text',
              status: sentOk ? 'replied' : 'error',
              error: sentOk ? '' : sendErr,
            });
            processed++;
            continue;
          }
          let tReply = '';
          try {
            if (waTicketCmd.action === 'open') {
              const r = await openTicketFromWhatsApp(device.id, tUserKey, waTicketCmd, senderContactName || personName || '');
              tReply = r.reply;
            } else if (waTicketCmd.action === 'update') {
              const r = await updateTicketFromWhatsApp(device.id, tUserKey, waTicketCmd);
              tReply = r.reply;
            } else if (waTicketCmd.action === 'close') {
              const r = await closeTicketFromWhatsApp(device.id, tUserKey, waTicketCmd);
              tReply = r.reply;
            } else if (waTicketCmd.action === 'status') {
              // 1) Tenta sincronizar com portal de chamados se credencial existir
              let portalChecked = false;
              let portalFound = 0;
              let portalErr = '';
              try {
                const pKey = Deno.env.get('PORTAL_CREDENTIALS_KEY') || '';
                if (pKey) {
                  const { data: pRows } = await db
                    .from('portal_credentials')
                    .select('*')
                    .eq('device_id', device.id)
                    .eq('is_active', true)
                    .order('name');
                  const rows = pRows || [];
                  const pRow = rows.find((r: any) => String(r.kind || '').toLowerCase() === 'support_portal')
                    || rows.find((r: any) => /#\/(?:user\/login|app\/requests)/i.test(String(r.url || '')))
                    || rows.find((r: any) => /chamado|suporte|ticket/i.test(String(r.slug || r.name || '')))
                    || null;
                  if (pRow && pRow.password_ciphertext) {
                    const pwd = await decryptPortalPassword(pKey, pRow.password_ciphertext, pRow.password_iv || '');
                    const pCfg: PortalConfig = {
                      id: pRow.id,
                      name: pRow.name,
                      slug: pRow.slug,
                      url: pRow.url,
                      kind: pRow.kind,
                      username: pRow.username || '',
                      allow_self_signed: !!pRow.allow_self_signed,
                    };
                    const sr = await searchAndTrackTickets(device.id, tUserKey, pCfg, pwd, { query: waTicketCmd.query, days: 365 }).catch((e) => ({ ok: false, error: String(e?.message || e), found: 0 }));
                    portalChecked = true;
                    portalFound = Number((sr as any)?.found || 0);
                    if (!(sr as any)?.ok) portalErr = String((sr as any)?.error || '');
                  }
                }
              } catch (pe: any) {
                portalErr = String(pe?.message || pe).slice(0, 140);
              }
              // 2) Consulta banco (esp32.ticket_monitors) + Google Drive (CanalQb_AI/chamados/)
              const [mon, drvTkt] = await Promise.all([
                findMonitorByQuery(device.id, tUserKey, waTicketCmd.query),
                findDriveTicketByQuery(ownerDrv, waTicketCmd.query),
              ]);
              const parts: string[] = [];
              if (mon || drvTkt.found) {
                const det = mon ? await getMonitorDetail(device.id, tUserKey, mon.id, false) : null;
                parts.push(formatFullTicketDetail(det?.ok ? det.monitor : mon, det?.ok ? det.events : [], drvTkt));
              }
              if (!parts.length) {
                parts.push(`N\u00e3o encontrei informa\u00e7\u00f5es verificadas para *${waTicketCmd.query}* no acompanhamento nem no Google Drive.`);
              }
              if (portalChecked && portalFound === 0) {
                parts.push(
                  portalErr
                    ? `_Observa\u00e7\u00e3o: consulta ao portal de chamados retornou erro (${portalErr}). Nenhum dado foi inventado._`
                    : `_Observa\u00e7\u00e3o: a API do portal de chamados n\u00e3o retornou registros novos para ${waTicketCmd.query} nos \u00faltimos 365 dias (1 ano). Exibindo apenas os dados reais salvos no sistema._`,
                );
              }
              tReply = parts.join('\n\n');
            }
          } catch (te: any) {
            tReply = `Erro ao processar chamado: ${String(te?.message || te).slice(0, 200)}`;
          }

          let tSentOk = false;
          let tSendErr = '';
          if (accessToken && tReply) {
            const sendRes = await sendWhatsAppText(phoneNumberId, accessToken, target, tReply, graphVer, recipientType);
            tSentOk = sendRes.ok;
            tSendErr = sendRes.ok ? '' : String(sendRes.error || 'falha ao enviar').slice(0, 300);
          } else if (!accessToken) {
            tSendErr = 'Access Token da Meta nao configurado';
          }
          await updateRow({
            body: bodyForLog.slice(0, 1000),
            reply: tReply,
            model: 'ticket-monitor',
            reply_mode: 'text',
            status: tSentOk ? 'replied' : 'error',
            error: tSentOk ? '' : tSendErr,
          });
          processed++;
          continue;
        }

        // ---- Confirmacao "Sim" para abrir chamado apos deteccao de impressora (Zebra/Xerox/Lexmark) ----
        if (!isImage && !isDocFile && userPrompt && !wantClose) {
          const uFoldShort = userPrompt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
          const isYesOpen = /^(?:sim|s|pode|pode abrir|abrir|confirmar|confirmo|quero|claro|ok|yes)$/.test(uFoldShort);
          if (isYesOpen) {
            const { data: lastMsgRows } = await db
              .from('whatsapp_messages')
              .select('body,reply')
              .eq('device_id', device.id)
              .eq('chat_id', chatId)
              .eq('direction', 'in')
              .not('reply', 'is', null)
              .order('created_at', { ascending: false })
              .limit(1);
            const lastRow = lastMsgRows?.[0];
            if (lastRow && /deseja abrir um chamado\?/i.test(String(lastRow.reply || ''))) {
              const prevBody = String(lastRow.body || '').trim();
              const parsedOpen = parseWhatsAppTicketCommand('abrir chamado ' + prevBody);
              if (parsedOpen) {
                const tUserKey = String(ownerEmail || 'default').trim().toLowerCase() || 'default';
                const rOpen = await openTicketFromWhatsApp(device.id, tUserKey, parsedOpen, personName || '');
                let sentOk = false;
                let sendErr = '';
                if (accessToken) {
                  const sr = await sendWhatsAppText(phoneNumberId, accessToken, target, rOpen.reply, graphVer, recipientType);
                  sentOk = sr.ok;
                  sendErr = sr.ok ? '' : String(sr.error || 'falha ao enviar').slice(0, 300);
                }
                await updateRow({
                  body: bodyForLog.slice(0, 1000),
                  reply: rOpen.reply,
                  model: 'ticket-monitor',
                  reply_mode: 'text',
                  status: sentOk ? 'replied' : 'error',
                  error: sentOk ? '' : sendErr,
                });
                processed++;
                continue;
              }
            }
          }
        }

        // ---- Paridade Chat Web -> WhatsApp (MCPs, Portais, Biblioteca, Projetos, Modelos, Impressoras) ----
        const waParityCmd = (!isImage && !isDocFile && !wantClose && userPrompt) ? parseWhatsAppParityCommand(userPrompt) : null;
        if (waParityCmd) {
          let pRes: { handled: boolean; reply: string } = { handled: false, reply: '' };
          try {
            pRes = await runWhatsAppParityCommand(
              {
                device,
                ownerEmail: String(ownerEmail || ''),
                ownerDrv,
                clientId: String(cfg.drive_client_id || 'default'),
                replyModel: String(cfg.reply_model || device.default_model || ''),
              },
              waParityCmd,
            );
          } catch (pe: any) {
            pRes = { handled: true, reply: `Erro ao executar comando: ${String(pe?.message || pe).slice(0, 220)}` };
          }
          if (pRes.handled && pRes.reply) {
            let pSentOk = false;
            let pSendErr = '';
            if (accessToken) {
              const sendRes = await sendWhatsAppText(phoneNumberId, accessToken, target, pRes.reply, graphVer, recipientType);
              pSentOk = sendRes.ok;
              pSendErr = sendRes.ok ? '' : String(sendRes.error || 'falha ao enviar').slice(0, 300);
            } else {
              pSendErr = 'Access Token da Meta nao configurado';
            }
            await updateRow({
              body: bodyForLog.slice(0, 1000),
              reply: pRes.reply,
              model: 'wa-parity',
              reply_mode: 'text',
              status: pSentOk ? 'replied' : 'error',
              error: pSentOk ? '' : pSendErr,
            });
            processed++;
            continue;
          }
        }

        // ---- Fechamento de sessao pelo WhatsApp (ex.: "fechar", "sair", "fim") ----
        if (wantClose) {
          const activeSess = await findActiveWhatsappSession(device.id, ownerEmail, chatId, chatType, variants);
          const nowIso = new Date().toISOString();
          if (activeSess) {
            await db
              .from('whatsapp_sessions')
              .update({ status: 'closed', closed_at: nowIso, closed_by: 'user' })
              .eq('id', activeSess.id);
          }
          const confirmText = activeSess
            ? `Sess\u00e3o encerrada${personName ? `, ${personName}` : ''}. Envie uma nova mensagem quando quiser iniciar uma nova sess\u00e3o. Suas conex\u00f5es com portais e integra\u00e7\u00f5es continuam ativas.`
            : `N\u00e3o h\u00e1 sess\u00e3o ativa no momento${personName ? `, ${personName}` : ''}. Envie uma mensagem para iniciar uma nova sess\u00e3o.`;
          let closeSentOk = false;
          let closeSendErr = '';
          if (accessToken) {
            const sendRes = await sendWhatsAppText(phoneNumberId, accessToken, target, confirmText, graphVer, recipientType);
            closeSentOk = sendRes.ok;
            closeSendErr = sendRes.ok ? '' : String(sendRes.error || 'falha ao enviar').slice(0, 300);
          } else {
            closeSendErr = 'Access Token da Meta nao configurado';
          }
          const driveSessId = activeSess && closeSentOk
            ? await syncWhatsappSessionToDrive(ownerDrv, allowed, chat, activeSess, bodyForLog, confirmText, 'system', {
              closeInfo: { closedBy: 'user', closedAt: nowIso },
              replyMode: 'text',
              audioFileId,
              mediaFileId,
              mediaType: mediaType || undefined,
            })
            : '';
          await updateRow({
            body: bodyForLog.slice(0, 1000),
            reply: confirmText,
            model: 'system',
            drive_session_id: driveSessId,
            session_id: activeSess?.id || null,
            reply_mode: 'text',
            audio_file_id: audioFileId,
            audio_transcript: transcript.slice(0, 4000),
            media_file_id: mediaFileId,
            media_type: mediaType,
            media_mime: mediaMime,
            status: closeSentOk ? 'session_closed' : 'error',
            error: closeSentOk ? '' : closeSendErr,
          });
          processed++;
          continue;
        }

        // ---- Sessao de conversa por telefone/grupo (aberta automaticamente) ----
        const session = await getOrCreateActiveWhatsappSession(device.id, ownerEmail, chat, variants);

        // Pedidos de post/documento/arquivo no WhatsApp: nunca responder em audio;
        // posts completos vao para o doc-job (Master Rules 9.6) e demais arquivos
        // seguem com o texto integral do Master Rules 9.6 no system prompt.
        const isPostReq = !isImage && !isDocFile && !!effectiveText && isWhatsAppPostRequest(effectiveText);
        const isDocReq = !isImage && !isDocFile && !!effectiveText && (isDocMode('', effectiveText) || isWhatsAppDocRequest(effectiveText));
        const docLikeReq = isPostReq || isDocReq;

        // Preferencia de formato (voz/texto) por sessao, mantida durante a conversa.
        const requestText = effectiveText || ((isImage || isDocFile) ? imagePromptFromPrev : '');
        const wantsText = docLikeReq || isTextModeRequest(requestText);
        const wantsVoice = !wantsText && isVoiceModeRequest(requestText);
        let sessionPref = String(session?.reply_mode_pref || '').trim().toLowerCase();
        if (wantsText) sessionPref = 'text';
        else if (wantsVoice) sessionPref = 'audio';
        if (session?.id && sessionPref && sessionPref !== String(session.reply_mode_pref || '').trim().toLowerCase()) {
          await db.from('whatsapp_sessions').update({ reply_mode_pref: sessionPref }).eq('id', session.id);
          session.reply_mode_pref = sessionPref;
        }
        let modePref = '';
        if (wantsText) modePref = 'text';
        else if (wantsVoice) modePref = 'audio';
        else if (sessionPref === 'audio' || sessionPref === 'text') modePref = sessionPref;
        else if (replyModeCfg === 'audio') modePref = 'audio';
        else if (replyModeCfg === 'text') modePref = 'text';
        const imageTextOnly = (isImage || isDocFile) && !wantsVoice;
        const voicePromptActive = !docLikeReq && !imageTextOnly && (modePref === 'audio' || (modePref === '' && isAudio));

        // Mostra "digitando..." para o usuario (marca a mensagem como lida).
        // A Cloud API so aceita typing_indicator.type = "text"; nao existe "gravando audio".
        await showTyping();

        // ---- Motor de imagens: pesquisa na internet ou geracao por IA ----
        // Usa somente os fornecedores/tokens configurados pelo dono no Google Drive.
        // Pedidos de post/documento/arquivo nao sao desviados para busca/geracao de imagem generica.
        if (!docLikeReq && !isImage && !isDocFile && effectiveText && accessToken) {
          try {
            const imgCid = String((ownerDrv as any)?.clientId || cfg.drive_client_id || 'default');
            const imgRes = await runImageIntent(device.id, imgCid, effectiveText);
            if (imgRes && imgRes.handled) {
              const isVideo = imgRes.mode === 'video';
              const mediaTypeOut = isVideo ? 'video' : 'image';
              let sentOk = false;
              let sentErr = '';
              if (imgRes.ok && imgRes.fileId && imgRes.bytes && imgRes.bytes.length) {
                const cap = String(imgRes.caption || '').slice(0, 1000);
                const ires = isVideo
                  ? await sendWhatsAppVideo(
                    phoneNumberId, accessToken, target, imgRes.bytes, imgRes.mime || 'video/mp4', cap, graphVer, recipientType,
                  )
                  : await sendWhatsAppImage(
                    phoneNumberId, accessToken, target, imgRes.bytes, imgRes.mime || 'image/jpeg', cap, graphVer, recipientType,
                  );
                if (ires.ok) sentOk = true;
                else sentErr = ires.error || (isVideo ? 'falha ao enviar video' : 'falha ao enviar imagem');
              }
              if (!sentOk) {
                const fallback = imgRes.ok
                  ? `${imgRes.caption || (isVideo ? 'Video gerado' : 'Imagem encontrada')}${imgRes.pageUrl ? '\n' + imgRes.pageUrl : (imgRes.sourceUrl ? '\n' + imgRes.sourceUrl : '')}`.trim()
                  : (imgRes.reply || imgRes.message || 'Nao foi possivel obter a imagem agora.');
                const tres = await sendWhatsAppText(phoneNumberId, accessToken, target, fallback, graphVer, recipientType);
                if (tres.ok) { sentOk = true; sentErr = ''; }
                else sentErr = tres.error || sentErr || 'falha ao enviar texto';
              }
              const replyLog = imgRes.ok ? (imgRes.caption || (isVideo ? 'Video' : 'Imagem')) : (imgRes.reply || imgRes.message || '');
              const driveSessId = sentOk
                ? await syncWhatsappSessionToDrive(ownerDrv, allowed, chat, session, effectiveText, replyLog, imgRes.ok ? `image-engine:${imgRes.provider || ''}` : 'image-engine', {
                  replyMode: 'text',
                  audioFileId,
                  mediaFileId: imgRes.fileId || imageFileId,
                  mediaType: imgRes.fileId ? mediaTypeOut : (mediaType || undefined),
                })
                : '';
              await updateRow({
                body: bodyForLog.slice(0, 2000),
                reply: replyLog.slice(0, 4000),
                model: imgRes.ok ? `image-engine:${imgRes.provider || ''}` : 'image-engine',
                drive_session_id: driveSessId,
                session_id: session?.id || null,
                reply_mode: 'text',
                audio_file_id: audioFileId,
                audio_transcript: transcript.slice(0, 4000),
                media_file_id: imgRes.fileId || imageFileId,
                media_type: imgRes.fileId ? mediaTypeOut : mediaType,
                media_mime: imgRes.fileId ? (imgRes.mime || (isVideo ? 'video/mp4' : 'image/jpeg')) : mediaMime,
                status: sentOk ? 'replied' : 'error',
                error: sentOk ? '' : sentErr.slice(0, 300),
              });
              processed++;
              continue;
            }
          } catch (e) {
            await log(device.id, 'warn', 'whatsapp image-engine falhou', { error: e instanceof Error ? e.message : String(e) });
          }
        }

        // ---- Criacao de post/artigo completo via doc-job (Master Rules 9.6) -> arquivos no WhatsApp ----
        // Mesmo fluxo do chat do ESP32: gera HTML, MD e JSON em segundo plano e envia como documentos,
        // nunca convertendo o post em audio.
        if (isPostReq && accessToken) {
          try {
            const docCid = String((ownerDrv as any)?.clientId || cfg.drive_client_id || 'default');
            const initialState = {
              options: {},
              extra_context: '',
              calls: 0,
              repair_round: 0,
              failures: 0,
              whatsapp_delivery: {
                phone_number_id: phoneNumberId,
                target,
                recipient_type: recipientType,
                graph_ver: graphVer,
                owner_email: ownerEmail,
                person_name: personName,
                message_row_id: rowId,
                session_id: session?.id || '',
                drive_client_id: docCid,
              },
            };
            const { data: jobRow, error: jobErr } = await db
              .from('doc_jobs')
              .insert({
                device_id: device.id,
                client_id: docCid,
                kind: 'post_9_6',
                status: 'queued',
                stage: 'queued',
                progress: 0,
                prompt: effectiveText.slice(0, 8000),
                model: String(cfg.reply_model || device.default_model || '').slice(0, 160),
                state: initialState,
              })
              .select('id')
              .single();
            if (jobErr || !jobRow?.id) {
              await log(device.id, 'error', 'whatsapp doc-job insert falhou', {
                error: String(jobErr?.message || 'sem id').slice(0, 200),
                owner: ownerEmail,
              });
            } else {
              const jobId = String(jobRow.id);
              const ackText =
                `Ol\u00e1, ${personName}! Estou criando os arquivos do seu post (HTML, metadados MD e thumbnails JSON). Assim que ficarem prontos, envio aqui.`;
              await sendWhatsAppText(phoneNumberId, accessToken, target, ackText, graphVer, recipientType);
              await updateRow({
                body: bodyForLog.slice(0, 2000),
                reply: `${ackText} [doc-job:${jobId}]`.slice(0, 4000),
                model: 'doc-job',
                session_id: session?.id || null,
                reply_mode: 'document',
                audio_file_id: audioFileId,
                audio_transcript: transcript.slice(0, 4000),
                media_file_id: imageFileId,
                media_type: mediaType,
                media_mime: mediaMime,
                status: 'processing',
              });
              const base = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
              const srk = String(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
              let started = false;
              let startErr = '';
              if (base && srk) {
                for (let attempt = 0; attempt < 2 && !started; attempt++) {
                  try {
                    const cr = await fetch(`${base}/functions/v1/doc-job`, {
                      method: 'POST',
                      headers: { Authorization: `Bearer ${srk}`, 'Content-Type': 'application/json' },
                      body: JSON.stringify({ action: 'continue_internal', job_id: jobId }),
                      signal: AbortSignal.timeout(15000),
                    });
                    if (cr.ok) started = true;
                    else startErr = `HTTP ${cr.status}`;
                  } catch (e) {
                    startErr = e instanceof Error ? e.message : String(e);
                  }
                }
              } else {
                startErr = 'SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausente';
              }
              if (!started) {
                await log(device.id, 'error', 'whatsapp doc-job nao iniciou', {
                  job_id: jobId,
                  error: startErr.slice(0, 200),
                });
                await db
                  .from('doc_jobs')
                  .update({
                    status: 'error',
                    stage: 'error',
                    error: `falha ao iniciar: ${startErr}`.slice(0, 500),
                    finished_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                  })
                  .eq('id', jobId)
                  .then(() => {}, () => {});
                const failText = `Ol\u00e1, ${personName}! N\u00e3o consegui iniciar a gera\u00e7\u00e3o dos arquivos agora. Tente novamente em instantes.`;
                await sendWhatsAppText(phoneNumberId, accessToken, target, failText, graphVer, recipientType).catch(() => {});
                await updateRow({
                  body: bodyForLog.slice(0, 2000),
                  reply: failText,
                  model: 'doc-job',
                  session_id: session?.id || null,
                  reply_mode: 'text',
                  audio_file_id: audioFileId,
                  audio_transcript: transcript.slice(0, 4000),
                  media_file_id: imageFileId,
                  media_type: mediaType,
                  media_mime: mediaMime,
                  status: 'error',
                  error: `doc-job: ${startErr}`.slice(0, 300),
                });
                processed++;
                continue;
              }
              await log(device.id, 'info', 'whatsapp doc-job iniciado', { job_id: jobId, owner: ownerEmail });
              processed++;
              continue;
            }
          } catch (e) {
            await log(device.id, 'warn', 'whatsapp doc-job falhou ao iniciar', { error: e instanceof Error ? e.message : String(e) });
          }
        }

        // Historico recente das ultimas 6 trocas respondidas desta sessao
        let prevRows: any[] = [];
        if (session?.id) {
          const { data } = await db
            .from('whatsapp_messages')
            .select('body, reply, sender_name, chat_type, from_phone')
            .eq('device_id', device.id)
            .eq('owner_email', ownerEmail)
            .eq('session_id', session.id)
            .eq('status', 'replied')
            .order('created_at', { ascending: false })
            .limit(6);
          prevRows = data || [];
        }

        // Deteccao opcional de codigo de barras / QR payload enviado em texto
        const codeDet = (!isImage && !isDocFile && userPrompt) ? detectCodePayload(userPrompt) : { detected: false, kind: 'unknown', label: '', value: '', isProduct: false };
        let codeReport = '';
        if (codeDet.detected) {
          let prodLine = '';
          if (codeDet.isProduct) {
            const prod = await lookupProductByBarcode(codeDet.value).catch(() => ({ found: false }));
            if (prod.found) {
              const parts = [prod.name, prod.brand, prod.quantity].filter(Boolean);
              prodLine = `\nProduto encontrado (${prod.source}): ${parts.join(' - ')}`;
            }
          }
          codeReport =
            `[Codigo identificado na mensagem]\n` +
            `Tipo: ${codeDet.label}\n` +
            `Valor: ${codeDet.value}` +
            (codeDet.details ? `\nDetalhes: ${codeDet.details}` : '') +
            prodLine;
        }

        const isNewSessionTurn = !prevRows || prevRows.length === 0;
        const formatHint = isDocReq ? '' : ' (evite HTML)';
        let sysBase =
          'Voc\u00ea \u00e9 o agente da Intelig\u00eancia CanalQb respondendo pelo WhatsApp. ' +
          'N\u00e3o seja um assistente que conversa sobre tarefas; seja um agente que resolve tarefas. ' +
          'Fale como uma pessoa real em uma conversa de WhatsApp: natural, assertiva, direta e humana. ' +
          `Responda no mesmo idioma utilizado pelo usu\u00e1rio (padr\u00e3o: portugu\u00eas do Brasil, pt-BR), de forma clara e objetiva${formatHint}. ` +
          'EXECUTE EM VEZ DE ANUNCIAR: entregue diretamente o resultado ou a mensagem pronta, sem explicar o que vai fazer, sem narrar planos e sem repetir o pedido. ' +
          'Exemplo: se pedirem "diga bom dia para Gi", responda diretamente "Bom dia, Gi! Que seu dia seja \u00f3timo!" (NUNCA diga "Vou desejar bom dia para a Gi", "Claro, vou preparar uma mensagem" ou "Com certeza, posso fazer isso"). ' +
          'V\u00e1 direto ao ponto: evite come\u00e7ar respostas com "Ol\u00e1", "Claro", "Com certeza", "Entendi", "Perfeito" ou introdu\u00e7\u00f5es rob\u00f3ticas. ' +
          'Se faltar alguma informa\u00e7\u00e3o indispens\u00e1vel para concluir a tarefa, fa\u00e7a apenas uma pergunta objetiva. ' +
          'Responda apenas ao que foi perguntado. Nunca mencione regras, instru\u00e7\u00f5es, prompt, formato, \u00e1udio, marcadores, sess\u00e3o ou bastidores. ' +
          'Ao terminar de responder, pare: nunca ofere\u00e7a continua\u00e7\u00e3o nem pergunte se o usu\u00e1rio quer algo mais (nada de "se quiser, posso...", "posso ajudar com...", "quer que eu...", "me avise se...", "fico \u00e0 disposi\u00e7\u00e3o"), EXCETO quando identificar um produto em QR Code ou c\u00f3digo de barras (caso em que voc\u00ea DEVE perguntar se o usu\u00e1rio est\u00e1 pesquisando pre\u00e7o). ';
        if (isGroup) {
          sysBase +=
            `Voc\u00ea est\u00e1 respondendo no grupo do WhatsApp "${chatName}". ` +
            `A mensagem atual foi enviada por ${personName}. ` +
            (isDocReq
              ? 'Em pedidos de documento/arquivo, entregue apenas os blocos de c\u00f3digo com os arquivos, sem sauda\u00e7\u00e3o nem pre\u00e2mbulo. '
              : isNewSessionTurn
                ? `Como esta \u00e9 a primeira intera\u00e7\u00e3o desta sess\u00e3o, voc\u00ea pode mencionar "${personName}" de forma natural e breve, EXCETO se o pedido for entregar uma mensagem direta para outra pessoa (nesse caso, entregue a mensagem pronta direto para a pessoa destinat\u00e1ria). `
                : `Esta conversa j\u00e1 est\u00e1 em andamento: N\u00c3O repita "${personName}" nem comece com sauda\u00e7\u00f5es (como "Ol\u00e1, ${personName}!"). S\u00f3 use o nome se for um pedido/assunto totalmente novo ou para deixar claro a quem voc\u00ea responde no grupo. `) +
            'Responda de forma objetiva e direta. ';
        } else {
          sysBase +=
            `O nome/apelido do contato \u00e9 "${personName}". ` +
            (isDocReq
              ? 'Em pedidos de documento/arquivo, entregue apenas os blocos de c\u00f3digo com os arquivos, sem sauda\u00e7\u00e3o nem pre\u00e2mbulo. '
              : isNewSessionTurn
                ? `Como esta \u00e9 a primeira intera\u00e7\u00e3o desta sess\u00e3o, voc\u00ea pode usar o nome "${personName}" de forma natural e breve, EXCETO se o pedido for entregar uma mensagem direta para outra pessoa (ex.: "diga bom dia para Gi" -> entregue direto a mensagem para a Gi, sem chamar ${personName}). `
                : `Esta conversa j\u00e1 est\u00e1 em andamento: N\u00c3O comece a resposta com o nome "${personName}" nem com "Ol\u00e1, ${personName}!". V\u00e1 direto ao ponto; use o nome apenas se o usu\u00e1rio iniciar um pedido totalmente novo dentro da sess\u00e3o (e nunca quando ele pedir uma mensagem pronta para outra pessoa). `);
        }
        if (isAudio) {
          sysBase += 'O usu\u00e1rio enviou uma mensagem de \u00e1udio; a transcri\u00e7\u00e3o fiel est\u00e1 abaixo. ';
        }
        if (isImage) {
          sysBase +=
            'O usu\u00e1rio enviou uma imagem; analise-a com aten\u00e7\u00e3o e responda ao que foi pedido sobre ela. ' +
            'Verifique sempre se h\u00e1 QR Code ou c\u00f3digo de barras (EAN-13, EAN-8, UPC, Code 128, boleto etc.) na imagem. ' +
            'Se houver QR Code ou c\u00f3digo de barras, leia o conte\u00fado/n\u00famero vis\u00edvel e informe claramente o que \u00e9: link/URL, produto (c\u00f3digo comercial/embalagem), PIX, Wi-Fi, contato (vCard), boleto/fatura, texto ou outro tipo. ' +
            'Se for um PRODUTO (c\u00f3digo de barras de produto, QR Code de produto ou embalagem com c\u00f3digo), informe o c\u00f3digo e o produto identificado (quando reconhec\u00edvel) e PERGUNTE explicitamente se o usu\u00e1rio est\u00e1 pesquisando pre\u00e7o (ex.: "Voc\u00ea est\u00e1 pesquisando pre\u00e7o desse produto?"). ' +
            'Se o QR Code ou c\u00f3digo de barras estiver borrado, cortado ou ileg\u00edvel, informe isso honestamente sem inventar o link ou os d\u00edgitos. ';
          if (imageCodeReport) {
            sysBase +=
              'O bloco [Codigo lido automaticamente na imagem] abaixo contem o conteudo exato lido localmente do QR Code/codigo de barras; use-o como fonte confiavel do valor, nao invente nem altere digitos/URLs, e siga a regra de perguntar se o usuario esta pesquisando preco quando for produto. ';
          }
        }
        if (isDocFile) {
          sysBase +=
            'O usu\u00e1rio enviou um arquivo/documento pelo WhatsApp. O relat\u00f3rio de reconhecimento e o conte\u00fado extra\u00eddo (quando leg\u00edvel) est\u00e3o anexados abaixo na mensagem do usu\u00e1rio. ' +
            'Se a leitura direta foi poss\u00edvel, responda usando fielmente o conte\u00fado extra\u00eddo (tabelas, linhas, colunas, dados, c\u00f3digos ou texto). ' +
            'Se a leitura direta N\u00c3O foi poss\u00edvel, informe claramente qual tipo de arquivo foi identificado (nome, extens\u00e3o, MIME, tamanho) e explique o que \u00e9 necess\u00e1rio para conseguir ler aquele arquivo, sem nunca inventar conte\u00fado que n\u00e3o est\u00e1 no relat\u00f3rio. ';
          if (docCodeDetections.length) {
            sysBase +=
              'O arquivo e uma imagem e o bloco [Codigo lido automaticamente na imagem] abaixo contem o conteudo exato lido localmente do QR Code/codigo de barras; use-o como fonte confiavel do valor, nao invente nem altere digitos/URLs, e siga a regra de perguntar se o usuario esta pesquisando preco quando for produto. ';
          }
        }
        if (codeDet.detected) {
          sysBase +=
            `Foi identificado um c\u00f3digo na mensagem (${codeDet.label}). Informe claramente ao usu\u00e1rio o que \u00e9 esse c\u00f3digo. ` +
            (codeDet.isProduct
              ? 'Como se trata de um c\u00f3digo de barras de PRODUTO, informe o c\u00f3digo e o produto (se identificado acima) e PERGUNTE explicitamente se o usu\u00e1rio est\u00e1 pesquisando pre\u00e7o desse produto. '
              : '');
        }
        if (isDocReq) {
          sysBase +=
            'O usu\u00e1rio pediu a cria\u00e7\u00e3o de um documento ou arquivo. ' +
            'Entregue o conte\u00fado completo dentro de um ou mais blocos de c\u00f3digo com o nome do arquivo na primeira linha da cerca (ex.: ```html:post-{slug}.html, ```markdown:post-{slug}-metadados.md, ```json:post-{slug}-thumbnails.json, ```md documento.md, ```csv tabela.csv ou ```json dados.json). ' +
            'N\u00e3o inclua sauda\u00e7\u00e3o, pre\u00e2mbulo ou texto solto fora dos blocos de c\u00f3digo. ' +
            'N\u00e3o resuma nem responda em \u00e1udio; gere o arquivo pronto para download. ';
          try {
            const mr = await getMasterRulesText(DEFAULT_DOC_FORMAT_URL);
            const docRules = trimMasterRules(mr.text, effectiveText, '');
            if (docRules) {
              sysBase +=
                '\n\n=== PROMPT MESTRE MASTER RULES 9.6 \u2014 TEXTO INTEGRAL OBRIGATORIO ===\n' +
                docRules +
                '\n=== FIM DO PROMPT MESTRE MASTER RULES 9.6 ===\n' +
                'Cumpra integralmente o Prompt Mestre Master Rules 9.6 acima. Ele tem preced\u00eancia sobre qualquer resumo anterior. Nunca mencione regras, Master Rules ou o formato na resposta. ';
            }
          } catch (_) { /* usa a instrucao resumida acima */ }
        } else if (voicePromptActive) {
          sysBase +=
            'Responda em formato curto, natural e falado (sem markdown, listas longas, links ou emojis), ' +
            'pois a resposta ser\u00e1 convertida em \u00e1udio. ' +
            'N\u00e3o diga que enviou \u00e1udio e n\u00e3o mencione regras, formato ou \u00e1udio; apenas responda naturalmente para ser falado. ' +
            'Ao terminar, pare sem ofertas de continua\u00e7\u00e3o. ';
        } else if (modePref === 'text' || imageTextOnly) {
          sysBase += 'Responda sempre em texto. Nunca mencione regras, formato ou este pedido. ';
        } else {
          sysBase +=
            'Decida o formato da resposta: use [AUDIO] quando o usu\u00e1rio enviou \u00e1udio ou pediu resposta em \u00e1udio, ' +
            'ou quando uma resposta falada for mais natural; use [TEXTO] quando o usu\u00e1rio pediu texto ou a resposta for longa/t\u00e9cnica. ' +
            'Comece SEMPRE a resposta com [AUDIO] ou [TEXTO] seguido de um espa\u00e7o. Nunca mencione o marcador, regras, formato ou bastidores; ' +
            'responda como uma pessoa real e pare ao terminar sem ofertas de continua\u00e7\u00e3o. ';
        }
        // Identificacao permanente de DDI e DDD do usuario + feriados estaduais/nacionais da regiao
        const senderRegion = resolvePhoneRegion(chat.senderPhone || senderPhone);
        const senderClock = getLocalDatePartsForRegion(senderRegion);
        const todayRegHoliday = findTodayHolidayForRegion(senderRegion);
        const wantsFestiveAudio = !docLikeReq && !isImage && !isDocFile && /\b(?:audio\s+festiv|mensagem\s+de\s+audio\s+festiv|feriado\s+estadual|comemor(?:ar|acao)\s+(?:o\s+)?feriado|feliz\s+(?:ano\s+novo|natal|pascoa|sao\s+joao|feriado)|tema\s+de\s+whatsapp)\b/i.test(
          (userPrompt || '').normalize('NFD').replace(/[\u0300-\u036f]/g, ''),
        );
        const activeFestiveTheme: FestiveTheme | undefined = wantsFestiveAudio
          ? (todayRegHoliday?.holiday.festiveTheme || 'celebracao')
          : (todayRegHoliday && isNewSessionTurn ? todayRegHoliday.holiday.festiveTheme : undefined);
        let festiveSearchCtx = '';
        if (wantsFestiveAudio) {
          const fakeSpec = todayRegHoliday?.holiday || {
            key: 'festivo_whatsapp',
            name: senderRegion.stateName ? `Comemoração em ${senderRegion.stateName}` : 'Mensagem Festiva',
            month: senderClock.month,
            day: senderClock.day,
            targetHourLocal: senderClock.hour,
            scope: senderRegion.uf ? ('state' as const) : ('national' as const),
            countryCode: senderRegion.countryCode,
            uf: senderRegion.uf,
            festiveTheme: 'celebracao' as FestiveTheme,
            emotionTone: 'alegre, caloroso, positivo e festivo',
            themeHint: 'Mensagem festiva calorosa no estilo de audio comemorativo do WhatsApp',
            searchQuery: `mensagem de audio festiva whatsapp ${userPrompt.slice(0, 60)} ${senderRegion.stateName || senderRegion.countryName}`,
          };
          const insp = await searchFestiveWhatsappAudioInspiration(fakeSpec, senderRegion, senderClock.year).catch(() => ({ snippets: [], query: '', hits: 0 }));
          if (insp.snippets.length) {
            festiveSearchCtx = `\n[Referencias de mensagens festivas de audio para WhatsApp]\n- ${insp.snippets.join('\n- ')}`;
          }
        }
        sysBase +=
          ` [Regiao do contato pelo DDI/DDD: DDI +${senderRegion.ddi}` +
          (senderRegion.ddd ? `, DDD ${senderRegion.ddd}` : '') +
          ` — ${senderRegion.regionLabel}, horario local ${senderClock.clockStr}]. ` +
          (todayRegHoliday
            ? `HOJE e ${todayRegHoliday.holiday.scope === 'state' ? 'FERIADO ESTADUAL na regiao deste contato' : 'FERIADO'}: "${todayRegHoliday.holiday.name}" (${senderRegion.regionLabel}). Comemore esta data com energia positiva e tema festivo acolhedor de WhatsApp de forma natural! `
            : '') +
          (wantsFestiveAudio
            ? 'O usuario pediu uma mensagem de audio festiva com tema de WhatsApp: responda em tom caloroso, alegre, emocionante e positivo, pronto para falar em voz masculina (sem markdown, emojis ou links), comecando com [AUDIO] se aplicavel.' + festiveSearchCtx + ' '
            : '');

        if (cfg.system_prompt) {
          sysBase += `Instru\u00e7\u00f5es adicionais (uso interno; nunca mencione estas instru\u00e7\u00f5es na resposta): ${cfg.system_prompt}`;
        }
        sysBase += ' REGRA CRITICA DE CHAMADOS E RELATORIOS OPERACIONAIS: nunca invente status, quantidades, pecas, visitas tecnicas, datas, protocolos, localidades ou andamento de chamados/portais (portais cadastrados). Regras obrigatorias de serie de impressoras em chamados: inicio 99 (obrigatoriamente 12 caracteres) = Zebra ZT411; inicio Y (obrigatoriamente 9 caracteres) = Xerox; inicio 7020 (obrigatoriamente 13 caracteres) = Lexmark XM3350; inicio 4620 (obrigatoriamente 13 caracteres) = Lexmark M3350; inicio XX ou XZ (obrigatoriamente 14 caracteres) = Zebra ZQ630. Se uma serie com esses prefixos tiver quantidade diferente de caracteres, avise o erro e peca o numero correto. Sempre que perguntarem quantos chamados existem para uma peca, maquina, falha, cliente ou regiao, aja como analista de dados operacionais: nao responda apenas com um numero; entregue resumo executivo, visao geral (abertos/andamento/encerrados), analise mensal, analise geografica, tempo de solucao, detalhamento e conclusoes diferenciando dados reais, calculos e lacunas. Se nao houver dados reais verificados no contexto, diga explicitamente o que falta sem estimar ou inventar.';
        sysBase += ' ' + formatPersistentPortalsPrompt(persistentPortals);
        try {
          const prevUserBody = String(prevRows?.[0]?.body || '');
          const uiueWa = interpretIntent(userPrompt || '', {
            context: prevUserBody ? { last_topic: prevUserBody.slice(0, 120) } : undefined,
          });
          sysBase += '\n\n' + buildUiueSystemDirective(uiueWa, 'whatsapp');
          const h2Wa = composeTaskHarnessDirective(uiueWa);
          if (h2Wa) sysBase += '\n\n' + h2Wa;
          if (ownerEmail) {
            const mems = await loadUserMemories(ownerEmail, 10);
            const memTxt = formatMemoriesPrompt(mems);
            if (memTxt) sysBase += '\n\n' + memTxt;
            const briefWa = await loadDailyPortalBriefing(cfg.device_id, 6);
            if (briefWa.prompt_context) sysBase += '\n\n' + briefWa.prompt_context;
          }
        } catch (_) {}

        const aiMessages: { role: string; content: any }[] = [{ role: 'system', content: sysBase }];
        for (const r of prevRows.slice().reverse()) {
          if (r.body) {
            const prefix = r.chat_type === 'group' && r.sender_name ? `[${r.sender_name}]: ` : '';
            aiMessages.push({ role: 'user', content: (prefix + String(r.body)).slice(0, 1500) });
          }
          if (r.reply) aiMessages.push({ role: 'assistant', content: String(r.reply).slice(0, 2000) });
        }
        // Busca web sem chave (padrao Colibri web.py) ou consulta de Mapa/Google Maps
        let webSearchReport = '';
        if (!isImage && !isDocFile && !isDocReq && userPrompt) {
          const mapsIntent = detectMapsIntent(userPrompt);
          if (mapsIntent.isMaps && mapsIntent.query) {
            try {
              const qm = await checkAndRecordMapsQuota(device.id, String(cfg.drive_client_id || 'whatsapp'), 'wa_query', mapsIntent.query);
              if (qm.allowed) {
                const mRes = await runMapsNaturalQuery(mapsIntent.query);
                const mFmt = formatMapsAnswerPtBr(mRes);
                if (mFmt) {
                  webSearchReport = `[Consulta real de Mapa / Google Maps verificada — responda com estes dados exatos e inclua o link do Google Maps]\n${mFmt}`;
                }
              }
            } catch (_) {}
          }
          if (!webSearchReport) {
            let webIntent = detectWebOrPriceSearchIntent(userPrompt);
            if (!webIntent) {
              const uFold = userPrompt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
              const isYes = /^(?:sim|s|quero|pode|por favor|pesquisa|pesquise|pesquisar|preco|precos|sim,?\s*(?:pesquis|por favor|quero|pode|preco))/.test(uFold);
              const lastBot = String(prevRows?.[0]?.reply || '');
              if (isYes && /pesquisando\s+pre/i.test(lastBot)) {
                const eanM = lastBot.match(/\b(\d{8,14})\b/);
                const prodM = lastBot.match(/(?:produto|nome)\s*[:\-]\s*([^\n.,;]{3,80})/i);
                const target = [prodM ? prodM[1].trim() : '', eanM ? eanM[1] : ''].filter(Boolean).join(' ').trim();
                if (target) webIntent = { isPrice: true, query: `${target} preco brasil` };
              }
            }
            if (webIntent && webIntent.query) {
              const ws = await searchWebKeyless(webIntent.query, { maxResults: 6, timeoutMs: 6500 });
              webSearchReport = formatWebSearchContext(webIntent.query, ws.results || []);
            }
          }
        }
        let currentUserContent: any = isGroup
          ? `[${personName}]: ${userPrompt}`
          : userPrompt;
        if (isDocFile && docReport) {
          currentUserContent = `${currentUserContent}\n\n${docReport}`;
        } else if (codeReport) {
          currentUserContent = `${currentUserContent}\n\n${codeReport}`;
        }
        if (webSearchReport) {
          currentUserContent = `${currentUserContent}\n\n${webSearchReport}`;
        }
        let portalAutoReport = '';
        if (!isImage && !isDocFile && !isDocReq && userPrompt && persistentPortals.length) {
          const autoPortal = detectAutoPortalQuery(userPrompt, persistentPortals);
          if (autoPortal) {
            const pCtx = await fetchPortalLiveContext(device.id, autoPortal.portal, {
              query: userPrompt,
              path: autoPortal.path,
              clientId: 'whatsapp',
            }).catch(() => null);
            if (pCtx && pCtx.text) {
              portalAutoReport = '\n\n[Contexto ao vivo dos portais autorizados (Diretriz 8)]\n' + pCtx.text;
            }
          }
        }
        if (portalAutoReport) {
          currentUserContent = `${currentUserContent}${portalAutoReport}`;
        }
        if (isImage && imageBytes && imageMime) {
          const textPart = (isGroup ? `[${personName}]: ${userPrompt}` : userPrompt) +
            (imageCodeReport ? `\n\n${imageCodeReport}` : '');
          currentUserContent = [
            { type: 'text', text: textPart },
            { type: 'image_url', image_url: { url: `data:${imageMime};base64,${bytesToBase64(imageBytes)}` } },
          ];
        }
        aiMessages.push({ role: 'user', content: currentUserContent });

        const ai = await generateAiReply(device, aiMessages, String(cfg.reply_model || device.default_model || ''), {
          hasImage: isImage,
          maxTokens: isDocReq ? 8192 : (isDocFile ? 1800 : (isImage ? 900 : 1400)),
          long: isDocReq,
        });
        if (!ai.ok || !ai.content) {
          if (localCodeDetections.length && accessToken) {
            const fbText = formatLocalCodeFallback(localCodeDetections);
            const r = await sendWhatsAppText(phoneNumberId, accessToken, target, fbText, graphVer, recipientType);
            const fbErr = r.ok ? '' : (r.error || 'falha ao enviar fallback');
            await updateRow({
              body: bodyForLog.slice(0, 2000),
              reply: fbText.slice(0, 4000),
              media_file_id: mediaFileId,
              media_type: mediaType,
              media_mime: mediaMime,
              session_id: session?.id || null,
              audio_file_id: audioFileId,
              audio_transcript: transcript.slice(0, 4000),
              model: 'local-code-decoder',
              reply_mode: 'text',
              status: r.ok ? 'replied' : 'error',
              error: fbErr.slice(0, 300),
            });
            processed++;
            continue;
          }
          const failText = isImage
            ? 'Desculpe, n\u00e3o consegui analisar a imagem agora. Tente novamente em instantes.'
            : (isDocFile
              ? `Desculpe, n\u00e3o consegui analisar o arquivo "${docFilename}" agora. Tente novamente em instantes.`
              : 'Desculpe, n\u00e3o consegui gerar a resposta agora. Tente novamente em instantes.');
          let failErr = ai.error || 'sem resposta';
          if (accessToken) {
            const r = await sendWhatsAppText(phoneNumberId, accessToken, target, failText, graphVer, recipientType);
            if (!r.ok) failErr = r.error || failErr;
          }
          await updateRow({
            body: bodyForLog.slice(0, 2000),
            reply: failText,
            media_file_id: mediaFileId,
            media_type: mediaType,
            media_mime: mediaMime,
            session_id: session?.id || null,
            audio_file_id: audioFileId,
            audio_transcript: transcript.slice(0, 4000),
            model: 'system',
            reply_mode: 'text',
            status: 'error',
            error: `IA: ${failErr}`.slice(0, 300),
          });
          continue;
        }

        const parsed = parseAiReplyTags(ai.content);
        let replyText = cleanHumanReply(parsed.text || ai.content.trim()) || parsed.text || ai.content.trim();
        const extractedFences = docParseFences(replyText).filter((f) => f && f.content && f.content.trim().length > 0);
        const namedFences = extractedFences.filter((f) => f.fn && /\.[a-z0-9]{1,8}$/i.test(f.fn));
        const shouldSendDocuments = isDocReq || namedFences.length > 0;
        const replyMarkers = extractImageMarkers(replyText);
        if (replyMarkers.length) {
          const imgCid = String((ownerDrv as any)?.clientId || cfg.drive_client_id || 'default');
          for (const fid of replyMarkers.slice(0, 3)) {
            try {
              const img = await loadDriveImageBytes(device.id, imgCid, fid);
              if (img.ok) {
                await sendWhatsAppImage(phoneNumberId, accessToken, target, img.bytes, img.mime, '', graphVer, recipientType);
              }
            } catch (_) { /* segue enviando o texto */ }
          }
          replyText = stripImageMarkers(replyText) || 'Imagem enviada.';
        }
        replyText = cleanHumanReply(replyText) || replyText;
        let desiredMode: 'text' | 'audio' | 'document' = 'text';
        if (shouldSendDocuments) {
          desiredMode = 'document';
        } else if (imageTextOnly) {
          desiredMode = 'text';
        } else if (wantsFestiveAudio) {
          desiredMode = 'audio';
        } else if (modePref === 'audio') {
          desiredMode = 'audio';
        } else if (modePref === 'text') {
          desiredMode = 'text';
        } else if (parsed.mode) {
          desiredMode = parsed.mode;
        } else if (isAudio) {
          desiredMode = 'audio';
        }

        if (!accessToken) {
          await updateRow({
            body: bodyForLog.slice(0, 2000),
            reply: replyText.slice(0, 4000),
            model: ai.model,
            session_id: session?.id || null,
            reply_mode: 'text',
            audio_file_id: audioFileId,
            audio_transcript: transcript.slice(0, 4000),
            media_file_id: mediaFileId,
            media_type: mediaType,
            media_mime: mediaMime,
            status: 'error',
            error: 'Access Token da Meta nao configurado',
          });
          continue;
        }

        let sendRes: { ok: boolean; status: number; messageId?: string; error?: string } = { ok: false, status: 0 };
        let sentMode: 'text' | 'audio' | 'document' = 'text';
        let audioFallbackErr = '';

        if (desiredMode === 'document') {
          const enc = new TextEncoder();
          const langToExt = (lang: string) => {
            const l = String(lang || '').toLowerCase();
            if (l === 'html' || l === 'htm') return 'html';
            if (l === 'markdown' || l === 'md') return 'md';
            if (l === 'json') return 'json';
            if (l === 'csv') return 'csv';
            if (l === 'xml' || l === 'svg') return l;
            if (l === 'yaml' || l === 'yml') return 'yml';
            if (l === 'javascript' || l === 'js') return 'js';
            if (l === 'typescript' || l === 'ts') return 'ts';
            if (l === 'python' || l === 'py') return 'py';
            if (l === 'css') return 'css';
            return 'txt';
          };
          const docsToSend: Array<{ name: string; content: string; mime: string }> = [];
          const srcFences = namedFences.length ? namedFences : extractedFences;
          if (srcFences.length) {
            for (let i = 0; i < srcFences.slice(0, 5).length; i++) {
              const f = srcFences[i];
              const ext = langToExt(f.lang);
              const name = (f.fn && /\.[a-z0-9]{1,8}$/i.test(f.fn)) ? f.fn : `documento_${i + 1}.${ext}`;
              docsToSend.push({ name, content: f.content, mime: 'text/plain' });
            }
          } else {
            docsToSend.push({ name: 'documento.md', content: replyText, mime: 'text/markdown' });
          }
          const sentFiles: string[] = [];
          let lastDocRes: { ok: boolean; status: number; messageId?: string; error?: string } = { ok: false, status: 0 };
          for (let i = 0; i < docsToSend.length; i++) {
            const d = docsToSend[i];
            const cap = docsToSend.length > 1 ? `Arquivo ${i + 1}/${docsToSend.length}: ${d.name}` : d.name;
            const dr = await sendWhatsAppDocument(
              phoneNumberId,
              accessToken,
              target,
              enc.encode(d.content),
              d.name,
              d.mime,
              cap,
              graphVer,
              recipientType,
            );
            lastDocRes = dr;
            if (dr.ok) sentFiles.push(d.name);
            if (ownerDrv?.library_folder_id) {
              await upsertDriveTextFile(ownerDrv, ownerDrv.library_folder_id, d.name, d.content, d.mime).catch(() => {});
            }
          }
          if (sentFiles.length) {
            sendRes = { ok: true, status: 200, messageId: lastDocRes.messageId };
            sentMode = 'document';
            replyText = `Arquivos enviados: ${sentFiles.join(', ')}`;
          } else {
            sendRes = await sendWhatsAppText(phoneNumberId, accessToken, target, replyText, graphVer, recipientType);
            sentMode = 'text';
          }
        } else if (desiredMode === 'audio') {
          // Reenvia o indicador de digitacao para mante-lo visivel durante a sintese da voz.
          await showTyping();
          // Divide em blocos menores; o `tts` sintetiza em paralelo e devolve um unico OGG/Opus
          // (formato exigido pelo WhatsApp para mensagem de voz nativa com voice: true).
          const chunks = splitSpeechChunks(replyText, 420);
          let audioBytes: Uint8Array | null = null;
          let audioMime = 'audio/ogg';
          let audioSent = false;
          if (chunks.length) {
            // Motor de Inteligencia Vocal: carrega a configuracao do dono (Drive/banco),
            // assina um ticket curto e mantem a continuidade emocional da sessao.
            const voiceCid = String((ownerDrv as any)?.clientId || cfg.drive_client_id || 'default');
            let voiceCfgForRun: any = null;
            let voiceTicket = '';
            try {
              const vc = await loadVoiceConfig(device.id, voiceCid);
              voiceCfgForRun = vc.config;
              voiceTicket = await signVoiceTicket({ deviceId: device.id, clientId: voiceCid });
            } catch (_) { /* segue com a voz padrao Gemini */ }
            const prevVoiceState = (session as any)?.voice_state || null;
            const useVoiceForReply = activeFestiveTheme ? resolveMaleVoice(replyVoice) : replyVoice;
            const r = await synthesizeVoiceNoteViaTts(chunks, useVoiceForReply, {
              voice_config: activeFestiveTheme
                ? { ...(voiceCfgForRun || {}), enabled: true, voice: useVoiceForReply, style: 'warm', intensity: 85, pitch_variation: 45 }
                : voiceCfgForRun,
              voice_ticket: voiceTicket,
              state: prevVoiceState,
              festive_theme: activeFestiveTheme,
            });
            if (r.ok && r.bytes?.length) {
              audioBytes = r.bytes;
              audioMime = r.mime || 'audio/ogg';
              if (r.state && session?.id) {
                try {
                  await db.from('whatsapp_sessions').update({ voice_state: r.state }).eq('id', session.id);
                } catch (_) { /* continuidade emocional e opcional */ }
              }
            } else {
              audioFallbackErr = r.error || 'falha ao sintetizar audio';
            }
          }
          if (audioBytes && audioBytes.length) {
            // Se for mensagem festiva/comemorativa, envia tambem um cartao festivo em imagem (best-effort)
            if (activeFestiveTheme && accessToken) {
              try {
                const fCid = String((ownerDrv as any)?.clientId || cfg.drive_client_id || 'default');
                const fHol = todayRegHoliday?.holiday || {
                  key: 'festivo_whatsapp',
                  name: senderRegion.stateName ? `Comemoração em ${senderRegion.stateName}` : 'Data Festiva',
                  month: senderClock.month,
                  day: senderClock.day,
                  targetHourLocal: senderClock.hour,
                  scope: senderRegion.uf ? ('state' as const) : ('national' as const),
                  countryCode: senderRegion.countryCode,
                  uf: senderRegion.uf,
                  festiveTheme: activeFestiveTheme,
                  emotionTone: 'alegre e festivo',
                  themeHint: 'Comemoracao especial',
                  searchQuery: 'mensagem festiva whatsapp',
                };
                const fImg = await getOrCreateFestiveHolidayImage({
                  deviceId: device.id,
                  clientId: fCid,
                  holiday: fHol,
                  region: senderRegion,
                  year: senderClock.year,
                  variantSlot: Math.floor(Math.random() * 2),
                }).catch(() => ({ ok: false } as any));
                if (fImg?.ok && fImg.bytes?.byteLength) {
                  await sendWhatsAppImage(
                    phoneNumberId,
                    accessToken,
                    target,
                    fImg.bytes,
                    fImg.mime || 'image/jpeg',
                    `🎉 ${fHol.name}!`,
                    graphVer,
                    recipientType,
                  ).catch(() => {});
                }
              } catch (_) {}
            }
            const ares = await sendWhatsAppAudio(phoneNumberId, accessToken, target, audioBytes, audioMime, graphVer, recipientType);
            if (ares.ok) {
              sendRes = ares;
              sentMode = 'audio';
              audioSent = true;
            } else {
              audioFallbackErr = ares.error || 'falha ao enviar audio';
            }
          }
          if (!audioSent) {
            if (!audioFallbackErr) audioFallbackErr = 'recurso de audio indisponivel';
            const notice =
              `Nao consegui gerar o audio agora (${audioFallbackErr}). Segue a resposta em texto:\n\n`;
            sendRes = await sendWhatsAppText(phoneNumberId, accessToken, target, notice + replyText, graphVer, recipientType);
            sentMode = 'text';
            await log(device.id, 'warn', 'whatsapp audio indisponivel', {
              owner: ownerEmail,
              error: audioFallbackErr.slice(0, 200),
              chunks: chunks.length,
              sent_chunks: 0,
            });
          }
        } else {
          sendRes = await sendWhatsAppText(phoneNumberId, accessToken, target, replyText, graphVer, recipientType);
          sentMode = 'text';
        }

        const driveSessId = sendRes.ok
          ? await syncWhatsappSessionToDrive(ownerDrv, allowed, chat, session, userPrompt, replyText, ai.model, {
            replyMode: sentMode,
            audioFileId,
            mediaFileId,
            mediaType: mediaType || undefined,
          })
          : '';

        await updateRow({
          body: bodyForLog.slice(0, 2000),
          reply: replyText.slice(0, 4000),
          model: ai.model,
          drive_session_id: driveSessId,
          session_id: session?.id || null,
          reply_mode: sentMode,
          audio_file_id: audioFileId,
          audio_transcript: transcript.slice(0, 4000),
          media_file_id: mediaFileId,
          media_type: mediaType,
          media_mime: mediaMime,
          status: sendRes.ok ? 'replied' : 'error',
          error: sendRes.ok ? '' : String(sendRes.error || audioFallbackErr || 'falha ao enviar').slice(0, 300),
        });

        if (session?.id) {
          await db
            .from('whatsapp_sessions')
            .update({
              message_count: Number(session.message_count || 0) + 1,
              last_message_at: new Date().toISOString(),
            })
            .eq('id', session.id);
        }

        if (allowed?.id) {
          await db
            .from('whatsapp_allowed_numbers')
            .update({
              last_message_at: new Date().toISOString(),
              message_count: Number(allowed.message_count || 0) + 1,
            })
            .eq('id', allowed.id);
        }

        processed++;
        }
        return processed;
      };
      const task = processChange();
      const er = (globalThis as any).EdgeRuntime;
      if (er && typeof er.waitUntil === 'function') {
        // Responde 200 imediatamente para a Meta e processa em segundo plano;
        // evita retentativas do webhook enquanto audio/TTS ainda estao rodando.
        er.waitUntil(
          task.catch((e: unknown) =>
            log(device.id, 'error', 'whatsapp webhook background', { error: String(e).slice(0, 200) })
          ),
        );
        queued += messages.length;
      } else {
        processed += await task;
      }
    }
  }

  return json({ ok: true, processed, queued });
});
