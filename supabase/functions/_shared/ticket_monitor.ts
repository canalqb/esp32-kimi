// Modulo de acompanhamento automatico de chamados (Techub/Tecnoset)
// - Consulta por Numero do Incidente ou Numero de Serie (inclui abertos e encerrados)
// - Leitura da linha do tempo (/ticket/message/{ticketId}) sem inventar informacoes
// - Controle diario 1x/dia por numero de serie (America/Sao_Paulo)
// - Conversas persistentes em Postgres (esp32.ticket_monitors / ticket_monitor_events / ticket_serial_watches)
// - Chamados encerrados NUNCA sao removidos automaticamente; apenas por acao explicita do usuario

import { db } from './util.ts';
import { driveFetch, ensureSubfolder } from './drive.ts';
import { type PortalConfig, techubApi, techubArray, techubLogin } from './portal.ts';

export interface NormalizedPortalTicket {
  portal_ticket_id: string;
  incident_number: string;
  serial: string;
  model_location: string;
  problem: string;
  solution: string;
  requester: string;
  status: string;
  opened_at: string;
  closed_at: string;
  raw: Record<string, any>;
}

export interface TimelineEntry {
  id: string;
  at: string;
  author: string;
  kind: string;
  text: string;
}

export function localDateYmd(d = new Date()): string {
  // Data local America/Sao_Paulo (UTC-3 sem horario de verao)
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const out = fmt.format(d);
    if (/^\d{4}-\d{2}-\d{2}$/.test(out)) return out;
  } catch (_) { /* fallback abaixo */ }
  const br = new Date(d.getTime() - 3 * 3600 * 1000);
  return br.toISOString().slice(0, 10);
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const [y, m, dd] = ymd.split('-').map((x) => Number(x));
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (dd || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function cleanStr(v: unknown, max = 500): string {
  return String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max);
}

function normKey(v: unknown): string {
  return cleanStr(v, 160).toLowerCase().replace(/[^a-z0-9]+/g, '');
}

async function sha256Hex(text: string): Promise<string> {
  const buf = new TextEncoder().encode(text);
  const hash = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
}

export function buildMonitorKey(t: { incident_number?: string; portal_ticket_id?: string; serial?: string }): string {
  const inc = cleanStr(t.incident_number, 64);
  const pid = cleanStr(t.portal_ticket_id, 64);
  const ser = cleanStr(t.serial, 64).toUpperCase();
  if (inc && pid) return `inc:${inc.toLowerCase()}|pid:${pid}`;
  if (inc) return `inc:${inc.toLowerCase()}`;
  if (pid) return `pid:${pid}`;
  return `serial:${ser || 'unknown'}`;
}

function pickStr(obj: Record<string, any>, keys: string[], max = 400): string {
  for (const k of keys) {
    const val = obj?.[k];
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      if (typeof val === 'object') {
        const sub = val.description || val.name || val.label || val.title || val.value || '';
        if (String(sub).trim()) return cleanStr(sub, max);
      } else {
        return cleanStr(val, max);
      }
    }
  }
  return '';
}

export function normalizePortalTicket(raw: any): NormalizedPortalTicket | null {
  if (!raw || typeof raw !== 'object') return null;
  const portal_ticket_id = pickStr(raw, ['id', 'ticketId', 'ticket_id', 'Id', 'code', 'protocolId'], 64);
  const incident_number = pickStr(raw, [
    'incidentNumber', 'number', 'ticketNumber', 'protocol', 'incident', 'numeroIncidente',
    'nrIncidente', 'numIncidente', 'codigo', 'code', 'chamado',
  ], 64);
  const serial = pickStr(raw, [
    'serialNumber', 'serial', 'equipmentSerial', 'serie', 'nrSerie', 'numeroSerie',
    'serviceNumber', 'assetSerial', 'patrimonio',
  ], 80) || pickStr(raw?.equipment || raw?.asset || raw?.printer || {}, ['serialNumber', 'serial', 'serie'], 80);
  const model = pickStr(raw, ['model', 'equipmentModel', 'modelo', 'modelName', 'modelLocation'], 120)
    || pickStr(raw?.equipment || raw?.model || {}, ['description', 'name', 'model'], 120);
  const location = pickStr(raw, ['location', 'localidade', 'site', 'branch', 'unit', 'city'], 120);
  const model_location = [model, location].filter(Boolean).join(' / ') || model || location;
  const problem = pickStr(raw, ['issue', 'problem', 'problema', 'defect', 'defeito', 'subject', 'title', 'issueDescription'], 300);
  const solution = pickStr(raw, ['solution', 'solucao', 'solutionDescription', 'resolution', 'resolucao', 'problemSolution'], 600);
  const requester = pickStr(raw, ['requester', 'solicitante', 'contactName', 'userName', 'createdBy', 'owner'], 160);
  const status = pickStr(raw, ['status', 'statusName', 'statusDescription', 'situation', 'situacao'], 80) || 'Aberto';
  const opened_at = pickStr(raw, ['openDate', 'openedAt', 'createdAt', 'createDate', 'dataAbertura', 'abertura'], 64);
  const closed_at = pickStr(raw, ['closeDate', 'closedAt', 'finishedAt', 'dataFechamento', 'fechamento', 'resolvedAt'], 64);
  if (!portal_ticket_id && !incident_number && !serial) return null;
  return {
    portal_ticket_id,
    incident_number,
    serial,
    model_location,
    problem,
    solution,
    requester,
    status,
    opened_at,
    closed_at,
    raw,
  };
}

export function normalizeTimelineEntries(data: any): TimelineEntry[] {
  const arr = techubArray(data);
  const out: TimelineEntry[] = [];
  for (let i = 0; i < arr.length; i++) {
    const m = arr[i];
    if (!m || typeof m !== 'object') continue;
    const text = pickStr(m, ['message', 'description', 'text', 'content', 'comment', 'body', 'mensagem', 'observacao', 'detail'], 2000);
    if (!text) continue;
    const at = pickStr(m, ['createdAt', 'createDate', 'date', 'data', 'timestamp', 'sentAt', 'updatedAt'], 64);
    const author = pickStr(m, ['author', 'userName', 'user', 'sender', 'from', 'createdBy', 'nome', 'responsavel'], 120);
    const kind = pickStr(m, ['type', 'kind', 'origin', 'status', 'category'], 64);
    const id = pickStr(m, ['id', 'messageId', 'code'], 64) || String(i);
    out.push({ id, at, author, kind, text });
  }
  return out;
}

export function buildStructuredSummary(t: NormalizedPortalTicket, timeline: TimelineEntry[]): string {
  const lines: string[] = [];
  if (t.incident_number) lines.push(`Incidente: ${t.incident_number}`);
  if (t.serial) lines.push(`Serie: ${t.serial}`);
  if (t.model_location) lines.push(`Modelo/Localidade: ${t.model_location}`);
  lines.push(`Status: ${t.status || 'Aberto'}`);
  if (t.problem) lines.push(`Problema: ${t.problem}`);
  if (t.solution) lines.push(`Solucao: ${t.solution}`);
  if (t.requester) lines.push(`Solicitante: ${t.requester}`);
  if (t.opened_at) lines.push(`Abertura: ${t.opened_at}`);
  if (t.closed_at) lines.push(`Fechamento: ${t.closed_at}`);
  if (timeline.length) {
    const last = timeline[timeline.length - 1];
    lines.push(`Ultima interacao (${last.at || 'sem data'}${last.author ? ' - ' + last.author : ''}): ${last.text.slice(0, 240)}`);
  }
  return lines.join('\n');
}

