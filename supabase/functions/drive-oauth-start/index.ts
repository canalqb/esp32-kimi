import { authDevice, cors, db, json, log, randomToken } from '../_shared/util.ts';
import { cleanClientId, sanitizeReturnUrl } from '../_shared/drive.ts';

const SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/notebook',
  'openid',
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
].join(' ');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'metodo nao suportado' }, 405);

  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);

  const clientId = Deno.env.get('GOOGLE_CLIENT_ID') || '';
  const redirectUri =
    Deno.env.get('GOOGLE_REDIRECT_URI') ||
    `${Deno.env.get('SUPABASE_URL')}/functions/v1/drive-oauth-callback`;
  if (!clientId) return json({ ok: false, error: 'GOOGLE_CLIENT_ID nao configurado no servidor' }, 500);

  let returnUrl = '';
  let cid = 'default';
  try {
    const body = await req.json();
    const rawRu = typeof body?.return_url === 'string' ? body.return_url.trim() : '';
    if (rawRu) {
      returnUrl = sanitizeReturnUrl(rawRu);
      if (!returnUrl) return json({ ok: false, error: 'return_url nao permitido' }, 400);
    }
    cid = cleanClientId(body?.client_id);
  } catch (_) { /* corpo vazio */ }

  const state = randomToken(24);
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const { error } = await db.from('drive_oauth_states').insert({
    state,
    device_id: auth.device.id,
    client_id: cid,
    expires_at: expiresAt,
    return_url: returnUrl || null,
  });
  if (error) return json({ ok: false, error: 'falha ao gravar state OAuth' }, 500);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPES,
    access_type: 'offline',
    include_granted_scopes: 'true',
    prompt: 'consent',
    state,
  });

  await log(auth.device.id, 'info', 'drive-oauth-start gerado');
  return json({
    ok: true,
    auth_url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    expires_at: expiresAt,
  });
});
