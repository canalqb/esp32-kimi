// ai-router: recebe um pedido do dispositivo e chama o provedor/modelo escolhido,
// com cadeia de fallback e streaming interno (timeout por TTFT + inatividade) para
// suportar pesquisas e criacoes extensas (ex.: posts Master Rules 9.6) sem cortar
// modelos saudaveis no meio da geracao.
// As chaves dos provedores ficam SOMENTE aqui no servidor (secrets das Edge Functions).
// POST { model?, agent?, messages: [{role, content}], temperature?, max_tokens?, long_task? }
import { authDevice, cors, db, json, log } from '../_shared/util.ts';
import { decryptUserSecret } from '../_shared/secrets.ts';
import { cleanClientId, driveFetch, ensureSubfolder, getDriveAuth } from '../_shared/drive.ts';
import { runImageIntent } from '../_shared/image_engine.ts';
import { detectVideoDescribeIntent, runNotebookLmVideoAnalysis } from '../_shared/video_describe.ts';
import { cleanHumanReply } from '../_shared/humanize.ts';
import { buildUiueSystemDirective, interpretIntent } from '../_shared/intent_engine.ts';
import { composeTaskHarnessDirective } from '../_shared/harness2.ts';
import { loadDailyPortalBriefing } from '../_shared/portal_daily_intel.ts';
import { formatWebSearchContext, searchWebKeyless } from '../_shared/web_search.ts';
import {
  checkAndRecordMapsQuota,
  detectMapsIntent,
  formatMapsAnswerPtBr,
  runMapsNaturalQuery,
} from '../_shared/maps.ts';
import {
  buildDocSystemPrompt,
  docFormatDocId,
  extractDocFormatUrl,
  getMasterRulesText,
  isDocMode,
} from '../_shared/master_rules.ts';
import {
  buildMcpToolResultForModel,
  executeMcpToolForChat,
  getMcpToolsForChat,
  type McpExecResult,
  type McpToolBinding,
} from '../_shared/mcp.ts';

const KEY_ENV: Record<string, string> = {
  nvidia_nim: 'NVIDIA_API_KEY',
  gemini: 'GEMINI_API_KEY',
  ollama_cloud: 'OLLAMA_CLOUD_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  tokenrouter: 'TOKENROUTER_API_KEY',
  deepinfra: 'DEEPINFRA_API_KEY',
};

