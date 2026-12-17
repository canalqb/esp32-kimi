import { authDevice, cors, json, log } from '../_shared/util.ts';
import { ensureDriveStructure, getDriveAuth, upsertDriveJsonFile } from '../_shared/drive.ts';

function fmtBytes(n: number) {
  if (!Number.isFinite(n) || n < 0) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${u[i]}`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = auth.device.id;

  if (req.method === 'POST') {
    let body: Record<string, any> = {};
    try { body = await req.json(); } catch (_) { return json({ ok: false, error: 'JSON invalido' }, 400); }
    const action = String(body.action || '').trim();

    if (action === 'setup_folder') {
      const folderId = String(body.folder_id || '').trim();
      const res = await ensureDriveStructure(deviceId, folderId);
      if (!res.ok) return json({ ok: false, error: res.error }, 400);
      await log(deviceId, 'info', 'Estrutura CanalQb_AI criada/validada no Drive', { root: res.folder_id });
      return json({
        ok: true,
        connected: true,
        account: res.account,
        folder: res.folder_id,
        folder_url: res.folder_url,
        note: res.note,
      });
    }

    if (action === 'save_cloudflare') {
      const st = await ensureDriveStructure(deviceId);
      if (!st.ok) return json({ ok: false, error: `Google Drive obrigatorio: ${st.error}` }, 400);
      const drv = await getDriveAuth(deviceId);
      if (!drv) return json({ ok: false, error: 'Google Drive nao conectado' }, 400);
      const tid = String(body.tunnel_id || '').trim();
      const payload = {
        atualizado_em: new Date().toISOString(),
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
      await log(deviceId, 'info', 'config_cloudflare.json salvo no Drive');
      return json({ ok: true, drive_file: 'CanalQb_AI/config/config_cloudflare.json', file_id: up.id });
    }

    return json({ ok: false, error: 'acao invalida' }, 400);
  }

  if (req.method !== 'GET') return json({ ok: false, error: 'metodo nao suportado' }, 405);

  const drv = await getDriveAuth(deviceId);
  if (!drv) {
    return json({ ok: true, connected: false, account: '', folder: '', quota: '' });
  }

  let quota = '';
  try {
    const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota', {
      headers: { Authorization: `Bearer ${drv.access}` },
    });
    if (r.ok) {
      const j = await r.json();
      const used = Number(j?.storageQuota?.usageInDrive || j?.storageQuota?.usage || 0);
      const lim = Number(j?.storageQuota?.limit || 0);
      quota = lim > 0 ? `${fmtBytes(used)} de ${fmtBytes(lim)}` : fmtBytes(used);
    }
  } catch (_) { /* opcional */ }

  const folder = drv.conn.root_folder_id || drv.conn.folder_id || '';
  return json({
    ok: true,
    connected: true,
    account: drv.conn.account_email || '',
    folder,
    folder_url: folder ? `https://drive.google.com/drive/folders/${folder}` : '',
    scope: drv.conn.scope || 'drive.file',
    quota,
  });
});
