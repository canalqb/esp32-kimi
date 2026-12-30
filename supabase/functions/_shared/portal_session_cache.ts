// Cache cifrado de sessoes de portais (JWT, SSO, OAuth 2.0, OIDC, JSESSIONID, cookies),
// registro de caminhos/rotas aprendidas, deteccao de desafios interativos (reCAPTCHA / OTP SMS-Email)
// e leitura de logs de erro de portais.

import { db } from './util.ts';
import { decryptPortalPassword, encryptPortalPassword, validatePortalUrl } from './portal.ts';

export type PortalAuthType = 'JWT' | 'SSO' | 'OAuth 2.0' | 'OIDC' | 'JSESSIONID' | 'Cookie' | 'Bearer';

export interface PortalSessionBundle {
  auth_types: PortalAuthType[];
  cookies: Record<string, string>;
  tokens: {
    jwt?: string;
    access_token?: string;
    id_token?: string;
    refresh_token?: string;
    sso_token?: string;
    jsessionid?: string;
  };
  headers?: Record<string, string>;
  final_url?: string;
  captured_at: string;
}

export interface PortalChallenge {
  type: 'recaptcha' | 'otp';
  provider?: 'recaptcha' | 'hcaptcha' | 'turnstile' | 'unknown';
  channel?: 'sms' | 'email' | 'app' | 'unknown';
  site_key?: string;
  page_url: string;
  form_action?: string;
  form_method?: string;
  field_name?: string;
  hidden_fields?: Record<string, string>;
  prompt: string;
}

function getSecret(): string {
  return String(Deno.env.get('PORTAL_CREDENTIALS_KEY') || '').trim();
}

