import { authDevice, cors, db, json, log } from '../_shared/util.ts';

const KEY_ENV: Record<string, string> = {
  nvidia_nim: 'NVIDIA_API_KEY',
  gemini: 'GEMINI_API_KEY',
  ollama_cloud: 'OLLAMA_CLOUD_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  tokenrouter: 'TOKENROUTER_API_KEY',
  deepinfra: 'DEEPINFRA_API_KEY',
};

function maskKey(k: string) {
  const s = k.trim();
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}...${s.slice(-4)}`;
}

async function listProviders(deviceId: string) {
  const { data: providers } = await db
    .from('ai_providers')
    .select('id, slug, name, base_url, auth_type')
    .eq('is_active', true)
    .neq('auth_type', 'none')
    .order('name');
  const { data: creds } = await db
    .from('user_model_credentials')
    .select('provider_id, key_hint, is_active, updated_at')
    .eq('user_id', deviceId)
    .eq('is_active', true);

  const byProv = new Map<string, any>((creds || []).map((c: any) => [c.provider_id, c]));
  return (providers || []).map((p: any) => {
    const u = byProv.get(p.id);
    const hasEnv = !!KEY_ENV[p.slug] && !!Deno.env.get(KEY_ENV[p.slug]);
    return {
      slug: p.slug,
      name: p.name,
      has_user_key: !!u,
      user_hint: u?.key_hint || '',
      has_server_key: hasEnv,
      source: u ? 'user' : hasEnv ? 'server' : 'none',
    };
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = auth.device.id;

  if (req.method === 'GET') {
    return json({ ok: true, providers: await listProviders(deviceId) });
  }
  if (req.method !== 'POST') return json({ ok: false, error: 'use GET ou POST' }, 405);

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }
  const action = String(body.action || 'set').trim();
  const slug = String(body.provider || '').trim();
  if (!slug) return json({ ok: false, error: 'provedor obrigatorio' }, 400);

  const { data: prov } = await db
    .from('ai_providers')
    .select('id, slug, name')
    .eq('slug', slug)
    .maybeSingle();
  if (!prov) return json({ ok: false, error: 'provedor nao encontrado' }, 404);

  if (action === 'del') {
    await db
      .from('user_model_credentials')
      .delete()
      .eq('user_id', deviceId)
      .eq('provider_id', prov.id);
    await log(deviceId, 'info', `chave do usuario removida: ${slug}`);
    return json({ ok: true, providers: await listProviders(deviceId) });
  }

  const apiKey = String(body.api_key || '').trim();
  if (apiKey.length < 6) return json({ ok: false, error: 'chave/token muito curta' }, 400);

  const hint = maskKey(apiKey);
  const { error } = await db.from('user_model_credentials').upsert(
    {
      user_id: deviceId,
      provider_id: prov.id,
      encrypted_key: apiKey,
      key_hint: hint,
      is_active: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,provider_id' },
  );
  if (error) return json({ ok: false, error: 'falha ao salvar chave no servidor' }, 500);

  await log(deviceId, 'info', `chave do usuario atualizada: ${slug} (${hint})`);
  return json({ ok: true, providers: await listProviders(deviceId) });
});
