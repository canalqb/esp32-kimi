// doc-job: orquestrador em segundo plano da criacao de documentos Master Rules 9.6.
// Fluxo: ancora (plano) -> HTML parte 1/2 -> metadados MD -> thumbnails JSON ->
// validacao -> reparo direcionado -> entrega. Cada etapa e salva em esp32.doc_jobs
// (checkpoint) e pode continuar em uma nova invocacao, sem depender do timeout do ESP32.
//
// POST { action: 'start'|'status'|'result'|'cancel'|'continue'|'list', ... }
// Autenticacao: token do dispositivo (Authorization: Bearer <token>).

import { authDevice, cors, db, json, log } from '../_shared/util.ts';
import { ensureDriveStructure, getDriveAuth, upsertDriveTextFile } from '../_shared/drive.ts';
import {
  cleanGraphVersion,
  decryptWhatsappSecret,
  sendWhatsAppDocument,
  sendWhatsAppImage,
  sendWhatsAppText,
} from '../_shared/whatsapp.ts';
import {
  extractThumbnailPrompts,
  generateImage,
  loadDriveImageBytes,
} from '../_shared/image_engine.ts';
import { DEFAULT_DOC_FORMAT_URL, getMasterRulesText, trimMasterRules } from '../_shared/master_rules.ts';
import { completeLong, type LlmMessage, type LlmResult } from '../_shared/doc_llm.ts';
import {
  docCanonicalName,
  docEnsureHtmlSignature,
  docExtractJsonObject,
  docFileComplete,
  docFormatFiles,
  docHtmlLooksComplete,
  docHtmlVisibleText,
  docIssuesByKind,
  docJsonLooksComplete,
  docMdLooksComplete,
  docNormalizeMd,
  docParseFences,
  docSalvageHtml,
  docValidateFiles,
  docValidationScore,
  type DocFiles,
  type DocValidation,
} from '../_shared/doc_validate.ts';
import {
  anchorSummary,
  buildAnchorSystemPrompt,
  buildAnchorUserPrompt,
  buildHtmlAppendUserPrompt,
  buildHtmlContinueUserPrompt,
  buildHtmlFullRepairUserPrompt,
  buildHtmlH1UserPrompt,
  buildHtmlPartSystemPrompt,
  buildHtmlPartUserPrompt,
  buildHtmlSourcesUserPrompt,
  buildJsonRepairUserPrompt,
  buildJsonSystemPrompt,
  buildJsonUserPrompt,
  buildMdRepairUserPrompt,
  buildMdSystemPrompt,
  buildMdUserPrompt,
  fallbackAnchor,
  normalizeAnchor,
  type DocAnchor,
} from '../_shared/doc_anchor.ts';

const INVOCATION_BUDGET_MS = 105000;
const LEASE_MS = 180000;
const MAX_REPAIR_ROUNDS = 3;
const MAX_JOB_ATTEMPTS = 4;
const HTML_PART_MAX_TOKENS = 16384;
const MD_MAX_TOKENS = 16384;
const JSON_MAX_TOKENS = 8192;
const RESULT_CHUNK_DEFAULT = 18000;
const RESULT_CHUNK_MAX = 24000;

type WhatsappDeliveryConfig = {
  phone_number_id: string;
  target: string;
  recipient_type: 'individual' | 'group';
  graph_ver: string;
  owner_email: string;
  person_name: string;
  message_row_id?: string;
  session_id?: string;
  drive_client_id?: string;
};

type GeneratedThumbMeta = {
  key: string;
  aspectRatio: string;
  uso: string;
  fileId: string;
  mime: string;
  provider: string;
  model: string;
  width: number;
  height: number;
};

type JobState = {
  anchor?: DocAnchor;
  anchor_raw?: any;
  options?: { github_repo?: string; webhook_url?: string };
  extra_context?: string;
  html_parts?: string[];
  html?: string;
  md?: string;
  json?: string;
  phase?: string;
  repair_round?: number;
  calls?: number;
  failures?: number;
  last_error?: string;
  external_anchor?: any;
  whatsapp_delivery?: WhatsappDeliveryConfig;
  whatsapp_delivered?: boolean;
  generated_images?: GeneratedThumbMeta[];
  messages?: string[];
};

type JobRow = {
  id: string;
  device_id: string;
  client_id: string;
  kind: string;
  status: string;
  stage: string;
  progress: number;
  prompt: string;
  model: string;
  slug: string;
  anchor: any;
  state: JobState;
  files: DocFiles | null;
  validation: DocValidation | null;
  result_text: string;
  error: string;
  lease_until: string | null;
  attempts: number;
  created_at: string;
  updated_at: string;
  finished_at: string | null;
};

let rulesCache: { text: string; version: string; at: number } | null = null;

async function loadRules(prompt: string): Promise<string> {
  const now = Date.now();
  if (rulesCache && now - rulesCache.at < 60 * 60 * 1000) {
    return trimMasterRules(rulesCache.text, prompt, '');
  }
  const mr = await getMasterRulesText(DEFAULT_DOC_FORMAT_URL);
  rulesCache = { text: mr.text, version: mr.version, at: now };
  return trimMasterRules(mr.text, prompt, '');
}

function cleanHtmlOutput(raw: unknown, addSignature = false): string {
  let s = String(raw || '').replace(/\r\n?/g, '\n').trim();
  const fences = docParseFences(s);
  const htmlFence = fences.find((f) => f.lang === 'html' || f.lang === 'htm' || /\.html?$/i.test(f.fn));
  if (htmlFence) s = htmlFence.content;
  else s = s.replace(/^```[^\n]*\n/, '').replace(/\n```\s*$/, '');
  const idx = s.search(/<(?:!DOCTYPE|link|style|h1|h2|section|article|div|p|script)\b/i);
  if (idx > 0) s = s.slice(idx);
  let out = docSalvageHtml(s);
  if (addSignature) out = docEnsureHtmlSignature(out);
  return out.trim();
}

function cleanMdOutput(raw: unknown): string {
  let s = String(raw || '').replace(/\r\n?/g, '\n').trim();
  const fences = docParseFences(s);
  const mdFence = fences.find((f) => f.lang === 'markdown' || f.lang === 'md' || /\.md$/i.test(f.fn));
  if (mdFence) s = mdFence.content;
  else s = s.replace(/^```[^\n]*\n/, '').replace(/\n```\s*$/, '');
  const idx = s.search(/^(?:#\s*Metadados|##\s*0\.\s*Bloco Compartilhado)/im);
  if (idx > 0) s = s.slice(idx);
  return docNormalizeMd(s).trim();
}

function cleanJsonOutput(raw: unknown): string {
  let s = String(raw || '').replace(/\r\n?/g, '\n').trim();
  const fences = docParseFences(s);
  const jFence = fences.find((f) => f.lang === 'json' || /\.json$/i.test(f.fn));
  if (jFence) s = jFence.content;
  else s = s.replace(/^```[^\n]*\n/, '').replace(/\n```\s*$/, '');
  const obj = docExtractJsonObject(s);
  if (obj) return obj;
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  return s.trim();
}

function toBase64Utf8(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function extractJsonObject(raw: unknown): any | null {
  let s = String(raw || '').replace(/\r\n?/g, '\n').trim();
  const fences = docParseFences(s);
  if (fences.length) s = fences[0].content;
  const a = s.indexOf('{');
  if (a < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = a; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(s.slice(a, i + 1));
        } catch (_) {
          return null;
        }
      }
    }
  }
  return null;
}

