// portal-engine-sync: exporta para o Portal Engine local (somente service_role)
// os portais cadastrados (com senha descriptografada em memoria) e os tokens
// OAuth do Google Drive ja autorizados no dispositivo.
//
// Seguranca:
// - exige Authorization/apikey igual a SUPABASE_SERVICE_ROLE_KEY (comparacao em tempo constante);
// - nunca registra senhas/tokens em logs;
// - resposta deve trafegar somente por HTTPS.
import { cors, db, json } from '../_shared/util.ts';
import { decryptPortalPassword } from '../_shared/portal.ts';
import { decryptDriveToken } from '../_shared/secrets.ts';

function safeEqual(a: string, b: string) {
  const aa = new TextEncoder().encode(a);
  const bb = new TextEncoder().encode(b);
  if (aa.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

function acceptedTokens(): string[] {
  const out: string[] = [];
  const add = (v: unknown) => {
    const s = String(v || '').trim();
    if (s) out.push(s);
  };
  add(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
  // Token dedicado do Portal Engine local (gerado e guardado somente no PC do usuario).
  add(Deno.env.get('PORTAL_ENGINE_SYNC_TOKEN'));
  // Projetos novos expõem a chave legada (JWT service_role) em SUPABASE_SECRET_KEYS.
  const raw = Deno.env.get('SUPABASE_SECRET_KEYS') || '';
  if (raw) {
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj === 'object') {
        for (const v of Object.values(obj)) add(v);
      }
    } catch (_) {
      /* formato inesperado: ignora */
    }
  }
  return out;
}

function isServiceRole(req: Request) {
  const tokens = acceptedTokens();
  if (!tokens.length) return false;
  const auth = (req.headers.get('authorization') || '').trim();
  const apikey = (req.headers.get('apikey') || '').trim();
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const candidates = [token, apikey].filter(Boolean);
  return candidates.some((c) => tokens.some((t) => safeEqual(c, t)));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (!isServiceRole(req)) return json({ ok: false, error: 'acesso restrito' }, 403);
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }
  const action = String(body.action || 'all').trim().toLowerCase();
  const out: Record<string, any> = { ok: true, exported_at: new Date().toISOString() };

  if (action === 'portals' || action === 'all') {
    const { data, error } = await db.from('portal_credentials').select('*').order('name');
    if (error) return json({ ok: false, error: 'falha ao consultar portais' }, 500);
    const key = Deno.env.get('PORTAL_CREDENTIALS_KEY') || '';
    const portals = [];
    for (const row of data || []) {
      let password = '';
      let decryptError = '';
      if (row.password_ciphertext) {
        if (!key) {
          decryptError = 'PORTAL_CREDENTIALS_KEY ausente no servidor';
        } else {
          try {
            password = await decryptPortalPassword(key, row.password_ciphertext, row.password_iv || '');
          } catch (_) {
            decryptError = 'falha ao descriptografar senha';
          }
        }
      }
      portals.push({
        id: row.id,
        device_id: row.device_id,
        name: row.name,
        slug: row.slug,
        url: row.url,
        username: row.username || '',
        password,
        password_ok: !!password,
        decrypt_error: decryptError,
        kind: row.kind || 'auto',
        allow_self_signed: !!row.allow_self_signed,
        is_active: row.is_active !== false,
        updated_at: row.updated_at || '',
      });
    }
    out.portals = portals;
  }

  if (action === 'drive' || action === 'all') {
    const { data, error } = await db
      .from('drive_connections')
      .select('*')
      .order('updated_at', { ascending: false });
    if (error) return json({ ok: false, error: 'falha ao consultar Drive' }, 500);
    const rows = [];
    for (const row of data || []) {
      let refresh = '';
      let access = '';
      try {
        refresh = await decryptDriveToken(row.refresh_token);
      } catch (_) {
        refresh = '';
      }
      try {
        access = await decryptDriveToken(row.access_token);
      } catch (_) {
        access = '';
      }
      rows.push({
        device_id: row.device_id,
        client_id: row.client_id,
        account_email: row.account_email || '',
        refresh_token: refresh,
        access_token: access,
        access_expires_at: row.access_expires_at || '',
        scope: row.scope || '',
        folder_id: row.folder_id || '',
        root_folder_id: row.root_folder_id || '',
        config_folder_id: row.config_folder_id || '',
        updated_at: row.updated_at || '',
      });
    }
    out.drive = rows;
  }

  return json(out);
});
