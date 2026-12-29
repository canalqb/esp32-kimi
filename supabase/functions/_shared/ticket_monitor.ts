// Modulo de acompanhamento automatico de chamados (Techub/Tecnoset)
// - Consulta por Numero do Incidente ou Numero de Serie (inclui abertos e encerrados)
// - Leitura da linha do tempo (/ticket/message/{ticketId}) sem inventar informacoes
// - Controle diario 1x/dia por numero de serie (America/Sao_Paulo)
// - Conversas persistentes em Postgres (esp32.ticket_monitors / ticket_monitor_events / ticket_serial_watches)
// - Chamados encerrados NUNCA sao removidos automaticamente; apenas por acao explicita do usuario

import { db } from './util.ts';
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
  days = 30,
  groupCompanyId?: number | string,
): Promise<{ ok: boolean; error?: string; tickets: NormalizedPortalTicket[]; checked_projects: number; from: string; to: string }> {
  const qNorm = normKey(query);
  const to = localDateYmd();
  const safeDays = Math.max(1, Math.min(365, Number(days) || 30));
  const from = addDaysYmd(to, -safeDays);

  const login = await techubLogin(portal, password, groupCompanyId);
  if (!login.ok) {
    return { ok: false, error: login.error || 'Falha de autenticacao no portal Techub', tickets: [], checked_projects: 0, from, to };
  }

  // Varre todas as empresas do grupo (ex.: TECNOSET e TRSERVICE) quando groupCompanyId nao e fixado
  const companiesToCheck: Array<{ id: number; loginRes?: any }> = [];
  if (groupCompanyId) {
    companiesToCheck.push({ id: Number(login.group_company_id), loginRes: login });
  } else {
    companiesToCheck.push({ id: Number(login.group_company_id), loginRes: login });
    const others = Array.isArray(login.group_companies) ? login.group_companies : [];
    for (const g of others) {
      const gid = Number(g?.id ?? g?.groupCompanyId ?? 0);
      if (gid > 0 && !companiesToCheck.some((c) => c.id === gid)) {
        companiesToCheck.push({ id: gid });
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
    for (const p of projects) {
      const pid = Number(p?.id ?? p?.projectId ?? 0);
      if (pid > 0 && !projIds.includes(pid)) projIds.push(pid);
    }
    if (!projIds.length) continue;

    for (const pid of projIds.slice(0, 8)) {
      checked++;
      const paths = [
        `/ticket/my/queue/ByCreateDate/${gcId}/${pid}/${from}/${to}`,
        `/ticket/my/queue/${gcId}/${pid}`,
      ];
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
            if (!kSer.includes(qNorm) && !kInc.includes(qNorm) && !kPid.includes(qNorm)) continue;
          }
          const mk = buildMonitorKey(nt);
          if (!byKey.has(mk)) byKey.set(mk, nt);
        }
        if (items.length) break;
      }
    }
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

  const search = await techubFollowSearch(portal, password, q, opts.days || 30, opts.groupCompanyId);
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
        days: 30,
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
