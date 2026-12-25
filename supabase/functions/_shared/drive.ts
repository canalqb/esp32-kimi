import { db } from './util.ts';
import { decryptDriveToken, encryptDriveToken, isEncryptedDriveToken } from './secrets.ts';

const SUBFOLDERS = ['config', 'sessoes', 'chamados', 'projetos', 'biblioteca', 'plugins', 'mcp', 'skill'];

export type DriveAuth = {
  conn: any;
  access: string;
  clientId: string;
  deviceId: string;
};

export type DriveAccess = string | DriveAuth | { access: string; deviceId?: string; clientId?: string };

export function cleanClientId(raw: unknown) {
  const s = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return s || 'default';
}

function isLocalHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]') return true;
  if (h === 'esp32.local' || h.endsWith('.local')) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^169\.254\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  return false;
}

/**
 * Valida o return_url do OAuth do Drive para impedir open redirect.
 * Permitido: HTTPS em esp32.canalqb.com.br, hosts locais/privados (HTTP ou HTTPS)
 * e origens extras configuradas em OAUTH_ALLOWED_ORIGINS (lista separada por virgula).
 */
export function sanitizeReturnUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s || s.length > 240 || /[\r\n\t]/.test(s)) return '';
  let u: URL;
  try {
    u = new URL(s);
  } catch (_) {
    return '';
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
  if (u.username || u.password) return '';
  const host = u.hostname.toLowerCase();
  const origin = u.origin.toLowerCase();
  const allowEnv = (Deno.env.get('OAUTH_ALLOWED_ORIGINS') || '')
    .split(',')
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  const envAllowed = allowEnv.some((a) => a === origin || a === host || (a.startsWith('*.') && host.endsWith(a.slice(1))));
  const local = isLocalHost(host);
  const trusted = local || host === 'esp32.canalqb.com.br' || envAllowed;
  if (!trusted) return '';
  if (u.protocol === 'http:' && !local && !envAllowed) return '';
  return u.toString().slice(0, 240);
}

export function extractFolderId(raw: unknown) {
  let s = String(raw || '').trim();
  const m = s.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (m) return m[1];
  const m2 = s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m2) return m2[1];
  s = s.replace(/[^a-zA-Z0-9_-]/g, '');
  return s;
}

async function refreshAccessToken(refreshToken: string): Promise<{ ok: boolean; data?: any; invalid?: boolean }> {
  try {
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
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      const invalid = res.status === 400 || res.status === 401 || j?.error === 'invalid_grant';
      return { ok: false, invalid };
    }
    return { ok: true, data: j };
  } catch (_) {
    return { ok: false, invalid: false };
  }
}

export async function getDriveAuth(deviceId: string, clientId = 'default', forceRefresh = false) {
  const cid = cleanClientId(clientId);
  const { data: conn } = await db
    .from('drive_connections')
    .select('*')
    .eq('device_id', deviceId)
    .eq('client_id', cid)
    .maybeSingle();

  if (!conn || (!conn.refresh_token && !conn.access_token)) {
    return null;
  }

  let access = await decryptDriveToken(conn.access_token);
  const refreshPlain = await decryptDriveToken(conn.refresh_token);
  const expMs = new Date(conn.access_expires_at || 0).getTime();
  // Renova preventivamente 5 min antes de vencer para a sessao do usuario nunca cair enquanto o login estiver ativo.
  const needsRefresh = forceRefresh || !access || !Number.isFinite(expMs) || expMs < Date.now() + 5 * 60_000;

  if (needsRefresh) {
    if (refreshPlain) {
      const r = await refreshAccessToken(refreshPlain);
      if (r.ok && r.data?.access_token) {
        access = r.data.access_token;
        const newExp = new Date(Date.now() + Number(r.data.expires_in || 3600) * 1000).toISOString();
        const upd: Record<string, unknown> = {
          access_token: await encryptDriveToken(access),
          access_expires_at: newExp,
          updated_at: new Date().toISOString(),
        };
        if (r.data.refresh_token) {
          upd.refresh_token = await encryptDriveToken(String(r.data.refresh_token));
        } else if (conn.refresh_token && !isEncryptedDriveToken(conn.refresh_token)) {
          // Migra token legado em texto puro para AES-256-GCM ao renovar.
          upd.refresh_token = await encryptDriveToken(refreshPlain);
        }
        await db.from('drive_connections').update(upd).eq('device_id', deviceId).eq('client_id', cid);
        conn.access_token = upd.access_token as string;
        if (upd.refresh_token) conn.refresh_token = upd.refresh_token as string;
        conn.access_expires_at = newExp;
      } else if (r.invalid) {
        // O usuario encerrou/revogou o login na conta Google: marca desconectado.
        // So limpa se outra requisicao concorrente nao tiver renovado o token nesse meio-tempo.
        const { data: cur } = await db
          .from('drive_connections')
          .select('access_token')
          .eq('device_id', deviceId)
          .eq('client_id', cid)
          .maybeSingle();
        if (!cur || cur.access_token === conn.access_token) {
          await db.from('drive_connections').update({
            access_token: '',
            updated_at: new Date().toISOString(),
          }).eq('device_id', deviceId).eq('client_id', cid);
        }
        return null;
      } else if (!access || expMs <= Date.now()) {
        return null;
      }
    } else if (!access || expMs <= Date.now()) {
      return null;
    }
  }
  if (!access) return null;
  return { conn, access, clientId: cid, deviceId };
}

