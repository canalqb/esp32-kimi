// Catalogo de MCPs coletado dos diretorios publicos (mcp.so, PulseMCP, Glama).
// Tabela: esp32.mcp_catalog (migration 0029_mcp_catalog.sql).
import { db } from './util.ts';

export interface McpCatalogItem {
  id: number;
  name: string;
  description: string;
  link: string;
  kind: 'server' | 'client';
  kind_label: string;
  source: string;
  sources: string[];
  category: string;
  author: string;
  remote: boolean;
  endpoint: string;
  repo_url: string;
  verified: boolean;
  slug: string;
}

export interface McpCatalogQuery {
  q?: string;
  kind?: string;
  source?: string;
  category?: string;
  page?: number;
  limit?: number;
  remote_only?: boolean;
}

const ALLOWED_KINDS = new Set(['server', 'client']);
const ALLOWED_SOURCES = new Set(['pulsemcp', 'mcp.so', 'glama', 'other']);

const CATEGORY_PT_MAP: Record<string, string> = {
  'ai': 'IA',
  'ai & ml': 'IA e Aprendizado de M\u00e1quina',
  'analytics': 'An\u00e1lise de Dados',
  'api': 'APIs',
  'api development': 'Desenvolvimento de APIs',
  'art & culture': 'Arte e Cultura',
  'audio': '\u00c1udio',
  'automation': 'Automa\u00e7\u00e3o',
  'blockchain': 'Blockchain',
  'browser automation': 'Automa\u00e7\u00e3o de Navegador',
  'calendar': 'Calend\u00e1rio',
  'chat': 'Chat',
  'cloud': 'Nuvem',
  'cloud platforms': 'Plataformas em Nuvem',
  'code': 'C\u00f3digo',
  'coding': 'Programa\u00e7\u00e3o',
  'coding agents': 'Agentes de Programa\u00e7\u00e3o',
  'communication': 'Comunica\u00e7\u00e3o',
  'content': 'Conte\u00fado',
  'crm': 'CRM',
  'customer support': 'Suporte ao Cliente',
  'data': 'Dados',
  'data science': 'Ci\u00eancia de Dados',
  'database': 'Banco de Dados',
  'databases': 'Bancos de Dados',
  'design': 'Design',
  'developer tools': 'Ferramentas de Desenvolvimento',
  'development': 'Desenvolvimento',
  'devops': 'DevOps',
  'documentation': 'Documenta\u00e7\u00e3o',
  'e-commerce': 'Com\u00e9rcio Eletr\u00f4nico',
  'ecommerce': 'Com\u00e9rcio Eletr\u00f4nico',
  'education': 'Educa\u00e7\u00e3o',
  'email': 'E-mail',
  'entertainment': 'Entretenimento',
  'file management': 'Gerenciamento de Arquivos',
  'file systems': 'Sistemas de Arquivos',
  'files': 'Arquivos',
  'finance': 'Finan\u00e7as',
  'finance & fintech': 'Finan\u00e7as e Fintech',
  'gaming': 'Jogos',
  'general': 'Geral',
  'git': 'Git',
  'health': 'Sa\u00fade',
  'healthcare': 'Sa\u00fade',
  'image': 'Imagem',
  'images': 'Imagens',
  'infrastructure': 'Infraestrutura',
  'iot': 'IoT',
  'knowledge': 'Conhecimento',
  'knowledge & memory': 'Conhecimento e Mem\u00f3ria',
  'location': 'Localiza\u00e7\u00e3o',
  'location services': 'Servi\u00e7os de Localiza\u00e7\u00e3o',
  'maps': 'Mapas',
  'marketing': 'Marketing',
  'media': 'M\u00eddia',
  'memory': 'Mem\u00f3ria',
  'monitoring': 'Monitoramento',
  'music': 'M\u00fasica',
  'news': 'Not\u00edcias',
  'note taking': 'Anota\u00e7\u00f5es',
  'notes': 'Anota\u00e7\u00f5es',
  'official': 'Oficial',
  'other': 'Outros',
  'payments': 'Pagamentos',
  'productivity': 'Produtividade',
  'project management': 'Gest\u00e3o de Projetos',
  'research': 'Pesquisa',
  'sales': 'Vendas',
  'science': 'Ci\u00eancia',
  'scraping': 'Extra\u00e7\u00e3o Web',
  'search': 'Busca',
  'security': 'Seguran\u00e7a',
  'server': 'Servidor',
  'servers': 'Servidores',
  'client': 'Cliente',
  'clients': 'Clientes',
  'social media': 'Redes Sociais',
  'storage': 'Armazenamento',
  'testing': 'Testes',
  'travel': 'Viagens',
  'utilities': 'Utilit\u00e1rios',
  'version control': 'Controle de Vers\u00e3o',
  'video': 'V\u00eddeo',
  'weather': 'Clima',
  'web': 'Web',
  'web scraping': 'Extra\u00e7\u00e3o Web',
  'workflow': 'Fluxo de Trabalho',
};

