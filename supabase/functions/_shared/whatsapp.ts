// Helpers compartilhados para a integracao WhatsApp Business Cloud API (Meta).
// Criptografia em repouso (AES-256-GCM), normalizacao E.164 (com variante do 9o
// digito brasileiro), verificacao HMAC-SHA256 do webhook, gatilhos configuraveis
// e envio de texto fatiado dentro do limite da Graph API (4096 chars).

const WA_PREFIX = 'enc:wa1:';
const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getWaKey(): Promise<CryptoKey> {
  const material =
    Deno.env.get('WHATSAPP_TOKEN_KEY') ||
    Deno.env.get('USER_KEYS_KEY') ||
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
    '';
  if (!material) throw new Error('WHATSAPP_TOKEN_KEY nao configurada');
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`canalqb:whatsapp-secrets:v1:${material}`));
  return await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptWhatsappSecret(plain: string): Promise<string> {
  const s = String(plain || '').trim();
  if (!s) return '';
  if (s.startsWith(WA_PREFIX)) return s;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await getWaKey(), enc.encode(s));
  return `${WA_PREFIX}${toB64(iv)}:${toB64(new Uint8Array(ct))}`;
}

export async function decryptWhatsappSecret(stored: unknown): Promise<string> {
  const s = String(stored || '').trim();
  if (!s) return '';
  if (!s.startsWith(WA_PREFIX)) return s;
  const parts = s.slice(WA_PREFIX.length).split(':');
  if (parts.length !== 2) return '';
  try {
    const iv = fromB64(parts[0]);
    const ct = fromB64(parts[1]);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await getWaKey(), ct);
    return dec.decode(pt);
  } catch (_) {
    return '';
  }
}

export function maskSecret(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '********';
  return `${s.slice(0, 4)}...${s.slice(-4)}`;
}

/** Mantem apenas digitos (formato E.164 sem '+'). Retorna '' se invalido. */
export function normalizePhone(raw: unknown): string {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (digits.length < 8 || digits.length > 15) return '';
  // Celular brasileiro digitado sem DDI 55 (11 digitos: DDD 11-99 + 9 + 8 digitos)
  if (digits.length === 11 && digits[0] >= '1' && digits[0] <= '9' && digits[1] >= '1' && digits[1] <= '9' && digits[2] === '9') {
    return '55' + digits;
  }
  return digits;
}

/**
 * Gera todas as variantes equivalentes de um telefone (incluindo DDI 55 opcional
 * e presenca/ausencia do 9o digito em celulares brasileiros) para impedir duplicidades
 * e casar corretamente eventos entregues pela Meta.
 */
export function phoneVariants(raw: unknown): string[] {
  const rawDigits = String(raw || '').replace(/\D+/g, '');
  const d = normalizePhone(raw);
  if (!d) return [];
  const set = new Set<string>([d]);
  if (rawDigits.length >= 8 && rawDigits.length <= 15) set.add(rawDigits);
  // Se digitou 10 digitos brasileiros sem 55 (DDD + 8 digitos)
  if (rawDigits.length === 10 && rawDigits[0] >= '1' && rawDigits[0] <= '9' && rawDigits[1] >= '1' && rawDigits[1] <= '9') {
    const with55 = '55' + rawDigits;
    set.add(with55);
    if (rawDigits[2] >= '1' && rawDigits[2] <= '9') {
      set.add('55' + rawDigits.slice(0, 2) + '9' + rawDigits.slice(2));
      set.add(rawDigits.slice(0, 2) + '9' + rawDigits.slice(2));
    }
  }
  if (d.startsWith('55') && d.length === 13 && d[4] === '9') {
    const no9 = d.slice(0, 4) + d.slice(5);
    set.add(no9);
    set.add(d.slice(2));
    set.add(no9.slice(2));
  } else if (d.startsWith('55') && d.length === 12 && d[4] >= '1' && d[4] <= '9') {
    const with9 = d.slice(0, 4) + '9' + d.slice(4);
    set.add(with9);
    set.add(d.slice(2));
    set.add(with9.slice(2));
  }
  return Array.from(set);
}

export function cleanTriggers(raw: unknown): string[] {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[,;\n]+/);
  const out: string[] = [];
  for (const item of arr) {
    const t = String(item || '').trim().slice(0, 32);
    if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  return out.length ? out.slice(0, 10) : ['Agente', 'CanalQb'];
}

function foldStart(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export type TriggerResult = {
  matched: boolean;
  trigger: string;
  cleanText: string;
};

/**
 * Avalia se a mensagem aciona o agente.
 * - requireTrigger = false: aceita qualquer mensagem nao vazia do numero autorizado.
 * - requireTrigger = true: exige que a mensagem comece com um dos gatilhos
 *   seguido de separador (espaco, ':', ',', '-', ';', '!', '?', quebra de linha) ou fim.
 */
export function matchTrigger(text: string, requireTrigger: boolean, triggers: string[]): TriggerResult {
  const trimmed = String(text || '').trim();
  if (!trimmed) return { matched: false, trigger: '', cleanText: '' };
  if (!requireTrigger) return { matched: true, trigger: '', cleanText: trimmed };

  const list = cleanTriggers(triggers);
  const folded = foldStart(trimmed);
  for (const trig of list) {
    const fTrig = foldStart(trig);
    if (!fTrig) continue;
    if (folded.startsWith(fTrig)) {
      const next = folded.slice(fTrig.length, fTrig.length + 1);
      if (next === '' || /^[\s:,;\-!?\n\r]$/.test(next)) {
        // Remove o prefixo no texto original (mantendo acentos do restante)
        let idx = 0;
        let seen = 0;
        for (const ch of trimmed) {
          idx += ch.length;
          seen += foldStart(ch).length;
          if (seen >= fTrig.length) break;
        }
        const rest = trimmed.slice(idx).replace(/^[\s:,;\-!?]+/, '').trim();
        return { matched: true, trigger: trig, cleanText: rest };
      }
    }
  }
  return { matched: false, trigger: '', cleanText: '' };
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length || !a.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Verifica o cabecalho X-Hub-Signature-256 enviado pela Meta (HMAC-SHA256). */
export async function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string,
): Promise<boolean> {
  const secret = String(appSecret || '').trim();
  if (!secret) return false;
  const hdr = String(signatureHeader || '').trim();
  if (!hdr.toLowerCase().startsWith('sha256=')) return false;
  const givenHex = hdr.slice(7).trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(givenHex)) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(rawBody));
  const expectedHex = Array.from(new Uint8Array(mac))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return timingSafeEqualHex(expectedHex, givenHex);
}