/**
 * Executa uma chamada a API do Google Drive com o token do usuario.
 * Em HTTP 401 (token expirado/revogado ou renovado por outra requisicao), forca a renovacao
 * do access_token via refresh_token e repete a chamada uma unica vez.
 * Aceita `access` como string (compatibilidade) ou o objeto retornado por getDriveAuth
 * (DriveAuth), que carrega deviceId/clientId e tem o token atualizado no proprio objeto.
 */
export async function driveFetch(input: DriveAccess, url: string, init: RequestInit = {}): Promise<Response> {
  let token = '';
  let deviceId = '';
  let clientId = 'default';
  let holder: { access: string } | null = null;
  if (typeof input === 'string') {
    token = input;
  } else if (input && typeof input === 'object') {
    holder = input as { access: string };
    token = String((input as any).access || '');
    deviceId = String((input as any).deviceId || '');
    clientId = String((input as any).clientId || 'default');
  }
  const buildInit = (t: string): RequestInit => {
    const headers = new Headers(init.headers || {});
    headers.set('Authorization', `Bearer ${t}`);
    return { ...init, headers };
  };
  let r = await fetch(url, buildInit(token));
  if (r.status === 401 && deviceId) {
    const refreshed = await getDriveAuth(deviceId, clientId, true);
    if (refreshed?.access) {
      token = refreshed.access;
      if (holder) holder.access = token;
      r = await fetch(url, buildInit(token));
    }
  }
  return r;
}

function driveHttpError(method: 'GET' | 'PATCH' | 'POST', status: number): string {
  if (status === 401) return 'Google Drive desconectado: reconecte sua conta Google no painel';
  return `Drive ${method} HTTP ${status}`;
}

export async function findChild(access: DriveAccess, name: string, parentId?: string, mimeType?: string) {
  const parts = [`name = '${name.replace(/'/g, "\\'")}'`, 'trashed = false'];
  if (parentId) parts.push(`'${parentId}' in parents`);
  if (mimeType) parts.push(`mimeType = '${mimeType}'`);
  const q = encodeURIComponent(parts.join(' and '));
  // Duas tentativas: uma falha transitoria da API nao pode virar pasta duplicada.
  for (let attempt = 0; attempt < 2; attempt++) {
    const r = await driveFetch(access, `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=5`);
    if (r.ok) {
      const j = await r.json();
      const id = j?.files?.[0]?.id || null;
      if (id) return id;
      if (attempt === 1) return null;
    }
    await new Promise((res) => setTimeout(res, 300));
  }
  return null;
}

async function createFolder(access: DriveAccess, name: string, parentId?: string): Promise<{ id?: string; status: number }> {
  const meta: Record<string, unknown> = {
    name,
    mimeType: 'application/vnd.google-apps.folder',
  };
  if (parentId) meta.parents = [parentId];
  const r = await driveFetch(access, 'https://www.googleapis.com/drive/v3/files?fields=id,name', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(meta),
  });
  if (!r.ok) return { status: r.status };
  const j = await r.json();
  return { id: j.id, status: r.status };
}

