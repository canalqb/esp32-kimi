// device-heartbeat: sinal de vida do dispositivo e envio de logs em lote.
// Requer Authorization: Bearer <token de sessao emitido por device-auth>.
// POST { uptime?, rssi?, ssid?, ip?, logs?: [{ level, message }] }
import { authDevice, cors, db, json } from '../_shared/util.ts';

const NIVEIS = new Set(['debug', 'info', 'warn', 'error']);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);
  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const device = auth.device;

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  const now = new Date().toISOString();
  await db.from('devices').update({
    last_seen: now,
    status: 'online',
    firmware_version: body.firmware_version ?? device.firmware_version,
  }).eq('id', device.id);

  const logs = Array.isArray(body.logs) ? body.logs.slice(0, 20) : [];
  const linhas = logs
    .filter((l: any) => l && typeof l.message === 'string' && l.message.trim())
    .map((l: any) => ({
      device_id: device.id,
      level: NIVEIS.has(l.level) ? l.level : 'info',
      message: String(l.message).slice(0, 500),
      metadata: {
        uptime: body.uptime ?? null,
        rssi: body.rssi ?? null,
        ssid: body.ssid ?? null,
        ip: body.ip ?? null,
      },
    }));
  if (linhas.length) await db.from('device_logs').insert(linhas);

  return json({ ok: true, server_time: now, logs_recebidos: linhas.length });
});