/** Divide respostas longas em blocos seguros para o limite de 4096 chars do WhatsApp. */
export function splitWhatsAppReply(text: string, maxLen = 3800): string[] {
  const s = String(text || '').trim();
  if (!s) return [];
  if (s.length <= maxLen) return [s];
  const parts: string[] = [];
  let rest = s;
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf('\n\n', maxLen);
    if (cut < maxLen * 0.45) cut = rest.lastIndexOf('\n', maxLen);
    if (cut < maxLen * 0.45) cut = rest.lastIndexOf(' ', maxLen);
    if (cut < maxLen * 0.3) cut = maxLen;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts.filter(Boolean);
}

export function cleanGraphVersion(raw: unknown): string {
  const v = String(raw || '').trim();
  return /^v\d{2}\.\d+$/.test(v) ? v : 'v21.0';
}

export function cleanReplyMode(raw: unknown): 'auto' | 'text' | 'audio' {
  const v = String(raw || '').trim().toLowerCase();
  if (v === 'text' || v === 'texto') return 'text';
  if (v === 'audio' || v === 'voz') return 'audio';
  return 'auto';
}

const ALLOWED_VOICES = new Set(['Aoede', 'Kore', 'Leda', 'Zephyr', 'Puck', 'Charon', 'Orus', 'Fenrir']);
export const DEFAULT_VOICE = 'Puck';

export function cleanVoice(raw: unknown): string {
  const v = String(raw || '').trim();
  return ALLOWED_VOICES.has(v) ? v : DEFAULT_VOICE;
}

/** Nome de chamada no grupo (sem @). Ex.: canalqb_esp32 */
export function cleanGroupMention(raw: unknown): string {
  const v = String(raw || '')
    .trim()
    .replace(/^@+/, '')
    .replace(/[^a-zA-Z0-9_.-]/g, '')
    .slice(0, 48);
  return v || 'canalqb_esp32';
}

/** Extrai o ID do grupo (ex.: 120363...@g.us) de payloads da Cloud API. */
export function extractGroupId(m: any): string {
  const candidates = [
    m?.context?.group_id,
    m?.group_id,
    m?.chat_id,
    m?.from,
  ];
  for (const c of candidates) {
    const s = String(c || '').trim();
    if (s.endsWith('@g.us')) return s;
  }
  const ctx = String(m?.context?.group_id || m?.group_id || '').trim();
  return ctx;
}

/** Extrai o identificador do remetente (telefone ou BSUID) dentro de grupo ou conversa direta. */
export function extractSenderId(m: any, isGroup: boolean): string {
  if (!isGroup) return String(m?.from || '').trim();
  const from = String(m?.from || '').trim();
  const candidates = [m?.participant, m?.author, m?.from_user_id, m?.sender, from.endsWith('@g.us') ? '' : from];
  for (const c of candidates) {
    const s = String(c || '').trim();
    if (s) return s;
  }
  return '';
}

function foldText(s: string): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function escapeRegExp(s: string): string {
  return String(s || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Detecta se uma mensagem de grupo chamou o bot via @:
 * - texto contendo @<group_mention> (ex.: @canalqb_esp32)
 * - texto contendo @<numero do bot> (ex.: @5511960933790)
 * - context.mentions contendo o numero do bot
 * - resposta direta a uma mensagem do bot (context.from == numero do bot)
 */
export function matchGroupMention(
  text: string,
  cfg: any,
  m: any,
  botPhoneDigits: string,
): { mentioned: boolean; cleanText: string } {
  const raw = String(text || '').trim();
  const handle = cleanGroupMention(cfg?.group_mention);
  const folded = foldText(raw);
  let mentioned = false;
  let clean = raw;

  const handleTokens = [`@${handle}`];
  const botDigits = String(botPhoneDigits || '').replace(/\D+/g, '');
  if (botDigits) {
    handleTokens.push(`@${botDigits}`);
    if (botDigits.startsWith('55') && botDigits.length >= 12) {
      handleTokens.push(`@${botDigits.slice(2)}`);
    }
  }

  for (const tok of handleTokens) {
    const fTok = foldText(tok);
    if (!fTok) continue;
    if (folded.includes(fTok)) {
      mentioned = true;
      const re = new RegExp(escapeRegExp(tok), 'gi');
      clean = clean.replace(re, ' ');
    }
  }

  // Metadados de mencao da Cloud API (wa_ids mencionados)
  const mentions: any[] = [
    ...(Array.isArray(m?.context?.mentions) ? m.context.mentions : []),
    ...(Array.isArray(m?.mentions) ? m.mentions : []),
  ];
  for (const item of mentions) {
    const id = typeof item === 'object' && item ? (item.id || item.wa_id || item.phone || '') : item;
    const d = String(id || '').replace(/\D+/g, '');
    if (!d) continue;
    if (botDigits && (d === botDigits || phoneVariants(d).some((v) => v === botDigits))) {
      mentioned = true;
    }
  }

  // Resposta citando uma mensagem do proprio bot
  const ctxFrom = String(m?.context?.from || '').replace(/\D+/g, '');
  if (botDigits && ctxFrom && phoneVariants(ctxFrom).some((v) => v === botDigits)) {
    mentioned = true;
  }

  clean = clean.replace(/\s+/g, ' ').trim();
  return { mentioned, cleanText: clean };
}

/** Interpreta o marcador [AUDIO]/[TEXTO] no inicio da resposta da IA. */
export function parseAiReplyTags(raw: string): { mode: 'audio' | 'text' | ''; text: string } {
  const s = String(raw || '').trim();
  const m = s.match(/^\[(AUDIO|TEXTO|TEXT)\]\s*/i);
  if (!m) return { mode: '', text: s };
  const tag = m[1].toUpperCase();
  return {
    mode: tag === 'AUDIO' ? 'audio' : 'text',
    text: s.slice(m[0].length).trim(),
  };
}

export async function sendWhatsAppText(
  phoneNumberId: string,
  accessToken: string,
  toPhone: string,
  text: string,
  graphVersion = 'v21.0',
  recipientType: 'individual' | 'group' = 'individual',
): Promise<{ ok: boolean; status: number; messageId?: string; error?: string }> {
  const ver = cleanGraphVersion(graphVersion);
  const chunks = splitWhatsAppReply(text);
  if (!chunks.length) return { ok: false, status: 400, error: 'mensagem vazia' };
  let lastId = '';
  for (const chunk of chunks) {
    const url = `https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/messages`;
    const r = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: recipientType,
        to: toPhone,
        type: 'text',
        text: { preview_url: false, body: chunk },
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = j?.error?.message || `Meta Graph API HTTP ${r.status}`;
      return { ok: false, status: r.status, error: String(msg).slice(0, 300) };
    }
    lastId = String(j?.messages?.[0]?.id || lastId);
  }
  return { ok: true, status: 200, messageId: lastId };
}

export interface WhatsAppListRow {
  id: string;
  title: string;
  description?: string;
}

export interface WhatsAppListSection {
  title?: string;
  rows: WhatsAppListRow[];
}

/** Envia uma Lista Interativa (List Message, ate 10 opcoes) pela WhatsApp Cloud API. */
export async function sendWhatsAppInteractiveList(
  phoneNumberId: string,
  accessToken: string,
  toPhone: string,
  opts: {
    header?: string;
    body: string;
    footer?: string;
    button: string;
    sections: WhatsAppListSection[];
  },
  graphVersion = 'v21.0',
): Promise<{ ok: boolean; status: number; messageId?: string; error?: string }> {
  const ver = cleanGraphVersion(graphVersion);
  const bodyText = String(opts.body || '').trim().slice(0, 1024);
  const buttonText = String(opts.button || 'Ver opcoes').trim().slice(0, 20);
  if (!bodyText) return { ok: false, status: 400, error: 'body vazio' };

  let totalRows = 0;
  const sections = (opts.sections || [])
    .map((sec) => {
      const rows = (sec.rows || [])
        .filter((r) => r && r.id && r.title)
        .map((r) => {
          if (totalRows >= 10) return null;
          totalRows++;
          const row: Record<string, string> = {
            id: String(r.id).trim().slice(0, 200),
            title: String(r.title).trim().slice(0, 24),
          };
          if (r.description) row.description = String(r.description).trim().slice(0, 72);
          return row;
        })
        .filter(Boolean);
      const out: Record<string, unknown> = { rows };
      if (sec.title) out.title = String(sec.title).trim().slice(0, 24);
      return rows.length ? out : null;
    })
    .filter(Boolean);

  if (!sections.length) return { ok: false, status: 400, error: 'lista sem opcoes' };

  const interactive: Record<string, unknown> = {
    type: 'list',
    body: { text: bodyText },
    action: { button: buttonText, sections },
  };
  if (opts.header) interactive.header = { type: 'text', text: String(opts.header).trim().slice(0, 60) };
  if (opts.footer) interactive.footer = { text: String(opts.footer).trim().slice(0, 60) };

  const url = `https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/messages`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toPhone,
      type: 'interactive',
      interactive,
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    return { ok: false, status: r.status, error: String(j?.error?.message || `Meta Graph API HTTP ${r.status}`).slice(0, 300) };
  }
  return { ok: true, status: 200, messageId: String(j?.messages?.[0]?.id || '') };
}