export function extractSessionArtifacts(input: {
  headers?: Record<string, string> | Headers | null;
  setCookies?: string[];
  bodyText?: string;
  bodyJson?: any;
  url?: string;
  existingCookies?: Record<string, string>;
}): PortalSessionBundle {
  const types = new Set<PortalAuthType>();
  const cookies: Record<string, string> = { ...(input.existingCookies || {}) };
  const tokens: PortalSessionBundle['tokens'] = {};
  const headersOut: Record<string, string> = {};

  const rawCookies: string[] = [...(input.setCookies || [])];
  if (input.headers) {
    if (input.headers instanceof Headers) {
      input.headers.forEach((v, k) => {
        if (k.toLowerCase() === 'set-cookie') rawCookies.push(v);
        if (k.toLowerCase() === 'authorization' && v) headersOut['Authorization'] = v;
      });
    } else {
      for (const [k, v] of Object.entries(input.headers)) {
        if (!v) continue;
        if (k.toLowerCase() === 'set-cookie') rawCookies.push(String(v));
        if (k.toLowerCase() === 'authorization') headersOut['Authorization'] = String(v);
      }
    }
  }

  for (const sc of rawCookies) {
    const pair = String(sc || '').split(';')[0]?.trim() || '';
    const eq = pair.indexOf('=');
    if (eq <= 0) continue;
    const ck = pair.slice(0, eq).trim();
    const cv = pair.slice(eq + 1).trim();
    if (!ck || !cv) continue;
    cookies[ck] = cv;
    types.add('Cookie');
    const low = ck.toLowerCase();
    if (low === 'jsessionid' || low.includes('jsessionid')) {
      types.add('JSESSIONID');
      tokens.jsessionid = cv;
    }
    if (/(?:sso|saml|fedauth|shibsession|okta|auth0|mod_auth_openidc)/i.test(low)) {
      types.add('SSO');
      tokens.sso_token = cv;
    }
    if (/^[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}$/.test(cv)) {
      types.add('JWT');
      if (!tokens.jwt) tokens.jwt = cv;
    }
  }

  const urlStr = String(input.url || '');
  const jsidUrl = urlStr.match(/;jsessionid=([^?;#]+)/i);
  if (jsidUrl?.[1]) {
    types.add('JSESSIONID');
    tokens.jsessionid = jsidUrl[1];
    cookies['JSESSIONID'] = jsidUrl[1];
  }
  if (/[?&](?:SAMLRequest|SAMLResponse|sso_token)=/i.test(urlStr)) types.add('SSO');
  if (/[?&](?:code|access_token)=/i.test(urlStr) && /oauth|authorize/i.test(urlStr)) types.add('OAuth 2.0');
  if (/[?&]id_token=|openid/i.test(urlStr)) types.add('OIDC');

  const obj = input.bodyJson && typeof input.bodyJson === 'object' ? input.bodyJson : null;
  if (obj) {
    const flat: Record<string, any> = { ...obj, ...(obj.data && typeof obj.data === 'object' ? obj.data : {}) };
    const jwtCand = flat.jwt || flat.token || flat.authToken || flat.access_token || flat.accessToken;
    if (typeof jwtCand === 'string' && jwtCand.length >= 20) {
      if (/^[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}$/.test(jwtCand)) {
        types.add('JWT');
        tokens.jwt = jwtCand;
      } else {
        types.add('Bearer');
      }
      tokens.access_token = jwtCand;
    }
    if (typeof flat.access_token === 'string' && flat.access_token) {
      types.add('OAuth 2.0');
      tokens.access_token = flat.access_token;
    }
    if (typeof flat.refresh_token === 'string' && flat.refresh_token) {
      types.add('OAuth 2.0');
      tokens.refresh_token = flat.refresh_token;
    }
    if (typeof flat.id_token === 'string' && flat.id_token) {
      types.add('OIDC');
      tokens.id_token = flat.id_token;
    }
    if (typeof flat.sso_token === 'string' && flat.sso_token) {
      types.add('SSO');
      tokens.sso_token = flat.sso_token;
    }
  }

  const txt = String(input.bodyText || '');
  if (txt && !tokens.jwt) {
    const jm = txt.match(/\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/);
    if (jm?.[0]) {
      types.add('JWT');
      tokens.jwt = jm[0];
    }
  }
  if (txt && /SAMLResponse|SAMLRequest|SingleSignOn/i.test(txt)) types.add('SSO');
  if (txt && /openid-configuration|id_token/i.test(txt)) types.add('OIDC');

  return {
    auth_types: Array.from(types),
    cookies,
    tokens,
    headers: headersOut,
    final_url: urlStr,
    captured_at: new Date().toISOString(),
  };
}

export function detectInteractiveChallenge(html: string, pageUrl: string): PortalChallenge | null {
  const raw = String(html || '');
  if (!raw) return null;

  // 1) reCAPTCHA / hCaptcha / Turnstile nao automatico
  const hasRecaptcha = /g-recaptcha|recaptcha\/api\.js|grecaptcha\.render/i.test(raw);
  const hasHcaptcha = /h-captcha|hcaptcha\.com\/1\/api\.js/i.test(raw);
  const hasTurnstile = /cf-turnstile|challenges\.cloudflare\.com\/turnstile/i.test(raw);
  if (hasRecaptcha || hasHcaptcha || hasTurnstile) {
    const sk = raw.match(/data-sitekey=["']([^"']{10,120})["']/i)?.[1]
      || raw.match(/sitekey['"]?\s*[:=]\s*['"]([^'"]{10,120})['"]/i)?.[1]
      || '';
    const provider = hasRecaptcha ? 'recaptcha' : (hasHcaptcha ? 'hcaptcha' : 'turnstile');
    return {
      type: 'recaptcha',
      provider,
      site_key: sk,
      page_url: pageUrl,
      prompt: `Este portal exige verificacao ${provider.toUpperCase()} interativa. Complete a verificacao no painel lateral (edge) para continuar.`,
    };
  }

  // 2) Campo de codigo enviado por SMS / E-mail / 2FA (OTP)
  const formRe = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let m: RegExpExecArray | null;
  while ((m = formRe.exec(raw)) !== null) {
    const fAttrs = m[1] || '';
    const fBody = m[2] || '';
    const low = fBody.toLowerCase();
    const isOtpForm =
      /one-time-code|verification[_-]?code|codigo\s+de\s+verifica|digite\s+o\s+c[oó]digo|informe\s+o\s+c[oó]digo|enviado\s+(?:por|para)\s+(?:sms|e-?mail|celular|telefone)|\b(?:otp|totp|2fa|mfa|pin_code|sms_code|email_code)\b/i.test(low);
    if (!isOtpForm) continue;

    let actionUrl = pageUrl;
    const actM = fAttrs.match(/\baction=["']([^"']+)["']/i);
    if (actM?.[1]) {
      try { actionUrl = new URL(actM[1], pageUrl).toString(); } catch (_) {}
    }
    const methodM = fAttrs.match(/\bmethod=["']([^"']+)["']/i);
    const formMethod = (methodM?.[1] || 'POST').toUpperCase();

    const hidden: Record<string, string> = {};
    let fieldName = 'code';
    const inpRe = /<input\b([^>]*)>/gi;
    let im: RegExpExecArray | null;
    while ((im = inpRe.exec(fBody)) !== null) {
      const ia = im[1] || '';
      const name = ia.match(/\bname=["']([^"']+)["']/i)?.[1] || '';
      const type = (ia.match(/\btype=["']([^"']+)["']/i)?.[1] || 'text').toLowerCase();
      const val = ia.match(/\bvalue=["']([^"']*)["']/i)?.[1] || '';
      if (!name) continue;
      if (type === 'hidden') {
        hidden[name] = val;
      } else if (type !== 'submit' && type !== 'button' && type !== 'checkbox' && type !== 'radio') {
        if (/otp|code|codigo|token|pin|mfa|2fa|verif/i.test(name) || /one-time-code/i.test(ia)) {
          fieldName = name;
        }
      }
    }

    const channel: PortalChallenge['channel'] =
      /\bsms\b|celular|telefone|whatsapp/i.test(low)
        ? 'sms'
        : (/e-?mail|correio/i.test(low) ? 'email' : 'app');

    return {
      type: 'otp',
      channel,
      page_url: pageUrl,
      form_action: actionUrl,
      form_method: formMethod,
      field_name: fieldName,
      hidden_fields: hidden,
      prompt: `O portal solicitou o codigo de verificacao enviado por ${channel === 'sms' ? 'SMS' : (channel === 'email' ? 'e-mail' : 'autenticador')}. Digite o codigo no campo do painel lateral (edge) para o agente retransmitir ao site.`,
    };
  }

  return null;
}

export async function savePortalSession(
  deviceId: string,
  portalId: string,
  userKey: string,
  bundle: PortalSessionBundle,
  ttlMinutes = 60,
): Promise<{ saved: boolean; auth_types: PortalAuthType[]; expires_at: string }> {
  const secret = getSecret();
  const expiresAt = new Date(Date.now() + Math.max(5, ttlMinutes) * 60_000).toISOString();
  if (!secret || (!Object.keys(bundle.cookies || {}).length && !Object.keys(bundle.tokens || {}).length)) {
    return { saved: false, auth_types: bundle.auth_types || [], expires_at: expiresAt };
  }
  const enc = await encryptPortalPassword(secret, JSON.stringify(bundle));
  const { error } = await db.from('portal_sessions').upsert(
    {
      device_id: deviceId,
      portal_id: portalId,
      user_key: userKey || 'default',
      auth_types: bundle.auth_types || [],
      session_ciphertext: enc.ciphertext,
      session_iv: enc.iv,
      expires_at: expiresAt,
      last_used_at: new Date().toISOString(),
    },
    { onConflict: 'device_id,portal_id,user_key' },
  );
  if (error) {
    console.error('[portal_session_cache] savePortalSession error:', error.message || error);
    return { saved: false, auth_types: bundle.auth_types || [], expires_at: expiresAt };
  }
  return { saved: true, auth_types: bundle.auth_types || [], expires_at: expiresAt };
}

export async function loadPortalSession(
  deviceId: string,
  portalId: string,
  userKey: string,
): Promise<{ found: boolean; expired: boolean; auth_types: PortalAuthType[]; expires_at: string; bundle: PortalSessionBundle | null }> {
  const { data } = await db
    .from('portal_sessions')
    .select('id,auth_types,session_ciphertext,session_iv,expires_at,last_used_at')
    .eq('device_id', deviceId)
    .eq('portal_id', portalId)
    .eq('user_key', userKey || 'default')
    .maybeSingle();
  if (!data || !data.session_ciphertext) {
    return { found: false, expired: false, auth_types: [], expires_at: '', bundle: null };
  }
  const exp = data.expires_at ? Date.parse(data.expires_at) : 0;
  if (exp && exp < Date.now()) {
    return { found: true, expired: true, auth_types: data.auth_types || [], expires_at: data.expires_at || '', bundle: null };
  }
  const secret = getSecret();
  if (!secret) {
    return { found: true, expired: false, auth_types: data.auth_types || [], expires_at: data.expires_at || '', bundle: null };
  }
  try {
    const raw = await decryptPortalPassword(secret, data.session_ciphertext, data.session_iv || '');
    const bundle = JSON.parse(raw) as PortalSessionBundle;
    db.from('portal_sessions').update({ last_used_at: new Date().toISOString() }).eq('id', data.id).then(() => {}, () => {});
    return {
      found: true,
      expired: false,
      auth_types: (data.auth_types && data.auth_types.length ? data.auth_types : bundle.auth_types) || [],
      expires_at: data.expires_at || '',
      bundle,
    };
  } catch (_) {
    return { found: false, expired: false, auth_types: [], expires_at: '', bundle: null };
  }
}

export async function clearPortalSession(deviceId: string, portalId: string, userKey: string): Promise<boolean> {
  const { error } = await db
    .from('portal_sessions')
    .delete()
    .eq('device_id', deviceId)
    .eq('portal_id', portalId)
    .eq('user_key', userKey || 'default');
  return !error;
}

export async function listPortalRoutes(deviceId: string, portalId: string) {
  const { data } = await db
    .from('portal_routes')
    .select('id,portal_id,label,path,method,elements_json,notes,created_by,use_count,last_used_at,updated_at')
    .eq('device_id', deviceId)
    .eq('portal_id', portalId)
    .order('use_count', { ascending: false })
    .order('updated_at', { ascending: false })
    .limit(50);
  return Array.isArray(data) ? data : [];
}

export async function savePortalRoute(
  deviceId: string,
  portalId: string,
  input: { label: string; path: string; method?: string; elements?: any[]; notes?: string; created_by?: string },
) {
  const cleanPath = String(input.path || '/').trim().slice(0, 300) || '/';
  const cleanLabel = String(input.label || cleanPath).trim().slice(0, 120);
  const { data, error } = await db
    .from('portal_routes')
    .upsert(
      {
        device_id: deviceId,
        portal_id: portalId,
        label: cleanLabel,
        path: cleanPath,
        method: String(input.method || 'GET').toUpperCase().slice(0, 12),
        elements_json: Array.isArray(input.elements) ? input.elements.slice(0, 80) : [],
        notes: String(input.notes || '').slice(0, 400),
        created_by: String(input.created_by || '').slice(0, 120),
        last_used_at: new Date().toISOString(),
      },
      { onConflict: 'device_id,portal_id,path' },
    )
    .select('*')
    .single();
  if (error) return { ok: false, error: error.message || 'Falha ao salvar caminho' };
  return { ok: true, route: data };
}

export async function deletePortalRoute(deviceId: string, routeId: string) {
  const { error } = await db
    .from('portal_routes')
    .delete()
    .eq('device_id', deviceId)
    .eq('id', routeId);
  return !error;
}

export async function submitPortalChallenge(
  deviceId: string,
  portalId: string,
  userKey: string,
  input: {
    form_action: string;
    form_method?: string;
    field_name?: string;
    code?: string;
    recaptcha_token?: string;
    hidden_fields?: Record<string, string>;
  },
) {
  const actionUrl = String(input.form_action || '').trim();
  const check = validatePortalUrl(actionUrl);
  if (!check.ok) {
    return { ok: false, status: 400, error: check.error || 'URL de envio do desafio invalida' };
  }
  const existing = await loadPortalSession(deviceId, portalId, userKey);
  const cookieHeader = existing.bundle?.cookies
    ? Object.entries(existing.bundle.cookies).map(([k, v]) => `${k}=${v}`).join('; ')
    : '';
  const method = String(input.form_method || 'POST').toUpperCase() === 'GET' ? 'GET' : 'POST';
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(input.hidden_fields || {})) {
    params.set(k, String(v ?? ''));
  }
  if (input.code) {
    params.set(String(input.field_name || 'code'), String(input.code).trim());
  }
  if (input.recaptcha_token) {
    params.set('g-recaptcha-response', String(input.recaptcha_token).trim());
  }

  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (compatible; CanalQbPortal/1.0)',
    'Accept': 'text/html,application/json;q=0.9,*/*;q=0.8',
  };
  if (cookieHeader) headers['Cookie'] = cookieHeader;
  let targetUrl = actionUrl;
  let body: string | undefined;
  if (method === 'GET') {
    const u = new URL(actionUrl);
    params.forEach((v, k) => u.searchParams.set(k, v));
    targetUrl = u.toString();
  } else {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = params.toString();
  }

  const resp = await fetch(targetUrl, { method, headers, body, redirect: 'follow' });
  const text = await resp.text();
  let bodyJson: any = null;
  try { bodyJson = JSON.parse(text); } catch (_) {}

  const setCookies: string[] = [];
  resp.headers.forEach((v, k) => {
    if (k.toLowerCase() === 'set-cookie') setCookies.push(v);
  });

  const bundle = extractSessionArtifacts({
    headers: resp.headers,
    setCookies,
    bodyText: text.slice(0, 8000),
    bodyJson,
    url: resp.url || targetUrl,
    existingCookies: existing.bundle?.cookies || {},
  });
  const saved = await savePortalSession(deviceId, portalId, userKey, bundle, 120);
  const nextChallenge = detectInteractiveChallenge(text, resp.url || targetUrl);

  return {
    ok: resp.ok && !nextChallenge,
    status: resp.status,
    final_url: resp.url || targetUrl,
    session_saved: saved.saved,
    auth_types: saved.auth_types,
    expires_at: saved.expires_at,
    challenge: nextChallenge,
    snippet: text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500),
  };
}

export async function listPortalAccessLogs(
  deviceId: string,
  opts: { onlyErrors?: boolean; portalId?: string; limit?: number } = {},
) {
  const limit = Math.max(1, Math.min(100, Number(opts.limit || 40)));
  let q = db
    .from('portal_access_logs')
    .select('id,portal_id,action,ok,status_code,error,client_id,created_at')
    .eq('device_id', deviceId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (opts.onlyErrors) q = q.eq('ok', false);
  if (opts.portalId) q = q.eq('portal_id', opts.portalId);

  const [{ data: logs, error }, { data: portals }] = await Promise.all([
    q,
    db.from('portal_credentials').select('id,name,slug,url').eq('device_id', deviceId),
  ]);
  if (error) return { ok: false, error: error.message || 'Falha ao consultar logs', logs: [] };
  const pMap = new Map<string, any>();
  for (const p of (portals || [])) pMap.set(String(p.id), p);

  return {
    ok: true,
    logs: (logs || []).map((l: any) => {
      const p = pMap.get(String(l.portal_id || ''));
      return {
        id: l.id,
        portal_id: l.portal_id || '',
        portal_name: p?.name || '(portal removido/geral)',
        portal_slug: p?.slug || '',
        action: l.action || '',
        ok: !!l.ok,
        status_code: Number(l.status_code || 0),
        error: String(l.error || ''),
        client_id: String(l.client_id || ''),
        created_at: l.created_at || '',
      };
    }),
  };
}