export async function techubFollowSearch(
  portal: PortalConfig,
  password: string,
  query: string,
  days = 365,
  groupCompanyId?: number | string,
): Promise<{ ok: boolean; error?: string; tickets: NormalizedPortalTicket[]; checked_projects: number; from: string; to: string }> {
  const qNorm = normKey(query);
  const to = localDateYmd();
  const safeDays = Math.max(1, Math.min(365, Number(days) || 365));
  const from = addDaysYmd(to, -safeDays);

  const login = await techubLogin(portal, password, groupCompanyId);
  if (!login.ok) {
    return { ok: false, error: login.error || 'Falha de autenticacao no portal Techub', tickets: [], checked_projects: 0, from, to };
  }

  // Prioriza empresa conforme regra da serie (Zebra 99/XX/XZ -> TRSERVICE id 18; Lexmark/Xerox -> TECNOSET id 1)
  const qUp = cleanStr(query, 80).toUpperCase();
  const isZebraSerial = /^(?:99[A-Z0-9]{10}|X[XZ][A-Z0-9]{12})$/.test(qUp);
  const isLexXeroxSerial = /^(?:(?:7020|4620)[A-Z0-9]{9}|Y[A-Z0-9]{8})$/.test(qUp);
  const preferredCompanyId = groupCompanyId
    ? Number(groupCompanyId)
    : (isZebraSerial ? 18 : (isLexXeroxSerial ? 1 : 0));

  const companiesToCheck: Array<{ id: number; loginRes?: any }> = [];
  if (groupCompanyId) {
    companiesToCheck.push({ id: Number(login.group_company_id), loginRes: login });
  } else {
    if (preferredCompanyId > 0) {
      companiesToCheck.push(
        Number(login.group_company_id) === preferredCompanyId
          ? { id: preferredCompanyId, loginRes: login }
          : { id: preferredCompanyId },
      );
    }
    if (!companiesToCheck.some((c) => c.id === Number(login.group_company_id))) {
      companiesToCheck.push({ id: Number(login.group_company_id), loginRes: login });
    }
    const others = Array.isArray(login.group_companies) ? login.group_companies : [];
    for (const g of others) {
      const gid = Number(g?.id ?? g?.groupCompanyId ?? 0);
      if (gid > 0 && !companiesToCheck.some((c) => c.id === gid)) {
        companiesToCheck.push({ id: gid });
      }
    }
    for (const fallbackId of [18, 1]) {
      if (!companiesToCheck.some((c) => c.id === fallbackId)) {
        companiesToCheck.push({ id: fallbackId });
      }
    }
  }

  const byKey = new Map<string, NormalizedPortalTicket>();
  let checked = 0;

  for (const comp of companiesToCheck.slice(0, 4)) {
    const curLogin = comp.loginRes || await techubLogin(portal, password, comp.id);
    if (!curLogin.ok) continue;
    const token = curLogin.token;
    const gcId = curLogin.group_company_id;
    const projects = Array.isArray(curLogin.projects) ? curLogin.projects : [];
    const projIds: number[] = [];
    // Regra fixa Zebra (leitura/chamados.txt): projeto 6888 (011389002 - MERCADO LIVRE - GARANTIA) sempre primeiro
    if (isZebraSerial && !projIds.includes(6888)) projIds.push(6888);
    for (const p of projects) {
      const pid = Number(p?.id ?? p?.projectId ?? 0);
      if (pid > 0 && !projIds.includes(pid)) projIds.push(pid);
    }
    if (!projIds.length) continue;

    for (const pid of projIds.slice(0, 16)) {
      checked++;
      const paths = [
        `/ticket/my/queue/${gcId}/${pid}`,
        `/ticket/my/queue/ByCreateDate/${gcId}/${pid}/${from}/${to}`,
      ];
      let matchedInProject = 0;
      for (const pth of paths) {
        const res = await techubApi(portal, token, 'GET', pth);
        if (!res.ok) continue;
        const items = techubArray(res.data);
        for (const item of items) {
          const nt = normalizePortalTicket(item);
          if (!nt) continue;
          if (qNorm) {
            const kSer = normKey(nt.serial);
            const kInc = normKey(nt.incident_number);
            const kPid = normKey(nt.portal_ticket_id);
            const kBlob = normKey(`${nt.model_location || ''} ${nt.problem || ''} ${nt.solution || ''} ${nt.requester || ''}`);
            if (!kSer.includes(qNorm) && !kInc.includes(qNorm) && !kPid.includes(qNorm) && !kBlob.includes(qNorm)) continue;
          }
          const mk = buildMonitorKey(nt);
          if (!byKey.has(mk)) {
            byKey.set(mk, nt);
            matchedInProject++;
          }
        }
        // Quando ha filtro (qNorm), so interrompe se realmente encontrou o chamado buscado.
        if (qNorm ? matchedInProject > 0 : items.length > 0) break;
      }
      if (qNorm && byKey.size > 0) break;
    }
    if (qNorm && byKey.size > 0) break;
  }

  return { ok: true, tickets: Array.from(byKey.values()), checked_projects: checked, from, to };
}

export async function techubFetchTimeline(
  portal: PortalConfig,
  password: string,
  portalTicketId: string,
  groupCompanyId?: number | string,
): Promise<{ ok: boolean; entries: TimelineEntry[]; error?: string }> {
  const id = cleanStr(portalTicketId, 64);
  if (!id || !/^\d+$/.test(id)) return { ok: true, entries: [] };
  const login = await techubLogin(portal, password, groupCompanyId);
  if (!login.ok) return { ok: false, entries: [], error: login.error || 'Falha de login' };
  const res = await techubApi(portal, login.token, 'GET', `/ticket/message/${id}`);
  if (!res.ok) return { ok: false, entries: [], error: res.error || `HTTP ${res.status}` };
  return { ok: true, entries: normalizeTimelineEntries(res.data) };
}

async function insertEventDedup(
  monitorId: string,
  deviceId: string,
  ev: {
    event_type: string;
    prev_status?: string;
    new_status?: string;
    title: string;
    content: string;
    event_at?: string;
  },
): Promise<boolean> {
  const hashSrc = `${ev.event_type}|${ev.prev_status || ''}|${ev.new_status || ''}|${ev.title}|${ev.content}|${ev.event_at || ''}`;
  const event_hash = await sha256Hex(hashSrc);
  const { error } = await db
    .from('ticket_monitor_events')
    .upsert(
      {
        monitor_id: monitorId,
        device_id: deviceId,
        event_hash,
        event_type: ev.event_type,
        prev_status: ev.prev_status || '',
        new_status: ev.new_status || '',
        title: ev.title,
        content: ev.content,
        event_at: ev.event_at || new Date().toISOString(),
      },
      { onConflict: 'monitor_id,event_hash', ignoreDuplicates: true },
    );
  return !error;
}

