import { db, log } from '../_shared/util.ts';
import { discoverExistingDriveFolder, ensureDriveStructure, sanitizeReturnUrl } from '../_shared/drive.ts';
import { encryptDriveToken } from '../_shared/secrets.ts';

function msg(title: string, lines: string[], status = 200) {
  const text = `${title}\n\n${lines.join('\n')}\n`;
  return new Response(text, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

function redirectBack(returnUrl: string | null | undefined, params: Record<string, string>) {
  const safe = sanitizeReturnUrl(returnUrl);
  if (!safe) return null;
  const sep = safe.includes('?') ? '&' : '?';
  const qs = new URLSearchParams(params).toString();
  return new Response(null, {
    status: 302,
    headers: { Location: `${safe}${sep}${qs}`, 'Cache-Control': 'no-store' },
  });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const code = url.searchParams.get('code') || '';
  const state = url.searchParams.get('state') || '';
  const err = url.searchParams.get('error') || '';

  const { data: st } = state
    ? await db.from('drive_oauth_states').select('*').eq('state', state).maybeSingle()
    : { data: null };

  if (err) {
    const redir = redirectBack(st?.return_url, { ok: '0', err });
    if (redir) return redir;
    return msg('Autorizacao cancelada', [`O Google retornou: ${err}`, 'Pode fechar esta aba e tentar novamente no ESP32.'], 400);
  }
  if (!code || !state) return msg('Parametros incompletos', ['Faltam code ou state na resposta do Google.'], 400);

  if (!st || st.used || new Date(st.expires_at).getTime() < Date.now()) {
    const redir = redirectBack(st?.return_url, { ok: '0', err: 'sessao_expirada' });
    if (redir) return redir;
    return msg('Sessao expirada', ['Este link de autorizacao expirou ou ja foi usado.', 'Volte ao ESP32 e clique em Conectar novamente.'], 400);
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
    const redir = redirectBack(st.return_url, { ok: '0', err: String(tok.error || tokRes.status) });
    if (redir) return redir;
    return msg('Falha na autorizacao', [`Nao foi possivel trocar o codigo de autorizacao: ${tok.error || tokRes.status}`], 502);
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
  const cid = st.client_id || 'default';
  const payload: Record<string, unknown> = {
    device_id: st.device_id,
    client_id: cid,
    account_email: email,
    scope: tok.scope || 'https://www.googleapis.com/auth/drive.file',
    access_token: await encryptDriveToken(String(tok.access_token || '')),
    access_expires_at: expiresAt,
    updated_at: new Date().toISOString(),
  };
  if (tok.refresh_token) {
    payload.refresh_token = await encryptDriveToken(String(tok.refresh_token));
  } else if (email) {
    // Se o Google nao reenviou refresh_token (mesma conta ja autorizada), preserva o refresh_token ativo dessa conta.
    const { data: prev } = await db
      .from('drive_connections')
      .select('refresh_token')
      .eq('device_id', st.device_id)
      .eq('account_email', email)
      .not('refresh_token', 'is', null)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (prev?.refresh_token) payload.refresh_token = await encryptDriveToken(String(prev.refresh_token));
  }

  await db.from('drive_connections').upsert(payload, { onConflict: 'device_id,client_id' });
  // Primeiro e-mail Google conectado neste ESP32 torna-se o administrador
  if (email) {
    const { data: dev } = await db.from('devices').select('admin_email').eq('id', st.device_id).maybeSingle();
    if (dev && !dev.admin_email) {
      await db.from('devices').update({ admin_email: email }).eq('id', st.device_id);
    }
  }
  let found = await discoverExistingDriveFolder(st.device_id, cid);
  if (!found?.root_folder_id) {
    const ens = await ensureDriveStructure(st.device_id, cid);
    if (ens.ok) found = { folder_id: ens.folder_id, root_folder_id: ens.folder_id, config_folder_id: ens.config_folder_id };
  }
  await log(st.device_id, 'info', 'Google Drive autorizado', {
    email,
    client_id: cid,
    auto_folder: found?.root_folder_id || '',
  });

  const redir = redirectBack(st.return_url, { ok: '1', account: email });
  if (redir) return redir;

  return msg('Google Drive conectado com sucesso!', [
    `Conta autorizada: ${email || 'conta Google'}`,
    '',
    'Pode fechar esta aba e voltar para a tela do ESP32 para informar a pasta do Drive.',
  ]);
});
