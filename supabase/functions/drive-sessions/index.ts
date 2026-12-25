import { authDevice, cors, db, json, log } from '../_shared/util.ts';
import { cleanClientId, ensureDriveStructure, ensureSubfolder, getDriveAuth, readDriveJson, upsertDriveTextFile, writeDriveJson } from '../_shared/drive.ts';

function cleanEmails(raw: unknown): string[] {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(/[,;\s]+/);
  const out: string[] = [];
  for (const item of arr) {
    const e = String(item || '').trim().toLowerCase();
    if (e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !out.includes(e)) out.push(e);
  }
  return out.slice(0, 20);
}

function buildSolicitacoesMd(requests: any[]) {
  if (!requests?.length) return '# Solicitacoes do Projeto\n\nNenhuma solicitacao registrada ate o momento.\n';
  const lines = ['# Solicitacoes do Projeto', ''];
  for (const r of requests) {
    const st = r.status === 'approved' ? 'APROVADA' : (r.status === 'rejected' ? 'REJEITADA' : 'PENDENTE');
    const tipo = r.kind === 'invite' ? 'Inclusao de usuario' : 'Evolucao do projeto';
    lines.push(`## #${r.id} [${st}] ${tipo}${r.title ? ` — ${r.title}` : ''}`);
    lines.push(`- Solicitante: ${r.requester_email}`);
    if (r.target_email) lines.push(`- E-mail convidado: ${r.target_email}`);
    lines.push(`- Data: ${r.created_at}`);
    if (r.payload) lines.push(`\n${r.payload}\n`);
    if (r.status !== 'pending') {
      lines.push(`- Auditor (${r.reviewer_email || 'admin'}): ${st}${r.review_note ? ` — Motivo/Nota: ${r.review_note}` : ''}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

async function syncProjectToDrive(
  access: string,
  projectsFolderId: string,
  proj: any,
  requests: any[] | null = null,
  messages: any[] | null = null,
) {
  if (!access || !projectsFolderId || !proj?.name) return '';
  const folderId = await ensureSubfolder(access, projectsFolderId, proj.name);
  if (!folderId) return '';
  const tasks: Promise<unknown>[] = [
    upsertDriveTextFile(access, folderId, 'readme.md', proj.readme_md || `# ${proj.name}\n\nAdministrador: ${proj.owner_email}\n`, 'text/markdown'),
    upsertDriveTextFile(access, folderId, 'release.md', proj.release_md || `# Releases — ${proj.name}\n\nNenhuma release publicada ainda.\n`, 'text/markdown'),
  ];
  if (requests !== null) {
    tasks.push(upsertDriveTextFile(access, folderId, 'solicitacoes.md', buildSolicitacoesMd(requests), 'text/markdown'));
  }
  if (messages !== null) {
    const jsonl = messages.map((m) => JSON.stringify({
      id: m.id,
      ts: m.created_at,
      role: m.role,
      sender: m.sender_email,
      model: m.model || '',
      content: m.content,
    })).join('\n') + (messages.length ? '\n' : '');
    tasks.push(upsertDriveTextFile(access, folderId, 'chat_historico.jsonl', jsonl || '', 'application/x-ndjson'));
  }
  await Promise.all(tasks);
  return folderId;
}

async function listSharedProjectsForEmail(email: string) {
  const em = String(email || '').trim().toLowerCase();
  if (!em) return [];
  const { data: mems, error: mErr } = await db
    .from('shared_project_members')
    .select('project_id, role')
    .eq('email', em)
    .is('deleted_at', null);
  if (mErr || !mems?.length) return [];
  const ids = mems.map((m: any) => m.project_id);
  const [{ data: projs }, { data: allMems }, { data: pendReqs }] = await Promise.all([
    db.from('shared_projects').select('id, name, owner_email, drive_folder_id, readme_md, release_md, created_at').in('id', ids).order('created_at', { ascending: false }),
    db.from('shared_project_members').select('project_id, email, role, deleted_at').in('project_id', ids).is('deleted_at', null),
    db.from('shared_project_requests').select('project_id').in('project_id', ids).eq('status', 'pending'),
  ]);
  return (projs || []).map((p: any) => {
    const myMem = mems.find((m: any) => m.project_id === p.id);
    const pMems = (allMems || []).filter((m: any) => m.project_id === p.id).map((m: any) => ({ email: m.email, role: m.role }));
    const pCount = (pendReqs || []).filter((r: any) => r.project_id === p.id).length;
    return {
      id: p.id,
      name: p.name,
      owner_email: p.owner_email,
      drive_folder_id: p.drive_folder_id || '',
      readme_md: p.readme_md || '',
      release_md: p.release_md || '',
      my_role: myMem?.role || (p.owner_email === em ? 'owner' : 'member'),
      pending_count: pCount,
      is_shared: true,
      members: pMems,
    };
  });
}

async function getMemberRole(projectId: string, email: string) {
  const em = String(email || '').trim().toLowerCase();
  if (!projectId || !em) return null;
  const { data } = await db
    .from('shared_project_members')
    .select('role')
    .eq('project_id', projectId)
    .eq('email', em)
    .is('deleted_at', null)
    .maybeSingle();
  return data ? String(data.role || 'member') : null;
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
  const base = name.replace(/\.(?:jsonl|json)$/i, '');
  const idx = base.indexOf('__');
  if (idx >= 0) {
    const slug = base.slice(idx + 2).replace(/-sub\d+$/i, '').replace(/-/g, ' ').trim();
    if (slug) return slug.charAt(0).toUpperCase() + slug.slice(1);
  }
  return base;
}

function stampNow() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}_${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

function cleanSessionTitle(v: unknown, max = 60) {
  let s = String(v == null ? '' : v)
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[\s"'`*_#>-]+/, '')
    .replace(/[\s"'`*_]+$/, '')
    .trim();
  if (!s) return '';
  if (s.length > max) s = `${s.slice(0, max - 3).trimEnd()}...`;
  return s;
}

function normSessionTitle(v: unknown) {
  return String(v == null ? '' : v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-_]+/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function sessionStampKey(s: any) {
  const m = String((s && s.name) || '').match(/^(\d{4}-\d{2}-\d{2})_(\d{4})__/);
  return m ? `${m[1]}_${m[2]}` : String((s && s.updated_at) || '');
}

function sessionFilename(prefix: string, title: string, subIndex = 0) {
  return `${prefix}__${slugifyTitle(title)}${subIndex > 0 ? `-sub${subIndex}` : ''}.jsonl`;
}

function findDuplicateParent(sessions: any[], title: string, excludeId = '') {
  const key = normSessionTitle(title);
  if (!key) return { parentId: '', subIndex: 0 };
  const byId = new Map<string, any>();
  for (const s of sessions || []) if (s && s.id) byId.set(String(s.id), s);
  const rootOf = (s: any) => {
    let cur = s;
    const seen = new Set<string>();
    while (cur && cur.parent_id && byId.has(String(cur.parent_id)) && !seen.has(String(cur.id))) {
      seen.add(String(cur.id));
      cur = byId.get(String(cur.parent_id));
    }
    return cur;
  };
  const matches = (sessions || []).filter((s: any) =>
    s && s.id && String(s.id) !== excludeId && normSessionTitle(s.title) === key
  );
  if (!matches.length) return { parentId: '', subIndex: 0 };
  const roots = new Map<string, any>();
  for (const m of matches) {
    const r = rootOf(m);
    if (r && r.id) roots.set(String(r.id), r);
  }
  const list = Array.from(roots.values()).sort((a, b) =>
    sessionStampKey(a).localeCompare(sessionStampKey(b)) || String(a.id).localeCompare(String(b.id))
  );
  const main = list[0];
  const parentId = String(main.id);
  let maxIdx = 0;
  for (const s of sessions || []) {
    if (!s || !s.id || String(s.id) === excludeId) continue;
    const r = rootOf(s);
    if (!r || String(r.id) !== parentId) continue;
    if (String(s.id) === parentId) continue;
    const idx = Number(s.subsession_index || 0);
    if (idx > maxIdx) maxIdx = idx;
  }
  // Duplicatas legadas (sem parent_id/subsession_index) tambem ocupam posicoes.
  let legacy = 0;
  for (const m of matches) {
    if (String(m.id) === parentId) continue;
    if (!Number(m.subsession_index || 0)) legacy++;
  }
  if (legacy > maxIdx) maxIdx = legacy;
  return { parentId, subIndex: maxIdx + 1 };
}

const SESSION_NAME_RE = /^\d{4}-\d{2}-\d{2}_\d{4}__.+\.jsonl$/i;

function mapSessionFile(f: any) {
  const ap = (f && f.appProperties) || {};
  const sub = Math.max(0, parseInt(String(ap.subsession_index || 0), 10) || 0);
  return {
    id: f.id,
    name: f.name,
    title: String(f.description || '').trim() || titleFromFilename(f.name),
    updated_at: f.modifiedTime || '',
    size: Number(f.size || 0),
    parent_id: String(ap.parent_id || ''),
    subsession_index: sub,
    title_source: String(ap.title_source || ''),
  };
}

async function listSessions(access: string, sessionsFolderId: string) {
  const q = encodeURIComponent(`'${sessionsFolderId}' in parents and trashed = false`);
  const fields = 'files(id,name,modifiedTime,size,description,appProperties)';
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=60&fields=${fields}`;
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
  const url2 = `https://www.googleapis.com/drive/v3/files?q=${q2}&orderBy=modifiedTime%20desc&pageSize=60&fields=${fields}`;
  const r2 = await fetch(url2, { headers: { Authorization: `Bearer ${access}` } });
  if (!r2.ok) return [];
  const j2 = await r2.json();
  return (j2.files || [])
    .filter((f: any) => SESSION_NAME_RE.test(String(f.name || '')))
    .slice(0, 60)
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
  const mapFiles = (arr: any[]) => (arr || []).map((f: any) => ({
    id: f.id,
    name: String(f.name || 'arquivo'),
    mime: String(f.mimeType || 'application/octet-stream'),
    mimeType: String(f.mimeType || 'application/octet-stream'),
    size: Number(f.size || 0),
    updated_at: f.modifiedTime || '',
    modifiedTime: f.modifiedTime || '',
    thumbnailLink: f.thumbnailLink || '',
    url: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
    webViewLink: f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
  }));
  const listFolder = async (folderId: string) => {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=40&fields=files(id,name,mimeType,modifiedTime,size,thumbnailLink,webViewLink)`;
    const r = await fetch(url, { headers: { Authorization: `Bearer ${access}` } });
    if (!r.ok) return [];
    const j = await r.json();
    return mapFiles(j.files || []);
  };
  const out = await listFolder(libFolderId);
  // Inclui arquivos de subpastas diretas (ex.: biblioteca/imagens)
  const fq = encodeURIComponent(`'${libFolderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
  const fr = await fetch(`https://www.googleapis.com/drive/v3/files?q=${fq}&pageSize=20&fields=files(id,name)`, {
    headers: { Authorization: `Bearer ${access}` },
  });
  if (fr.ok) {
    const fj = await fr.json().catch(() => null);
    for (const fo of fj?.files || []) {
      const sub = await listFolder(fo.id);
      out.push(...sub);
    }
  }
  return out.sort((a, b) => String(b.modifiedTime || '').localeCompare(String(a.modifiedTime || ''))).slice(0, 60);
}

/** Aceita arquivo da biblioteca ou de subpasta direta (ex.: biblioteca/imagens). */
async function libraryFileAllowed(access: string, fileId: string, libFolderId: string) {
  const direct = await fileInFolder(access, fileId, libFolderId);
  if (direct) return direct;
  const fid = String(fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,}$/.test(fid) || /^tk_/.test(fid)) return null;
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${fid}?fields=id,name,parents,trashed,description,appProperties,mimeType,size,webViewLink`, {
    headers: { Authorization: `Bearer ${access}` },
  });
  if (!r.ok) return null;
  const f = await r.json().catch(() => null);
  if (!f || f.trashed) return null;
  const parents: string[] = Array.isArray(f.parents) ? f.parents : [];
  for (const pid of parents) {
    const pr = await fetch(`https://www.googleapis.com/drive/v3/files/${pid}?fields=id,parents,trashed`, {
      headers: { Authorization: `Bearer ${access}` },
    });
    if (!pr.ok) continue;
    const pf = await pr.json().catch(() => null);
    if (pf && !pf.trashed && Array.isArray(pf.parents) && pf.parents.includes(libFolderId)) return f;
  }
  return null;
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

async function createTextFile(access: string, parentId: string, filename: string, content: string, mime = 'application/x-ndjson', description = '', appProperties: Record<string, string> = {}) {
  const boundary = 'canalqb_sess_9a4e1b';
  const metaObj: Record<string, any> = { name: filename, parents: [parentId], mimeType: mime };
  const desc = String(description || '').trim();
  if (desc) metaObj.description = desc.slice(0, 1000);
  const props: Record<string, string> = {};
  for (const k of Object.keys(appProperties || {})) {
    const v = appProperties[k];
    if (v !== undefined && v !== null) props[k] = String(v);
  }
  if (Object.keys(props).length) metaObj.appProperties = props;
  const meta = JSON.stringify(metaObj);
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
    `--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${content}\r\n` +
    `--${boundary}--`;
  const r = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,description,appProperties', {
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

async function patchJsonFile(access: string, fileId: string, content: string) {
  const r = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media&fields=id,name,modifiedTime`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json; charset=utf-8' },
    body: content,
  });
  if (!r.ok) return null;
  return await r.json();
}

async function fileInFolder(access: string, fileId: string, folderId: string) {
  const fid = String(fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,}$/.test(fid) || /^tk_/.test(fid)) return null;
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${fid}?fields=id,name,parents,trashed,description,appProperties,mimeType,size,webViewLink`, {
    headers: { Authorization: `Bearer ${access}` },
  });
  if (!r.ok) return null;
  const f = await r.json().catch(() => null);
  if (!f || f.trashed) return null;
  const parents: string[] = Array.isArray(f.parents) ? f.parents : [];
  if (!parents.includes(folderId)) return null;
  return f;
}

/** Aceita arquivo da pasta de sessoes ou sessao em pasta duplicada (nome no padrao). */
async function sessionFileAllowed(access: string, fileId: string, sessionsFolderId: string) {
  const inFolder = await fileInFolder(access, fileId, sessionsFolderId);
  if (inFolder) return inFolder;
  const fid = String(fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,}$/.test(fid) || /^tk_/.test(fid)) return null;
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${fid}?fields=id,name,trashed,description,appProperties`, {
    headers: { Authorization: `Bearer ${access}` },
  });
  if (!r.ok) return null;
  const f = await r.json().catch(() => null);
  if (!f || f.trashed || !SESSION_NAME_RE.test(String(f.name || ''))) return null;
  return f;
}

function normTicketKey(v: unknown): string {
  return String(v == null ? '' : v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function normTicketIncident(v: unknown): string {
  const n = normTicketKey(v);
  if (!n || n === 'nao informado' || n === '-' || n === 'n/a') return '';
  return n.replace(/^#+/, '').replace(/\s+/g, '');
}

function ticketConflictKeys(o: any) {
  const data = (o && o.data && typeof o.data === 'object') ? o.data : {};
  const serial = normTicketKey((o && o.serial) || data.serie || '');
  if (!serial) return { serial: '', proto: '', inc: '' };
  return {
    serial,
    proto: normTicketKey(data.protocolo || ''),
    inc: normTicketIncident((o && o.ticket_number) || data.numero_incidente || data.incidente || ''),
  };
}

function findTicketConflict(tickets: any[], candidate: any, selfId: string) {
  const ck = ticketConflictKeys(candidate);
  if (!ck.serial || (!ck.proto && !ck.inc)) return null;
  const self = String(selfId || '').trim();
  for (const t of (tickets || [])) {
    if (!t) continue;
    if (self && (String(t.id || '') === self || String(t.drive_id || '') === self)) continue;
    const tk = ticketConflictKeys(t);
    if (!tk.serial || tk.serial !== ck.serial) continue;
    if (ck.proto && tk.proto && ck.proto === tk.proto) {
      return { type: 'protocolo', value: String((candidate.data && candidate.data.protocolo) || '').trim(), ticket: t };
    }
    if (ck.inc && tk.inc && ck.inc === tk.inc) {
      return { type: 'incidente', value: String(candidate.ticket_number || '').trim(), ticket: t };
    }
  }
  return null;
}

async function listTickets(access: string, ticketsFolderId: string) {
  const q = encodeURIComponent(`'${ticketsFolderId}' in parents and trashed = false`);
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=50&fields=files(id,name,mimeType,modifiedTime)`;
  const r = await fetch(url, { headers: { Authorization: `Bearer ${access}` } });
  if (!r.ok) return [];
  const j = await r.json().catch(() => ({}));
  const files = (j.files || []).filter((f: any) => String(f.name || '').toLowerCase().endsWith('.json'));
  const out: any[] = [];
  for (const f of files) {
    const raw = await readTextFile(access, f.id);
    if (!raw) continue;
    try {
      const o = JSON.parse(raw);
      if (!o || typeof o !== 'object') continue;
      out.push({
        id: f.id,
        drive_id: f.id,
        name: f.name,
        title: String(o.title || '').trim() || titleFromFilename(f.name) || 'Chamado',
        script: String(o.script || ''),
        data: (o.data && typeof o.data === 'object') ? o.data : {},
        serial: String(o.serial || (o.data && o.data.serie) || ''),
        ticket_number: String(o.ticket_number || ''),
        created_at: String(o.created_at || f.modifiedTime || ''),
        updated_at: String(o.updated_at || f.modifiedTime || ''),
      });
    } catch (_) { /* ignora json corrompido */ }
  }
  return out;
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

  if (action === 'read_library') {
    const fid = String(body.file_id || '').trim();
    if (!fid) return json({ ok: false, error: 'file_id obrigatorio' }, 400);
    const libFolder = await ensureSubfolder(drv.access, st.folder_id, 'biblioteca');
    if (!libFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/biblioteca' }, 502);
    const meta = await libraryFileAllowed(drv.access, fid, libFolder);
    if (!meta) return json({ ok: false, error: 'arquivo fora de CanalQb_AI/biblioteca' }, 403);
    const name = String(meta.name || 'arquivo');
    const mime = String(meta.mimeType || 'application/octet-stream');
    const size = Number(meta.size || 0);
    const url = String(meta.webViewLink || `https://drive.google.com/file/d/${fid}/view`);
    const isG = mime.startsWith('application/vnd.google-apps.');
    const textLike = isG
      ? /document|spreadsheet|presentation/.test(mime)
      : (mime.startsWith('text/') || /json|xml|csv|markdown|javascript|yaml|x-sh|sql/.test(mime) || /\.(md|markdown|txt|log|csv|tsv|json|jsonl|js|ts|py|html|htm|css|php|java|c|cpp|cs|go|rs|sh|ps1|bat|sql|xml|yml|yaml|ino|h)$/i.test(name));
    if (!textLike) {
      return json({ ok: true, id: fid, name, mime, size, text: false, url });
    }
    let txt: string | null = null;
    if (isG) {
      const expMime = mime.includes('spreadsheet') ? 'text/csv' : 'text/plain';
      const er = await fetch(`https://www.googleapis.com/drive/v3/files/${fid}/export?mimeType=${encodeURIComponent(expMime)}`, {
        headers: { Authorization: `Bearer ${drv.access}` },
      });
      if (er.ok) txt = await er.text();
    } else {
      txt = await readTextFile(drv.access, fid);
    }
    if (txt === null) return json({ ok: false, error: 'nao foi possivel ler o arquivo' }, 502);
    const limit = 1800;
    const truncated = txt.length > limit;
    return json({ ok: true, id: fid, name, mime, size, text: true, content: txt.slice(0, limit), truncated, url });
  }

  if (action === 'delete_library') {
    const fid = String(body.file_id || '').trim();
    if (!fid) return json({ ok: false, error: 'file_id obrigatorio' }, 400);
    const libFolder = await ensureSubfolder(drv.access, st.folder_id, 'biblioteca');
    if (!libFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/biblioteca' }, 502);
    const allowed = await libraryFileAllowed(drv.access, fid, libFolder);
    if (!allowed) return json({ ok: false, error: 'arquivo fora de CanalQb_AI/biblioteca' }, 403);
    await fetch(`https://www.googleapis.com/drive/v3/files/${fid}`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${drv.access}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    });
    const files = await listLibrary(drv.access, libFolder);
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
    const [sessFolder, projFolder, cfgFolder, chamadosFolder, sharedProjects] = await Promise.all([
      ensureSubfolder(drv.access, st.folder_id, 'sessoes'),
      ensureSubfolder(drv.access, st.folder_id, 'projetos'),
      ensureSubfolder(drv.access, st.folder_id, 'config'),
      ensureSubfolder(drv.access, st.folder_id, 'chamados'),
      listSharedProjectsForEmail(myEmail),
    ]);
    const [sessions, projects, net, tickets] = await Promise.all([
      sessFolder ? listSessions(drv.access, sessFolder) : Promise.resolve([]),
      projFolder ? listProjects(drv.access, projFolder) : Promise.resolve([]),
      cfgFolder ? readDriveJson(drv.access, cfgFolder, 'config_rede.json') : Promise.resolve(null),
      chamadosFolder ? listTickets(drv.access, chamadosFolder) : Promise.resolve([]),
    ]);
    return json({ ok: true, sessions, projects, shared_projects: sharedProjects, network: net || { consent: false, devices: [] }, tickets });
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
    const initReadme = String(body.readme_md || '').trim() || `# ${rawName}\n\nAdministrador: ${myEmail}\nCriado em: ${new Date().toISOString()}\n`;
    const initRelease = `# Releases — ${rawName}\n\n- ${new Date().toISOString().slice(0, 10)}: Projeto inicializado por ${myEmail}.\n`;
    let sharedProject: any = null;
    if (myEmail) {
      const { data: sp, error: spErr } = await db
        .from('shared_projects')
        .insert({ name: rawName, owner_email: myEmail, drive_folder_id: createdId, readme_md: initReadme, release_md: initRelease })
        .select('id, name, owner_email, drive_folder_id, readme_md, release_md')
        .single();
      if (!spErr && sp) {
        const memRows = [{ project_id: sp.id, email: myEmail, role: 'owner', added_by: myEmail }];
        for (const em of collabs) {
          if (em !== myEmail) memRows.push({ project_id: sp.id, email: em, role: 'member', added_by: myEmail });
        }
        await db.from('shared_project_members').upsert(memRows, { onConflict: 'project_id,email' });
        await syncProjectToDrive(drv.access, projFolder, sp, [], []);
        sharedProject = { ...sp, my_role: 'owner', pending_count: 0, is_shared: true, members: memRows.map((m) => ({ email: m.email, role: m.role })) };
      }
    }
    const [projects, sharedProjects] = await Promise.all([
      listProjects(drv.access, projFolder),
      listSharedProjectsForEmail(myEmail),
    ]);
    return json({ ok: true, project: { id: createdId, name: rawName, is_folder: true }, shared_project: sharedProject, projects, shared_projects: sharedProjects });
  }

  if (action === 'project_details') {
    const pid = String(body.project_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    const role = await getMemberRole(pid, myEmail);
    if (!role) return json({ ok: false, error: 'sem permissao neste projeto' }, 403);
    const [{ data: proj }, { data: members }, { data: requests }, { data: messages }, projFolder] = await Promise.all([
      db.from('shared_projects').select('id, name, owner_email, drive_folder_id, readme_md, release_md, created_at').eq('id', pid).single(),
      db.from('shared_project_members').select('email, role, created_at').eq('project_id', pid).is('deleted_at', null),
      db.from('shared_project_requests').select('*').eq('project_id', pid).order('id', { ascending: false }).limit(60),
      db.from('shared_project_messages').select('*').eq('project_id', pid).order('id', { ascending: true }).limit(120),
      ensureSubfolder(drv.access, st.folder_id, 'projetos'),
    ]);
    if (!proj) return json({ ok: false, error: 'projeto nao encontrado' }, 404);
    if (projFolder) {
      // Espelha a pasta raiz e os 4 arquivos padrao no Drive do usuario atual.
      await syncProjectToDrive(drv.access, projFolder, proj, requests || [], messages || []);
    }
    return json({ ok: true, project: proj, my_role: role, members: members || [], requests: requests || [], messages: messages || [] });
  }

  if (action === 'project_edit') {
    const pid = String(body.project_id || '').trim();
    const driveId = String(body.drive_folder_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();

    // Projeto local (pasta em CanalQb_AI/projetos, sem registro em shared_projects).
    if (!pid && driveId) {
      const newName = String(body.name || '').trim().slice(0, 64);
      if (!newName) return json({ ok: false, error: 'nome do projeto obrigatorio' }, 400);
      const projFolder = await ensureSubfolder(drv.access, st.folder_id, 'projetos');
      if (!projFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/projetos' }, 502);
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?fields=id,name,parents,mimeType,trashed`,
        { headers: { Authorization: `Bearer ${drv.access}` } },
      );
      if (!metaRes.ok) return json({ ok: false, error: 'pasta do projeto nao encontrada' }, 404);
      const meta = await metaRes.json();
      const parents = Array.isArray(meta.parents) ? meta.parents : [];
      if (!meta.id || meta.trashed || !parents.includes(projFolder)) {
        return json({ ok: false, error: 'pasta fora de CanalQb_AI/projetos' }, 403);
      }
      if (newName !== String(meta.name || '')) {
        const patchRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${drv.access}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: newName }),
        });
        if (!patchRes.ok) return json({ ok: false, error: 'falha ao renomear pasta no Drive' }, 502);
      }
      if (typeof body.readme_md === 'string' && body.readme_md.trim()) {
        await upsertDriveTextFile(drv.access, driveId, 'readme.md', body.readme_md.slice(0, 40000), 'text/markdown');
      }
      const collabs = cleanEmails(body.collaborators ?? body.emails);
      let sharedProject: any = null;
      if (myEmail) {
        const { data: existing } = await db
          .from('shared_projects')
          .select('*')
          .eq('drive_folder_id', driveId)
          .maybeSingle();
        if (existing) {
          const role = await getMemberRole(existing.id, myEmail);
          if (role !== 'owner') {
            return json({ ok: false, error: 'somente o administrador do projeto pode editar' }, 403);
          }
          const patch: Record<string, any> = {};
          if (newName && newName !== existing.name) patch.name = newName;
          if (typeof body.readme_md === 'string') patch.readme_md = body.readme_md.slice(0, 40000);
          if (Object.keys(patch).length) {
            await db.from('shared_projects').update(patch).eq('id', existing.id);
          }
          const wanted = collabs.filter((em) => em !== myEmail);
          const { data: curMems } = await db
            .from('shared_project_members')
            .select('email')
            .eq('project_id', existing.id)
            .is('deleted_at', null);
          const toRemove = (curMems || [])
            .map((m: any) => String(m.email || '').trim().toLowerCase())
            .filter((em: string) => em && em !== myEmail && !wanted.includes(em));
          if (toRemove.length) {
            await db.from('shared_project_members').delete().eq('project_id', existing.id).in('email', toRemove);
          }
          const memRows = wanted
            .map((em) => ({ project_id: existing.id, email: em, role: 'member', added_by: myEmail, deleted_at: null }));
          if (memRows.length) {
            await db.from('shared_project_members').upsert(memRows, { onConflict: 'project_id,email' });
          }
          const { data: sp2 } = await db.from('shared_projects').select('*').eq('id', existing.id).single();
          if (sp2) {
            sharedProject = sp2;
            await Promise.all([
              upsertDriveTextFile(drv.access, driveId, 'readme.md', sp2.readme_md || `# ${sp2.name}\n\nAdministrador: ${sp2.owner_email}\n`, 'text/markdown'),
              upsertDriveTextFile(drv.access, driveId, 'release.md', sp2.release_md || `# Releases — ${sp2.name}\n\nNenhuma release publicada ainda.\n`, 'text/markdown'),
            ]);
          }
        } else if (collabs.length) {
          const initReadme = String(body.readme_md || '').trim() || `# ${newName}\n\nAdministrador: ${myEmail}\nCriado em: ${new Date().toISOString()}\n`;
          const initRelease = `# Releases — ${newName}\n\n- ${new Date().toISOString().slice(0, 10)}: Projeto inicializado por ${myEmail}.\n`;
          const { data: sp, error: spErr } = await db
            .from('shared_projects')
            .insert({ name: newName, owner_email: myEmail, drive_folder_id: driveId, readme_md: initReadme, release_md: initRelease })
            .select('*')
            .single();
          if (!spErr && sp) {
            const memRows = [{ project_id: sp.id, email: myEmail, role: 'owner', added_by: myEmail }];
            for (const em of collabs) {
              if (em !== myEmail) memRows.push({ project_id: sp.id, email: em, role: 'member', added_by: myEmail });
            }
            await db.from('shared_project_members').upsert(memRows, { onConflict: 'project_id,email' });
            await syncProjectToDrive(drv.access, projFolder, sp, [], []);
            sharedProject = sp;
          }
        }
      }
      const [projects, sharedProjects] = await Promise.all([
        listProjects(drv.access, projFolder),
        listSharedProjectsForEmail(myEmail),
      ]);
      return json({
        ok: true,
        project: sharedProject || { id: driveId, name: newName, is_folder: true },
        shared_project: sharedProject,
        projects,
        shared_projects: sharedProjects,
      });
    }

    const role = await getMemberRole(pid, myEmail);
    if (role !== 'owner') return json({ ok: false, error: 'somente o administrador do projeto pode editar' }, 403);
    const patch: Record<string, any> = {};
    if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim().slice(0, 64);
    if (typeof body.readme_md === 'string') patch.readme_md = body.readme_md.slice(0, 40000);
    if (!Object.keys(patch).length) return json({ ok: false, error: 'nada para atualizar' }, 400);
    const { data: before } = await db.from('shared_projects').select('name, drive_folder_id').eq('id', pid).single();
    const { data: proj, error: uErr } = await db.from('shared_projects').update(patch).eq('id', pid).select('*').single();
    if (uErr || !proj) return json({ ok: false, error: uErr?.message || 'erro ao atualizar' }, 500);
    if (patch.name && before?.drive_folder_id && patch.name !== before.name) {
      await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(before.drive_folder_id)}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${drv.access}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: patch.name }),
      });
    }
    const folderId = String(proj.drive_folder_id || before?.drive_folder_id || '').trim();
    if (folderId) {
      await Promise.all([
        upsertDriveTextFile(drv.access, folderId, 'readme.md', proj.readme_md || `# ${proj.name}\n\nAdministrador: ${proj.owner_email}\n`, 'text/markdown'),
        upsertDriveTextFile(drv.access, folderId, 'release.md', proj.release_md || `# Releases — ${proj.name}\n\nNenhuma release publicada ainda.\n`, 'text/markdown'),
      ]);
    } else {
      const projFolder = await ensureSubfolder(drv.access, st.folder_id, 'projetos');
      if (projFolder) await syncProjectToDrive(drv.access, projFolder, proj, null, null);
    }
    const sharedProjects = await listSharedProjectsForEmail(myEmail);
    return json({ ok: true, project: proj, shared_projects: sharedProjects });
  }

  if (action === 'project_delete') {
    const pid = String(body.project_id || '').trim();
    const driveId = String(body.drive_folder_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    let deletedForAll = false;
    let remaining = 0;
    if (pid && myEmail) {
      const role = await getMemberRole(pid, myEmail);
      if (role) {
        const { data: proj } = await db.from('shared_projects').select('name').eq('id', pid).maybeSingle();
        await db.from('shared_project_members').update({ deleted_at: new Date().toISOString() }).eq('project_id', pid).eq('email', myEmail);
        const { data: left } = await db.from('shared_project_members').select('email').eq('project_id', pid).is('deleted_at', null);
        remaining = (left || []).length;
        if (remaining === 0) {
          await db.from('shared_projects').delete().eq('id', pid);
          deletedForAll = true;
        } else {
          await db.from('shared_project_messages').insert({
            project_id: pid,
            sender_email: 'sistema@canalqb',
            sender_device: deviceId,
            role: 'assistant',
            content: `${myEmail} removeu este projeto da propria conta. O projeto continua ativo para os demais (${remaining}) integrantes ate todos excluirem.`,
            model: 'sistema',
          });
        }
        // Remove apenas a pasta do Drive do usuario que pediu a exclusao.
        if (proj?.name) {
          const projFolder = await ensureSubfolder(drv.access, st.folder_id, 'projetos');
          if (projFolder) {
            const list = await listProjects(drv.access, projFolder);
            const match = list.find((x: any) => x.name === proj.name);
            if (match?.id) {
              await fetch(`https://www.googleapis.com/drive/v3/files/${match.id}`, {
                method: 'PATCH',
                headers: { Authorization: `Bearer ${drv.access}`, 'Content-Type': 'application/json' },
                body: JSON.stringify({ trashed: true }),
              });
            }
          }
        }
      }
    } else if (driveId) {
      const projFolder = await ensureSubfolder(drv.access, st.folder_id, 'projetos');
      if (!projFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/projetos' }, 502);
      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?fields=id,name,parents,trashed`,
        { headers: { Authorization: `Bearer ${drv.access}` } },
      );
      if (!metaRes.ok) return json({ ok: false, error: 'pasta do projeto nao encontrada' }, 404);
      const meta = await metaRes.json();
      const parents = Array.isArray(meta.parents) ? meta.parents : [];
      if (!meta.id || meta.trashed || !parents.includes(projFolder)) {
        return json({ ok: false, error: 'pasta fora de CanalQb_AI/projetos' }, 403);
      }
      const { data: shared } = await db
        .from('shared_projects')
        .select('id')
        .eq('drive_folder_id', driveId)
        .maybeSingle();
      if (shared) {
        const role = await getMemberRole(shared.id, myEmail);
        if (role !== 'owner') {
          return json({ ok: false, error: 'somente o administrador pode excluir projeto compartilhado' }, 403);
        }
      }
      deletedForAll = true;
      await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${drv.access}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      });
    }
    const projFolder = await ensureSubfolder(drv.access, st.folder_id, 'projetos');
    const [projects, sharedProjects] = await Promise.all([
      projFolder ? listProjects(drv.access, projFolder) : Promise.resolve([]),
      listSharedProjectsForEmail(myEmail),
    ]);
    return json({ ok: true, deleted_for_all: deletedForAll, remaining_members: remaining, projects, shared_projects: sharedProjects });
  }

  if (action === 'shared_project_invite') {
    const pid = String(body.project_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    const role = await getMemberRole(pid, myEmail);
    if (role !== 'owner') return json({ ok: false, error: 'somente o administrador adiciona direto; use solicitar inclusao' }, 403);
    const invites = cleanEmails(body.emails ?? body.email).filter((em) => em !== myEmail);
    if (!invites.length) return json({ ok: false, error: 'informe um e-mail valido' }, 400);
    await db.from('shared_project_members').upsert(
      invites.map((em) => ({ project_id: pid, email: em, role: 'member', added_by: myEmail, deleted_at: null })),
      { onConflict: 'project_id,email' },
    );
    const sharedProjects = await listSharedProjectsForEmail(myEmail);
    return json({ ok: true, added: invites, shared_projects: sharedProjects });
  }

  if (action === 'project_remove_member') {
    const pid = String(body.project_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    const target = String(body.email || '').trim().toLowerCase();
    if ((await getMemberRole(pid, myEmail)) !== 'owner') return json({ ok: false, error: 'somente o administrador pode excluir convidados' }, 403);
    if (!target || target === myEmail) return json({ ok: false, error: 'e-mail invalido' }, 400);
    await db.from('shared_project_members').delete().eq('project_id', pid).eq('email', target);
    const sharedProjects = await listSharedProjectsForEmail(myEmail);
    return json({ ok: true, shared_projects: sharedProjects });
  }

  if (action === 'project_request_invite') {
    const pid = String(body.project_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    if (!(await getMemberRole(pid, myEmail))) return json({ ok: false, error: 'sem permissao neste projeto' }, 403);
    const emails = cleanEmails(body.emails ?? body.email);
    if (!emails.length) return json({ ok: false, error: 'informe um e-mail valido' }, 400);
    const note = String(body.note || '').trim().slice(0, 500);
    await db.from('shared_project_requests').insert(
      emails.map((em) => ({
        project_id: pid,
        kind: 'invite',
        requester_email: myEmail,
        target_email: em,
        title: `Incluir ${em}`,
        payload: note,
        status: 'pending',
      })),
    );
    return json({ ok: true, requested: emails });
  }

  if (action === 'project_submit_evolution') {
    const pid = String(body.project_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    if (!(await getMemberRole(pid, myEmail))) return json({ ok: false, error: 'sem permissao neste projeto' }, 403);
    const title = String(body.title || '').trim().slice(0, 120);
    const payload = String(body.payload || '').trim().slice(0, 20000);
    if (!title || !payload) return json({ ok: false, error: 'titulo e descricao da evolucao sao obrigatorios' }, 400);
    const { data: reqRow, error: rErr } = await db
      .from('shared_project_requests')
      .insert({ project_id: pid, kind: 'evolution', requester_email: myEmail, title, payload, status: 'pending' })
      .select('*')
      .single();
    if (rErr) return json({ ok: false, error: rErr.message }, 500);
    return json({ ok: true, request: reqRow });
  }

  if (action === 'project_review_request') {
    const pid = String(body.project_id || '').trim();
    const reqId = Number(body.request_id || 0);
    const decision = body.decision === 'approved' ? 'approved' : (body.decision === 'rejected' ? 'rejected' : '');
    const note = String(body.note || '').trim().slice(0, 1000);
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    if ((await getMemberRole(pid, myEmail)) !== 'owner') return json({ ok: false, error: 'somente o administrador audita solicitacoes' }, 403);
    if (!reqId || !decision) return json({ ok: false, error: 'parametros invalidos' }, 400);
    if (decision === 'rejected' && !note) return json({ ok: false, error: 'informe o motivo da negativa para o usuario' }, 400);

    const { data: rq } = await db.from('shared_project_requests').select('*').eq('id', reqId).eq('project_id', pid).single();
    if (!rq) return json({ ok: false, error: 'solicitacao nao encontrada' }, 404);

    await db.from('shared_project_requests').update({
      status: decision,
      reviewer_email: myEmail,
      review_note: note,
      reviewed_at: new Date().toISOString(),
    }).eq('id', reqId);

    const { data: proj } = await db.from('shared_projects').select('*').eq('id', pid).single();
    let msgText = '';
    if (rq.kind === 'invite') {
      if (decision === 'approved' && rq.target_email) {
        await db.from('shared_project_members').upsert(
          { project_id: pid, email: rq.target_email, role: 'member', added_by: myEmail, deleted_at: null },
          { onConflict: 'project_id,email' },
        );
        msgText = `Inclusao APROVADA pelo administrador (${myEmail}): ${rq.target_email} agora faz parte do projeto.`;
      } else {
        msgText = `Inclusao REJEITADA (${rq.target_email}) por ${myEmail}. Motivo: ${note}`;
      }
    } else if (rq.kind === 'evolution' && proj) {
      if (decision === 'approved') {
        const day = new Date().toISOString().slice(0, 16).replace('T', ' ');
        const newReadme = `${proj.readme_md || ''}\n\n### ${rq.title} (por ${rq.requester_email})\n${rq.payload}\n`.trim() + '\n';
        const newRelease = `${proj.release_md || `# Releases — ${proj.name}\n`}\n## [${day}] ${rq.title}\n- Autor: ${rq.requester_email} | Auditado e espelhado por: ${myEmail}\n- O que foi corrigido/adicionado: ${note || rq.payload.slice(0, 240)}\n`;
        await db.from('shared_projects').update({ readme_md: newReadme, release_md: newRelease }).eq('id', pid);
        proj.readme_md = newReadme;
        proj.release_md = newRelease;
        msgText = `Evolucao APROVADA e espelhada no release.md por ${myEmail}: **${rq.title}** (autor: ${rq.requester_email}).`;
      } else {
        msgText = `Evolucao REJEITADA (**${rq.title}**, autor ${rq.requester_email}) por ${myEmail}. Motivo da negativa: ${note}`;
      }
    }

    if (msgText) {
      await db.from('shared_project_messages').insert({
        project_id: pid,
        sender_email: myEmail,
        sender_device: deviceId,
        role: 'assistant',
        content: msgText,
        model: 'auditoria',
      });
    }
    const [{ data: requests }, { data: messages }, projFolder] = await Promise.all([
      db.from('shared_project_requests').select('*').eq('project_id', pid).order('id', { ascending: false }).limit(60),
      db.from('shared_project_messages').select('*').eq('project_id', pid).order('id', { ascending: true }).limit(120),
      ensureSubfolder(drv.access, st.folder_id, 'projetos'),
    ]);
    if (projFolder && proj) await syncProjectToDrive(drv.access, projFolder, proj, requests || [], messages || []);
    return json({ ok: true, status: decision, project: proj, requests: requests || [], messages: messages || [] });
  }

  if (action === 'shared_project_messages') {
    const pid = String(body.project_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    if (!(await getMemberRole(pid, myEmail))) return json({ ok: false, error: 'sem permissao neste projeto' }, 403);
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
      db.from('shared_project_members').select('email, role').eq('project_id', pid).is('deleted_at', null),
    ]);
    return json({ ok: true, messages: messages || [], members: members || [] });
  }

  if (action === 'shared_project_send') {
    const pid = String(body.project_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    if (!(await getMemberRole(pid, myEmail))) return json({ ok: false, error: 'sem permissao neste projeto' }, 403);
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

  const chamadosFolder = await ensureSubfolder(drv.access, st.folder_id, 'chamados');
  if (!chamadosFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/chamados' }, 502);

  if (action === 'list_tickets') {
    const tickets = await listTickets(drv.access, chamadosFolder);
    return json({ ok: true, tickets });
  }

  if (action === 'save_ticket') {
    const title = String(body.title || 'Chamado').trim().slice(0, 80) || 'Chamado';
    const script = String(body.script || '');
    const data = (body.data && typeof body.data === 'object') ? body.data : {};
    const serial = String(body.serial || data.serie || '').trim().slice(0, 80);
    const ticketNumber = String(body.ticket_number || data.numero_incidente || data.incidente || '').trim().slice(0, 40);
    const now = new Date().toISOString();
    const created = String(body.created_at || now);
    const payload = {
      title,
      script,
      data,
      serial,
      ticket_number: ticketNumber,
      created_at: created,
      updated_at: now,
    };
    const tid = String(body.ticket_id || '').trim();
    const existingTickets = await listTickets(drv.access, chamadosFolder);
    const conflict = findTicketConflict(existingTickets, payload, tid);
    if (conflict) {
      return json({
        ok: false,
        error: conflict.type === 'protocolo'
          ? 'ja existe chamado com mesma serie e protocolo'
          : 'ja existe chamado com mesma serie e numero de incidente',
        conflict,
      }, 409);
    }
    if (tid) {
      const existing = await fileInFolder(drv.access, tid, chamadosFolder);
      if (existing) {
        const patched = await patchJsonFile(drv.access, tid, JSON.stringify(payload, null, 2));
        if (!patched?.id) return json({ ok: false, error: 'falha ao atualizar chamado no Google Drive' }, 502);
        const oldName = String(existing.name || patched.name || '');
        const prefixMatch = oldName.match(/^(\d{4}-\d{2}-\d{2}_\d{4})__/);
        const prefix = prefixMatch ? prefixMatch[1] : stampNow();
        const wantName = `${prefix}__${slugifyTitle(title)}.json`;
        let finalName = patched.name || oldName;
        if (oldName !== wantName || String(existing.description || '') !== title) {
          const metaRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(tid)}?fields=id,name,modifiedTime,description`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${drv.access}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: wantName, description: title }),
          });
          if (metaRes.ok) {
            const renamed = await metaRes.json().catch(() => ({}));
            if (renamed?.name) finalName = renamed.name;
          }
        }
        return json({
          ok: true,
          ticket: { id: patched.id, drive_id: patched.id, name: finalName, ...payload, updated_at: patched.modifiedTime || now },
        });
      }
    }
    const filename = `${stampNow()}__${slugifyTitle(title)}.json`;
    const createdFile = await createTextFile(drv.access, chamadosFolder, filename, JSON.stringify(payload, null, 2), 'application/json', title);
    if (!createdFile?.id) return json({ ok: false, error: 'falha ao criar chamado no Google Drive' }, 502);
    await log(deviceId, 'info', `chamado criado no Drive: ${filename}`, { client_id: cid });
    return json({
      ok: true,
      ticket: { id: createdFile.id, drive_id: createdFile.id, name: createdFile.name || filename, ...payload, updated_at: createdFile.modifiedTime || now },
    });
  }

  if (action === 'delete_ticket') {
    const tid = String(body.ticket_id || '').trim();
    if (!tid) return json({ ok: false, error: 'ticket_id obrigatorio' }, 400);
    const existing = await fileInFolder(drv.access, tid, chamadosFolder);
    if (existing) {
      await fetch(`https://www.googleapis.com/drive/v3/files/${tid}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${drv.access}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }),
      });
    }
    const tickets = await listTickets(drv.access, chamadosFolder);
    return json({ ok: true, tickets });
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
    const allowed = await sessionFileAllowed(drv.access, sid, sessFolder);
    if (!allowed) return json({ ok: false, error: 'sessao fora de CanalQb_AI/sessoes' }, 403);
    const raw = await readTextFile(drv.access, sid);
    if (raw === null) return json({ ok: false, error: 'sessao nao encontrada no Drive' }, 404);
    let title = '';
    let parentId = String((allowed.appProperties && allowed.appProperties.parent_id) || '');
    let subIndex = Math.max(0, parseInt(String((allowed.appProperties && allowed.appProperties.subsession_index) || 0), 10) || 0);
    let titleSource = String((allowed.appProperties && allowed.appProperties.title_source) || '');
    const messages: Array<{ role: string; content: string; model?: string; ts?: string }> = [];
    for (const line of raw.split(/\r?\n/)) {
      const s = line.trim();
      if (!s) continue;
      try {
        const o = JSON.parse(s);
        if (o.type === 'meta') {
          if (o.title) title = String(o.title);
          if (!parentId && o.parent_id) parentId = String(o.parent_id);
          if (!subIndex && o.subsession_index) subIndex = Math.max(0, Number(o.subsession_index) || 0);
          if (!titleSource && o.title_source) titleSource = String(o.title_source);
        } else if (o.role && typeof o.content === 'string') {
          messages.push({ role: String(o.role), content: o.content, model: o.model || '', ts: o.ts || '' });
        }
      } catch (_) { /* ignora linha corrompida */ }
    }
    if (!title) title = String(allowed.description || '').trim() || titleFromFilename(allowed.name || '') || 'Sessao';
    return json({ ok: true, session: { id: sid, title, messages, parent_id: parentId, subsession_index: subIndex, title_source: titleSource } });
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
      const title = cleanSessionTitle(body.title, 60) || makeTitle(userMsg);
      const titleSource = String(body.title_source || (body.title ? 'ai' : 'fallback')).replace(/[^a-z_]/gi, '').slice(0, 20) || 'fallback';
      const existing = await listSessions(drv.access, sessFolder);
      const dup = findDuplicateParent(existing, title, '');
      const parentId = dup.parentId;
      const subIndex = dup.subIndex;
      const filename = sessionFilename(stampNow(), title, subIndex);
      const metaLine = JSON.stringify({
        type: 'meta', title, created_at: now, client_id: cid,
        parent_id: parentId, subsession_index: subIndex, title_source: titleSource,
      });
      const created = await createTextFile(
        drv.access, sessFolder, filename, `${metaLine}\n${lines.join('\n')}\n`, 'application/x-ndjson', title,
        { parent_id: parentId, subsession_index: String(subIndex), title_source: titleSource },
      );
      if (!created?.id) return json({ ok: false, error: 'falha ao criar sessao no Google Drive' }, 502);
      await log(deviceId, 'info', `sessao criada no Drive: ${filename}`, { client_id: cid });
      return json({
        ok: true,
        session: {
          id: created.id, name: created.name, title, updated_at: created.modifiedTime || now,
          parent_id: parentId, subsession_index: subIndex, title_source: titleSource,
        },
      });
    }

    const allowed = await sessionFileAllowed(drv.access, sid, sessFolder);
    if (!allowed) return json({ ok: false, error: 'sessao fora de CanalQb_AI/sessoes' }, 403);
    const prev = await readTextFile(drv.access, sid);
    let existingTitle = String(allowed.description || '').trim();
    const ap = (allowed.appProperties || {}) as Record<string, string>;
    let parentId = String(ap.parent_id || '');
    let subIndex = Math.max(0, parseInt(String(ap.subsession_index || 0), 10) || 0);
    let titleSource = String(ap.title_source || '');
    if (prev) {
      for (const line of prev.split(/\r?\n/)) {
        const s = line.trim();
        if (!s) continue;
        try {
          const o = JSON.parse(s);
          if (o && o.type === 'meta') {
            if (!existingTitle && o.title) existingTitle = String(o.title);
            if (!parentId && o.parent_id) parentId = String(o.parent_id);
            if (!subIndex && o.subsession_index) subIndex = Math.max(0, Number(o.subsession_index) || 0);
            if (!titleSource && o.title_source) titleSource = String(o.title_source);
            break;
          }
        } catch (_) { /* ignora linha corrompida */ }
      }
    }
    const next = `${(prev || '').trimEnd()}\n${lines.join('\n')}\n`;
    const patched = await patchTextFile(drv.access, sid, next);
    if (!patched?.id) return json({ ok: false, error: 'falha ao atualizar sessao no Google Drive' }, 502);
    return json({
      ok: true,
      session: {
        id: patched.id,
        name: patched.name,
        title: existingTitle || titleFromFilename(patched.name || ''),
        updated_at: patched.modifiedTime || now,
        parent_id: parentId,
        subsession_index: subIndex,
        title_source: titleSource,
      },
    });
  }

  if (action === 'rename') {
    const sid = String(body.session_id || '').trim();
    if (!sid) return json({ ok: false, error: 'session_id obrigatorio' }, 400);
    const newTitle = cleanSessionTitle(body.title, 80);
    if (!newTitle) return json({ ok: false, error: 'titulo obrigatorio' }, 400);
    const allowed = await sessionFileAllowed(drv.access, sid, sessFolder);
    if (!allowed) return json({ ok: false, error: 'sessao fora de CanalQb_AI/sessoes' }, 403);
    const prev = await readTextFile(drv.access, sid);
    if (prev === null) return json({ ok: false, error: 'sessao nao encontrada no Drive' }, 404);
    const now = new Date().toISOString();
    const ap = (allowed.appProperties || {}) as Record<string, string>;
    let oldTitle = String(allowed.description || '').trim();
    let curParent = String(ap.parent_id || '');
    let curSub = Math.max(0, parseInt(String(ap.subsession_index || 0), 10) || 0);
    let curSource = String(ap.title_source || '');
    let origMeta: any = null;
    const outLines: string[] = [];
    for (const line of prev.split(/\r?\n/)) {
      if (!line.trim()) continue;
      let parsed: any = null;
      try { parsed = JSON.parse(line); } catch (_) { outLines.push(line); continue; }
      if (parsed && parsed.type === 'meta') {
        if (!origMeta) origMeta = parsed;
        if (!oldTitle && parsed.title) oldTitle = String(parsed.title);
        if (!curParent && parsed.parent_id) curParent = String(parsed.parent_id);
        if (!curSub && parsed.subsession_index) curSub = Math.max(0, Number(parsed.subsession_index) || 0);
        if (!curSource && parsed.title_source) curSource = String(parsed.title_source);
        continue;
      }
      outLines.push(line);
    }
    const titleSource = String(body.title_source || curSource || 'manual').replace(/[^a-z_]/gi, '').slice(0, 20) || 'manual';
    let parentId = curParent;
    let subIndex = curSub;
    if (normSessionTitle(newTitle) !== normSessionTitle(oldTitle)) {
      const sessions = await listSessions(drv.access, sessFolder);
      const dup = findDuplicateParent(sessions, newTitle, sid);
      parentId = dup.parentId;
      subIndex = dup.subIndex;
    }
    const metaObj: any = Object.assign({ type: 'meta', created_at: now, client_id: cid }, origMeta || {}, {
      title: newTitle, updated_at: now,
      parent_id: parentId, subsession_index: subIndex, title_source: titleSource,
    });
    outLines.unshift(JSON.stringify(metaObj));
    const patched = await patchTextFile(drv.access, sid, `${outLines.join('\n')}\n`);
    if (!patched?.id) return json({ ok: false, error: 'falha ao atualizar sessao no Google Drive' }, 502);
    const oldName = String(patched.name || allowed.name || '');
    const prefixMatch = oldName.match(/^(\d{4}-\d{2}-\d{2}_\d{4})__/);
    const prefix = prefixMatch ? prefixMatch[1] : stampNow();
    const newName = sessionFilename(prefix, newTitle, subIndex);
    let finalName = oldName || newName;
    let updatedAt = patched.modifiedTime || now;
    const needMeta = oldName !== newName
      || String(allowed.description || '') !== newTitle
      || String(ap.parent_id || '') !== parentId
      || String(ap.subsession_index || '0') !== String(subIndex)
      || String(ap.title_source || '') !== titleSource;
    if (needMeta) {
      const metaRes = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sid)}?fields=id,name,modifiedTime,description,appProperties`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${drv.access}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          description: newTitle,
          appProperties: { parent_id: parentId, subsession_index: String(subIndex), title_source: titleSource },
        }),
      });
      if (!metaRes.ok) return json({ ok: false, error: 'falha ao renomear sessao no Google Drive' }, 502);
      const renamed = await metaRes.json().catch(() => ({}));
      if (renamed?.name) finalName = renamed.name;
      if (renamed?.modifiedTime) updatedAt = renamed.modifiedTime;
    }
    await log(deviceId, 'info', `sessao renomeada no Drive: ${finalName}`, { client_id: cid });
    return json({
      ok: true,
      session: {
        id: sid, name: finalName, title: newTitle, updated_at: updatedAt,
        parent_id: parentId, subsession_index: subIndex, title_source: titleSource,
      },
    });
  }

  if (action === 'delete') {
    const sid = String(body.session_id || '').trim();
    if (!sid) return json({ ok: false, error: 'session_id obrigatorio' }, 400);
    const allowed = await sessionFileAllowed(drv.access, sid, sessFolder);
    if (!allowed) return json({ ok: false, error: 'sessao fora de CanalQb_AI/sessoes' }, 403);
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
