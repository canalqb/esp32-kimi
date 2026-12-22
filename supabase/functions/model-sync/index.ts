// model-sync: dispara a sincronizacao do catalogo NVIDIA NIM (manual ou por cron).
// Requer Authorization: Bearer <token de sessao emitido por device-auth>.
import { authDevice, cors, json } from '../_shared/util.ts';
import { runNvidiaSync } from '../_shared/nvidia_sync.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);
  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const res = await runNvidiaSync('manual');
  return json(res, res.ok ? 200 : 500);
});
