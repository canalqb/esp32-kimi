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

  const [{ data: configs }, { data: agents }, { data: wifi }, { data: commands }, { data: models }, { data: providers }, { data: userCreds }] = await Promise.all([
    db.from('device_configs').select('config_key, config_value, version').eq('device_id', device.id),
    db.from('agent_configs').select('agent_name, agent_type, config, enabled').eq('device_id', device.id).eq('enabled', true),
    db.from('wifi_profiles').select('ssid, security, hidden, priority, last_connected_at').eq('device_id', device.id).order('priority'),
    db.from('device_commands').select('id, command_type, payload, created_at').eq('device_id', device.id).eq('status', 'pending').order('created_at').limit(20),
    db.from('ai_models').select('id, model_id, name, source, is_free, status, provider_id').eq('status', 'active'),
    db.from('ai_providers').select('id, slug, is_active, auth_type'),
    db.from('user_model_credentials').select('provider_id').eq('user_id', device.id).eq('is_active', true),
  ]);

  const cfg: Record<string, unknown> = {};
  for (const c of configs || []) cfg[c.config_key] = c.config_value;

  // comandos pendentes passam a "sent"
  const pendingIds = (commands || []).map((c: any) => c.id);
  if (pendingIds.length) await db.from('device_commands').update({ status: 'sent' }).in('id', pendingIds);

  const provById = new Map<string, any>((providers || []).map((p: any) => [p.id, p]));
  // Chaves cadastradas pelo admin no painel (user_model_credentials) tambem valem para
  // todo o dispositivo, mesmo quando a sessao/navegador atual tem outro client_id.
  const userKeyProvIds = new Set<string>((userCreds || []).map((c: any) => String(c.provider_id || '')));
  const operacional = (m: any) => {
    const p = provById.get(m.provider_id);
    if (!p || !p.is_active) return false;
    if (p.auth_type === 'none') return true;
    if (userKeyProvIds.has(String(p.id))) return true;
    const env = KEY_ENV[p.slug];
    return !!env && !!Deno.env.get(env);
  };
  // So aparece no seletor o modelo que tem provider ativo e credencial configurada.
  const NAO_CHAT = /embed|starcoder|gliner|synthetic-video|calibration|reward|rerank|asr|tts|whisper|transcrib/i;
  const PRIORIDADE = [
    'gemini-2.5-flash',
    'gemini-flash-lite-latest',
    'gemini-2.5-flash-lite',
    'gemini-flash-latest',
    'deepseek/deepseek-v4.1-flash-1214-free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'moonshotai/kimi-k3.1-pro',
    'minimaxai/minimax-m3.1-flash',
    'qwen/qwen4-35b-a3b',
    'deepseek/deepseek-v4.1-flash-1017-free',
    'stepfun-ai/step-5-preview',
    'poolside/laguna-xs-2.1',
    'nvidia/nemotron-3.5-lightning-30b-a3b',
    'nvidia/nemotron-3.5-bolt-e4b',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
    'z-ai/glm-5.3:free',
    'nvidia/nemotron-3.5-lightning:free',
    'nvidia/nemotron-3.5-super-vl:free',
    'nvidia/nemotron-3-ultra-550b-a55b:free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'google/gemma-4-26b-a4b-it:free',
    'google/gemma-4-31b-it:free',
    'openrouter/free',
  ];
  const PROVIDER_RANK = ['gemini', 'tokenrouter', 'nvidia_nim', 'openrouter', 'deepseek', 'deepinfra', 'ollama_cloud', 'ollama_local'];
  const providerRank = (slug: string) => {
    const i = PROVIDER_RANK.indexOf(slug);
    return i < 0 ? 999 : i;
  };
  const seenModelIds = new Set<string>();
  const modelList = (models || [])
    .filter((m: any) => operacional(m) && !NAO_CHAT.test(m.model_id))
    .sort((a: any, b: any) => {
      const fa = a.is_free ? 0 : 1;
      const fb = b.is_free ? 0 : 1;
      if (fa !== fb) return fa - fb;
      const ia = PRIORIDADE.indexOf(a.model_id);
      const ib = PRIORIDADE.indexOf(b.model_id);
      const pa = ia < 0 ? 999 : ia;
      const pb = ib < 0 ? 999 : ib;
      if (pa !== pb) return pa - pb;
      const ra = providerRank(String(provById.get(a.provider_id)?.slug || ''));
      const rb = providerRank(String(provById.get(b.provider_id)?.slug || ''));
      if (ra !== rb) return ra - rb;
      return String(a.model_id || '').localeCompare(String(b.model_id || ''));
    })
    // Um mesmo model_id pode existir em mais de um provedor (ex.: TokenRouter e OpenRouter).
    // Mantemos apenas a primeira ocorrencia (a de maior prioridade) no seletor do dispositivo.
    .filter((m: any) => {
      const id = String(m.model_id || '');
      if (!id || seenModelIds.has(id)) return false;
      seenModelIds.add(id);
      return true;
    })
    .slice(0, 80)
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
