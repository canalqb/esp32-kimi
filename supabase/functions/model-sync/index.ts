// model-sync: dispara a sincronizacao do catalogo NVIDIA NIM (manual ou por cron).
import { cors, json } from '../_shared/util.ts';
import { runNvidiaSync } from '../_shared/nvidia_sync.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const res = await runNvidiaSync('manual');
  return json(res, res.ok ? 200 : 500);
});