export async function syncMonitorFromTicket(
  deviceId: string,
  userKey: string,
  portalSlug: string,
  ticket: NormalizedPortalTicket,
  timeline: TimelineEntry[],
): Promise<{ monitor: any; changes: number }> {
  const monitorKey = buildMonitorKey(ticket);
  const today = localDateYmd();
  const nowIso = new Date().toISOString();
  const summary = buildStructuredSummary(ticket, timeline);

  const { data: existing } = await db
    .from('ticket_monitors')
    .select('*')
    .eq('device_id', deviceId)
    .eq('user_key', userKey)
    .eq('monitor_key', monitorKey)
    .maybeSingle();

  let monitorId = existing?.id || '';
  let changes = 0;

  if (!existing) {
    const { data: created, error } = await db
      .from('ticket_monitors')
      .insert({
        device_id: deviceId,
        user_key: userKey,
        monitor_key: monitorKey,
        serial: ticket.serial,
        incident_number: ticket.incident_number,
        portal_ticket_id: ticket.portal_ticket_id,
        portal_slug: portalSlug || 'techub',
        model_location: ticket.model_location,
        problem: ticket.problem,
        solution: ticket.solution,
        requester: ticket.requester,
        status: ticket.status || 'Aberto',
        opened_at: ticket.opened_at,
        closed_at: ticket.closed_at,
        summary_text: summary,
        timeline_json: timeline,
        raw_snapshot: ticket.raw || {},
        has_unread: true,
        last_checked_at: nowIso,
        last_checked_date: today,
        last_error: '',
        last_update_at: nowIso,
        updated_at: nowIso,
      })
      .select('*')
      .single();
    if (error || !created) throw new Error('Falha ao criar monitoramento: ' + (error?.message || 'erro desconhecido'));
    monitorId = created.id;
    changes++;
    await insertEventDedup(monitorId, deviceId, {
      event_type: 'created',
      new_status: ticket.status || 'Aberto',
      title: 'Chamado identificado',
      content: [
        ticket.problem ? `Problema: ${ticket.problem}` : '',
        ticket.model_location ? `Modelo/Localidade: ${ticket.model_location}` : '',
        ticket.opened_at ? `Abertura: ${ticket.opened_at}` : '',
      ].filter(Boolean).join(' | ') || 'Chamado adicionado ao acompanhamento.',
      event_at: ticket.opened_at || nowIso,
    });
    for (const entry of timeline) {
      await insertEventDedup(monitorId, deviceId, {
        event_type: 'timeline_msg',
        title: entry.author ? `Mensagem (${entry.author})` : 'Atualizacao na linha do tempo',
        content: entry.text,
        event_at: entry.at || nowIso,
      });
    }
    return { monitor: created, changes };
  }

  // Compara alteracoes reais sem duplicar
  const prevStatus = cleanStr(existing.status, 80);
  const nextStatus = cleanStr(ticket.status, 80) || prevStatus || 'Aberto';
  if (nextStatus && prevStatus && nextStatus.toLowerCase() !== prevStatus.toLowerCase()) {
    changes++;
    const isClosed = /encerrad|fechad|conclu|resolv|cancel/i.test(nextStatus);
    await insertEventDedup(monitorId, deviceId, {
      event_type: isClosed ? 'closed' : 'status_change',
      prev_status: prevStatus,
      new_status: nextStatus,
      title: isClosed ? `Chamado ${nextStatus}` : `Status alterado: ${prevStatus} -> ${nextStatus}`,
      content: isClosed
        ? `Status alterado de ${prevStatus} para ${nextStatus}.${ticket.closed_at ? ' Fechamento: ' + ticket.closed_at : ''} (Conversa mantida no historico ate remocao manual.)`
        : `Status alterado de ${prevStatus} para ${nextStatus}.`,
      event_at: ticket.closed_at || nowIso,
    });
  }

  const prevSol = cleanStr(existing.solution, 600);
  const nextSol = cleanStr(ticket.solution, 600);
  if (nextSol && nextSol !== prevSol) {
    changes++;
    await insertEventDedup(monitorId, deviceId, {
      event_type: 'solution',
      new_status: nextStatus,
      title: 'Solucao registrada',
      content: nextSol,
      event_at: ticket.closed_at || nowIso,
    });
  }

  const prevTimeline: TimelineEntry[] = Array.isArray(existing.timeline_json) ? existing.timeline_json : [];
  const prevKeys = new Set(prevTimeline.map((x) => `${x.id}|${x.at}|${x.text}`));
  for (const entry of timeline) {
    const k = `${entry.id}|${entry.at}|${entry.text}`;
    if (!prevKeys.has(k)) {
      changes++;
      await insertEventDedup(monitorId, deviceId, {
        event_type: 'timeline_msg',
        title: entry.author ? `Mensagem (${entry.author})` : 'Nova interacao no chamado',
        content: entry.text,
        event_at: entry.at || nowIso,
      });
    }
  }

  const patch: Record<string, any> = {
    serial: ticket.serial || existing.serial,
    incident_number: ticket.incident_number || existing.incident_number,
    portal_ticket_id: ticket.portal_ticket_id || existing.portal_ticket_id,
    model_location: ticket.model_location || existing.model_location,
    problem: ticket.problem || existing.problem,
    solution: nextSol || existing.solution,
    requester: ticket.requester || existing.requester,
    status: nextStatus,
    opened_at: ticket.opened_at || existing.opened_at,
    closed_at: ticket.closed_at || existing.closed_at,
    summary_text: summary,
    timeline_json: timeline.length ? timeline : prevTimeline,
    raw_snapshot: ticket.raw || existing.raw_snapshot,
    last_checked_at: nowIso,
    last_checked_date: today,
    last_error: '',
    updated_at: nowIso,
  };
  if (changes > 0) {
    patch.has_unread = true;
    patch.last_update_at = nowIso;
  }

  const { data: updated } = await db
    .from('ticket_monitors')
    .update(patch)
    .eq('id', monitorId)
    .select('*')
    .single();

  return { monitor: updated || existing, changes };
}

export async function ensureSerialWatch(
  deviceId: string,
  userKey: string,
  serial: string,
  portalSlug = 'techub',
): Promise<void> {
  const ser = cleanStr(serial, 80).toUpperCase();
  if (!ser) return;
  await db
    .from('ticket_serial_watches')
    .upsert(
      {
        device_id: deviceId,
        user_key: userKey,
        serial: ser,
        portal_slug: portalSlug || 'techub',
        active: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'device_id,user_key,serial' },
    );
}

export async function listMonitors(deviceId: string, userKey: string) {
  const [{ data: monitors, error: e1 }, { data: watches, error: e2 }] = await Promise.all([
    db
      .from('ticket_monitors')
      .select('id,monitor_key,serial,incident_number,portal_ticket_id,portal_slug,model_location,problem,solution,requester,status,opened_at,closed_at,summary_text,has_unread,last_checked_at,last_checked_date,last_error,last_update_at,created_at')
      .eq('device_id', deviceId)
      .eq('user_key', userKey)
      .order('last_update_at', { ascending: false })
      .limit(200),
    db
      .from('ticket_serial_watches')
      .select('id,serial,portal_slug,active,last_checked_at,last_checked_date,last_result,last_error,retry_count')
      .eq('device_id', deviceId)
      .eq('user_key', userKey)
      .order('updated_at', { ascending: false })
      .limit(200),
  ]);
  if (e1) throw new Error(e1.message);
  if (e2) throw new Error(e2.message);
  return { ok: true, today: localDateYmd(), monitors: monitors || [], watches: watches || [] };
}

export async function getMonitorDetail(deviceId: string, userKey: string, monitorId: string, markRead = true) {
  const { data: mon, error } = await db
    .from('ticket_monitors')
    .select('*')
    .eq('device_id', deviceId)
    .eq('user_key', userKey)
    .eq('id', monitorId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!mon) return { ok: false, error: 'Acompanhamento nao encontrado' };

  const { data: events } = await db
    .from('ticket_monitor_events')
    .select('id,event_type,prev_status,new_status,title,content,event_at,created_at')
    .eq('monitor_id', monitorId)
    .order('created_at', { ascending: true })
    .limit(200);

  if (markRead && mon.has_unread) {
    await db.from('ticket_monitors').update({ has_unread: false }).eq('id', monitorId);
    mon.has_unread = false;
  }

  return { ok: true, today: localDateYmd(), monitor: mon, events: events || [] };
}

export async function addMonitorNote(deviceId: string, userKey: string, monitorId: string, note: string) {
  const txt = cleanStr(note, 2000);
  if (!txt) return { ok: false, error: 'Observacao vazia' };
  const { data: mon } = await db
    .from('ticket_monitors')
    .select('id,status')
    .eq('device_id', deviceId)
    .eq('user_key', userKey)
    .eq('id', monitorId)
    .maybeSingle();
  if (!mon) return { ok: false, error: 'Acompanhamento nao encontrado' };
  const nowIso = new Date().toISOString();
  await insertEventDedup(monitorId, deviceId, {
    event_type: 'user_note',
    new_status: mon.status || '',
    title: 'Observacao do usuario',
    content: txt,
    event_at: nowIso,
  });
  await db
    .from('ticket_monitors')
    .update({ last_update_at: nowIso, updated_at: nowIso })
    .eq('id', monitorId);
  return await getMonitorDetail(deviceId, userKey, monitorId, false);
}

