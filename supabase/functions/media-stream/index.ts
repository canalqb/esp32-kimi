import { authDevice, cors, db, json, log, randomToken } from '../_shared/util.ts';
import {
  cleanClientId,
  ensureDriveStructure,
  ensureSubfolder,
  getDriveAuth,
  readDriveJson,
  uploadDriveBinaryFile,
  writeDriveJson,
} from '../_shared/drive.ts';

const DRM_HOSTS = [
  'netflix.com',
  'disneyplus.com',
  'primevideo.com',
  'hbomax.com',
  'max.com',
  'spotify.com',
  'globoplay.globo.com',
  'crunchyroll.com',
  'paramountplus.com',
  'peacocktv.com',
];

const VIDEO_EXTS = ['.mp4', '.webm', '.mov', '.m4v', '.mkv', '.ogv', '.ts', '.avi', '.flv', '.3gp'];
const AUDIO_EXTS = ['.mp3', '.m4a', '.wav', '.ogg', '.oga', '.flac', '.aac', '.opus'];
const MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/x-m4v',
  '.mkv': 'video/x-matroska',
  '.ts': 'video/mp2t',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.mpd': 'application/dash+xml',
};

const CODEC_VIDEO = ['h264', 'vp9', 'av1', 'hevc', 'hdr'];
const CODEC_AUDIO = ['aac', 'heac', 'xhe-aac', 'eac3', 'ac3', 'opus', 'flac', 'mp3'];
const CODEC_ALL = [...CODEC_VIDEO, ...CODEC_AUDIO];
const CODEC_DRM = ['h264', 'vp9', 'av1', 'hevc', 'hdr', 'aac', 'eac3', 'xhe-aac'];
const CODEC_LABELS: Record<string, string> = {
  h264: 'H.264 (AVC)',
  vp9: 'VP9',
  av1: 'AV1',
  hevc: 'HEVC (H.265)',
  hdr: 'HDR / Dolby Vision',
  aac: 'AAC',
  heac: 'HE-AAC',
  'xhe-aac': 'xHE-AAC',
  eac3: 'Dolby Digital Plus (E-AC-3 5.1/Atmos)',
  ac3: 'Dolby Digital (AC-3)',
  opus: 'Opus',
  flac: 'FLAC',
  mp3: 'MP3',
};
const CODEC_AUTO_VIDEO = ['av1', 'vp9', 'hevc', 'h264'];
const CODEC_AUTO_AUDIO = ['eac3', 'aac', 'heac', 'xhe-aac', 'ac3', 'opus', 'flac', 'mp3'];
const MIME_CODEC_HINTS: Record<string, string[]> = {
  'video/mp4': ['h264', 'hevc', 'av1', 'aac', 'eac3', 'ac3', 'xhe-aac'],
  'video/webm': ['vp9', 'av1', 'opus'],
  'video/quicktime': ['h264', 'hevc', 'aac'],
  'video/x-m4v': ['h264', 'hevc', 'av1', 'aac', 'eac3', 'ac3', 'xhe-aac'],
  'video/x-matroska': CODEC_ALL,
  'video/mp2t': ['h264', 'hevc', 'aac', 'eac3', 'ac3'],
  'audio/mp4': ['aac', 'heac', 'xhe-aac', 'eac3', 'ac3'],
  'audio/mpeg': ['mp3'],
  'audio/flac': ['flac'],
  'audio/ogg': ['opus'],
  'audio/opus': ['opus'],
  'audio/webm': ['opus'],
  'application/vnd.apple.mpegurl': CODEC_ALL,
  'application/dash+xml': CODEC_ALL,
};
const CODEC_EXT_HINTS: Record<string, { manifest?: string; codecs: string[] }> = {
  '.m3u8': { manifest: 'hls', codecs: CODEC_ALL },
  '.mpd': { manifest: 'dash', codecs: CODEC_ALL },
  '.mp4': { codecs: ['h264', 'hevc', 'av1', 'aac', 'eac3', 'ac3', 'xhe-aac'] },
  '.m4v': { codecs: ['h264', 'hevc', 'av1', 'aac', 'eac3', 'ac3', 'xhe-aac'] },
  '.mov': { codecs: ['h264', 'hevc', 'aac'] },
  '.webm': { codecs: ['vp9', 'av1', 'opus'] },
  '.mkv': { codecs: CODEC_ALL },
  '.ts': { codecs: ['h264', 'hevc', 'aac', 'eac3', 'ac3'] },
  '.mp3': { codecs: ['mp3'] },
  '.flac': { codecs: ['flac'] },
  '.ogg': { codecs: ['opus'] },
  '.oga': { codecs: ['opus'] },
  '.opus': { codecs: ['opus'] },
  '.aac': { codecs: ['aac'] },
  '.m4a': { codecs: ['aac', 'heac', 'xhe-aac', 'eac3', 'ac3'] },
};
const CODEC_PATTERNS: Array<[string, RegExp]> = [
  ['hevc', /(?:^|[^a-z0-9])(hevc|h\.?265|hvc1|hev1|h265)(?:[^a-z0-9]|$)/],
  ['av1', /(?:^|[^a-z0-9])(av1|av01)(?:[^a-z0-9]|$)/],
  ['vp9', /(?:^|[^a-z0-9])(vp9|vp09)(?:[^a-z0-9]|$)/],
  ['h264', /(?:^|[^a-z0-9])(h264|h\.?264|avc1|avc)(?:[^a-z0-9]|$)/],
  ['eac3', /(?:^|[^a-z0-9])(eac3|e-ac3|ec3|ec-3|ddp|atmos)(?:[^a-z0-9]|$)/],
  ['ac3', /(?:^|[^a-z0-9])(ac3|ac-3)(?:[^a-z0-9]|$)/],
  ['xhe-aac', /(?:^|[^a-z0-9])(xhe[-_]?aac|mp4a\.40\.42)(?:[^a-z0-9]|$)/],
  ['heac', /(?:^|[^a-z0-9])(he[-_]?aac|mp4a\.40\.(?:5|29))(?:[^a-z0-9]|$)/],
  ['aac', /(?:^|[^a-z0-9])(aac|mp4a\.40\.2)(?:[^a-z0-9]|$)/],
  ['opus', /(?:^|[^a-z0-9])(opus)(?:[^a-z0-9]|$)/],
  ['flac', /(?:^|[^a-z0-9])(flac)(?:[^a-z0-9]|$)/],
  ['mp3', /(?:^|[^a-z0-9])(mp3)(?:[^a-z0-9]|$)/],
  ['hdr', /(?:^|[^a-z0-9])(hdr|hdr10|hlg|dolby.?vision|dovi|dvh1|dvhe)(?:[^a-z0-9]|$)/],
];

