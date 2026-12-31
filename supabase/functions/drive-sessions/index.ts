import { authDevice, cors, db, json, log } from '../_shared/util.ts';
import { cleanClientId, driveFetch, type DriveAccess, ensureDriveStructure, ensureSubfolder, findChild, getDriveAuth, readDriveJson, upsertDriveTextFile, writeDriveJson } from '../_shared/drive.ts';
import { executeTool, loadMcpConfig, saveMcpConfig } from '../_shared/mcp.ts';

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
  access: DriveAccess,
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

function parseHistoryJsonl(raw: string | null) {
  const out: Array<{ role: string; content: string; model?: string; ts?: string; sender_email?: string }> = [];
  if (!raw) return out;
  for (const line of raw.split(/\r?\n/)) {
    const s = line.trim();
    if (!s) continue;
    try {
      const o = JSON.parse(s);
      if (!o || o.type === 'meta') continue;
      const role = o.role === 'user' ? 'user' : (o.role === 'assistant' ? 'assistant' : '');
      const content = typeof o.content === 'string' ? o.content : '';
      if (!role || !content) continue;
      out.push({
        role,
        content,
        model: String(o.model || ''),
        ts: String(o.ts || o.created_at || ''),
        sender_email: String(o.sender_email || o.sender || ''),
      });
    } catch (_) { /* ignora linha corrompida */ }
  }
  return out;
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

const SESSION_TITLE_STAMP_RE = /^(\d{4}-\d{2}-\d{2})[ _](\d{2}):?(\d{2})\s*(?:-|\u2013|\u2014|\|)\s*/;
const SESSION_FILENAME_STAMP_RE = /^(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})__/;

function sessionTitlePrefix(d: Date = new Date()) {
  const dt = d instanceof Date && !isNaN(d.getTime()) ? d : new Date();
  try {
    const s = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(dt);
    const m = s.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]} - `;
  } catch (_) { /* usa UTC abaixo */ }
  const p = (n: number) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())} ${p(dt.getUTCHours())}:${p(dt.getUTCMinutes())} - `;
}

function sessionPrefixFromTitle(v: unknown) {
  const m = String(v == null ? '' : v).match(SESSION_TITLE_STAMP_RE);
  return m ? `${m[1]} ${m[2]}:${m[3]} - ` : '';
}

function sessionPrefixFromFilename(name: unknown) {
  const m = String(name == null ? '' : name).match(SESSION_FILENAME_STAMP_RE);
  if (!m) return '';
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])));
  if (isNaN(dt.getTime())) return '';
  return sessionTitlePrefix(dt);
}

function stripSessionDatePrefix(v: unknown) {
  return String(v == null ? '' : v).replace(SESSION_TITLE_STAMP_RE, '');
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

function sessionBaseTitle(v: unknown) {
  return cleanSessionTitle(stripSessionDatePrefix(v), 60);
}

function ensureSessionTitleStamp(v: unknown, fallbackPrefix = '') {
  const raw = String(v == null ? '' : v);
  const pref = sessionPrefixFromTitle(raw) || sessionPrefixFromTitle(fallbackPrefix) || sessionTitlePrefix(new Date());
  const base = sessionBaseTitle(raw);
  if (!base) return '';
  const full = `${pref}${base}`;
  return full.length > 80 ? `${full.slice(0, 77).trimEnd()}...` : full;
}

function normSessionTitle(v: unknown) {
  return String(stripSessionDatePrefix(v))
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
  return `${prefix}__${slugifyTitle(stripSessionDatePrefix(title))}${subIndex > 0 ? `-sub${subIndex}` : ''}.jsonl`;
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
    project_id: String(ap.project_id || ''),
    project_name: String(ap.project_name || ''),
    project_drive_folder_id: String(ap.project_drive_folder_id || ''),
    source: String(ap.source || ''),
    base44_app_id: String(ap.base44_app_id || ''),
    base44_app_name: String(ap.base44_app_name || ''),
    mcp_server_id: String(ap.mcp_server_id || ''),
    mcp_server_name: String(ap.mcp_server_name || ''),
  };
}

async function listSessions(access: DriveAccess, sessionsFolderId: string) {
  const fields = 'files(id,name,modifiedTime,size,description,appProperties)';
  const q1 = encodeURIComponent(`'${sessionsFolderId}' in parents and trashed = false`);
  const url1 = `https://www.googleapis.com/drive/v3/files?q=${q1}&orderBy=modifiedTime%20desc&pageSize=100&fields=${fields}`;
  // Busca tambem na conta inteira por arquivos no padrao de sessao para
  // recuperar sessoes antigas gravadas em pastas "sessoes" duplicadas.
  const q2 = encodeURIComponent("trashed = false and name contains '.jsonl'");
  const url2 = `https://www.googleapis.com/drive/v3/files?q=${q2}&orderBy=modifiedTime%20desc&pageSize=100&fields=${fields}`;
  const [r1, r2] = await Promise.all([driveFetch(access, url1), driveFetch(access, url2)]);
  const byName = new Map<string, { item: any; fromCurrent: boolean }>();
  const add = (f: any, fromCurrent: boolean) => {
    const name = String((f && f.name) || '');
    if (!f || !f.id || !name.toLowerCase().endsWith('.jsonl')) return;
    if (!fromCurrent && !SESSION_NAME_RE.test(name)) return;
    const mapped = mapSessionFile(f);
    const key = name.toLowerCase();
    const prev = byName.get(key);
    if (!prev) {
      byName.set(key, { item: mapped, fromCurrent });
      return;
    }
    const newer = String(mapped.updated_at || '') > String(prev.item.updated_at || '');
    const sameTime = String(mapped.updated_at || '') === String(prev.item.updated_at || '');
    if (newer || (sameTime && fromCurrent && !prev.fromCurrent)) {
      byName.set(key, { item: mapped, fromCurrent });
    }
  };
  if (r1.ok) {
    const j1 = await r1.json().catch(() => ({}));
    for (const f of (j1.files || [])) add(f, true);
  }
  if (r2.ok) {
    const j2 = await r2.json().catch(() => ({}));
    for (const f of (j2.files || [])) add(f, false);
  }
  return Array.from(byName.values())
    .map((x) => x.item)
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))
    .slice(0, 60);
}

async function listProjects(access: DriveAccess, projectsFolderId: string) {
  const q = encodeURIComponent(`'${projectsFolderId}' in parents and trashed = false`);
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=30&fields=files(id,name,mimeType,modifiedTime)`;
  const r = await driveFetch(access, url);
  if (!r.ok) return [];
  const j = await r.json();
  return (j.files || []).map((f: any) => ({
    id: f.id,
    name: String(f.name || 'Projeto'),
    is_folder: f.mimeType === 'application/vnd.google-apps.folder',
    updated_at: f.modifiedTime || '',
  }));
}

/* ============================ Base44 import ============================ */

type Base44Ctx = {
  deviceId: string;
  cid: string;
  config: any;
  drv: DriveAccess;
  folderId: string;
  server: any;
};

function normTxt(v: unknown): string {
  return String(v == null ? '' : v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeProjectName(raw: unknown): string {
  let s = String(raw == null ? '' : raw)
    .replace(/[\u0000-\u001f]/g, ' ')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length > 60) s = s.slice(0, 60).trim();
  return s || 'Projeto Base44';
}

function truncBytes(v: unknown, maxBytes: number): string {
  const s = String(v == null ? '' : v);
  const enc = new TextEncoder();
  if (enc.encode(s).length <= maxBytes) return s;
  let out = '';
  for (const ch of s) {
    if (enc.encode(out + ch).length > maxBytes) break;
    out += ch;
  }
  return out;
}

function mcpText(res: any): string {
  return (res?.content || [])
    .filter((c: any) => c && c.type === 'text')
    .map((c: any) => String(c.text || ''))
    .join('\n');
}

function parseMcpStructured(res: any): any {
  if (res && res.structuredContent && typeof res.structuredContent === 'object') return res.structuredContent;
  const txt = mcpText(res);
  if (!txt) return null;
  const tryParse = (s: string) => {
    try { return JSON.parse(s); } catch (_) { return null; }
  };
  const direct = tryParse(txt.trim());
  if (direct && typeof direct === 'object') return direct;
  const marker = 'Dados estruturados:';
  const idx = txt.indexOf(marker);
  if (idx >= 0) {
    const p = tryParse(txt.slice(idx + marker.length).trim());
    if (p && typeof p === 'object') return p;
  }
  const start = txt.indexOf('{');
  const end = txt.lastIndexOf('}');
  if (start >= 0 && end > start) {
    const p = tryParse(txt.slice(start, end + 1));
    if (p && typeof p === 'object') return p;
  }
  return null;
}

async function base44Exec(ctx: Base44Ctx, tool: string, args: Record<string, unknown>, timeoutMs = 45000) {
  const res = await executeTool({
    deviceId: ctx.deviceId,
    cid: ctx.cid,
    config: ctx.config,
    drv: ctx.drv,
    folderId: ctx.folderId,
    server: ctx.server,
    toolName: tool,
    args,
    timeoutMs,
    approve: true,
    saveImages: false,
    audit: false,
    via: 'import_base44',
    maxTextChars: 200000,
    maxStructuredChars: 600000,
  });
  if (res.isError) {
    const msg = mcpText(res).slice(0, 400) || `falha em ${tool}`;
    throw new Error(msg);
  }
  return res;
}

async function base44ListTree(ctx: Base44Ctx, appId: string) {
  const dirs: string[] = [];
  const files: Record<string, number> = {};
  const seen = new Set<string>(['']);
  const queue: string[] = [''];
  const parseDir = (txt: string) => {
    const subDirs: string[] = [];
    for (const rawLine of txt.split(/\r?\n/)) {
      const ln = rawLine.trim();
      if (!ln) continue;
      if (ln.startsWith('[') || ln.startsWith('Dados estruturados') || ln.startsWith('Resultado')) continue;
      if (ln.endsWith('/')) {
        const d = ln.replace(/\/+$/, '');
        if (d && !seen.has(d)) { seen.add(d); subDirs.push(d); }
        continue;
      }
      const m = /^(.*?)\s+\((\d+)\s+bytes\)\s*$/i.exec(ln);
      if (m) {
        const p = m[1].trim();
        if (p) files[p] = Number(m[2]) || 0;
      }
    }
    return subDirs;
  };
  while (queue.length) {
    const batch = queue.splice(0, 3);
    const results = await Promise.all(batch.map(async (dir) => {
      try {
        const res = await base44Exec(ctx, 'list_directory', { appId, path: dir || null, recursive: false }, 30000);
        return { dir, txt: mcpText(res) };
      } catch (e) {
        return { dir, txt: '', err: e instanceof Error ? e.message : String(e) };
      }
    }));
    for (const r of results) {
      const subs = parseDir(r.txt);
      for (const d of subs) {
        if (!dirs.includes(d)) dirs.push(d);
        queue.push(d);
      }
    }
  }
  return { dirs, files };
}

function parseReadFileText(txt: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /^# (.+?) \(lines (\d+)-(\d+) of (\d+)\)\s*$/gm;
  const matches: Array<{ path: string; start: number; headerEnd: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(txt))) {
    matches.push({ path: m[1].trim(), start: m.index, headerEnd: re.lastIndex });
  }
  for (let i = 0; i < matches.length; i++) {
    const cur = matches[i];
    const end = i + 1 < matches.length ? matches[i + 1].start : txt.length;
    out[cur.path] = txt.slice(cur.headerEnd, end).replace(/^\r?\n/, '').replace(/\r?\n$/, '');
  }
  return out;
}

async function base44ReadBatch(ctx: Base44Ctx, appId: string, entries: Array<{ path: string; size: number }>) {
  const files: Record<string, string> = {};
  const failed: Array<{ path: string; error: string }> = [];
  const chunks: Array<Array<{ path: string; size: number }>> = [];
  let cur: Array<{ path: string; size: number }> = [];
  let curBytes = 0;
  for (const e of entries) {
    const est = Math.max(0, Number(e.size || 0));
    if (cur.length && (cur.length >= 45 || curBytes + est > 120000)) {
      chunks.push(cur); cur = []; curBytes = 0;
    }
    cur.push(e); curBytes += est;
  }
  if (cur.length) chunks.push(cur);
  const readChunk = async (chunk: Array<{ path: string; size: number }>) => {
    const paths = chunk.map((c) => c.path);
    try {
      const res = await base44Exec(ctx, 'read_file', { appId, paths }, 60000);
      const sc = parseMcpStructured(res);
      const arr = Array.isArray(sc?.files) ? sc.files : (Array.isArray(sc) ? sc : null);
      if (arr) {
        for (const f of arr) {
          const p = String(f?.path || '');
          if (!p) continue;
          let c = f?.content;
          if (c === undefined || c === null) c = '';
          if (typeof c !== 'string') c = JSON.stringify(c);
          files[p] = c;
        }
      }
      const missing = paths.filter((p) => !(p in files));
      if (missing.length) {
        const parsed = parseReadFileText(mcpText(res));
        for (const p of missing) if (parsed[p] !== undefined) files[p] = parsed[p];
      }
      for (const p of paths.filter((x) => !(x in files))) {
        failed.push({ path: p, error: 'nao retornado pelo read_file' });
      }
    } catch (e) {
      if (paths.length > 1) {
        const mid = Math.ceil(paths.length / 2);
        await readChunk(chunk.slice(0, mid));
        await readChunk(chunk.slice(mid));
      } else {
        failed.push({ path: paths[0], error: e instanceof Error ? e.message : String(e) });
      }
    }
  };
  for (let i = 0; i < chunks.length; i += 3) {
    await Promise.all(chunks.slice(i, i + 3).map(readChunk));
  }
  return { files, failed };
}

function mimeForPath(p: string): string {
  const ext = (String(p || '').split('.').pop() || '').toLowerCase();
  const map: Record<string, string> = {
    js: 'application/javascript', jsx: 'application/javascript',
    json: 'application/json', md: 'text/markdown', txt: 'text/plain',
    css: 'text/css', html: 'text/html', htm: 'text/html', svg: 'image/svg+xml',
    csv: 'text/csv', yml: 'text/yaml', yaml: 'text/yaml', xml: 'application/xml',
  };
  return map[ext] || 'text/plain';
}

async function listFolderChildren(access: DriveAccess, folderId: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  let pageToken = '';
  for (let i = 0; i < 5; i++) {
    const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&pageSize=1000&fields=nextPageToken,files(id,name)` +
      (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '');
    const r = await driveFetch(access, url);
    if (!r.ok) break;
    const j = await r.json().catch(() => null);
    for (const f of j?.files || []) {
      if (f?.name && f?.id) map.set(String(f.name), String(f.id));
    }
    pageToken = String(j?.nextPageToken || '');
    if (!pageToken) break;
  }
  return map;
}

