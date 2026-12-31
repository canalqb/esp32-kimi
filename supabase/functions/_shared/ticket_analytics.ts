// Modulo de analise operacional e geracao automatica de relatorios de chamados
// - Cruza dados reais de Postgres (esp32.ticket_monitors) e Google Drive (CanalQb_AI/chamados/)
// - Nunca inventa dados nem preenche lacunas com estimativas
// - Gera visao geral, analise mensal, analise geografica, tempo de solucao, detalhamento e conclusoes
// - Formata para WhatsApp (mensagens organizadas) e Chat Web (Markdown + tabelas + blocos ```chart)

import { db } from './util.ts';
import { driveFetch, ensureSubfolder } from './drive.ts';

export interface AnalyticsQuery {
  raw: string;
  focus: 'part' | 'machine' | 'problems' | 'clients' | 'regions' | 'resolution' | 'evolution' | 'general';
  filterTerm: string;
  partCode: string;
  months: number;
  days: number;
  serial: string;
}

export interface NormalizedAnalyticsTicket {
  id: string;
  incident_number: string;
  protocol: string;
  serial: string;
  model: string;
  location: string;
  country: string;
  state: string;
  city: string;
  unit: string;
  requester: string;
  status_raw: string;
  status_bucket: 'aberto' | 'em_andamento' | 'encerrado';
  opened_at: string;
  opened_ts: number | null;
  closed_at: string;
  closed_ts: number | null;
  resolution_days: number | null;
  open_days: number | null;
  problem: string;
  solution: string;
  part_codes: string[];
  searchable: string;
  source: string;
}

export interface MonthlyBucket {
  month: string; // YYYY-MM
  label: string; // MMM/AA
  count: number;
  avg_resolution_days: number | null;
}

export interface GroupBucket {
  name: string;
  count: number;
  avg_resolution_days: number | null;
}

export interface TicketAnalyticsReport {
  query: AnalyticsQuery;
  generated_at: string;
  sources: string[];
  period_start: string;
  period_end: string;
  total_scanned: number;
  total: number;
  open_count: number;
  in_progress_count: number;
  closed_count: number;
  pending_count: number;
  monthly: MonthlyBucket[];
  peak_months: MonthlyBucket[];
  locations: GroupBucket[];
  states: GroupBucket[];
  cities: GroupBucket[];
  problems: GroupBucket[];
  requesters: GroupBucket[];
  parts: GroupBucket[];
  resolution: {
    sample_size: number;
    avg_days: number | null;
    min_days: number | null;
    max_days: number | null;
    pending_list: Array<{
      ref: string;
      serial: string;
      location: string;
      status: string;
      opened_at: string;
      open_days: number | null;
    }>;
  };
  items: NormalizedAnalyticsTicket[];
  conclusions: string[];
  data_gaps: string[];
}

function foldStr(s: unknown): string {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cleanStr(v: unknown, max = 400): string {
  return String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max);
}

function normKey(v: unknown): string {
  return foldStr(v).replace(/[^a-z0-9]+/g, '');
}

const PART_CODE_RE = /\b([A-Z]{1,4}\d{4,}[A-Z0-9-]*|\d{3,6}-\d{2,6}(?:-[A-Z0-9]+)?)\b/g;

function extractPartCodes(text: string): string[] {
  const out = new Set<string>();
  const s = String(text || '').toUpperCase();
  let m: RegExpExecArray | null;
  const re = new RegExp(PART_CODE_RE.source, 'g');
  while ((m = re.exec(s)) !== null) {
    const code = m[1];
    // Ignora datas/incidentes tipo 261228-000107 ou 2026-12-28 ou CEPs 01234-567
    if (/^\d{4}-\d{2}-\d{2}$/.test(code)) continue;
    if (/^\d{6}-\d{6}$/.test(code)) continue;
    if (/^\d{5}-\d{3}$/.test(code)) continue;
    if (/^20\d{6}-\d+$/.test(code)) continue;
    if (code.length >= 5) out.add(code);
  }
  return Array.from(out);
}