function part1LooksComplete(s: string): boolean {
  const t = String(s || '').trim();
  if (t.length < 1500) return false;
  if (!/<style\b/i.test(t) || !/<h1\b/i.test(t)) return false;
  if (/```/.test(t)) return false;
  if (/<[^>]*$/.test(t)) return false;
  return /<\/(?:section|div|article|p|ul|ol)>$/i.test(t);
}

function part2LooksComplete(s: string): boolean {
  return docHtmlLooksComplete(s);
}

function missingForHtmlPart(content: string, part: number): string {
  if (part === 1) return 'fechar a ultima secao pedida e terminar a parte 1 apos </section>';
  const miss: string[] = [];
  if (!/Perguntas frequentes/i.test(content)) miss.push('secao Perguntas frequentes (5-6 details)');
  if (!/Erros e Solu[c\u00e7][o\u00f5]es|erros-solucoes/i.test(content)) miss.push('secao Erros e Solucoes (5+ cards)');
  if (!/Fontes e Refer[e\u00ea]ncias/i.test(content)) miss.push('secao Fontes e Referencias (4+ fontes)');
  if (!/"@type"\s*:\s*"BlogPosting"/.test(content)) miss.push('script JSON-LD BlogPosting');
  if (!/"@type"\s*:\s*"FAQPage"/.test(content)) miss.push('script JSON-LD FAQPage');
  if (!/<\/script>/i.test(content)) miss.push('fechamento dos scripts JSON-LD');
  if (!miss.length) miss.push('fechamento final');
  return miss.join(', ');
}

function appendTextContinuation(content: string, cont: string, minOverlap = 80): string {
  const base = String(content || '');
  let c = String(cont || '').trim();
  if (!c) return base;
  if (base.includes(c)) return base;
  const max = Math.min(base.length, c.length, 4000);
  for (let k = max; k >= minOverlap; k--) {
    if (base.endsWith(c.slice(0, k))) {
      c = c.slice(k).trim();
      break;
    }
  }
  if (!c) return base;
  return base + (base.endsWith('\n') ? '' : '\n') + c;
}

function appendHtmlContinuation(content: string, cont: string): string {
  const base = String(content || '');
  let c = String(cont || '').trim();
  if (!c) return base;
  if (base.includes(c)) return base;
  const max = Math.min(base.length, c.length, 4000);
  for (let k = max; k >= 80; k--) {
    if (base.endsWith(c.slice(0, k))) {
      c = c.slice(k).trim();
      break;
    }
  }
  if (!c) return base;
  // Remove blocos completos (<section>/<script>) que ja existem no HTML atual.
  const blockRe = /<(section|script)\b[\s\S]*?<\/\1>/gi;
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(c))) {
    out += c.slice(last, m.index);
    const block = m[0].trim();
    if (block.length < 120 || !base.includes(block)) out += m[0];
    last = m.index + m[0].length;
  }
  out += c.slice(last);
  out = out.trim();
  if (!out || /^Feito com Master Rules Claude v9\.6$/i.test(out)) return base;
  return base + (base.endsWith('\n') ? '' : '\n') + out;
}

function replaceH1(html: string, newH1: string): string {
  const m = String(newH1 || '').match(/<h1[^>]*>[\s\S]*?<\/h1>/i);
  if (!m) return html;
  if (/<h1[^>]*>[\s\S]*?<\/h1>/i.test(html)) return html.replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, m[0]);
  return m[0] + '\n' + html;
}

function replaceSourcesSection(html: string, newSection: string): string {
  const sec = String(newSection || '').trim();
  if (!/<section\b/i.test(sec)) return insertHtmlFragment(html, sec);
  const re = /<section\b[^>]*>[\s\S]*?Fontes e Refer[e\u00ea]ncias[\s\S]*?<\/section>/i;
  if (re.test(html)) return html.replace(re, sec);
  return insertHtmlFragment(html, sec);
}

function insertHtmlFragment(html: string, fragment: string): string {
  const frag = String(fragment || '').trim();
  if (!frag) return html;
  const cur = String(html || '');
  if (/<script\b/i.test(frag)) return cur + '\n' + frag;
  const idx = cur.search(/<script[^>]+application\/ld\+json/i);
  if (idx >= 0) return cur.slice(0, idx) + '\n' + frag + '\n' + cur.slice(idx);
  return cur + '\n' + frag;
}

function stageMessage(stage: string, state: JobState): string {
  const map: Record<string, string> = {
    queued: 'Na fila do orquestrador...',
    waiting: 'Aguardando proxima etapa do orquestrador...',
    retry: 'Reconectando ao modelo...',
    anchor: 'Planejando a ancora do post (Master Rules 9.6)...',
    html_1: 'Gerando HTML (parte 1/2)...',
    html_2: 'Gerando HTML (parte 2/2)...',
    md: 'Gerando metadados (post-metadados.md)...',
    json: 'Gerando thumbnails (post-thumbnails.json)...',
    validate: 'Validando Master Rules 9.6...',
    repair: 'Corrigindo pendencias da validacao...',
    finalize: 'Finalizando os 3 arquivos...',
    done: 'Documento concluido.',
    error: 'Falha na criacao do documento.',
  };
  if (stage === 'repair' && state && state.repair_round) {
    return `Corrigindo pendencias (rodada ${state.repair_round}/${MAX_REPAIR_ROUNDS})...`;
  }
  return map[stage] || 'Processando documento...';
}

async function getJob(jobId: string): Promise<JobRow | null> {
  const { data } = await db.from('doc_jobs').select('*').eq('id', jobId).maybeSingle();
  return (data as JobRow) || null;
}

async function isCancelled(jobId: string): Promise<boolean> {
  const { data } = await db.from('doc_jobs').select('status').eq('id', jobId).maybeSingle();
  return String(data?.status || '') === 'cancelled';
}

function schedule(jobId: string) {
  const p = runJob(jobId).catch(async (e) => {
    try {
      await db.from('doc_jobs').update({
        status: 'error',
        stage: 'error',
        error: e instanceof Error ? e.message : String(e),
        lease_until: null,
        finished_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }).eq('id', jobId);
    } catch (_) { /* ignora */ }
  });
  const er: any = (globalThis as any).EdgeRuntime;
  if (er && typeof er.waitUntil === 'function') {
    try { er.waitUntil(p); return; } catch (_) { /* segue */ }
  }
  // Sem waitUntil: a promise continua enquanto o isolate estiver vivo; o
  // polling de status re-dispara runJob se o job ficar em queued/paused.
  p.catch(() => {});
}

async function runJob(jobId: string): Promise<void> {
  const startedAt = Date.now();
  const deadline = startedAt + INVOCATION_BUDGET_MS;
  const initial = await getJob(jobId);
  if (!initial) return;
  if (['done', 'error', 'cancelled'].includes(initial.status)) return;

  const nowIso = new Date().toISOString();
  const leaseIso = new Date(Date.now() + LEASE_MS).toISOString();
  let cur: JobRow | null = null;
  if (initial.status === 'queued' || initial.status === 'paused') {
    const { data } = await db
      .from('doc_jobs')
      .update({ status: 'running', lease_until: leaseIso, attempts: Number(initial.attempts || 0) + 1, updated_at: nowIso })
      .eq('id', jobId)
      .in('status', ['queued', 'paused'])
      .select('*');
    cur = data && data[0] ? (data[0] as JobRow) : null;
  } else if (initial.status === 'running') {
    const leaseMs = initial.lease_until ? Date.parse(initial.lease_until) : 0;
    if (leaseMs > Date.now() + 5000) return; // outra invocacao esta ativa
    const { data } = await db
      .from('doc_jobs')
      .update({ status: 'running', lease_until: leaseIso, attempts: Number(initial.attempts || 0) + 1, updated_at: nowIso })
      .eq('id', jobId)
      .eq('status', 'running')
      .select('*');
    cur = data && data[0] ? (data[0] as JobRow) : null;
  }
  if (!cur) return;

  let state: JobState = cur.state && typeof cur.state === 'object' ? { ...cur.state } : {};
  let anchor: DocAnchor | null = cur.anchor && cur.anchor.slug ? (cur.anchor as DocAnchor) : (state.anchor || null);
  let slug = String(cur.slug || (anchor && anchor.slug) || 'documento');
  const prompt = String(cur.prompt || '');
  const extraContext = String(state.extra_context || '').trim();
  const effectivePrompt = extraContext ? `${prompt}\n\nContexto adicional:\n${extraContext}` : prompt;
  const deviceId = String(cur.device_id);
  const clientId = String(cur.client_id || 'default');
  const model = String(cur.model || '');
  state.messages = Array.isArray(state.messages) ? state.messages : [];

  const persist = async (patch: Record<string, unknown>, statePatch?: Partial<JobState>) => {
    if (statePatch) state = { ...state, ...statePatch };
    const upd: Record<string, unknown> = {
      ...patch,
      state,
      updated_at: new Date().toISOString(),
    };
    if (anchor) {
      upd.anchor = anchor;
      upd.slug = anchor.slug;
    }
    await db.from('doc_jobs').update(upd).eq('id', jobId);
  };

  const pause = async (stage: string, progress: number, msg: string) => {
    await persist({
      status: 'queued',
      stage,
      progress,
      lease_until: null,
      error: '',
    }, { last_error: msg });
    if (state.whatsapp_delivery && !state.whatsapp_delivered) {
      triggerSelfContinue(jobId);
    }
  };

  const remaining = () => deadline - Date.now();

  const callLlm = async (label: string, system: string, user: string, maxTokens: number, temperature?: number): Promise<LlmResult | null> => {
    if (await isCancelled(jobId)) throw { name: 'DocCancelled' };
    if (remaining() < 12000) return null;
    const callDeadline = Math.min(deadline - 2000, Date.now() + 140000);
    const messages: LlmMessage[] = [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ];
    const res = await completeLong({
      deviceId,
      clientId,
      model,
      messages,
      maxTokens,
      temperature,
      deadlineMs: callDeadline,
      ttftMs: 30000,
      idleMs: 60000,
      logLabel: label,
    });
    state.calls = Number(state.calls || 0) + 1;
    return res;
  };

  const handleLlmFailure = async (label: string, res: LlmResult | null, stage: string, progress: number): Promise<boolean> => {
    if (res === null) {
      await pause(stage, progress, 'tempo da invocacao esgotado; retomando em segundo plano');
      return false;
    }
    if (!res.ok) {
      const failures = Number(state.failures || 0) + 1;
      state.failures = failures;
      state.last_error = `${label}: ${res.error}`;
      if (failures < 2) {
        await pause(stage, progress, state.last_error);
        return false;
      }
      throw new Error(`${label}: ${res.error}`);
    }
    state.failures = 0;
    return true;
  };

  try {
    const rules = await loadRules(effectivePrompt);

    // ------------------------------------------------------------------
    // FASE 1: ancora de orquestracao (plano persistente)
    // ------------------------------------------------------------------
    if (!anchor) {
      await persist({ status: 'running', stage: 'anchor', progress: 5, lease_until: leaseIso });
      const sys = buildAnchorSystemPrompt(rules);
      const usr = buildAnchorUserPrompt(effectivePrompt);
      let res = await callLlm('anchor', sys, usr, 4096, 0.35);
      if (!(await handleLlmFailure('anchor', res, 'anchor', 5))) return;
      let parsed = extractJsonObject(res!.content);
      if (!parsed) {
        res = await callLlm(
          'anchor-retry',
          sys,
          usr + '\n\nATENCAO: a resposta anterior nao era JSON valido. Responda SOMENTE o objeto JSON, sem markdown.',
          4096,
          0.2,
        );
        if (!(await handleLlmFailure('anchor-retry', res, 'anchor', 5))) return;
        parsed = extractJsonObject(res!.content);
      }
      anchor = parsed ? normalizeAnchor(parsed, prompt) : fallbackAnchor(prompt);
      slug = anchor.slug;
      state.anchor = anchor;
      state.anchor_raw = parsed || null;
      await persist({ status: 'running', stage: 'anchor', progress: 10, slug, anchor, lease_until: leaseIso });
    }
    if (await isCancelled(jobId)) throw { name: 'DocCancelled' };

    // ------------------------------------------------------------------
    // FASE 2: HTML em 2 partes (com continuacao automatica se truncar)
    // ------------------------------------------------------------------
    const parts: string[] = Array.isArray(state.html_parts) ? state.html_parts.slice() : [];
    state.html_parts = parts;
    let totalParts = 2;
    if (parts[0] && docHtmlLooksComplete(parts[0]) && docHtmlVisibleText(parts[0]).split(/\s+/).filter(Boolean).length >= 3000) {
      totalParts = 1;
    }
    for (let part = 1; part <= totalParts; part++) {
      const stage = part === 1 ? 'html_1' : 'html_2';
      const progressBase = part === 1 ? 15 : 40;
      let content = String(parts[part - 1] || '');
      const isComplete = () => (part === 1 ? part1LooksComplete(content) : part2LooksComplete(content));
      if (!isComplete()) {
        await persist({ status: 'running', stage, progress: progressBase, lease_until: leaseIso });
        const sys = buildHtmlPartSystemPrompt(rules, anchor, part, totalParts);
        if (!content.trim()) {
          const usr = buildHtmlPartUserPrompt(anchor, effectivePrompt, part, totalParts);
          const res = await callLlm(`html_part_${part}`, sys, usr, HTML_PART_MAX_TOKENS, 0.45);
          if (!(await handleLlmFailure(`html_part_${part}`, res, stage, progressBase))) return;
          content = cleanHtmlOutput(res!.content, false);
          parts[part - 1] = content;
          state.html_parts = parts;
          await persist({ status: 'running', stage, progress: progressBase + 8, lease_until: leaseIso });
        }
        // Continuacao: ate 3 chamadas extras para fechar a parte (ou pausar por tempo).
        for (let extra = 0; extra < 3 && !isComplete(); extra++) {
          if (await isCancelled(jobId)) throw { name: 'DocCancelled' };
          if (remaining() < 12000) {
            await pause(stage, progressBase + 8, 'tempo da invocacao esgotado; retomando HTML em segundo plano');
            return;
          }
          const tail = content.slice(-2500);
          const missing = missingForHtmlPart(content, part);
          const usr = buildHtmlContinueUserPrompt(anchor, part, totalParts, tail, missing);
          const res = await callLlm(`html_part_${part}_cont_${extra + 1}`, sys, usr, HTML_PART_MAX_TOKENS, 0.45);
          if (!(await handleLlmFailure(`html_part_${part}_cont`, res, stage, progressBase + 8))) return;
          const cont = cleanHtmlOutput(res!.content, false);
          if (!cont.trim()) break;
          const next = appendHtmlContinuation(content, cont);
          if (next === content) break;
          content = next;
          parts[part - 1] = content;
          state.html_parts = parts;
          await persist({ status: 'running', stage, progress: progressBase + 10 + extra * 3, lease_until: leaseIso });
        }
      }
      if (part === 1 && docHtmlLooksComplete(content) && docHtmlVisibleText(content).split(/\s+/).filter(Boolean).length >= 3000) {
        totalParts = 1;
        break;
      }
    }
    const assembled = parts.filter(Boolean).join('\n');
    state.html = docEnsureHtmlSignature(docSalvageHtml(assembled));
    await persist({ status: 'running', stage: 'html_2', progress: 58, lease_until: leaseIso });

    // ------------------------------------------------------------------
    // FASE 3: metadados MD
    // ------------------------------------------------------------------
    if (!state.md || !docMdLooksComplete(state.md)) {
      await persist({ status: 'running', stage: 'md', progress: 62, lease_until: leaseIso });
      const sys = buildMdSystemPrompt(rules);
      if (!state.md) {
        const usr = buildMdUserPrompt(anchor, effectivePrompt, docHtmlVisibleText(state.html).slice(0, 4500));
        const res = await callLlm('md', sys, usr, MD_MAX_TOKENS, 0.4);
        if (!(await handleLlmFailure('md', res, 'md', 62))) return;
        state.md = cleanMdOutput(res!.content);
        await persist({ status: 'running', stage: 'md', progress: 68, lease_until: leaseIso });
      }
      for (let extra = 0; extra < 2 && !docMdLooksComplete(state.md); extra++) {
        if (await isCancelled(jobId)) throw { name: 'DocCancelled' };
        if (remaining() < 12000) {
          await pause('md', 68, 'tempo da invocacao esgotado; retomando metadados em segundo plano');
          return;
        }
        const tail = String(state.md || '').slice(-2200);
        const usr = [
          'Continue EXATAMENTE do ponto onde o Markdown abaixo foi interrompido, sem repetir trechos e mantendo a mesma estrutura, ate concluir o bloco 7 e o RELATORIO DE QUALIDADE.',
          'ANCORA: ' + anchorSummary(anchor),
          '',
          '[TRECHO FINAL JA ESCRITO]',
          tail,
          '',
          'Responda apenas com a continuacao em Markdown puro, sem cercas de codigo.',
        ].join('\n');
        const res = await callLlm(`md_cont_${extra + 1}`, sys, usr, MD_MAX_TOKENS, 0.4);
        if (!(await handleLlmFailure('md_cont', res, 'md', 68))) return;
        const cont = cleanMdOutput(res!.content);
        if (!cont.trim()) break;
        const nextMd = docNormalizeMd(appendTextContinuation(String(state.md || ''), cont));
        if (nextMd === docNormalizeMd(String(state.md || ''))) break;
        state.md = nextMd;
        await persist({ status: 'running', stage: 'md', progress: 70, lease_until: leaseIso });
      }
    }

    // ------------------------------------------------------------------
    // FASE 4: thumbnails JSON
    // ------------------------------------------------------------------
    if (!state.json || !docJsonLooksComplete(state.json)) {
      await persist({ status: 'running', stage: 'json', progress: 72, lease_until: leaseIso });
      const sys = buildJsonSystemPrompt(rules);
      const usr = buildJsonUserPrompt(anchor, effectivePrompt);
      let res = await callLlm('json', sys, usr, JSON_MAX_TOKENS, 0.35);
      if (!(await handleLlmFailure('json', res, 'json', 72))) return;
      let parsed = cleanJsonOutput(res!.content);
      if (!docJsonLooksComplete(parsed)) {
        const retry = await callLlm(
          'json-retry',
          sys,
          usr + '\n\nATENCAO: a resposta anterior veio incompleta ou invalida. Responda o JSON completo e valido, sem cercas de codigo.',
          JSON_MAX_TOKENS,
          0.2,
        );
        if (!(await handleLlmFailure('json-retry', retry, 'json', 72))) return;
        const p2 = cleanJsonOutput(retry!.content);
        if (docJsonLooksComplete(p2) || docValidationScore(docValidateFiles({ html: null, md: null, json: { name: '', content: p2 } }, slug, prompt)) > docValidationScore(docValidateFiles({ html: null, md: null, json: { name: '', content: parsed } }, slug, prompt))) {
          parsed = p2;
        }
      }
      state.json = parsed;
      await persist({ status: 'running', stage: 'json', progress: 78, lease_until: leaseIso });
    }

    // ------------------------------------------------------------------
    // FASE 5: validacao + reparo direcionado
    // ------------------------------------------------------------------
    const buildFiles = (): DocFiles => ({
      html: state.html ? { name: docCanonicalName('html', slug), content: state.html, lang: 'html' } : null,
      md: state.md ? { name: docCanonicalName('md', slug), content: state.md, lang: 'markdown' } : null,
      json: state.json ? { name: docCanonicalName('json', slug), content: state.json, lang: 'json' } : null,
    });

    let val = docValidateFiles(buildFiles(), slug, prompt);
    let repairRound = Number(state.repair_round || 0);
    await persist({ status: 'running', stage: 'validate', progress: 82, validation: val, lease_until: leaseIso });

    while (val.issues.length > 0 && repairRound < MAX_REPAIR_ROUNDS) {
      if (await isCancelled(jobId)) throw { name: 'DocCancelled' };
      if (remaining() < 15000) {
        await pause('repair', 84, 'tempo da invocacao esgotado; retomando reparos em segundo plano');
        return;
      }
      repairRound++;
      state.repair_round = repairRound;
      await persist({ status: 'running', stage: 'repair', progress: 84, lease_until: leaseIso });
      const byKind = docIssuesByKind(val);

      // HTML: correcoes pontuais primeiro (H1, Fontes, append de blocos faltantes).
      if (byKind.html.length) {
        const h1Issues = byKind.html.filter((x) => /H1/i.test(x));
        const fontesIssues = byKind.html.filter((x) => /Fontes e Refer/i.test(x));
        const appendIssues = byKind.html.filter((x) => !/H1/i.test(x) && !/Fontes e Refer/i.test(x));
        const htmlSys = [
          'Voce e o revisor tecnico do Master Rules 9.6, coordenado pela ancora de orquestracao.',
          'Responda SOMENTE com HTML puro, sem markdown, sem cercas de codigo e sem preambulo.',
          '',
          '=== PROMPT MESTRE MASTER RULES 9.6 - TEXTO INTEGRAL OBRIGATORIO (NUCLEO) ===',
          rules,
          '=== FIM DO PROMPT MESTRE MASTER RULES 9.6 ===',
        ].join('\n');

        if (h1Issues.length) {
          const res = await callLlm('repair_html_h1', htmlSys, buildHtmlH1UserPrompt(anchor, h1Issues), 1024, 0.3);
          if (!(await handleLlmFailure('repair_html_h1', res, 'repair', 84))) return;
          const m = String(res!.content || '').match(/<h1[^>]*>[\s\S]*?<\/h1>/i);
          if (m) state.html = docEnsureHtmlSignature(replaceH1(String(state.html || ''), m[0]));
        }
        if (fontesIssues.length) {
          const res = await callLlm('repair_html_sources', htmlSys, buildHtmlSourcesUserPrompt(anchor, fontesIssues), 4096, 0.3);
          if (!(await handleLlmFailure('repair_html_sources', res, 'repair', 84))) return;
          const sec = cleanHtmlOutput(res!.content, false);
          if (sec) state.html = docEnsureHtmlSignature(replaceSourcesSection(String(state.html || ''), sec));
        }
        if (appendIssues.length) {
          const tail = String(state.html || '').slice(-3500);
          const res = await callLlm('repair_html_append', htmlSys, buildHtmlAppendUserPrompt(anchor, appendIssues, tail), HTML_PART_MAX_TOKENS, 0.4);
          if (!(await handleLlmFailure('repair_html_append', res, 'repair', 84))) return;
          const frag = cleanHtmlOutput(res!.content, false);
          if (frag) state.html = docEnsureHtmlSignature(insertHtmlFragment(String(state.html || ''), frag));
        }
        await persist({ status: 'running', stage: 'repair', progress: 86, lease_until: leaseIso });
        val = docValidateFiles(buildFiles(), slug, prompt);
        // Se ainda houver problemas graves no HTML, tenta reparo completo uma vez.
        if (byKind.html.length && val.issues.some((x) => /HTML/i.test(x)) && repairRound >= 2) {
          if (remaining() < 15000) {
            await pause('repair', 86, 'tempo da invocacao esgotado; retomando reparo completo em segundo plano');
            return;
          }
          const curHtml = String(state.html || '');
          const res = await callLlm('repair_html_full', htmlSys, buildHtmlFullRepairUserPrompt(anchor, curHtml, byKind.html), HTML_PART_MAX_TOKENS, 0.3);
          if (!(await handleLlmFailure('repair_html_full', res, 'repair', 86))) return;
          const cand = cleanHtmlOutput(res!.content, true);
          const candVal = docValidateFiles({ html: { name: '', content: cand }, md: null, json: null }, slug, prompt);
          const curVal = docValidateFiles({ html: { name: '', content: curHtml }, md: null, json: null }, slug, prompt);
          if (docHtmlLooksComplete(cand) && docValidationScore(candVal) > docValidationScore(curVal)) {
            state.html = cand;
          }
          await persist({ status: 'running', stage: 'repair', progress: 86, lease_until: leaseIso });
          val = docValidateFiles(buildFiles(), slug, prompt);
        }
      }

      // MD: arquivo pequeno; regenera completo com os problemas apontados.
      if (byKind.md.length) {
        if (remaining() < 15000) {
          await pause('repair', 86, 'tempo da invocacao esgotado; retomando metadados em segundo plano');
          return;
        }
        const sys = buildMdSystemPrompt(rules);
        const usr = buildMdRepairUserPrompt(anchor, String(state.md || ''), byKind.md);
        const res = await callLlm('repair_md', sys, usr, MD_MAX_TOKENS, 0.3);
        if (!(await handleLlmFailure('repair_md', res, 'repair', 86))) return;
        const cand = cleanMdOutput(res!.content);
        const candVal = docValidateFiles({ html: null, md: { name: '', content: cand }, json: null }, slug, prompt);
        const curVal = docValidateFiles({ html: null, md: { name: '', content: String(state.md || '') }, json: null }, slug, prompt);
        if (docMdLooksComplete(cand) && docValidationScore(candVal) >= docValidationScore(curVal)) {
          state.md = cand;
        }
        await persist({ status: 'running', stage: 'repair', progress: 88, lease_until: leaseIso });
        val = docValidateFiles(buildFiles(), slug, prompt);
      }

      // JSON: regenera completo com os problemas apontados.
      if (byKind.json.length) {
        if (remaining() < 12000) {
          await pause('repair', 88, 'tempo da invocacao esgotado; retomando thumbnails em segundo plano');
          return;
        }
        const sys = buildJsonSystemPrompt(rules);
        const usr = buildJsonRepairUserPrompt(anchor, String(state.json || ''), byKind.json);
        const res = await callLlm('repair_json', sys, usr, JSON_MAX_TOKENS, 0.25);
        if (!(await handleLlmFailure('repair_json', res, 'repair', 88))) return;
        const cand = cleanJsonOutput(res!.content);
        const candVal = docValidateFiles({ html: null, md: null, json: { name: '', content: cand } }, slug, prompt);
        const curVal = docValidateFiles({ html: null, md: null, json: { name: '', content: String(state.json || '') } }, slug, prompt);
        if (docJsonLooksComplete(cand) && docValidationScore(candVal) >= docValidationScore(curVal)) {
          state.json = cand;
        }
        await persist({ status: 'running', stage: 'repair', progress: 90, lease_until: leaseIso });
        val = docValidateFiles(buildFiles(), slug, prompt);
      }
      await persist({ status: 'running', stage: 'repair', progress: 90, validation: val, lease_until: leaseIso });
    }

    // Completude estrutural: nunca finalizar com arquivo cortado.
    const filesNow = buildFiles();
    const structuralOk =
      !!filesNow.html && docFileComplete('html', filesNow.html.content) &&
      !!filesNow.md && docFileComplete('md', filesNow.md.content) &&
      !!filesNow.json && docFileComplete('json', filesNow.json.content);
    if (!structuralOk) {
      const attempts = Number(cur.attempts || 0);
      const missing = [
        !filesNow.html || !docFileComplete('html', filesNow.html.content) ? 'HTML incompleto' : '',
        !filesNow.md || !docFileComplete('md', filesNow.md.content) ? 'MD incompleto' : '',
        !filesNow.json || !docFileComplete('json', filesNow.json.content) ? 'JSON incompleto' : '',
      ].filter(Boolean).join(', ');
      if (attempts < MAX_JOB_ATTEMPTS) {
        await pause('repair', 92, `${missing}; nova tentativa automatica em segundo plano`);
        return;
      }
      throw new Error(`arquivos ainda incompletos apos ${attempts} tentativas: ${missing}`);
    }

    // ------------------------------------------------------------------
    // FASE 6: finalizacao + geracao automatica das imagens do JSON + entrega
    // ------------------------------------------------------------------
    await persist({ status: 'running', stage: 'finalize', progress: 94, lease_until: leaseIso });
    const files: DocFiles = {
      html: { name: docCanonicalName('html', slug), content: String(state.html || ''), lang: 'html' },
      md: { name: docCanonicalName('md', slug), content: String(state.md || ''), lang: 'markdown' },
      json: { name: docCanonicalName('json', slug), content: String(state.json || ''), lang: 'json' },
    };
    const finalVal = docValidateFiles(files, slug, prompt);

    // Gera automaticamente as imagens descritas no JSON de thumbnails usando
    // apenas provedores gratuitos (FREE_ONLY), respeitando o tempo restante.
    const generatedImages: GeneratedThumbMeta[] = Array.isArray(state.generated_images) ? [...state.generated_images] : [];
    const generatedBytesByFileId = new Map<string, { bytes: Uint8Array; mime: string }>();
    if (files.json?.content && !generatedImages.length) {
      const thumbPrompts = extractThumbnailPrompts(files.json.content).slice(0, 6);
      const imgCid = state.whatsapp_delivery?.drive_client_id || clientId || 'default';
      // Orcamento proprio para imagens: nunca consome os ultimos 15 s necessarios
      // para salvar o job e entregar os arquivos HTML/MD/JSON (WhatsApp/Drive).
      const imgBudgetEnd = Math.min(deadline - 15000, Date.now() + 35000);
      for (const tp of thumbPrompts) {
        const imgLeft = imgBudgetEnd - Date.now();
        if (imgLeft < 8000) break;
        try {
          const gr = await generateImage(deviceId, imgCid, tp.prompt, undefined, {
            width: tp.width,
            height: tp.height,
            aspectRatio: tp.aspectRatio,
            negativePrompt: tp.negativePrompt,
            providerPolicy: 'free_only',
            allowPaid: false,
            bypassEnabledCheck: true,
            saveTitle: `${slug}_${tp.key}`,
            timeoutMs: Math.min(30000, imgLeft),
          });
          if (gr.ok && gr.fileId) {
            generatedImages.push({
              key: tp.key,
              aspectRatio: tp.aspectRatio,
              uso: tp.uso,
              fileId: gr.fileId,
              mime: gr.mime || 'image/jpeg',
              provider: gr.provider || '',
              model: gr.model || '',
              width: tp.width,
              height: tp.height,
            });
            if (gr.bytes && gr.bytes.length) {
              generatedBytesByFileId.set(gr.fileId, { bytes: gr.bytes, mime: gr.mime || 'image/jpeg' });
            }
          }
        } catch (e) {
          await log(deviceId, 'warn', 'doc-job thumbnail falhou', {
            job_id: jobId,
            key: tp.key,
            error: e instanceof Error ? e.message : String(e),
          });
        }
      }
      state.generated_images = generatedImages;
    }

    let resultText = docFormatFiles(files, slug);
    if (generatedImages.length) {
      const imgLines = generatedImages.map(
        (im, idx) => `- **${idx + 1}. ${im.key}** (${im.aspectRatio} · ${im.uso} · ${im.provider})\n[[canalqb_img:${im.fileId}]]`,
      );
      resultText += `\n\n### Imagens geradas a partir do JSON de thumbnails (${generatedImages.length})\n${imgLines.join('\n')}`;
    }
    let external: any = state.external_anchor || null;
    if (!external) {
      external = await publishExternalAnchor(jobId, anchor, files, state.options || {});
      state.external_anchor = external;
    }
    await db.from('doc_jobs').update({
      status: 'done',
      stage: 'done',
      progress: 100,
      slug,
      anchor,
      state,
      files,
      validation: finalVal,
      result_text: resultText,
      error: '',
      lease_until: null,
      finished_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', jobId);
    if (state.whatsapp_delivery && !state.whatsapp_delivered) {
      await deliverDocJobToWhatsApp(
        deviceId,
        clientId,
        jobId,
        slug,
        files,
        state.whatsapp_delivery,
        generatedImages,
        generatedBytesByFileId,
      );
      state.whatsapp_delivered = true;
      await db.from('doc_jobs').update({ state, updated_at: new Date().toISOString() }).eq('id', jobId);
    }
    await log(deviceId, 'info', 'doc-job concluido', {
      job_id: jobId,
      slug,
      words: finalVal.stats && finalVal.stats.words,
      issues: finalVal.issues.length,
      warnings: finalVal.warnings.length,
      calls: state.calls || 0,
      repair_round: state.repair_round || 0,
      result_chars: resultText.length,
      generated_images: generatedImages.length,
    });
  } catch (e: any) {
    if (e && e.name === 'DocCancelled') {
      await db.from('doc_jobs').update({
        status: 'cancelled',
        stage: 'cancelled',
        lease_until: null,
        updated_at: new Date().toISOString(),
        finished_at: new Date().toISOString(),
      }).eq('id', jobId);
      return;
    }
    const msg = e instanceof Error ? e.message : String(e);
    const attempts = Number(cur.attempts || 0);
    await log(deviceId, 'error', 'doc-job falhou', { job_id: jobId, error: msg, attempts, stage: cur.stage });
    if (attempts < MAX_JOB_ATTEMPTS) {
      try {
        await pause(cur.stage || 'retry', Number(cur.progress || 0), msg);
        return;
      } catch (_) { /* cai no erro final */ }
    }
    await db.from('doc_jobs').update({
      status: 'error',
      stage: 'error',
      error: msg.slice(0, 2000),
      lease_until: null,
      updated_at: new Date().toISOString(),
      finished_at: new Date().toISOString(),
    }).eq('id', jobId);
    if (state.whatsapp_delivery && !state.whatsapp_delivered) {
      await notifyWhatsAppDocJobFailure(deviceId, state.whatsapp_delivery, msg);
    }
  }
}

function triggerSelfContinue(jobId: string) {
  const base = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  const srk = String(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
  if (!base || !srk) return;
  const p = fetch(`${base}/functions/v1/doc-job`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${srk}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ action: 'continue_internal', job_id: jobId }),
    signal: AbortSignal.timeout(15000),
  }).then(() => {}, () => {});
  const er: any = (globalThis as any).EdgeRuntime;
  if (er && typeof er.waitUntil === 'function') {
    try { er.waitUntil(p); return; } catch (_) { /* segue */ }
  }
  p.catch(() => {});
}