const ptCache = new Map<string, string>();
const PT_CACHE_MAX = 2500;

function cacheGet(key: string): string | undefined {
  return ptCache.get(key);
}

function cacheSet(key: string, val: string): void {
  if (ptCache.size >= PT_CACHE_MAX) {
    const first = ptCache.keys().next().value;
    if (first !== undefined) ptCache.delete(first);
  }
  ptCache.set(key, val);
}

function looksAlreadyPortuguese(text: string): boolean {
  const s = text.trim();
  if (!s || s.length < 4) return true;
  if (/^(?:Servidor|Cliente)\s+MCP\s+listado\s+em\b/i.test(s)) return true;
  // Palavras fortemente exclusivas de pt-BR
  if (/[\u00e3\u00f5\u00e7]/i.test(s)) return true;
  if (/\b(?:para|com|voc\u00ea|atrav\u00e9s|ferramentas|servidor|servidores|integra\u00e7\u00e3o|gerenciar|consultar|pesquisar|arquivos|dados|banco de dados|usu\u00e1rio|aplicativos)\b/i.test(s)
    && !/\b(?:the|with|and|for|from|that|your|this|into|using|allows|provides|enables)\b/i.test(s)) {
    return true;
  }
  return false;
}

export function translateCategoryLocal(cat: string): string {
  const raw = String(cat || '').trim();
  if (!raw) return '';
  const k = raw.toLowerCase();
  if (CATEGORY_PT_MAP[k]) return CATEGORY_PT_MAP[k];
  const cached = cacheGet('cat:' + k);
  if (cached) return cached;
  return raw;
}