export async function removeMonitorExplicit(deviceId: string, userKey: string, monitorId: string) {
  // Unico ponto de remocao — chamado apenas por solicitacao explicita do usuario
  const { data: mon } = await db
    .from('ticket_monitors')
    .select('id,serial')
    .eq('device_id', deviceId)
    .eq('user_key', userKey)
    .eq('id', monitorId)
    .maybeSingle();
  if (!mon) return { ok: false, error: 'Acompanhamento nao encontrado' };
  const { error } = await db
    .from('ticket_monitors')
    .delete()
    .eq('id', monitorId)
    .eq('device_id', deviceId)
    .eq('user_key', userKey);
  if (error) throw new Error(error.message);
  return { ok: true, removed_id: monitorId, serial: mon.serial || '' };
}

export async function searchAndTrackTickets(
  deviceId: string,
  userKey: string,
  portal: PortalConfig,
  password: string,
  opts: { query: string; days?: number; groupCompanyId?: number | string; register_only_if_empty?: boolean },
) {
  const q = cleanStr(opts.query, 80);
  if (!q) return { ok: false, error: 'Informe o numero de serie ou numero do incidente' };
  const today = localDateYmd();
  const nowIso = new Date().toISOString();

  const search = await techubFollowSearch(portal, password, q, opts.days || 365, opts.groupCompanyId);
  if (!search.ok) {
    // Registra erro sem marcar como concluido hoje
    const looksSerial = !/^\d{6}-\d{4,}$/.test(q);
    if (looksSerial) {
      await ensureSerialWatch(deviceId, userKey, q, portal.slug);
      await db
        .from('ticket_serial_watches')
        .update({ last_error: cleanStr(search.error, 300), updated_at: nowIso })
        .eq('device_id', deviceId)
        .eq('user_key', userKey)
        .eq('serial', q.toUpperCase());
    }
    return { ok: false, error: search.error || 'Falha ao consultar portal', found: 0, monitors: [] };
  }

  const synced: any[] = [];
  let totalChanges = 0;
  for (const t of search.tickets.slice(0, 10)) {
    let timeline: TimelineEntry[] = [];
    if (t.portal_ticket_id) {
      const tl = await techubFetchTimeline(portal, password, t.portal_ticket_id, opts.groupCompanyId);
      if (tl.ok) timeline = tl.entries;
    }
    const res = await syncMonitorFromTicket(deviceId, userKey, portal.slug || 'techub', t, timeline);
    synced.push(res.monitor);
    totalChanges += res.changes;
    if (t.serial) {
      await ensureSerialWatch(deviceId, userKey, t.serial, portal.slug || 'techub');
      await db
        .from('ticket_serial_watches')
        .update({
          last_checked_at: nowIso,
          last_checked_date: today,
          last_result: `ok (${search.tickets.length} chamado(s))`,
          last_error: '',
          retry_count: 0,
          updated_at: nowIso,
        })
        .eq('device_id', deviceId)
        .eq('user_key', userKey)
        .eq('serial', t.serial.toUpperCase());
    }
  }

  // Se nao encontrou chamado ainda mas o usuario pediu para acompanhar uma serie, cria monitoramento inicial
  if (!synced.length && opts.register_only_if_empty !== false) {
    const looksInc = /^\d{6}-\d{4,}$/.test(q);
    const ser = looksInc ? '' : q.toUpperCase();
    const inc = looksInc ? q : '';
    const mk = buildMonitorKey({ serial: ser, incident_number: inc });
    const { data: existing } = await db
      .from('ticket_monitors')
      .select('*')
      .eq('device_id', deviceId)
      .eq('user_key', userKey)
      .eq('monitor_key', mk)
      .maybeSingle();
    if (!existing) {
      const { data: created } = await db
        .from('ticket_monitors')
        .insert({
          device_id: deviceId,
          user_key: userKey,
          monitor_key: mk,
          serial: ser,
          incident_number: inc,
          portal_slug: portal.slug || 'techub',
          status: 'Monitorando',
          summary_text: `Acompanhamento ativo para ${ser ? 'serie ' + ser : 'incidente ' + inc}. Nenhum registro encontrado nos ultimos ${opts.days || 30} dias; proxima verificacao automatica no dia seguinte.`,
          last_checked_at: nowIso,
          last_checked_date: today,
          last_update_at: nowIso,
          updated_at: nowIso,
        })
        .select('*')
        .single();
      if (created) {
        await insertEventDedup(created.id, deviceId, {
          event_type: 'created',
          new_status: 'Monitorando',
          title: 'Acompanhamento iniciado',
          content: `Consulta realizada (${search.from} a ${search.to}) sem chamados localizados ainda. Monitoramento diario ativo.`,
          event_at: nowIso,
        });
        synced.push(created);
      }
    } else {
      await db
        .from('ticket_monitors')
        .update({ last_checked_at: nowIso, last_checked_date: today, last_error: '', updated_at: nowIso })
        .eq('id', existing.id);
      synced.push(existing);
    }
    if (ser) {
      await ensureSerialWatch(deviceId, userKey, ser, portal.slug || 'techub');
      await db
        .from('ticket_serial_watches')
        .update({
          last_checked_at: nowIso,
          last_checked_date: today,
          last_result: 'ok (0 chamados)',
          last_error: '',
          retry_count: 0,
          updated_at: nowIso,
        })
        .eq('device_id', deviceId)
        .eq('user_key', userKey)
        .eq('serial', ser);
    }
  }

  return {
    ok: true,
    today,
    from: search.from,
    to: search.to,
    found: search.tickets.length,
    changes: totalChanges,
    monitors: synced,
  };
}