/** Envia mensagem com Reply Buttons (ate 3 botoes) pela WhatsApp Cloud API. */
export async function sendWhatsAppInteractiveButtons(
  phoneNumberId: string,
  accessToken: string,
  toPhone: string,
  opts: {
    header?: string;
    body: string;
    footer?: string;
    buttons: Array<{ id: string; title: string }>;
  },
  graphVersion = 'v21.0',
): Promise<{ ok: boolean; status: number; messageId?: string; error?: string }> {
  const ver = cleanGraphVersion(graphVersion);
  const bodyText = String(opts.body || '').trim().slice(0, 1024);
  const buttons = (opts.buttons || [])
    .filter((b) => b && b.id && b.title)
    .slice(0, 3)
    .map((b) => ({
      type: 'reply',
      reply: {
        id: String(b.id).trim().slice(0, 256),
        title: String(b.title).trim().slice(0, 20),
      },
    }));
  if (!bodyText || !buttons.length) return { ok: false, status: 400, error: 'body ou botoes vazios' };

  const interactive: Record<string, unknown> = {
    type: 'button',
    body: { text: bodyText },
    action: { buttons },
  };
  if (opts.header) interactive.header = { type: 'text', text: String(opts.header).trim().slice(0, 60) };
  if (opts.footer) interactive.footer = { text: String(opts.footer).trim().slice(0, 60) };

  const url = `https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/messages`;
  const r = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: toPhone,
      type: 'interactive',
      interactive,
    }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    return { ok: false, status: r.status, error: String(j?.error?.message || `Meta Graph API HTTP ${r.status}`).slice(0, 300) };
  }
  return { ok: true, status: 200, messageId: String(j?.messages?.[0]?.id || '') };
}

/** Envia uma mensagem de voz (OGG/Opus, voice: true) ou audio via upload de midia na Cloud API.
 *  Para o WhatsApp renderizar como gravacao de voz (PTT), o arquivo precisa ser OGG com codec Opus
 *  e o payload deve incluir audio.voice = true. */