async function fetchGoogleTranslatePt(text: string, timeoutMs = 4500): Promise<string | null> {
  const tryUrl = async (url: string, parse: (data: any) => string | null): Promise<string | null> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'GET',
        signal: ctrl.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept': 'application/json,text/plain,*/*',
        },
      });
      if (!res.ok) return null;
      const data = await res.json();
      return parse(data);
    } catch (_) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  // 1) Google Translate gtx
  const r1 = await tryUrl(
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=pt&dt=t&q=' + encodeURIComponent(text),
    (data) => {
      if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
      let out = '';
      for (const seg of data[0]) {
        if (Array.isArray(seg) && typeof seg[0] === 'string') out += seg[0];
      }
      return out.trim() || null;
    },
  );
  if (r1) return r1;

  // 2) Google Translate dict-chrome-ex
  const r2 = await tryUrl(
    'https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=pt&q=' + encodeURIComponent(text),
    (data) => {
      if (Array.isArray(data)) {
        if (typeof data[0] === 'string') return data[0].trim() || null;
        if (Array.isArray(data[0]) && typeof data[0][0] === 'string') return data[0][0].trim() || null;
      }
      return null;
    },
  );
  if (r2) return r2;

  // 3) MyMemory (gratuito, aceita textos ate ~500 chars)
  if (text.length <= 480) {
    const r3 = await tryUrl(
      'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(text) + '&langpair=en|pt-BR',
      (data) => {
        const t = String(data?.responseData?.translatedText || '').trim();
        if (!t || /^MYMEMORY WARNING/i.test(t)) return null;
        return t;
      },
    );
    if (r3) return r3;
  }

  return null;
}

export async function translateTextsToPtBr(texts: string[]): Promise<string[]> {
  const out = texts.map((t) => String(t || '').trim());
  const pendingIdx: number[] = [];

  for (let i = 0; i < out.length; i++) {
    const s = out[i];
    if (!s || looksAlreadyPortuguese(s)) continue;
    const hit = cacheGet(s);
    if (hit !== undefined) {
      out[i] = hit;
    } else {
      pendingIdx.push(i);
    }
  }

  if (!pendingIdx.length) return out;

  // Agrupa em lotes de ate ~2600 chars para manter 1-2 requisicoes rapidas
  const batches: number[][] = [];
  let cur: number[] = [];
  let curLen = 0;
  for (const idx of pendingIdx) {
    const itemLen = out[idx].length + 24;
    if (cur.length && (curLen + itemLen > 2600 || cur.length >= 14)) {
      batches.push(cur);
      cur = [];
      curLen = 0;
    }
    cur.push(idx);
    curLen += itemLen;
  }
  if (cur.length) batches.push(cur);

  await Promise.all(batches.map(async (batch) => {
    if (batch.length === 1) {
      const idx = batch[0];
      const tr = await fetchGoogleTranslatePt(out[idx], 4000);
      if (tr) {
        cacheSet(out[idx], tr);
        out[idx] = tr;
      }
      return;
    }
    // Delimitador numerico pouco propenso a alteracao pelo tradutor
    const joined = batch.map((idx, k) => `[#${k}#] ${out[idx]}`).join('\n');
    const tr = await fetchGoogleTranslatePt(joined, 4500);
    if (tr) {
      const re = /\[#\s*(\d+)\s*#\]\s*/g;
      const matches: Array<{ k: number; start: number; end: number }> = [];
      let m: RegExpExecArray | null;
      while ((m = re.exec(tr)) !== null) {
        matches.push({ k: Number(m[1]), start: m.index, end: m.index + m[0].length });
      }
      if (matches.length === batch.length) {
        let okAll = true;
        for (let i = 0; i < matches.length; i++) {
          if (matches[i].k !== i) { okAll = false; break; }
        }
        if (okAll) {
          for (let i = 0; i < matches.length; i++) {
            const nextStart = i + 1 < matches.length ? matches[i + 1].start : tr.length;
            const piece = tr.slice(matches[i].end, nextStart).trim();
            const orig = out[batch[i]];
            if (piece) {
              cacheSet(orig, piece);
              out[batch[i]] = piece;
            }
          }
          return;
        }
      }
    }
    // Fallback: traduz individualmente os 6 primeiros para nao estourar tempo
    await Promise.all(batch.slice(0, 6).map(async (idx) => {
      const orig = out[idx];
      const single = await fetchGoogleTranslatePt(orig, 3000);
      if (single) {
        cacheSet(orig, single);
        out[idx] = single;
      }
    }));
  }));

  return out;
}

let facetsCache: { at: number; data: any } | null = null;
const FACETS_TTL_MS = 5 * 60 * 1000;

export async function getCatalogFacets(force = false) {
  const now = Date.now();
  if (!force && facetsCache && (now - facetsCache.at) < FACETS_TTL_MS) return facetsCache.data;
  const { data, error } = await db.rpc('mcp_catalog_facets');
  if (error) throw new Error('falha ao consultar estatisticas do catalogo: ' + error.message);
  const raw = data || {};
  if (Array.isArray(raw.categories) && raw.categories.length) {
    const names = raw.categories.map((c: any) => String(c?.name || ''));
    const prelim = names.map((n: string) => translateCategoryLocal(n));
    const missingIdx: number[] = [];
    const missingTexts: string[] = [];
    for (let i = 0; i < names.length; i++) {
      if (names[i] && prelim[i] === names[i] && !looksAlreadyPortuguese(names[i])) {
        missingIdx.push(i);
        missingTexts.push(names[i]);
      }
    }
    if (missingTexts.length) {
      const translated = await translateTextsToPtBr(missingTexts);
      for (let j = 0; j < missingIdx.length; j++) {
        const idx = missingIdx[j];
        if (translated[j]) {
          prelim[idx] = translated[j];
          cacheSet('cat:' + names[idx].toLowerCase(), translated[j]);
        }
      }
    }
    raw.categories = raw.categories.map((c: any, i: number) => ({
      ...c,
      label: prelim[i] || String(c?.name || ''),
    }));
  }
  facetsCache = { at: now, data: raw };
  return facetsCache.data;
}