async function ensureFolder(access: DriveAccess, name: string, parentId?: string) {
  const existing = await findChild(access, name, parentId, 'application/vnd.google-apps.folder');
  if (existing) return existing;
  const created = await createFolder(access, name, parentId);
  return created.id || null;
}

export async function readDriveJsonFile(access: DriveAccess, parentFolderId: string, filename: string) {
  if (!parentFolderId) return null;
  const fileId = await findChild(access, filename, parentFolderId);
  if (!fileId) return null;
  const r = await driveFetch(access, `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
  if (!r.ok) return null;
  try {
    return await r.json();
  } catch (_) {
    return null;
  }
}

export async function upsertDriveTextFile(
  access: DriveAccess,
  parentFolderId: string,
  filename: string,
  content: string,
  mimeType = 'text/plain',
) {
  const existingId = await findChild(access, filename, parentFolderId);
  const boundary = 'canalqb_boundary_7f9a2c';

  if (existingId) {
    const r = await driveFetch(
      access,
      `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=media&fields=id,name`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': `${mimeType}; charset=utf-8` },
        body: content,
      },
    );
    if (!r.ok) return { ok: false, error: driveHttpError('PATCH', r.status) };
    const j = await r.json();
    return { ok: true, id: j.id, name: j.name };
  }

  const meta = JSON.stringify({
    name: filename,
    parents: [parentFolderId],
    mimeType,
  });
  const multipart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${meta}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: ${mimeType}; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  const r = await driveFetch(
    access,
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name',
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipart,
    },
  );
  if (!r.ok) return { ok: false, error: driveHttpError('POST', r.status) };
  const j = await r.json();
  return { ok: true, id: j.id, name: j.name };
}

export async function upsertDriveJsonFile(
  access: DriveAccess,
  parentFolderId: string,
  filename: string,
  data: unknown,
) {
  return upsertDriveTextFile(access, parentFolderId, filename, JSON.stringify(data, null, 2), 'application/json');
}

/** Envia um arquivo binario (ex.: audio do WhatsApp) para uma pasta do Google Drive. */
export async function uploadDriveBinaryFile(
  access: DriveAccess,
  parentFolderId: string,
  filename: string,
  bytes: Uint8Array,
  mimeType = 'application/octet-stream',
): Promise<{ ok: boolean; id?: string; name?: string; error?: string }> {
  try {
    const boundary = 'canalqb_bin_4d8e1c';
    const meta = JSON.stringify({ name: filename, parents: [parentFolderId], mimeType });
    const enc = new TextEncoder();
    const head = enc.encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
      `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    );
    const tail = enc.encode(`\r\n--${boundary}--`);
    const full = new Uint8Array(head.length + bytes.length + tail.length);
    full.set(head, 0);
    full.set(bytes, head.length);
    full.set(tail, head.length + bytes.length);

    const r = await driveFetch(
      access,
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,webViewLink',
      {
        method: 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: full,
      },
    );
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { ok: false, error: driveHttpError('POST', r.status) };
    return { ok: true, id: String(j.id || ''), name: String(j.name || filename) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export const readDriveJson = readDriveJsonFile;
export async function writeDriveJson(access: DriveAccess, parentFolderId: string, filename: string, data: unknown) {
  const r = await upsertDriveJsonFile(access, parentFolderId, filename, data);
  return r.ok;
}

export async function ensureSubfolder(access: DriveAccess, rootId: string, name: string) {
  return await ensureFolder(access, name, rootId);
}

/**
 * Procura automaticamente uma pasta CanalQb_AI ja existente no Google Drive
 * da conta conectada (preferindo a que ja contem config/config_drive.json).
 * Assim, ao logar em outro dispositivo/navegador, a pasta e recuperada sem
 * precisar informar o link novamente e sem guardar nada no ESP32.
 */
export async function discoverExistingDriveFolder(deviceId: string, clientId = 'default') {
  const cid = cleanClientId(clientId);
  const auth = await getDriveAuth(deviceId, cid);
  if (!auth) return null;
  const { conn } = auth;
  if (conn.root_folder_id && conn.config_folder_id) {
    return {
      folder_id: conn.folder_id || conn.root_folder_id,
      root_folder_id: conn.root_folder_id,
      config_folder_id: conn.config_folder_id,
    };
  }

  // 1. Procura pastas chamadas CanalQb_AI (mais recente primeiro)
  const q = encodeURIComponent("name = 'CanalQb_AI' and mimeType = 'application/vnd.google-apps.folder' and trashed = false");
  const r = await driveFetch(
    auth,
    `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=10&fields=files(id,name,parents,modifiedTime)`,
  );
  if (!r.ok) return null;
  const j = await r.json();
  const candidates = j?.files || [];
  if (!candidates.length) return null;

  let chosenRoot: string | null = null;
  let chosenConfig: string | null = null;
  let chosenParent: string | null = null;

  for (const f of candidates) {
    const cfgId = await findChild(auth, 'config', f.id, 'application/vnd.google-apps.folder');
    if (cfgId) {
      const hasDriveJson = await findChild(auth, 'config_drive.json', cfgId);
      const hasGeralJson = await findChild(auth, 'config_geral.json', cfgId);
      if (hasDriveJson || hasGeralJson) {
        chosenRoot = f.id;
        chosenConfig = cfgId;
        chosenParent = (Array.isArray(f.parents) && f.parents[0]) ? f.parents[0] : f.id;
        break;
      }
      if (!chosenRoot) {
        chosenRoot = f.id;
        chosenConfig = cfgId;
        chosenParent = (Array.isArray(f.parents) && f.parents[0]) ? f.parents[0] : f.id;
      }
    }
  }

  if (!chosenRoot || !chosenConfig) return null;

  await db.from('drive_connections').update({
    folder_id: chosenParent || chosenRoot,
    root_folder_id: chosenRoot,
    config_folder_id: chosenConfig,
    updated_at: new Date().toISOString(),
  }).eq('device_id', deviceId).eq('client_id', cid);

  return {
    folder_id: chosenParent || chosenRoot,
    root_folder_id: chosenRoot,
    config_folder_id: chosenConfig,
  };
}

export async function ensureDriveStructure(deviceId: string, clientId = 'default', requestedFolderId?: string) {
  const cid = cleanClientId(clientId);
  const auth = await getDriveAuth(deviceId, cid);
  if (!auth) return { ok: false as const, error: 'Google Drive nao conectado neste computador' };
  const { conn } = auth;

  const target = extractFolderId(requestedFolderId !== undefined ? requestedFolderId : (conn.folder_id || ''));
  let rootId: string | null = conn.root_folder_id || null;
  let configId: string | null = conn.config_folder_id || null;
  let note = '';

  if (requestedFolderId !== undefined || !rootId || !configId) {
    if (target) {
      rootId = await ensureFolder(auth, 'CanalQb_AI', target);
      if (!rootId) {
        rootId = await ensureFolder(auth, 'CanalQb_AI');
        note = 'Escopo drive.file nao permite escrever em pasta criada fora do app; pasta CanalQb_AI criada na raiz do seu Google Drive.';
      }
    } else {
      rootId = await ensureFolder(auth, 'CanalQb_AI');
    }
    if (!rootId) return { ok: false as const, error: 'Falha ao criar a pasta CanalQb_AI no Google Drive' };

    configId = null;
    for (const sub of SUBFOLDERS) {
      const id = await ensureFolder(auth, sub, rootId);
      if (sub === 'config') configId = id;
    }
    if (!configId) return { ok: false as const, error: 'Falha ao criar subpasta CanalQb_AI/config no Google Drive' };

    await db.from('drive_connections').update({
      folder_id: target || rootId,
      root_folder_id: rootId,
      config_folder_id: configId,
      updated_at: new Date().toISOString(),
    }).eq('device_id', deviceId).eq('client_id', cid);

    await upsertDriveJsonFile(auth, configId, 'config_drive.json', {
      atualizado_em: new Date().toISOString(),
      client_id: cid,
      conta: conn.account_email || '',
      escopo: conn.scope || 'drive.file',
      pasta_informada: target || rootId,
      pasta_canalqb_id: rootId,
      pasta_config_id: configId,
      subpastas: SUBFOLDERS,
    });
  }

  return {
    ok: true as const,
    clientId: cid,
    account: conn.account_email || '',
    folder_id: rootId!,
    config_folder_id: configId!,
    folder_url: `https://drive.google.com/drive/folders/${rootId}`,
    note,
  };
}