export async function sendWhatsAppAudio(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  audioBytes: Uint8Array,
  mimeType = 'audio/ogg',
  graphVersion = 'v21.0',
  recipientType: 'individual' | 'group' = 'individual',
): Promise<{ ok: boolean; status: number; messageId?: string; error?: string }> {
  if (!audioBytes || !audioBytes.length) return { ok: false, status: 400, error: 'audio vazio' };
  const ver = cleanGraphVersion(graphVersion);
  const isMp3 = /mpeg|mp3/i.test(String(mimeType || ''));
  const mime = isMp3 ? 'audio/mpeg' : 'audio/ogg';
  const filename = isMp3 ? 'resposta.mp3' : 'voz.ogg';
  try {
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mime);
    form.append('file', new Blob([audioBytes], { type: mime }), filename);
    const up = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/media`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    });
    const upJson = await up.json().catch(() => ({}));
    if (!up.ok || !upJson?.id) {
      const msg = upJson?.error?.message || `Meta media upload HTTP ${up.status}`;
      return { ok: false, status: up.status, error: String(msg).slice(0, 300) };
    }
    const audioPayload: Record<string, unknown> = { id: upJson.id };
    if (!isMp3) audioPayload.voice = true;
    const r = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: recipientType,
        to,
        type: 'audio',
        audio: audioPayload,
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = j?.error?.message || `Meta Graph API HTTP ${r.status}`;
      return { ok: false, status: r.status, error: String(msg).slice(0, 300) };
    }
    return { ok: true, status: 200, messageId: String(j?.messages?.[0]?.id || '') };
  } catch (e) {
    return { ok: false, status: 502, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
  }
}

/** Envia um documento/arquivo (HTML, MD, JSON, CSV, TXT, PDF, etc.) via upload de midia
 *  na WhatsApp Cloud API. A Meta valida o MIME no endpoint /media contra uma whitelist
 *  restrita e recusa text/html e text/markdown; por isso arquivos de texto/codigo/markup
 *  sobem como text/plain preservando o filename original (ex.: post-chocolates.html). */
export async function sendWhatsAppDocument(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  fileBytes: Uint8Array,
  filename: string,
  mimeType = 'text/plain',
  caption = '',
  graphVersion = 'v21.0',
  recipientType: 'individual' | 'group' = 'individual',
): Promise<{ ok: boolean; status: number; messageId?: string; error?: string }> {
  if (!fileBytes || !fileBytes.length) return { ok: false, status: 400, error: 'arquivo vazio' };
  if (fileBytes.length > 50 * 1024 * 1024) {
    return { ok: false, status: 413, error: 'arquivo muito grande para o WhatsApp (limite 50 MB)' };
  }
  const ver = cleanGraphVersion(graphVersion);
  const safeName =
    String(filename || 'arquivo.txt')
      .replace(/[\\/:*?"<>|\r\n]+/g, '_')
      .trim()
      .slice(0, 120) || 'arquivo.txt';
  const rawMime = String(mimeType || '').toLowerCase().split(';')[0].trim();
  const ext = (safeName.split('.').pop() || '').toLowerCase();
  const uploadMime =
    rawMime === 'application/pdf' || ext === 'pdf'
      ? 'application/pdf'
      : 'text/plain';
  try {
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', uploadMime);
    form.append('file', new Blob([fileBytes], { type: uploadMime }), safeName);
    const up = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/media`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    });
    const upJson = await up.json().catch(() => ({}));
    if (!up.ok || !upJson?.id) {
      const msg = upJson?.error?.message || `Meta media upload HTTP ${up.status}`;
      return { ok: false, status: up.status, error: String(msg).slice(0, 300) };
    }
    const docPayload: Record<string, unknown> = { id: upJson.id, filename: safeName };
    const cap = String(caption || '').trim().slice(0, 1000);
    if (cap) docPayload.caption = cap;
    const r = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: recipientType,
        to,
        type: 'document',
        document: docPayload,
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = j?.error?.message || `Meta Graph API HTTP ${r.status}`;
      return { ok: false, status: r.status, error: String(msg).slice(0, 300) };
    }
    return { ok: true, status: 200, messageId: String(j?.messages?.[0]?.id || '') };
  } catch (e) {
    return { ok: false, status: 502, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
  }
}

/** Detecta pedido explicito de criacao de post/artigo completo no WhatsApp
 *  (mesmo padrao Master Rules 9.6 do chat do ESP32: gera arquivos HTML, MD e JSON). */
export function isWhatsAppPostRequest(text: string): boolean {
  const s = String(text || '').trim();
  if (!s) return false;
  if (/\{\s*crie\s+um\s+post\s*\}/i.test(s)) return true;
  const norm = s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/^\s*(o que e|como funciona|me explica|explique|qual e|quais sao|diferenca entre|para que serve|o que significa)\b/.test(norm)) return false;
  const verb =
    /\b(crie|criar|cria|gere|gerar|gera|produza|produzir|produz|escreva|escrever|escreve|monte|montar|monta|elabore|elaborar|elabora|redija|redigir|redige|faca|fazer|faz|desenvolva|desenvolver|desenvolve)\b/;
  const postObj = /\b(post|postagem|blog\s*post|blogpost|artigo|materia|publicacao)\b/;
  if (verb.test(norm) && postObj.test(norm)) return true;
  // Pedido explicito pelos arquivos de um post (ex.: "me envie os arquivos HTML, MD JSON do post sobre chocolate").
  const deliverVerb = /\b(envie|enviar|envia|mande|mandar|manda|entregue|entregar|entrega|disponibilize|disponibilizar|salve|salvar|exporte|exportar|baixe|baixar)\b/;
  const fileKind = /\b(arquivo|arquivos|html|htm|md|markdown|json)\b/;
  return deliverVerb.test(norm) && postObj.test(norm) && fileKind.test(norm);
}

/** Detecta pedido explicito de criacao/entrega de arquivo ou documento no WhatsApp
 *  (HTML, MD, JSON, CSV, PDF, relatorio, planilha etc.), mesmo sem a palavra "post". */
export function isWhatsAppDocRequest(text: string): boolean {
  const s = String(text || '').trim();
  if (!s) return false;
  const norm = s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  if (/^\s*(o que e|como funciona|me explica|explique|qual e|quais sao|qual a diferenca|diferenca entre|para que serve|o que significa)\b/.test(norm)) return false;
  const createVerb =
    /\b(crie|criar|cria|gere|gerar|gera|produza|produzir|produz|escreva|escrever|escreve|monte|montar|monta|elabore|elaborar|elabora|redija|redigir|redige|faca|fazer|faz|desenvolva|desenvolver|desenvolve|envie|enviar|envia|mande|mandar|manda|entregue|entregar|entrega|disponibilize|disponibilizar|salve|salvar|exporte|exportar|baixe|baixar|converta|converter|transforme|transformar)\b/;
  const askVerb =
    /\b(quero|preciso|precisamos|gostaria|pode\s+me|pode\s+enviar|pode\s+mandar|me\s+de|me\s+da|me\s+envie|me\s+mande)\b/;
  const fileObj =
    /\b(arquivo|arquivos|documento|documentos|html|htm|markdown|md|json|csv|xml|pdf|docx|xlsx|txt|svg|planilha|relatorio|metadados|thumbnails?|post|postagem|blog\s*post|artigo|materia|publicacao|ebook|e-book|apresentacao|slide|slides|landing|pagina|paginas|widget|checklist|manual|roteiro)\b/;
  const explicitFileObj =
    /\b(arquivo|arquivos|documento|documentos|html|htm|markdown|md|json|csv|xml|pdf|docx|xlsx|txt|svg|planilha|relatorio|metadados|thumbnails?|planilha|post|postagem|artigo|ebook|e-book|apresentacao|slide|slides|landing|pagina|paginas|widget|checklist|manual|roteiro)\b/;
  if (createVerb.test(norm) && fileObj.test(norm)) return true;
  if (askVerb.test(norm) && explicitFileObj.test(norm)) {
    // Evita confundir pedido de leitura/analise ("quero ler um artigo", "quero analisar o arquivo")
    if (/\b(ler|leia|analise|analisar|analisa|resuma|resumir|explique|explicar|fale|falar|conte|contar)\b/.test(norm) && !createVerb.test(norm)) {
      return false;
    }
    return true;
  }
  return false;
}