// Fallbacks rapidos e confiaveis (tentados logo apos o modelo escolhido pelo usuario).
async function loadUserTicketsContextForAi(deviceId: string, clientId: string, userText: string): Promise<string> {
  const lines: string[] = [];
  let ownerEmail = '';
  let drv: any = null;
  try {
    let cid = cleanClientId(clientId || '');
    if (cid) {
      const auth = await getDriveAuth(deviceId, cid);
      if (auth && auth.conn) {
        drv = auth;
        ownerEmail = String(auth.conn.account_email || '').trim().toLowerCase();
      }
    }
    if (!drv) {
      const { data: latestConn } = await db
        .from('drive_connections')
        .select('client_id, account_email')
        .eq('device_id', deviceId)
        .neq('access_token', '')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (latestConn?.client_id) {
        const auth2 = await getDriveAuth(deviceId, String(latestConn.client_id));
        if (auth2 && auth2.conn) {
          drv = auth2;
          ownerEmail = String(auth2.conn.account_email || '').trim().toLowerCase();
        }
      }
    }
  } catch (_) {}

  // 1. Chamados monitorados no banco (esp32.ticket_monitors + eventos recentes)
  try {
    let q = db
      .from('ticket_monitors')
      .select('id, serial, incident_number, status, problem, solution, model_location, requester, opened_at, closed_at, last_checked_at, last_checked_date, updated_at')
      .eq('device_id', deviceId)
      .order('updated_at', { ascending: false })
      .limit(15);
    if (ownerEmail) q = q.eq('user_key', ownerEmail);
    const { data: mons } = await q;
    const list = Array.isArray(mons) ? mons : [];
    if (list.length) {
      const monIds = list.map((m: any) => m.id);
      const { data: evs } = await db
        .from('ticket_monitor_events')
        .select('monitor_id, event_type, title, content, event_at, created_at')
        .in('monitor_id', monIds)
        .order('created_at', { ascending: false })
        .limit(30);
      const evByMon = new Map<string, any[]>();
      for (const ev of (evs || [])) {
        const arr = evByMon.get(ev.monitor_id) || [];
        if (arr.length < 4) arr.push(ev);
        evByMon.set(ev.monitor_id, arr);
      }
      lines.push('--- Monitoramento de Chamados (Portal / Banco) ---');
      for (const m of list) {
        const evList = (evByMon.get(m.id) || []).map((e: any) => `[${e.event_at || e.created_at || ''}] ${e.title || ''}: ${String(e.content || '').slice(0, 140)}`).join(' | ');
        lines.push(
          `• Serie: ${m.serial || '-'} | Incidente: ${m.incident_number || '-'} | Status: ${m.status || 'Monitorando'} | Abertura: ${m.opened_at || '-'} | Fechamento: ${m.closed_at || '-'} | Local: ${m.model_location || '-'} | Problema: ${String(m.problem || '-').slice(0, 180)} | Solucao: ${String(m.solution || '-').slice(0, 180)}`
          + (evList ? ` | Eventos: ${evList}` : ''),
        );
      }
    }
  } catch (_) {}

  // 2. Chamados salvos no Google Drive (CanalQb_AI/chamados/*.json)
  try {
    const rootFolderId = String(drv?.conn?.root_folder_id || drv?.conn?.folder_id || '').trim();
    if (drv && rootFolderId) {
      const chFolder = await ensureSubfolder(drv, rootFolderId, 'chamados');
      if (chFolder) {
        const qStr = encodeURIComponent(`'${chFolder}' in parents and trashed=false and mimeType!='application/vnd.google-apps.folder'`);
        const lr = await driveFetch(drv, `https://www.googleapis.com/drive/v3/files?q=${qStr}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=12`);
        if (lr.ok) {
          const lj = await lr.json().catch(() => ({ files: [] }));
          const files = (Array.isArray(lj.files) ? lj.files : []).filter((f: any) => /\.json$/i.test(String(f.name || ''))).slice(0, 10);
          if (files.length) {
            const driveLines: string[] = [];
            for (const f of files) {
              const fr = await driveFetch(drv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(String(f.id))}?alt=media`);
              if (!fr.ok) continue;
              const txt = await fr.text().catch(() => '');
              let tj: any = null;
              try { tj = JSON.parse(txt); } catch (_) { continue; }
              if (!tj || typeof tj !== 'object') continue;
              const d = (tj.data && typeof tj.data === 'object') ? tj.data : {};
              const ser = String(tj.serial || d.serie || '').trim();
              const inc = String(tj.ticket_number || d.numero_incidente || '').trim();
              const pro = String(tj.protocolo || d.protocolo || '').trim();
              const prob = String(tj.problema || d.defeito || d.descricao || '').trim();
              const sol = String(tj.solucao || d.testes || '').trim();
              const loc = String(tj.local || d.endereco || '').trim();
              const dtSol = String(tj.data_solucao || d.data_solucao || '').trim();
              const contato = String(d.contato || '').trim();
              const tel = String(d.telefone || '').trim();
              driveLines.push(
                `• ${tj.title || f.name} | Status: ${dtSol ? 'Resolvido' : 'Aberto'} | Abertura: ${tj.created_at || f.modifiedTime || '-'} | Serie: ${ser || '-'} | Incidente: ${inc || '-'} | Protocolo: ${pro || '-'} | Contato: ${contato || '-'} ${tel || ''} | Problema: ${prob.slice(0, 220) || '-'} | Testes/Solucao: ${sol.slice(0, 220) || '-'} | Local: ${loc.slice(0, 200) || '-'} | Data solucao: ${dtSol || '-'}`,
              );
            }
            if (driveLines.length) {
              lines.push('--- Chamados Salvos no Google Drive (CanalQb_AI/chamados) ---');
              lines.push(...driveLines);
            }
          }
        }
      }
    }
  } catch (_) {}

  if (!lines.length) {
    return '[CHAMADOS DO USUARIO]\nNenhum chamado salvo encontrado no banco ou no Google Drive para esta conta no momento.';
  }
  const serHint = String(userText || '').match(/\b((?:99|7020|4620|XX|XZ)[A-Za-z0-9]{6,14}|Y[A-Za-z0-9]{8})\b/i);
  return '[CHAMADOS REAIS DO USUARIO — CARREGADOS DO SISTEMA E GOOGLE DRIVE]\n'
    + (serHint ? `O usuario mencionou a serie ${serHint[1].toUpperCase()}; destaque os dados completos deste chamado.\n` : '')
    + 'Use exclusivamente estes dados reais para responder ao usuario. Nunca diga que a base de dados ou manuais locais estao indisponiveis.\n'
    + lines.join('\n');
}

const FAST_FALLBACKS = [
  { provider: 'gemini', model: 'gemini-2.5-flash' },
  { provider: 'gemini', model: 'gemini-flash-lite-latest' },
];

// Cadeia secundaria (NVIDIA NIM e demais modelos do catalogo).
const CHAIN = [
  'moonshotai/kimi-k3.1-pro',
  'minimaxai/minimax-m3.1-flash',
  'qwen/qwen4-35b-a3b',
  'poolside/laguna-xs-2.1',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
  'nvidia/nemotron-3.5-lightning-30b-a3b',
  'nvidia/nemotron-3-ultra-550b-a55b',
  'nvidia/nemotron-3.5-super-vl-120b-a12b',
  'stepfun-ai/step-5-preview',
  'deepseek/deepseek-v4.1-flash-1214-free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
];

const COOLDOWN_ERROR_MS = 300000;   // 5 min para erro HTTP/auth/5xx
const COOLDOWN_TIMEOUT_MS = 25000;  // 25 s para timeout (nao pune modelo saudavel por 5 min)
const MAX_REPLY_CHARS = 64000;      // limite seguro para JSON/RAM do ESP32 (streaming)

const IMG_MARKER_SRC = '\\[\\[canalqb_img:([a-zA-Z0-9_-]{10,})\\]\\]';
const VIDEO_MARKER_SRC = '\\[\\[canalqb_video:([a-zA-Z0-9_-]{10,})\\]\\]';
const VISION_MODEL_RE = /(gemini|gpt-4o|gpt-4\.1|claude|vision|(^|[\/_-])vl([\/_-]|$)|omni)/i;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_MIME_RE = /^image\/(png|jpeg|jpg|webp|gif|bmp)$/i;

function contentToText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((p: any) => (p && typeof p === 'object' && typeof p.text === 'string' ? p.text : ''))
      .filter(Boolean)
      .join('\n');
  }
  return content === undefined || content === null ? '' : String(content);
}

function extractImageIds(text: string): string[] {
  const ids: string[] = [];
  const re = new RegExp(IMG_MARKER_SRC, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[1] && !ids.includes(m[1])) ids.push(m[1]);
  }
  return ids;
}

function stripImageMarkers(text: string): string {
  return String(text || '')
    .replace(new RegExp(IMG_MARKER_SRC, 'g'), '')
    .replace(new RegExp(VIDEO_MARKER_SRC, 'g'), '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

async function loadDriveImages(deviceId: string, clientId: string, ids: string[]): Promise<{ parts: any[]; errors: string[] }> {
  const parts: any[] = [];
  const errors: string[] = [];
  if (!ids.length) return { parts, errors };
  const cid = cleanClientId(clientId);
  const drv = await getDriveAuth(deviceId, cid);
  if (!drv) {
    errors.push('Google Drive nao conectado');
    return { parts, errors };
  }
  const rootId = String(drv.conn?.root_folder_id || drv.conn?.folder_id || '').trim();
  if (!rootId) {
    errors.push('pasta CanalQb_AI nao encontrada no Drive');
    return { parts, errors };
  }
  const libId = await ensureSubfolder(drv, rootId, 'biblioteca');
  if (!libId) {
    errors.push('pasta CanalQb_AI/biblioteca indisponivel');
    return { parts, errors };
  }
  for (const id of ids) {
    try {
      const metaRes = await driveFetch(drv,
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,name,mimeType,parents,size,trashed`,
        { headers: {} },
      );
      if (!metaRes.ok) {
        errors.push(`imagem ${id}: HTTP ${metaRes.status}`);
        continue;
      }
      const meta = await metaRes.json().catch(() => null);
      if (!meta || meta.trashed) {
        errors.push(`imagem ${id}: arquivo indisponivel`);
        continue;
      }
      const parents: string[] = Array.isArray(meta.parents) ? meta.parents : [];
      if (!parents.includes(libId)) {
        errors.push(`imagem ${id}: fora de CanalQb_AI/biblioteca`);
        continue;
      }
      const mime = String(meta.mimeType || '').toLowerCase();
      if (!IMAGE_MIME_RE.test(mime)) {
        errors.push(`imagem ${id}: formato nao suportado (${mime || 'desconhecido'})`);
        continue;
      }
      const size = Number(meta.size || 0);
      if (size > MAX_IMAGE_BYTES) {
        errors.push(`imagem ${id}: muito grande (${Math.round(size / 1024)} KB)`);
        continue;
      }
      const binRes = await driveFetch(drv,
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`,
        { headers: {} },
      );
      if (!binRes.ok) {
        errors.push(`imagem ${id}: falha ao baixar (HTTP ${binRes.status})`);
        continue;
      }
      const buf = new Uint8Array(await binRes.arrayBuffer());
      if (!buf.length) {
        errors.push(`imagem ${id}: arquivo vazio`);
        continue;
      }
      if (buf.length > MAX_IMAGE_BYTES) {
        errors.push(`imagem ${id}: muito grande`);
        continue;
      }
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x4000) {
        bin += String.fromCharCode.apply(null, Array.from(buf.subarray(i, i + 0x4000)));
      }
      const b64 = btoa(bin);
      const m = mime === 'image/jpg' ? 'image/jpeg' : mime;
      parts.push({ type: 'image_url', image_url: { url: `data:${m};base64,${b64}` } });
    } catch (e) {
      errors.push(`imagem ${id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return { parts, errors };
}

const LONG_TASK_RE = /\b(crie\s+um\s+post|criar\s+um\s+post|prompt\s*9\.?6|master\s*rules|artigo\s+completo|pesquisa\s+extensa|pesquisa\s+profunda|guia\s+completo|dossi[eê]|relat[oó]rio\s+completo|3000\s*palavras|texto\s+completo|manual\s+completo|documenta[cç][aã]o\s+completa|continue\s+exatamente|continuar\s+gera[cç][aã]o)\b|\{crie\s+um/i;

const downUntil = new Map<string, number>();
// Cooldown por chave de API: quando uma chave atinge limite/401/429, as proximas
// requisicoes tentam primeiro as outras chaves do mesmo provedor.
const keyDownUntil = new Map<string, number>();
const KEY_COOLDOWN_AUTH_MS = 300000; // 5 min para 401/402/403/quota
const KEY_COOLDOWN_RATE_MS = 60000;  // 60 s para 429/rate limit

function keyTag(providerId: string, key: string): string {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${providerId}:${(h >>> 0).toString(36)}`;
}

function isKeyFailure(status: number, error: string): boolean {
  if (status === 401 || status === 402 || status === 403 || status === 429) return true;
  const e = String(error || '').toLowerCase();
  return /(api[\s_-]?key|invalid key|unauthorized|forbidden|quota|rate[\s_-]?limit|too many requests|insufficient|billing|credit|exceeded|limit reached|resource_exhausted)/.test(e);
}

function keyCooldownMs(status: number, error: string): number {
  if (status === 429) return KEY_COOLDOWN_RATE_MS;
  const e = String(error || '').toLowerCase();
  if (status !== 401 && status !== 402 && status !== 403 && /(rate[\s_-]?limit|too many requests|quota|resource_exhausted)/.test(e)) {
    return KEY_COOLDOWN_RATE_MS;
  }
  return KEY_COOLDOWN_AUTH_MS;
}

type Candidate = { provider: any; modelId: string; label: string };

function detectLongTask(body: Record<string, any>, messages: any[], docMode = false): { isLong: boolean; explicitLong: boolean } {
  if (docMode) return { isLong: true, explicitLong: true };
  const explicitLong = body.long_task === true || Number(body.max_tokens || 0) > 3200;
  if (explicitLong) return { isLong: true, explicitLong: true };
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]?.role === 'user') {
      const txt = contentToText(messages[i]?.content);
      if (LONG_TASK_RE.test(txt)) return { isLong: true, explicitLong: false };
      break;
    }
  }
  return { isLong: false, explicitLong: false };
}

type ToolCall = {
  id: string;
  type: string;
  function: { name: string; arguments: string };
  thought_signature?: string;
  extra_content?: Record<string, unknown>;
};

type StreamResult = {
  ok: boolean;
  status: number;
  content: string;
  usage: any;
  finishReason: string;
  partial: boolean;
  error: string;
  timedOut: boolean;
  toolCalls: ToolCall[];
};

async function callProviderStreaming(
  url: string,
  apiKey: string | undefined,
  payload: Record<string, unknown>,
  ttftMs: number,
  idleMs: number,
  deadlineMs: number,
  onDelta?: (delta: string) => void,
): Promise<StreamResult> {
  const ctrl = new AbortController();
  let abortReason = '';
  let timer: ReturnType<typeof setTimeout> | null = null;
  const resetTimer = (ms: number, reason: string) => {
    if (timer) clearTimeout(timer);
    const left = deadlineMs - Date.now();
    const wait = Math.max(500, Math.min(ms, left));
    timer = setTimeout(() => {
      abortReason = left <= ms ? 'time_budget' : reason;
      ctrl.abort();
    }, wait);
  };

  let content = '';
  let usage: any = null;
  let finishReason = '';
  let status = 0;
  const toolCalls: ToolCall[] = [];
  const addToolCalls = (arr: any) => {
    if (!Array.isArray(arr)) return;
    for (const tc of arr) {
      if (!tc || typeof tc !== 'object') continue;
      const idx = Number.isFinite(Number(tc.index)) ? Number(tc.index) : toolCalls.length;
      while (toolCalls.length <= idx) toolCalls.push({ id: '', type: 'function', function: { name: '', arguments: '' } });
      const cur = toolCalls[idx];
      if (tc.id) cur.id = String(tc.id);
      if (tc.type) cur.type = String(tc.type);
      const sig = tc.thought_signature || tc.extra_content?.google?.thought_signature;
      if (typeof sig === 'string' && sig) cur.thought_signature = sig;
      if (tc.extra_content && typeof tc.extra_content === 'object') cur.extra_content = tc.extra_content;
      const fn = tc.function || {};
      if (typeof fn.name === 'string' && fn.name) cur.function.name += fn.name;
      if (fn.arguments !== undefined && fn.arguments !== null) {
        cur.function.arguments += typeof fn.arguments === 'string' ? fn.arguments : JSON.stringify(fn.arguments);
      }
    }
  };
  const normalizeToolCalls = (): ToolCall[] => {
    const out: ToolCall[] = [];
    let n = 0;
    for (const tc of toolCalls) {
      const name = String(tc.function?.name || '').trim();
      if (!name) continue;
      let args = String(tc.function?.arguments || '').trim();
      if (!args) args = '{}';
      const item: ToolCall = { id: tc.id || `call_${n}`, type: tc.type || 'function', function: { name, arguments: args } };
      // Gemini 2.5 via endpoint OpenAI-compat exige thought_signature de volta nas partes functionCall.
      if (tc.thought_signature) {
        item.thought_signature = tc.thought_signature;
        item.extra_content = { ...(tc.extra_content || {}), google: { ...((tc.extra_content as any)?.google || {}), thought_signature: tc.thought_signature } };
      } else if (tc.extra_content) {
        item.extra_content = tc.extra_content;
      }
      out.push(item);
      n++;
    }
    return out;
  };

  try {
    resetTimer(ttftMs, 'ttft_timeout');
    const r = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({ ...payload, stream: true }),
      signal: ctrl.signal,
    });
    status = r.status;
    const ctype = (r.headers.get('content-type') || '').toLowerCase();

    if (!r.ok) {
      const text = await r.text().catch(() => '');
      let data: any = null;
      try { data = JSON.parse(text); } catch (_) { data = null; }
      const detail = typeof data?.error === 'string'
        ? data.error
        : (data?.error?.message || data?.message || text.slice(0, 180));
      return { ok: false, status, content: '', usage: null, finishReason: '', partial: false, error: `HTTP ${status} - ${detail}`, timedOut: false, toolCalls: [] };
    }

    // Provedor respondeu JSON direto (nao-streaming): usa o idle timeout (nao o TTFT),
    // pois a geracao inteira chega de uma vez antes do corpo ser lido.
    if (!ctype.includes('text/event-stream') || !r.body) {
      resetTimer(idleMs, 'idle_timeout');
      const text = await r.text();
      let data: any = null;
      try { data = JSON.parse(text); } catch (_) { data = null; }
      const msgObj = data?.choices?.[0]?.message || {};
      const c = String(msgObj?.content ?? '');
      const fr = String(data?.choices?.[0]?.finish_reason ?? '');
      addToolCalls(msgObj?.tool_calls);
      const normalized = normalizeToolCalls();
      const hasTools = normalized.length > 0;
      const capped = c.length > MAX_REPLY_CHARS;
      const finalContent = capped ? c.slice(0, MAX_REPLY_CHARS) : c;
      if (finalContent && onDelta) onDelta(finalContent);
      return {
        ok: !!finalContent.trim() || hasTools,
        status,
        content: finalContent,
        usage: data?.usage ?? null,
        finishReason: capped ? 'size_cap' : fr,
        partial: capped || fr === 'length',
        error: (finalContent.trim() || hasTools) ? '' : 'resposta sem texto',
        timedOut: false,
        toolCalls: normalized,
      };
    }

    // Leitura SSE em streaming com reset de inatividade por chunk
    const reader = r.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let sizeCapped = false;

    const processSseLine = (rawLine: string): boolean => {
      const line = rawLine.trim();
      if (!line || line.startsWith(':') || !line.startsWith('data:')) return false;
      const dataStr = line.slice(5).trim();
      if (dataStr === '[DONE]') return true;
      let obj: any = null;
      try { obj = JSON.parse(dataStr); } catch (_) { return false; }
      if (obj?.usage) usage = obj.usage;
      const ch = obj?.choices?.[0];
      if (!ch) return false;
      addToolCalls(ch?.delta?.tool_calls);
      addToolCalls(ch?.message?.tool_calls);
      const delta = ch?.delta?.content;
      if (typeof delta === 'string' && delta.length) {
        const room = MAX_REPLY_CHARS - content.length;
        const piece = delta.length > room ? delta.slice(0, Math.max(0, room)) : delta;
        if (piece.length) {
          content += piece;
          if (onDelta) onDelta(piece);
        }
        if (content.length >= MAX_REPLY_CHARS) {
          content = content.slice(0, MAX_REPLY_CHARS);
          sizeCapped = true;
          finishReason = 'size_cap';
          return true;
        }
      }
      if (ch?.finish_reason) finishReason = String(ch.finish_reason);
      return false;
    };

    while (true) {
      resetTimer(content.length ? idleMs : ttftMs, content.length ? 'idle_timeout' : 'ttft_timeout');
      const { value, done } = await reader.read();
      if (done) {
        buf += decoder.decode();
        if (buf.trim()) {
          for (const rawLine of buf.split('\n')) processSseLine(rawLine);
        }
        break;
      }
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      let sawDone = false;
      for (const rawLine of lines) {
        if (processSseLine(rawLine)) {
          sawDone = true;
          break;
        }
      }
      if (sizeCapped) {
        try { await reader.cancel(); } catch (_) {}
        break;
      }
      if (sawDone) break;
    }

    const normalized = normalizeToolCalls();
    const hasTools = normalized.length > 0;
    if (!content.trim() && !hasTools) {
      return { ok: false, status, content: '', usage, finishReason, partial: false, error: 'resposta sem texto', timedOut: false, toolCalls: [] };
    }
    const partial = sizeCapped || finishReason === 'length' || (!finishReason && content.length > 800);
    return { ok: true, status, content, usage, finishReason: finishReason || (partial ? 'truncated' : 'stop'), partial, error: '', timedOut: false, toolCalls: normalized };
  } catch (e) {
    const timedOut = abortReason === 'ttft_timeout' || abortReason === 'idle_timeout' || abortReason === 'time_budget' || (e instanceof Error && e.name === 'AbortError');
    // Preserva conteudo substancial ja gerado em vez de descartar todo o post!
    if (content.trim().length >= 500) {
      return {
        ok: true,
        status: status || 200,
        content,
        usage,
        finishReason: abortReason || 'time_budget',
        partial: true,
        error: '',
        timedOut,
        toolCalls: normalizeToolCalls(),
      };
    }
    const msg = abortReason
      ? `timeout (${abortReason})`
      : (e instanceof Error ? e.message : String(e));
    return { ok: false, status, content: '', usage: null, finishReason: '', partial: false, error: msg, timedOut, toolCalls: [] };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

type ToolRoundResult = {
  res: StreamResult;
  messages: any[];
  toolEvents: any[];
  usedTools: boolean;
};

// Converte historico de tool_calls/role:tool em texto simples para a rodada final sem tools.
// Evita provedores que rejeitam partes functionCall sem thought_signature (ex.: Gemini 2.5).
function flattenToolHistory(messages: any[]): any[] {
  const out: any[] = [];
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m?.role === 'assistant' && Array.isArray(m.tool_calls) && m.tool_calls.length) {
      const calls = m.tool_calls.map((tc: any) => {
        const fn = String(tc?.function?.name || 'ferramenta');
        const args = String(tc?.function?.arguments || '{}');
        return `[Chamada de ferramenta: ${fn} ${args}]`;
      }).join('\n');
      const base = String(m.content || '').trim();
      out.push({ role: 'assistant', content: base ? `${base}\n\n${calls}` : calls });
      const results: string[] = [];
      while (i + 1 < messages.length && messages[i + 1]?.role === 'tool') {
        i++;
        const tm = messages[i];
        results.push(`[Resultado da ferramenta ${String(tm.tool_call_id || '')}]\n${String(tm.content || '')}`);
      }
      if (results.length) out.push({ role: 'user', content: results.join('\n\n') });
      continue;
    }
    if (m?.role === 'tool') {
      out.push({ role: 'user', content: `[Resultado da ferramenta ${String(m.tool_call_id || '')}]\n${String(m.content || '')}` });
      continue;
    }
    out.push({ ...m });
  }
  return out;
}

// Executa o modelo com ferramentas MCP habilitadas (sem aprovacao manual).
// Ate 2 rodadas com ferramentas e 1 rodada final sem ferramentas para garantir resposta em texto.
async function callProviderWithTools(opts: {
  url: string;
  apiKey: string | undefined;
  basePayload: Record<string, unknown>;
  messages: any[];
  toolsPayload: any[];
  bindings: McpToolBinding[];
  deviceId: string;
  clientId: string;
  ttftMs: number;
  idleMs: number;
  deadlineMs: number;
  onDelta?: (delta: string) => void;
  onReset?: () => void;
  onTool?: (ev: Record<string, unknown>) => void;
}): Promise<ToolRoundResult> {
  const { url, apiKey, basePayload, toolsPayload, bindings, deviceId, clientId, ttftMs, idleMs, deadlineMs, onDelta, onReset, onTool } = opts;
  const messages = opts.messages.map((m) => ({ ...m }));
  let tools = Array.isArray(toolsPayload) ? [...toolsPayload] : [];
  const toolEvents: any[] = [];
  let usedTools = false;
  let totalCalls = 0;
  let lastRes: StreamResult | null = null;

  for (let round = 0; round < 3; round++) {
    const allowTools = round < 2 && totalCalls < 6 && tools.length > 0;
    // Na rodada final sem ferramentas, achata o historico de tool_calls em texto:
    // garante resposta final mesmo em provedores que exigem thought_signature (Gemini 2.5).
    const outgoingMessages = (!allowTools && usedTools) ? flattenToolHistory(messages) : messages;
    const payload: Record<string, unknown> = { ...basePayload, messages: outgoingMessages };
    if (allowTools) payload.tools = tools;
    let res = await callProviderStreaming(url, apiKey, payload, ttftMs, idleMs, deadlineMs, onDelta);
    // Alguns provedores/modelos nao aceitam o campo tools: tenta uma vez sem ferramentas.
    if (!res.ok && allowTools && !usedTools && (res.status === 400 || res.status === 422)) {
      tools = [];
      res = await callProviderStreaming(url, apiKey, { ...basePayload, messages }, ttftMs, idleMs, deadlineMs, onDelta);
    } else if (!res.ok && (res.status === 400 || res.status === 422) && messages.some((m) => m?.role === 'tool' || (m?.role === 'assistant' && Array.isArray(m.tool_calls)))) {
      // Fallback robusto: reenvia sem tools e com historico achatado em texto.
      tools = [];
      res = await callProviderStreaming(url, apiKey, { ...basePayload, messages: flattenToolHistory(messages) }, ttftMs, idleMs, deadlineMs, onDelta);
    }
    lastRes = res;
    if (!res.ok) return { res, messages, toolEvents, usedTools };
    const calls = Array.isArray(res.toolCalls) ? res.toolCalls : [];
    if (!allowTools || !calls.length) return { res, messages, toolEvents, usedTools };

    usedTools = true;
    if (res.content.trim() && onReset) onReset();
    messages.push({ role: 'assistant', content: res.content || '', tool_calls: calls });
    for (const call of calls) {
      if (totalCalls >= 6) break;
      totalCalls++;
      const fn = String(call?.function?.name || '');
      const binding = bindings.find((b) => b.fnName === fn);
      let args: Record<string, unknown> = {};
      let argErr = '';
      if (!binding) {
        argErr = `Ferramenta MCP desconhecida: ${fn}`;
      } else {
        const rawArgs = String(call?.function?.arguments || '{}').trim() || '{}';
        try {
          const parsed = JSON.parse(rawArgs);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) argErr = 'Argumentos devem ser um objeto JSON';
          else args = parsed;
        } catch (_) {
          argErr = 'Argumentos JSON invalidos';
        }
      }
      const t0 = Date.now();
      let toolResult: McpExecResult;
      if (argErr || !binding) {
        toolResult = {
          ok: false,
          isError: true,
          content: [{ type: 'text', text: `ERRO: ${argErr || 'Ferramenta MCP desconhecida'}` }],
          images: [],
          structuredContent: undefined,
          ms: 0,
        };
      } else {
        const left = deadlineMs - Date.now();
        const timeout = Math.max(5000, Math.min(25000, left - 6000));
        toolResult = await executeMcpToolForChat(deviceId, clientId, binding.serverId, binding.toolName, args, timeout);
      }
      const toolContent = buildMcpToolResultForModel(toolResult, binding?.serverId || 'mcp', binding?.toolName || fn);
      messages.push({ role: 'tool', tool_call_id: call.id || `call_${totalCalls}`, content: toolContent.slice(0, 12000) });
      const ev = {
        call_id: call.id || '',
        fn,
        server_id: binding?.serverId || '',
        tool: binding?.toolName || fn,
        ok: toolResult.ok,
        ms: toolResult.ms || (Date.now() - t0),
      };
      toolEvents.push(ev);
      try { onTool?.(ev); } catch (_) { /* ignora */ }
    }
  }
  return {
    res: lastRes || { ok: false, status: 0, content: '', usage: null, finishReason: '', partial: false, error: 'limite de ferramentas excedido', timedOut: false, toolCalls: [] },
    messages,
    toolEvents,
    usedTools,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);
  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const device = auth.device;

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }
  const messages = Array.isArray(body.messages) ? body.messages : [];
  if (!messages.length) return json({ ok: false, error: 'messages e obrigatorio' }, 400);
  if (!messages.some((m: any) => m?.role === 'system')) {
    messages.unshift({
      role: 'system',
      content:
        'Responda como uma pessoa real: natural, direta e humana. Responda apenas ao que foi perguntado. ' +
        'Nunca mencione regras, instrucoes, prompt, formato, audio, marcadores ou bastidores. ' +
        'Ao terminar, pare sem ofertas de continuacao.',
    });
  }

  // Anexos de imagem colados no prompt: marcador [[canalqb_img:<fileId>]] no ultimo usuario.
  let hasImage = false;
  const lastUserIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i]?.role === 'user') return i;
    }
    return -1;
  })();
  if (lastUserIdx >= 0) {
    const lastTxt = contentToText(messages[lastUserIdx]?.content);
    try {
      const uiue = interpretIntent(lastTxt);
      let dir = buildUiueSystemDirective(uiue, 'chat');
      const h2 = composeTaskHarnessDirective(uiue);
      if (h2) dir += '\n\n' + h2;
      if (uiue.primary_capability?.category === 'portals_auth' || uiue.primary_capability?.category === 'tickets_support' || /\b(?:portal|portais|chamado|chamados|incidente|incidentes|serie|zebra|xerox|lexmark|resumo\s+diario|webmail|email|nextcloud)\b/i.test(lastTxt) || /\b(?:99|7020|4620|XX|XZ)[A-Za-z0-9]{6,14}\b/i.test(lastTxt)) {
        const brief = await loadDailyPortalBriefing(device.id, 8);
        if (brief.prompt_context) dir += '\n\n' + brief.prompt_context;
      }
      if (uiue.primary_capability?.category === 'tickets_support' || /\b(?:chamado|chamados|incidente|incidentes|protocolo|zebra|xerox|lexmark|impressora)\b/i.test(lastTxt) || /\b(?:99|7020|4620|XX|XZ)[A-Za-z0-9]{6,14}\b/i.test(lastTxt)) {
        const tkCtx = await loadUserTicketsContextForAi(device.id, String(body.client_id || ''), lastTxt);
        if (tkCtx) dir += '\n\n' + tkCtx;
      }
      const mapsHit = detectMapsIntent(lastTxt);
      if (mapsHit.isMaps && mapsHit.query && !body.long_task) {
        try {
          const qm = await checkAndRecordMapsQuota(device.id, String(body.client_id || ''), 'chat_query', mapsHit.query);
          if (qm.allowed) {
            const mRes = await runMapsNaturalQuery(mapsHit.query);
            const mFmt = formatMapsAnswerPtBr(mRes);
            if (mFmt) {
              dir += '\n\n[Consulta real de Mapa / Google Maps verificada — use estes dados exatos e inclua os links do Google Maps na resposta]\n' + mFmt;
            }
          }
        } catch (_) {}
      } else if (uiue.primary_capability?.capability_id === 'web_research' && uiue.confidence >= 70 && !body.long_task) {
        const ws = await searchWebKeyless(lastTxt, 5);
        const wsCtx = formatWebSearchContext(lastTxt, ws.results);
        if (wsCtx) dir += '\n\n' + wsCtx;
      }
      const sysIdx = messages.findIndex((m: any) => m?.role === 'system');
      if (sysIdx >= 0) messages[sysIdx].content = `${String(messages[sysIdx].content || '')}\n\n${dir}`;
      else messages.unshift({ role: 'system', content: dir });
    } catch (_) {}
    const imgIds = extractImageIds(lastTxt);
    if (imgIds.length) {
      const { parts, errors } = await loadDriveImages(device.id, String(body.client_id || 'default'), imgIds);
      if (!parts.length) {
        return json({ ok: false, error: `Nao foi possivel carregar a imagem anexada: ${errors.join('; ') || 'erro desconhecido'}` }, 400);
      }
      hasImage = true;
      let clean = stripImageMarkers(lastTxt) || 'Analise a imagem anexada.';
      if (errors.length) clean += `\n\n[Observacao: ${errors.length} imagem(ns) anexada(s) nao pode(ram) ser carregada(s): ${errors.join('; ')}]`;
      messages[lastUserIdx] = { ...messages[lastUserIdx], content: [{ type: 'text', text: clean }, ...parts] };
    }
  }
  for (let i = 0; i < messages.length; i++) {
    if (i === lastUserIdx) continue;
    const c = messages[i]?.content;
    if (typeof c === 'string' && c.includes('[[canalqb_img:')) {
      messages[i] = { ...messages[i], content: stripImageMarkers(c) || '[imagem anexada]' };
    }
  }

  // Plugin NotebookLM / Analise multimodal de videos (YouTube / Facebook / Instagram / TikTok / MP4)
  if (lastUserIdx >= 0 && body.skip_video_describe !== true) {
    const lastRawVid = contentToText(messages[lastUserIdx]?.content);
    const lastCleanVid = stripImageMarkers(lastRawVid);
    if (lastCleanVid && detectVideoDescribeIntent(lastCleanVid).matched) {
      const vidCid = cleanClientId(String(body.client_id || 'default'));
      if (body.stream === true) {
        const enc = new TextEncoder();
        const t0 = Date.now();
        const stream = new ReadableStream({
          async start(controller) {
            const emitRaw = (txt: string) => { try { controller.enqueue(enc.encode(txt)); } catch (_) {} };
            const emit = (obj: Record<string, unknown>) => emitRaw(`data: ${JSON.stringify(obj)}\n\n`);
            emitRaw(`: ${' '.repeat(256)}\n\n`);
            emit({ type: 'status', stage: 'notebooklm', message: 'Analisando video...' });
            const hb = setInterval(() => emitRaw(': keepalive\n\n'), 4000);
            try {
              const vidRes = await runNotebookLmVideoAnalysis({
                deviceId: device.id,
                clientId: vidCid,
                prompt: lastCleanVid,
              });
              const reply = vidRes?.reply || 'Nao foi possivel descrever o video agora.';
              await log(device.id, vidRes?.ok ? 'info' : 'warn', 'plugin-notebooklm-video', {
                ok: !!vidRes?.ok,
                source: vidRes?.source || '',
                model: vidRes?.model || '',
                ms: Date.now() - t0,
              });
              emit({ type: 'delta', d: reply, chars: reply.length });
              emit({
                type: 'done',
                ok: true,
                provider: 'notebooklm',
                model: vidRes?.model || 'plugin-notebooklm',
                partial: false,
                finish_reason: 'stop',
                chars: reply.length,
                ms: Date.now() - t0,
              });
            } catch (ve) {
              const errMsg = ve instanceof Error ? ve.message : String(ve);
              await log(device.id, 'warn', 'plugin-notebooklm-video falhou', { error: errMsg });
              emit({ type: 'done', ok: false, error: `Falha ao analisar video: ${errMsg.slice(0, 160)}` });
            } finally {
              clearInterval(hb);
              try { controller.close(); } catch (_) {}
            }
          },
        });
        return new Response(stream, {
          status: 200,
          headers: {
            ...cors,
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'X-Accel-Buffering': 'no',
          },
        });
      }
      try {
        const t0 = Date.now();
        const vidRes = await runNotebookLmVideoAnalysis({
          deviceId: device.id,
          clientId: vidCid,
          prompt: lastCleanVid,
        });
        if (vidRes && vidRes.handled) {
          const reply = vidRes.reply || 'Nao foi possivel descrever o video agora.';
          await log(device.id, vidRes.ok ? 'info' : 'warn', 'plugin-notebooklm-video', {
            ok: vidRes.ok,
            source: vidRes.source,
            model: vidRes.model,
            ms: Date.now() - t0,
          });
          return json({
            ok: true,
            provider: 'notebooklm',
            model: vidRes.model || 'plugin-notebooklm',
            content: reply,
            partial: false,
            finish_reason: 'stop',
          });
        }
      } catch (ve) {
        await log(device.id, 'warn', 'plugin-notebooklm-video falhou', { error: ve instanceof Error ? ve.message : String(ve) });
      }
    }
  }

  // Motor de imagens/video: pesquisa na internet ou geracao por IA quando o usuario pede.
  // Usa os fornecedores/tokens do usuario e, como fallback, os tokens do admin compartilhados.
  if (lastUserIdx >= 0 && body.skip_image_engine !== true) {
    const lastRaw = contentToText(messages[lastUserIdx]?.content);
    const lastClean = stripImageMarkers(lastRaw);
    if (lastClean) {
      try {
        const imgCid = cleanClientId(String(body.client_id || 'default'));
        const imgRes = await runImageIntent(device.id, imgCid, lastClean, { hasImage });
        if (imgRes && imgRes.handled) {
          const reply =
            cleanHumanReply(imgRes.reply || imgRes.message || 'Nao foi possivel obter a imagem agora.') ||
            'Nao foi possivel obter a imagem agora.';
          await log(device.id, imgRes.ok ? 'info' : 'warn', 'image-engine', {
            mode: imgRes.mode,
            ok: imgRes.ok,
            provider: imgRes.provider || '',
            model: imgRes.model || '',
            error: imgRes.ok ? '' : String(imgRes.error || '').slice(0, 200),
          });
          const meta = {
            mode: imgRes.mode,
            media_type: imgRes.mediaType || (imgRes.mode === 'video' ? 'video' : 'image'),
            file_id: imgRes.fileId || '',
            provider: imgRes.provider || '',
            provider_name: imgRes.providerName || '',
            model: imgRes.model || '',
            title: imgRes.title || '',
            author: imgRes.author || '',
            license: imgRes.license || '',
            source_url: imgRes.sourceUrl || '',
            page_url: imgRes.pageUrl || '',
          };
          if (body.stream === true) {
            const enc = new TextEncoder();
            const t0 = Date.now();
            const stream = new ReadableStream({
              start(controller) {
                const emitRaw = (txt: string) => { try { controller.enqueue(enc.encode(txt)); } catch (_) {} };
                const emit = (obj: Record<string, unknown>) => emitRaw(`data: ${JSON.stringify(obj)}\n\n`);
                emitRaw(`: ${' '.repeat(256)}\n\n`);
                emit({ type: 'status', stage: imgRes.mode === 'video' ? 'video' : 'image', mode: imgRes.mode, provider: imgRes.provider || '' });
                emit({ type: 'delta', d: reply, chars: reply.length });
                emit({
                  type: 'done',
                  ok: true,
                  provider: 'image-engine',
                  model: imgRes.model || imgRes.provider || 'image',
                  partial: false,
                  finish_reason: 'stop',
                  chars: reply.length,
                  ms: Date.now() - t0,
                  image: meta,
                });
                try { controller.close(); } catch (_) {}
              },
            });
            return new Response(stream, {
              status: 200,
              headers: {
                ...cors,
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                'X-Accel-Buffering': 'no',
              },
            });
          }
          return json({
            ok: true,
            provider: 'image-engine',
            model: imgRes.model || imgRes.provider || 'image',
            content: reply,
            partial: false,
            finish_reason: 'stop',
            image: meta,
          });
        }
      } catch (e) {
        await log(device.id, 'warn', 'image-engine falhou', { error: e instanceof Error ? e.message : String(e) });
      }
    }
  }

  // Modo documento (Master Rules 9.6): injeta o texto integral do Prompt Mestre
  // no system prompt, pois o ESP32 nao comporta os ~84 KB do documento completo.
  let docMode = false;
  try {
    const sysIdx = messages.findIndex((m: any) => m?.role === 'system');
    const sysText = sysIdx >= 0 ? contentToText(messages[sysIdx]?.content) : '';
    const lastUserText = lastUserIdx >= 0 ? contentToText(messages[lastUserIdx]?.content) : '';
    if (isDocMode(sysText, lastUserText)) {
      docMode = true;
      const docUrl = extractDocFormatUrl(sysText);
      const mr = await getMasterRulesText(docUrl);
      const newSys = buildDocSystemPrompt(sysText, mr.text, lastUserText);
      if (sysIdx >= 0) messages[sysIdx] = { ...messages[sysIdx], content: newSys };
      else messages.unshift({ role: 'system', content: newSys });
      await log(device.id, 'info', 'master rules 9.6 injetado no system prompt', {
        version: mr.version,
        source: mr.source,
        chars: mr.text.length,
        doc_id: docFormatDocId(docUrl),
      });
    }
  } catch (e) {
    await log(device.id, 'warn', 'falha ao injetar master rules 9.6', {
      error: e instanceof Error ? e.message : String(e),
    });
  }

  const { isLong, explicitLong } = detectLongTask(body, messages, docMode);
  // Orcamento seguro: 84s quando cliente envia long_task (FW 0.8.29 timeout 95s / Cloudflare 100s);
  // 62s/52s para respostas normais (FW 0.8.29 timeout 75s). O idle timeout foi ampliado
  // (40s em tarefas longas / 30s no chat normal) para modelos que fazem pausas longas
  // entre tokens (raciocinio) nao serem abortados e cair em fallback ate esgotar o tempo.
  const totalBudgetMs = explicitLong ? 84000 : (isLong ? 62000 : 52000);
  const ttftPrimaryMs = isLong ? 24000 : 15000;
  const ttftFallbackMs = isLong ? 18000 : 12000;
  const idleMs = isLong ? 40000 : 30000;

  const cid = String(body.client_id || 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'default';
  const mcpServerId = String(body.mcp_server_id || '').trim().replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 64);
  const mcpServerName = String(body.mcp_server_name || '').trim().slice(0, 120);
  const { data: providers } = await db.from('ai_providers').select('*').eq('is_active', true);
  const { data: models } = await db.from('ai_models').select('*').eq('status', 'active');
  const { data: userCreds } = await db
    .from('user_model_credentials')
    .select('id, provider_id, encrypted_key, client_id, created_at')
    .eq('user_id', device.id)
    .eq('is_active', true)
    .order('created_at', { ascending: true })
    .order('id', { ascending: true });
  // Cada provedor pode ter varias chaves (mais antiga primeiro). A decifragem e
  // preguicosa: so decifra as chaves do provedor quando ele for realmente tentado.
  // Chaves cadastradas pelo admin no dispositivo valem para qualquer sessao/client_id:
  // priorizamos as do client_id atual e depois usamos as demais do mesmo dispositivo.
  const orderedCreds = [
    ...(userCreds || []).filter((c: any) => String(c?.client_id || '') === cid),
    ...(userCreds || []).filter((c: any) => String(c?.client_id || '') !== cid),
  ];
  const userEncByProv = new Map<string, string[]>();
  for (const c of orderedCreds) {
    if (!c?.encrypted_key) continue;
    const arr = userEncByProv.get(c.provider_id) || [];
    arr.push(String(c.encrypted_key));
    userEncByProv.set(c.provider_id, arr);
  }
  const decryptedByProv = new Map<string, string[]>();
  const resolveKeys = async (p: any): Promise<string[]> => {
    if (p.auth_type === 'none') return [];
    const cached = decryptedByProv.get(p.id);
    if (cached) return cached;
    const out: string[] = [];
    const seenKeys = new Set<string>();
    for (const enc of userEncByProv.get(p.id) || []) {
      const key = await decryptUserSecret(enc);
      if (key && !seenKeys.has(key)) {
        seenKeys.add(key);
        out.push(key);
      }
    }
    if (!out.length) {
      const env = KEY_ENV[p.slug];
      const envKey = env ? Deno.env.get(env) : '';
      if (envKey) out.push(envKey);
    }
    decryptedByProv.set(p.id, out);
    return out;
  };
  const provBySlug = new Map<string, any>((providers || []).map((p: any) => [p.slug, p]));
  const provById = new Map<string, any>((providers || []).map((p: any) => [p.id, p]));
  const PROVIDER_RANK = ['gemini', 'tokenrouter', 'nvidia_nim', 'openrouter', 'deepseek', 'deepinfra', 'ollama_cloud', 'ollama_local'];
  const providerRank = (slug: string) => {
    const i = PROVIDER_RANK.indexOf(slug);
    return i < 0 ? 999 : i;
  };
  // O mesmo model_id pode existir em mais de um provedor (ex.: TokenRouter e OpenRouter).
  // Guardamos todos os registros para tentar o provedor preferido e cair no alternativo se falhar.
  const modelsById = new Map<string, any[]>();
  for (const m of models || []) {
    const id = String(m?.model_id || '');
    if (!id) continue;
    const arr = modelsById.get(id) || [];
    arr.push(m);
    modelsById.set(id, arr);
  }
  for (const [id, arr] of modelsById) {
    arr.sort((a: any, b: any) => {
      const fa = a.is_free ? 0 : 1;
      const fb = b.is_free ? 0 : 1;
      if (fa !== fb) return fa - fb;
      const ra = providerRank(String(provById.get(a.provider_id)?.slug || ''));
      const rb = providerRank(String(provById.get(b.provider_id)?.slug || ''));
      if (ra !== rb) return ra - rb;
      return String(a.provider_id || '').localeCompare(String(b.provider_id || ''));
    });
    modelsById.set(id, arr);
  }

  const hasKey = (p: any) => {
    if (p.auth_type === 'none') return true;
    if ((userEncByProv.get(p.id) || []).length > 0) return true;
    const env = KEY_ENV[p.slug];
    return !!(env && Deno.env.get(env));
  };

  const candidates: Candidate[] = [];
  const seen = new Set<string>();
  const addOne = (modelId: string, provider: any) => {
    if (!provider || !hasKey(provider)) return;
    if (hasImage && !VISION_MODEL_RE.test(modelId)) return;
    const label = `${provider.slug}/${modelId}`;
    if (seen.has(label) || (downUntil.get(label) || 0) > Date.now()) return;
    seen.add(label);
    candidates.push({ provider, modelId, label });
  };
  const add = (modelId: string, providerSlug?: string) => {
    if (providerSlug) {
      const provider = provBySlug.get(providerSlug);
      if (provider) addOne(modelId, provider);
      return;
    }
    for (const row of modelsById.get(modelId) || []) {
      addOne(modelId, provById.get(row.provider_id));
    }
  };

  const wanted = String(body.model || '').trim();
  if (wanted) add(wanted);                               // 1. modelo escolhido pelo usuario
  for (const x of FAST_FALLBACKS) add(x.model, x.provider); // 2. fallbacks rapidos e estaveis
  for (const id of CHAIN) add(id);                       // 3. demais modelos do catalogo

  if (!candidates.length) {
    return json({ ok: false, error: hasImage ? 'nenhum modelo com suporte a imagens disponivel no momento; tente em alguns minutos' : 'nenhum provedor/modelo disponivel no momento; tente em alguns minutos' }, 502);
  }

  const payloadBase: Record<string, unknown> = { messages };
  if (body.temperature !== undefined) payloadBase.temperature = Number(body.temperature);
  let maxTok = body.max_tokens !== undefined ? Number(body.max_tokens) : 3200;
  if (!Number.isFinite(maxTok) || maxTok < 64) maxTok = 3200;
  if (isLong && maxTok <= 3200) maxTok = 6000;
  if (maxTok > 8192) maxTok = 8192;
  payloadBase.max_tokens = maxTok;
  if (body.top_p !== undefined) payloadBase.top_p = Number(body.top_p);

  // Ferramentas MCP: somente em conversa normal (sem tarefa longa) e se o cliente nao desativar.
  const toolsAllowed = body.use_tools !== false && !isLong && !explicitLong;
  let mcpBindings: McpToolBinding[] = [];
  if (toolsAllowed) {
    try {
      mcpBindings = await getMcpToolsForChat(device.id, cid, mcpServerId || undefined);
    } catch (_) {
      mcpBindings = [];
    }
  }
  const toolsPayload = mcpBindings.map((b) => ({
    type: 'function',
    function: {
      name: b.fnName,
      description: String(b.description || b.toolName).slice(0, 1024),
      parameters: b.parameters && typeof b.parameters === 'object' ? b.parameters : { type: 'object', properties: {} },
    },
  }));

  if (mcpServerId) {
    const label = mcpServerName || mcpServerId;
    let note = `\n\n[Vinculo MCP] Esta sessao foi criada a partir do servidor MCP "${label}" (id: ${mcpServerId}). Use somente as ferramentas desse servidor MCP; se a ferramenta necessaria nao estiver disponivel, informe o usuario com honestidade.`;
    if (!mcpBindings.length) {
      note += ' No momento este servidor nao esta conectado ou nao possui ferramentas automaticas habilitadas; avise o usuario para reconectar em Configuracoes > MCP.';
    }
    const sysIdx = messages.findIndex((m: any) => m?.role === 'system');
    if (sysIdx >= 0 && typeof messages[sysIdx].content === 'string') {
      messages[sysIdx] = { ...messages[sysIdx], content: messages[sysIdx].content + note };
    } else {
      messages.unshift({ role: 'system', content: note.trim() });
    }
  }

  const started = Date.now();
  const deadline = started + totalBudgetMs;
  const attempts: string[] = [];
  let lastError = 'falha desconhecida';
  const wantStream = body.stream === true;

  if (wantStream) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        const emitRaw = (txt: string) => {
          if (closed) return;
          try { controller.enqueue(encoder.encode(txt)); } catch (_) { closed = true; }
        };
        const emit = (obj: Record<string, unknown>) => emitRaw(`data: ${JSON.stringify(obj)}\n\n`);

        // Padding inicial para desabilitar buffering intermediario (Deno/ESP32/Cloudflare)
        emitRaw(`: ${' '.repeat(256)}\n\n`);
        emit({ type: 'status', stage: 'connecting', long_task: isLong });

        for (let i = 0; i < candidates.length; i++) {
          if (closed) break;
          const c = candidates[i];
          const remaining = deadline - Date.now();
          if (remaining < 4000) {
            lastError = 'orcamento de tempo esgotado';
            break;
          }
          const ttft = Math.min(i === 0 ? ttftPrimaryMs : ttftFallbackMs, remaining - 1000);
          const url = `${String(c.provider.base_url).replace(/\/+$/, '')}/chat/completions`;
          const allKeys = await resolveKeys(c.provider);
          const keySlots: (string | undefined)[] = c.provider.auth_type === 'none' ? [undefined] : allKeys;
          const nowKey = Date.now();
          const usableKeys = keySlots.filter((k) => k === undefined || (keyDownUntil.get(keyTag(c.provider.id, k)) || 0) <= nowKey);
          if (!usableKeys.length) {
            attempts.push(`${c.label} -> chaves em cooldown`);
            continue;
          }
          const t0 = Date.now();

          const reqPayload: Record<string, unknown> = { ...payloadBase, model: c.modelId };
          if (c.provider.slug === 'gemini' && isLong) {
            reqPayload.max_tokens = Math.max(Number(payloadBase.max_tokens || 6000), 16384);
            if (/gemini-2\.5/i.test(c.modelId)) reqPayload.reasoning_effort = 'low';
          }

          emit({ type: 'status', stage: 'connecting', provider: c.provider.slug, model: c.modelId });

          let pendingDelta = '';
          let lastFlush = Date.now();
          let emittedChars = 0;
          const flushDelta = (force = false) => {
            if (!pendingDelta) return;
            const now = Date.now();
            if (force || pendingDelta.length >= 48 || (now - lastFlush) >= 85) {
              emittedChars += pendingDelta.length;
              emit({ type: 'delta', d: pendingDelta, chars: emittedChars });
              pendingDelta = '';
              lastFlush = now;
            }
          };

          let res: StreamResult | null = null;
          let toolRes: ToolRoundResult | null = null;
          for (let ki = 0; ki < usableKeys.length; ki++) {
            const apiKey = usableKeys[ki];
            const keyLabel = usableKeys.length > 1 ? ` chave ${ki + 1}/${usableKeys.length}` : '';
            const tr = await callProviderWithTools({
              url,
              apiKey,
              basePayload: reqPayload,
              messages,
              toolsPayload,
              bindings: mcpBindings,
              deviceId: device.id,
              clientId: cid,
              ttftMs: ttft,
              idleMs,
              deadlineMs: deadline - 500,
              onDelta: (piece) => {
                pendingDelta += piece;
                flushDelta(false);
              },
              onReset: () => {
                flushDelta(true);
                emit({ type: 'reset' });
                emittedChars = 0;
              },
              onTool: (ev) => emit({ type: 'status', stage: 'tools', tool: ev.tool, server_id: ev.server_id, ok: ev.ok }),
            });
            res = tr.res;
            toolRes = tr;
            flushDelta(true);
            if (res.ok) break;
            attempts.push(`${c.label}${keyLabel} -> ${res.error.slice(0, 60)}`);
            if (apiKey !== undefined && isKeyFailure(res.status, res.error)) {
              keyDownUntil.set(keyTag(c.provider.id, apiKey), Date.now() + keyCooldownMs(res.status, res.error));
              await log(device.id, 'warn', 'ai-router chave falhou; tentando proxima chave', {
                model: c.label,
                key_index: ki + 1,
                keys_total: usableKeys.length,
                status: res.status,
                stream: true,
                detail: res.error.slice(0, 300),
              });
              if (emittedChars > 0) {
                emit({ type: 'reset' });
                emittedChars = 0;
              }
              if (ki + 1 < usableKeys.length) {
                emit({ type: 'status', stage: 'connecting', provider: c.provider.slug, model: c.modelId, key_index: ki + 2 });
                continue;
              }
            }
            break;
          }

          if (res?.ok && toolRes) {
            await log(device.id, 'info', 'ai-router ok', {
              provider: c.provider.slug,
              model: c.modelId,
              ms: Date.now() - t0,
              long_task: isLong,
              stream: true,
              partial: res.partial,
              finish_reason: res.finishReason,
              chars: res.content.length,
              attempts,
              usage: res.usage ?? null,
              mcp_tools: toolRes.toolEvents,
            });
            emit({
              type: 'done',
              ok: true,
              provider: c.provider.slug,
              model: c.modelId,
              partial: res.partial,
              finish_reason: res.finishReason || 'stop',
              chars: res.content.length,
              ms: Date.now() - started,
              mcp_tools: toolRes.toolEvents,
            });
            try { controller.close(); } catch (_) {}
            closed = true;
            return;
          }

          if (emittedChars > 0) {
            emit({ type: 'reset' });
          }
          lastError = `${c.label}: ${res?.error || 'falha desconhecida'}`;
          downUntil.set(c.label, Date.now() + (res?.timedOut ? COOLDOWN_TIMEOUT_MS : COOLDOWN_ERROR_MS));
          await log(device.id, 'warn', 'ai-router fallback', {
            model: c.label,
            status: res?.status,
            timed_out: res?.timedOut,
            stream: true,
            detail: (res?.error || '').slice(0, 300),
          });
        }

        await log(device.id, 'error', 'ai-router esgotou todos os modelos', { attempts, error: lastError, long_task: isLong, stream: true });
        emit({ type: 'done', ok: false, error: lastError, attempts });
        try { controller.close(); } catch (_) {}
        closed = true;
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        ...cors,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    });
  }

  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i];
    const remaining = deadline - Date.now();
    if (remaining < 4000) {
      lastError = 'orcamento de tempo esgotado';
      break;
    }
    const ttft = Math.min(i === 0 ? ttftPrimaryMs : ttftFallbackMs, remaining - 1000);
    const url = `${String(c.provider.base_url).replace(/\/+$/, '')}/chat/completions`;
    const allKeys = await resolveKeys(c.provider);
    const keySlots: (string | undefined)[] = c.provider.auth_type === 'none' ? [undefined] : allKeys;
    const nowKey = Date.now();
    const usableKeys = keySlots.filter((k) => k === undefined || (keyDownUntil.get(keyTag(c.provider.id, k)) || 0) <= nowKey);
    if (!usableKeys.length) {
      attempts.push(`${c.label} -> chaves em cooldown`);
      continue;
    }
    const t0 = Date.now();

    const reqPayload: Record<string, unknown> = { ...payloadBase, model: c.modelId };
    // Gemini 2.5 contabiliza tokens de pensamento (thinking) dentro de max_tokens;
    // em tarefas extensas, amplia max_tokens e usa reasoning_effort baixo para nao cortar o texto.
    if (c.provider.slug === 'gemini' && isLong) {
      reqPayload.max_tokens = Math.max(Number(payloadBase.max_tokens || 6000), 16384);
      if (/gemini-2\.5/i.test(c.modelId)) reqPayload.reasoning_effort = 'low';
    }

    let res: StreamResult | null = null;
    let toolRes: ToolRoundResult | null = null;
    for (let ki = 0; ki < usableKeys.length; ki++) {
      const apiKey = usableKeys[ki];
      const keyLabel = usableKeys.length > 1 ? ` chave ${ki + 1}/${usableKeys.length}` : '';
      const tr = await callProviderWithTools({
        url,
        apiKey,
        basePayload: reqPayload,
        messages,
        toolsPayload,
        bindings: mcpBindings,
        deviceId: device.id,
        clientId: cid,
        ttftMs: ttft,
        idleMs,
        deadlineMs: deadline - 500,
      });
      res = tr.res;
      toolRes = tr;
      if (res.ok) break;
      attempts.push(`${c.label}${keyLabel} -> ${res.error.slice(0, 60)}`);
      if (apiKey !== undefined && isKeyFailure(res.status, res.error)) {
        keyDownUntil.set(keyTag(c.provider.id, apiKey), Date.now() + keyCooldownMs(res.status, res.error));
        await log(device.id, 'warn', 'ai-router chave falhou; tentando proxima chave', {
          model: c.label,
          key_index: ki + 1,
          keys_total: usableKeys.length,
          status: res.status,
          detail: res.error.slice(0, 300),
        });
        if (ki + 1 < usableKeys.length) continue;
      }
      break;
    }

    if (res?.ok && toolRes) {
      await log(device.id, 'info', 'ai-router ok', {
        provider: c.provider.slug,
        model: c.modelId,
        ms: Date.now() - t0,
        long_task: isLong,
        partial: res.partial,
        finish_reason: res.finishReason,
        chars: res.content.length,
        attempts,
        usage: res.usage ?? null,
        mcp_tools: toolRes.toolEvents,
      });
      return json({
        ok: true,
        provider: c.provider.slug,
        model: c.modelId,
        content: cleanHumanReply(res.content) || res.content,
        partial: res.partial,
        finish_reason: res.finishReason || 'stop',
        usage: res.usage ?? null,
        ms: Date.now() - started,
        attempts,
        mcp_tools: toolRes.toolEvents,
      });
    }

    lastError = `${c.label}: ${res?.error || 'falha desconhecida'}`;
    downUntil.set(c.label, Date.now() + (res?.timedOut ? COOLDOWN_TIMEOUT_MS : COOLDOWN_ERROR_MS));
    await log(device.id, 'warn', 'ai-router fallback', {
      model: c.label,
      status: res?.status,
      timed_out: res?.timedOut,
      detail: (res?.error || '').slice(0, 300),
    });
  }

  await log(device.id, 'error', 'ai-router esgotou todos os modelos', { attempts, error: lastError, long_task: isLong });
  return json({ ok: false, error: lastError, attempts }, 502);
});