function detectCodecHints(rawUrl: string, mime = '') {
  const raw = String(rawUrl || '').trim();
  const low = raw.toLowerCase();
  const mimeLow = String(mime || '').toLowerCase().trim();
  const hints: string[] = [];
  let videoCodec = '';
  let audioCodec = '';
  let hdr = false;
  const add = (c: string) => {
    if (!c) return;
    if (c === 'hdr') {
      hdr = true;
      if (!hints.includes('hdr')) hints.push('hdr');
      return;
    }
    if (!hints.includes(c)) hints.push(c);
    if (['h264', 'vp9', 'av1', 'hevc'].includes(c) && !videoCodec) videoCodec = c;
    else if (['aac', 'heac', 'xhe-aac', 'eac3', 'ac3', 'opus', 'flac', 'mp3'].includes(c) && !audioCodec) audioCodec = c;
  };
  for (const [codec, re] of CODEC_PATTERNS) {
    if (re.test(low)) add(codec);
  }
  const ext = extOf(raw);
  let manifest = '';
  let container: string[] = [];
  if (CODEC_EXT_HINTS[ext]) {
    manifest = CODEC_EXT_HINTS[ext].manifest || '';
    container = [...CODEC_EXT_HINTS[ext].codecs];
  }
  if (MIME_CODEC_HINTS[mimeLow]) {
    if (mimeLow === 'application/vnd.apple.mpegurl') manifest = manifest || 'hls';
    else if (mimeLow === 'application/dash+xml') manifest = manifest || 'dash';
    for (const c of MIME_CODEC_HINTS[mimeLow]) if (!container.includes(c)) container.push(c);
  }
  if (manifest === 'hls' || manifest === 'dash') {
    for (const c of CODEC_ALL) if (!hints.includes(c)) hints.push(c);
  } else if (!hints.length && container.length) {
    hints.push(...container);
  }
  return { video_codec: videoCodec, audio_codec: audioCodec, codec_hints: hints, container_codecs: container, manifest, hdr };
}

function safeJsonParse(s: unknown): any {
  if (s && typeof s === 'object') return s;
  try {
    return JSON.parse(String(s || '{}'));
  } catch (_) {
    return {};
  }
}

function hostMatches(host: string, domains: string[]) {
  const h = String(host || '').toLowerCase().replace(/^\.+|\.+$/g, '');
  return domains.some((d) => h === d || h.endsWith('.' + d));
}