async function resolveWhatsappToken(deviceId: string, ownerEmail: string): Promise<string> {
  try {
    const { data: cfg } = await db
      .from('whatsapp_config')
      .select('access_token_enc')
      .eq('device_id', deviceId)
      .eq('owner_email', ownerEmail)
      .maybeSingle();
    if (cfg?.access_token_enc) {
      const dec = await decryptWhatsappSecret(String(cfg.access_token_enc));
      if (dec) return dec;
    }
  } catch (_) { /* fallback env */ }
  return String(Deno.env.get('WHATSAPP_ACCESS_TOKEN') || '').trim();
}

async function deliverDocJobToWhatsApp(
  deviceId: string,
  clientId: string,
  jobId: string,
  slug: string,
  files: DocFiles,
  delivery: WhatsappDeliveryConfig,
  generatedImages: GeneratedThumbMeta[] = [],
  generatedBytesByFileId?: Map<string, { bytes: Uint8Array; mime: string }>,
): Promise<void> {
  const token = await resolveWhatsappToken(deviceId, delivery.owner_email);
  const graphVer = cleanGraphVersion(delivery.graph_ver || 'v21.0');
  const enc = new TextEncoder();

  // 1) Salva os 3 arquivos na Biblioteca do Drive (best-effort)
  const driveCid = delivery.drive_client_id || clientId || 'default';
  try {
    const st = await ensureDriveStructure(deviceId, driveCid);
    if (st.ok && st.library_folder_id) {
      const drv = await getDriveAuth(deviceId, driveCid);
      if (drv) {
        for (const kind of ['html', 'md', 'json'] as const) {
          const f = files[kind];
          if (!f || !f.content) continue;
          const mime = kind === 'html' ? 'text/html' : (kind === 'md' ? 'text/markdown' : 'application/json');
          await upsertDriveTextFile(drv, st.library_folder_id, f.name, f.content, mime).catch(() => {});
        }
      }
    }
  } catch (_) { /* biblioteca e opcional */ }

  if (!token) {
    await log(deviceId, 'error', 'doc-job whatsapp sem access_token', { job_id: jobId, owner: delivery.owner_email });
    return;
  }

  // 2) Envia os 3 arquivos como documentos reais no WhatsApp
  const labels: Record<'html' | 'md' | 'json', string> = {
    html: 'Post HTML completo',
    md: 'Metadados e SEO (Markdown)',
    json: 'Prompts de Thumbnails (JSON)',
  };
  const sentNames: string[] = [];
  const errs: string[] = [];
  const ordered = (['html', 'md', 'json'] as const).filter((k) => files[k] && files[k]!.content);
  for (let i = 0; i < ordered.length; i++) {
    const kind = ordered[i];
    const f = files[kind]!;
    const caption = `Arquivo ${i + 1}/${ordered.length}: ${labels[kind]} (${f.name})`;
    const r = await sendWhatsAppDocument(
      delivery.phone_number_id,
      token,
      delivery.target,
      enc.encode(f.content),
      f.name,
      kind === 'html' ? 'text/html' : (kind === 'md' ? 'text/markdown' : 'application/json'),
      caption,
      graphVer,
      delivery.recipient_type,
    );
    if (r.ok) sentNames.push(f.name);
    else errs.push(`${f.name}: ${r.error || 'falha'}`);
  }

  // 3) Envia as imagens geradas a partir do JSON de thumbnails diretamente no WhatsApp
  const sentImgs: string[] = [];
  for (let i = 0; i < generatedImages.length; i++) {
    const im = generatedImages[i];
    try {
      let mem = generatedBytesByFileId?.get(im.fileId);
      if (!mem) {
        const loaded = await loadDriveImageBytes(deviceId, driveCid, im.fileId);
        if (loaded.ok) mem = { bytes: loaded.bytes, mime: loaded.mime };
      }
      if (!mem || !mem.bytes.length) continue;
      const cap = `Imagem ${i + 1}/${generatedImages.length} — ${im.key} (${im.aspectRatio}) · ${im.uso}${im.provider ? ' · ' + im.provider : ''}`.slice(0, 1000);
      const ir = await sendWhatsAppImage(
        delivery.phone_number_id,
        token,
        delivery.target,
        mem.bytes,
        mem.mime || 'image/jpeg',
        cap,
        graphVer,
        delivery.recipient_type,
      );
      if (ir.ok) sentImgs.push(im.key);
    } catch (_) { /* segue para proxima imagem */ }
  }

  const summary = sentNames.length
    ? `Arquivos enviados (${slug}): ${sentNames.join(', ')}${sentImgs.length ? ` | Imagens enviadas (${sentImgs.length}): ${sentImgs.join(', ')}` : ''}`
    : `Falha ao enviar arquivos (${slug}): ${errs.join('; ')}`;
  if (delivery.message_row_id) {
    await db
      .from('whatsapp_messages')
      .update({
        reply: summary.slice(0, 4000),
        reply_mode: 'document',
        status: sentNames.length ? 'replied' : 'error',
        error: errs.length ? errs.join('; ').slice(0, 300) : '',
      })
      .eq('id', delivery.message_row_id);
  }
  if (delivery.session_id && sentNames.length) {
    try {
      const { data: s } = await db.from('whatsapp_sessions').select('message_count').eq('id', delivery.session_id).maybeSingle();
      await db
        .from('whatsapp_sessions')
        .update({ message_count: Number(s?.message_count || 0) + 1, last_message_at: new Date().toISOString() })
        .eq('id', delivery.session_id);
    } catch (_) { /* opcional */ }
  }
  await log(deviceId, sentNames.length ? 'info' : 'error', 'doc-job arquivos enviados whatsapp', {
    job_id: jobId,
    slug,
    sent: sentNames,
    errors: errs,
  });
}

