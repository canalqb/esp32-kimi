// device-auth: registra/atualiza o dispositivo e emite um token de sessao.
// POST { device_uid, mac?, firmware_version?, hardware_info?, enroll_code? }
//
// Endurecimento:
// - Dispositivo ja cadastrado: exige o mesmo MAC salvo no banco (impede que
//   apenas o device_uid publico seja usado para reivindicar o dispositivo).
// - Novo dispositivo: exige DEVICE_ENROLL_CODE (secret do backend). Sem ele,
//   o registro de novos dispositivos fica fechado por padrao.
import { cors, db, json, log, randomToken, sha256Hex } from '../_shared/util.ts';

const SESSION_DAYS = 30;

function normMac(raw: unknown): string {
  return String(raw || '').toLowerCase().replace(/[^0-9a-f]/g, '');
}

function safeEqual(a: string, b: string): boolean {
  const aa = new TextEncoder().encode(a);
  const bb = new TextEncoder().encode(b);
  if (aa.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  const uid = String(body.device_uid || '').trim().toLowerCase();
  if (!uid || uid.length < 6 || uid.length > 64) return json({ ok: false, error: 'device_uid invalido' }, 400);

  const rawMac = body.mac ? String(body.mac) : '';
  const mac = normMac(rawMac);
  if (rawMac && mac.length !== 12) return json({ ok: false, error: 'mac invalido' }, 400);
  const enrollCode = String(body.enroll_code || '').trim();
  const expectedCode = Deno.env.get('DEVICE_ENROLL_CODE') || '';

  const { data: existing } = await db
    .from('devices')
    .select('id, mac')
    .eq('device_uid', uid)
    .maybeSingle();

  if (existing) {
    const storedMac = normMac(existing.mac);
    if (storedMac) {
      if (storedMac !== mac) {
        return json({ ok: false, error: 'dispositivo ja registrado com outro MAC' }, 403);
      }
    } else {
      // Dispositivo legado sem MAC salvo: exige o codigo de provisionamento para vincular.
      if (!expectedCode || !safeEqual(enrollCode, expectedCode)) {
        return json({ ok: false, error: 'codigo de provisionamento obrigatorio para vincular MAC' }, 403);
      }
    }
  } else {
    if (!expectedCode) {
      return json({ ok: false, error: 'registro de novo dispositivo desabilitado (configure DEVICE_ENROLL_CODE no servidor)' }, 403);
    }
    if (!safeEqual(enrollCode, expectedCode)) {
      return json({ ok: false, error: 'codigo de provisionamento invalido' }, 403);
    }
  }

  const now = new Date().toISOString();
  const deviceRow = {
    device_uid: uid,
    mac: mac || null,
    model: body.model ? String(body.model) : 'ESP32-S3',
    firmware_version: body.firmware_version ? String(body.firmware_version) : null,
    hardware_info: body.hardware_info ?? {},
    status: 'online',
    last_seen: now,
  };

  const { data: device, error } = await db
    .from('devices')
    .upsert(deviceRow, { onConflict: 'device_uid' })
    .select('*')
    .single();
  if (error) return json({ ok: false, error: error.message }, 500);

  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000).toISOString();

  // revoga sessoes antigas do mesmo dispositivo e cria a nova
  await db.from('device_sessions').update({ revoked: true }).eq('device_id', device.id).eq('revoked', false);
  const { error: sErr } = await db.from('device_sessions').insert({
    device_id: device.id,
    token_hash: tokenHash,
    ip_address: req.headers.get('x-forwarded-for') || null,
    user_agent: req.headers.get('user-agent') || null,
    expires_at: expiresAt,
  });
  if (sErr) return json({ ok: false, error: sErr.message }, 500);

  await log(device.id, 'info', 'dispositivo autenticado', { firmware_version: deviceRow.firmware_version, mac: deviceRow.mac });

  return json({
    ok: true,
    device_id: device.id,
    device_uid: device.device_uid,
    token,
    expires_at: expiresAt,
    config_url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/device-config`,
  });
});