function extOf(url: string): string {
  try {
    const p = new URL(url).pathname;
    const m = p.match(/\.[a-z0-9]+$/i);
    return m ? m[0].toLowerCase() : '';
  } catch (_) {
    const m = String(url || '').match(/\.[a-z0-9]+(?:[?#]|$)/i);
    return m ? m[0].replace(/[?#].*$/, '').toLowerCase() : '';
  }
}

function isHttpUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return (u.protocol === 'http:' || u.protocol === 'https:') && !!u.hostname;
  } catch (_) {
    return false;
  }
}

function detectSource(rawUrl: string): any {
  const det = detectSourceBase(rawUrl);
  const raw = String(rawUrl || '').trim();
  if (!raw) return det;
  if (det.kind === 'stream' || det.kind === 'portal' || det.kind === 'ref' || det.kind === 'unknown') {
    if (!Array.isArray(det.codec_hints)) det.codec_hints = [];
    return det;
  }
  if (det.drm || det.mode === 'portal_browser') {
    det.codec_hints = [...CODEC_DRM];
    det.drm_codecs = true;
    det.codec_note = 'Negociacao automatica de codecs no player oficial (H.264/VP9/AV1/HEVC + AAC/E-AC-3/xHE-AAC).';
    return det;
  }
  const ch = detectCodecHints(raw, String(det.mime || ''));
  for (const k of Object.keys(ch)) {
    const v = (ch as any)[k];
    if (v && !det[k]) det[k] = v;
  }
  return det;
}

function detectSourceBase(rawUrl: string): any {
  const raw = String(rawUrl || '').trim();
  if (!raw) return { kind: 'unknown', mode: 'unknown', drm: false };
  const low = raw.toLowerCase();
  const marker = raw.match(/\[\[canalqb_stream:([A-Za-z0-9_-]+)\]\]/);
  if (marker) return { kind: 'stream', mode: 'stream', stream_id: marker[1], drm: false };
  if (low.startsWith('stream:')) return { kind: 'stream', mode: 'stream', stream_id: raw.slice(7).trim(), drm: false };
  if (low.startsWith('portal:')) return { kind: 'portal', mode: 'portal', portal_ref: raw.slice(7).trim(), drm: false };
  if (low.startsWith('drive:')) {
    const fid = raw.slice(6).trim();
    if (fid) {
      return {
        kind: 'drive',
        mode: 'embed',
        drm: false,
        file_id: fid,
        direct: `https://drive.google.com/uc?export=download&id=${fid}`,
        stream: `https://drive.usercontent.google.com/download?id=${fid}&export=download&confirm=t`,
        embed: `https://drive.google.com/file/d/${fid}/preview`,
      };
    }
  }
  if (!isHttpUrl(raw)) return { kind: 'ref', mode: 'ref', drm: false, ref: raw };
  let u: URL;
  try {
    u = new URL(raw);
  } catch (_) {
    return { kind: 'ref', mode: 'ref', drm: false, ref: raw };
  }
  const host = u.hostname.toLowerCase();
  const path = u.pathname || '';
  if (hostMatches(host, DRM_HOSTS)) {
    return { kind: host.includes('netflix') ? 'netflix' : 'drm', mode: 'portal_browser', drm: true, open_url: raw };
  }
  if (hostMatches(host, ['youtube.com', 'youtu.be', 'youtube-nocookie.com'])) {
    let vid = '';
    if (host.includes('youtu.be')) vid = path.replace(/^\/+/, '').split('/')[0] || '';
    else if (path.includes('watch')) vid = u.searchParams.get('v') || '';
    else {
      const m = path.match(/\/(?:shorts|embed|live|v)\/([^/?#]+)/);
      if (m) vid = m[1];
    }
    if (vid) {
      return {
        kind: 'youtube',
        mode: 'embed',
        drm: false,
        video_id: vid,
        embed: `https://www.youtube.com/embed/${vid}?autoplay=1&rel=0&playsinline=1`,
        direct: raw,
      };
    }
    return { kind: 'youtube', mode: 'embed', drm: false, embed: raw, direct: raw };
  }
  if (hostMatches(host, ['vimeo.com', 'player.vimeo.com'])) {
    const m = path.match(/\/(\d{5,})/);
    if (m) {
      return {
        kind: 'vimeo',
        mode: 'embed',
        drm: false,
        video_id: m[1],
        embed: `https://player.vimeo.com/video/${m[1]}?autoplay=1`,
        direct: raw,
      };
    }
    return { kind: 'vimeo', mode: 'embed', drm: false, embed: raw, direct: raw };
  }
  if (hostMatches(host, ['twitch.tv', 'clips.twitch.tv'])) {
    const parent = 'esp32.canalqb.com.br';
    if (host.includes('clips.twitch.tv')) {
      const cid = path.replace(/^\/+/, '').split('/')[0] || '';
      if (cid) return { kind: 'twitch', mode: 'embed', drm: false, embed: `https://clips.twitch.tv/embed?clip=${cid}&parent=${parent}`, direct: raw };
    }
    const mv = path.match(/\/videos\/(\d+)/);
    if (mv) return { kind: 'twitch', mode: 'embed', drm: false, embed: `https://player.twitch.tv/?video=${mv[1]}&parent=${parent}&autoplay=true`, direct: raw };
    const ch = path.replace(/^\/+/, '').split('/')[0] || '';
    if (ch) return { kind: 'twitch', mode: 'embed', drm: false, embed: `https://player.twitch.tv/?channel=${encodeURIComponent(ch)}&parent=${parent}&autoplay=true`, direct: raw };
    return { kind: 'twitch', mode: 'embed', drm: false, embed: raw, direct: raw };
  }
  if (hostMatches(host, ['dailymotion.com', 'dai.ly'])) {
    const m = path.match(/\/video\/([A-Za-z0-9]+)/) || path.match(/\/([A-Za-z0-9]+)$/);
    if (m) return { kind: 'dailymotion', mode: 'embed', drm: false, embed: `https://www.dailymotion.com/embed/video/${m[1]}`, direct: raw };
    return { kind: 'dailymotion', mode: 'embed', drm: false, embed: raw, direct: raw };
  }
  if (hostMatches(host, ['drive.google.com', 'docs.google.com'])) {
    let fid = '';
    const m = path.match(/\/file\/d\/([A-Za-z0-9_-]+)/) || path.match(/\/d\/([A-Za-z0-9_-]+)/);
    if (m) fid = m[1];
    else if (u.searchParams.get('id')) fid = u.searchParams.get('id') || '';
    if (fid) {
      return {
        kind: 'drive',
        mode: 'embed',
        drm: false,
        file_id: fid,
        direct: `https://drive.google.com/uc?export=download&id=${fid}`,
        stream: `https://drive.usercontent.google.com/download?id=${fid}&export=download&confirm=t`,
        embed: `https://drive.google.com/file/d/${fid}/preview`,
      };
    }
    return { kind: 'drive', mode: 'embed', drm: false, embed: raw, direct: raw };
  }
  const ext = extOf(raw);
  if (ext === '.m3u8') return { kind: 'hls', mode: 'hls', drm: false, hls_url: raw, direct: raw };
  if (ext === '.mpd') return { kind: 'dash', mode: 'dash', drm: false, dash_url: raw, direct: raw };
  if (VIDEO_EXTS.includes(ext)) return { kind: 'native', mode: 'native', drm: false, direct: raw, mime: MIME_BY_EXT[ext] || 'video/mp4' };
  if (AUDIO_EXTS.includes(ext)) return { kind: 'audio', mode: 'native', drm: false, direct: raw, mime: MIME_BY_EXT[ext] || 'audio/mpeg' };
  return { kind: 'url', mode: 'native', drm: false, direct: raw };
}

function esp32Base(): string {
  return (Deno.env.get('ESP32_PUBLIC_BASE') || 'https://esp32.canalqb.com.br').replace(/\/+$/, '');
}

function fnBase(req: Request): string {
  return `${new URL(req.url).origin}/functions/v1/media-stream`;
}

function enrich(req: Request, rec: any) {
  const id = String(rec.id || '');
  const meta = safeJsonParse(rec.metadata);
  const det = detectSource(rec.url || meta.filename || '');
  const base = fnBase(req);
  const proxyUrl = `${base}?action=stream&id=${encodeURIComponent(id)}`;
  const mode = meta.mode || det.mode || 'native';
  const drm = meta.drm !== undefined ? !!meta.drm : !!det.drm;
  const embed = meta.embed || det.embed || '';
  const direct = meta.direct || det.direct || '';
  const openUrl = meta.open_url || det.open_url || rec.url || '';
  const playUrl = drm || mode === 'portal_browser' ? openUrl : (mode === 'embed' && embed ? embed : proxyUrl);
  const metaHints = Array.isArray(meta.codec_hints) ? meta.codec_hints : [];
  const codecs = (Array.isArray(meta.codecs) || (meta.codecs && typeof meta.codecs === 'object'))
    ? meta.codecs
    : (metaHints.length ? metaHints : (det.codec_hints || []));
  return {
    ...rec,
    metadata: meta,
    id,
    marker: `[[canalqb_stream:${id}]]`,
    kind: meta.kind || det.kind || rec.source_type || 'url',
    mode,
    drm,
    direct_url: direct,
    hls_url: det.hls_url || (det.kind === 'hls' ? rec.url : ''),
    dash_url: det.dash_url || (det.kind === 'dash' ? rec.url : ''),
    embed_url: embed,
    open_url: openUrl,
    proxy_url: proxyUrl,
    play_url: playUrl,
    esp32_url: `${esp32Base()}/api/stream?id=${encodeURIComponent(id)}&play=1`,
    lan_url: proxyUrl,
    codecs,
    codec_hints: metaHints.length ? metaHints : (det.codec_hints || []),
    video_codec: String(meta.video_codec || det.video_codec || ''),
    audio_codec: String(meta.audio_codec || det.audio_codec || ''),
    codec_pref: (meta.codec_pref && typeof meta.codec_pref === 'object') ? meta.codec_pref : {},
    codec_note: String(meta.codec_note || det.codec_note || ''),
  };
}

function cleanId(raw: unknown): string {
  const s = String(raw || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
  return s || `st_${randomToken(5)}`;
}

// ---------------------------------------------------------------------------
// Persistencia: tabela esp32.media_streams com fallback em JSON no Drive
// ---------------------------------------------------------------------------
async function driveCtx(deviceId: string, cid: string) {
  try {
    const drv = await getDriveAuth(deviceId, cid);
    if (!drv) return null;
    const st = await ensureDriveStructure(deviceId, cid);
    if (!st.ok) return null;
    return { drv, folderId: st.folder_id, configId: st.config_folder_id, cid };
  } catch (_) {
    return null;
  }
}

async function driveListStreams(deviceId: string, cid: string) {
  const ctx = await driveCtx(deviceId, cid);
  if (!ctx) return { ok: false, error: 'Drive nao conectado' };
  const data = await readDriveJson(ctx.drv, ctx.configId, 'streams.json');
  const list = Array.isArray(data?.streams) ? data.streams : [];
  return { ok: true, streams: list };
}

async function driveSaveStreams(deviceId: string, cid: string, streams: any[]) {
  const ctx = await driveCtx(deviceId, cid);
  if (!ctx) return { ok: false, error: 'Drive nao conectado' };
  const ok = await writeDriveJson(ctx.drv, ctx.configId, 'streams.json', {
    updated_at: new Date().toISOString(),
    streams,
  });
  return ok ? { ok: true } : { ok: false, error: 'Falha ao salvar streams.json no Drive' };
}

async function listStreams(deviceId: string, cid: string) {
  const { data, error } = await db
    .from('media_streams')
    .select('*')
    .eq('device_id', deviceId)
    .order('created_at', { ascending: false })
    .limit(200);
  if (!error) return { ok: true, streams: data || [], store: 'db' };
  const drv = await driveListStreams(deviceId, cid);
  if (drv.ok) return { ...drv, store: 'drive' };
  return { ok: false, error: error.message || 'Falha ao listar streams' };
}

async function getStream(deviceId: string, id: string, cid: string) {
  const { data, error } = await db
    .from('media_streams')
    .select('*')
    .eq('device_id', deviceId)
    .eq('id', id)
    .maybeSingle();
  if (!error && data) return data;
  const drv = await driveListStreams(deviceId, cid);
  if (drv.ok) return (drv.streams || []).find((s: any) => s.id === id) || null;
  return null;
}

async function saveStream(deviceId: string, rec: any, cid: string) {
  const row = {
    id: rec.id,
    device_id: deviceId,
    title: rec.title || '',
    source_type: rec.source_type || 'url',
    url: rec.url || '',
    portal_id: rec.portal_id || '',
    mime: rec.mime || '',
    size: Number(rec.size || 0),
    metadata: rec.metadata || {},
    created_at: rec.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await db
    .from('media_streams')
    .upsert(row, { onConflict: 'id' })
    .select('*')
    .single();
  if (!error && data) return { ok: true, stream: data, store: 'db' };
  const drv = await driveListStreams(deviceId, cid);
  if (!drv.ok) return { ok: false, error: error?.message || 'Falha ao salvar stream' };
  const streams = (drv.streams || []).filter((s: any) => s.id !== row.id);
  streams.unshift(row);
  const saved = await driveSaveStreams(deviceId, cid, streams);
  if (!saved.ok) return { ok: false, error: saved.error || 'Falha ao salvar stream' };
  return { ok: true, stream: row, store: 'drive' };
}

async function deleteStream(deviceId: string, id: string, cid: string) {
  const { error } = await db.from('media_streams').delete().eq('device_id', deviceId).eq('id', id);
  if (!error) return { ok: true, deleted: id, store: 'db' };
  const drv = await driveListStreams(deviceId, cid);
  if (!drv.ok) return { ok: false, error: error?.message || 'Falha ao excluir stream' };
  const streams = (drv.streams || []).filter((s: any) => s.id !== id);
  const saved = await driveSaveStreams(deviceId, cid, streams);
  if (!saved.ok) return { ok: false, error: saved.error || 'Falha ao excluir stream' };
  return { ok: true, deleted: id, store: 'drive' };
}

async function findPortalByRef(deviceId: string, ref: string) {
  const wanted = String(ref || '').trim().toLowerCase();
  if (!wanted) return null;
  const { data } = await db
    .from('portal_credentials')
    .select('id, name, slug, url, kind, is_active')
    .eq('device_id', deviceId)
    .eq('is_active', true)
    .order('name');
  const rows = data || [];
  const norm = (s: unknown) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const w = norm(wanted);
  return (
    rows.find((r: any) => norm(r.id) === w) ||
    rows.find((r: any) => norm(r.slug) === w) ||
    rows.find((r: any) => norm(r.name) === w) ||
    rows.find((r: any) => norm(r.name).includes(w)) ||
    null
  );
}

function resolveUrlInfo(req: Request, rawUrl: string) {
  const det = detectSource(rawUrl);
  const base = fnBase(req);
  const proxyUrl = `${base}?action=stream&url=${encodeURIComponent(rawUrl)}`;
  return {
    ok: true,
    ref: rawUrl,
    mode: det.mode || 'native',
    drm: !!det.drm,
    kind: det.kind || 'url',
    direct_url: det.direct || '',
    hls_url: det.hls_url || (det.kind === 'hls' ? rawUrl : ''),
    dash_url: det.dash_url || (det.kind === 'dash' ? rawUrl : ''),
    embed_url: det.embed || '',
    open_url: det.open_url || rawUrl,
    proxy_url: proxyUrl,
    play_url: det.drm || det.mode === 'portal_browser' ? (det.open_url || rawUrl) : (det.mode === 'embed' && det.embed ? det.embed : proxyUrl),
    esp32_url: `${esp32Base()}/api/stream?url=${encodeURIComponent(rawUrl)}&play=1`,
    marker: '',
    codecs: det.codec_hints || [],
    codec_hints: det.codec_hints || [],
    video_codec: det.video_codec || '',
    audio_codec: det.audio_codec || '',
    codec_note: det.codec_note || '',
  };
}

async function proxyStream(req: Request, targetUrl: string): Promise<Response> {
  if (!isHttpUrl(targetUrl)) {
    return json({ ok: false, error: 'URL invalida (somente http/https)' }, 400);
  }
  let u: URL;
  try {
    u = new URL(targetUrl);
  } catch (_) {
    return json({ ok: false, error: 'URL invalida' }, 400);
  }
  const host = u.hostname.toLowerCase();
  if (host === '169.254.169.254' || host === 'metadata.google.internal') {
    return json({ ok: false, error: 'Host bloqueado' }, 403);
  }
  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
    'Accept': '*/*',
    'Accept-Encoding': 'identity',
  };
  const range = req.headers.get('range');
  if (range) headers['Range'] = range;
  let upstream: Response;
  try {
    upstream = await fetch(targetUrl, { method: req.method === 'HEAD' ? 'HEAD' : 'GET', headers, redirect: 'follow' });
  } catch (e) {
    return json({ ok: false, error: `Falha ao acessar origem: ${e instanceof Error ? e.message : String(e)}` }, 502);
  }
  const outHeaders = new Headers(cors);
  for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control', 'last-modified', 'etag']) {
    const v = upstream.headers.get(k);
    if (v) outHeaders.set(k, v);
  }
  if (!outHeaders.has('accept-ranges')) outHeaders.set('accept-ranges', 'bytes');
  if (req.method === 'HEAD') {
    try { await upstream.body?.cancel(); } catch (_) { /* ignore */ }
    return new Response(null, { status: upstream.status, headers: outHeaders });
  }
  return new Response(upstream.body, { status: upstream.status, headers: outHeaders });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = auth.device.id;
  const urlObj = new URL(req.url);
  const cid = cleanClientId(urlObj.searchParams.get('cid') || req.headers.get('x-client-id'));

  try {
    // GET: stream/proxy, list, resolve, info
    if (req.method === 'GET' || req.method === 'HEAD') {
      const action = String(urlObj.searchParams.get('action') || '').trim().toLowerCase();
      const idParam = String(urlObj.searchParams.get('id') || '').trim();
      const urlParam = String(urlObj.searchParams.get('url') || '').trim();
      const refParam = String(urlObj.searchParams.get('ref') || '').trim();

      if (action === 'stream' || urlParam || (idParam && (urlObj.searchParams.get('play') === '1' || urlObj.searchParams.get('stream') === '1'))) {
        if (urlParam) return await proxyStream(req, urlParam);
        if (!idParam) return json({ ok: false, error: 'Informe id ou url' }, 400);
        const rec = await getStream(deviceId, idParam, cid);
        if (!rec) return json({ ok: false, error: 'Stream nao encontrado' }, 404);
        const enriched = enrich(req, rec);
        if (enriched.drm || enriched.mode === 'portal_browser') {
          return json({
            ok: true,
            id: enriched.id,
            mode: 'portal_browser',
            drm: true,
            open_url: enriched.open_url || rec.url || '',
            embed_url: enriched.embed_url || '',
            play_url: enriched.play_url || '',
            marker: enriched.marker,
            codecs: enriched.codecs || CODEC_DRM,
            codec_hints: enriched.codec_hints || CODEC_DRM,
            codec_note: enriched.codec_note || '',
            note: 'Servico usa DRM/portal e nao permite proxy direto; abra no player oficial na borda.',
          });
        }
        if (enriched.mode === 'embed' && enriched.embed_url) {
          return json({
            ok: true,
            id: enriched.id,
            mode: 'embed',
            drm: false,
            embed_url: enriched.embed_url,
            open_url: enriched.open_url || rec.url || '',
            play_url: enriched.play_url,
            marker: enriched.marker,
            codecs: enriched.codecs || [],
            codec_hints: enriched.codec_hints || [],
            video_codec: enriched.video_codec || '',
            audio_codec: enriched.audio_codec || '',
            codec_note: enriched.codec_note || '',
          });
        }
        const target = enriched.direct_url || rec.url || '';
        if (!target) return json({ ok: false, error: 'Stream sem URL direta' }, 400);
        return await proxyStream(req, target);
      }

      if (action === 'info') {
        return json({
          ok: true,
          service: 'media-stream',
          endpoints: {
            list: 'GET/POST action=list',
            register: 'POST action=register',
            resolve: 'GET/POST action=resolve',
            stream: 'GET action=stream&id=... (Range/206)',
            proxy: 'GET action=stream&url=... (Range/206)',
            delete: 'POST action=delete',
            import: 'POST action=import',
          },
          esp32_base: esp32Base(),
          fn_base: fnBase(req),
          capabilities: ['html5', 'hls', 'dash', 'youtube', 'vimeo', 'twitch', 'dailymotion', 'drive', 'portal', 'netflix-portal', 'range-206', 'import-drive', 'codecs-avc-vp9-av1-hevc', 'codecs-aac-eac3-xhe-aac', 'codec-hints'],
          codecs: {
            video: CODEC_VIDEO,
            audio: CODEC_AUDIO,
            labels: CODEC_LABELS,
            default_preference: { video: 'auto', audio: 'auto' },
            order_auto_video: CODEC_AUTO_VIDEO,
            order_auto_audio: CODEC_AUTO_AUDIO,
            note: 'Selecao automatica no Edge Player (HLS/DASH/nativo) e negociacao no player oficial para DRM (Netflix).',
          },
          codec_capabilities: ['avc-h264', 'vp9', 'av1', 'hevc-h265-hdr', 'aac', 'he-aac', 'xhe-aac', 'dolby-digital-plus-eac3', 'ac3', 'opus', 'flac', 'mp3'],
        });
      }

      if (action === 'resolve' || refParam) {
        const ref = refParam || idParam || urlParam;
        if (!ref) return json({ ok: false, error: 'Informe ref, id ou url' }, 400);
        const det = detectSource(ref);
        if (det.kind === 'stream' && det.stream_id) {
          const rec = await getStream(deviceId, det.stream_id, cid);
          if (!rec) return json({ ok: false, error: 'Stream nao encontrado' }, 404);
          const enriched = enrich(req, rec);
          return json({ ok: true, ...enriched, stream: enriched });
        }
        const rec = await getStream(deviceId, ref, cid);
        if (rec) {
          const enriched = enrich(req, rec);
          return json({ ok: true, ...enriched, stream: enriched });
        }
        if (isHttpUrl(ref)) return json(resolveUrlInfo(req, ref));
        const portal = await findPortalByRef(deviceId, ref);
        if (portal) {
          const drm = hostMatches(new URL(portal.url).hostname, DRM_HOSTS);
          return json({
            ok: true,
            kind: drm ? 'netflix' : 'portal',
            mode: 'portal_browser',
            drm,
            portal_id: portal.id,
            title: portal.name,
            open_url: portal.url,
            direct_url: '',
            hls_url: '',
            dash_url: '',
            embed_url: '',
            proxy_url: '',
            play_url: portal.url,
            esp32_url: '',
            marker: '',
            codecs: drm ? CODEC_DRM : [],
            codec_hints: drm ? CODEC_DRM : [],
            codec_note: drm ? 'Negociacao automatica de codecs no player oficial (H.264/VP9/AV1/HEVC + AAC/E-AC-3/xHE-AAC).' : '',
            note: drm ? 'Servico usa DRM; abra no player oficial na borda.' : 'Portal autenticado; use portal-credentials action=stream ou o Portal Engine local.',
          });
        }
        return json({ ok: false, error: 'Referencia nao encontrada' }, 404);
      }

      // default: list
      const res = await listStreams(deviceId, cid);
      if (!res.ok) return json(res, 500);
      return json({
        ok: true,
        store: res.store,
        count: (res.streams || []).length,
        streams: (res.streams || []).map((s: any) => enrich(req, s)),
        esp32_base: esp32Base(),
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
    const bodyCid = cleanClientId(body.client_id || cid);

    if (action === 'list') {
      const res = await listStreams(deviceId, bodyCid);
      if (!res.ok) return json(res, 500);
      return json({
        ok: true,
        store: res.store,
        count: (res.streams || []).length,
        streams: (res.streams || []).map((s: any) => enrich(req, s)),
        esp32_base: esp32Base(),
      });
    }

    if (action === 'register') {
      let url = String(body.url || '').trim();
      let portalId = String(body.portal_id || '').trim();
      let title = String(body.title || '').trim();
      let portal: any = null;
      if (portalId) {
        const { data } = await db
          .from('portal_credentials')
          .select('id, name, slug, url')
          .eq('device_id', deviceId)
          .eq('id', portalId)
          .maybeSingle();
        if (data) {
          portal = data;
          if (!url) url = data.url || '';
          if (!title) title = data.name || '';
        }
      }
      if (!url && body.drive_file_id) {
        url = `https://drive.google.com/file/d/${String(body.drive_file_id).trim()}/view`;
      }
      if (!url && body.ref) {
        const detRef = detectSource(String(body.ref));
        if (detRef.kind === 'drive' && detRef.file_id) url = `https://drive.google.com/file/d/${detRef.file_id}/view`;
        else if (detRef.kind === 'portal' && detRef.portal_ref) {
          const p = await findPortalByRef(deviceId, detRef.portal_ref);
          if (p) {
            portal = p;
            portalId = p.id;
            url = p.url;
            title = title || p.name || '';
          }
        } else if (isHttpUrl(String(body.ref))) {
          url = String(body.ref).trim();
        }
      }
      if (!url && !portalId) return json({ ok: false, error: 'Informe url, portal_id ou drive_file_id' }, 400);
      if (url && !isHttpUrl(url) && !/^(?:drive|stream|portal):/i.test(url)) {
        return json({ ok: false, error: 'URL invalida' }, 400);
      }
      const det = url ? detectSource(url) : { kind: 'portal', mode: 'portal_browser', drm: false };
      const id = cleanId(body.id);
      const existing = await getStream(deviceId, id, bodyCid);
      const ext = extOf(url);
      const mime = String(body.mime || MIME_BY_EXT[ext] || '');
      const sourceType = String(body.source_type || det.kind || 'url');
      const drm = body.drm !== undefined ? !!body.drm : !!det.drm;
      const bodyHints = Array.isArray(body.codec_hints) ? body.codec_hints : [];
      const bodyCodecs = (Array.isArray(body.codecs) || (body.codecs && typeof body.codecs === 'object')) ? body.codecs : [];
      const bodyPref = (body.codec_pref && typeof body.codec_pref === 'object') ? body.codec_pref : {};
      const metadata = {
        ...(body.metadata && typeof body.metadata === 'object' ? body.metadata : {}),
        kind: det.kind || sourceType,
        mode: det.mode || 'native',
        drm,
        original_url: url,
        embed: det.embed || '',
        direct: det.direct || det.stream || '',
        open_url: det.open_url || url,
        portal_name: portal?.name || '',
        codec_hints: bodyHints.length ? bodyHints : (det.codec_hints || []),
        video_codec: String(body.video_codec || det.video_codec || ''),
        audio_codec: String(body.audio_codec || det.audio_codec || ''),
        codecs: bodyCodecs,
        codec_pref: bodyPref,
        codec_note: det.codec_note || '',
      };
      const rec = {
        id,
        title: title || det.kind || 'Stream',
        source_type: sourceType,
        url,
        portal_id: portalId || portal?.id || '',
        mime,
        size: Number(body.size || existing?.size || 0),
        metadata,
        created_at: existing?.created_at || new Date().toISOString(),
      };
      const saved = await saveStream(deviceId, rec, bodyCid);
      if (!saved.ok) return json(saved, 500);
      const enriched = enrich(req, saved.stream);
      await log(deviceId, 'info', 'stream registrado', { stream_id: id, kind: det.kind || sourceType, mode: det.mode || 'native' });
      return json({
        ok: true,
        store: saved.store,
        stream: enriched,
        id,
        marker: enriched.marker,
        esp32_url: enriched.esp32_url,
        proxy_url: enriched.proxy_url,
        play_url: enriched.play_url,
        mode: enriched.mode,
        drm: enriched.drm,
        codecs: enriched.codecs,
        codec_hints: enriched.codec_hints,
        video_codec: enriched.video_codec,
        audio_codec: enriched.audio_codec,
        codec_note: enriched.codec_note,
      });
    }

    if (action === 'resolve') {
      const ref = String(body.ref || body.id || body.url || '').trim();
      if (!ref) return json({ ok: false, error: 'Informe ref, id ou url' }, 400);
      const det = detectSource(ref);
      if (det.kind === 'stream' && det.stream_id) {
        const rec = await getStream(deviceId, det.stream_id, bodyCid);
        if (!rec) return json({ ok: false, error: 'Stream nao encontrado' }, 404);
        const enriched = enrich(req, rec);
        return json({ ok: true, ...enriched, stream: enriched });
      }
      const rec = await getStream(deviceId, ref, bodyCid);
      if (rec) {
        const enriched = enrich(req, rec);
        return json({ ok: true, ...enriched, stream: enriched });
      }
      if (isHttpUrl(ref)) return json(resolveUrlInfo(req, ref));
      const portal = await findPortalByRef(deviceId, ref);
      if (portal) {
        const drm = hostMatches(new URL(portal.url).hostname, DRM_HOSTS);
        return json({
          ok: true,
          kind: drm ? 'netflix' : 'portal',
          mode: 'portal_browser',
          drm,
          portal_id: portal.id,
          title: portal.name,
          open_url: portal.url,
          direct_url: '',
          hls_url: '',
          dash_url: '',
          embed_url: '',
          proxy_url: '',
          play_url: portal.url,
          esp32_url: '',
          marker: '',
          codecs: drm ? CODEC_DRM : [],
          codec_hints: drm ? CODEC_DRM : [],
          codec_note: drm ? 'Negociacao automatica de codecs no player oficial (H.264/VP9/AV1/HEVC + AAC/E-AC-3/xHE-AAC).' : '',
        });
      }
      return json({ ok: false, error: 'Referencia nao encontrada' }, 404);
    }

    if (action === 'delete') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'Informe id' }, 400);
      const res = await deleteStream(deviceId, id, bodyCid);
      if (!res.ok) return json(res, 500);
      return json({ ok: true, deleted: id, store: res.store });
    }

    if (action === 'import') {
      const b64Raw = String(body.content_base64 || body.content || body.data || '');
      if (!b64Raw) return json({ ok: false, error: 'Informe content_base64' }, 400);
      const b64 = b64Raw.includes(',') && b64Raw.startsWith('data:') ? b64Raw.split(',').slice(1).join(',') : b64Raw;
      let bytes: Uint8Array;
      try {
        const bin = atob(b64.replace(/\s+/g, ''));
        bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      } catch (_) {
        return json({ ok: false, error: 'content_base64 invalido' }, 400);
      }
      if (!bytes.length) return json({ ok: false, error: 'Arquivo vazio' }, 400);
      if (bytes.length > 25 * 1024 * 1024) {
        return json({ ok: false, error: 'Arquivo muito grande para a Edge Function (limite 25 MB). Use o Portal Engine local (/player/import) ou upload resumable.' }, 413);
      }
      const filename = String(body.filename || 'video.mp4').replace(/[^A-Za-z0-9._\- ]+/g, '_').slice(0, 140) || 'video.mp4';
      const ext = extOf(filename) || '.mp4';
      const mime = String(body.mime || MIME_BY_EXT[ext] || 'application/octet-stream');
      const ctx = await driveCtx(deviceId, bodyCid);
      if (!ctx) {
        return json({ ok: false, error: 'Google Drive nao conectado neste dispositivo. Conecte o Drive ou use o Portal Engine local em /player/import.' }, 502);
      }
      const libFolder = await ensureSubfolder(ctx.drv, ctx.folderId, 'biblioteca');
      if (!libFolder) return json({ ok: false, error: 'Falha ao acessar CanalQb_AI/biblioteca no Drive' }, 502);
      const up = await uploadDriveBinaryFile(ctx.drv, libFolder, filename, bytes, mime);
      if (!up.ok || !up.id) return json({ ok: false, error: up.error || 'Falha ao enviar arquivo ao Drive' }, 502);
      const fid = up.id;
      const url = `https://drive.google.com/file/d/${fid}/view`;
      const id = cleanId(body.id);
      const existing = await getStream(deviceId, id, bodyCid);
      const det = detectSource(url);
      const ch = detectCodecHints(filename, mime);
      const rec = {
        id,
        title: String(body.title || filename),
        source_type: 'drive',
        url,
        portal_id: String(body.portal_id || ''),
        mime,
        size: bytes.length,
        metadata: {
          kind: det.kind || 'drive',
          mode: 'embed',
          drm: false,
          drive_file_id: fid,
          filename,
          imported: true,
          direct: `https://drive.google.com/uc?export=download&id=${fid}`,
          embed: `https://drive.google.com/file/d/${fid}/preview`,
          open_url: url,
          codec_hints: ch.codec_hints,
          video_codec: ch.video_codec,
          audio_codec: ch.audio_codec,
          codecs: ch.container_codecs,
          codec_note: '',
        },
        created_at: existing?.created_at || new Date().toISOString(),
      };
      const saved = await saveStream(deviceId, rec, bodyCid);
      if (!saved.ok) return json(saved, 500);
      const enriched = enrich(req, saved.stream);
      await log(deviceId, 'info', 'stream importado para o Drive', { stream_id: id, size: bytes.length });
      return json({
        ok: true,
        store: saved.store,
        stream: enriched,
        id,
        marker: enriched.marker,
        esp32_url: enriched.esp32_url,
        proxy_url: enriched.proxy_url,
        play_url: enriched.play_url,
        drive_file_id: fid,
        filename,
        size: bytes.length,
        mime,
        codecs: enriched.codecs,
        codec_hints: enriched.codec_hints,
        video_codec: enriched.video_codec,
        audio_codec: enriched.audio_codec,
      });
    }

    return json({ ok: false, error: 'acao invalida' }, 400);
  } catch (e) {
    await log(deviceId, 'error', 'erro na funcao media-stream', { error: String((e as any)?.message || e).slice(0, 200) });
    return json({ ok: false, error: 'Erro interno no media-stream' }, 500);
  }
});
