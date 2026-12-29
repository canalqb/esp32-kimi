// Busca web sem chave (padrao Colibri ui/web.py)
// - Consulta DuckDuckGo HTML publico (sem API key)
// - Bloqueia enderecos privados/internos (SSRF guard)
// - Formata contexto objetivo para a IA (ex.: pesquisa de precos apos codigo de barras)

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

const PRIVATE_HOST_RE = /^(?:localhost|127\.|10\.|192\.168\.|169\.254\.|0\.|::1|\[::1\]|fc00:|fd00:|172\.(?:1[6-9]|2\d|3[0-1])\.)/i;

export function isPublicHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (!h || h.endsWith('.local') || h.endsWith('.internal')) return false;
    if (PRIVATE_HOST_RE.test(h)) return false;
    return true;
  } catch (_) {
    return false;
  }
}

function decodeHtmlEntities(s: string): string {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => {
      const cp = Number(n);
      return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : '';
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
}

function unwrapDdgUrl(href: string): string {
  const h = decodeHtmlEntities(String(href || '').trim());
  if (!h) return '';
  if (h.startsWith('//')) {
    try {
      const u = new URL('https:' + h);
      const uddg = u.searchParams.get('uddg');
      if (uddg) return uddg;
      return u.toString();
    } catch (_) {
      return '';
    }
  }
  if (h.startsWith('/l/?')) {
    try {
      const u = new URL('https://duckduckgo.com' + h);
      const uddg = u.searchParams.get('uddg');
      if (uddg) return uddg;
    } catch (_) {
      return '';
    }
  }
  return h;
}

export function parseDuckDuckGoHtml(html: string, maxResults = 6): WebSearchResult[] {
  const out: WebSearchResult[] = [];
  const seen = new Set<string>();
  const linkRe = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snipRe = /<(?:a|div|span)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|span)>/gi;

  const links: Array<{ idx: number; url: string; title: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(html)) !== null) {
    const url = unwrapDdgUrl(m[1]);
    const title = stripTags(m[2]);
    if (!url || !title || !isPublicHttpUrl(url)) continue;
    links.push({ idx: m.index, url, title });
  }

  const snippets: Array<{ idx: number; text: string }> = [];
  while ((m = snipRe.exec(html)) !== null) {
    const text = stripTags(m[1]);
    if (text) snippets.push({ idx: m.index, text });
  }

  for (let i = 0; i < links.length && out.length < maxResults; i++) {
    const lk = links[i];
    if (seen.has(lk.url)) continue;
    seen.add(lk.url);
    const nextIdx = i + 1 < links.length ? links[i + 1].idx : html.length;
    const sn = snippets.find((x) => x.idx > lk.idx && x.idx < nextIdx);
    out.push({
      title: lk.title.slice(0, 180),
      url: lk.url.slice(0, 400),
      snippet: (sn ? sn.text : '').slice(0, 320),
    });
  }
  return out;
}

export async function searchWebKeyless(
  query: string,
  opts: { maxResults?: number; timeoutMs?: number; region?: string } = {},
): Promise<{ ok: boolean; query: string; results: WebSearchResult[]; error?: string }> {
  const q = String(query || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!q) return { ok: false, query: '', results: [], error: 'consulta vazia' };
  const maxResults = Math.max(1, Math.min(10, Number(opts.maxResults) || 6));
  const timeoutMs = Math.max(2000, Math.min(12000, Number(opts.timeoutMs) || 6500));
  const kl = opts.region || 'br-pt';

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}&kl=${encodeURIComponent(kl)}`;
    const res = await fetch(url, {
      method: 'GET',
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.5',
      },
    });
    if (!res.ok) return { ok: false, query: q, results: [], error: `HTTP ${res.status}` };
    const html = await res.text();
    const results = parseDuckDuckGoHtml(html, maxResults);
    return { ok: true, query: q, results };
  } catch (e: any) {
    return { ok: false, query: q, results: [], error: String(e?.message || e).slice(0, 160) };
  } finally {
    clearTimeout(timer);
  }
}

export function formatWebSearchContext(query: string, results: WebSearchResult[]): string {
  if (!results.length) {
    return `[Pesquisa web sem chave para "${query}": nenhum resultado retornado. Informe ao usuario que a busca nao trouxe resultados e nao invente precos ou links.]`;
  }
  const lines = [
    `[Pesquisa web sem chave para "${query}" (${results.length} resultados reais — use somente estes dados e links, nao invente precos):]`,
  ];
  results.forEach((r, i) => {
    lines.push(`${i + 1}. ${r.title}${r.snippet ? ' — ' + r.snippet : ''} (${r.url})`);
  });
  return lines.join('\n');
}

export function detectWebOrPriceSearchIntent(text: string): { isPrice: boolean; query: string } | null {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw || raw.length > 260) return null;
  const fold = raw.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const priceRe = /\b(?:pesquis(?:e|ar|a)\s+(?:o\s+)?pre[c]o|qual\s+(?:e\s+)?(?:o\s+)?pre[c]o|quanto\s+custa|pre[c]o\s+(?:de|do|da|desse|deste)|cotacao|comparar\s+pre[c]o)\b/;
  if (priceRe.test(fold)) {
    const cleaned = raw.replace(/^(?:por favor,?\s*)?(?:pesquis[ae]r?|ver|veja|consulte|consultar|buscar|busca|qual\s+[e\u00e9]|quanto\s+custa)\s+(?:o\s+)?(?:pre[\u00e7c]o\s+)?(?:de|do|da)?\s*/i, '').trim();
    return { isPrice: true, query: cleaned ? `${cleaned} preco brasil` : raw };
  }
  const webRe = /^(?:pesquis(?:e|ar|a)|bus(?:que|car|ca))\s+(?:na\s+(?:web|internet|google)\s+)?(?:por\s+|sobre\s+)?(.{3,180})$/i;
  const m = raw.match(webRe);
  if (m) return { isPrice: false, query: m[1].trim() };
  return null;
}