export async function searchCatalog(opts: McpCatalogQuery) {
  const page = Math.max(1, Math.min(5000, Number(opts.page) || 1));
  const limit = Math.max(6, Math.min(48, Number(opts.limit) || 24));
  const from = (page - 1) * limit;
  const to = from + limit - 1;

  let query = db
    .from('mcp_catalog')
    .select('id,name,description,link,kind,source,sources,category,author,remote,endpoint,repo_url,verified,slug', { count: 'exact' });

  const kind = String(opts.kind || '').trim().toLowerCase();
  if (ALLOWED_KINDS.has(kind)) query = query.eq('kind', kind);

  const source = String(opts.source || '').trim().toLowerCase();
  if (ALLOWED_SOURCES.has(source)) query = query.contains('sources', [source]);

  const category = String(opts.category || '').trim().slice(0, 100);
  if (category) query = query.eq('category', category);

  if (opts.remote_only === true) query = query.eq('remote', true);

  const q = String(opts.q || '').replace(/[,()%*\\"']/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (q) {
    const pat = `%${q}%`;
    query = query.or(`name.ilike.${pat},description.ilike.${pat},author.ilike.${pat},category.ilike.${pat},repo_url.ilike.${pat},slug.ilike.${pat}`);
  }

  query = query
    .order('verified', { ascending: false })
    .order('remote', { ascending: false })
    .order('name', { ascending: true });

  // Busca uma janela um pouco maior para compensar duplicatas removidas na pagina
  const fetchTo = to + Math.min(limit, 24);
  const { data, error, count } = await query.range(from, fetchTo);
  if (error) throw new Error('falha ao consultar catalogo: ' + error.message);

  const total = count ?? 0;
  // Deduplicacao rigorosa por nome canonico (sem sufixos mcp/server/official), endpoint, repo_url ou link
  const seenKeys = new Set<string>();
  const rows: any[] = [];
  const normUrl = (u: unknown) =>
    String(u || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/[?#].*$/, '')
      .replace(/\/+$/, '');
  const canonName = (n: unknown) =>
    String(n || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\b(model\s+context\s+protocol|mcp|server|servers|client|clients|official|remote|integration|connector)\b/g, ' ')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  for (const r of (data || [])) {
    if (rows.length >= limit) break;
    const k = r.kind === 'client' ? 'client' : 'server';
    const cn = canonName(r.name) || String(r.name || '').trim().toLowerCase();
    const keys = [
      cn ? `cn:${cn}|${k}` : '',
      normUrl(r.endpoint) ? `ep:${normUrl(r.endpoint)}` : '',
      normUrl(r.repo_url) ? `rp:${normUrl(r.repo_url)}` : '',
      normUrl(r.link) ? `lk:${normUrl(r.link)}` : '',
    ].filter(Boolean);
    if (keys.some((key) => seenKeys.has(key))) continue;
    for (const key of keys) seenKeys.add(key);
    rows.push(r);
  }
  const rawDescs = rows.map((r: any) => String(r.description || '').trim().slice(0, 220));
  const rawCats = rows.map((r: any) => translateCategoryLocal(String(r.category || '').trim()));

  const [trDescs, trCats] = await Promise.all([
    translateTextsToPtBr(rawDescs),
    translateTextsToPtBr(rawCats),
  ]);

  const trimTwoLines = (s: string) => {
    const clean = String(s || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= 125) return clean;
    return clean.slice(0, 122).replace(/[\s,.;:-]+$/, '') + '...';
  };

  const items: McpCatalogItem[] = rows.map((r: any, i: number) => {
    const k = r.kind === 'client' ? 'client' : 'server';
    const descPt = trimTwoLines(trDescs[i] || rawDescs[i] || '');
    return {
      id: r.id,
      name: r.name || 'MCP',
      description: descPt,
      link: r.link || '',
      kind: k,
      kind_label: k === 'client' ? 'Cliente' : 'Servidor',
      source: r.source || 'other',
      sources: Array.isArray(r.sources) && r.sources.length ? r.sources.map((s: any) => String(s || '').toLowerCase()).filter(Boolean) : [r.source || 'other'],
      category: trCats[i] || rawCats[i] || '',
      author: r.author || '',
      remote: !!r.remote,
      endpoint: r.endpoint || '',
      repo_url: r.repo_url || '',
      verified: !!r.verified,
      slug: r.slug || '',
    };
  });

  return {
    ok: true,
    total,
    page,
    limit,
    pages: Math.max(1, Math.ceil(total / limit)),
    has_more: (from + items.length) < total,
    items,
  };
}
