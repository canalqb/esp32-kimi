import { authDevice, cors, db, json, log } from '../_shared/util.ts';
import { cleanClientId, ensureDriveStructure, ensureSubfolder, getDriveAuth, readDriveJson, writeDriveJson } from '../_shared/drive.ts';

function cleanEmails(raw: unknown): string[] {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[,;\s]+/);
  const out: string[] = [];
  for (const item of arr) {
    const e = String(item || '').trim().toLowerCase();
    if (e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !out.includes(e)) out.push(e);
  }
  return out.slice(0, 20);
}

async function listSharedProjectsForEmail(email: string) {
  const em = String(email || '').trim().toLowerCase();
  if (!em) return [];
  const { data: mems, error: mErr } = await db
    .from('shared_project_members')
    .select('project_id, role')
    .eq('email', em);
  if (mErr || !mems?.length) return [];
  const ids = mems.map((m: any) => m.project_id);
  const [{ data: projs }, { data: allMems }] = await Promise.all([
    db.from('shared_projects').select('id, name, owner_email, drive_folder_id, created_at').in('id', ids).order('created_at', { ascending: false }),
    db.from('shared_project_members').select('project_id, email, role').in('project_id', ids),
  ]);
  return (projs || []).map((p: any) => ({
    id: p.id,
    name: p.name,
    owner_email: p.owner_email,
    drive_folder_id: p.drive_folder_id || '',
    is_shared: true,
    members: (allMems || []).filter((m: any) => m.project_id === p.id).map((m: any) => ({ email: m.email, role: m.role })),
  }));
}

async function isSharedMember(projectId: string, email: string) {
  const em = String(email || '').trim().toLowerCase();
  if (!projectId || !em) return false;
  const { data } = await db
    .from('shared_project_members')
    .select('email')
    .eq('project_id', projectId)
    .eq('email', em)
    .maybeSingle();
  return !!data;
}

function slugifyTitle(text: string) {
  const clean = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase()
    .slice(0, 48)
    .replace(/-+$/g, '');
  return clean || 'conversa';
}

function makeTitle(text: string) {
  const s = text.replace(/\s+/g, ' ').trim();
  if (!s) return 'Nova conversa';
  return s.length > 56 ? `${s.slice(0, 53)}...` : s;
}

function titleFromFilename(name: string) {
  const base = name.replace(/\.jsonl$/i, '');
  const idx = base.indexOf('__');
  if (idx >= 0) {
    const slug = base.slice(idx + 2).replace(/-/g, ' ').trim();
    if (slug) return slug.charAt(0).toUpperCase() + slug.slice(1);
  }
  return base;
}

function stampNow() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}_${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

const SESSION_NAME_RE = /^\d{4}-\d{2}-\d{2}_\d{4}__.+\.jsonl$/i;

function mapSessionFile(f: any) {
  return {
    id: f.id,
    name: f.name,
    title: titleFromFilename(f.name),
    updated_at: f.modifiedTime || '',
    size: Number(f.size || 0),
  };
}

async function listSessions(access: string, sessionsFolderId: string) {
  const q = encodeURIComponent(`'${sessionsFolderId}' in parents and trashed = false`);
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=30&fields=files(id,name,modifiedTime,size)`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${access}` } });
  if (r.ok) {
    const j = await r.json();
    const list = (j.files || [])
      .filter((f: any) => String(f.name || '').toLowerCase().endsWith('.jsonl'))
      .map(mapSessionFile);
    if (list.length) return list;
  }
  // Rede de seguranca: se a pasta atual estiver vazia (ex.: pasta "sessoes"
  // duplicada criada por uma falha transitoria da API), procura as sessoes
  // da conta inteira pelo padrao de nome. O usuario nunca fica sem a lista.
  const q2 = encodeURIComponent("trashed = false and name contains '.jsonl'");
  const url2 = `https://www.googleapis.com/drive/v3/files?q=${q2}&orderBy=modifiedTime%20desc&pageSize=60&fields=files(id,name,modifiedTime,size)`;
  const r2 = await fetch(url2, { headers: { Authorization: `Bearer ${access}` } });
  if (!r2.ok) return [];
  const j2 = await r2.json();
  return (j2.files || [])
    .filter((f: any) => SESSION_NAME_RE.test(String(f.name || '')))
    .slice(0, 30)
    .map(mapSessionFile);
}

