import { authDevice, cors, db, json, log } from '../_shared/util.ts';
import { cleanClientId, getDriveAuth } from '../_shared/drive.ts';
import {
  decryptPortalPassword,
  encryptPortalPassword,
  nextcloudDavList,
  nextcloudOcsUser,
  portalBrowse,
  portalExec,
  portalFetch,
  portalLogin,
  portalStream,
  portalTest,
  supportPortalSearchClients,
  type PortalConfig,
  validatePortalUrl,
} from '../_shared/portal.ts';
import {
  addMonitorNote,
  attachMediaToTicket,
  checkDueSerialsOncePerDay,
  ensureSerialWatch,
  getMonitorDetail,
  listMonitors,
  removeMonitorExplicit,
  searchAndTrackTickets,
} from '../_shared/ticket_monitor.ts';
import {
  computeTicketAnalytics,
  detectTicketAnalyticsQuery,
  formatTicketAnalyticsMarkdown,
  loadAllTicketsForAnalytics,
} from '../_shared/ticket_analytics.ts';
import {
  loadDailyPortalBriefing,
  runDailyPortalIntelligence,
} from '../_shared/portal_daily_intel.ts';
import {
  clearPortalSession,
  deletePortalRoute,
  detectInteractiveChallenge,
  extractSessionArtifacts,
  listPortalAccessLogs,
  listPortalRoutes,
  loadPortalSession,
  savePortalRoute,
  savePortalSession,
  submitPortalChallenge,
} from '../_shared/portal_session_cache.ts';

function slugifyPortalName(text: string) {
  return (
    String(text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, 48) || 'portal'
  );
}

function normText(s: unknown) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function sanitizePortal(row: any) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    url: row.url,
    username: row.username || '',
    has_password: !!row.password_ciphertext,
    password_hint: row.password_hint || (row.password_ciphertext ? '********' : ''),
    allow_self_signed: !!row.allow_self_signed,
    kind: row.kind || 'auto',
    is_active: !!row.is_active,
    shared: row.shared !== false,
    created_at: row.created_at || '',
    updated_at: row.updated_at || '',
  };
}

function portalFromRow(row: any): PortalConfig {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    url: row.url,
    username: row.username || '',
    allow_self_signed: !!row.allow_self_signed,
    kind: row.kind || 'auto',
  };
}

function inactivePortalError(row: any) {
  if (row && row.is_active === false) {
    return json({ ok: false, error: 'Acesso externo desativado para este portal', portal: sanitizePortal(row) });
  }
  return null;
}

async function isAdminFor(deviceId: string, adminEmail: string, clientId: string) {
  if (!adminEmail) return false;
  const drv = await getDriveAuth(deviceId, clientId);
  const acc = String(drv?.conn?.account_email || '').toLowerCase();
  return !!acc && acc === adminEmail.toLowerCase();
}

async function findPortalRow(deviceId: string, body: Record<string, any>) {
  const id = String(body.id || body.portal_id || '').trim();
  if (id) {
    const { data } = await db
      .from('portal_credentials')
      .select('*')
      .eq('id', id)
      .eq('device_id', deviceId)
      .maybeSingle();
    if (data) return data;
  }
  const wanted = normText(body.slug || body.name || id || '');
  if (!wanted) return null;
  const { data } = await db
    .from('portal_credentials')
    .select('*')
    .eq('device_id', deviceId)
    .order('name');
  const rows = data || [];
  return (
    rows.find((r: any) => normText(r.slug) === wanted) ||
    rows.find((r: any) => normText(r.name) === wanted) ||
    rows.find((r: any) => normText(r.name).includes(wanted)) ||
    null
  );
}

async function decryptRowPassword(row: any) {
  if (!row.password_ciphertext) return '';
  const secret = Deno.env.get('PORTAL_CREDENTIALS_KEY') || '';
  if (!secret) throw new Error('PORTAL_CREDENTIALS_KEY nao configurado no servidor');
  return await decryptPortalPassword(secret, row.password_ciphertext, row.password_iv || '');
}

