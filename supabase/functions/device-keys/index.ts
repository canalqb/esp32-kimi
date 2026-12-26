import { authDevice, cors, db, json, log } from '../_shared/util.ts';
import { cleanClientId, ensureDriveStructure, getDriveAuth, upsertDriveJsonFile } from '../_shared/drive.ts';
import { decryptUserSecret, encryptUserSecret } from '../_shared/secrets.ts';

const KEY_ENV: Record<string, string> = {
  nvidia_nim: 'NVIDIA_API_KEY',
  gemini: 'GEMINI_API_KEY',
  ollama_cloud: 'OLLAMA_CLOUD_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  tokenrouter: 'TOKENROUTER_API_KEY',
  deepinfra: 'DEEPINFRA_API_KEY',
};

const MAX_KEYS_PER_PROVIDER = 10;
const MAX_KEY_LEN = 4096;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function maskKey(k: string) {
  const s = k.trim();
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}...${s.slice(-4)}`;
}

function cleanLabel(raw: unknown) {
  return String(raw || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 60);
}

async function listProviders(deviceId: string, clientId: string) {
  const { data: providers } = await db
    .from('ai_providers')
    .select('id, slug, name, base_url, auth_type')
    .eq('is_active', true)
    .neq('auth_type', 'none')
    .order('name');
  const { data: creds } = await db
    .from('user_model_credentials')
    .select('id, provider_id, client_id, key_hint, label, is_active, updated_at, created_at')
    .eq('user_id', deviceId)
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });

  const byProv = new Map<string, any[]>();
  for (const c of creds || []) {
    const arr = byProv.get(c.provider_id) || [];
    arr.push(c);
    byProv.set(c.provider_id, arr);
  }
  return (providers || []).map((p: any) => {
    const all = byProv.get(p.id) || [];
    const own = all.filter((c: any) => String(c.client_id || '') === clientId);
    const list = own.length ? own : all;
    const shared = !own.length && all.length > 0;
    const keys = list.map((c: any) => ({
      id: String(c.id || ''),
      hint: String(c.key_hint || ''),
      label: String(c.label || ''),
      updated_at: String(c.updated_at || ''),
      created_at: String(c.created_at || ''),
    }));
    const hasEnv = !!KEY_ENV[p.slug] && !!Deno.env.get(KEY_ENV[p.slug]);
    return {
      slug: p.slug,
      name: p.name,
      has_user_key: keys.length > 0,
      user_hint: keys[0]?.hint || '',
      key_count: keys.length,
      keys,
      shared,
      has_server_key: hasEnv,
      source: keys.length ? 'user' : hasEnv ? 'server' : 'none',
    };
  });
}

async function syncModelsFileToDrive(deviceId: string, clientId: string) {
  const st = await ensureDriveStructure(deviceId, clientId);
  if (!st.ok) return { ok: false as const, error: `Google Drive obrigatorio: ${st.error}` };
  const drv = await getDriveAuth(deviceId, clientId);
  if (!drv) return { ok: false as const, error: 'Google Drive nao conectado' };

  const { data: providers } = await db
    .from('ai_providers')
    .select('id, slug, name, base_url, auth_type')
    .eq('is_active', true)
    .order('name');
  const { data: models } = await db
    .from('ai_models')
    .select('provider_id, model_id, display_name, status')
    .eq('status', 'active');
  const { data: creds } = await db
    .from('user_model_credentials')
    .select('provider_id, client_id, key_hint, label, updated_at')
    .eq('user_id', deviceId)
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });

  const credsByProv = new Map<string, any[]>();
  for (const c of creds || []) {
    const arr = credsByProv.get(c.provider_id) || [];
    arr.push(c);
    credsByProv.set(c.provider_id, arr);
  }
  const modsByProv = new Map<string, string[]>();
  for (const m of models || []) {
    const arr = modsByProv.get(m.provider_id) || [];
    arr.push(m.model_id);
    modsByProv.set(m.provider_id, arr);
  }

  const doc = {
    atualizado_em: new Date().toISOString(),
    client_id: clientId,
    conta: st.account,
    pasta_canalqb_id: st.folder_id,
    provedores: (providers || []).map((p: any) => {
      const all = credsByProv.get(p.id) || [];
      const own = all.filter((c: any) => String(c.client_id || '') === clientId);
      const list = own.length ? own : all;
      return {
        slug: p.slug,
        nome: p.name,
        base_url: p.base_url,
        auth_type: p.auth_type,
        has_key: list.length > 0,
        key_hint: list[0]?.key_hint || '',
        keys_count: list.length,
        shared: !own.length && all.length > 0,
        keys: list.map((c: any) => ({
          hint: c.key_hint || '',
          label: c.label || '',
          updated_at: c.updated_at || '',
        })),
        modelos: modsByProv.get(p.id) || [],
      };
    }),
  };

  const up = await upsertDriveJsonFile(drv, st.config_folder_id, 'config_modelos.json', doc);
  if (!up.ok) return { ok: false as const, error: up.error };
  return { ok: true as const, file_id: up.id, path: 'CanalQb_AI/config/config_modelos.json' };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = auth.device.id;

  if (req.method === 'GET') {
    const u = new URL(req.url);
    const cid = cleanClientId(u.searchParams.get('cid') || req.headers.get('x-client-id'));
    const drv = await getDriveAuth(deviceId, cid);
    return json({
      ok: true,
      client_id: cid,
      drive_connected: !!drv,
      drive_file: 'CanalQb_AI/config/config_modelos.json',
      max_keys_per_provider: MAX_KEYS_PER_PROVIDER,
      providers: await listProviders(deviceId, cid),
    });
  }
  if (req.method !== 'POST') return json({ ok: false, error: 'use GET ou POST' }, 405);

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  const cid = cleanClientId(body.client_id || req.headers.get('x-client-id'));
  const action = String(body.action || 'set').trim();

  if (action === 'list') {
    const drv = await getDriveAuth(deviceId, cid);
    return json({
      ok: true,
      client_id: cid,
      drive_connected: !!drv,
      drive_file: 'CanalQb_AI/config/config_modelos.json',
      max_keys_per_provider: MAX_KEYS_PER_PROVIDER,
      providers: await listProviders(deviceId, cid),
    });
  }

  const drvCheck = await getDriveAuth(deviceId, cid);
  if (!drvCheck) {
    return json({ ok: false, error: 'Google Drive obrigatorio: conecte o Drive neste computador antes de salvar chaves' }, 400);
  }

  const slug = String(body.provider || '').trim();
  if (!slug) return json({ ok: false, error: 'provedor obrigatorio' }, 400);

  const { data: prov } = await db
    .from('ai_providers')
    .select('id, slug, name')
    .eq('slug', slug)
    .maybeSingle();
  if (!prov) return json({ ok: false, error: 'provedor nao encontrado' }, 404);

  if (action === 'del') {
    const credId = String(body.credential_id || body.key_id || '').trim();
    if (credId) {
      if (!UUID_RE.test(credId)) return json({ ok: false, error: 'credential_id invalido' }, 400);
      await db
        .from('user_model_credentials')
        .delete()
        .eq('id', credId)
        .eq('user_id', deviceId)
        .eq('provider_id', prov.id);
    } else {
      await db
        .from('user_model_credentials')
        .delete()
        .eq('user_id', deviceId)
        .eq('provider_id', prov.id);
    }
    const sync = await syncModelsFileToDrive(deviceId, cid);
    await log(deviceId, 'info', credId ? `chave removida e sincronizada no Drive: ${slug}` : `todas as chaves removidas e sincronizadas no Drive: ${slug}`, { client_id: cid });
    return json({
      ok: true,
      client_id: cid,
      drive_synced: sync.ok,
      drive_file: 'CanalQb_AI/config/config_modelos.json',
      drive_error: sync.ok ? '' : sync.error,
      providers: await listProviders(deviceId, cid),
    });
  }

  const apiKey = String(body.api_key || '').trim();
  if (apiKey.length < 6) return json({ ok: false, error: 'chave/token muito curta' }, 400);
  if (apiKey.length > MAX_KEY_LEN) return json({ ok: false, error: 'chave/token muito longa' }, 400);
  const label = cleanLabel(body.label);

  const { data: existing } = await db
    .from('user_model_credentials')
    .select('id, encrypted_key, label, client_id')
    .eq('user_id', deviceId)
    .eq('provider_id', prov.id)
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });

  // Evita duplicar a mesma chave no provedor (inclusive entre sessoes do mesmo dispositivo).
  for (const row of existing || []) {
    const plain = await decryptUserSecret(row.encrypted_key);
    if (plain && plain === apiKey) {
      let labelUpdated = false;
      if (label && label !== String(row.label || '')) {
        await db
          .from('user_model_credentials')
          .update({ label, updated_at: new Date().toISOString() })
          .eq('id', row.id)
          .eq('user_id', deviceId);
        labelUpdated = true;
      }
      const sync = labelUpdated ? await syncModelsFileToDrive(deviceId, cid) : { ok: true as const, file_id: '', path: 'CanalQb_AI/config/config_modelos.json' };
      if (labelUpdated && !sync.ok) return json({ ok: false, error: sync.error }, 502);
      return json({
        ok: true,
        duplicate: true,
        key_id: String(row.id || ''),
        client_id: cid,
        drive_synced: sync.ok,
        drive_file: sync.path,
        file_id: sync.file_id || '',
        providers: await listProviders(deviceId, cid),
      });
    }
  }

  if ((existing || []).length >= MAX_KEYS_PER_PROVIDER) {
    return json({ ok: false, error: `limite de ${MAX_KEYS_PER_PROVIDER} chaves por provedor atingido; remova uma chave antes de adicionar outra` }, 400);
  }

  const hint = maskKey(apiKey);
  let encryptedKey = '';
  try {
    encryptedKey = await encryptUserSecret(apiKey);
  } catch (_) {
    return json({ ok: false, error: 'falha ao criptografar chave no servidor' }, 500);
  }
  const { data: inserted, error } = await db
    .from('user_model_credentials')
    .insert({
      user_id: deviceId,
      client_id: cid,
      provider_id: prov.id,
      encrypted_key: encryptedKey,
      key_hint: hint,
      label,
      is_active: true,
    })
    .select('id')
    .single();
  if (error) return json({ ok: false, error: 'falha ao salvar chave no servidor' }, 500);

  const sync = await syncModelsFileToDrive(deviceId, cid);
  if (!sync.ok) return json({ ok: false, error: sync.error }, 502);
  await log(deviceId, 'info', `chave adicionada no servidor e metadados sincronizados no Drive (config_modelos.json): ${slug} (${hint})`, { client_id: cid });
  return json({
    ok: true,
    duplicate: false,
    key_id: String(inserted?.id || ''),
    client_id: cid,
    drive_synced: true,
    drive_file: sync.path,
    file_id: sync.file_id,
    providers: await listProviders(deviceId, cid),
  });
});
