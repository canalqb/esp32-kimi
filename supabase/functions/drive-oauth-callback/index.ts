import { db, log } from '../_shared/util.ts';

function html(title: string, body: string, status = 200) {
  return new Response(
    `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:system-ui,sans-serif;background:#f2f6fc;color:#16223d;padding:32px;max-width:560px;margin:0 auto}main{background:#fff;border:1px solid #dde5f1;border-radius:14px;padding:22px}h1{font-size:20px;margin:0 0 10px}p{font-size:14px;line-height:1.6;color:#475569}</style></head><body><main><h1>${title}</h1>${body}</main></body></html>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8' } },
  );
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';
  const err = url.searchParams.get('error') || '';

  if (err) return html('Autorizacao cancelada', `<p>O Google retornou: <code>${err}</code>. Pode fechar esta aba e tentar novamente no ESP32.</p>`, 400);
  if (!code || !state) return html('Parametros incompletos', '<p>Faltam code ou state na resposta do Google.</p>', 400);

  const { data: st } = await db
    .from('drive_oauth_states')
    .select('*')
    .eq('state', state)
    .maybeSingle();
  if (!st || st.used || new Date(st.expires_at).getTime() < Date.now()) {
    return html('Sessao expirada', '<p>Este link de autorizacao expirou ou ja foi usado. Volte ao ESP32 e clique em Conectar novamente.</p>', 400);
  }
  await db.from('drive_oauth_states').update({ used: true }).eq('state', state);

  const clientId = Deno.env.get('GOOGLE_CLIENT_ID') || '';
  const clientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET') || '';
  const redirectUri =
    Deno.env.get('GOOGLE_REDIRECT_URI') ||
    `${Deno.env.get('SUPABASE_URL')}/functions/v1/drive-oauth-callback`;

  const tokRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  const tok = await tokRes.json();
  if (!tokRes.ok || !tok.access_token) {
    await log(st.device_id, 'error', 'drive-oauth-callback: falha ao trocar code');
    return html('Falha na autorizacao', `<p>Nao foi possivel trocar o codigo de autorizacao: <code>${tok.error || tokRes.status}</code>.</p>`, 502);
  }

  let email = '';
  try {
    const ui = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tok.access_token}` },
    });
    if (ui.ok) {
      const u = await ui.json();
      email = u.email || '';
    }
  } catch (_) { /* opcional */ }

  const expiresAt = new Date(Date.now() + Number(tok.expires_in || 3600) * 1000).toISOString();
  const payload: Record<string, unknown> = {
    device_id: st.device_id,
    account_email: email,
    scope: tok.scope || 'https://www.googleapis.com/auth/drive.file',
    access_token: tok.access_token,
    access_expires_at: expiresAt,
    updated_at: new Date().toISOString(),
  };
  if (tok.refresh_token) payload.refresh_token = tok.refresh_token;

  await db.from('drive_connections').upsert(payload, { onConflict: 'device_id' });
  await log(st.device_id, 'info', 'Google Drive autorizado', { email });

  return html(
    'Google Drive conectado',
    `<p>Conta autorizada: <b>${email || 'conta Google'}</b>.</p><p>Pode fechar esta aba e voltar para a tela do ESP32 (ela atualiza sozinha em ate 5 segundos) para informar a pasta do Drive.</p>`,
  );
});