async function logAccess(
  deviceId: string,
  portalId: string,
  action: string,
  ok: boolean,
  statusCode: number,
  error: string,
  clientId: string,
) {
  try {
    await db.from('portal_access_logs').insert({
      device_id: deviceId,
      portal_id: portalId || null,
      action,
      ok,
      status_code: statusCode || 0,
      error: String(error || '').slice(0, 300),
      client_id: clientId,
    });
  } catch (_) {
    /* auditoria nunca derruba a requisicao */
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  // Disparo automatico do pg_cron (Inteligencia Diaria de Portais) autenticado por x-cron-token interno
  const cronTok = String(req.headers.get('x-cron-token') || '').trim();
  if (cronTok && req.method === 'POST') {
    let cbody: Record<string, any> = {};
    try { cbody = await req.json(); } catch (_) { return json({ ok: false, error: 'JSON invalido' }, 400); }
    const { data: tokRow } = await db
      .from('system_cron_tokens')
      .select('token')
      .eq('name', 'portal_daily_intel')
      .maybeSingle();
    if (!tokRow?.token || tokRow.token !== cronTok) {
      return json({ ok: false, error: 'cron token invalido' }, 401);
    }
    const secret = (Deno.env.get('PORTAL_CREDENTIALS_KEY') || '').trim();
    if (!secret) return json({ ok: false, error: 'PORTAL_CREDENTIALS_KEY nao configurada.' }, 500);
    const force = cbody.force === true;
    const { data: devs } = await db
      .from('portal_credentials')
      .select('device_id')
      .eq('is_active', true);
    const deviceIds = Array.from(new Set((devs || []).map((r: any) => String(r?.device_id || '')).filter(Boolean)));
    const results: any[] = [];
    for (const devId of deviceIds) {
      const { data: devRow } = await db
        .from('devices')
        .select('admin_email')
        .eq('id', devId)
        .maybeSingle();
      const ownerKey = String(devRow?.admin_email || 'default').trim().toLowerCase() || 'default';
      try {
        const res = await runDailyPortalIntelligence(devId, ownerKey, secret, { force });
        results.push({ device_id: devId, ok: res.ok, today: res.today, checked: res.checked, skipped: res.skipped, changed: res.changed_portals, items: res.items });
        await log(devId, 'info', 'portal inteligencia diaria (pg_cron)', {
          today: res.today,
          checked: res.checked,
          skipped: res.skipped,
          changed_portals: res.changed_portals,
        });
      } catch (e: any) {
        results.push({ device_id: devId, ok: false, error: String(e?.message || e).slice(0, 200) });
      }
    }
    return json({ ok: true, trigger: String(cbody.trigger_source || 'pg_cron'), devices: deviceIds.length, results });
  }

  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = auth.device.id;
  const adminEmail = String(auth.device.admin_email || '');
  const hasKey = !!Deno.env.get('PORTAL_CREDENTIALS_KEY');

  try {
    if (req.method === 'GET') {
      const u = new URL(req.url);
      const cid = cleanClientId(u.searchParams.get('cid') || req.headers.get('x-client-id'));
      const isAdmin = await isAdminFor(deviceId, adminEmail, cid);
      const { data, error } = await db
        .from('portal_credentials')
        .select('*')
        .eq('device_id', deviceId)
        .eq('is_active', true)
        .order('name');
      if (error) return json({ ok: false, error: 'Falha ao consultar portais no banco' }, 500);
      return json({
        ok: true,
        client_id: cid,
        is_admin: isAdmin,
        has_key: hasKey,
        portals: (data || []).map(sanitizePortal),
      });
    }

    if (req.method !== 'POST') return json({ ok: false, error: 'metodo nao suportado' }, 405);

    let body: Record<string, any> = {};
    try {
      body = await req.json();
    } catch (_) {
      return json({ ok: false, error: 'JSON invalido' }, 400);
    }
    const action = String(body.action || 'list').trim().toLowerCase();
    const cid = cleanClientId(body.client_id || req.headers.get('x-client-id'));

    if (action === 'list') {
      const isAdmin = await isAdminFor(deviceId, adminEmail, cid);
      let q = db.from('portal_credentials').select('*').eq('device_id', deviceId);
      if (!(isAdmin && body.include_inactive === true)) q = q.eq('is_active', true);
      const { data, error } = await q.order('name');
      if (error) return json({ ok: false, error: 'Falha ao consultar portais no banco' }, 500);
      return json({
        ok: true,
        client_id: cid,
        is_admin: isAdmin,
        has_key: hasKey,
        portals: (data || []).map(sanitizePortal),
      });
    }

    if (action === 'get') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      return json({ ok: true, portal: sanitizePortal(row) });
    }

    if (action === 'save') {
      const isAdmin = await isAdminFor(deviceId, adminEmail, cid);
      if (!isAdmin) return json({ ok: false, error: 'Acesso restrito ao administrador do dispositivo' }, 403);
      if (!hasKey) {
        return json(
          { ok: false, error: 'Configure o segredo PORTAL_CREDENTIALS_KEY no Supabase antes de salvar credenciais.' },
          500,
        );
      }
      const name = String(body.name || '').trim().slice(0, 80);
      if (!name) return json({ ok: false, error: 'Nome do portal obrigatorio' }, 400);
      const urlCheck = await validatePortalUrl(String(body.url || ''));
      if (!urlCheck.ok || !urlCheck.url) return json({ ok: false, error: urlCheck.error || 'URL invalida' }, 400);
      const username = String(body.username || '').trim().slice(0, 120);
      const rawPass = body.password === undefined || body.password === null ? '' : String(body.password);
      if (rawPass.length > 500) return json({ ok: false, error: 'Senha muito longa' }, 400);
      const allowSelfSigned = body.allow_self_signed === true;
      const kindRaw = String(body.kind || 'auto').trim().toLowerCase();
      const kind = ['auto', 'support_portal', 'nextcloud', 'generic', 'webmail'].includes(kindRaw) ? kindRaw : 'auto';
      const isActive = body.is_active !== false;
      const id = String(body.id || '').trim();

      let existing: any = null;
      if (id) {
        const { data } = await db
          .from('portal_credentials')
          .select('*')
          .eq('id', id)
          .eq('device_id', deviceId)
          .maybeSingle();
        if (!data) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
        existing = data;
      }

      let slug = String(body.slug || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 48);
      const slugExplicit = !!slug;
      if (existing && !slugExplicit) slug = existing.slug;
      if (!slug) slug = slugifyPortalName(name);

      if (!existing) {
        let candidate = slug;
        let n = 1;
        while (true) {
          const { data: conflict } = await db
            .from('portal_credentials')
            .select('id')
            .eq('device_id', deviceId)
            .eq('slug', candidate)
            .maybeSingle();
          if (!conflict) {
            slug = candidate;
            break;
          }
          if (slugExplicit) return json({ ok: false, error: 'Ja existe um portal com esse apelido (slug)' }, 409);
          n += 1;
          candidate = `${slug.slice(0, 44)}-${n}`;
          if (n > 50) return json({ ok: false, error: 'Nao foi possivel gerar um apelido unico' }, 409);
        }
      } else if (slug !== existing.slug) {
        const { data: conflict } = await db
          .from('portal_credentials')
          .select('id')
          .eq('device_id', deviceId)
          .eq('slug', slug)
          .neq('id', existing.id)
          .maybeSingle();
        if (conflict) return json({ ok: false, error: 'Ja existe um portal com esse apelido (slug)' }, 409);
      }

      let ciphertext = existing?.password_ciphertext || '';
      let iv = existing?.password_iv || '';
      let hint = existing?.password_hint || (ciphertext ? '********' : '');
      if (body.clear_password === true) {
        ciphertext = '';
        iv = '';
        hint = '';
      } else if (rawPass.length) {
        const encRes = await encryptPortalPassword(Deno.env.get('PORTAL_CREDENTIALS_KEY')!, rawPass);
        ciphertext = encRes.ciphertext;
        iv = encRes.iv;
        hint = '********';
      }

      const payload = {
        device_id: deviceId,
        name,
        slug,
        url: urlCheck.url,
        username,
        password_ciphertext: ciphertext,
        password_iv: iv,
        password_hint: hint,
        kind,
        allow_self_signed: allowSelfSigned,
        is_active: isActive,
        shared: true,
        created_by: existing?.created_by || String(adminEmail || ''),
        updated_at: new Date().toISOString(),
      };

      let saved: any = null;
      if (existing) {
        const { data, error } = await db
          .from('portal_credentials')
          .update(payload)
          .eq('id', existing.id)
          .eq('device_id', deviceId)
          .select('*')
          .single();
        if (error) return json({ ok: false, error: 'Falha ao atualizar portal no banco' }, 500);
        saved = data;
      } else {
        const { data, error } = await db.from('portal_credentials').insert(payload).select('*').single();
        if (error) return json({ ok: false, error: 'Falha ao salvar portal no banco' }, 500);
        saved = data;
      }

      await log(deviceId, 'info', `portal salvo no banco: ${slug}`, {
        portal_id: saved.id,
        allow_self_signed: allowSelfSigned,
      });
      return json({ ok: true, portal: sanitizePortal(saved), message: 'Portal salvo com senha criptografada no banco' });
    }

    if (action === 'delete') {
      const isAdmin = await isAdminFor(deviceId, adminEmail, cid);
      if (!isAdmin) return json({ ok: false, error: 'Acesso restrito ao administrador do dispositivo' }, 403);
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'ID do portal obrigatorio' }, 400);
      const { error } = await db.from('portal_credentials').delete().eq('id', id).eq('device_id', deviceId);
      if (error) return json({ ok: false, error: 'Falha ao excluir portal' }, 500);
      await log(deviceId, 'info', 'portal excluido do banco', { portal_id: id });
      return json({ ok: true, deleted: true });
    }

    if (action === 'set_active' || action === 'toggle') {
      const isAdmin = await isAdminFor(deviceId, adminEmail, cid);
      if (!isAdmin) return json({ ok: false, error: 'Acesso restrito ao administrador do dispositivo' }, 403);
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const active = body.is_active === true || body.active === true;
      const { data, error } = await db
        .from('portal_credentials')
        .update({ is_active: active, updated_at: new Date().toISOString() })
        .eq('id', row.id)
        .eq('device_id', deviceId)
        .select('*')
        .single();
      if (error) return json({ ok: false, error: 'Falha ao atualizar acesso externo do portal' }, 500);
      await log(deviceId, 'info', active ? 'acesso externo do portal ativado' : 'acesso externo do portal desativado', {
        portal_id: row.id,
      });
      return json({
        ok: true,
        portal: sanitizePortal(data),
        message: active ? 'Acesso externo ativado' : 'Acesso externo desativado',
      });
    }

    if (action === 'test') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const blocked = inactivePortalError(row);
      if (blocked) return blocked;
      if (!hasKey) return json({ ok: false, error: 'PORTAL_CREDENTIALS_KEY nao configurado no servidor' }, 500);
      let password = '';
      try {
        password = await decryptRowPassword(row);
      } catch (_) {
        return json(
          { ok: false, error: 'Falha ao descriptografar a senha do portal. Verifique PORTAL_CREDENTIALS_KEY.' },
          500,
        );
      }
      const result = await portalTest(portalFromRow(row), password);
      await logAccess(deviceId, row.id, 'test', !!result.ok, Number(result.status || 0), String(result.error || ''), cid);
      return json({ ...result, portal: sanitizePortal(row) });
    }

    if (action === 'list_files' || action === 'dav_list') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const blocked = inactivePortalError(row);
      if (blocked) return blocked;
      if (!hasKey) return json({ ok: false, error: 'PORTAL_CREDENTIALS_KEY nao configurado no servidor' }, 500);
      let password = '';
      try {
        password = await decryptRowPassword(row);
      } catch (_) {
        return json(
          { ok: false, error: 'Falha ao descriptografar a senha do portal. Verifique PORTAL_CREDENTIALS_KEY.' },
          500,
        );
      }
      let username = String(row.username || '').trim();
      if (!username) {
        const ocs = await nextcloudOcsUser(portalFromRow(row), password);
        if (ocs.ok && ocs.user?.id) username = ocs.user.id;
      }
      const path = String(body.path || '').trim();
      const result = await nextcloudDavList(portalFromRow(row), password, path, username);
      await logAccess(deviceId, row.id, 'list_files', !!result.ok, Number(result.status || 0), String(result.error || ''), cid);
      return json({ ...result, portal: sanitizePortal(row) });
    }

    if (action === 'fetch') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const blocked = inactivePortalError(row);
      if (blocked) return blocked;
      if (!hasKey) return json({ ok: false, error: 'PORTAL_CREDENTIALS_KEY nao configurado no servidor' }, 500);
      let password = '';
      try {
        password = await decryptRowPassword(row);
      } catch (_) {
        return json(
          { ok: false, error: 'Falha ao descriptografar a senha do portal. Verifique PORTAL_CREDENTIALS_KEY.' },
          500,
        );
      }
      const result = await portalFetch(portalFromRow(row), password, String(body.path || ''));
      await logAccess(deviceId, row.id, 'fetch', !!result.ok, Number(result.status || 0), String(result.error || ''), cid);
      return json({ ...result, portal: sanitizePortal(row) });
    }

    if (action === 'login') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const blocked = inactivePortalError(row);
      if (blocked) return blocked;
      if (!hasKey) return json({ ok: false, error: 'PORTAL_CREDENTIALS_KEY nao configurado no servidor' }, 500);
      let password = '';
      try {
        password = await decryptRowPassword(row);
      } catch (_) {
        return json(
          { ok: false, error: 'Falha ao descriptografar a senha do portal. Verifique PORTAL_CREDENTIALS_KEY.' },
          500,
        );
      }
      const result: any = await portalLogin(portalFromRow(row), password, body.group_company_id);
      const uKey = String(body.user_key || body.account || cid || 'default').trim().toLowerCase().slice(0, 120) || 'default';
      let sessionMeta: any = null;
      let challenge: any = null;
      try {
        const bundle = extractSessionArtifacts({
          headers: result?.headers || null,
          setCookies: Array.isArray(result?.set_cookies) ? result.set_cookies : [],
          bodyText: String(result?.html || result?.snippet || ''),
          bodyJson: result?.token || result?.jwt || result?.access_token ? result : (result?.data || null),
          url: String(result?.final_url || result?.url || row.url || ''),
        });
        if (result?.ok) {
          sessionMeta = await savePortalSession(deviceId, row.id, uKey, bundle, 120);
        }
        challenge = detectInteractiveChallenge(String(result?.html || result?.snippet || ''), String(result?.final_url || row.url || ''));
      } catch (_) {}
      await logAccess(deviceId, row.id, 'login', !!result.ok, Number(result.status || 0), String(result.error || (challenge ? challenge.prompt : '')), cid);
      return json({
        ...result,
        portal: sanitizePortal(row),
        session_cache: sessionMeta,
        challenge,
      });
    }

    if (action === 'browse' || action === 'navigate') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const blocked = inactivePortalError(row);
      if (blocked) return blocked;
      if (!hasKey) return json({ ok: false, error: 'PORTAL_CREDENTIALS_KEY nao configurado no servidor' }, 500);
      let password = '';
      try {
        password = await decryptRowPassword(row);
      } catch (_) {
        return json(
          { ok: false, error: 'Falha ao descriptografar a senha do portal. Verifique PORTAL_CREDENTIALS_KEY.' },
          500,
        );
      }
      const uKey = String(body.user_key || body.account || cid || 'default').trim().toLowerCase().slice(0, 120) || 'default';
      const [cachedSess, savedRoutes] = await Promise.all([
        loadPortalSession(deviceId, row.id, uKey).catch(() => null),
        listPortalRoutes(deviceId, row.id).catch(() => []),
      ]);
      const result: any = await portalBrowse(portalFromRow(row), password, String(body.path || ''), body.group_company_id);
      let sessionMeta: any = cachedSess?.found && !cachedSess.expired
        ? { saved: true, reused: true, auth_types: cachedSess.auth_types, expires_at: cachedSess.expires_at }
        : null;
      let challenge: any = null;
      try {
        const bundle = extractSessionArtifacts({
          headers: result?.headers || null,
          setCookies: Array.isArray(result?.set_cookies) ? result.set_cookies : [],
          bodyText: String(result?.html || result?.snippet || ''),
          bodyJson: result?.token || result?.jwt || result?.access_token ? result : (result?.data || null),
          url: String(result?.final_url || result?.url || row.url || ''),
          existingCookies: cachedSess?.bundle?.cookies || {},
        });
        if (result?.ok && (bundle.auth_types.length || Object.keys(bundle.cookies).length || Object.keys(bundle.tokens).length)) {
          const sv = await savePortalSession(deviceId, row.id, uKey, bundle, 120);
          sessionMeta = { ...sv, reused: !!cachedSess?.found && !cachedSess?.expired };
        }
        challenge = detectInteractiveChallenge(String(result?.html || result?.snippet || ''), String(result?.final_url || row.url || ''));
      } catch (_) {}
      const elementsSummary = {
        functions: Array.isArray(result?.functions) ? result.functions.slice(0, 30) : [],
        links: Array.isArray(result?.links) ? result.links.slice(0, 30) : [],
        elements: Array.isArray(result?.elements) ? result.elements.slice(0, 40) : [],
        api_endpoints: Array.isArray(result?.api_endpoints) ? result.api_endpoints.slice(0, 25) : [],
        entries: Array.isArray(result?.entries) ? result.entries.slice(0, 30) : [],
      };
      await logAccess(deviceId, row.id, 'browse', !!result.ok, Number(result.status || 0), String(result.error || (challenge ? challenge.prompt : '')), cid);
      return json({
        ...result,
        portal: sanitizePortal(row),
        session_cache: sessionMeta,
        saved_routes: savedRoutes,
        elements_summary: elementsSummary,
        challenge,
      });
    }

    if (action === 'logs' || action === 'error_logs') {
      const onlyErrors = body.only_errors !== false;
      const res = await listPortalAccessLogs(deviceId, {
        onlyErrors,
        portalId: String(body.portal_id || '').trim() || undefined,
        limit: Number(body.limit || 50),
      });
      return json(res, res.ok ? 200 : 500);
    }

    if (action === 'session_info') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const uKey = String(body.user_key || body.account || cid || 'default').trim().toLowerCase().slice(0, 120) || 'default';
      const sess = await loadPortalSession(deviceId, row.id, uKey);
      return json({
        ok: true,
        portal: sanitizePortal(row),
        found: sess.found,
        expired: sess.expired,
        auth_types: sess.auth_types,
        expires_at: sess.expires_at,
      });
    }

    if (action === 'session_clear') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const uKey = String(body.user_key || body.account || cid || 'default').trim().toLowerCase().slice(0, 120) || 'default';
      const cleared = await clearPortalSession(deviceId, row.id, uKey);
      return json({ ok: cleared, portal: sanitizePortal(row) });
    }

    if (action === 'route_list') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const routes = await listPortalRoutes(deviceId, row.id);
      return json({ ok: true, portal: sanitizePortal(row), routes });
    }

    if (action === 'route_save') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const res = await savePortalRoute(deviceId, row.id, {
        label: String(body.label || body.name_route || body.path || 'Caminho'),
        path: String(body.path || '/'),
        method: String(body.method || 'GET'),
        elements: Array.isArray(body.elements) ? body.elements : [],
        notes: String(body.notes || ''),
        created_by: String(body.user_key || body.account || cid || ''),
      });
      return json(res, res.ok ? 200 : 400);
    }

    if (action === 'route_delete') {
      const routeId = String(body.route_id || body.id || '').trim();
      if (!routeId) return json({ ok: false, error: 'route_id obrigatorio' }, 400);
      const ok = await deletePortalRoute(deviceId, routeId);
      return json({ ok });
    }

    if (action === 'challenge_submit') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const blocked = inactivePortalError(row);
      if (blocked) return blocked;
      const uKey = String(body.user_key || body.account || cid || 'default').trim().toLowerCase().slice(0, 120) || 'default';
      const res = await submitPortalChallenge(deviceId, row.id, uKey, {
        form_action: String(body.form_action || row.url || ''),
        form_method: String(body.form_method || 'POST'),
        field_name: String(body.field_name || 'code'),
        code: String(body.code || ''),
        recaptcha_token: String(body.recaptcha_token || ''),
        hidden_fields: (body.hidden_fields && typeof body.hidden_fields === 'object') ? body.hidden_fields : {},
      });
      await logAccess(deviceId, row.id, 'challenge', !!res.ok, Number(res.status || 0), String((res as any).error || ''), cid);
      return json({ ...res, portal: sanitizePortal(row) });
    }

    if (action === 'stream' || action === 'video') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const blocked = inactivePortalError(row);
      if (blocked) return blocked;
      if (!hasKey) return json({ ok: false, error: 'PORTAL_CREDENTIALS_KEY nao configurado no servidor' }, 500);
      let password = '';
      try {
        password = await decryptRowPassword(row);
      } catch (_) {
        return json(
          { ok: false, error: 'Falha ao descriptografar a senha do portal. Verifique PORTAL_CREDENTIALS_KEY.' },
          500,
        );
      }
      const result = await portalStream(portalFromRow(row), password, String(body.path || ''), body.group_company_id);
      await logAccess(deviceId, row.id, 'stream', !!result.ok, Number(result.status || 0), String(result.error || ''), cid);
      return json({ ...result, portal: sanitizePortal(row) });
    }

    if (action === 'support_portal_clients' || action === 'search_clients') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const blocked = inactivePortalError(row);
      if (blocked) return blocked;
      if (!hasKey) return json({ ok: false, error: 'PORTAL_CREDENTIALS_KEY nao configurado no servidor' }, 500);
      let password = '';
      try {
        password = await decryptRowPassword(row);
      } catch (_) {
        return json(
          { ok: false, error: 'Falha ao descriptografar a senha do portal. Verifique PORTAL_CREDENTIALS_KEY.' },
          500,
        );
      }
      const result = await supportPortalSearchClients(
        portalFromRow(row),
        password,
        String(body.q || body.query || ''),
        body.group_company_id,
      );
      await logAccess(deviceId, row.id, 'exec', !!result.ok, Number(result.status || 0), String(result.error || ''), cid);
      return json({ ...result, portal: sanitizePortal(row) });
    }

    if (action === 'exec' || action === 'api') {
      const row = await findPortalRow(deviceId, body);
      if (!row) return json({ ok: false, error: 'Portal nao encontrado' }, 404);
      const blocked = inactivePortalError(row);
      if (blocked) return blocked;
      if (!hasKey) return json({ ok: false, error: 'PORTAL_CREDENTIALS_KEY nao configurado no servidor' }, 500);
      let password = '';
      try {
        password = await decryptRowPassword(row);
      } catch (_) {
        return json(
          { ok: false, error: 'Falha ao descriptografar a senha do portal. Verifique PORTAL_CREDENTIALS_KEY.' },
          500,
        );
      }
      const result = await portalExec(portalFromRow(row), password, {
        method: body.method,
        path: body.path || body.endpoint,
        query: body.query,
        body: body.body ?? body.data,
        groupCompanyId: body.group_company_id,
      });
      await logAccess(deviceId, row.id, 'exec', !!result.ok, Number(result.status || 0), String(result.error || ''), cid);
      return json({ ...result, portal: sanitizePortal(row) });
    }

    // --- Acompanhamento automatico de chamados (conversas persistentes + 1x/dia por serie) ---
    const userKey = String(body.user_key || body.account || cid || 'default').trim().toLowerCase().slice(0, 120) || 'default';

    if (action === 'monitor_list') {
      const res = await listMonitors(deviceId, userKey);
      return json(res);
    }

    if (action === 'monitor_analytics') {
      const qText = String(body.query || body.text || 'relatorio de chamados').trim();
      const parsedQ = detectTicketAnalyticsQuery(qText) || {
        raw: qText,
        focus: 'general' as const,
        filterTerm: String(body.filter_term || body.part_code || '').trim(),
        partCode: String(body.part_code || '').trim().toUpperCase(),
        months: Number(body.months || 0) || 0,
        days: Number(body.days || 0) || 0,
        serial: String(body.serial || '').trim().toUpperCase(),
      };
      let drvAuth: any = null;
      if (cid) {
        try { drvAuth = await getDriveAuth(deviceId, cid); } catch (_) { /* opcional */ }
      }
      const extraTickets = Array.isArray(body.tickets) ? body.tickets : [];
      const loaded = await loadAllTicketsForAnalytics(deviceId, userKey, drvAuth, extraTickets);
      const report = computeTicketAnalytics(loaded.records, parsedQ, loaded.sources);
      const markdown = formatTicketAnalyticsMarkdown(report);
      return json({ ok: true, report, markdown });
    }

    if (action === 'monitor_detail') {
      const monId = String(body.monitor_id || body.id || '').trim();
      if (!monId) return json({ ok: false, error: 'monitor_id obrigatorio' }, 400);
      const res = await getMonitorDetail(deviceId, userKey, monId, body.mark_read !== false);
      return json(res, res.ok ? 200 : 404);
    }

    if (action === 'monitor_note') {
      const monId = String(body.monitor_id || body.id || '').trim();
      if (!monId) return json({ ok: false, error: 'monitor_id obrigatorio' }, 400);
      const res = await addMonitorNote(deviceId, userKey, monId, String(body.note || body.content || ''));
      return json(res, res.ok ? 200 : 400);
    }

    if (action === 'monitor_attach') {
      const target = String(body.monitor_id || body.id || body.serial || body.incident_number || '').trim();
      if (!target) return json({ ok: false, error: 'monitor_id ou serial obrigatorio' }, 400);
      const res = await attachMediaToTicket(deviceId, userKey, target, {
        name: String(body.name || body.filename || 'imagem.jpg'),
        url: String(body.url || ''),
        drive_id: String(body.drive_id || ''),
        mime: String(body.mime || 'image/jpeg'),
        source: String(body.source || 'web'),
        caption: String(body.caption || ''),
      });
      return json(res, res.ok ? 200 : 400);
    }

    if (action === 'monitor_remove') {
      const monId = String(body.monitor_id || body.id || '').trim();
      if (!monId) return json({ ok: false, error: 'monitor_id obrigatorio' }, 400);
      if (body.confirm !== true) return json({ ok: false, error: 'Confirmacao explicita obrigatoria para remover acompanhamento' }, 400);
      const res = await removeMonitorExplicit(deviceId, userKey, monId);
      return json(res, res.ok ? 200 : 404);
    }

    if (action === 'monitor_watch_serial') {
      const ser = String(body.serial || '').trim();
      if (!ser) return json({ ok: false, error: 'serial obrigatorio' }, 400);
      await ensureSerialWatch(deviceId, userKey, ser, String(body.portal_slug || 'support_portal'));
      const res = await listMonitors(deviceId, userKey);
      return json(res);
    }

    if (action === 'monitor_search' || action === 'monitor_check_one' || action === 'monitor_check_due') {
      let row = (body.slug || body.portal_slug || body.portal_id || body.id)
        ? await findPortalRow(deviceId, { ...body, slug: body.slug || body.portal_slug || '' })
        : null;
      if (!row) {
        const { data: allRows } = await db
          .from('portal_credentials')
          .select('*')
          .eq('device_id', deviceId)
          .eq('is_active', true)
          .order('name');
        const rows = allRows || [];
        row =
          rows.find((r: any) => String(r.kind || '').toLowerCase() === 'support_portal') ||
          rows.find((r: any) => /#\/(?:user\/login|app\/requests)/i.test(String(r.url || ''))) ||
          rows.find((r: any) => /chamado|suporte|ticket/i.test(String(r.slug || r.name || ''))) ||
          null;
      }
      if (!row) return json({ ok: false, error: 'Portal de chamados nao cadastrado em Configuracoes > Portais' }, 404);
      const blocked = inactivePortalError(row);
      if (blocked) return blocked;
      if (!hasKey) return json({ ok: false, error: 'PORTAL_CREDENTIALS_KEY nao configurado no servidor' }, 500);
      let password = '';
      try {
        password = await decryptRowPassword(row);
      } catch (_) {
        return json({ ok: false, error: 'Falha ao descriptografar a senha do portal.' }, 500);
      }
      if (action === 'monitor_check_due') {
        const res = await checkDueSerialsOncePerDay(deviceId, userKey, portalFromRow(row), password, {
          force: body.force === true,
          limit: Number(body.limit || 5),
          groupCompanyId: body.group_company_id,
        });
        return json(res);
      }
      const query = String(body.query || body.q || body.serial || body.incident_number || '').trim();
      if (!query) return json({ ok: false, error: 'Informe o numero de serie ou numero do incidente' }, 400);
      const res = await searchAndTrackTickets(deviceId, userKey, portalFromRow(row), password, {
        query,
        days: Number(body.days || 365),
        groupCompanyId: body.group_company_id,
      });
      await logAccess(deviceId, row.id, 'exec', !!res.ok, res.ok ? 200 : 502, String(res.error || ''), cid);
      return json(res);
    }

    if (action === 'daily_sync') {
      const secret = (Deno.env.get('PORTAL_CREDENTIALS_KEY') || '').trim();
      if (!secret) return json({ ok: false, error: 'PORTAL_CREDENTIALS_KEY nao configurada.' }, 500);
      const res = await runDailyPortalIntelligence(deviceId, userKey, secret, {
        force: body.force === true,
        portalSlug: String(body.slug || body.portal_slug || '').trim(),
      });
      await log(deviceId, 'info', 'portal inteligencia diaria executada', {
        today: res.today,
        checked: res.checked,
        skipped: res.skipped,
        changed_portals: res.changed_portals,
      });
      return json(res);
    }

    if (action === 'daily_briefing') {
      const brief = await loadDailyPortalBriefing(deviceId, Number(body.limit || 15));
      return json({ ok: true, ...brief });
    }

    return json({ ok: false, error: 'acao invalida' }, 400);
  } catch (e) {
    await log(deviceId, 'error', 'erro na funcao portal-credentials', { error: String((e as any)?.message || e).slice(0, 200) });
    return json({ ok: false, error: 'Erro interno ao processar portais' }, 500);
  }
});