async function driveWriteTextFast(
  access: DriveAccess,
  folderId: string,
  filename: string,
  content: string,
  mime: string,
  existing: Map<string, string>,
): Promise<boolean> {
  const existingId = existing.get(filename);
  if (existingId) {
    const r = await driveFetch(access, `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=media&fields=id,name`, {
      method: 'PATCH',
      headers: { 'Content-Type': `${mime}; charset=utf-8` },
      body: content,
    });
    return r.ok;
  }
  const boundary = 'canalqb_b44_7f9a2c';
  const meta = JSON.stringify({ name: filename, parents: [folderId], mimeType: mime });
  const multipart =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
    `--${boundary}\r\nContent-Type: ${mime}; charset=UTF-8\r\n\r\n${content}\r\n` +
    `--${boundary}--`;
  const r = await driveFetch(access, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: multipart,
  });
  if (!r.ok) return false;
  const j = await r.json().catch(() => null);
  if (j?.id) existing.set(filename, String(j.id));
  return true;
}

async function writeBase44TreeToDrive(access: DriveAccess, baseFolderId: string, filesMap: Record<string, string>) {
  const folderCache = new Map<string, string>();
  folderCache.set('', baseFolderId);
  const groups = new Map<string, Array<{ name: string; content: string }>>();
  for (const [rawPath, content] of Object.entries(filesMap)) {
    const rel = String(rawPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!rel || rel.includes('..')) continue;
    const idx = rel.lastIndexOf('/');
    const dir = idx >= 0 ? rel.slice(0, idx) : '';
    const name = idx >= 0 ? rel.slice(idx + 1) : rel;
    if (!name) continue;
    if (!groups.has(dir)) groups.set(dir, []);
    groups.get(dir)!.push({ name, content: String(content ?? '') });
  }
  const errors: string[] = [];
  const folderPromises = new Map<string, Promise<string>>();
  const ensureDir = (key: string): Promise<string> => {
    const hit = folderPromises.get(key);
    if (hit) return hit;
    const idx = key.lastIndexOf('/');
    const parentKey = idx >= 0 ? key.slice(0, idx) : '';
    const seg = idx >= 0 ? key.slice(idx + 1) : key;
    const p = (async () => {
      const parentId = parentKey ? await ensureDir(parentKey) : baseFolderId;
      if (!parentId) return '';
      const id = (await ensureSubfolder(access, parentId, seg)) || '';
      if (id) folderCache.set(key, id);
      return id;
    })();
    folderPromises.set(key, p);
    return p;
  };
  const dirKeys = Array.from(groups.keys()).filter(Boolean).sort((a, b) => a.split('/').length - b.split('/').length);
  await Promise.all(dirKeys.map(ensureDir));
  const existingByDir = new Map<string, Map<string, string>>();
  await Promise.all(dirKeys.map(async (dir) => {
    const id = folderCache.get(dir) || '';
    if (id) existingByDir.set(dir, await listFolderChildren(access, id));
  }));
  const tasks: Array<{ dir: string; name: string; content: string }> = [];
  for (const [dir, items] of groups) {
    for (const it of items) tasks.push({ dir, name: it.name, content: it.content });
  }
  let written = 0;
  let cursor = 0;
  const worker = async () => {
    while (cursor < tasks.length) {
      const t = tasks[cursor++];
      const folderId = t.dir ? (folderCache.get(t.dir) || '') : baseFolderId;
      if (!folderId) {
        if (errors.length < 20) errors.push(`pasta ${t.dir}`);
        continue;
      }
      const existing = existingByDir.get(t.dir) || new Map<string, string>();
      const ok = await driveWriteTextFast(access, folderId, t.name, t.content, mimeForPath(t.name), existing);
      if (ok) written++;
      else if (errors.length < 20) errors.push(`arquivo ${t.dir ? t.dir + '/' : ''}${t.name}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, Math.max(1, tasks.length)) }, worker));
  return { written, errors };
}

async function listLibrary(access: DriveAccess, libFolderId: string) {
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
    const r = await driveFetch(access, url);
    if (!r.ok) return [];
    const j = await r.json();
    return mapFiles(j.files || []);
  };
  const out = await listFolder(libFolderId);
  // Inclui arquivos de subpastas diretas (ex.: biblioteca/imagens)
  const fq = encodeURIComponent(`'${libFolderId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
  const fr = await driveFetch(access, `https://www.googleapis.com/drive/v3/files?q=${fq}&pageSize=20&fields=files(id,name)`);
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
async function libraryFileAllowed(access: DriveAccess, fileId: string, libFolderId: string) {
  const direct = await fileInFolder(access, fileId, libFolderId);
  if (direct) return direct;
  const fid = String(fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,}$/.test(fid) || /^tk_/.test(fid)) return null;
  const r = await driveFetch(access, `https://www.googleapis.com/drive/v3/files/${fid}?fields=id,name,parents,trashed,description,appProperties,mimeType,size,webViewLink`);
  if (!r.ok) return null;
  const f = await r.json().catch(() => null);
  if (!f || f.trashed) return null;
  const parents: string[] = Array.isArray(f.parents) ? f.parents : [];
  for (const pid of parents) {
    const pr = await driveFetch(access, `https://www.googleapis.com/drive/v3/files/${pid}?fields=id,parents,trashed`);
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
  access: DriveAccess,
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

  const r = await driveFetch(access, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,size,webViewLink', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: full });
  if (!r.ok) return null;
  return await r.json();
}

async function findLibraryFileByName(access: DriveAccess, parentId: string, filename: string) {
  const safe = String(filename || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const q = encodeURIComponent(`'${parentId}' in parents and name = '${safe}' and trashed = false`);
  const r = await driveFetch(access, `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&pageSize=5&orderBy=modifiedTime%20desc`);
  if (!r.ok) return null;
  const j = await r.json().catch(() => null);
  const f = j && Array.isArray(j.files) ? j.files[0] : null;
  return f && f.id ? f : null;
}

async function updateLibraryFile(
  access: DriveAccess,
  fileId: string,
  content: string,
  mimeType = 'text/plain',
  isBase64 = false,
) {
  const enc = new TextEncoder();
  const payload = isBase64 ? b64ToBytes(content) : enc.encode(content);
  const r = await driveFetch(access, `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,mimeType,modifiedTime,size,webViewLink`, {
    method: 'PATCH',
    headers: { 'Content-Type': mimeType || 'application/octet-stream' },
    body: payload,
  });
  if (!r.ok) return null;
  return await r.json();
}

async function initResumableLibraryUpload(
  access: DriveAccess,
  parentId: string,
  filename: string,
  mimeType: string,
  size: number,
  origin: string,
  existingId = '',
) {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': mimeType || 'application/octet-stream',
  };
  if (Number.isFinite(size) && size >= 0) {
    headers['X-Upload-Content-Length'] = String(Math.floor(size));
  }
  if (origin && (origin.startsWith('https://') || origin.startsWith('http://'))) {
    headers['Origin'] = origin;
  }
  const target = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingId)}?uploadType=resumable&fields=id,name,mimeType,modifiedTime,size,webViewLink`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,modifiedTime,size,webViewLink';
  const metaBody = existingId
    ? { name: filename, mimeType: mimeType || 'application/octet-stream' }
    : { name: filename, parents: [parentId], mimeType: mimeType || 'application/octet-stream' };
  const r = await driveFetch(access, target, {
    method: existingId ? 'PATCH' : 'POST',
    headers,
    body: JSON.stringify(metaBody),
  });
  if (!r.ok) {
    const errTxt = await r.text().catch(() => '');
    return { ok: false as const, error: `Google Drive HTTP ${r.status}: ${errTxt.slice(0, 140)}` };
  }
  const uploadUrl = r.headers.get('location') || '';
  if (!uploadUrl) return { ok: false as const, error: 'Google Drive nao retornou URL de upload' };
  return { ok: true as const, upload_url: uploadUrl };
}

async function readTextFile(access: DriveAccess, fileId: string) {
  const r = await driveFetch(access, `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`);
  if (!r.ok) return null;
  return await r.text();
}

async function createTextFile(access: DriveAccess, parentId: string, filename: string, content: string, mime = 'application/x-ndjson', description = '', appProperties: Record<string, string> = {}) {
  const boundary = 'canalqb_sess_9a4e1b';
  const metaObj: Record<string, any> = { name: filename, parents: [parentId], mimeType: mime };
  const desc = String(description || '').trim();
  if (desc) metaObj.description = desc.slice(0, 1000);
  const props: Record<string, string> = {};
  for (const k of Object.keys(appProperties || {})) {
    const v = appProperties[k];
    if (v !== undefined && v !== null && String(v) !== '') props[k] = String(v);
  }
  if (Object.keys(props).length) metaObj.appProperties = props;
  const meta = JSON.stringify(metaObj);
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
    `--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n${content}\r\n` +
    `--${boundary}--`;
  const r = await driveFetch(access, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,description,appProperties', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body });
  if (!r.ok) return null;
  return await r.json();
}

async function patchTextFile(access: DriveAccess, fileId: string, content: string) {
  const r = await driveFetch(access, `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media&fields=id,name,modifiedTime`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: content });
  if (!r.ok) return null;
  return await r.json();
}

async function patchJsonFile(access: DriveAccess, fileId: string, content: string) {
  const r = await driveFetch(access, `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media&fields=id,name,modifiedTime`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: content });
  if (!r.ok) return null;
  return await r.json();
}

async function fileInFolder(access: DriveAccess, fileId: string, folderId: string) {
  const fid = String(fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,}$/.test(fid) || /^tk_/.test(fid)) return null;
  const r = await driveFetch(access, `https://www.googleapis.com/drive/v3/files/${fid}?fields=id,name,parents,trashed,description,appProperties,mimeType,size,webViewLink`);
  if (!r.ok) return null;
  const f = await r.json().catch(() => null);
  if (!f || f.trashed) return null;
  const parents: string[] = Array.isArray(f.parents) ? f.parents : [];
  if (!parents.includes(folderId)) return null;
  return f;
}

/** Aceita arquivo da pasta de sessoes ou sessao em pasta duplicada (nome no padrao). */
async function sessionFileAllowed(access: DriveAccess, fileId: string, sessionsFolderId: string) {
  const inFolder = await fileInFolder(access, fileId, sessionsFolderId);
  if (inFolder) return inFolder;
  const fid = String(fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,}$/.test(fid) || /^tk_/.test(fid)) return null;
  const r = await driveFetch(access, `https://www.googleapis.com/drive/v3/files/${fid}?fields=id,name,trashed,description,appProperties`);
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

async function listTickets(access: DriveAccess, ticketsFolderId: string) {
  const q = encodeURIComponent(`'${ticketsFolderId}' in parents and trashed = false`);
  const url = `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime%20desc&pageSize=50&fields=files(id,name,mimeType,modifiedTime)`;
  const r = await driveFetch(access, url);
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

function jret(body: any, status = 200) {
  return { __http: status, body };
}

async function runBase44Import(deviceId: string, cid: string, drv: DriveAccess, st: any, body: Record<string, any>): Promise<{ __http: number; body: any }> {

  const t0 = Date.now();
  const loaded = await loadMcpConfig(deviceId, cid);
  if (!loaded.ok) return jret({ ok: false, error: loaded.error || 'falha ao carregar configuracao MCP' }, 400);
  const server = loaded.config?.servers?.['base44'];
  if (!server) {
    return jret({ ok: false, error: 'Servidor MCP Base44 nao configurado. Conecte o Base44 em Configuracoes > MCP.', code: 'base44_not_configured' }, 400);
  }
  if (server.ativo === false) {
    return jret({ ok: false, error: 'Servidor MCP Base44 esta pausado. Ative em Configuracoes > MCP.', code: 'base44_paused' }, 400);
  }
  if (server.status === 'autorizar' || server.status === 'novo') {
    return jret({ ok: false, error: 'Conecte e autorize o Base44 em Configuracoes > MCP antes de importar.', code: 'base44_not_connected' }, 400);
  }
  const needTools = ['list_user_apps', 'get_app_status', 'get_app_preview_url', 'list_branches', 'list_entity_schemas', 'list_directory', 'read_file'];
  let toolsChanged = false;
  for (const tn of needTools) {
    const tool = server.ferramentas?.[tn];
    if (tool && (tool.habilitada !== true || tool.exigeAprovacao !== false)) {
      tool.habilitada = true;
      tool.exigeAprovacao = false;
      toolsChanged = true;
    }
  }
  if (toolsChanged) {
    try { await saveMcpConfig(loaded.drv, loaded.folderId, loaded.config); } catch (_) { /* segue com a config em memoria */ }
  }
  const ctx: Base44Ctx = {
    deviceId,
    cid,
    config: loaded.config,
    drv: loaded.drv || drv,
    folderId: loaded.folderId,
    server,
  };

  let apps: Array<{ id: string; name: string }> = [];
  try {
    const res = await base44Exec(ctx, 'list_user_apps', {}, 30000);
    const sc = parseMcpStructured(res);
    const arr = Array.isArray(sc?.apps) ? sc.apps : [];
    apps = arr
      .map((a: any) => ({ id: String(a?.id || '').trim(), name: String(a?.name || '').trim() }))
      .filter((a: any) => a.id);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return jret({ ok: false, error: `falha ao listar apps do Base44: ${msg}` }, 502);
  }
  if (!apps.length) {
    return jret({ ok: false, error: 'Nenhum app encontrado na conta Base44 conectada.', code: 'base44_no_apps' }, 404);
  }

  const wantId = String(body.app_id || '').trim();
  const wantName = String(body.app_name || body.app || '').trim();
  const reqText = String(body.request_text || '').trim();
  let app: { id: string; name: string } | null = null;
  if (wantId) {
    app = apps.find((a) => a.id === wantId) || null;
    if (!app) return jret({ ok: false, error: `app_id nao encontrado no Base44: ${wantId}`, code: 'base44_app_not_found' }, 404);
  }
  if (!app && wantName) {
    const nw = normTxt(wantName);
    app = apps.find((a) => normTxt(a.name) === nw) ||
      apps.find((a) => normTxt(a.name).includes(nw) || nw.includes(normTxt(a.name))) || null;
  }
  if (!app && reqText) {
    const nr = normTxt(reqText);
    const matches = apps.filter((a) => {
      const n = normTxt(a.name);
      return n && nr.includes(n);
    });
    if (matches.length) {
      matches.sort((a, b) => b.name.length - a.name.length);
      app = matches[0];
    }
  }
  if (!app && apps.length === 1) app = apps[0];
  if (!app) {
    return jret({
      ok: false,
      error: 'escolher_app',
      code: 'escolher_app',
      apps: apps.map((a) => ({ id: a.id, name: a.name })),
      message: 'Ha mais de um app no Base44. Informe o nome ou o app_id para importar: ' + apps.map((a) => a.name).join(', '),
    });
  }
  const appId = app.id;
  const appName = app.name || app.id;

  const safeExec = async (tool: string, args: Record<string, unknown>, timeoutMs = 30000) => {
    try { return await base44Exec(ctx, tool, args, timeoutMs); } catch (_) { return null; }
  };
  const tMeta0 = Date.now();
  const metaPromises = Promise.all([
    safeExec('get_app_status', { appId }, 30000),
    safeExec('get_app_preview_url', { appId }, 35000),
    safeExec('list_branches', { appId }, 30000),
    safeExec('list_entity_schemas', { appId }, 45000),
  ]);

  let tree: { dirs: string[]; files: Record<string, number> };
  try {
    tree = await base44ListTree(ctx, appId);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return jret({ ok: false, error: `falha ao listar arquivos do app no Base44: ${msg}` }, 502);
  }
  const tTree = Date.now();
  const entries = Object.entries(tree.files).map(([path, size]) => ({ path, size: Number(size || 0) }));
  if (!entries.length) {
    return jret({ ok: false, error: 'O app do Base44 nao retornou arquivos para importar.', code: 'base44_empty_app' }, 404);
  }
  const readResult = await base44ReadBatch(ctx, appId, entries);
  const tRead = Date.now();
  const [statusRes, previewRes, branchesRes, entitiesRes] = await metaPromises;
  const tMeta = Date.now();

  const statusSc = statusRes ? parseMcpStructured(statusRes) : null;
  const statusObj = statusSc && typeof statusSc === 'object' ? statusSc : {};
  const appStatus = String(statusObj.status || '');
  const appVersion = String(statusObj.version || '');
  const previewSc = previewRes ? parseMcpStructured(previewRes) : null;
  const previewObj = previewSc && typeof previewSc === 'object' ? previewSc : {};
  const previewUrlRaw = String(previewObj.previewUrl || previewObj.preview_url || '');
  const previewUrl = previewUrlRaw.split('?')[0];
  const previewHasToken = /[?&]_preview_token=/i.test(previewUrlRaw);
  const appLinks = previewObj.app && typeof previewObj.app === 'object' ? previewObj.app : {};
  const dashboardUrl = String(appLinks.dashboardUrl || '');
  const liveUrl = String(appLinks.liveUrl || '');
  const branchesSc = branchesRes ? parseMcpStructured(branchesRes) : null;
  const branches = Array.isArray(branchesSc?.branches) ? branchesSc.branches : [];
  const branchName = String(branches.find((b: any) => b && b.status === 'active')?.name || branches[0]?.name || 'main');
  const entitiesSc = entitiesRes ? parseMcpStructured(entitiesRes) : null;
  const schemas = Array.isArray(entitiesSc?.schemas) ? entitiesSc.schemas : [];

  const nowIso = new Date().toISOString();
  const projectName = sanitizeProjectName(body.project_name || appName);
  const filesMap = readResult.files;
  const allPaths = Object.keys(tree.files).sort();
  const readPaths = Object.keys(filesMap).sort();
  const enc = new TextEncoder();
  let readBytes = 0;
  for (const p of readPaths) readBytes += enc.encode(String(filesMap[p] || '')).length;
  const totalBytes = entries.reduce((acc, e) => acc + e.size, 0);

  let pkg: any = null;
  try { pkg = JSON.parse(filesMap['package.json'] || 'null'); } catch (_) { pkg = null; }
  const depNames = Array.from(new Set([
    ...Object.keys(pkg?.dependencies || {}),
    ...Object.keys(pkg?.devDependencies || {}),
  ]));
  const stack = depNames.filter((x) => /react|vite|tanstack|tailwind|base44|typescript|zod|radix|lucide|cloudflare|wrangler|hono|axios|supabase/i.test(x)).slice(0, 25);
  const routes = allPaths.filter((p) => /^src\/routes\/.*\.(jsx?|tsx?)$/i.test(p));
  const serverModules = allPaths.filter((p) => /^src\/(server\.js|lib\/.*\.server\.(js|ts)|routes\/api\/.*)$/i.test(p));
  const components = allPaths.filter((p) => /^src\/components\/.*\.(jsx?|tsx?)$/i.test(p));
  const uiComponents = components.filter((p) => p.startsWith('src/components/ui/'));
  const entityNames = schemas.map((s: any) => String(s?.entity_name || s?.name || '')).filter(Boolean);
  const entityFallback = allPaths
    .filter((p) => /^base44\/entities\/.*\.jsonc$/i.test(p))
    .map((p) => p.split('/').pop()!.replace(/\.jsonc$/i, ''));
  const entityList = entityNames.length ? entityNames : entityFallback;

  const readmeContent = String(filesMap['README.md'] || filesMap['readme.md'] || `# ${projectName}\n\nProjeto importado do Base44 (app ${appName}, id ${appId}) em ${nowIso}.\n`);
  const releaseMd = `# Releases — ${projectName}\n\n- ${nowIso.slice(0, 10)}: Projeto importado do Base44 (app ${appName}, id ${appId}); ${readPaths.length} arquivo(s) lidos (${readBytes} bytes).\n`;

  const instrucoesMd = [
    `# Instrucoes do projeto ${projectName}`,
    '',
    `Projeto importado automaticamente do Base44 (app ${appName}, id ${appId}) em ${nowIso}.`,
    '',
    '## Arquivos do projeto no Google Drive',
    '- `project.json` — metadados do projeto e do app Base44.',
    '- `readme.md` — README original do app.',
    '- `release.md` — registro de importacao/releases.',
    '- `instrucoes.md` — estas instrucoes.',
    '- `conhecimento/base44_resumo.md` — resumo executivo (stack, entidades, rotas, modulos).',
    '- `conhecimento/base44_estrutura.md` — arvore completa de pastas e arquivos.',
    '- `conhecimento/base44_entidades.json` — schemas das entidades do Base44.',
    '- `conhecimento/base44_codigo.json` — todos os arquivos do app em JSON `{path: content}`.',
    '- `conhecimento/base44/<caminho original>` — arquivos individuais do app.',
    '',
    '## Como usar',
    '- Use `base44_resumo.md`, `base44_entidades.json` e `base44_estrutura.md` como evidencia primaria.',
    '- Para detalhes de implementacao, consulte `base44_codigo.json` ou o arquivo individual correspondente.',
    '- Nunca invente arquivos, rotas, entidades ou campos que nao existam no projeto importado.',
    '- Ao propor alteracoes, cite o caminho original do arquivo (ex.: `src/routes/_authed/agenda.jsx`).',
    '- Responda em pt-BR, de forma direta e humana.',
    '',
  ].join('\n');

  const projectJson = {
    name: projectName,
    source: 'base44',
    base44: {
      app_id: appId,
      app_name: appName,
      status: appStatus,
      version: appVersion,
      branch: branchName,
      preview_url: previewUrl,
      preview_has_token: previewHasToken,
      dashboard_url: dashboardUrl,
      live_url: liveUrl,
      imported_at: nowIso,
      files_count: readPaths.length,
      total_bytes: totalBytes,
    },
    contexto_tokens: 32000,
    trechos_por_pergunta: 6,
    mensagens_de_historico: 12,
    provedor: 'base44',
    updated_at: nowIso,
  };

  const resumoLines: string[] = [
    '# Resumo do projeto importado do Base44',
    '',
    `- **App:** ${appName} (\`${appId}\`)`,
    `- **Status no Base44:** ${appStatus || 'nao informado'}${appStatus === 'error' ? ' (build com erro no Base44; o codigo-fonte foi importado normalmente)' : ''}`,
    `- **Branch:** ${branchName}${appVersion ? ` · **Versao:** ${appVersion}` : ''}`,
  ];
  if (previewUrl) resumoLines.push(`- **Preview:** ${previewUrl}`);
  if (dashboardUrl) resumoLines.push(`- **Dashboard:** ${dashboardUrl}`);
  if (liveUrl) resumoLines.push(`- **URL publicada:** ${liveUrl}`);
  resumoLines.push(`- **Importado em:** ${nowIso}`);
  resumoLines.push(`- **Arquivos:** ${allPaths.length} encontrados, ${readPaths.length} lidos (${readBytes} bytes); falhas: ${readResult.failed.length}`);
  resumoLines.push('');
  if (stack.length) resumoLines.push('## Stack detectada', '', stack.map((s) => `- ${s}`).join('\n'), '');
  resumoLines.push(`## Entidades (${entityList.length})`, '');
  if (schemas.length) {
    for (const s of schemas.slice(0, 40)) {
      const n = String(s?.entity_name || s?.name || '');
      const props = (s?.entity_schema && s.entity_schema.properties) || s?.properties || {};
      const fields = Object.keys(props).slice(0, 30).join(', ');
      resumoLines.push(`- **${n}**: ${fields}`);
    }
  } else if (entityList.length) {
    resumoLines.push(entityList.map((n) => `- ${n}`).join('\n'));
  } else {
    resumoLines.push('(nenhuma entidade informada)');
  }
  resumoLines.push('');
  resumoLines.push(`## Rotas (${routes.length})`, '');
  resumoLines.push(routes.length ? routes.slice(0, 60).map((r) => `- \`${r}\``).join('\n') : '(nenhuma rota encontrada)');
  resumoLines.push('');
  resumoLines.push(`## Modulos de servidor / API (${serverModules.length})`, '');
  resumoLines.push(serverModules.length ? serverModules.slice(0, 60).map((r) => `- \`${r}\``).join('\n') : '(nenhum modulo de servidor encontrado)');
  resumoLines.push('');
  resumoLines.push(`## Componentes (${components.length}; UI ${uiComponents.length})`, '');
  resumoLines.push('## Onde esta o codigo no Drive', '');
  resumoLines.push('- `conhecimento/base44_codigo.json` — todos os arquivos em JSON `{path: content}`');
  resumoLines.push('- `conhecimento/base44/<caminho original>` — arquivos individuais');
  resumoLines.push('- `conhecimento/base44_estrutura.md` — arvore completa');
  resumoLines.push('- `conhecimento/base44_entidades.json` — schemas das entidades');
  resumoLines.push('- `conhecimento/base44_readme.md` — README original');
  resumoLines.push('');
  let resumoMd = resumoLines.join('\n');
  if (resumoMd.length > 9000) resumoMd = resumoMd.slice(0, 9000).trimEnd() + '\n';

  const dirGroups = new Map<string, string[]>();
  for (const p of allPaths) {
    const idx = p.lastIndexOf('/');
    const d = idx >= 0 ? p.slice(0, idx) : '(raiz)';
    if (!dirGroups.has(d)) dirGroups.set(d, []);
    dirGroups.get(d)!.push(`- ${p} (${Number(tree.files[p] || 0)} bytes)`);
  }
  const estruturaLines: string[] = [
    `# Estrutura do projeto Base44 — ${appName} (${appId})`,
    '',
    `Diretorios: ${tree.dirs.length} · Arquivos: ${allPaths.length} · Total: ${totalBytes} bytes`,
    '',
  ];
  const rootItems = dirGroups.get('(raiz)') || [];
  if (rootItems.length) estruturaLines.push('## (raiz)', ...rootItems, '');
  for (const d of tree.dirs) {
    estruturaLines.push(`## ${d}/`);
    const items = dirGroups.get(d) || [];
    if (items.length) estruturaLines.push(...items);
    else estruturaLines.push('(sem arquivos na raiz desta pasta)');
    estruturaLines.push('');
  }
  const estruturaMd = estruturaLines.join('\n');

  const manifest = {
    app_id: appId,
    app_name: appName,
    imported_at: nowIso,
    dirs: tree.dirs,
    total_bytes: totalBytes,
    files: allPaths.map((p) => ({ path: p, bytes: Number(tree.files[p] || 0), read: p in filesMap })),
    failed: readResult.failed,
  };

  const projFolder = await ensureSubfolder(drv, st.folder_id, 'projetos');
  if (!projFolder) return jret({ ok: false, error: 'falha ao acessar CanalQb_AI/projetos' }, 502);
  const folderId = await ensureSubfolder(drv, projFolder, projectName);
  if (!folderId) return jret({ ok: false, error: 'falha ao criar pasta do projeto no Drive' }, 502);
  const concFolder = await ensureSubfolder(drv, folderId, 'conhecimento');
  if (!concFolder) return jret({ ok: false, error: 'falha ao criar conhecimento no Drive' }, 502);
  const baseFolder = await ensureSubfolder(drv, concFolder, 'base44');
  if (!baseFolder) return jret({ ok: false, error: 'falha ao criar conhecimento/base44 no Drive' }, 502);

  const stdWrites = await Promise.all([
    upsertDriveTextFile(drv, folderId, 'project.json', JSON.stringify(projectJson, null, 2), 'application/json'),
    upsertDriveTextFile(drv, folderId, 'instrucoes.md', instrucoesMd, 'text/markdown'),
    upsertDriveTextFile(drv, folderId, 'readme.md', readmeContent.slice(0, 40000), 'text/markdown'),
    upsertDriveTextFile(drv, folderId, 'release.md', releaseMd, 'text/markdown'),
    upsertDriveTextFile(drv, baseFolder, 'base44_resumo.md', resumoMd, 'text/markdown'),
    upsertDriveTextFile(drv, baseFolder, 'base44_estrutura.md', estruturaMd, 'text/markdown'),
    upsertDriveTextFile(drv, baseFolder, 'base44_entidades.json', JSON.stringify({ app_id: appId, app_name: appName, schemas }, null, 2), 'application/json'),
    upsertDriveTextFile(drv, baseFolder, 'base44_readme.md', readmeContent.slice(0, 40000), 'text/markdown'),
    upsertDriveTextFile(drv, baseFolder, 'base44_manifest.json', JSON.stringify(manifest, null, 2), 'application/json'),
    upsertDriveTextFile(drv, baseFolder, 'base44_codigo.json', JSON.stringify({ app_id: appId, app_name: appName, imported_at: nowIso, files: filesMap }), 'application/json'),
  ]);
  const stdErrors = stdWrites.filter((w: any) => !w?.ok).length;
  const tStd = Date.now();
  const treeWrite = await writeBase44TreeToDrive(drv, baseFolder, filesMap);
  const tTreeWrite = Date.now();

  const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
  const collabs = cleanEmails(body.collaborators);
  let sp: any = null;
  if (myEmail) {
    const { data: existing } = await db
      .from('shared_projects')
      .select('*')
      .eq('drive_folder_id', folderId)
      .maybeSingle();
    const patch = {
      name: projectName,
      readme_md: readmeContent.slice(0, 40000),
      release_md: releaseMd.slice(0, 40000),
    };
    if (existing && String(existing.owner_email || '').toLowerCase() === myEmail) {
      const { data: upd } = await db.from('shared_projects').update(patch).eq('id', existing.id).select('*').single();
      sp = upd || existing;
    } else {
      const { data: ins, error: insErr } = await db
        .from('shared_projects')
        .insert({ ...patch, owner_email: myEmail, drive_folder_id: folderId })
        .select('*')
        .single();
      if (!insErr && ins) sp = ins;
    }
    if (sp) {
      const memRows = [{ project_id: sp.id, email: myEmail, role: 'owner', added_by: myEmail, deleted_at: null }];
      for (const em of collabs) {
        if (em !== myEmail) memRows.push({ project_id: sp.id, email: em, role: 'member', added_by: myEmail, deleted_at: null });
      }
      await db.from('shared_project_members').upsert(memRows, { onConflict: 'project_id,email' });
      await syncProjectToDrive(drv, projFolder, sp, [], []);
    }
  }

  const sessFolder = await ensureSubfolder(drv, st.folder_id, 'sessoes');
  if (!sessFolder) return jret({ ok: false, error: 'falha ao acessar CanalQb_AI/sessoes' }, 502);
  const sessionTitle = ensureSessionTitleStamp(cleanSessionTitle(body.session_title, 80) || 'Importação de Projeto Base44 para Sessão CanalQb');
  const requestText = String(body.request_text || '').trim() || `Importe o projeto do Base44 "${appName}" para uma sessão dentro de Projetos.`;
  const now = new Date().toISOString();
  const existingSessions = await listSessions(drv, sessFolder);
  const reused = body.new_session === true ? null : existingSessions.find((s: any) =>
    s.project_drive_folder_id === folderId && normSessionTitle(s.title) === normSessionTitle(sessionTitle)
  );
  const projectProps: Record<string, string> = {
    project_id: sp?.id ? String(sp.id) : '',
    project_name: truncBytes(projectName, 120),
    project_drive_folder_id: folderId,
    source: 'base44',
    base44_app_id: appId,
    base44_app_name: truncBytes(appName, 120),
  };
  const assistantMsg = [
    `Projeto **${appName}** importado do Base44 para uma sessão dentro de Projetos.`,
    '',
    `- Pasta no Drive: \`CanalQb_AI/projetos/${projectName}/\` (id \`${folderId}\`)`,
    `- Arquivos: ${readPaths.length} de ${allPaths.length} lidos (${readBytes} bytes); falhas: ${readResult.failed.length}`,
    `- Entidades: ${entityList.length} · Rotas: ${routes.length} · Componentes: ${components.length}`,
    `- Status no Base44: ${appStatus || 'nao informado'}`,
    previewUrl ? `- Preview: ${previewUrl}` : '- Preview: nao disponivel',
    dashboardUrl ? `- Dashboard: ${dashboardUrl}` : '- Dashboard: nao informado',
    `- Conteudo: \`project.json\`, \`instrucoes.md\`, \`readme.md\`, \`conhecimento/base44_resumo.md\`, \`conhecimento/base44_estrutura.md\`, \`conhecimento/base44_entidades.json\`, \`conhecimento/base44_codigo.json\` e arquivos individuais em \`conhecimento/base44/\`.`,
    `- Sessao: **${sessionTitle}**`,
    treeWrite.errors.length || stdErrors ? `- Avisos de gravacao no Drive: ${stdErrors + treeWrite.errors.length} (verifique a pasta do projeto).` : '',
  ].filter((l) => l !== '').join('\n');

  let sessionOut: any = null;
  if (reused) {
    const prev = await readTextFile(drv, reused.id);
    const lines = [
      JSON.stringify({ role: 'user', content: requestText, ts: now }),
      JSON.stringify({ role: 'assistant', content: assistantMsg, model: 'base44-import', ts: now }),
    ];
    const next = `${(prev || '').trimEnd()}\n${lines.join('\n')}\n`;
    const patched = await patchTextFile(drv, reused.id, next);
    if (patched?.id) {
      sessionOut = {
        id: reused.id, name: patched.name || reused.name, title: reused.title,
        updated_at: patched.modifiedTime || now, parent_id: reused.parent_id,
        subsession_index: reused.subsession_index, title_source: reused.title_source,
        ...projectProps,
      };
    }
  }
  if (!sessionOut) {
    const dup = findDuplicateParent(existingSessions, sessionTitle, '');
    const parentId = dup.parentId;
    const subIndex = dup.subIndex;
    const filename = sessionFilename(stampNow(), sessionTitle, subIndex);
    const metaLine = JSON.stringify({
      type: 'meta', title: sessionTitle, created_at: now, client_id: cid,
      parent_id: parentId, subsession_index: subIndex, title_source: 'manual',
      ...projectProps,
    });
    const content = `${metaLine}\n${JSON.stringify({ role: 'user', content: requestText, ts: now })}\n${JSON.stringify({ role: 'assistant', content: assistantMsg, model: 'base44-import', ts: now })}\n`;
    const created = await createTextFile(drv, sessFolder, filename, content, 'application/x-ndjson', sessionTitle, {
      parent_id: parentId, subsession_index: String(subIndex), title_source: 'manual', ...projectProps,
    });
    if (!created?.id) return jret({ ok: false, error: 'falha ao criar sessao no Google Drive' }, 502);
    sessionOut = {
      id: created.id, name: created.name, title: sessionTitle, updated_at: created.modifiedTime || now,
      parent_id: parentId, subsession_index: subIndex, title_source: 'manual',
      ...projectProps,
    };
  }

  if (sp) {
    try {
      await db.from('shared_project_messages').insert({
        project_id: sp.id,
        sender_email: myEmail,
        sender_device: deviceId,
        role: 'assistant',
        content: assistantMsg,
        model: 'base44-import',
      });
    } catch (_) { /* mensagem inicial e opcional */ }
  }

  const [projects, sharedProjects] = await Promise.all([
    listProjects(drv, projFolder),
    listSharedProjectsForEmail(myEmail),
  ]);
  const elapsedMs = Date.now() - t0;
  await log(deviceId, 'info', 'projeto Base44 importado para sessao', {
    client_id: cid, app_id: appId, project: projectName, files: readPaths.length, failed: readResult.failed.length, ms: elapsedMs,
  });
  return jret({
    ok: true,
    project: { id: folderId, name: projectName, is_folder: true, source: 'base44', base44_app_id: appId, base44_app_name: appName },
    shared_project: sp ? { ...sp, my_role: 'owner', pending_count: 0, is_shared: true, members: (collabs.length ? [{ email: myEmail, role: 'owner' }, ...collabs.filter((e) => e !== myEmail).map((email) => ({ email, role: 'member' }))] : [{ email: myEmail, role: 'owner' }]) } : null,
    session: sessionOut,
    projects,
    shared_projects: sharedProjects,
    summary: {
      app_id: appId,
      app_name: appName,
      status: appStatus,
      version: appVersion,
      branch: branchName,
      preview_url: previewUrl,
      preview_has_token: previewHasToken,
      dashboard_url: dashboardUrl,
      live_url: liveUrl,
      files_found: allPaths.length,
      files_read: readPaths.length,
      files_failed: readResult.failed.length,
      total_bytes: totalBytes,
      entities: entityList.length,
      routes: routes.length,
      components: components.length,
      drive_written: treeWrite.written,
      drive_errors: stdErrors + treeWrite.errors.length,
      elapsed_ms: elapsedMs,
      timings: {
        mcp_tree_ms: tTree - tMeta0,
        mcp_read_ms: tRead - tTree,
        mcp_meta_wait_ms: tMeta - tRead,
        drive_std_ms: tStd - tMeta,
        drive_tree_ms: tTreeWrite - tStd,
        shared_session_ms: Date.now() - tTreeWrite,
      },
    },
    message: assistantMsg,
  });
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
    const cfgFolder = await ensureSubfolder(drv, st.folder_id, 'config');
    if (!cfgFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/config' }, 502);
    const net = await readDriveJson(drv, cfgFolder, 'config_rede.json');
    return json({ ok: true, network: net || { consent: false, devices: [] } });
  }

  if (action === 'save_network') {
    const cfgFolder = await ensureSubfolder(drv, st.folder_id, 'config');
    if (!cfgFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/config' }, 502);
    const netObj = (body.network && typeof body.network === 'object') ? body.network : { consent: false, devices: [] };
    netObj.updated_at = new Date().toISOString();
    const ok = await writeDriveJson(drv, cfgFolder, 'config_rede.json', netObj);
    if (!ok) return json({ ok: false, error: 'falha ao salvar config_rede.json no Drive' }, 502);
    return json({ ok: true, network: netObj });
  }

  if (action === 'list_library') {
    const libFolder = await ensureSubfolder(drv, st.folder_id, 'biblioteca');
    if (!libFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/biblioteca' }, 502);
    const files = await listLibrary(drv, libFolder);
    return json({ ok: true, folder_id: libFolder, folder_url: `https://drive.google.com/drive/folders/${libFolder}`, files });
  }

  if (action === 'init_upload_library') {
    const fname = String(body.name || '').trim().slice(0, 160);
    const mime = String(body.mime || 'application/octet-stream').trim().slice(0, 100) || 'application/octet-stream';
    const size = Number(body.size ?? -1);
    const origin = String(body.origin || '').trim().slice(0, 160);
    if (!fname) return json({ ok: false, error: 'nome do arquivo obrigatorio' }, 400);
    const libFolder = await ensureSubfolder(drv, st.folder_id, 'biblioteca');
    if (!libFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/biblioteca' }, 502);
    let existingId = '';
    if (body.replace === true) {
      const existing = await findLibraryFileByName(drv, libFolder, fname);
      if (existing?.id) existingId = String(existing.id);
    }
    const init = await initResumableLibraryUpload(drv, libFolder, fname, mime, size, origin, existingId);
    if (!init.ok) return json({ ok: false, error: init.error }, 502);
    return json({
      ok: true,
      upload_url: init.upload_url,
      replaced: !!existingId,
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
    const libFolder = await ensureSubfolder(drv, st.folder_id, 'biblioteca');
    if (!libFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/biblioteca' }, 502);
    let up: any = null;
    if (body.replace === true) {
      const existing = await findLibraryFileByName(drv, libFolder, fname);
      if (existing?.id) up = await updateLibraryFile(drv, String(existing.id), content, mime, hasB64);
    }
    if (!up?.id) up = await uploadLibraryFile(drv, libFolder, fname, content, mime, hasB64);
    if (!up?.id) return json({ ok: false, error: 'falha ao enviar arquivo para o Drive' }, 502);
    const files = await listLibrary(drv, libFolder);
    return json({ ok: true, file: up, files, folder_url: `https://drive.google.com/drive/folders/${libFolder}` });
  }

  if (action === 'read_library') {
    const fid = String(body.file_id || '').trim();
    if (!fid) return json({ ok: false, error: 'file_id obrigatorio' }, 400);
    const libFolder = await ensureSubfolder(drv, st.folder_id, 'biblioteca');
    if (!libFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/biblioteca' }, 502);
    const meta = await libraryFileAllowed(drv, fid, libFolder);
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
      const er = await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${fid}/export?mimeType=${encodeURIComponent(expMime)}`);
      if (er.ok) txt = await er.text();
    } else {
      txt = await readTextFile(drv, fid);
    }
    if (txt === null) return json({ ok: false, error: 'nao foi possivel ler o arquivo' }, 502);
    const limit = 1800;
    const truncated = txt.length > limit;
    return json({ ok: true, id: fid, name, mime, size, text: true, content: txt.slice(0, limit), truncated, url });
  }

  if (action === 'delete_library') {
    const fid = String(body.file_id || '').trim();
    if (!fid) return json({ ok: false, error: 'file_id obrigatorio' }, 400);
    const libFolder = await ensureSubfolder(drv, st.folder_id, 'biblioteca');
    if (!libFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/biblioteca' }, 502);
    const allowed = await libraryFileAllowed(drv, fid, libFolder);
    if (!allowed) return json({ ok: false, error: 'arquivo fora de CanalQb_AI/biblioteca' }, 403);
    await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${fid}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }) });
    const files = await listLibrary(drv, libFolder);
    return json({ ok: true, files });
  }

  if (action === 'archive_all') {
    const sessFolder = await ensureSubfolder(drv, st.folder_id, 'sessoes');
    if (!sessFolder) return json({ ok: false, error: 'falha ao acessar sessoes' }, 502);
    const archFolder = await ensureSubfolder(drv, sessFolder, 'arquivados');
    if (!archFolder) return json({ ok: false, error: 'falha ao criar pasta arquivados' }, 502);
    const cur = await listSessions(drv, sessFolder);
    await Promise.all(cur.map((s: any) =>
      driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${s.id}?addParents=${archFolder}&removeParents=${sessFolder}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: '{}' })
    ));
    return json({ ok: true, moved: cur.length, sessions: [] });
  }

  if (action === 'delete_all') {
    const sessFolder = await ensureSubfolder(drv, st.folder_id, 'sessoes');
    if (!sessFolder) return json({ ok: false, error: 'falha ao acessar sessoes' }, 502);
    const cur = await listSessions(drv, sessFolder);
    await Promise.all(cur.map((s: any) =>
      driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${s.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }) })
    ));
    return json({ ok: true, deleted: cur.length, sessions: [] });
  }

  if (action === 'list_all') {
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    const [sessFolder, projFolder, cfgFolder, chamadosFolder, sharedProjects] = await Promise.all([
      ensureSubfolder(drv, st.folder_id, 'sessoes'),
      ensureSubfolder(drv, st.folder_id, 'projetos'),
      ensureSubfolder(drv, st.folder_id, 'config'),
      ensureSubfolder(drv, st.folder_id, 'chamados'),
      listSharedProjectsForEmail(myEmail),
    ]);
    const [sessions, projects, net, tickets] = await Promise.all([
      sessFolder ? listSessions(drv, sessFolder) : Promise.resolve([]),
      projFolder ? listProjects(drv, projFolder) : Promise.resolve([]),
      cfgFolder ? readDriveJson(drv, cfgFolder, 'config_rede.json') : Promise.resolve(null),
      chamadosFolder ? listTickets(drv, chamadosFolder) : Promise.resolve([]),
    ]);
    return json({ ok: true, sessions, projects, shared_projects: sharedProjects, network: net || { consent: false, devices: [] }, tickets });
  }

  if (action === 'create_project') {
    const rawName = String(body.name || '').trim().slice(0, 64);
    if (!rawName) return json({ ok: false, error: 'nome do projeto obrigatorio' }, 400);
    const projFolder = await ensureSubfolder(drv, st.folder_id, 'projetos');
    if (!projFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/projetos' }, 502);
    const createdId = await ensureSubfolder(drv, projFolder, rawName);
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
        await syncProjectToDrive(drv, projFolder, sp, [], []);
        sharedProject = { ...sp, my_role: 'owner', pending_count: 0, is_shared: true, members: memRows.map((m) => ({ email: m.email, role: m.role })) };
      }
    }
    const [projects, sharedProjects] = await Promise.all([
      listProjects(drv, projFolder),
      listSharedProjectsForEmail(myEmail),
    ]);
    return json({ ok: true, project: { id: createdId, name: rawName, is_folder: true }, shared_project: sharedProject, projects, shared_projects: sharedProjects });
  }

  async function sha256Hex(txt: string): Promise<string> {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  }

  async function resolveProjectRootFolder(projectIdOrFolderId: string): Promise<{ folderId: string; name: string; origin: Record<string, any> } | null> {
    const rawId = String(projectIdOrFolderId || '').trim();
    if (!rawId) return null;
    // Se for UUID de shared_projects, resolve drive_folder_id
    let folderId = rawId;
    let projName = '';
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawId)) {
      const { data: sp } = await db.from('shared_projects').select('id, name, drive_folder_id').eq('id', rawId).maybeSingle();
      if (sp?.drive_folder_id) {
        folderId = String(sp.drive_folder_id);
        projName = String(sp.name || '');
      }
    }
    const metaR = await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,mimeType,parents,trashed`);
    if (!metaR.ok) return null;
    const meta = await metaR.json().catch(() => null);
    if (!meta || meta.trashed || meta.mimeType !== 'application/vnd.google-apps.folder') return null;
    const origin: Record<string, any> = {
      storage: 'Google Drive',
      drive_folder_id: folderId,
      folder_name: projName || String(meta.name || ''),
      mcp_name: '',
      mcp_server_id: '',
      remote_project_id: '',
    };
    try {
      const pjson = await readDriveJson(drv, folderId, 'project.json');
      if (pjson && typeof pjson === 'object') {
        if (pjson.source_mcp || pjson.mcp_name) origin.mcp_name = String(pjson.source_mcp || pjson.mcp_name);
        if (pjson.mcp_server_id) origin.mcp_server_id = String(pjson.mcp_server_id);
        if (pjson.base44_app_id || pjson.remote_project_id) origin.remote_project_id = String(pjson.base44_app_id || pjson.remote_project_id);
      }
    } catch (_) { /* opcional */ }
    if (!origin.mcp_name) {
      try {
        const kn = await findChild(drv, 'conhecimento', folderId, 'application/vnd.google-apps.folder');
        const b44 = kn ? await findChild(drv, 'base44', kn.id, 'application/vnd.google-apps.folder') : null;
        if (b44) {
          origin.mcp_name = 'Base44';
          const man = await readDriveJson(drv, b44.id, 'manifest.json');
          if (man && typeof man === 'object') {
            if (man.app_id || man.id) origin.remote_project_id = String(man.app_id || man.id);
            if (man.server_id) origin.mcp_server_id = String(man.server_id);
          }
        }
      } catch (_) { /* opcional */ }
    }
    return { folderId, name: projName || String(meta.name || 'Projeto'), origin };
  }

  async function projectFileInsideRoot(fileId: string, rootFolderId: string): Promise<any | null> {
    const r = await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,parents,modifiedTime,webViewLink,trashed`);
    if (!r.ok) return null;
    const meta = await r.json().catch(() => null);
    if (!meta || meta.trashed) return null;
    let curParents: string[] = Array.isArray(meta.parents) ? meta.parents : [];
    for (let depth = 0; depth < 12; depth++) {
      if (curParents.includes(rootFolderId)) return meta;
      if (!curParents.length) return null;
      const pr = await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(curParents[0])}?fields=id,parents`);
      if (!pr.ok) return null;
      const pm = await pr.json().catch(() => null);
      curParents = Array.isArray(pm?.parents) ? pm.parents : [];
    }
    return null;
  }

  async function buildRecursiveDriveTree(folderId: string, prefix = '', depth = 0, counter = { n: 0 }): Promise<any[]> {
    if (depth > 8 || counter.n >= 450) return [];
    const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
    const url = `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&orderBy=folder,name&pageSize=200`;
    const r = await driveFetch(drv, url);
    if (!r.ok) return [];
    const j = await r.json().catch(() => ({ files: [] }));
    const items = Array.isArray(j.files) ? j.files : [];
    const byKey = new Map<string, any>();
    for (const f of items) {
      if (counter.n >= 450) break;
      const name = String(f.name || '').trim();
      if (!name || name === '.originais') continue;
      const isFolder = f.mimeType === 'application/vnd.google-apps.folder';
      const relPath = prefix ? `${prefix}/${name}` : name;
      const dedupKey = `${isFolder ? 'd' : 'f'}:${name.toLowerCase()}`;
      const modAt = String(f.modifiedTime || '');
      if (isFolder) {
        const children = await buildRecursiveDriveTree(String(f.id), relPath, depth + 1, counter);
        const existing = byKey.get(dedupKey);
        if (existing) {
          // Mescla filhos de pastas duplicadas com o mesmo nome no Drive mantendo o arquivo mais recente
          const childMap = new Map<string, any>();
          for (const c of [...(existing.children || []), ...children]) {
            const ck = `${c.type}:${String(c.name || '').toLowerCase()}`;
            const prev = childMap.get(ck);
            if (!prev || String(c.modified_at || '') > String(prev.modified_at || '')) childMap.set(ck, c);
          }
          existing.children = Array.from(childMap.values());
          if (modAt > String(existing.modified_at || '')) {
            existing.id = String(f.id);
            existing.modified_at = modAt;
          }
        } else {
          counter.n++;
          byKey.set(dedupKey, {
            id: String(f.id),
            name,
            path: relPath,
            type: 'folder',
            mime: String(f.mimeType || ''),
            modified_at: modAt,
            children,
          });
        }
      } else {
        const existing = byKey.get(dedupKey);
        if (!existing) {
          counter.n++;
          byKey.set(dedupKey, {
            id: String(f.id),
            name,
            path: relPath,
            type: 'file',
            mime: String(f.mimeType || 'application/octet-stream'),
            size: Number(f.size || 0),
            modified_at: modAt,
            url: String(f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`),
          });
        } else if (modAt > String(existing.modified_at || '') || (modAt === String(existing.modified_at || '') && Number(f.size || 0) > Number(existing.size || 0))) {
          existing.id = String(f.id);
          existing.size = Number(f.size || 0);
          existing.modified_at = modAt;
          existing.url = String(f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`);
        }
      }
    }
    return Array.from(byKey.values());
  }

  if (action === 'project_tree') {
    const pid = String(body.project_id || body.drive_folder_id || '').trim();
    const resolved = await resolveProjectRootFolder(pid);
    if (!resolved) return json({ ok: false, error: 'Pasta do projeto nao encontrada no Google Drive.' }, 404);
    const counter = { n: 0 };
    const tree = await buildRecursiveDriveTree(resolved.folderId, '', 0, counter);
    return json({
      ok: true,
      project_id: pid,
      root_folder_id: resolved.folderId,
      project_name: resolved.name,
      origin: resolved.origin,
      total_items: counter.n,
      truncated: counter.n >= 450,
      tree,
    });
  }

  if (action === 'project_file_read') {
    const pid = String(body.project_id || body.drive_folder_id || '').trim();
    const fid = String(body.file_id || '').trim();
    const relPath = String(body.path || '').trim();
    if (!pid || !fid) return json({ ok: false, error: 'project_id e file_id obrigatorios.' }, 400);
    const resolved = await resolveProjectRootFolder(pid);
    if (!resolved) return json({ ok: false, error: 'Projeto nao encontrado no Google Drive.' }, 404);
    const meta = await projectFileInsideRoot(fid, resolved.folderId);
    if (!meta) return json({ ok: false, error: 'Arquivo fora do diretorio autorizado do projeto.' }, 403);
    const name = String(meta.name || 'arquivo');
    const mime = String(meta.mimeType || 'application/octet-stream');
    const size = Number(meta.size || 0);
    const url = String(meta.webViewLink || `https://drive.google.com/file/d/${fid}/view`);
    const isG = mime.startsWith('application/vnd.google-apps.');
    const textLike = isG
      ? /document|spreadsheet|presentation/.test(mime)
      : (mime.startsWith('text/') || /json|xml|csv|markdown|javascript|typescript|yaml|x-sh|sql/.test(mime) || /\.(md|markdown|txt|log|csv|tsv|json|jsonl|js|jsx|ts|tsx|mjs|cjs|py|html|htm|css|scss|less|php|java|c|cpp|cs|go|rs|sh|ps1|bat|sql|xml|yml|yaml|ino|h|hpp|env|gitignore|toml|ini|svg)$/i.test(name));
    if (!textLike) {
      return json({ ok: true, id: fid, name, path: relPath || name, mime, size, text: false, url, origin: resolved.origin });
    }
    let txt: string | null = null;
    if (isG) {
      const expMime = mime.includes('spreadsheet') ? 'text/csv' : 'text/plain';
      const er = await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fid)}/export?mimeType=${encodeURIComponent(expMime)}`);
      if (er.ok) txt = await er.text();
    } else {
      txt = await readTextFile(drv, fid);
    }
    if (txt === null) return json({ ok: false, error: 'Nao foi possivel ler o arquivo no Drive.' }, 502);
    const maxLen = 180000;
    const truncated = txt.length > maxLen;
    const content = truncated ? txt.slice(0, maxLen) : txt;
    const hash = await sha256Hex(content);
    let originalContent = content;
    let hasSavedOriginal = false;
    try {
      const origDir = await findChild(drv, '.originais', resolved.folderId, 'application/vnd.google-apps.folder');
      if (origDir) {
        const safeKey = (relPath || name).replace(/[\\/:*?"<>|]+/g, '__') + '.orig';
        const origFile = await findChild(drv, safeKey, origDir.id);
        if (origFile?.id) {
          const ot = await readTextFile(drv, origFile.id);
          if (ot !== null) {
            originalContent = ot;
            hasSavedOriginal = true;
          }
        }
      }
    } catch (_) { /* opcional */ }
    return json({
      ok: true,
      id: fid,
      name,
      path: relPath || name,
      mime,
      size,
      modified_at: meta.modifiedTime || '',
      text: true,
      content,
      hash,
      original_content: originalContent,
      original_hash: await sha256Hex(originalContent),
      has_saved_original: hasSavedOriginal,
      truncated,
      url,
      origin: resolved.origin,
    });
  }

  if (action === 'project_file_save') {
    const pid = String(body.project_id || body.drive_folder_id || '').trim();
    const fid = String(body.file_id || '').trim();
    const relPath = String(body.path || '').trim();
    const content = String(body.content ?? '');
    const preserveOrig = typeof body.original_content === 'string' ? body.original_content : null;
    if (!pid || !fid) return json({ ok: false, error: 'project_id e file_id obrigatorios.' }, 400);
    const resolved = await resolveProjectRootFolder(pid);
    if (!resolved) return json({ ok: false, error: 'Projeto nao encontrado no Google Drive.' }, 404);
    const meta = await projectFileInsideRoot(fid, resolved.folderId);
    if (!meta) return json({ ok: false, error: 'Arquivo fora do diretorio autorizado do projeto.' }, 403);
    const name = String(meta.name || 'arquivo');
    const mime = String(meta.mimeType || 'text/plain');
    // Preserva copia original imutavel em .originais/ na primeira alteracao
    let originalPreserved = false;
    try {
      const origDir = await ensureSubfolder(drv, resolved.folderId, '.originais');
      if (origDir) {
        const safeKey = (relPath || name).replace(/[\\/:*?"<>|]+/g, '__') + '.orig';
        const existingOrig = await findChild(drv, safeKey, origDir);
        if (!existingOrig) {
          const baseOrig = preserveOrig !== null ? preserveOrig : (await readTextFile(drv, fid)) || '';
          await upsertDriveTextFile(drv, origDir, safeKey, baseOrig, 'text/plain; charset=utf-8');
          originalPreserved = true;
        } else {
          originalPreserved = true;
        }
      }
    } catch (_) { /* backup opcional */ }
    // Atualiza o arquivo de trabalho no Google Drive
    const up = await driveFetch(
      drv,
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fid)}?uploadType=media`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': mime.startsWith('text/') || /json|javascript|xml/.test(mime) ? mime : 'text/plain; charset=utf-8' },
        body: content,
      },
    );
    if (!up.ok) {
      const errTxt = await up.text().catch(() => '');
      return json({ ok: false, error: `Falha ao salvar no Google Drive (HTTP ${up.status}): ${errTxt.slice(0, 180)}` }, 502);
    }
    const hash = await sha256Hex(content);
    await log(deviceId, 'info', 'arquivo de projeto salvo no Drive', { project: resolved.name, path: relPath || name, hash });
    return json({
      ok: true,
      file_id: fid,
      path: relPath || name,
      hash,
      saved_at: new Date().toISOString(),
      original_preserved: originalPreserved,
      message: 'Alteracoes salvas no Google Drive (versao original preservada).',
    });
  }

  if (action === 'project_file_sync_mcp') {
    const pid = String(body.project_id || body.drive_folder_id || '').trim();
    const relPath = String(body.path || '').trim();
    const content = String(body.content ?? '');
    const reqMcpId = String(body.mcp_server_id || '').trim();
    if (!pid || !relPath) return json({ ok: false, error: 'project_id e path obrigatorios.' }, 400);
    const resolved = await resolveProjectRootFolder(pid);
    if (!resolved) return json({ ok: false, error: 'Projeto nao encontrado no Google Drive.' }, 404);
    const mcpCfg = await loadMcpConfig(deviceId, cid).catch(() => null);
    const servers: any[] = Array.isArray(mcpCfg?.servers) ? mcpCfg.servers : [];
    const targetName = String(resolved.origin?.mcp_name || '').toLowerCase();
    const srv = servers.find((s: any) =>
      (reqMcpId && String(s.id) === reqMcpId) ||
      (resolved.origin?.mcp_server_id && String(s.id) === String(resolved.origin.mcp_server_id)) ||
      (targetName && (String(s.name || '').toLowerCase().includes(targetName) || String(s.url || '').toLowerCase().includes(targetName)))
    );
    if (!srv) {
      return json({
        ok: false,
        can_write: false,
        error: `Nenhum servidor MCP conectado foi encontrado para a origem "${resolved.origin?.mcp_name || 'do projeto'}". Suas alteracoes continuam salvas no Google Drive e disponiveis para download.`,
      }, 200);
    }
    const tools: any[] = Array.isArray(srv.tools) ? srv.tools : [];
    const writeTool = tools.find((t: any) =>
      /(write|update|edit|save|upsert|put|set|create|patch|modify|push|sync)_?(?:or_update_)?(?:project_|app_)?(file|files|code|source|page|component|entity|content)/i.test(String(t.name || ''))
    ) || tools.find((t: any) =>
      /(write|update|edit|save|upsert|patch|push)/i.test(String(t.name || '')) &&
      /(file|code|source|page|component|app|project)/i.test(String(t.description || ''))
    );
    if (!writeTool) {
      return json({
        ok: false,
        can_write: false,
        mcp_name: srv.name || srv.id,
        available_tools: tools.map((t: any) => t.name).slice(0, 20),
        error: `O MCP "${srv.name || srv.id}" nao disponibiliza ferramenta de escrita de arquivos (ferramentas disponiveis: ${tools.map((t: any) => t.name).slice(0, 10).join(', ') || 'nenhuma'}). Alteracao mantida no Google Drive e liberada para download.`,
      }, 200);
    }
    const schemaProps = (writeTool.inputSchema && typeof writeTool.inputSchema.properties === 'object')
      ? Object.keys(writeTool.inputSchema.properties)
      : [];
    const args: Record<string, any> = {};
    if (schemaProps.length) {
      for (const k of schemaProps) {
        const lk = k.toLowerCase();
        if (['path', 'file_path', 'filepath', 'file', 'filename', 'target_path'].includes(lk)) args[k] = relPath;
        else if (['content', 'code', 'source', 'text', 'body', 'data', 'new_content'].includes(lk)) args[k] = content;
        else if (['app_id', 'appid', 'project_id', 'projectid'].includes(lk) && resolved.origin?.remote_project_id) args[k] = resolved.origin.remote_project_id;
        else if (['message', 'commit_message', 'summary'].includes(lk)) args[k] = `Atualizacao via Edge (${relPath})`;
      }
      if (!Object.keys(args).length) {
        args.path = relPath;
        args.content = content;
      }
    } else {
      args.path = relPath;
      args.file_path = relPath;
      args.content = content;
      if (resolved.origin?.remote_project_id) {
        args.app_id = resolved.origin.remote_project_id;
        args.project_id = resolved.origin.remote_project_id;
      }
    }
    const execRes = await executeTool(deviceId, cid, String(srv.id), String(writeTool.name), args).catch((e: any) => ({ ok: false, error: String(e) }));
    if (!execRes || execRes.ok === false || execRes.error) {
      return json({
        ok: false,
        can_write: true,
        mcp_name: srv.name || srv.id,
        mcp_tool: writeTool.name,
        error: `Falha ao enviar para o MCP "${srv.name || srv.id}" via ${writeTool.name}: ${String(execRes?.error || 'erro desconhecido').slice(0, 260)}`,
      }, 200);
    }
    await log(deviceId, 'info', 'arquivo sincronizado com MCP de origem', { project: resolved.name, path: relPath, mcp: srv.name || srv.id, tool: writeTool.name });
    return json({
      ok: true,
      can_write: true,
      mcp_name: srv.name || srv.id,
      mcp_tool: writeTool.name,
      synced_at: new Date().toISOString(),
      message: `Arquivo "${relPath}" enviado ao MCP ${srv.name || srv.id} (${writeTool.name}).`,
    });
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
      ensureSubfolder(drv, st.folder_id, 'projetos'),
    ]);
    if (!proj) return json({ ok: false, error: 'projeto nao encontrado' }, 404);
    if (projFolder) {
      // Espelha a pasta raiz e os 4 arquivos padrao no Drive do usuario atual.
      await syncProjectToDrive(drv, projFolder, proj, requests || [], messages || []);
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
      const projFolder = await ensureSubfolder(drv, st.folder_id, 'projetos');
      if (!projFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/projetos' }, 502);
      const metaRes = await driveFetch(drv,
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?fields=id,name,parents,mimeType,trashed`,
        { headers: {} },
      );
      if (!metaRes.ok) return json({ ok: false, error: 'pasta do projeto nao encontrada' }, 404);
      const meta = await metaRes.json();
      const parents = Array.isArray(meta.parents) ? meta.parents : [];
      if (!meta.id || meta.trashed || !parents.includes(projFolder)) {
        return json({ ok: false, error: 'pasta fora de CanalQb_AI/projetos' }, 403);
      }
      if (newName !== String(meta.name || '')) {
        const patchRes = await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: newName }) });
        if (!patchRes.ok) return json({ ok: false, error: 'falha ao renomear pasta no Drive' }, 502);
      }
      if (typeof body.readme_md === 'string' && body.readme_md.trim()) {
        await upsertDriveTextFile(drv, driveId, 'readme.md', body.readme_md.slice(0, 40000), 'text/markdown');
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
              upsertDriveTextFile(drv, driveId, 'readme.md', sp2.readme_md || `# ${sp2.name}\n\nAdministrador: ${sp2.owner_email}\n`, 'text/markdown'),
              upsertDriveTextFile(drv, driveId, 'release.md', sp2.release_md || `# Releases — ${sp2.name}\n\nNenhuma release publicada ainda.\n`, 'text/markdown'),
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
            await syncProjectToDrive(drv, projFolder, sp, [], []);
            sharedProject = sp;
          }
        }
      }
      const [projects, sharedProjects] = await Promise.all([
        listProjects(drv, projFolder),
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
      await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(before.drive_folder_id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: patch.name }) });
    }
    const folderId = String(proj.drive_folder_id || before?.drive_folder_id || '').trim();
    if (folderId) {
      await Promise.all([
        upsertDriveTextFile(drv, folderId, 'readme.md', proj.readme_md || `# ${proj.name}\n\nAdministrador: ${proj.owner_email}\n`, 'text/markdown'),
        upsertDriveTextFile(drv, folderId, 'release.md', proj.release_md || `# Releases — ${proj.name}\n\nNenhuma release publicada ainda.\n`, 'text/markdown'),
      ]);
    } else {
      const projFolder = await ensureSubfolder(drv, st.folder_id, 'projetos');
      if (projFolder) await syncProjectToDrive(drv, projFolder, proj, null, null);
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
          const projFolder = await ensureSubfolder(drv, st.folder_id, 'projetos');
          if (projFolder) {
            const list = await listProjects(drv, projFolder);
            const match = list.find((x: any) => x.name === proj.name);
            if (match?.id) {
              await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${match.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ trashed: true }) });
            }
          }
        }
      }
    } else if (driveId) {
      const projFolder = await ensureSubfolder(drv, st.folder_id, 'projetos');
      if (!projFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/projetos' }, 502);
      const metaRes = await driveFetch(drv,
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}?fields=id,name,parents,trashed`,
        { headers: {} },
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
      await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }) });
    }
    const projFolder = await ensureSubfolder(drv, st.folder_id, 'projetos');
    const [projects, sharedProjects] = await Promise.all([
      projFolder ? listProjects(drv, projFolder) : Promise.resolve([]),
      listSharedProjectsForEmail(myEmail),
    ]);
    return json({ ok: true, deleted_for_all: deletedForAll, remaining_members: remaining, projects, shared_projects: sharedProjects });
  }

  if (action === 'project_import_base44') {
    if (body.sync === true) {
      const out = await runBase44Import(deviceId, cid, drv, st, body);
      return json(out.body, out.__http || 200);
    }
    const { data: job, error: jErr } = await db
      .from('import_jobs')
      .insert({ device_id: deviceId, client_id: cid, kind: 'base44', status: 'running' })
      .select('id')
      .single();
    if (jErr || !job?.id) {
      return json({ ok: false, error: `falha ao criar job de importacao: ${jErr?.message || 'sem id'}` }, 500);
    }
    const jobId = String(job.id);
    const run = (async () => {
      try {
        const out = await runBase44Import(deviceId, cid, drv, st, body);
        const ok = out.__http === 200 && out.body?.ok !== false;
        await db.from('import_jobs').update({
          status: ok ? 'done' : 'error',
          result: out.body,
          error: ok ? '' : String(out.body?.error || 'falha na importacao'),
          updated_at: new Date().toISOString(),
        }).eq('id', jobId);
      } catch (e) {
        await db.from('import_jobs').update({
          status: 'error',
          error: e instanceof Error ? e.message : String(e),
          updated_at: new Date().toISOString(),
        }).eq('id', jobId);
      }
    })();
    const er: any = (globalThis as any).EdgeRuntime;
    if (er && typeof er.waitUntil === 'function') {
      er.waitUntil(run);
      return json({ ok: true, async: true, job_id: jobId, status: 'running', message: 'Importacao do Base44 iniciada. Aguarde a conclusao.' });
    }
    await run;
    const { data: done } = await db.from('import_jobs').select('status, result, error').eq('id', jobId).maybeSingle();
    return json({ ok: true, async: false, job_id: jobId, status: done?.status || 'done', result: done?.result || null, error: done?.error || '' });
  }

  if (action === 'project_import_status') {
    const jobId = String(body.job_id || '').trim();
    if (!jobId) return json({ ok: false, error: 'job_id obrigatorio' }, 400);
    const { data: job, error } = await db
      .from('import_jobs')
      .select('id, status, result, error, updated_at')
      .eq('id', jobId)
      .eq('device_id', deviceId)
      .maybeSingle();
    if (error || !job) return json({ ok: false, error: 'job nao encontrado' }, 404);
    return json({ ok: true, job_id: job.id, status: job.status, result: job.result || null, error: job.error || '', updated_at: job.updated_at || '' });
  }

  if (action === 'project_context') {
    const pid = String(body.project_id || '').trim();
    const fidIn = String(body.drive_folder_id || '').trim();
    const myEmail = String(drv.conn.account_email || '').trim().toLowerCase();
    let folderId = '';
    let projName = String(body.name || '').trim();
    let dbProj: any = null;
    if (pid) {
      const role = await getMemberRole(pid, myEmail);
      if (!role) return json({ ok: false, error: 'sem permissao neste projeto' }, 403);
      const { data } = await db
        .from('shared_projects')
        .select('id, name, owner_email, drive_folder_id, readme_md, release_md')
        .eq('id', pid)
        .maybeSingle();
      if (!data) return json({ ok: false, error: 'projeto nao encontrado' }, 404);
      dbProj = data;
      folderId = String(data.drive_folder_id || '');
      projName = projName || String(data.name || '');
    } else if (fidIn) {
      folderId = fidIn;
      const { data } = await db
        .from('shared_projects')
        .select('id, name, owner_email, drive_folder_id, readme_md, release_md')
        .eq('drive_folder_id', fidIn)
        .maybeSingle();
      if (data) {
        const role = await getMemberRole(data.id, myEmail);
        if (!role) return json({ ok: false, error: 'sem permissao neste projeto' }, 403);
        dbProj = data;
        projName = projName || String(data.name || '');
      }
    } else {
      return json({ ok: false, error: 'drive_folder_id ou project_id obrigatorio' }, 400);
    }

    let canReadDrive = false;
    if (folderId) {
      const projFolder = await ensureSubfolder(drv, st.folder_id, 'projetos');
      if (projFolder) {
        const metaRes = await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}?fields=id,name,parents,mimeType,trashed`);
        if (metaRes.ok) {
          const meta = await metaRes.json().catch(() => null);
          if (meta && !meta.trashed && Array.isArray(meta.parents) && meta.parents.includes(projFolder)) {
            canReadDrive = true;
            projName = projName || String(meta.name || '');
          }
        }
      }
    }

    let instrucoes = '';
    let resumo = '';
    let readme = '';
    let projectJson: any = null;
    if (canReadDrive) {
      const [instId, readmeId, projJsonId, concId] = await Promise.all([
        findChild(drv, 'instrucoes.md', folderId),
        findChild(drv, 'readme.md', folderId),
        findChild(drv, 'project.json', folderId),
        findChild(drv, 'conhecimento', folderId, 'application/vnd.google-apps.folder'),
      ]);
      const resId = concId ? await findChild(drv, 'base44_resumo.md', concId) : null;
      const base44FolderId = concId ? await findChild(drv, 'base44', concId, 'application/vnd.google-apps.folder') : null;
      const resId2 = base44FolderId ? await findChild(drv, 'base44_resumo.md', base44FolderId) : resId;
      const [instTxt, readmeTxt, projTxt, resTxt] = await Promise.all([
        instId ? readTextFile(drv, instId) : Promise.resolve(null),
        readmeId ? readTextFile(drv, readmeId) : Promise.resolve(null),
        projJsonId ? readTextFile(drv, projJsonId) : Promise.resolve(null),
        resId2 ? readTextFile(drv, resId2) : Promise.resolve(null),
      ]);
      instrucoes = instTxt || '';
      readme = readmeTxt || '';
      resumo = resTxt || '';
      if (projTxt) {
        try { projectJson = JSON.parse(projTxt); } catch (_) { projectJson = null; }
      }
    }
    if (!readme && dbProj?.readme_md) readme = String(dbProj.readme_md || '');
    if (!projName && dbProj?.name) projName = String(dbProj.name || '');
    const trimTxt = (s: string, max: number) => {
      const t = String(s || '').trim();
      return t.length > max ? `${t.slice(0, max).trimEnd()}\n...[truncado]` : t;
    };
    let projectMessages: Array<{ role: string; content: string; model?: string; ts?: string; sender_email?: string }> = [];
    if (canReadDrive) {
      const [chatHistId, histId] = await Promise.all([
        findChild(drv, 'chat_historico.jsonl', folderId),
        findChild(drv, 'historico.jsonl', folderId),
      ]);
      const [chatTxt, histTxt] = await Promise.all([
        chatHistId ? readTextFile(drv, chatHistId) : Promise.resolve(null),
        histId ? readTextFile(drv, histId) : Promise.resolve(null),
      ]);
      const seen = new Set<string>();
      for (const m of [...parseHistoryJsonl(histTxt), ...parseHistoryJsonl(chatTxt)]) {
        const k = `${m.role}|${m.ts || ''}|${m.content}`;
        if (seen.has(k)) continue;
        seen.add(k);
        projectMessages.push(m);
      }
      projectMessages.sort((a, b) => String(a.ts || '').localeCompare(String(b.ts || '')));
    }
    if (dbProj?.id) {
      const { data: dbMsgs } = await db
        .from('shared_project_messages')
        .select('id, sender_email, role, content, model, created_at')
        .eq('project_id', dbProj.id)
        .order('id', { ascending: true })
        .limit(120);
      const seen = new Set<string>();
      for (const m of projectMessages) seen.add(`${m.role}|${m.ts || ''}|${m.content}`);
      for (const m of (dbMsgs || [])) {
        const role = m.role === 'user' ? 'user' : 'assistant';
        const content = String(m.content || '');
        const ts = String(m.created_at || '');
        const k = `${role}|${ts}|${content}`;
        if (!content || seen.has(k)) continue;
        seen.add(k);
        projectMessages.push({ role, content, model: String(m.model || ''), ts, sender_email: String(m.sender_email || '') });
      }
      projectMessages.sort((a, b) => String(a.ts || '').localeCompare(String(b.ts || '')));
    }
    const recentMessages = projectMessages.slice(-20).map((m) => ({
      role: m.role,
      content: m.content.length > 3000 ? `${m.content.slice(0, 3000)}\n...[truncado]` : m.content,
      model: m.model || '',
      ts: m.ts || '',
      sender_email: m.sender_email || '',
    }));
    const histSummary = projectMessages.slice(-6).map((m) => {
      const who = m.role === 'user' ? (m.sender_email || 'Usuario') : `IA${m.model ? ` (${m.model})` : ''}`;
      return `- ${who}: ${trimTxt(m.content, 1200)}`;
    }).join('\n');
    const parts: string[] = [`# Projeto ativo: ${projName || 'Projeto'}`];
    if (instrucoes) parts.push('## Instrucoes do projeto\n' + trimTxt(instrucoes, 3000));
    if (resumo) parts.push('## Resumo do projeto importado\n' + trimTxt(resumo, 5000));
    if (readme) parts.push('## README\n' + trimTxt(readme, 2500));
    if (projectJson) parts.push('## project.json\n' + trimTxt(JSON.stringify(projectJson), 1200));
    if (histSummary) parts.push('## Historico recente do projeto\n' + histSummary);
    let context = parts.join('\n\n');
    if (context.length > 12000) context = context.slice(0, 12000);
    return json({
      ok: true,
      project: { id: folderId, name: projName || 'Projeto' },
      context,
      instrucoes_md: instrucoes,
      resumo_md: resumo,
      readme_md: readme,
      project_json: projectJson,
      messages: recentMessages,
      message_count: projectMessages.length,
    });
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
      ensureSubfolder(drv, st.folder_id, 'projetos'),
    ]);
    if (projFolder && proj) await syncProjectToDrive(drv, projFolder, proj, requests || [], messages || []);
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

  const chamadosFolder = await ensureSubfolder(drv, st.folder_id, 'chamados');
  if (!chamadosFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/chamados' }, 502);

  if (action === 'list_tickets') {
    const tickets = await listTickets(drv, chamadosFolder);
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
    const existingTickets = await listTickets(drv, chamadosFolder);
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
      const existing = await fileInFolder(drv, tid, chamadosFolder);
      if (existing) {
        const patched = await patchJsonFile(drv, tid, JSON.stringify(payload, null, 2));
        if (!patched?.id) return json({ ok: false, error: 'falha ao atualizar chamado no Google Drive' }, 502);
        const oldName = String(existing.name || patched.name || '');
        const prefixMatch = oldName.match(/^(\d{4}-\d{2}-\d{2}_\d{4})__/);
        const prefix = prefixMatch ? prefixMatch[1] : stampNow();
        const wantName = `${prefix}__${slugifyTitle(title)}.json`;
        let finalName = patched.name || oldName;
        if (oldName !== wantName || String(existing.description || '') !== title) {
          const metaRes = await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(tid)}?fields=id,name,modifiedTime,description`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: wantName, description: title }) });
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
    const createdFile = await createTextFile(drv, chamadosFolder, filename, JSON.stringify(payload, null, 2), 'application/json', title);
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
    const existing = await fileInFolder(drv, tid, chamadosFolder);
    if (existing) {
      await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${tid}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trashed: true }) });
    }
    const tickets = await listTickets(drv, chamadosFolder);
    return json({ ok: true, tickets });
  }

  const sessFolder = await ensureSubfolder(drv, st.folder_id, 'sessoes');
  if (!sessFolder) return json({ ok: false, error: 'falha ao acessar CanalQb_AI/sessoes' }, 502);

  if (action === 'list') {
    const sessions = await listSessions(drv, sessFolder);
    return json({ ok: true, sessions });
  }

  if (action === 'load') {
    const sid = String(body.session_id || '').trim();
    if (!sid) return json({ ok: false, error: 'session_id obrigatorio' }, 400);
    const allowed = await sessionFileAllowed(drv, sid, sessFolder);
    if (!allowed) return json({ ok: false, error: 'sessao fora de CanalQb_AI/sessoes' }, 403);
    const raw = await readTextFile(drv, sid);
    if (raw === null) return json({ ok: false, error: 'sessao nao encontrada no Drive' }, 404);
    let title = '';
    const ap = (allowed.appProperties || {}) as Record<string, string>;
    let parentId = String(ap.parent_id || '');
    let subIndex = Math.max(0, parseInt(String(ap.subsession_index || 0), 10) || 0);
    let titleSource = String(ap.title_source || '');
    let projectId = String(ap.project_id || '');
    let projectName = String(ap.project_name || '');
    let projectDriveFolderId = String(ap.project_drive_folder_id || '');
    let source = String(ap.source || '');
    let base44AppId = String(ap.base44_app_id || '');
    let base44AppName = String(ap.base44_app_name || '');
    let mcpServerId = String(ap.mcp_server_id || '');
    let mcpServerName = String(ap.mcp_server_name || '');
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
          if (!projectId && o.project_id) projectId = String(o.project_id);
          if (!projectName && o.project_name) projectName = String(o.project_name);
          if (!projectDriveFolderId && o.project_drive_folder_id) projectDriveFolderId = String(o.project_drive_folder_id);
          if (!source && o.source) source = String(o.source);
          if (!base44AppId && o.base44_app_id) base44AppId = String(o.base44_app_id);
          if (!base44AppName && o.base44_app_name) base44AppName = String(o.base44_app_name);
          if (!mcpServerId && o.mcp_server_id) mcpServerId = String(o.mcp_server_id);
          if (!mcpServerName && o.mcp_server_name) mcpServerName = String(o.mcp_server_name);
        } else if (o.role && typeof o.content === 'string') {
          messages.push({ role: String(o.role), content: o.content, model: o.model || '', ts: o.ts || '' });
        }
      } catch (_) { /* ignora linha corrompida */ }
    }
    if (!title) title = String(allowed.description || '').trim() || titleFromFilename(allowed.name || '') || 'Sessao';
    return json({ ok: true, session: { id: sid, title, messages, parent_id: parentId, subsession_index: subIndex, title_source: titleSource, project_id: projectId, project_name: projectName, project_drive_folder_id: projectDriveFolderId, source, base44_app_id: base44AppId, base44_app_name: base44AppName, mcp_server_id: mcpServerId, mcp_server_name: mcpServerName } });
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
    const projProps: Record<string, string> = {};
    for (const k of ['project_id', 'project_name', 'project_drive_folder_id', 'source', 'base44_app_id', 'base44_app_name', 'mcp_server_id', 'mcp_server_name']) {
      const v = String(body[k] || '').trim();
      if (!v) continue;
      if (k === 'mcp_server_id') {
        const clean = v.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 64);
        if (clean) projProps[k] = clean;
      } else {
        projProps[k] = k === 'project_name' || k === 'base44_app_name' || k === 'mcp_server_name' ? truncBytes(v, 120) : v;
      }
    }

    if (!sid) {
      const title = ensureSessionTitleStamp(cleanSessionTitle(body.title, 80) || makeTitle(userMsg));
      const titleSource = String(body.title_source || (body.title ? 'ai' : 'fallback')).replace(/[^a-z_]/gi, '').slice(0, 20) || 'fallback';
      const existing = await listSessions(drv, sessFolder);
      const dup = findDuplicateParent(existing, title, '');
      const parentId = dup.parentId;
      const subIndex = dup.subIndex;
      const filename = sessionFilename(stampNow(), title, subIndex);
      const metaLine = JSON.stringify({
        type: 'meta', title, created_at: now, client_id: cid,
        parent_id: parentId, subsession_index: subIndex, title_source: titleSource,
        ...projProps,
      });
      const created = await createTextFile(
        drv, sessFolder, filename, `${metaLine}\n${lines.join('\n')}\n`, 'application/x-ndjson', title,
        { parent_id: parentId, subsession_index: String(subIndex), title_source: titleSource, ...projProps },
      );
      if (!created?.id) return json({ ok: false, error: 'falha ao criar sessao no Google Drive' }, 502);
      await log(deviceId, 'info', `sessao criada no Drive: ${filename}`, { client_id: cid });
      return json({
        ok: true,
        session: {
          id: created.id, name: created.name, title, updated_at: created.modifiedTime || now,
          parent_id: parentId, subsession_index: subIndex, title_source: titleSource,
          project_id: projProps.project_id || '',
          project_name: projProps.project_name || '',
          project_drive_folder_id: projProps.project_drive_folder_id || '',
          source: projProps.source || '',
          base44_app_id: projProps.base44_app_id || '',
          base44_app_name: projProps.base44_app_name || '',
          mcp_server_id: projProps.mcp_server_id || '',
          mcp_server_name: projProps.mcp_server_name || '',
        },
      });
    }

    const allowed = await sessionFileAllowed(drv, sid, sessFolder);
    if (!allowed) return json({ ok: false, error: 'sessao fora de CanalQb_AI/sessoes' }, 403);
    const prev = await readTextFile(drv, sid);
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
    const patched = await patchTextFile(drv, sid, next);
    if (!patched?.id) return json({ ok: false, error: 'falha ao atualizar sessao no Google Drive' }, 502);
    const mergedProps: Record<string, string> = { ...ap };
    let missingProps = false;
    for (const k of Object.keys(projProps)) {
      if (!mergedProps[k]) { mergedProps[k] = projProps[k]; missingProps = true; }
    }
    if (missingProps) {
      await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sid)}?fields=id,name,modifiedTime,description,appProperties`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ appProperties: mergedProps }) });
    }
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
        project_id: mergedProps.project_id || '',
        project_name: mergedProps.project_name || '',
        project_drive_folder_id: mergedProps.project_drive_folder_id || '',
        source: mergedProps.source || '',
        base44_app_id: mergedProps.base44_app_id || '',
        base44_app_name: mergedProps.base44_app_name || '',
        mcp_server_id: mergedProps.mcp_server_id || '',
        mcp_server_name: mergedProps.mcp_server_name || '',
      },
    });
  }

  if (action === 'rename') {
    const sid = String(body.session_id || '').trim();
    if (!sid) return json({ ok: false, error: 'session_id obrigatorio' }, 400);
    const rawNewTitle = cleanSessionTitle(body.title, 80);
    if (!rawNewTitle) return json({ ok: false, error: 'titulo obrigatorio' }, 400);
    const allowed = await sessionFileAllowed(drv, sid, sessFolder);
    if (!allowed) return json({ ok: false, error: 'sessao fora de CanalQb_AI/sessoes' }, 403);
    const prev = await readTextFile(drv, sid);
    if (prev === null) return json({ ok: false, error: 'sessao nao encontrada no Drive' }, 404);
    const now = new Date().toISOString();
    const ap = (allowed.appProperties || {}) as Record<string, string>;
    let oldTitle = String(allowed.description || '').trim();
    let curParent = String(ap.parent_id || '');
    let curSub = Math.max(0, parseInt(String(ap.subsession_index || 0), 10) || 0);
    let curSource = String(ap.title_source || '');
    let curMcpId = String(ap.mcp_server_id || '');
    let curMcpName = String(ap.mcp_server_name || '');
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
        if (!curMcpId && parsed.mcp_server_id) curMcpId = String(parsed.mcp_server_id);
        if (!curMcpName && parsed.mcp_server_name) curMcpName = String(parsed.mcp_server_name);
        continue;
      }
      outLines.push(line);
    }
    const titleSource = String(body.title_source || curSource || 'manual').replace(/[^a-z_]/gi, '').slice(0, 20) || 'manual';
    const newTitle = ensureSessionTitleStamp(rawNewTitle, sessionPrefixFromTitle(oldTitle) || sessionPrefixFromFilename(allowed.name || ''));
    if (!newTitle) return json({ ok: false, error: 'titulo obrigatorio' }, 400);
    let parentId = curParent;
    let subIndex = curSub;
    if (normSessionTitle(newTitle) !== normSessionTitle(oldTitle)) {
      const sessions = await listSessions(drv, sessFolder);
      const dup = findDuplicateParent(sessions, newTitle, sid);
      parentId = dup.parentId;
      subIndex = dup.subIndex;
    }
    const metaObj: any = Object.assign({ type: 'meta', created_at: now, client_id: cid }, origMeta || {}, {
      title: newTitle, updated_at: now,
      parent_id: parentId, subsession_index: subIndex, title_source: titleSource,
    });
    outLines.unshift(JSON.stringify(metaObj));
    const patched = await patchTextFile(drv, sid, `${outLines.join('\n')}\n`);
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
      || String(ap.title_source || '') !== titleSource
      || (!!curMcpId && String(ap.mcp_server_id || '') !== curMcpId)
      || (!!curMcpName && String(ap.mcp_server_name || '') !== curMcpName);
    if (needMeta) {
      const metaProps: Record<string, string> = { parent_id: parentId, subsession_index: String(subIndex), title_source: titleSource };
      if (curMcpId) metaProps.mcp_server_id = curMcpId;
      if (curMcpName) metaProps.mcp_server_name = curMcpName;
      const metaRes = await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(sid)}?fields=id,name,modifiedTime,description,appProperties`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName,
          description: newTitle,
          appProperties: metaProps }) });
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
        mcp_server_id: curMcpId, mcp_server_name: curMcpName,
      },
    });
  }

  if (action === 'delete') {
    const sid = String(body.session_id || '').trim();
    if (!sid) return json({ ok: false, error: 'session_id obrigatorio' }, 400);
    const allowed = await sessionFileAllowed(drv, sid, sessFolder);
    if (!allowed) return json({ ok: false, error: 'sessao fora de CanalQb_AI/sessoes' }, 403);
    await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${sid}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }) });
    const sessions = await listSessions(drv, sessFolder);
    return json({ ok: true, sessions });
  }

  return json({ ok: false, error: 'acao invalida' }, 400);
});