async function notifyWhatsAppDocJobFailure(
  deviceId: string,
  delivery: WhatsappDeliveryConfig,
  errMsg: string,
): Promise<void> {
  const token = await resolveWhatsappToken(deviceId, delivery.owner_email);
  const graphVer = cleanGraphVersion(delivery.graph_ver || 'v21.0');
  const txt = `Olá, ${delivery.person_name}! Não consegui concluir os arquivos do post agora. Tente novamente em instantes.`;
  if (token) {
    await sendWhatsAppText(delivery.phone_number_id, token, delivery.target, txt, graphVer, delivery.recipient_type).catch(() => {});
  }
  if (delivery.message_row_id) {
    await db
      .from('whatsapp_messages')
      .update({
        reply: txt,
        reply_mode: 'text',
        status: 'error',
        error: String(errMsg || 'falha doc-job').slice(0, 300),
      })
      .eq('id', delivery.message_row_id);
  }
}

async function publishExternalAnchor(
  jobId: string,
  anchor: DocAnchor,
  files: DocFiles,
  options: { github_repo?: string; webhook_url?: string },
): Promise<any> {
  const result: any = { mode: 'local', published: [], errors: [] };
  const token = Deno.env.get('GITHUB_TOKEN') || '';
  const repo = String(options.github_repo || Deno.env.get('DOC_ANCHOR_GITHUB_REPO') || '').trim();
  if (token && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    result.mode = 'github';
    result.repo = repo;
    const basePath = `posts/${anchor.slug}`;
    for (const kind of ['html', 'md', 'json'] as const) {
      const f = files[kind];
      if (!f) continue;
      try {
        const path = `${basePath}/${f.name}`;
        const url = `https://api.github.com/repos/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, '/')}`;
        const body = JSON.stringify({
          message: `docs(post): ${anchor.slug} (${f.name})`,
          content: toBase64Utf8(f.content),
        });
        let r = await fetch(url, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
            'User-Agent': 'CanalQb-DocJob/1.0',
          },
          body,
        });
        if (r.status === 422) {
          // Arquivo ja existe: busca sha e atualiza.
          const g = await fetch(url, {
            headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': 'CanalQb-DocJob/1.0' },
          });
          if (g.ok) {
            const meta = await g.json().catch(() => null);
            if (meta && meta.sha) {
              r = await fetch(url, {
                method: 'PUT',
                headers: {
                  Authorization: `Bearer ${token}`,
                  Accept: 'application/vnd.github+json',
                  'Content-Type': 'application/json',
                  'User-Agent': 'CanalQb-DocJob/1.0',
                },
                body: JSON.stringify({
                  message: `docs(post): ${anchor.slug} (${f.name})`,
                  content: toBase64Utf8(f.content),
                  sha: meta.sha,
                }),
              });
            }
          }
        }
        if (r.ok) {
          const out = await r.json().catch(() => null);
          result.published.push({ kind, name: f.name, url: out?.content?.html_url || '' });
        } else {
          result.errors.push(`${f.name}: HTTP ${r.status}`);
        }
      } catch (e) {
        result.errors.push(`${f.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
  } else {
    result.note = 'ancora local no Supabase; GitHub nao configurado (GITHUB_TOKEN/DOC_ANCHOR_GITHUB_REPO)';
  }

  const webhook = String(options.webhook_url || Deno.env.get('DOC_ANCHOR_WEBHOOK_URL') || '').trim();
  if (/^https:\/\//i.test(webhook)) {
    try {
      const r = await fetch(webhook, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'CanalQb-DocJob/1.0' },
        body: JSON.stringify({
          event: 'doc_job.done',
          job_id: jobId,
          slug: anchor.slug,
          h1: anchor.h1,
          files: ['html', 'md', 'json'].map((k) => (files as any)[k]?.name).filter(Boolean),
          github: result.published || [],
        }),
      });
      result.webhook = { ok: r.ok, status: r.status };
    } catch (e) {
      result.webhook = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  return result;
}

function jobSummary(job: JobRow): Record<string, unknown> {
  const state: JobState = job.state && typeof job.state === 'object' ? job.state : {};
  const val: DocValidation | null = job.validation || null;
  const anchor = job.anchor && job.anchor.slug ? (job.anchor as DocAnchor) : (state.anchor || null);
  const files = job.files && typeof job.files === 'object' ? job.files : null;
  return {
    ok: true,
    job_id: job.id,
    status: job.status,
    stage: job.stage,
    progress: Number(job.progress || 0),
    message: stageMessage(job.stage, state),
    slug: job.slug || (anchor && anchor.slug) || '',
    model: job.model || '',
    anchor: anchor
      ? {
        slug: anchor.slug,
        h1: anchor.h1,
        keyword: anchor.keyword,
        sections: anchor.sections.length,
        markers: anchor.markers,
        hashtags: anchor.hashtags,
        external: state.external_anchor || null,
      }
      : null,
    validation: val,
    issues_count: val && Array.isArray(val.issues) ? val.issues.length : 0,
    warnings_count: val && Array.isArray(val.warnings) ? val.warnings.length : 0,
    result_chars: String(job.result_text || '').length,
    files: files
      ? (['html', 'md', 'json'] as const)
        .map((k) => files[k] && { kind: k, name: files[k]!.name, chars: String(files[k]!.content || '').length })
        .filter(Boolean)
      : [],
    images: Array.isArray(state.generated_images) ? state.generated_images : [],
    calls: Number(state.calls || 0),
    repair_round: Number(state.repair_round || 0),
    attempts: Number(job.attempts || 0),
    error: job.error || '',
    created_at: job.created_at,
    updated_at: job.updated_at,
    finished_at: job.finished_at || '',
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }
  const action = String(body.action || 'start').trim().toLowerCase();

  // Chamada interna (server-to-server via service role) usada pelo whatsapp-webhook
  // e pela auto-continuacao de jobs do WhatsApp.
  if (action === 'continue_internal') {
    const srk = String(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
    const hdr = String(req.headers.get('authorization') || '').trim();
    const given = hdr.toLowerCase().startsWith('bearer ') ? hdr.slice(7).trim() : '';
    if (!srk || !given || given !== srk) {
      return json({ ok: false, error: 'unauthorized' }, 401);
    }
    const jobId = String(body.job_id || '').trim();
    if (!jobId) return json({ ok: false, error: 'job_id obrigatorio' }, 400);
    const job = await getJob(jobId);
    if (!job) return json({ ok: false, error: 'job nao encontrado' }, 404);
    if (!['done', 'error', 'cancelled'].includes(job.status)) {
      schedule(jobId);
    }
    return json({ ok: true, job_id: jobId, status: job.status });
  }

  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = String(auth.device.id);
  const clientId = String(body.client_id || 'default').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'default';

  if (action === 'start') {
    const prompt = String(body.prompt || body.message || '').trim();
    if (!prompt) return json({ ok: false, error: 'prompt e obrigatorio' }, 400);
    if (prompt.length > 8000) return json({ ok: false, error: 'prompt muito longo (max 8000 caracteres)' }, 400);
    const options: any = {};
    const repo = String(body.github_repo || '').trim();
    if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) options.github_repo = repo;
    const webhook = String(body.webhook_url || '').trim();
    if (/^https:\/\//i.test(webhook)) options.webhook_url = webhook;
    const extraContext = String(body.context || '').trim().slice(0, 4000);
    const initialState: JobState = { options, extra_context: extraContext, calls: 0, repair_round: 0, failures: 0 };
    const { data: job, error } = await db
      .from('doc_jobs')
      .insert({
        device_id: deviceId,
        client_id: clientId,
        kind: 'post_9_6',
        status: 'queued',
        stage: 'queued',
        progress: 0,
        prompt,
        model: String(body.model || '').trim().slice(0, 160),
        state: initialState,
      })
      .select('id')
      .single();
    if (error || !job?.id) {
      const missing = /relation .*doc_jobs.* does not exist|Could not find the table/i.test(String(error?.message || ''));
      return json({
        ok: false,
        code: missing ? 'doc_jobs_missing' : 'start_failed',
        error: missing ? 'tabela doc_jobs ainda nao aplicada no servidor' : `falha ao criar job: ${error?.message || 'sem id'}`,
      }, 500);
    }
    const jobId = String(job.id);
    schedule(jobId);
    return json({
      ok: true,
      async: true,
      job_id: jobId,
      status: 'queued',
      message: 'Criacao iniciada em segundo plano pelo orquestrador Master Rules 9.6.',
    });
  }

  if (action === 'status' || action === 'continue') {
    const jobId = String(body.job_id || '').trim();
    if (!jobId) return json({ ok: false, error: 'job_id obrigatorio' }, 400);
    let job = await getJob(jobId);
    if (!job || String(job.device_id) !== deviceId) return json({ ok: false, error: 'job nao encontrado' }, 404);
    const leaseMs = job.lease_until ? Date.parse(job.lease_until) : 0;
    const staleRunning = job.status === 'running' && leaseMs < Date.now();
    if (job.status === 'queued' || job.status === 'paused' || staleRunning || (action === 'continue' && !['done', 'error', 'cancelled'].includes(job.status))) {
      schedule(jobId);
    }
    return json(jobSummary(job));
  }

  if (action === 'result') {
    const jobId = String(body.job_id || '').trim();
    if (!jobId) return json({ ok: false, error: 'job_id obrigatorio' }, 400);
    const job = await getJob(jobId);
    if (!job || String(job.device_id) !== deviceId) return json({ ok: false, error: 'job nao encontrado' }, 404);
    if (job.status !== 'done') {
      return json({ ok: false, code: 'not_done', status: job.status, error: 'documento ainda nao concluido' }, 409);
    }
    const total = String(job.result_text || '').length;
    const offset = Math.max(0, Math.min(total, Number(body.offset || 0) || 0));
    const limit = Math.max(1000, Math.min(RESULT_CHUNK_MAX, Number(body.limit || RESULT_CHUNK_DEFAULT) || RESULT_CHUNK_DEFAULT));
    const next = Math.min(total, offset + limit);
    return json({
      ok: true,
      job_id: jobId,
      offset,
      next_offset: next,
      total,
      done: next >= total,
      chunk: String(job.result_text || '').slice(offset, next),
      slug: job.slug || '',
      validation: job.validation || null,
      files: job.files
        ? (['html', 'md', 'json'] as const)
          .map((k) => job.files![k] && { kind: k, name: job.files![k]!.name, chars: String(job.files![k]!.content || '').length })
          .filter(Boolean)
        : [],
    });
  }

  if (action === 'cancel') {
    const jobId = String(body.job_id || '').trim();
    if (!jobId) return json({ ok: false, error: 'job_id obrigatorio' }, 400);
    const job = await getJob(jobId);
    if (!job || String(job.device_id) !== deviceId) return json({ ok: false, error: 'job nao encontrado' }, 404);
    if (['done', 'error', 'cancelled'].includes(job.status)) {
      return json({ ok: true, job_id: jobId, status: job.status });
    }
    await db.from('doc_jobs').update({
      status: 'cancelled',
      stage: 'cancelled',
      lease_until: null,
      updated_at: new Date().toISOString(),
      finished_at: new Date().toISOString(),
    }).eq('id', jobId).eq('device_id', deviceId);
    return json({ ok: true, job_id: jobId, status: 'cancelled' });
  }

  if (action === 'list') {
    const { data } = await db
      .from('doc_jobs')
      .select('id, status, stage, progress, slug, prompt, error, created_at, updated_at, finished_at')
      .eq('device_id', deviceId)
      .order('created_at', { ascending: false })
      .limit(10);
    return json({
      ok: true,
      jobs: (data || []).map((j: any) => ({
        job_id: j.id,
        status: j.status,
        stage: j.stage,
        progress: j.progress,
        slug: j.slug || '',
        prompt: String(j.prompt || '').slice(0, 120),
        error: j.error || '',
        created_at: j.created_at,
        updated_at: j.updated_at,
        finished_at: j.finished_at || '',
      })),
    });
  }

  return json({ ok: false, error: 'action invalida' }, 400);
});
