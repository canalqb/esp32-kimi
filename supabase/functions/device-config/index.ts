// device-config: entrega configuracao, agentes, comandos pendentes e catalogo ao dispositivo.
// Requer Authorization: Bearer <token de sessao emitido por device-auth>.
import { authDevice, cors, db, json } from '../_shared/util.ts';
import { maybeSyncNvidia } from '../_shared/nvidia_sync.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const device = auth.device;

  const now = new Date().toISOString();
  await db.from('devices').update({ last_seen: now, status: 'online' }).eq('id', device.id);

  // Se passaram 12h desde a ultima sincronizacao bem-sucedida, atualiza o catalogo agora.
  const sync = await maybeSyncNvidia(12).catch((e) => ({ ran: false, error: String(e) }));

  const [{ data: configs }, { data: agents }, { data: wifi }, { data: commands }, { data: models }] = await Promise.all([
    db.from('device_configs').select('config_key, config_value, version').eq('device_id', device.id),
    db.from('agent_configs').select('agent_name, agent_type, config, enabled').eq('device_id', device.id).eq('enabled', true),
    db.from('wifi_profiles').select('ssid, security, hidden, priority, last_connected_at').eq('device_id', device.id).order('priority'),
    db.from('device_commands').select('id, command_type, payload, created_at').eq('device_id', device.id).eq('status', 'pending').order('created_at').limit(20),
    db.from('ai_models').select('id, model_id, name, source, is_free, status').eq('status', 'active'),
  ]);

  const cfg: Record<string, unknown> = {};
  for (const c of configs || []) cfg[c.config_key] = c.config_value;

  // comandos pendentes passam a "sent"
  const pendingIds = (commands || []).map((c: any) => c.id);
  if (pendingIds.length) await db.from('device_commands').update({ status: 'sent' }).in('id', pendingIds);

  const preferred = (models || []).find((m: any) => m.model_id === 'moonshotai/kimi-k3.1-pro') || (models || [])[0] || null;

  return json({
    ok: true,
    device: { id: device.id, uid: device.device_uid, firmware_version: device.firmware_version },
    server_time: now,
    config: cfg,
    agents: agents || [],
    wifi_profiles: wifi || [],
    commands: commands || [],
    catalog: {
      active_models: (models || []).length,
      default_model: preferred ? { model_id: preferred.model_id, provider_slug: 'nvidia_nim' } : null,
    },
    sync: { interval_hours: 12, ...sync },
  });
});