async function listProjects(access: string, projectsFolderId: string) {
  const q = encodeURIComponent(`'${projectsFolderId}' in parents and trashed = false`);
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=30&fields=files(id,name,mimeType,modifiedTime)`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${access}` } });
  if (!r.ok) return [];
  const j = await r.json();
  return (j.files || []).map((f: any) => ({
    id: f.id,
    name: String(f.name || 'Projeto'),
    is_folder: f.mimeType === 'application/vnd.google-apps.folder',
    updated_at: f.modifiedTime || '',
  }));
}

async function listLibrary(access: string, libFolderId: string) {
  const q = encodeURIComponent(`'${libFolderId}' in parents and trashed = false`);
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=40&fields=files(id,name,mimeType,modifiedTime,size,webViewLink)`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${access}` } });
  if (!r.ok) return [];
  const j = await r.json();
  return (j.files || []).map((f: any) => ({
    id: f.id,
    name: String(f.name || 'arquivo'),
    mime: String(f.mimeType || 'application/octet-stream'),
    size: Number(f.size || 0),
    updated_at: f.modifiedTime || '',
    url: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
  }));
}

function b64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function uploadLibraryFile(
  access: string,
  parentId: string,
  filename: string,
  content: string,
  mimeType = 'text/plain',
  isBase64 = false,
) {
  const boundary = 'canalqb_lib_7c2f9a';
  const meta = JSON.stringify({ name: filename, parents: [parentId], mimeType });
  const enc = new TextEncoder();
  const head = enc.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
    `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
  );
  const payload = isBase64 ? b64ToBytes(content) : enc.encode(content);
  const tail = enc.encode(`\r\n--${boundary}--`);
  const full = new Uint8Array(head.length + payload.length + tail.length);
  full.set(head, 0);
  full.set(payload, head.length);
  full.set(tail, head.length + payload.length);

  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink', {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: full,
  });
  if (!r.ok) return null;
  return await r.json();
}

async function initResumableLibraryUpload(
  access: string,
  parentId: string,
  filename: string,
  mimeType: string,
  size: number,
  origin: string,
) {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${access}`,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': mimeType || 'application/octet-stream',
  };
  if (Number.isFinite(size) && size >= 0) {
    headers['X-Upload-Content-Length'] = String(Math.floor(size));
  }
  if (origin && (origin.startsWith('https://') || origin.startsWith('http://'))) {
    headers['Origin'] = origin;
  }
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,modifiedTime,size,webViewLink', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: filename, parents: [parentId], mimeType: mimeType || 'application/octet-stream' }),
  });
  if (!r.ok) {
    const errTxt = await r.text().catch(() => '');
    return { ok: false as const, error: `Google Drive HTTP ${r.status}: ${errTxt.slice(0, 140)}` };
  }
  const uploadUrl = r.headers.get('location') || '';
  if (!uploadUrl) return { ok: false as const, error: 'Google Drive nao retornou URL de upload' };
  return { ok: true as const, upload_url: uploadUrl };
}