/** Mostra "digitando..." para o usuario e marca a mensagem recebida como lida.
 *  A Cloud API so suporta typing_indicator.type = "text" (nao existe "gravando audio").
 *  O indicador some quando a resposta e enviada ou apos 25 s. */
export async function sendWhatsAppTyping(
  phoneNumberId: string,
  accessToken: string,
  messageId: string,
  graphVersion = 'v21.0',
): Promise<{ ok: boolean; status: number; error?: string }> {
  const mid = String(messageId || '').trim();
  if (!mid) return { ok: false, status: 400, error: 'message_id obrigatorio' };
  const ver = cleanGraphVersion(graphVersion);
  try {
    const r = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: mid,
        typing_indicator: { type: 'text' },
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = j?.error?.message || `Meta Graph API HTTP ${r.status}`;
      return { ok: false, status: r.status, error: String(msg).slice(0, 300) };
    }
    return { ok: true, status: 200 };
  } catch (e) {
    return { ok: false, status: 502, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
  }
}

/** Envia uma imagem (JPEG/PNG/WEBP) via upload de midia na Cloud API, com legenda opcional. */
export async function sendWhatsAppImage(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  imageBytes: Uint8Array,
  mimeType = 'image/jpeg',
  caption = '',
  graphVersion = 'v21.0',
  recipientType: 'individual' | 'group' = 'individual',
): Promise<{ ok: boolean; status: number; messageId?: string; error?: string }> {
  if (!imageBytes || !imageBytes.length) return { ok: false, status: 400, error: 'imagem vazia' };
  const ver = cleanGraphVersion(graphVersion);
  const mime = String(mimeType || 'image/jpeg').toLowerCase() === 'image/jpg' ? 'image/jpeg' : String(mimeType || 'image/jpeg').toLowerCase();
  if (!/^image\/(jpeg|png|webp)$/.test(mime)) {
    return { ok: false, status: 415, error: `formato nao suportado pelo WhatsApp: ${mime}` };
  }
  const ext = mime === 'image/png' ? 'png' : (mime === 'image/webp' ? 'webp' : 'jpg');
  try {
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mime);
    form.append('file', new Blob([imageBytes], { type: mime }), `imagem.${ext}`);
    const up = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/media`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    });
    const upJson = await up.json().catch(() => ({}));
    if (!up.ok || !upJson?.id) {
      const msg = upJson?.error?.message || `Meta media upload HTTP ${up.status}`;
      return { ok: false, status: up.status, error: String(msg).slice(0, 300) };
    }
    const image: Record<string, unknown> = { id: upJson.id };
    const cap = String(caption || '').trim().slice(0, 1000);
    if (cap) image.caption = cap;
    const r = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: recipientType,
        to,
        type: 'image',
        image,
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = j?.error?.message || `Meta Graph API HTTP ${r.status}`;
      return { ok: false, status: r.status, error: String(msg).slice(0, 300) };
    }
    return { ok: true, status: 200, messageId: String(j?.messages?.[0]?.id || '') };
  } catch (e) {
    return { ok: false, status: 502, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
  }
}

/** Envia um video (MP4/3GPP, limite 16 MB) via upload de midia na Cloud API, com legenda opcional. */
export async function sendWhatsAppVideo(
  phoneNumberId: string,
  accessToken: string,
  to: string,
  videoBytes: Uint8Array,
  mimeType = 'video/mp4',
  caption = '',
  graphVersion = 'v21.0',
  recipientType: 'individual' | 'group' = 'individual',
): Promise<{ ok: boolean; status: number; messageId?: string; error?: string }> {
  if (!videoBytes || !videoBytes.length) return { ok: false, status: 400, error: 'video vazio' };
  if (videoBytes.length > 16 * 1024 * 1024) {
    return { ok: false, status: 413, error: 'video muito grande para o WhatsApp (limite 16 MB)' };
  }
  const ver = cleanGraphVersion(graphVersion);
  const mime = String(mimeType || 'video/mp4').toLowerCase().split(';')[0].trim();
  if (mime !== 'video/mp4' && mime !== 'video/3gpp') {
    return { ok: false, status: 415, error: `formato de video nao suportado pelo WhatsApp: ${mime} (use MP4 ou 3GPP)` };
  }
  const ext = mime === 'video/3gpp' ? '3gp' : 'mp4';
  try {
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mime);
    form.append('file', new Blob([videoBytes], { type: mime }), `video.${ext}`);
    const up = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/media`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: form,
    });
    const upJson = await up.json().catch(() => ({}));
    if (!up.ok || !upJson?.id) {
      const msg = upJson?.error?.message || `Meta media upload HTTP ${up.status}`;
      return { ok: false, status: up.status, error: String(msg).slice(0, 300) };
    }
    const video: Record<string, unknown> = { id: upJson.id };
    const cap = String(caption || '').trim().slice(0, 1000);
    if (cap) video.caption = cap;
    const r = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: recipientType,
        to,
        type: 'video',
        video,
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = j?.error?.message || `Meta Graph API HTTP ${r.status}`;
      return { ok: false, status: r.status, error: String(msg).slice(0, 300) };
    }
    return { ok: true, status: 200, messageId: String(j?.messages?.[0]?.id || '') };
  } catch (e) {
    return { ok: false, status: 502, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
  }
}

