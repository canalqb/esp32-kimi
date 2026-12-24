// device-config: entrega configuracao, agentes, comandos, catalogo e modelos ativos ao dispositivo.
// Requer Authorization: Bearer <token de sessao emitido por device-auth>.
import { authDevice, cors, db, json } from '../_shared/util.ts';
import { maybeSyncNvidia } from '../_shared/nvidia_sync.ts';

const KEY_ENV: Record<string, string> = {
  nvidia_nim: 'NVIDIA_API_KEY',
  gemini: 'GEMINI_API_KEY',
  ollama_cloud: 'OLLAMA_CLOUD_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  tokenrouter: 'TOKENROUTER_API_KEY',
  deepinfra: 'DEEPINFRA_API_KEY',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const device = auth.device;

  const now = new Date().toISOString();
  await db.from('devices').update({ last_seen: now, status: 'online' }).eq('id', device.id);

  // Se passaram 12h desde a ultima sincronizacao bem-sucedida, atualiza o catalogo agora.
  const sync = await maybeSyncNvidia(12).catch((e) => ({ ran: false, error: String(e) }));

  const [{ data: configs }, { data: agents }, { data: wifi }, { data: commands }, { data: models }, { data: providers }] = await Promise.all([
    db.from('device_configs').select('config_key, config_value, version').eq('device_id', device.id),
    db.from('agent_configs').select('agent_name, agent_type, config, enabled').eq('device_id', device.id).eq('enabled', true),
    db.from('wifi_profiles').select('ssid, security, hidden, priority, last_connected_at').eq('device_id', device.id).order('priority'),
    db.from('device_commands').select('id, command_type, payload, created_at').eq('device_id', device.id).eq('status', 'pending').order('created_at').limit(20),
    db.from('ai_models').select('id, model_id, name, source, is_free, status, provider_id').eq('status', 'active'),
    db.from('ai_providers').select('id, slug, is_active, auth_type'),
  ]);

  const cfg: Record<string, unknown> = {};
  for (const c of configs || []) cfg[c.config_key] = c.config_value;

  // comandos pendentes passam a "sent"
  const pendingIds = (commands || []).map((c: any) => c.id);
  if (pendingIds.length) await db.from('device_commands').update({ status: 'sent' }).in('id', pendingIds);

  const provById = new Map<string, any>((providers || []).map((p: any) => [p.id, p]));
  const operacional = (m: any) => {
    const p = provById.get(m.provider_id);
    if (!p || !p.is_active) return false;
    if (p.auth_type === 'none') return true;
    const env = KEY_ENV[p.slug];
    return !!env && !!Deno.env.get(env);
  };
  // So aparece no seletor o modelo que tem provider ativo e credencial configurada.
  const NAO_CHAT = /embed|starcoder|gliner|synthetic-video|calibration|reward|rerank|asr|tts|whisper|transcrib/i;
  const PRIORIDADE = [
    'gemini-2.5-flash',
    'gemini-flash-lite-latest',
    'moonshotai/kimi-k3.1-pro',
    'minimaxai/minimax-m3.1-flash',
    'qwen/qwen4-35b-a3b',
    'deepseek/deepseek-v4.1-flash-1017-free',
    'stepfun-ai/step-5-preview',
    'poolside/laguna-xs-2.1',
    'nvidia/nemotron-3.5-lightning-30b-a3b',
    'nvidia/nemotron-3.5-bolt-e4b',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  ];
  const modelList = (models || [])
    .filter((m: any) => operacional(m) && !NAO_CHAT.test(m.model_id))
    .sort((a: any, b: any) => {
      const ia = PRIORIDADE.indexOf(a.model_id);
      const ib = PRIORIDADE.indexOf(b.model_id);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    })
    .slice(0, 40)
    .map((m: any) => ({
      model_id: m.model_id,
      name: m.name,
      is_free: m.is_free,
      provider_slug: provById.get(m.provider_id)?.slug || '',
    }));

  const preferred = modelList.find((m: any) => m.model_id === 'gemini-2.5-flash')
    || modelList.find((m: any) => m.provider_slug === 'gemini')
    || modelList.find((m: any) => m.model_id === 'moonshotai/kimi-k3.1-pro')
    || modelList.find((m: any) => m.provider_slug === 'nvidia_nim')
    || modelList[0] || null;

  return json({
    ok: true,
    device: { id: device.id, uid: device.device_uid, firmware_version: device.firmware_version },
    server_time: now,
    config: cfg,
    agents: agents || [],
    wifi_profiles: wifi || [],
    commands: commands || [],
    catalog: {
      active_models: modelList.length,
      default_model: preferred ? { model_id: preferred.model_id, provider_slug: preferred.provider_slug } : null,
      model_list: modelList,
    },
    sync: { interval_hours: 12, ...sync },
  });
});