async function readTextFile(access: string, fileId: string) {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${access}` },
  });
  if (!r.ok) return null;
  return await r.text();
}

async function createTextFile(access: string, parentId: string, filename: string, content: string) {
  const boundary = 'canalqb_sess_9a4e1b';
  const meta = JSON.stringify({ name: filename, parents: [parentId], mimeType: 'application/x-ndjson' });
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
    `--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${content}\r\n` +
    `--${boundary}--`;
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime', {
    method: 'POST',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!r.ok) return null;
  return await r.json();
}

async function patchTextFile(access: string, fileId: string, content: string) {
  const r = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media&fields=id,name,modifiedTime`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'text/plain; charset=utf-8' },
    body: content,
  });
  if (!r.ok) return null;
  return await r.json();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);

  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = auth.device.id;

  let body: Record<string, any> = {};
  try { body = await req.json(); } catch (_) { return json({ ok: false, error: 'JSON invalido' }, 400); }

  const cid = cleanClientId(body.client_id);
  const action = String(body.action || 'list').trim();

  const st = await ensureDriveStructure(deviceId, cid);
  if (!st.ok) return json({ ok: false, error: `Google Drive obrigatorio: ${st.error}` }, 400);
  const drv = await getDriveAuth(deviceId, cid);
  if (!drv) return json({ ok: false, error: 'Google Drive nao conectado' }, 400);

  if (action === 'get_network') {
    const cfgFolder = await ensureSubfolder(drv.access, st.folder_id, 'config');
    if (!cfgFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/config' }, 502);
    const net = await readDriveJson(drv.access, cfgFolder, 'config_rede.json');
    return json({ ok: true, network: net || { consent: false, devices: [] } });
  }

  if (action === 'save_network') {
    const cfgFolder = await ensureSubfolder(drv.access, st.folder_id, 'config');
    if (!cfgFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/config' }, 502);
    const netObj = (body.network && typeof body.network === 'object') ? body.network : { consent: false, devices: [] };
    netObj.updated_at = new Date().toISOString();
    const ok = await writeDriveJson(drv.access, cfgFolder, 'config_rede.json', netObj);
    if (!ok) return json({ ok: false, error: 'falha ao salvar config_rede.json no Drive' }, 502);
    return json({ ok: true, network: netObj });
  }

  if (action === 'list_library') {
    const libFolder = await ensureSubfolder(drv.access, st.folder_id, 'biblioteca');
    if (!libFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/biblioteca' }, 502);
    const files = await listLibrary(drv.access, libFolder);
    return json({ ok: true, folder_id: libFolder, folder_url: `https://drive.google.com/drive/folders/${libFolder}`, files });
  }

  if (action === 'init_upload_library') {
    const fname = String(body.name || '').trim().slice(0, 160);
    const mime = String(body.mime || 'application/octet-stream').trim().slice(0, 100) || 'application/octet-stream';
    const size = Number(body.size ?? -1);
    const origin = String(body.origin || '').trim().slice(0, 160);
    if (!fname) return json({ ok: false, error: 'nome do arquivo obrigatorio' }, 400);
    const libFolder = await ensureSubfolder(drv.access, st.folder_id, 'biblioteca');
    if (!libFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/biblioteca' }, 502);
    const init = await initResumableLibraryUpload(drv.access, libFolder, fname, mime, size, origin);
    if (!init.ok) return json({ ok: false, error: init.error }, 502);
    return json({
      ok: true,
      upload_url: init.upload_url,
      folder_id: libFolder,
      folder_url: `https://drive.google.com/drive/folders/${libFolder}`,
    });
  }

  if (action === 'upload_library') {
    const fname = String(body.name || '').trim().slice(0, 160);
    const hasB64 = typeof body.content_b64 === 'string' && body.content_b64.length > 0;
    const content = hasB64 ? String(body.content_b64) : String(body.content || '');
    const mime = String(body.mime || (hasB64 ? 'application/octet-stream' : 'text/plain')).slice(0, 100);
    if (!fname) return json({ ok: false, error: 'nome do arquivo obrigatorio' }, 400);
    const libFolder = await ensureSubfolder(drv.access, st.folder_id, 'biblioteca');
    if (!libFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/biblioteca' }, 502);
    const up = await uploadLibraryFile(drv.access, libFolder, fname, content, mime, hasB64);
    if (!up?.id) return json({ ok: false, error: 'falha ao enviar arquivo para o Drive' }, 502);
    const files = await listLibrary(drv.access, libFolder);
    return json({ ok: true, file: up, files, folder_url: `https://drive.google.com/drive/folders/${libFolder}` });
  }

  if (action === 'delete_library') {
    const fid = String(body.file_id || '').trim();
    if (!fid) return json({ ok: false, error: 'file_id obrigatorio' }, 400);
    await fetch(`https://www.googleapis.com/drive/v3/files/${fid}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${drv.access}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
    const libFolder = await ensureSubfolder(drv.access, st.folder_id, 'biblioteca');
    const files = libFolder ? await listLibrary(drv.access, libFolder) : [];
    return json({ ok: true, files });
  }

  if (action === 'archive_all') {
    const sessFolder = await ensureSubfolder(drv.access, st.folder_id, 'sessoes');
    if (!sessFolder) return json({ ok: false, error: 'falha ao acessar sessoes' }, 502);
    const archFolder = await ensureSubfolder(drv.access, sessFolder, 'arquivados');
    if (!archFolder) return json({ ok: false, error: 'falha ao criar pasta arquivados' }, 502);
    const cur = await listSessions(drv.access, sessFolder);
    await Promise.all(cur.map((s: any) =>
      fetch(`https://www.googleapis.com/drive/v3/files/${s.id}?addParents=${archFolder}&removeParents=${sessFolder}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${drv.access}`, 'Content-Type': 'application/json' },
        body: '{}',
      })
    ));
    return json({ ok: true, moved: cur.length, sessions: [] });
  }

  if (action === 'delete_all') {
    const sessFolder = await ensureSubfolder(drv.access, st.folder_id, 'sessoes');
    if (!sessFolder) return json({ ok: false, error: 'falha ao acessar sessoes' }, 502);
    const cur = await listSessions(drv.access, sessFolder);
    await Promise.all(cur.map((s: any) =>
      fetch(`https://www.googleapis.com/drive/v3/files/${s.id}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${drv.access}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      })
    ));
    return json({ ok: true, deleted: cur.length, sessions: [] });
  }

  if (action === 'list_all') {
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    const [sessFolder, projFolder, cfgFolder, sharedProjects] = await Promise.all([
      ensureSubfolder(drv.access, st.folder_id, 'sessoes'),
      ensureSubfolder(drv.access, st.folder_id, 'projetos'),
      ensureSubfolder(drv.access, st.folder_id, 'config'),
      listSharedProjectsForEmail(myEmail),
    ]);
    const [sessions, projects, net] = await Promise.all([
      sessFolder ? listSessions(drv.access, sessFolder) : Promise.resolve([]),
      projFolder ? listProjects(drv.access, projFolder) : Promise.resolve([]),
      cfgFolder ? readDriveJson(drv.access, cfgFolder, 'config_rede.json') : Promise.resolve(null),
    ]);
    return json({ ok: true, sessions, projects, shared_projects: sharedProjects, network: net || { consent: false, devices: [] } });
  }

  if (action === 'create_project') {
    const rawName = String(body.name || '').trim().slice(0, 64);
    if (!rawName) return json({ ok: false, error: 'nome do projeto obrigatorio' }, 400);
    const projFolder = await ensureSubfolder(drv.access, st.folder_id, 'projetos');
    if (!projFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/projetos' }, 502);
    const createdId = await ensureSubfolder(drv.access, projFolder, rawName);
    if (!createdId) return json({ ok: false, error: 'falha ao criar pasta do projeto no Drive' }, 502);
    const collabs = cleanEmails(body.collaborators);
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    let sharedProject: any = null;
    if ((collabs.length > 0 || body.shared === true) && myEmail) {
      const { data: sp, error: spErr } = await db
        .from('shared_projects')
        .insert({ name: rawName, owner_email: myEmail, drive_folder_id: createdId })
        .select('id, name, owner_email, drive_folder_id')
        .single();
      if (!spErr && sp) {
        const memRows = [{ project_id: sp.id, email: myEmail, role: 'owner', added_by: myEmail }];
        for (const em of collabs) {
          if (em !== myEmail) memRows.push({ project_id: sp.id, email: em, role: 'member', added_by: myEmail });
        }
        await db.from('shared_project_members').upsert(memRows, { onConflict: 'project_id,email' });
        sharedProject = { ...sp, is_shared: true, members: memRows.map((m) => ({ email: m.email, role: m.role })) };
      }
    }
    const [projects, sharedProjects] = await Promise.all([
      listProjects(drv.access, projFolder),
      listSharedProjectsForEmail(myEmail),
    ]);
    return json({ ok: true, project: { id: createdId, name: rawName, is_folder: true }, shared_project: sharedProject, projects, shared_projects: sharedProjects });
  }

  if (action === 'shared_project_invite') {
    const pid = String(body.project_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    if (!(await isSharedMember(pid, myEmail))) return json({ ok: false, error: 'sem permissao neste projeto' }, 403);
    const invites = cleanEmails(body.emails ?? body.email);
    if (!invites.length) return json({ ok: false, error: 'informe um e-mail valido' }, 400);
    await db.from('shared_project_members').upsert(
      invites.map((em) => ({ project_id: pid, email: em, role: 'member', added_by: myEmail })),
      { onConflict: 'project_id,email' },
    );
    const sharedProjects = await listSharedProjectsForEmail(myEmail);
    return json({ ok: true, added: invites, shared_projects: sharedProjects });
  }

  if (action === 'shared_project_messages') {
    const pid = String(body.project_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    if (!(await isSharedMember(pid, myEmail))) return json({ ok: false, error: 'sem permissao neste projeto' }, 403);
    const sinceId = Number(body.since_id || 0);
    let q = db
      .from('shared_project_messages')
      .select('id, project_id, sender_email, sender_device, role, content, model, created_at')
      .eq('project_id', pid)
      .order('id', { ascending: true })
      .limit(120);
    if (sinceId > 0) q = q.gt('id', sinceId);
    const [{ data: messages }, { data: members }] = await Promise.all([
      q,
      db.from('shared_project_members').select('email, role').eq('project_id', pid),
    ]);
    return json({ ok: true, messages: messages || [], members: members || [] });
  }

  if (action === 'shared_project_send') {
    const pid = String(body.project_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    if (!(await isSharedMember(pid, myEmail))) return json({ ok: false, error: 'sem permissao neste projeto' }, 403);
    const content = String(body.content || '').trim().slice(0, 12000);
    if (!content) return json({ ok: false, error: 'mensagem vazia' }, 400);
    const role = body.role === 'assistant' ? 'assistant' : 'user';
    const model = String(body.model || '').slice(0, 120);
    const { data: msg, error: insErr } = await db
      .from('shared_project_messages')
      .insert({ project_id: pid, sender_email: role === 'assistant' ? 'ia@canalqb' : myEmail, sender_device: deviceId, role, content, model })
      .select('id, project_id, sender_email, sender_device, role, content, model, created_at')
      .single();
    if (insErr) return json({ ok: false, error: insErr.message }, 500);
    return json({ ok: true, message: msg });
  }

  const sessFolder = await ensureSubfolder(drv.access, st.folder_id, 'sessoes');
  if (!sessFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/sessoes' }, 502);

  if (action === 'list') {
    const sessions = await listSessions(drv.access, sessFolder);
    return json({ ok: true, sessions });
  }

  if (action === 'load') {
    const sid = String(body.session_id || '').trim();
    if (!sid) return json({ ok: false, error: 'session_id obrigatorio' }, 400);
    const raw = await readTextFile(drv.access, sid);
    if (raw === null) return json({ ok: false, error: 'sessao nao encontrada no Drive' }, 404);
    let title = 'Sessao';
    const messages: Array<{ role: string; content: string; model?: string; ts?: string }> = [];
    for (const line of raw.split(/\r?\n/)) {
      const s = line.trim();
      if (!s) continue;
      try {
        const o = JSON.parse(s);
        if (o.type === 'meta' && o.title) title = String(o.title);
        else if (o.role && typeof o.content === 'string') {
          messages.push({ role: String(o.role), content: o.content, model: o.model || '', ts: o.ts || '' });
        }
      } catch (_) { /* ignora linha corrompida */ }
    }
    return json({ ok: true, session: { id: sid, title, messages } });
  }

  if (action === 'append') {
    const sid = String(body.session_id || '').trim();
    const userMsg = String(body.user_message || '').trim();
    const botMsg = String(body.assistant_reply || '').trim();
    const model = String(body.model || '').trim();
    if (!userMsg) return json({ ok: false, error: 'user_message obrigatorio' }, 400);

    const now = new Date().toISOString();
    const lines: string[] = [];
    lines.push(JSON.stringify({ role: 'user', content: userMsg, ts: now }));
    if (botMsg) lines.push(JSON.stringify({ role: 'assistant', content: botMsg, model, ts: now }));

    if (!sid) {
      const title = makeTitle(String(body.title || userMsg));
      const filename = `${stampNow()}__${slugifyTitle(title)}.jsonl`;
      const metaLine = JSON.stringify({ type: 'meta', title, created_at: now, client_id: cid });
      const created = await createTextFile(drv.access, sessFolder, filename, `${metaLine}\n${lines.join('\n')}\n`);
      if (!created?.id) return json({ ok: false, error: 'falha ao criar sessao no Google Drive' }, 502);
      await log(deviceId, 'info', `sessao criada no Drive: ${filename}`, { client_id: cid });
      return json({
        ok: true,
        session: { id: created.id, name: created.name, title, updated_at: created.modifiedTime || now },
      });
    }

    const prev = await readTextFile(drv.access, sid);
    const next = `${(prev || '').trimEnd()}\n${lines.join('\n')}\n`;
    const patched = await patchTextFile(drv.access, sid, next);
    if (!patched?.id) return json({ ok: false, error: 'falha ao atualizar sessao no Google Drive' }, 502);
    return json({
      ok: true,
      session: {
        id: patched.id,
        name: patched.name,
        title: titleFromFilename(patched.name || ''),
        updated_at: patched.modifiedTime || now,
      },
    });
  }

  if (action === 'delete') {
    const sid = String(body.session_id || '').trim();
    if (!sid) return json({ ok: false, error: 'session_id obrigatorio' }, 400);
    await fetch(`https://www.googleapis.com/drive/v3/files/${sid}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${drv.access}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
    const sessions = await listSessions(drv.access, sessFolder);
    return json({ ok: true, sessions });
  }

  return json({ ok: false, error: 'acao invalida' }, 400);
});