/** Baixa uma midia recebida do WhatsApp Cloud API (audio/documento de audio). */
export async function downloadWhatsAppMedia(
  mediaId: string,
  accessToken: string,
  graphVersion = 'v21.0',
): Promise<{ ok: boolean; bytes?: Uint8Array; mimeType?: string; error?: string }> {
  const ver = cleanGraphVersion(graphVersion);
  try {
    const metaRes = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(mediaId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const meta = await metaRes.json().catch(() => ({}));
    if (!metaRes.ok || !meta?.url) {
      const msg = meta?.error?.message || `Meta media info HTTP ${metaRes.status}`;
      return { ok: false, error: String(msg).slice(0, 300) };
    }
    const fileRes = await fetch(String(meta.url), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!fileRes.ok) {
      return { ok: false, error: `Meta media download HTTP ${fileRes.status}` };
    }
    const buf = new Uint8Array(await fileRes.arrayBuffer());
    const mime = String(meta.mime_type || fileRes.headers.get('content-type') || 'application/octet-stream')
      .split(';')[0]
      .trim()
      .toLowerCase();
    return { ok: true, bytes: buf, mimeType: mime };
  } catch (e) {
    return { ok: false, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
  }
}

export async function checkWhatsAppPhoneMeta(
  phoneNumberId: string,
  accessToken: string,
  graphVersion = 'v21.0',
): Promise<{ ok: boolean; status: number; data?: any; error?: string }> {
  const ver = cleanGraphVersion(graphVersion);
  const url = `https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}?fields=display_phone_number,verified_name,quality_rating,code_verification_status`;
  const r = await fetch(url, {
    method: 'GET',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const msg = j?.error?.message || `Meta Graph API HTTP ${r.status}`;
    return { ok: false, status: r.status, error: String(msg).slice(0, 300) };
  }
  return { ok: true, status: 200, data: j };
}

/** Normaliza texto de comando: minusculas, sem acentos, sem pontuacao e espacos extras. */
export function normalizeCommandText(text: string): string {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CLOSE_SESSION_RE =
  /^(fechar|encerrar|finalizar|sair|fim|close|reset)(\s+(a\s+|essa\s+|esta\s+)?(sessao|conversa|atendimento))?$/;

const CLOSE_SESSION_PREFIX_RE =
  /^(fechar|encerrar|finalizar)\s+(a\s+|essa\s+|esta\s+)?(sessao|conversa|atendimento)\b/;

/**
 * Detecta comandos enviados pelo usuario pelo WhatsApp para fechar a sessao
 * de conversa atual (ex.: "fechar", "encerrar sessao", "sair", "fim").
 */
export function isCloseSessionCommand(text: string): boolean {
  const t = normalizeCommandText(text);
  if (!t) return false;
  return CLOSE_SESSION_RE.test(t) || CLOSE_SESSION_PREFIX_RE.test(t);
}

const TEXT_MODE_RE = new RegExp(
  [
    '\\b(em\\s+texto|por\\s+texto|no\\s+texto|somente\\s+texto|so\\s+texto|apenas\\s+texto|texto\\s+por\\s+favor|texto\\s+apenas|resposta\\s+em\\s+texto|resposta\\s+por\\s+escrito|resposta\\s+escrita)\\b',
    '\\b(responda|responde|responder|me\\s+responda|me\\s+responder|fale|fala|falar|me\\s+fale|me\\s+fala)\\s+(em\\s+|por\\s+|no\\s+|com\\s+)?(texto|escrito)\\b',
    '\\b(mande|manda|mandar|envie|envia|enviar|me\\s+mande|me\\s+envie)\\s+(em\\s+|por\\s+|no\\s+|com\\s+)(texto|escrito)\\b',
    '\\b(quero|prefiro|prefere|pode\\s+ser|melhor|gosto|gostaria|pode|pode\\s+me|pode\\s+responder|pode\\s+me\\s+responder|pode\\s+mandar|pode\\s+enviar)\\s+(em\\s+|por\\s+|no\\s+)(texto|escrito)\\b',
    '\\b(em\\s+vez\\s+de|ao\\s+inves\\s+de)\\s+(audio|voz)\\b',
    '\\b(sem|dispenso|dispensar|dispense|evite|evita|evitar|corta|chega|basta)\\s+(o\\s+|a\\s+|de\\s+|do\\s+|da\\s+|mais\\s+|mandar\\s+|enviar\\s+|responder\\s+|falar\\s+|gravar\\s+|em\\s+|por\\s+|com\\s+)*(audio|audios|voz|vozes|mensagem\\s+de\\s+voz|nota\\s+de\\s+voz|resposta\\s+falada|resposta\\s+em\\s+audio|resposta\\s+em\\s+voz|falando)\\b',
    '\\b(nao\\s+(quero|queria|preciso|precisa|precisamos|gosto|curto|aguento|suporto|desejo|vou|vamos|pode|deve|mande|manda|mandar|envie|envia|enviar|fale|fala|falar|grave|grava|gravar|responda|responde|responder|me\\s+mande|me\\s+manda|me\\s+envie|me\\s+envia|me\\s+responda|me\\s+fale|me\\s+grave|me\\s+grava|me\\s+mandar|me\\s+enviar|me\\s+responder|me\\s+falar|me\\s+gravar))\\s+(me\\s+)?(de\\s+|do\\s+|da\\s+|o\\s+|a\\s+|os\\s+|as\\s+|em\\s+|por\\s+|com\\s+|mais\\s+|nenhum\\s+|nenhuma\\s+|ser\\s+|estar\\s+|ouvir\\s+|escutar\\s+|receber\\s+|mandar\\s+|enviar\\s+|responder\\s+|falar\\s+|gravar\\s+)*(audio|audios|voz|vozes|mensagem\\s+de\\s+voz|nota\\s+de\\s+voz|resposta\\s+falada|resposta\\s+em\\s+audio|resposta\\s+em\\s+voz|falando)\\b',
    '\\b(nao\\s+(quero|queria|preciso|precisa|gosto|curto)\\s+(ouvir|escutar))\\b',
    '\\b(nao\\s+(mande|manda|mandar|envie|envia|enviar|fale|fala|falar|grave|grava|gravar|responda|responde|responder|me\\s+mande|me\\s+envie|me\\s+responda|me\\s+fale)\\s+(mais\\s+)?(em\\s+|por\\s+|com\\s+|o\\s+|a\\s+|de\\s+|do\\s+|da\\s+)?(audio|voz|mensagem\\s+de\\s+voz|nota\\s+de\\s+voz|falando))\\b',
    '\\b(nao\\s+audio|nao\\s+voz|audio\\s+nao|voz\\s+nao)\\b',
    '\\b(pare|para|deixe|deixa)\\s+de\\s+(me\\s+)?(mandar|enviar|responder|falar|gravar)\\s+(em\\s+|por\\s+|com\\s+)?(audio|voz|falando)\\b',
    '\\b(volte|voltar|volta)\\s+(para\\s+|ao\\s+)?(o\\s+)?texto\\b',
    '\\b(por\\s+escrito|responda\\s+escrevendo|responde\\s+escrevendo|responder\\s+escrevendo|me\\s+responda\\s+escrevendo|me\\s+responda\\s+por\\s+escrito)\\b',
    '\\b(responda|responde|responder|me\\s+responda|me\\s+responder)\\s+(com\\s+)?texto\\b',
    '\\b(me\\s+envie|envie|mande|me\\s+mande|me\\s+responda|responda)\\s+(os\\s+|as\\s+|o\\s+|a\\s+)?(arquivos?|documentos?)\\b',
  ].join('|'),
  'i',
);

const VOICE_MODE_RE = new RegExp(
  [
    '\\b(falar|fale|fala|falando)\\s+(comigo|com\\s+a\\s+gente|pra\\s+mim|para\\s+mim|em\\s+voz|por\\s+voz|em\\s+audio|no\\s+audio)\\b',
    '\\b(conversar|converse|conversa|conversando|bater\\s+um\\s+papo|vamos\\s+bater\\s+um\\s+papo|papo\\s+por\\s+voz|conversa\\s+por\\s+voz)\\b',
    '\\b(responder|responda|responde|me\\s+responda|me\\s+responder|me\\s+diga|me\\s+diz|diga|manda|mande|mandar|envie|envia|enviar|me\\s+manda|me\\s+mande|me\\s+envie|quero|prefiro|prefere|pode|deve|precisa|preciso|utilize|use|usar|usando|obrigatorio|obrigatoria|grave|grava|gravar|fale|fala|falar|conte|conta|contar|narre|narrar)\\b.{0,60}\\b(audio|voz|falando|falar|fale|fala|ouvir|escutar|gravacao|gravado)\\b',
    '\\b(quero|prefiro|gosto|pode|precisa|preciso|deve|mande|envie|responda|fale|grave)\\b.{0,30}\\b(falar|conversar|ouvir|escutar|audio|voz)\\b',
    '\\b(me\\s+ouca|me\\s+escute|quero\\s+ouvir|quero\\s+escutar|sua\\s+voz|sua\\s+resposta\\s+falada|resposta\\s+falada|resposta\\s+em\\s+voz|resposta\\s+em\\s+audio|mensagem\\s+de\\s+voz|nota\\s+de\\s+voz)\\b',
    '\\b(em\\s+vez\\s+de\\s+escrever|ao\\s+inves\\s+de\\s+escrever|em\\s+vez\\s+de\\s+texto|ao\\s+inves\\s+de\\s+texto|nao\\s+quero\\s+texto|sem\\s+texto|pare\\s+de\\s+escrever|para\\s+de\\s+escrever)\\b',
    '\\b(utilize|use|usar|usando)\\s+(a\\s+)?(sua\\s+)?voz\\b',
    '\\b(fletar|fleitar|flertar)\\b',
    '^(audio|voz|em\\s+audio|em\\s+voz|por\\s+audio|por\\s+voz|falar|fale|fala|conversar|converse|conversa)$',
  ].join('|'),
  'i',
);

/** Detecta pedido explicito para responder em texto (ex.: "responda em texto", "sem audio"). */
export function isTextModeRequest(text: string): boolean {
  const t = normalizeCommandText(text);
  if (!t) return false;
  return TEXT_MODE_RE.test(t);
}

/** Detecta pedido explicito/obrigacao de responder por voz (ex.: "fale comigo", "responda em audio"). */
export function isVoiceModeRequest(text: string): boolean {
  const t = normalizeCommandText(text);
  if (!t) return false;
  if (TEXT_MODE_RE.test(t)) return false;
  return VOICE_MODE_RE.test(t);
}

const PROFILE_IMG_CHANGE_RE = /\b(trocar|troque|troca|mudar|mude|muda|alterar|altere|altera|atualizar|atualize|atualiza|colocar|coloque|coloca|definir|defina|define|usar|use|usa|substituir|substitua|botar|bota|bote|por|ponha)\b.{0,50}\b(foto|imagem|avatar|icone|logo|perfil)\b.{0,40}\b(whatsapp|zap|perfil|bot|numero|conta)\b|\b(foto|imagem|avatar|perfil)\b.{0,25}\b(do|de)\s+(whatsapp|zap|perfil)\b.{0,35}\b(trocar|troque|mudar|mude|alterar|altere|atualizar|atualize|colocar|coloque|definir|defina|substituir|substitua)\b/i;

/** Detecta pedido para trocar a imagem de perfil do WhatsApp. */
export function isProfileImageChangeRequest(text: string): boolean {
  const t = normalizeCommandText(text);
  if (!t) return false;
  return PROFILE_IMG_CHANGE_RE.test(t);
}

/**
 * Atualiza a foto de perfil do WhatsApp Business via Meta Cloud API:
 * 1) Descobre o App ID pelo proprio Access Token (`GET /{ver}/app`)
 * 2) Cria sessao Resumable Upload (`POST /{ver}/{app_id}/uploads`)
 * 3) Envia os bytes da imagem (`POST /{ver}/{upload_session_id}`) -> recebe handle `h`
 * 4) Aplica em `POST /{ver}/{phoneNumberId}/whatsapp_business_profile` com `profile_picture_handle`
 */
export async function updateWhatsAppBusinessProfileImage(
  phoneNumberId: string,
  accessToken: string,
  imageBytes: Uint8Array,
  mimeType = 'image/jpeg',
  graphVersion = 'v21.0',
): Promise<{ ok: boolean; status: number; handle?: string; error?: string }> {
  if (!phoneNumberId || !accessToken) {
    return { ok: false, status: 400, error: 'Phone Number ID ou Access Token ausente.' };
  }
  if (!imageBytes || !imageBytes.length) {
    return { ok: false, status: 400, error: 'Imagem vazia.' };
  }
  if (imageBytes.length > 5 * 1024 * 1024) {
    return { ok: false, status: 413, error: 'Imagem muito grande para perfil do WhatsApp (limite 5 MB).' };
  }
  const ver = cleanGraphVersion(graphVersion);
  const rawMime = String(mimeType || 'image/jpeg').toLowerCase().split(';')[0].trim();
  const safeMime = rawMime === 'image/png' ? 'image/png' : 'image/jpeg';
  try {
    // 1) App ID do token
    const appRes = await fetch(`https://graph.facebook.com/${ver}/app`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const appJson = await appRes.json().catch(() => ({}));
    const appId = String(appJson?.id || '').trim();
    if (!appRes.ok || !appId) {
      const msg = appJson?.error?.message || `Nao foi possivel obter App ID da Meta (HTTP ${appRes.status})`;
      return { ok: false, status: appRes.status || 502, error: String(msg).slice(0, 300) };
    }
    // 2) Iniciar sessao Resumable Upload
    const upStartUrl = `https://graph.facebook.com/${ver}/${encodeURIComponent(appId)}/uploads?file_length=${imageBytes.length}&file_type=${encodeURIComponent(safeMime)}`;
    const upStart = await fetch(upStartUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const upStartJson = await upStart.json().catch(() => ({}));
    const uploadId = String(upStartJson?.id || '').trim();
    if (!upStart.ok || !uploadId) {
      const msg = upStartJson?.error?.message || `Falha ao iniciar upload na Meta (HTTP ${upStart.status})`;
      return { ok: false, status: upStart.status || 502, error: String(msg).slice(0, 300) };
    }
    // 3) Enviar bytes da imagem
    const upData = await fetch(`https://graph.facebook.com/${ver}/${uploadId}`, {
      method: 'POST',
      headers: {
        Authorization: `OAuth ${accessToken}`,
        file_offset: '0',
        'Content-Type': safeMime,
      },
      body: imageBytes,
    });
    const upDataJson = await upData.json().catch(() => ({}));
    const handle = String(upDataJson?.h || '').trim();
    if (!upData.ok || !handle) {
      const msg = upDataJson?.error?.message || `Falha ao enviar bytes da imagem na Meta (HTTP ${upData.status})`;
      return { ok: false, status: upData.status || 502, error: String(msg).slice(0, 300) };
    }
    // 4) Atualizar whatsapp_business_profile
    const profRes = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/whatsapp_business_profile`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        profile_picture_handle: handle,
      }),
    });
    const profJson = await profRes.json().catch(() => ({}));
    if (!profRes.ok || profJson?.error) {
      const msg = profJson?.error?.message || `Falha ao atualizar foto de perfil no WhatsApp (HTTP ${profRes.status})`;
      return { ok: false, status: profRes.status || 502, error: String(msg).slice(0, 300) };
    }
    return { ok: true, status: 200, handle };
  } catch (e) {
    return { ok: false, status: 502, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
  }
}

/** Extrai o codigo de convite de um link https://chat.whatsapp.com/<codigo>. */
export function parseWhatsAppGroupInviteCode(input: string): { code: string; url: string } {
  const raw = String(input || '').trim();
  if (!raw) return { code: '', url: '' };
  const m = raw.match(/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]{10,48})/i);
  if (m && m[1]) {
    const code = m[1].trim();
    return { code, url: `https://chat.whatsapp.com/${code}` };
  }
  if (/^[A-Za-z0-9_-]{15,32}$/.test(raw)) {
    return { code: raw, url: `https://chat.whatsapp.com/${raw}` };
  }
  return { code: '', url: '' };
}

/**
 * Tenta entrar em um grupo do WhatsApp via codigo de convite na Meta Cloud API.
 * Obs.: requer a Groups API liberada na conta WABA da Meta; caso nao esteja habilitada,
 * retorna o erro exato da Graph API sem simular sucesso.
 */
export async function joinWhatsAppGroupByInvite(
  phoneNumberId: string,
  accessToken: string,
  inviteCode: string,
  graphVersion = 'v21.0',
): Promise<{ ok: boolean; status: number; groupId?: string; error?: string }> {
  if (!phoneNumberId || !accessToken) {
    return { ok: false, status: 400, error: 'Phone Number ID ou Access Token ausente.' };
  }
  if (!inviteCode) {
    return { ok: false, status: 400, error: 'Codigo de convite do grupo invalido.' };
  }
  const ver = cleanGraphVersion(graphVersion);
  try {
    const r = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/groups/join`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        invite_code: inviteCode,
      }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.error) {
      const rawMsg = String(j?.error?.message || `Meta Graph API HTTP ${r.status}`);
      if (/missing\s*:\s*'subject'/i.test(rawMsg)) {
        return {
          ok: false,
          status: r.status || 400,
          error: 'A Meta Cloud API oficial nao permite entrar em grupos externos por link chat.whatsapp.com (ela so permite criar grupos proprios do numero Business e gerar convite para os membros entrarem). Link mantido no cadastro.',
        };
      }
      return { ok: false, status: r.status || 502, error: rawMsg.slice(0, 320) };
    }
    const gid = String(j?.group_id || j?.id || '').trim();
    return { ok: true, status: 200, groupId: gid };
  } catch (e) {
    return { ok: false, status: 502, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
  }
}

/**
 * Cria um grupo oficial do numero Business na Meta WhatsApp Cloud Groups API
 * (POST /{ver}/{phone_number_id}/groups) e retorna o group_id + invite_link oficial.
 */
export async function createWhatsAppOfficialGroup(
  phoneNumberId: string,
  accessToken: string,
  subject: string,
  description = '',
  joinApprovalMode: 'auto_approve' | 'approval_required' = 'auto_approve',
  graphVersion = 'v21.0',
): Promise<{ ok: boolean; status: number; groupId?: string; inviteLink?: string; error?: string }> {
  if (!phoneNumberId || !accessToken) {
    return { ok: false, status: 400, error: 'Phone Number ID ou Access Token ausente.' };
  }
  const cleanSubject = String(subject || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 128);
  if (!cleanSubject) {
    return { ok: false, status: 400, error: 'Informe o nome (subject) do grupo (ate 128 caracteres).' };
  }
  const cleanDesc = String(description || '').trim().slice(0, 512);
  const mode = joinApprovalMode === 'approval_required' ? 'approval_required' : 'auto_approve';
  const ver = cleanGraphVersion(graphVersion);
  try {
    const payload: Record<string, unknown> = {
      messaging_product: 'whatsapp',
      subject: cleanSubject,
      join_approval_mode: mode,
    };
    if (cleanDesc) payload.description = cleanDesc;
    const r = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(phoneNumberId)}/groups`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j?.error) {
      const msg = j?.error?.message || `Meta Graph API HTTP ${r.status}`;
      return { ok: false, status: r.status || 502, error: String(msg).slice(0, 320) };
    }
    const gid = String(j?.group_id || j?.id || '').trim();
    let inviteLink = String(j?.invite_link || '').trim();
    if (!inviteLink && gid) {
      try {
        const lr = await fetch(`https://graph.facebook.com/${ver}/${encodeURIComponent(gid)}/invite_link`, {
          method: 'GET',
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const lj = await lr.json().catch(() => ({}));
        if (lr.ok && lj?.invite_link) inviteLink = String(lj.invite_link).trim();
      } catch (_) {}
    }
    return { ok: true, status: 200, groupId: gid, inviteLink };
  } catch (e) {
    return { ok: false, status: 502, error: (e instanceof Error ? e.message : String(e)).slice(0, 300) };
  }
}