export async function checkDueSerialsOncePerDay(
  deviceId: string,
  userKey: string,
  portal: PortalConfig,
  password: string,
  opts: { force?: boolean; limit?: number; groupCompanyId?: number | string } = {},
) {
  const today = localDateYmd();
  const limit = Math.max(1, Math.min(10, Number(opts.limit) || 5));

  let q = db
    .from('ticket_serial_watches')
    .select('*')
    .eq('device_id', deviceId)
    .eq('user_key', userKey)
    .eq('active', true)
    .order('last_checked_at', { ascending: true, nullsFirst: true })
    .limit(limit);

  if (!opts.force) {
    q = q.neq('last_checked_date', today);
  }

  const { data: due, error } = await q;
  if (error) throw new Error(error.message);
  const list = due || [];
  if (!list.length) {
    return { ok: true, today, checked: 0, changes: 0, skipped_already_checked_today: true, results: [] };
  }

  const results: Array<{ serial: string; ok: boolean; found?: number; changes?: number; error?: string }> = [];
  let totalChanges = 0;

  for (const w of list) {
    const ser = cleanStr(w.serial, 80).toUpperCase();
    if (!ser) continue;
    try {
      const r = await searchAndTrackTickets(deviceId, userKey, portal, password, {
        query: ser,
        days: 365,
        groupCompanyId: opts.groupCompanyId,
        register_only_if_empty: false,
      });
      if (!r.ok) {
        // Falha: incrementa retry_count SEM marcar last_checked_date = today
        await db
          .from('ticket_serial_watches')
          .update({
            last_error: cleanStr(r.error, 300),
            retry_count: Number(w.retry_count || 0) + 1,
            updated_at: new Date().toISOString(),
          })
          .eq('id', w.id);
        results.push({ serial: ser, ok: false, error: r.error || 'falha' });
      } else {
        totalChanges += Number(r.changes || 0);
        results.push({ serial: ser, ok: true, found: r.found, changes: r.changes });
      }
    } catch (e: any) {
      await db
        .from('ticket_serial_watches')
        .update({
          last_error: cleanStr(e?.message || e, 300),
          retry_count: Number(w.retry_count || 0) + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', w.id);
      results.push({ serial: ser, ok: false, error: cleanStr(e?.message || e, 200) });
    }
  }

  return { ok: true, today, checked: results.length, changes: totalChanges, results };
}

// ---------------------------------------------------------------------------
// Integracao WhatsApp: abrir, consultar status, atualizar e encerrar chamados
// (compartilha a mesma base esp32.ticket_monitors da sidebar direita do painel)
// ---------------------------------------------------------------------------

export interface PrinterSerialInfo {
  serial: string;
  brand: string;
  model: string;
  label: string;
  expectedLen: number;
  matchedRule: boolean;
  valid: boolean;
  error: string;
}

export function classifyPrinterSerial(rawSerial: string): PrinterSerialInfo {
  const s = cleanStr(rawSerial, 64).replace(/\s+/g, '').toUpperCase();
  const base: PrinterSerialInfo = {
    serial: s,
    brand: '',
    model: '',
    label: '',
    expectedLen: 0,
    matchedRule: false,
    valid: !!s,
    error: '',
  };
  if (!s) return base;
  const rules: Array<{ re: RegExp; len: number; brand: string; model: string; prefixLabel: string }> = [
    { re: /^99/, len: 12, brand: 'Zebra', model: 'ZT411', prefixLabel: '99' },
    { re: /^Y/, len: 9, brand: 'Xerox', model: '', prefixLabel: 'Y' },
    { re: /^7020/, len: 13, brand: 'Lexmark', model: 'XM3350', prefixLabel: '7020' },
    { re: /^4620/, len: 13, brand: 'Lexmark', model: 'M3350', prefixLabel: '4620' },
    { re: /^(?:XX|XZ)/, len: 14, brand: 'Zebra', model: 'ZQ630', prefixLabel: 'XX/XZ' },
  ];
  for (const r of rules) {
    if (r.re.test(s)) {
      const label = [r.brand, r.model].filter(Boolean).join(' ');
      const ok = s.length === r.len;
      return {
        serial: s,
        brand: r.brand,
        model: r.model,
        label,
        expectedLen: r.len,
        matchedRule: true,
        valid: ok,
        error: ok
          ? ''
          : `N\u00famero de s\u00e9rie "${s}" inv\u00e1lido: impressora ${label} (in\u00edcio ${r.prefixLabel}) deve ter obrigatoriamente ${r.len} caracteres (informado: ${s.length}).`,
      };
    }
  }
  return base;
}

export function extractPrinterSerialCandidate(text: string): string {
  const raw = String(text || '');
  const cleaned = raw.replace(/\bBR[A-Z]{2}\d{2,4}\b/ig, ' ').replace(/\b\d{5}-\d{3}\b/g, ' ');
  const toks = cleaned.match(/\b[A-Z0-9][A-Z0-9._-]{4,30}\b/ig) || [];
  // 1) Prioriza tokens que casam exatamente com as 5 regras (prefixo + tamanho)
  for (const tk of toks) {
    const info = classifyPrinterSerial(tk);
    if (info.matchedRule && info.valid && /\d/.test(tk)) return info.serial;
  }
  // 2) Fallback: token que parece serie (inclui 7020/4620 de 13 digitos ou alfanumericos com digito)
  for (const tk of toks) {
    if (!/\d/.test(tk)) continue;
    if (/^(?:19|20)\d{2}$/.test(tk)) continue;
    if (/^\d{10,13}$/.test(tk) && !/^(?:7020|4620)\d+$/.test(tk)) continue;
    if (/^(?:zt|zd|zq|zm|gx|gk|gc|xi|mx|ms|cs|cx|mb|xm|m)\d{2,4}[a-z]?$/i.test(tk) && toks.length > 1) continue;
    return tk.toUpperCase();
  }
  return '';
}

export interface WaTicketCommand {
  action: 'list' | 'status' | 'open' | 'update' | 'close';
  query: string;
  raw: string;
  brand?: string;
  serial?: string;
  unit?: string;
  incident_number?: string;
  protocolo?: string;
  problem?: string;
  solution?: string;
  status?: string;
  note?: string;
  contato?: string;
  tel?: string;
  departamento?: string;
  endereco?: string;
  horario?: string;
}

function foldPt(s: string): string {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function extractLabeledField(raw: string, keysRe: string): string {
  const re = new RegExp(`(?:^|[,;\\n])\\s*(?:${keysRe})\\s*[:=\\-]\\s*([^,;\\n]+)`, 'i');
  const m = raw.match(re);
  return m ? m[1].trim() : '';
}

export function parseWhatsAppTicketCommand(text: string): WaTicketCommand | null {
  const raw = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!raw || raw.length > 1800) return null;
  const fold = foldPt(raw).replace(/\s+/g, ' ').trim();

  // 1) Listar chamados (comando direto ou linguagem natural)
  if (
    /^(?:\/chamados|listar\s+chamados|meus\s+chamados|ver\s+chamados|chamados\s+acompanhados|chamados\s+abertos)\s*$/i.test(fold) ||
    /^(?:quero\s+saber|me\s+(?:fale|diga|mostre|conte|informe)|fale|diga|mostre|mostrar|consultar|ver|quais(?:\s+sao)?|como\s+estao|status|resumo)\s+(?:sobre\s+|dos\s+|de\s+)?(?:os\s+)?meus\s+chamados(?:\s+(?:ativos|abertos|em\s+aberto|atuais|no\s+portal|da\s+techub|techub))?\s*\??$/i.test(fold)
  ) {
    return { action: 'list', query: '', raw };
  }

  // 2) Encerrar / fechar chamado (nunca conflita com "encerrar"/"fechar" sozinho da sessao)
  const closeM = raw.match(/^\s*(?:encerrar|fechar|finalizar|concluir)\s+(?:o\s+)?chamado(?:\s+(?:da\s+)?(?:s[e\u00e9]rie|incidente|n[\u00ba\u00b0o.]*))?\s+([A-Za-z0-9._-]{3,40})(?:[\s,;:.\-]+([\s\S]+))?$/i);
  if (closeM) {
    const query = closeM[1].trim();
    const rest = String(closeM[2] || '').trim();
    const sol = extractLabeledField(rest, 'solucao|solu\u00e7\u00e3o|resolucao|resolu\u00e7\u00e3o') || rest.replace(/^(?:solu[c\u00e7][a\u00e3]o|resolu[c\u00e7][a\u00e3]o)\s*[:=-]?\s*/i, '').trim();
    return { action: 'close', query, raw, solution: sol };
  }

  // 3) Consultar status / acompanhar / falar sobre chamado (linguagem natural)
  const stM = raw.match(/^\s*(?:(?:status|consultar|ver|acompanhar|checar|verificar)\s+(?:do\s+|o\s+)?chamado|\/acompanhar|acompanhar(?:\s+(?:s[e\u00e9]rie|incidente))?)\s+(?:(?:s[e\u00e9]rie|incidente|n[\u00ba\u00b0o.]*)\s*[:#-]?\s*)?([A-Za-z0-9._-]{3,40})\s*$/i);
  if (stM) {
    return { action: 'status', query: stM[1].trim(), raw };
  }
  // Perguntas naturais: "fale sobre o chamado para techub 99N253402347", "como esta o chamado 99N253402347?", "resumo do chamado 261228-000107"
  if (/\b(?:chamado|incidente|ticket)\b/.test(fold) && !/\b(?:abrir|novo|atualizar|editar|alimentar|encerrar|fechar|finalizar|concluir|inserir)\b/.test(fold)) {
    const cleanedQ = raw.replace(/\bBR[A-Z]{2}\d{2,4}\b/ig, ' ');
    const codeM = cleanedQ.match(/\b(\d{6}-\d{4,}|[A-Z0-9]{2,}[0-9][A-Z0-9._-]{3,30})\b/i);
    if (codeM) {
      return { action: 'status', query: codeM[1].trim(), raw };
    }
  }

  // 4) Atualizar / alimentar chamado ("atualizar chamado <q> ..." ou "serie <q> inserir ...")
  const updM = raw.match(/^\s*(?:atualizar|editar|alimentar|alterar|completar)\s+(?:o\s+)?chamado(?:\s+(?:da\s+)?(?:s[e\u00e9]rie|incidente))?\s+([A-Za-z0-9._-]{3,40})[\s,;:\-]+([\s\S]+)$/i)
    || raw.match(/^\s*s[e\u00e9]rie\s+([A-Za-z0-9._-]{3,40})\s+(?:inserir|adicionar|atualizar|registrar|colocar|incluir)\s+([\s\S]+)$/i);
  if (updM) {
    const query = updM[1].trim();
    const rest = updM[2].trim();
    const inc = extractLabeledField(rest, 'incidente|n[\\u00ba\\u00b0o.]*\\s*(?:do\\s+)?incidente|numero\\s+(?:do\\s+)?incidente')
      || (rest.match(/\bincidente\s*[:#-]?\s*([A-Za-z0-9._-]{3,40})/i)?.[1] || '');
    const proto = extractLabeledField(rest, 'protocolo')
      || (rest.match(/\bprotocolo\s*[:#-]?\s*([A-Za-z0-9._-]{3,40})/i)?.[1] || '');
    const prob = extractLabeledField(rest, 'defeito|problema');
    const sol = extractLabeledField(rest, 'solucao|solu\u00e7\u00e3o|resolucao|resolu\u00e7\u00e3o');
    const st = extractLabeledField(rest, 'status|situacao|situa\u00e7\u00e3o');
    const obs = extractLabeledField(rest, 'obs|observacao|observa\u00e7\u00e3o|nota|mensagem|comentario|coment\u00e1rio');
    const note = obs || ((!inc && !proto && !prob && !sol && !st) ? rest : '');
    return {
      action: 'update',
      query,
      raw,
      incident_number: inc,
      protocolo: proto,
      problem: prob,
      solution: sol,
      status: st,
      note,
    };
  }

  // 5) Abrir novo chamado
  const openM = raw.match(/^\s*(?:(?:quero|preciso|pode|por\s+favor,?\s*)?\s*)?(?:\/chamado|abrir\s+(?:um\s+)?chamado|novo\s+chamado)\b[\s,;:\-]*([\s\S]*)$/i);
  if (openM) {
    const rest = String(openM[1] || '').trim();
    const fRest = foldPt(rest);
    let brand = '';
    if (/\bzebra\b/.test(fRest)) brand = 'Zebra';
    else if (/\bxerox\b/.test(fRest)) brand = 'Xerox';
    else if (/\blexmark\b/.test(fRest)) brand = 'Lexmark';
    const unitM = rest.match(/\b(BR[A-Z]{2}\d{2,4})\b/i);
    const unit = unitM ? unitM[1].toUpperCase() : '';
    let serial = extractLabeledField(rest, 'serie|s\u00e9rie|serial|n[\\u00ba\\u00b0o.]*\\s*s[e\\u00e9]rie')
      || (rest.match(/\bs[e\u00e9]ries?\s*[:#-]?\s*([A-Za-z0-9._-]{3,40})/i)?.[1] || '');
    if (!serial && rest) {
      serial = extractPrinterSerialCandidate(rest);
    }
    if (serial && unit && serial.toUpperCase() === unit) serial = '';
    const serInfo = serial ? classifyPrinterSerial(serial) : null;
    if (serInfo && serInfo.matchedRule && !brand) brand = serInfo.label || serInfo.brand;
    else if (serInfo && serInfo.matchedRule && serInfo.model && !brand.includes(serInfo.model)) brand = serInfo.label;
    const inc = extractLabeledField(rest, 'incidente|numero\\s+(?:do\\s+)?incidente');
    const problem = extractLabeledField(rest, 'defeito|problema|descricao|descri\u00e7\u00e3o')
      || rest
        .replace(/\b(?:zebra|xerox|lexmark|impressora|s[e\u00e9]rie|serial)\b/ig, ' ')
        .replace(serial ? new RegExp(serial.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig') : /(?!)/, ' ')
        .replace(unit ? new RegExp(`\\b${unit}\\b`, 'ig') : /(?!)/, ' ')
        .replace(/[,;:\-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return {
      action: 'open',
      query: serial || inc || '',
      raw,
      brand,
      serial,
      unit,
      incident_number: inc,
      problem: problem.slice(0, 280),
      contato: extractLabeledField(rest, 'contato|nome|solicitante'),
      tel: extractLabeledField(rest, 'tel|telefone|fone|celular'),
      departamento: extractLabeledField(rest, 'departamento|setor'),
      endereco: extractLabeledField(rest, 'endereco|endere\u00e7o'),
      horario: extractLabeledField(rest, 'horario|hor\u00e1rio'),
    };
  }

  return null;
}

export async function findMonitorByQuery(deviceId: string, userKey: string, query: string) {
  const q = cleanStr(query, 80);
  if (!q) return null;
  const qNorm = normKey(q);
  const { data } = await db
    .from('ticket_monitors')
    .select('*')
    .eq('device_id', deviceId)
    .eq('user_key', userKey)
    .order('last_update_at', { ascending: false })
    .limit(100);
  const rows = data || [];
  return (
    rows.find((r: any) => normKey(r.incident_number) === qNorm || normKey(r.serial) === qNorm || normKey(r.portal_ticket_id) === qNorm) ||
    rows.find((r: any) => normKey(r.incident_number).includes(qNorm) || normKey(r.serial).includes(qNorm)) ||
    null
  );
}

export function formatTicketStatusWhatsApp(mon: any, events: any[]): string {
  const lines: string[] = [];
  const head = [
    mon.serial ? `S\u00e9rie: *${mon.serial}*` : '',
    mon.incident_number ? `Incidente: *${mon.incident_number}*` : '',
  ].filter(Boolean).join(' | ');
  lines.push(`*Acompanhamento de Chamado*`);
  if (head) lines.push(head);
  lines.push(`Status: *${mon.status || 'Aberto'}*`);
  if (mon.model_location) lines.push(`Modelo/Localidade: ${mon.model_location}`);
  if (mon.problem) lines.push(`Problema: ${mon.problem}`);
  if (mon.solution) lines.push(`Solu\u00e7\u00e3o: ${mon.solution}`);
  if (mon.requester) lines.push(`Solicitante: ${mon.requester}`);
  if (mon.opened_at) lines.push(`Abertura: ${mon.opened_at}`);
  if (mon.closed_at) lines.push(`Fechamento: ${mon.closed_at}`);
  if (mon.last_checked_date) lines.push(`\u00daltima verifica\u00e7\u00e3o: ${mon.last_checked_date}`);
  const recent = (events || []).slice(-4);
  if (recent.length) {
    lines.push('');
    lines.push('*Linha do tempo recente:*');
    recent.forEach((ev: any, idx: number) => {
      const dt = String(ev.event_at || ev.created_at || '').slice(0, 16).replace('T', ' ');
      lines.push(`${idx + 1}. ${ev.title || 'Atualiza\u00e7\u00e3o'}${dt ? ` (${dt})` : ''}: ${String(ev.content || '').slice(0, 220)}`);
    });
  }
  return lines.join('\n');
}

export function formatTicketListWhatsApp(monitors: any[]): string {
  if (!monitors.length) {
    return 'Nenhum chamado em acompanhamento no momento.\n\nPara abrir, envie: `abrir chamado zebra serie <numero> <defeito>`\nPara consultar: `status chamado <serie ou incidente>`';
  }
  const lines = [`*Chamados em acompanhamento (${monitors.length}):*`];
  monitors.slice(0, 15).forEach((m: any, i: number) => {
    const idTxt = [m.serial || '', m.incident_number ? `Inc. ${m.incident_number}` : ''].filter(Boolean).join(' · ') || 'Chamado';
    lines.push(`${i + 1}. *${idTxt}* — ${m.status || 'Aberto'}${m.problem ? ` (${String(m.problem).slice(0, 60)})` : ''}`);
  });
  lines.push('');
  lines.push('Envie `status chamado <s\u00e9rie>` para detalhes, `atualizar chamado <s\u00e9rie> ...` para atualizar ou `encerrar chamado <s\u00e9rie> solu\u00e7\u00e3o: ...` para encerrar.');
  return lines.join('\n');
}

export async function openTicketFromWhatsApp(
  deviceId: string,
  userKey: string,
  cmd: WaTicketCommand,
  requesterFallback = '',
) {
  const serial = cleanStr(cmd.serial, 80).toUpperCase();
  const inc = cleanStr(cmd.incident_number, 64);
  if (!serial && !inc) {
    return {
      ok: false,
      reply: 'Para abrir o chamado, informe pelo menos o n\u00famero de s\u00e9rie da impressora.\nEx.: `abrir chamado zebra serie 99N253402347 brsp38 pe\u00e7a danificada`',
    };
  }
  const serInfo = serial ? classifyPrinterSerial(serial) : null;
  if (serInfo && serInfo.matchedRule && !serInfo.valid) {
    return {
      ok: false,
      reply: `${serInfo.error}\nVerifique a etiqueta do equipamento e reenvie o n\u00famero de s\u00e9rie correto.`,
    };
  }
  const resolvedBrandModel = (serInfo && serInfo.matchedRule && serInfo.label) ? serInfo.label : (cmd.brand || '');
  const nowIso = new Date().toISOString();
  const today = localDateYmd();
  const mk = buildMonitorKey({ serial, incident_number: inc });
  const modelLoc = [resolvedBrandModel, cmd.unit || ''].filter(Boolean).join(' / ');
  const requester = cleanStr(cmd.contato || requesterFallback, 160);
  const problem = cleanStr(cmd.problem, 300) || 'Defeito informado via WhatsApp';

  const scriptLines = [
    `Contato no local: ${requester || 'N\u00e3o informado'}`,
    `Tel.: ${cmd.tel || 'N\u00e3o informado'}`,
    `N\u00ba s\u00e9rie da impressora: ${serial || 'N\u00e3o informado'}`,
    `Defeito: ${problem}`,
    `Descri\u00e7\u00e3o: ${problem}`,
    `Testes Realizados: N\u00e3o informado`,
    `Departamento: ${cmd.departamento || 'N\u00e3o informado'}`,
    `Desvio/Backup ativado: N\u00e3o`,
    `Hor\u00e1rio de atendimento: ${cmd.horario || 'N\u00e3o informado'}`,
    `Endere\u00e7o atualizado: ${[cmd.unit, cmd.endereco].filter(Boolean).join(' - ') || 'N\u00e3o informado'}`,
    `Necess\u00e1rio integra\u00e7\u00e3o/Libera\u00e7\u00e3o: N\u00e3o`,
    `Necess\u00e1rio Atendimento Presencial: Sim`,
  ];
  const script = scriptLines.join('\n');

  const { data: existing } = await db
    .from('ticket_monitors')
    .select('*')
    .eq('device_id', deviceId)
    .eq('user_key', userKey)
    .eq('monitor_key', mk)
    .maybeSingle();

  let mon = existing;
  if (!existing) {
    const { data: created, error } = await db
      .from('ticket_monitors')
      .insert({
        device_id: deviceId,
        user_key: userKey,
        monitor_key: mk,
        serial,
        incident_number: inc,
        portal_slug: 'techub',
        model_location: modelLoc,
        problem,
        requester,
        status: 'Aberto',
        opened_at: today,
        summary_text: script,
        has_unread: true,
        last_checked_at: nowIso,
        last_checked_date: today,
        last_update_at: nowIso,
        updated_at: nowIso,
      })
      .select('*')
      .single();
    if (error || !created) throw new Error('Falha ao salvar chamado: ' + (error?.message || 'erro'));
    mon = created;
  } else {
    const { data: updated } = await db
      .from('ticket_monitors')
      .update({
        problem: problem || existing.problem,
        model_location: modelLoc || existing.model_location,
        requester: requester || existing.requester,
        summary_text: script,
        has_unread: true,
        last_update_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', existing.id)
      .select('*')
      .single();
    mon = updated || existing;
  }

  await insertEventDedup(mon.id, deviceId, {
    event_type: 'created',
    new_status: mon.status || 'Aberto',
    title: 'Chamado aberto via WhatsApp',
    content: `S\u00e9rie ${serial || '-'}${cmd.unit ? ' (' + cmd.unit + ')' : ''} — ${problem}`,
    event_at: nowIso,
  });
  if (serial) await ensureSerialWatch(deviceId, userKey, serial, 'techub');

  const reply = [
    `*Chamado registrado e monitoramento di\u00e1rio ativado!*`,
    serial ? `S\u00e9rie: *${serial}*${cmd.brand ? ` (${cmd.brand})` : ''}${cmd.unit ? ` · Unidade: *${cmd.unit}*` : ''}` : '',
    '',
    '*Script padronizado:*',
    script,
    '',
    `J\u00e1 dispon\u00edvel na sidebar de Acompanhamento do painel web.`,
    `Comandos: \`status chamado ${serial || inc}\`, \`atualizar chamado ${serial || inc} incidente <num>\`, \`encerrar chamado ${serial || inc} solu\u00e7\u00e3o: ...\``,
  ].filter(Boolean).join('\n');

  return { ok: true, monitor: mon, reply };
}

export async function updateTicketFromWhatsApp(
  deviceId: string,
  userKey: string,
  cmd: WaTicketCommand,
) {
  const mon = await findMonitorByQuery(deviceId, userKey, cmd.query);
  if (!mon) {
    return { ok: false, reply: `N\u00e3o encontrei chamado acompanhado para *${cmd.query}*. Envie \`listar chamados\` para ver os dispon\u00edveis.` };
  }
  const nowIso = new Date().toISOString();
  const patch: Record<string, any> = { updated_at: nowIso, last_update_at: nowIso, has_unread: true };
  const changes: string[] = [];

  if (cmd.incident_number) { patch.incident_number = cmd.incident_number; changes.push(`Incidente: ${cmd.incident_number}`); }
  if (cmd.problem) { patch.problem = cmd.problem; changes.push(`Problema: ${cmd.problem}`); }
  if (cmd.solution) { patch.solution = cmd.solution; changes.push(`Solu\u00e7\u00e3o: ${cmd.solution}`); }
  if (cmd.status) { patch.status = cmd.status; changes.push(`Status: ${cmd.status}`); }
  if (cmd.protocolo) changes.push(`Protocolo: ${cmd.protocolo}`);
  if (cmd.note) changes.push(`Observa\u00e7\u00e3o: ${cmd.note}`);

  if (!changes.length) {
    return { ok: false, reply: `Informe o que deseja atualizar no chamado *${mon.serial || mon.incident_number}* (ex.: \`incidente: 261228-000107\`, \`protocolo: ABC\`, \`status: Em andamento\` ou uma observa\u00e7\u00e3o).` };
  }

  await db.from('ticket_monitors').update(patch).eq('id', mon.id);
  await insertEventDedup(mon.id, deviceId, {
    event_type: cmd.status ? 'status_change' : 'user_note',
    prev_status: mon.status || '',
    new_status: cmd.status || mon.status || '',
    title: 'Atualiza\u00e7\u00e3o via WhatsApp',
    content: changes.join(' | '),
    event_at: nowIso,
  });

  const det = await getMonitorDetail(deviceId, userKey, mon.id, false);
  return {
    ok: true,
    reply: `*Chamado atualizado!*\n${changes.join('\n')}\n\n${det.ok ? formatTicketStatusWhatsApp(det.monitor, det.events) : ''}`.trim(),
  };
}

export async function closeTicketFromWhatsApp(
  deviceId: string,
  userKey: string,
  cmd: WaTicketCommand,
) {
  const mon = await findMonitorByQuery(deviceId, userKey, cmd.query);
  if (!mon) {
    return { ok: false, reply: `N\u00e3o encontrei chamado acompanhado para *${cmd.query}*. Envie \`listar chamados\` para ver os dispon\u00edveis.` };
  }
  const nowIso = new Date().toISOString();
  const today = localDateYmd();
  const sol = cleanStr(cmd.solution, 600);
  const patch: Record<string, any> = {
    status: 'Encerrado',
    closed_at: today,
    has_unread: true,
    last_update_at: nowIso,
    updated_at: nowIso,
  };
  if (sol) patch.solution = sol;

  await db.from('ticket_monitors').update(patch).eq('id', mon.id);
  await insertEventDedup(mon.id, deviceId, {
    event_type: 'closed',
    prev_status: mon.status || 'Aberto',
    new_status: 'Encerrado',
    title: 'Chamado encerrado via WhatsApp',
    content: sol ? `Solu\u00e7\u00e3o: ${sol}` : 'Chamado marcado como Encerrado pelo usu\u00e1rio. Conversa mantida no hist\u00f3rico.',
    event_at: nowIso,
  });

  return {
    ok: true,
    reply: `*Chamado encerrado!*\nS\u00e9rie: *${mon.serial || '-'}*${mon.incident_number ? ` | Incidente: *${mon.incident_number}*` : ''}\nStatus: *Encerrado* (${today})${sol ? `\nSolu\u00e7\u00e3o: ${sol}` : ''}\n\nA conversa continua salva na sidebar de Acompanhamento at\u00e9 voc\u00ea pedir para remover.`,
  };
}

export interface TicketAttachment {
  name: string;
  url: string;
  drive_id?: string;
  mime?: string;
  source?: string;
  caption?: string;
  added_at: string;
}

export async function attachMediaToTicket(
  deviceId: string,
  userKey: string,
  queryOrMonitorId: string,
  att: Omit<TicketAttachment, 'added_at'>,
) {
  const q = cleanStr(queryOrMonitorId, 80);
  if (!q) return { ok: false, error: 'Informe o chamado (serie, incidente ou id)' };
  let mon: any = null;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(q)) {
    const { data } = await db
      .from('ticket_monitors')
      .select('*')
      .eq('device_id', deviceId)
      .eq('user_key', userKey)
      .eq('id', q)
      .maybeSingle();
    mon = data;
  }
  if (!mon) mon = await findMonitorByQuery(deviceId, userKey, q);
  if (!mon) return { ok: false, error: `Chamado "${q}" nao encontrado` };

  const nowIso = new Date().toISOString();
  const snap = (mon.raw_snapshot && typeof mon.raw_snapshot === 'object') ? { ...mon.raw_snapshot } : {};
  const prevList: TicketAttachment[] = Array.isArray(snap.attachments) ? snap.attachments : [];
  const nextAtt: TicketAttachment = {
    name: cleanStr(att.name, 160) || 'imagem.jpg',
    url: cleanStr(att.url, 500),
    drive_id: cleanStr(att.drive_id || '', 120),
    mime: cleanStr(att.mime || 'image/jpeg', 80),
    source: cleanStr(att.source || 'web', 32),
    caption: cleanStr(att.caption || '', 300),
    added_at: nowIso,
  };
  const deduped = prevList.filter((x) => !(x && ((nextAtt.drive_id && x.drive_id === nextAtt.drive_id) || (nextAtt.url && x.url === nextAtt.url))));
  deduped.push(nextAtt);
  snap.attachments = deduped.slice(-30);

  await db
    .from('ticket_monitors')
    .update({ raw_snapshot: snap, has_unread: true, last_update_at: nowIso, updated_at: nowIso })
    .eq('id', mon.id);

  await insertEventDedup(mon.id, deviceId, {
    event_type: 'attachment',
    new_status: mon.status || '',
    title: `Imagem anexada (${nextAtt.source === 'whatsapp' ? 'WhatsApp' : 'Painel Web'})`,
    content: [
      nextAtt.name,
      nextAtt.caption ? `Legenda: ${nextAtt.caption}` : '',
      nextAtt.url ? `Link: ${nextAtt.url}` : '',
    ].filter(Boolean).join(' | '),
    event_at: nowIso,
  });

  const det = await getMonitorDetail(deviceId, userKey, mon.id, false);
  return {
    ok: true,
    attachment: nextAtt,
    monitor: det.ok ? det.monitor : mon,
    events: det.ok ? det.events : [],
  };
}

export async function findDriveTicketByQuery(ownerDrv: any, query: string): Promise<{
  found: boolean;
  fileName?: string;
  link?: string;
  script?: string;
  data?: Record<string, any>;
  title?: string;
  createdAt?: string;
  updatedAt?: string;
}> {
  const q = cleanStr(query, 80);
  if (!q || !ownerDrv || !ownerDrv.access_token || !ownerDrv.folder_id) return { found: false };
  try {
    const subId = await ensureSubfolder(ownerDrv, String(ownerDrv.folder_id), 'chamados');
    const qNorm = normKey(q);
    const listUrl = 'https://www.googleapis.com/drive/v3/files?fields=files(id,name,mimeType,modifiedTime,createdTime,webViewLink)&orderBy=modifiedTime desc&pageSize=40&q=' +
      encodeURIComponent(`'${subId}' in parents and trashed = false`);
    const lr = await driveFetch(ownerDrv, listUrl, { method: 'GET' });
    if (!lr.ok) return { found: false };
    const ld = await lr.json();
    const files = Array.isArray(ld?.files) ? ld.files : [];
    const readFileObj = async (f: any) => {
      const dlUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(String(f.id))}?alt=media`;
      const dr = await driveFetch(ownerDrv, dlUrl, { method: 'GET' });
      if (!dr.ok) return { rawText: '', obj: null };
      const rawText = await dr.text();
      try { return { rawText, obj: JSON.parse(rawText) }; } catch (_) { return { rawText, obj: null }; }
    };
    let match = files.find((f: any) => normKey(f?.name || '').includes(qNorm));
    let loaded: { rawText: string; obj: any } | null = null;
    if (match && match.id) {
      loaded = await readFileObj(match);
    } else {
      // Fallback: arquivos salvos como tk_*.json — procura por serial/ticket_number/script dentro do JSON
      for (const f of files.slice(0, 20)) {
        if (!f?.id) continue;
        const res = await readFileObj(f);
        const o = res.obj;
        const hay = o
          ? normKey([o.title, o.serial, o.ticket_number, o.data?.serie, o.data?.numero_incidente, o.data?.protocolo, o.script].filter(Boolean).join(' '))
          : normKey(res.rawText);
        if (hay.includes(qNorm)) {
          match = f;
          loaded = res;
          break;
        }
      }
    }
    if (!match || !match.id) return { found: false };
    if (!loaded || (!loaded.rawText && !loaded.obj)) {
      return { found: true, fileName: match.name, link: match.webViewLink || '', createdAt: match.createdTime || '', updatedAt: match.modifiedTime || '' };
    }
    if (loaded.obj) {
      const obj = loaded.obj;
      return {
        found: true,
        fileName: match.name,
        link: match.webViewLink || '',
        title: String(obj?.title || match.name || ''),
        script: String(obj?.script || ''),
        data: (obj?.data && typeof obj.data === 'object') ? obj.data : undefined,
        createdAt: String(obj?.created_at || match.createdTime || match.modifiedTime || ''),
        updatedAt: String(obj?.updated_at || match.modifiedTime || ''),
      };
    }
    return {
      found: true,
      fileName: match.name,
      link: match.webViewLink || '',
      title: String(match.name || ''),
      script: loaded.rawText.slice(0, 2400),
      createdAt: String(match.createdTime || match.modifiedTime || ''),
      updatedAt: String(match.modifiedTime || ''),
    };
  } catch (_) {
    return { found: false };
  }
}
