import { createClient } from 'npm:@supabase/supabase-js@2';

export const db = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false }, db: { schema: 'esp32' } },
);

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

export function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors },
  });
}

export async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomToken(bytes = 32) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Autentica o dispositivo pelo token de sessao (Authorization: Bearer <token>). */
export async function authDevice(req: Request) {
  const h = req.headers.get('authorization') || '';
  const token = h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : '';
  if (!token) return { error: 'token ausente', status: 401 } as const;
  const hash = await sha256Hex(token);
  const { data: session } = await db
    .from('device_sessions')
    .select('id, device_id, expires_at, revoked')
    .eq('token_hash', hash)
    .maybeSingle();
  if (!session || session.revoked) return { error: 'sessao invalida', status: 401 } as const;
  if (new Date(session.expires_at).getTime() < Date.now()) return { error: 'sessao expirada', status: 401 } as const;
  const { data: device } = await db.from('devices').select('*').eq('id', session.device_id).maybeSingle();
  if (!device) return { error: 'dispositivo nao encontrado', status: 404 } as const;
  const nowMs = Date.now();
  const remMs = new Date(session.expires_at).getTime() - nowMs;
  const upd: Record<string, string> = { last_used_at: new Date(nowMs).toISOString() };
  // Renovacao deslizante: enquanto o dispositivo estiver ativo, a sessao nao expira.
  if (remMs < 25 * 24 * 3600 * 1000) {
    upd.expires_at = new Date(nowMs + 30 * 24 * 3600 * 1000).toISOString();
  }
  await db.from('device_sessions').update(upd).eq('id', session.id);
  return { device, session } as const;
}

export async function log(deviceId: string, level: string, message: string, metadata: Record<string, unknown> = {}) {
  try {
    await db.from('device_logs').insert({ device_id: deviceId, level, message, metadata });
  } catch (_) {
    /* log nunca deve derrubar a requisicao */
  }
}
