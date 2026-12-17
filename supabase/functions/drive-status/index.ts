import { authDevice, cors, db, json } from '../_shared/util.ts';

function fmtBytes(n: number) {
  if (!Number.isFinite(n) || n < 0) return '';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${u[i]}`;
}

async function refreshAccessToken(refreshToken: string) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: Deno.env.get('GOOGLE_CLIENT_ID') || '',
      client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET') || '',
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) return null;
  return await res.json();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'GET') return json({ ok: false, error: 'metodo nao suportado' }, 405);

  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);

  const { data: conn } = await db
    .from('drive_connections')
    .select('*')
    .eq('device_id', auth.device.id)
    .maybeSingle();

  if (!conn || (!conn.refresh_token && !conn.access_token)) {
    return json({ ok: true, connected: false, account: '', folder: '', quota: '' });
  }

  let access = conn.access_token || '';
  if ((!access || new Date(conn.access_expires_at || 0).getTime() < Date.now() + 60_000) && conn.refresh_token) {
    const t = await refreshAccessToken(conn.refresh_token);
    if (t?.access_token) {
      access = t.access_token;
      await db.from('drive_connections').update({
        access_token: access,
        access_expires_at: new Date(Date.now() + Number(t.expires_in || 3600) * 1000).toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('device_id', auth.device.id);
    }
  }

  let quota = '';
  if (access) {
    try {
      const r = await fetch('https://www.googleapis.com/drive/v3/about?fields=storageQuota', {
        headers: { Authorization: `Bearer ${access}` },
      });
      if (r.ok) {
        const j = await r.json();
        const used = Number(j?.storageQuota?.usageInDrive || j?.storageQuota?.usage || 0);
        const lim = Number(j?.storageQuota?.limit || 0);
        quota = lim > 0 ? `${fmtBytes(used)} de ${fmtBytes(lim)}` : fmtBytes(used);
      }
    } catch (_) { /* opcional */ }
  }

  return json({
    ok: true,
    connected: true,
    account: conn.account_email || '',
    folder: conn.folder_id || '',
    scope: conn.scope || 'drive.file',
    quota,
  });
});
