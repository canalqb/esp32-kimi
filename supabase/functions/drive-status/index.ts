import { authDevice, cors, db, json, log } from '../_shared/util.ts';
import { cleanClientId, discoverExistingDriveFolder, ensureDriveStructure, getDriveAuth, readDriveJsonFile, upsertDriveJsonFile } from '../_shared/drive.ts';

function fmtBytes(n: number) {
  if (!Number.isFinite(n) || n < 0) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${u[i]}`;
}

async function buildStatus(deviceId: string, adminEmail: string, clientId: string, withConfig = false) {
  const cid = cleanClientId(clientId);
  let drv = await getDriveAuth(deviceId, cid);
  if (!drv) {
    return { ok: true, client_id: cid, connected: false, is_admin: false, account: '', folder: '', quota: '' };
  }

  let folder = drv.conn.root_folder_id || drv.conn.folder_id || '';
  let cfgFolderId = drv.conn.config_folder_id || '';

  const fetchQuota = async (token: string) => {
    const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota', {
      headers: { Authorization: `Bearer ${token}` },
    });
    return r;
  };

  let quota = '';
  let config: unknown = null;
  try {
    const [aboutRes, cfgInitial] = await Promise.all([
      fetchQuota(drv.access),
      withConfig && cfgFolderId ? readDriveJsonFile(drv.access, cfgFolderId, 'config_geral.json') : Promise.resolve(null),
    ]);
    let r = aboutRes;
    config = cfgInitial;
    if (r.status === 401) {
      drv = await getDriveAuth(deviceId, cid, true);
      if (!drv) {
        return { ok: true, client_id: cid, connected: false, is_admin: false, account: '', folder: '', quota: '' };
      }
      const [retryAbout, retryCfg] = await Promise.all([
        fetchQuota(drv.access),
        withConfig && cfgFolderId ? readDriveJsonFile(drv.access, cfgFolderId, 'config_geral.json') : Promise.resolve(null),
      ]);
      r = retryAbout;
      config = retryCfg;
      if (r.status === 401) {
        return { ok: true, client_id: cid, connected: false, is_admin: false, account: '', folder: '', quota: '' };
      }
    }
    if (r.ok) {
      const j = await r.json();
      const used = Number(j?.storageQuota?.usageInDrive || j?.storageQuota?.usage || 0);
      const lim = Number(j?.storageQuota?.limit || 0);
      quota = lim > 0 ? `${fmtBytes(used)} de ${fmtBytes(lim)}` : fmtBytes(used);
    }
  } catch (_) { /* opcional */ }

  if (!folder || !cfgFolderId) {
    const discovered = await discoverExistingDriveFolder(deviceId, cid);
    if (discovered) {
      folder = discovered.root_folder_id;
      cfgFolderId = discovered.config_folder_id;
    } else {
      const ens = await ensureDriveStructure(deviceId, cid);
      if (ens.ok) {
        folder = ens.folder_id;
        cfgFolderId = ens.config_folder_id;
      }
    }
    if (withConfig && cfgFolderId && !config) {
      config = await readDriveJsonFile(drv.access, cfgFolderId, 'config_geral.json');
    }
  }

  const acc = String(drv.conn.account_email || '').toLowerCase();
  const adm = String(adminEmail || '').toLowerCase();
  const isAdmin = !!acc && !!adm && acc === adm;

  return {
    ok: true,
    client_id: cid,
    connected: true,
    is_admin: isAdmin,
    account: drv.conn.account_email || '',
    folder,
    folder_url: folder ? `https://drive.google.com/drive/folders/${folder}` : '',
    scope: drv.conn.scope || 'drive.file',
    quota,
    ...(withConfig ? { config } : {}),
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = auth.device.id;
  const adminEmail = String(auth.device.admin_email || '');

  if (req.method === 'GET') {
    const u = new URL(req.url);
    const cid = cleanClientId(u.searchParams.get('cid') || req.headers.get('x-client-id'));
    const withCfg = u.searchParams.get('config') === '1';
    return json(await buildStatus(deviceId, adminEmail, cid, withCfg));
  }

  if (req.method !== 'POST') return json({ ok: false, error: 'metodo nao suportado' }, 405);

  let body: Record<string, any> = {};
  try { body = await req.json(); } catch (_) { return json({ ok: false, error: 'JSON invalido' }, 400); }
  const action = String(body.action || 'check').trim();
  const cid = cleanClientId(body.client_id || req.headers.get('x-client-id'));

  if (action === 'check') {
    return json(await buildStatus(deviceId, adminEmail, cid, body.with_config !== false));
  }

  if (action === 'verify_admin') {
    const drv = await getDriveAuth(deviceId, cid);
    const acc = String(drv?.conn?.account_email || '').toLowerCase();
    const adm = adminEmail.toLowerCase();
    const isAdmin = !!acc && !!adm && acc === adm;
    return json({ ok: true, is_admin: isAdmin });
  }

  if (action === 'disconnect') {
    await db.from('drive_connections').delete().eq('device_id', deviceId).eq('client_id', cid);
    await log(deviceId, 'info', 'Google Drive desconectado neste computador', { client_id: cid });
    return json({ ok: true, connected: false, is_admin: false, client_id: cid });
  }

  if (action === 'setup_folder') {
    const folderId = String(body.folder_id || '').trim();
    const res = await ensureDriveStructure(deviceId, cid, folderId);
    if (!res.ok) return json({ ok: false, error: res.error }, 400);
    await log(deviceId, 'info', 'Estrutura CanalQb_AI criada/validada no Drive', { client_id: cid, root: res.folder_id });
    const st = await buildStatus(deviceId, adminEmail, cid, true);
    return json({ ...st, note: res.note });
  }

  if (action === 'save_config') {
    const st = await ensureDriveStructure(deviceId, cid);
    if (!st.ok) return json({ ok: false, error: `Google Drive obrigatorio: ${st.error}` }, 400);
    const drv = await getDriveAuth(deviceId, cid);
    if (!drv) return json({ ok: false, error: 'Google Drive nao conectado' }, 400);
    const cfgPayload = {
      atualizado_em: new Date().toISOString(),
      client_id: cid,
      conta: st.account,
      ...(typeof body.config === 'object' && body.config ? body.config : {}),
    };
    const up = await upsertDriveJsonFile(drv.access, st.config_folder_id, 'config_geral.json', cfgPayload);
    if (!up.ok) return json({ ok: false, error: up.error }, 502);
    await log(deviceId, 'info', 'config_geral.json salvo no Drive', { client_id: cid });
    return json({ ok: true, drive_file: 'CanalQb_AI/config/config_geral.json', file_id: up.id });
  }

  if (action === 'save_cloudflare') {
    const drv = await getDriveAuth(deviceId, cid);
    if (!drv) return json({ ok: false, error: 'Google Drive nao conectado' }, 400);
    const acc = String(drv.conn.account_email || '').toLowerCase();
    if (!adminEmail || acc !== adminEmail.toLowerCase()) {
      return json({ ok: false, error: 'Acesso restrito ao administrador do dispositivo' }, 403);
    }
    const st = await ensureDriveStructure(deviceId, cid);
    if (!st.ok) return json({ ok: false, error: `Google Drive obrigatorio: ${st.error}` }, 400);
    const tid = String(body.tunnel_id || '').trim();
    const payload = {
      atualizado_em: new Date().toISOString(),
      client_id: cid,
      hostname: String(body.hostname || '').trim(),
      mode: String(body.mode || 'cloudflare').trim(),
      tunnel_name: String(body.tunnel_name || '').trim(),
      tunnel_id: tid,
      account_id: String(body.account_id || '').trim(),
      zone_id: String(body.zone_id || '').trim(),
      no_tls_verify: body.no_tls_verify !== false,
      cname_target: tid ? `${tid}.cfargotunnel.com` : '',
      local_target: String(body.local_target || '').trim(),
      tunnel_token: String(body.tunnel_token || '').trim(),
      api_token: String(body.api_token || '').trim(),
    };
    const up = await upsertDriveJsonFile(drv.access, st.config_folder_id, 'config_cloudflare.json', payload);
    if (!up.ok) return json({ ok: false, error: up.error }, 502);
    await log(deviceId, 'info', 'config_cloudflare.json salvo no Drive', { client_id: cid });
    return json({ ok: true, drive_file: 'CanalQb_AI/config/config_cloudflare.json', file_id: up.id });
  }

  return json({ ok: false, error: 'acao invalida' }, 400);
});
