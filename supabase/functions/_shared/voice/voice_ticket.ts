// Ticket curto assinado (HMAC-SHA256) que autoriza o endpoint `tts` a ler a
// configuracao vocal do usuario (Drive/banco) sem expor tokens ao navegador.
// Formato: base64url(payload).base64url(hmac)

export interface VoiceTicketPayload {
  d: string; // device_id
  c: string; // client_id
  e: number; // expira em (unix segundos)
}

function envGet(k: string): string {
  try {
    const d = (globalThis as any).Deno;
    return d?.env?.get ? String(d.env.get(k) || '') : '';
  } catch (_) {
    return '';
  }
}

function secret(): string {
  return envGet('VOICE_TICKET_SECRET') || envGet('USER_KEYS_KEY') || envGet('SUPABASE_SERVICE_ROLE_KEY') || '';
}

function b64urlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function b64urlDecode(s: string): Uint8Array {
  const pad = s.length % 4 ? '='.repeat(4 - (s.length % 4)) : '';
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function hmac(secretStr: string, data: string): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secretStr), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data));
  return new Uint8Array(sig);
}

export async function signVoiceTicket(input: { deviceId: string; clientId?: string; ttlSec?: number }): Promise<string> {
  const sec = secret();
  if (!sec || !input?.deviceId) return '';
  const payload: VoiceTicketPayload = {
    d: String(input.deviceId),
    c: String(input.clientId || 'default').slice(0, 80),
    e: Math.floor(Date.now() / 1000) + Math.max(60, Math.min(7 * 24 * 3600, Number(input.ttlSec || 24 * 3600))),
  };
  const body = b64urlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = b64urlEncode(await hmac(sec, body));
  return `${body}.${sig}`;
}

export async function verifyVoiceTicket(ticket: string): Promise<VoiceTicketPayload | null> {
  const sec = secret();
  const raw = String(ticket || '').trim();
  if (!sec || !raw || raw.length > 1200) return null;
  const parts = raw.split('.');
  if (parts.length !== 2) return null;
  const [body, sigB64] = parts;
  try {
    const expected = await hmac(sec, body);
    const got = b64urlDecode(sigB64);
    if (got.length !== expected.length) return null;
    let diff = 0;
    for (let i = 0; i < expected.length; i++) diff |= expected[i] ^ got[i];
    if (diff !== 0) return null;
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
    if (!payload || !payload.d || !payload.e) return null;
    if (Number(payload.e) < Math.floor(Date.now() / 1000)) return null;
    return { d: String(payload.d), c: String(payload.c || 'default'), e: Number(payload.e) };
  } catch (_) {
    return null;
  }
}