export function detectTicketAnalyticsQuery(text: string): AnalyticsQuery | null {
  const raw = String(text || '').trim();
  if (!raw || raw.length > 500) return null;
  const f = foldStr(raw);

  // Nao interceptar comandos explicitos de abrir, atualizar, encerrar ou anexar chamado
  if (/\b(?:abrir|abra|abre|criar|crie|novo|atualizar|atualize|inserir|insira|encerrar|encerre|fechar|feche|anexar|anexe)\s+(?:um\s+|o\s+)?chamado\b/.test(f)) {
    return null;
  }

  const mentionsTicket = /\b(?:chamados?|incidentes?|tickets?|atendimentos?)\b/.test(f);
  const mentionsPart = /\b(?:pecas?|part\s*number|pn|codigo\s+da\s+peca|componentes?)\b/.test(f);
  const mentionsFailure = /\b(?:falhas?|defeitos?|problemas?\s+(?:mais\s+)?recorrentes?|indice\s+de\s+falhas?|ocorrencias?)\b/.test(f);
  const mentionsResolution = /\b(?:tempo\s+(?:medio\s+)?de\s+solucao|tempo\s+(?:medio\s+)?de\s+atendimento)\b/.test(f);
  const mentionsMetrics = /\b(?:quantos?|quantidade|total|relatorio|relatorios|analise|estatisticas?|indicadores?|tempo\s+medio|tempo\s+de\s+solucao|evoluiram|evolucao|historico|ranking|mais\s+recorrentes?|mais\s+abriram|maior\s+tempo|maior\s+indice|distribuicao|por\s+mes|por\s+regiao|por\s+estado|por\s+cidade|por\s+localidade)\b/.test(f);

  const isAnalytical =
    (mentionsTicket && mentionsMetrics) ||
    (mentionsPart && mentionsMetrics) ||
    (mentionsFailure && mentionsMetrics) ||
    mentionsResolution ||
    /^\/\s*(?:relatorio|analise|indicadores)\b/.test(f);

  if (!isAnalytical) return null;

  // Se for consulta direta de 1 unico incidente/serie sem pedir quantidade/relatorio/analise, deixa para o handler individual
  const asksSingleStatus =
    /\b(?:status|andamento|fale\s+sobre|resumo|detalhes|acompanhar)\b/.test(f) &&
    !/\b(?:quantos?|relatorio|analise|estatisticas?|indicadores?|evolu|ranking|recorrentes?|tempo\s+medio|todos)\b/.test(f);
  if (asksSingleStatus) return null;

  let focus: AnalyticsQuery['focus'] = 'general';
  if (mentionsPart) focus = 'part';
  else if (/\b(?:maquinas?|impressoras?|equipamentos?|modelos?)\b/.test(f)) focus = 'machine';
  else if (/\b(?:clientes?|solicitantes?|usuarios?)\b/.test(f)) focus = 'clients';
  else if (/\b(?:regiao|regioes|estado|estados|cidade|cidades|localidade|localidades|pais|paises)\b/.test(f)) focus = 'regions';
  else if (/\b(?:tempo\s+medio|tempo\s+de\s+solucao|prazo|sla)\b/.test(f)) focus = 'resolution';
  else if (/\b(?:evolu|ultimos?\s+\d+\s+mes|por\s+mes|mensal|historico)\b/.test(f)) focus = 'evolution';
  else if (mentionsFailure) focus = 'problems';

  let partCode = '';
  const pm = raw.match(/(?:pe[c\u00e7]a|part\s*number|pn|c[o\u00f3]digo)\s*(?:n[\u00ba\u00b0o.]*)?\s*[:#-]?\s*([A-Za-z0-9][A-Za-z0-9._-]{3,32})/i);
  if (pm) {
    partCode = pm[1].replace(/[?!.,;]+$/, '').trim().toUpperCase();
  } else {
    const codes = extractPartCodes(raw);
    if (codes.length) partCode = codes[0];
  }

  let serial = '';
  const sm = raw.match(/s[e\u00e9]rie\s*[:#-]?\s*([A-Za-z0-9._-]{4,32})/i);
  if (sm) serial = sm[1].replace(/[?!.,;]+$/, '').trim().toUpperCase();

  let filterTerm = partCode || serial;
  if (!filterTerm) {
    const mm = raw.match(/(?:m[a\u00e1]quina|impressora|equipamento|modelo|cliente|unidade|localidade|estado|cidade)\s+([A-Za-z0-9\u00c0-\u00ff._ -]{2,40})/i);
    if (mm) {
      const cand = mm[1].replace(/[?!.,;]+$/, '').trim();
      if (!/^(?:com|que|mais|tem|possui|apresenta|apresentam|abriram|teve|tiveram|esta|estao)$/i.test(cand.split(/\s+/)[0] || '')) {
        filterTerm = cand;
      }
    }
  }

  let months = 0;
  let days = 0;
  const monM = f.match(/\bultimos?\s+(\d{1,2})\s+mes(?:es)?\b/);
  if (monM) months = Math.max(1, Math.min(60, parseInt(monM[1], 10)));
  const dayM = f.match(/\bultimos?\s+(\d{1,3})\s+dias?\b/);
  if (dayM) days = Math.max(1, Math.min(730, parseInt(dayM[1], 10)));
  if (!months && !days && /\bultimo\s+ano\b/.test(f)) months = 12;

  return { raw, focus, filterTerm, partCode, months, days, serial };
}

function parseFlexibleDate(v: unknown): number | null {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  // DD/MM/YYYY[, HH:MM[:SS]]
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (br) {
    const dt = new Date(
      Number(br[3]),
      Number(br[2]) - 1,
      Number(br[1]),
      Number(br[4] || 0),
      Number(br[5] || 0),
      Number(br[6] || 0),
    );
    return isNaN(dt.getTime()) ? null : dt.getTime();
  }
  const iso = Date.parse(s);
  return isNaN(iso) ? null : iso;
}

function classifyStatus(rawStatus: string, hasClosedAt: boolean): 'aberto' | 'em_andamento' | 'encerrado' {
  const f = foldStr(rawStatus);
  if (hasClosedAt || /\b(?:encerrad|fechad|concluid|resolvid|finalizad|closed|resolved|cancelad)\b/.test(f)) {
    return 'encerrado';
  }
  if (/\b(?:andamento|atendimento|aguardando|pendente|peca|tecnico|analise|progress|assigned|scheduled)\b/.test(f)) {
    return 'em_andamento';
  }
  return 'aberto';
}

const BR_STATES: Record<string, string> = {
  AC: 'Acre', AL: 'Alagoas', AP: 'Amap\u00e1', AM: 'Amazonas', BA: 'Bahia', CE: 'Cear\u00e1',
  DF: 'Distrito Federal', ES: 'Esp\u00edrito Santo', GO: 'Goi\u00e1s', MA: 'Maranh\u00e3o', MT: 'Mato Grosso',
  MS: 'Mato Grosso do Sul', MG: 'Minas Gerais', PA: 'Par\u00e1', PB: 'Para\u00edba', PR: 'Paran\u00e1',
  PE: 'Pernambuco', PI: 'Piau\u00ed', RJ: 'Rio de Janeiro', RN: 'Rio Grande do Norte', RS: 'Rio Grande do Sul',
  RO: 'Rond\u00f4nia', RR: 'Roraima', SC: 'Santa Catarina', SP: 'S\u00e3o Paulo', SE: 'Sergipe', TO: 'Tocantins',
};

function parseGeo(locRaw: string, rawObj?: Record<string, any>): { location: string; country: string; state: string; city: string; unit: string } {
  const obj = rawObj || {};
  const unit = cleanStr(obj.unidade || obj.unit || obj.filial || '', 60);
  let city = cleanStr(obj.cidade || obj.city || '', 80);
  let state = cleanStr(obj.estado || obj.uf || obj.state || '', 60);
  let country = cleanStr(obj.pais || obj.country || '', 60);
  const full = [locRaw, obj.local, obj.endereco, obj.departamento, unit, city, state].filter(Boolean).join(' ');

  // Detecta codigo de unidade tipo UNIDADE01 -> Brasil / Sao Paulo
  const brUnit = full.match(/\bBR([A-Z]{2})\d{1,4}\b/i);
  if (brUnit) {
    if (!country) country = 'Brasil';
    const uf = brUnit[1].toUpperCase();
    if (!state && BR_STATES[uf]) state = BR_STATES[uf];
  }
  // Detecta "Cidade - UF" ou "Cidade/UF"
  const cityUf = full.match(/([A-Za-z\u00c0-\u00ff][A-Za-z\u00c0-\u00ff\s]{2,32})\s*[-/]\s*([A-Z]{2})\b/);
  if (cityUf && BR_STATES[cityUf[2]]) {
    if (!city) city = cityUf[1].trim();
    if (!state) state = BR_STATES[cityUf[2]];
    if (!country) country = 'Brasil';
  }
  if (!state) {
    for (const [uf, fullName] of Object.entries(BR_STATES)) {
      if (new RegExp(`\\b${uf}\\b`).test(full) || foldStr(full).includes(foldStr(fullName))) {
        state = fullName;
        if (!country) country = 'Brasil';
        break;
      }
    }
  }
  const location = cleanStr(
    [city, state].filter(Boolean).join(' - ') || locRaw || unit || state || city || '',
    140,
  );
  return { location, country, state, city, unit };
}

function normalizeMonitorRow(m: any): NormalizedAnalyticsTicket {
  const snap = (m?.raw_snapshot && typeof m.raw_snapshot === 'object') ? m.raw_snapshot : {};
  const openedAt = cleanStr(m?.opened_at || m?.created_at || '', 64);
  const closedAt = cleanStr(m?.closed_at || '', 64);
  const openedTs = parseFlexibleDate(openedAt);
  const closedTs = parseFlexibleDate(closedAt);
  const statusRaw = cleanStr(m?.status || 'Aberto', 80);
  const bucket = classifyStatus(statusRaw, !!closedTs);
  const now = Date.now();
  const resDays = (openedTs && closedTs && closedTs >= openedTs)
    ? Math.round(((closedTs - openedTs) / 86400000) * 10) / 10
    : null;
  const openDays = (bucket !== 'encerrado' && openedTs && now >= openedTs)
    ? Math.round(((now - openedTs) / 86400000) * 10) / 10
    : null;

  const modelLoc = cleanStr(m?.model_location || '', 160);
  const geo = parseGeo(modelLoc, snap);
  const problem = cleanStr(m?.problem || '', 400);
  const solution = cleanStr(m?.solution || '', 600);
  const summary = cleanStr(m?.summary_text || '', 2000);
  const serial = cleanStr(m?.serial || '', 80);
  const inc = cleanStr(m?.incident_number || '', 80);
  const proto = cleanStr(snap?.protocolo || m?.portal_ticket_id || '', 80);
  const req = cleanStr(m?.requester || '', 140);
  const allText = [inc, proto, serial, modelLoc, problem, solution, summary, req, JSON.stringify(snap).slice(0, 1500)].join(' ');
  const parts = extractPartCodes(allText);

  return {
    id: String(m?.id || inc || serial || Math.random()),
    incident_number: inc,
    protocol: proto,
    serial,
    model: modelLoc.split('/')[0]?.trim() || modelLoc,
    location: geo.location || modelLoc,
    country: geo.country,
    state: geo.state,
    city: geo.city,
    unit: geo.unit,
    requester: req,
    status_raw: statusRaw,
    status_bucket: bucket,
    opened_at: openedAt,
    opened_ts: openedTs,
    closed_at: closedAt,
    closed_ts: closedTs,
    resolution_days: resDays,
    open_days: openDays,
    problem,
    solution,
    part_codes: parts,
    searchable: foldStr(allText),
    source: 'monitor',
  };
}

function normalizeDriveTicketObj(obj: any, fileName: string, modifiedTime: string): NormalizedAnalyticsTicket {
  const d = (obj?.data && typeof obj.data === 'object') ? obj.data : {};
  const script = cleanStr(obj?.script || (typeof obj === 'string' ? obj : ''), 2500);
  const openedAt = cleanStr(obj?.created_at || d.data_abertura || modifiedTime || '', 64);
  const closedAt = cleanStr(d.data_solucao || d.solucao_data || obj?.closed_at || obj?.resolved_at || '', 64);
  const openedTs = parseFlexibleDate(openedAt);
  const closedTs = parseFlexibleDate(closedAt);
  const statusRaw = cleanStr(d.status || obj?.status || (closedTs ? 'Encerrado' : 'Aberto'), 80);
  const bucket = classifyStatus(statusRaw, !!closedTs);
  const now = Date.now();
  const resDays = (openedTs && closedTs && closedTs >= openedTs)
    ? Math.round(((closedTs - openedTs) / 86400000) * 10) / 10
    : null;
  const openDays = (bucket !== 'encerrado' && openedTs && now >= openedTs)
    ? Math.round(((now - openedTs) / 86400000) * 10) / 10
    : null;

  const serial = cleanStr(obj?.serial || d.serie || '', 80);
  const inc = cleanStr(obj?.ticket_number || d.numero_incidente || d.incidente || '', 80);
  const proto = cleanStr(d.protocolo || '', 80);
  const locRaw = cleanStr(d.local || d.endereco || d.departamento || '', 160);
  const geo = parseGeo(locRaw, d);
  const problem = cleanStr(d.defeito || d.problema || d.descricao || '', 400);
  const solution = cleanStr(d.solucao || '', 600);
  const req = cleanStr(d.nome || d.solicitante || d.contato || '', 140);
  const model = cleanStr(d.modelo || d.equipamento || d.impressora || '', 120);
  const allText = [fileName, obj?.title, inc, proto, serial, model, locRaw, problem, solution, req, script].filter(Boolean).join(' ');
  const parts = extractPartCodes(allText);

  return {
    id: String(obj?.id || fileName),
    incident_number: inc,
    protocol: proto,
    serial,
    model,
    location: geo.location || locRaw,
    country: geo.country,
    state: geo.state,
    city: geo.city,
    unit: geo.unit,
    requester: req,
    status_raw: statusRaw,
    status_bucket: bucket,
    opened_at: openedAt,
    opened_ts: openedTs,
    closed_at: closedAt,
    closed_ts: closedTs,
    resolution_days: resDays,
    open_days: openDays,
    problem,
    solution,
    part_codes: parts,
    searchable: foldStr(allText),
    source: 'drive',
  };
}

export async function loadAllTicketsForAnalytics(
  deviceId: string,
  userKey: string,
  ownerDrv?: any,
  extraClientTickets?: any[],
): Promise<{ records: NormalizedAnalyticsTicket[]; sources: string[] }> {
  const sources: string[] = [];
  const byKey = new Map<string, NormalizedAnalyticsTicket>();

  const addRec = (rec: NormalizedAnalyticsTicket) => {
    const k = rec.incident_number
      ? `inc:${normKey(rec.incident_number)}`
      : rec.serial
        ? `ser:${normKey(rec.serial)}|${(rec.opened_at || '').slice(0, 10)}`
        : `id:${normKey(rec.id)}`;
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, rec);
      return;
    }
    // Mescla campos complementares sem duplicar o chamado
    byKey.set(k, {
      ...prev,
      incident_number: prev.incident_number || rec.incident_number,
      protocol: prev.protocol || rec.protocol,
      serial: prev.serial || rec.serial,
      model: prev.model || rec.model,
      location: prev.location || rec.location,
      country: prev.country || rec.country,
      state: prev.state || rec.state,
      city: prev.city || rec.city,
      unit: prev.unit || rec.unit,
      requester: prev.requester || rec.requester,
      problem: prev.problem || rec.problem,
      solution: prev.solution || rec.solution,
      closed_at: prev.closed_at || rec.closed_at,
      closed_ts: prev.closed_ts || rec.closed_ts,
      resolution_days: prev.resolution_days ?? rec.resolution_days,
      part_codes: Array.from(new Set([...prev.part_codes, ...rec.part_codes])),
      searchable: `${prev.searchable} ${rec.searchable}`,
    });
  };

  // 1) Banco Postgres (esp32.ticket_monitors)
  try {
    const { data: monRows } = await db
      .from('ticket_monitors')
      .select('*')
      .eq('device_id', deviceId)
      .eq('user_key', userKey)
      .order('last_update_at', { ascending: false })
      .limit(500);
    if (Array.isArray(monRows) && monRows.length) {
      sources.push(`Acompanhamento de chamados (${monRows.length})`);
      for (const m of monRows) addRec(normalizeMonitorRow(m));
    }
  } catch (_) { /* segue com demais fontes */ }

  // 2) Google Drive (CanalQb_AI/chamados/)
  if (ownerDrv && ownerDrv.access_token && ownerDrv.folder_id) {
    try {
      const subId = await ensureSubfolder(ownerDrv, String(ownerDrv.folder_id), 'chamados');
      const listUrl = 'https://www.googleapis.com/drive/v3/files?fields=files(id,name,mimeType,modifiedTime)&orderBy=modifiedTime desc&pageSize=60&q=' +
        encodeURIComponent(`'${subId}' in parents and trashed = false`);
      const lr = await driveFetch(ownerDrv, listUrl, { method: 'GET' });
      if (lr.ok) {
        const ld = await lr.json();
        const files = (Array.isArray(ld?.files) ? ld.files : []).filter((f: any) =>
          f?.id && !/^image\//i.test(String(f.mimeType || '')) && !/\.(?:png|jpe?g|webp|gif|pdf|mp4)$/i.test(String(f.name || '')),
        ).slice(0, 40);
        if (files.length) {
          let loaded = 0;
          await Promise.all(files.map(async (f: any) => {
            try {
              const dr = await driveFetch(ownerDrv, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(String(f.id))}?alt=media`, { method: 'GET' });
              if (!dr.ok) return;
              const txt = await dr.text();
              let parsed: any = txt;
              try { parsed = JSON.parse(txt); } catch (_) { /* texto puro */ }
              addRec(normalizeDriveTicketObj(parsed, String(f.name || ''), String(f.modifiedTime || '')));
              loaded++;
            } catch (_) { /* ignora arquivo ilegivel */ }
          }));
          if (loaded) sources.push(`Google Drive CanalQb_AI/chamados (${loaded})`);
        }
      }
    } catch (_) { /* ignora erro de Drive */ }
  }

  // 3) Registros extras enviados pelo Chat Web (cache local / Drive do navegador)
  if (Array.isArray(extraClientTickets) && extraClientTickets.length) {
    sources.push(`Chamados locais/Drive do navegador (${extraClientTickets.length})`);
    for (const ct of extraClientTickets.slice(0, 300)) {
      addRec(normalizeDriveTicketObj(ct, String(ct?.title || ct?.id || ''), String(ct?.updated_at || ct?.created_at || '')));
    }
  }

  return { records: Array.from(byKey.values()), sources };
}

const MONTH_PT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function formatMonthLabel(ym: string): string {
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym;
  const idx = Math.max(0, Math.min(11, Number(m[2]) - 1));
  return `${MONTH_PT[idx]}/${m[1].slice(2)}`;
}

function fmtDateBr(ts: number | null, fallback = '-'): string {
  if (!ts) return fallback;
  try {
    return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date(ts));
  } catch (_) {
    return new Date(ts).toISOString().slice(0, 10);
  }
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function fmtDays(n: number | null): string {
  if (n === null || !isFinite(n)) return 'sem dados suficientes';
  return `${String(round1(n)).replace('.', ',')} dia${n === 1 ? '' : 's'}`;
}

function aggregateBy(items: NormalizedAnalyticsTicket[], keyFn: (t: NormalizedAnalyticsTicket) => string[]): GroupBucket[] {
  const map = new Map<string, { count: number; sumDays: number; daySamples: number }>();
  for (const t of items) {
    const keys = keyFn(t).map((x) => cleanStr(x, 80)).filter(Boolean);
    for (const k of keys) {
      const cur = map.get(k) || { count: 0, sumDays: 0, daySamples: 0 };
      cur.count += 1;
      if (t.resolution_days !== null) {
        cur.sumDays += t.resolution_days;
        cur.daySamples += 1;
      }
      map.set(k, cur);
    }
  }
  return Array.from(map.entries())
    .map(([name, v]) => ({
      name,
      count: v.count,
      avg_resolution_days: v.daySamples ? round1(v.sumDays / v.daySamples) : null,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function computeTicketAnalytics(
  allRecords: NormalizedAnalyticsTicket[],
  query: AnalyticsQuery,
  sources: string[],
): TicketAnalyticsReport {
  const now = Date.now();
  let sinceTs = 0;
  if (query.months > 0) sinceTs = now - query.months * 30.4375 * 86400000;
  else if (query.days > 0) sinceTs = now - query.days * 86400000;

  const filterFold = foldStr(query.filterTerm);
  const filterNorm = normKey(query.filterTerm);

  const items = allRecords
    .filter((t) => {
      if (sinceTs && t.opened_ts && t.opened_ts < sinceTs) return false;
      if (filterFold) {
        const hitText = t.searchable.includes(filterFold);
        const hitNorm = filterNorm.length >= 3 && normKey(t.searchable).includes(filterNorm);
        const hitPart = t.part_codes.some((p) => normKey(p) === filterNorm || normKey(p).includes(filterNorm));
        if (!hitText && !hitNorm && !hitPart) return false;
      }
      return true;
    })
    .sort((a, b) => (b.opened_ts || 0) - (a.opened_ts || 0));

  const open_count = items.filter((t) => t.status_bucket === 'aberto').length;
  const in_progress_count = items.filter((t) => t.status_bucket === 'em_andamento').length;
  const closed_count = items.filter((t) => t.status_bucket === 'encerrado').length;
  const pending_count = open_count + in_progress_count;

  const validOpened = items.map((t) => t.opened_ts).filter((x): x is number => x !== null).sort((a, b) => a - b);
  const period_start = validOpened.length ? fmtDateBr(validOpened[0]) : 'N/A';
  const period_end = validOpened.length ? fmtDateBr(validOpened[validOpened.length - 1]) : 'N/A';

  // Analise mensal
  const monthMap = new Map<string, { count: number; sumDays: number; daySamples: number }>();
  for (const t of items) {
    if (!t.opened_ts) continue;
    const d = new Date(t.opened_ts);
    const ym = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    const cur = monthMap.get(ym) || { count: 0, sumDays: 0, daySamples: 0 };
    cur.count += 1;
    if (t.resolution_days !== null) {
      cur.sumDays += t.resolution_days;
      cur.daySamples += 1;
    }
    monthMap.set(ym, cur);
  }
  const monthly: MonthlyBucket[] = Array.from(monthMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, v]) => ({
      month,
      label: formatMonthLabel(month),
      count: v.count,
      avg_resolution_days: v.daySamples ? round1(v.sumDays / v.daySamples) : null,
    }));
  const maxMonthCount = monthly.reduce((acc, m) => Math.max(acc, m.count), 0);
  const peak_months = maxMonthCount > 0 ? monthly.filter((m) => m.count === maxMonthCount) : [];

  // Analise geografica, problemas, solicitantes e pecas
  const locations = aggregateBy(items, (t) => (t.location ? [t.location] : []));
  const states = aggregateBy(items, (t) => (t.state ? [t.state] : []));
  const cities = aggregateBy(items, (t) => (t.city ? [t.city] : []));
  const problems = aggregateBy(items, (t) => (t.problem ? [t.problem] : []));
  const requesters = aggregateBy(items, (t) => (t.requester ? [t.requester] : []));
  const parts = aggregateBy(items, (t) => t.part_codes);

  // Tempo de solucao
  const resSamples = items.map((t) => t.resolution_days).filter((x): x is number => x !== null);
  const avg_days = resSamples.length ? round1(resSamples.reduce((a, b) => a + b, 0) / resSamples.length) : null;
  const min_days = resSamples.length ? round1(Math.min(...resSamples)) : null;
  const max_days = resSamples.length ? round1(Math.max(...resSamples)) : null;

  const pending_list = items
    .filter((t) => t.status_bucket !== 'encerrado')
    .slice(0, 15)
    .map((t) => ({
      ref: t.incident_number || t.protocol || t.serial || t.id,
      serial: t.serial,
      location: t.location || 'N\u00e3o informada',
      status: t.status_raw,
      opened_at: fmtDateBr(t.opened_ts, t.opened_at || '-'),
      open_days: t.open_days,
    }));

  // Lacunas de dados (transparencia obrigatoria)
  const data_gaps: string[] = [];
  if (!items.length) {
    data_gaps.push(
      query.filterTerm
        ? `Nenhum chamado registrado corresponde ao filtro "${query.filterTerm}" nas fontes consultadas.`
        : 'Nenhum chamado registrado nas fontes consultadas.',
    );
  } else {
    if (!monthly.length) data_gaps.push('Datas de abertura ausentes para compor a s\u00e9rie mensal.');
    if (!locations.length && !states.length) data_gaps.push('Dados geogr\u00e1ficos (pa\u00eds/estado/cidade/localidade) n\u00e3o preenchidos nos registros atuais.');
    if (!resSamples.length) data_gaps.push('Ainda n\u00e3o h\u00e1 chamados encerrados com data de abertura e fechamento v\u00e1lidas para calcular tempo de solu\u00e7\u00e3o.');
  }

  // Conclusoes e indicadores reais
  const conclusions: string[] = [];
  if (items.length) {
    if (pending_count > 0) {
      const pct = Math.round((pending_count / items.length) * 100);
      conclusions.push(`Pend\u00eancias atuais (dado real): ${pending_count} de ${items.length} chamado(s) (${pct}%) seguem sem encerramento.`);
    } else {
      conclusions.push(`Todos os ${items.length} chamado(s) analisados constam como encerrados.`);
    }
    if (peak_months.length) {
      conclusions.push(`Maior incid\u00eancia mensal (c\u00e1lculo): ${peak_months.map((m) => `${m.label} (${m.count})`).join(', ')}.`);
    }
    if (locations.length) {
      const topLoc = locations[0];
      conclusions.push(`Maior concentra\u00e7\u00e3o geogr\u00e1fica (dado real): ${topLoc.name} com ${topLoc.count} chamado(s).`);
    }
    if (problems.length && problems[0].count >= 2) {
      conclusions.push(`Recorr\u00eancia identificada (c\u00e1lculo): "${problems[0].name}" aparece em ${problems[0].count} chamado(s).`);
    }
    // Recorrencia por numero de serie
    const serialCounts = aggregateBy(items, (t) => (t.serial ? [t.serial] : [])).filter((s) => s.count >= 2);
    if (serialCounts.length) {
      conclusions.push(`Equipamentos com recorr\u00eancia: ${serialCounts.slice(0, 3).map((s) => `${s.name} (${s.count}x)`).join(', ')}.`);
    }
    if (avg_days !== null) {
      conclusions.push(`Tempo m\u00e9dio de solu\u00e7\u00e3o calculado sobre ${resSamples.length} chamado(s) encerrado(s): ${fmtDays(avg_days)} (m\u00edn. ${fmtDays(min_days)}, m\u00e1x. ${fmtDays(max_days)}).`);
    }
  }

  return {
    query,
    generated_at: new Date().toISOString(),
    sources: sources.length ? sources : ['Nenhuma fonte de chamados dispon\u00edvel no momento'],
    period_start,
    period_end,
    total_scanned: allRecords.length,
    total: items.length,
    open_count,
    in_progress_count,
    closed_count,
    pending_count,
    monthly,
    peak_months,
    locations,
    states,
    cities,
    problems,
    requesters,
    parts,
    resolution: { sample_size: resSamples.length, avg_days, min_days, max_days, pending_list },
    items,
    conclusions,
    data_gaps,
  };
}

function makeAsciiBar(val: number, max: number, width = 10): string {
  if (max <= 0 || val <= 0) return '';
  const n = Math.max(1, Math.round((val / max) * width));
  return '\u2588'.repeat(n);
}

export function formatTicketAnalyticsWhatsApp(rep: TicketAnalyticsReport): string {
  const titleSuffix = rep.query.filterTerm ? ` \u2014 ${rep.query.filterTerm}` : '';
  const lines: string[] = [];

  lines.push(`*Relat\u00f3rio de chamados${titleSuffix}*`);
  lines.push(`Per\u00edodo analisado: ${rep.period_start} a ${rep.period_end} | Fontes: ${rep.sources.join(' + ')}`);
  lines.push('');

  // 1. Resumo executivo / Visao geral
  lines.push('*1. Vis\u00e3o geral*');
  lines.push(`\u2022 Total encontrados: *${rep.total}*` + (rep.query.filterTerm ? ` (de ${rep.total_scanned} no hist\u00f3rico)` : ''));
  lines.push(`\u2022 Abertos: *${rep.open_count}* | Em andamento: *${rep.in_progress_count}* | Encerrados: *${rep.closed_count}*`);
  lines.push(`\u2022 Tempo m\u00e9dio de solu\u00e7\u00e3o: *${fmtDays(rep.resolution.avg_days)}*`);

  if (!rep.total) {
    lines.push('');
    lines.push(rep.data_gaps.join(' '));
    lines.push('_Nenhum dado foi inventado ou estimado._');
    return lines.join('\n');
  }

  // 2. Analise mensal
  lines.push('');
  lines.push('*2. An\u00e1lise mensal*');
  if (rep.monthly.length) {
    const maxM = Math.max(...rep.monthly.map((m) => m.count), 1);
    for (const m of rep.monthly.slice(-12)) {
      const avgTxt = m.avg_resolution_days !== null ? ` (m\u00e9dia ${fmtDays(m.avg_resolution_days)})` : '';
      lines.push(`${m.label}: ${makeAsciiBar(m.count, maxM, 8)} *${m.count}*${avgTxt}`);
    }
    if (rep.peak_months.length) {
      lines.push(`Pico: ${rep.peak_months.map((m) => `${m.label} (${m.count})`).join(', ')}`);
    }
  } else {
    lines.push('Sem datas de abertura suficientes para distribui\u00e7\u00e3o mensal.');
  }

  // 3. Analise geografica
  lines.push('');
  lines.push('*3. An\u00e1lise geogr\u00e1fica*');
  const geoList = rep.locations.length ? rep.locations : rep.states;
  if (geoList.length) {
    for (const g of geoList.slice(0, 8)) {
      const avgTxt = g.avg_resolution_days !== null ? ` | m\u00e9dia ${fmtDays(g.avg_resolution_days)}` : '';
      lines.push(`\u2022 ${g.name}: *${g.count}*${avgTxt}`);
    }
  } else {
    lines.push('Sem dados de localidade/estado/cidade preenchidos nos registros.');
  }

  // 4. Tempo de solucao
  lines.push('');
  lines.push('*4. Tempo de solu\u00e7\u00e3o*');
  if (rep.resolution.sample_size > 0) {
    lines.push(`\u2022 M\u00e9dia: *${fmtDays(rep.resolution.avg_days)}* | M\u00edn.: ${fmtDays(rep.resolution.min_days)} | M\u00e1x.: ${fmtDays(rep.resolution.max_days)} (base: ${rep.resolution.sample_size} encerrado(s))`);
  } else {
    lines.push('\u2022 Ainda n\u00e3o h\u00e1 chamados encerrados com datas de abertura e fechamento para calcular tempo de solu\u00e7\u00e3o.');
  }
  if (rep.resolution.pending_list.length) {
    lines.push(`Pendentes (${rep.pending_count}):`);
    for (const p of rep.resolution.pending_list.slice(0, 5)) {
      const age = p.open_days !== null ? `${fmtDays(p.open_days)} em aberto` : 'tempo em aberto n\u00e3o calcul\u00e1vel';
      lines.push(`\u2022 ${p.ref}${p.serial && p.serial !== p.ref ? ` (s\u00e9rie ${p.serial})` : ''} \u2014 ${p.status} (${age})`);
    }
  }

  // Rankings extras quando relevantes
  if (rep.query.focus === 'problems' && rep.problems.length) {
    lines.push('');
    lines.push('*Problemas mais recorrentes*');
    for (const pr of rep.problems.slice(0, 6)) lines.push(`\u2022 ${pr.name}: *${pr.count}*`);
  } else if (rep.query.focus === 'clients' && rep.requesters.length) {
    lines.push('');
    lines.push('*Solicitantes/Clientes com mais chamados*');
    for (const rq of rep.requesters.slice(0, 6)) lines.push(`\u2022 ${rq.name}: *${rq.count}*`);
  } else if (rep.query.focus === 'part' && !rep.query.partCode && rep.parts.length) {
    lines.push('');
    lines.push('*Pe\u00e7as identificadas nos chamados*');
    for (const pt of rep.parts.slice(0, 6)) lines.push(`\u2022 ${pt.name}: *${pt.count}*`);
  }

  // 5. Detalhamento dos chamados
  lines.push('');
  lines.push(`*5. Detalhamento (${Math.min(rep.items.length, 8)} de ${rep.items.length})*`);
  for (const t of rep.items.slice(0, 8)) {
    const ref = t.incident_number || t.protocol || t.serial || '-';
    const ab = fmtDateBr(t.opened_ts, t.opened_at || '-');
    const fe = t.closed_ts ? fmtDateBr(t.closed_ts) : (t.closed_at || '-');
    const sol = t.resolution_days !== null ? fmtDays(t.resolution_days) : (t.open_days !== null ? `${fmtDays(t.open_days)} em aberto` : '-');
    const desc = t.problem ? ` \u2014 ${t.problem.slice(0, 90)}` : '';
    lines.push(`\u2022 *${ref}* | ${t.status_raw} | Abert.: ${ab} | Fech.: ${fe} | Local: ${t.location || '-'} | Tempo: ${sol}${desc}`);
  }

  // 6. Conclusoes e indicadores
  lines.push('');
  lines.push('*6. Conclus\u00f5es e indicadores*');
  for (const c of rep.conclusions) lines.push(`\u2022 ${c}`);
  if (rep.data_gaps.length) {
    for (const g of rep.data_gaps) lines.push(`\u2022 _Observa\u00e7\u00e3o de dados:_ ${g}`);
  }

  return lines.join('\n').slice(0, 3800);
}

export function formatTicketAnalyticsMarkdown(rep: TicketAnalyticsReport): string {
  const titleSuffix = rep.query.filterTerm ? ` \u2014 ${rep.query.filterTerm}` : '';
  const lines: string[] = [];

  lines.push(`## Relat\u00f3rio de chamados${titleSuffix}`);
  lines.push(`**Per\u00edodo analisado:** ${rep.period_start} a ${rep.period_end} \u00b7 **Fontes reais:** ${rep.sources.join(' + ')}`);
  lines.push('');

  // 1. Resumo executivo (KPIs)
  lines.push('### 1. Vis\u00e3o geral');
  lines.push('| Total de chamados | Abertos | Em andamento | Encerrados | Tempo m\u00e9dio de solu\u00e7\u00e3o |');
  lines.push('|---:|---:|---:|---:|---:|');
  lines.push(`| **${rep.total}** | ${rep.open_count} | ${rep.in_progress_count} | ${rep.closed_count} | ${fmtDays(rep.resolution.avg_days)} |`);
  lines.push('');

  if (!rep.total) {
    lines.push(rep.data_gaps.join(' '));
    lines.push('');
    lines.push('*Nenhum dado foi inventado ou estimado.*');
    return lines.join('\n');
  }

  // 2. Analise mensal + grafico ```chart
  lines.push('### 2. An\u00e1lise mensal');
  if (rep.monthly.length) {
    const sliceM = rep.monthly.slice(-12);
    lines.push('```chart');
    lines.push(JSON.stringify({
      type: 'bar',
      title: `Chamados por m\u00eas${titleSuffix}`,
      labels: sliceM.map((m) => m.label),
      values: sliceM.map((m) => m.count),
    }));
    lines.push('```');
    lines.push('| M\u00eas | Chamados | Tempo m\u00e9dio de solu\u00e7\u00e3o |');
    lines.push('|---|---:|---:|');
    for (const m of sliceM) {
      lines.push(`| ${m.label} | ${m.count} | ${fmtDays(m.avg_resolution_days)} |`);
    }
    if (rep.peak_months.length) {
      lines.push(`\n**Maior incid\u00eancia:** ${rep.peak_months.map((m) => `${m.label} (${m.count})`).join(', ')}.`);
    }
  } else {
    lines.push('Sem datas de abertura suficientes para an\u00e1lise mensal.');
  }
  lines.push('');

  // 3. Analise geografica + grafico ```chart
  lines.push('### 3. An\u00e1lise geogr\u00e1fica');
  const geoList = rep.locations.length ? rep.locations : rep.states;
  if (geoList.length) {
    const topGeo = geoList.slice(0, 10);
    if (topGeo.length >= 2) {
      lines.push('```chart');
      lines.push(JSON.stringify({
        type: 'bar',
        title: `Distribui\u00e7\u00e3o por localidade${titleSuffix}`,
        labels: topGeo.map((g) => g.name),
        values: topGeo.map((g) => g.count),
      }));
      lines.push('```');
    }
    lines.push('| Localidade | Chamados | Tempo m\u00e9dio de solu\u00e7\u00e3o |');
    lines.push('|---|---:|---:|');
    for (const g of topGeo) {
      lines.push(`| ${g.name} | ${g.count} | ${fmtDays(g.avg_resolution_days)} |`);
    }
  } else {
    lines.push('Sem dados de pa\u00eds, estado ou cidade preenchidos nos registros analisados.');
  }
  lines.push('');

  // 4. Tempo de solucao
  lines.push('### 4. Tempo de solu\u00e7\u00e3o');
  if (rep.resolution.sample_size > 0) {
    lines.push(`- **Tempo m\u00e9dio:** ${fmtDays(rep.resolution.avg_days)} (base: ${rep.resolution.sample_size} chamado(s) encerrado(s))`);
    lines.push(`- **M\u00ednimo:** ${fmtDays(rep.resolution.min_days)} \u00b7 **M\u00e1ximo:** ${fmtDays(rep.resolution.max_days)}`);
  } else {
    lines.push('- Sem chamados encerrados com datas de abertura e fechamento v\u00e1lidas para calcular tempo de solu\u00e7\u00e3o.');
  }
  if (rep.resolution.pending_list.length) {
    lines.push(`- **Chamados pendentes (${rep.pending_count}):**`);
    for (const p of rep.resolution.pending_list.slice(0, 10)) {
      lines.push(`  - **${p.ref}**${p.serial && p.serial !== p.ref ? ` (S\u00e9rie ${p.serial})` : ''} \u2014 ${p.status} \u00b7 Local: ${p.location} \u00b7 Abertura: ${p.opened_at} (${p.open_days !== null ? fmtDays(p.open_days) + ' em aberto' : 'tempo em aberto indispon\u00edvel'})`);
    }
  }
  lines.push('');

  // 5. Detalhamento dos chamados
  lines.push('### 5. Detalhamento dos chamados');
  lines.push('| Incidente/Protocolo | S\u00e9rie | Abertura | Encerramento | Localidade | Status | Tempo | Descri\u00e7\u00e3o |');
  lines.push('|---|---|---|---|---|---|---|---|');
  const escCell = (s: string) => String(s || '-').replace(/\|/g, '/').replace(/\r?\n/g, ' ').slice(0, 120);
  for (const t of rep.items.slice(0, 50)) {
    const ref = t.incident_number || t.protocol || '-';
    const ab = fmtDateBr(t.opened_ts, t.opened_at || '-');
    const fe = t.closed_ts ? fmtDateBr(t.closed_ts) : (t.closed_at || '-');
    const tempo = t.resolution_days !== null ? fmtDays(t.resolution_days) : (t.open_days !== null ? `${fmtDays(t.open_days)} (aberto)` : '-');
    lines.push(`| ${escCell(ref)} | ${escCell(t.serial || '-')} | ${escCell(ab)} | ${escCell(fe)} | ${escCell(t.location || '-')} | ${escCell(t.status_raw)} | ${escCell(tempo)} | ${escCell(t.problem || '-')} |`);
  }
  lines.push('');

  // 6. Conclusoes e indicadores
  lines.push('### 6. Conclus\u00f5es e indicadores');
  for (const c of rep.conclusions) lines.push(`- ${c}`);
  if (rep.data_gaps.length) {
    for (const g of rep.data_gaps) lines.push(`- **Lacuna de dados:** ${g}`);
  }

  return lines.join('\n');
}
