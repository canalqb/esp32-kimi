// Busca web sem chave + leitor seguro de paginas (tecnologia absorvida do Colibri ui/web.py).
// Suporta SearXNG (env SEARX_URL) com fallback automatico para DuckDuckGo HTML (gratuito, sem API key)
// e protecao SSRF rigorosa (bloqueia loopback, redes privadas e hosts internos).

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  engine: string;
}

const UA = 'Mozilla/5.0 (compatible; CanalQb-Agent/1.0)';

function decodeHtmlEntities(s: string): string {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isPublicSafeUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const h = u.hostname.toLowerCase();
    if (!h || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return false;
    if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) return false;
    if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) return false;
    return true;
  } catch (_) {
    return false;
  }
}

function unwrapDdgUrl(raw: string): string {
  let u = String(raw || '').trim();
  if (u.startsWith('//')) u = 'https:' + u;
  try {
    const parsed = new URL(u);
    if (parsed.hostname.endsWith('duckduckgo.com') && parsed.pathname.startsWith('/l/')) {
      const target = parsed.searchParams.get('uddg');
      if (target) return target;
    }
  } catch (_) {}
  return u;
}

async function searchSearx(query: string, limit: number, searxUrl: string): Promise<WebSearchResult[]> {
  const url = `${searxUrl.replace(/\/+$/, '')}/search?q=${encodeURIComponent(query)}&format=json&language=pt-BR`;
  const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`SearXNG HTTP ${r.status}`);
  const data = await r.json();
  const out: WebSearchResult[] = [];
  const seen = new Set<string>();
  for (const row of data?.results || []) {
    const u = String(row?.url || '').trim();
    if (!u || seen.has(u) || !isPublicSafeUrl(u)) continue;
    seen.add(u);
    out.push({
      title: decodeHtmlEntities(row?.title || '').slice(0, 160),
      url: u,
      snippet: decodeHtmlEntities(row?.content || '').slice(0, 300),
      engine: String(row?.engine || 'searxng'),
    });
    if (out.length >= limit) break;
  }
  return out;
}

async function searchDuckDuckGoHtml(query: string, limit: number): Promise<WebSearchResult[]> {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
  const r = await fetch(url, {
    headers: { 'User-Agent': UA, Accept: 'text/html' },
    signal: AbortSignal.timeout(8000),
  });
  if (!r.ok) throw new Error(`DuckDuckGo HTTP ${r.status}`);
  const html = await r.text();
  const out: WebSearchResult[] = [];
  const seen = new Set<string>();

  const linkRe = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  const snipRe = /class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div|td)>/gi;
  const snips: string[] = [];
  let sm: RegExpExecArray | null;
  while ((sm = snipRe.exec(html)) !== null) snips.push(decodeHtmlEntities(sm[1]).slice(0, 300));

  let lm: RegExpExecArray | null;
  let idx = 0;
  while ((lm = linkRe.exec(html)) !== null) {
    const realUrl = unwrapDdgUrl(decodeHtmlEntities(lm[1]));
    const title = decodeHtmlEntities(lm[2]).slice(0, 160);
    const snippet = snips[idx] || '';
    idx++;
    if (!realUrl || seen.has(realUrl) || !isPublicSafeUrl(realUrl)) continue;
    seen.add(realUrl);
    out.push({ title, url: realUrl, snippet, engine: 'duckduckgo' });
    if (out.length >= limit) break;
  }
  return out;
}

export async function searchWebKeyless(query: string, limit = 5): Promise<{ engine: string; results: WebSearchResult[] }> {
  const q = String(query || '').trim().slice(0, 220);
  if (!q) return { engine: 'none', results: [] };
  const searx = (Deno.env.get('SEARX_URL') || '').trim();
  if (searx && isPublicSafeUrl(searx)) {
    try {
      const res = await searchSearx(q, limit, searx);
      if (res.length) return { engine: 'searxng', results: res };
    } catch (_) {}
  }
  try {
    const res = await searchDuckDuckGoHtml(q, limit);
    return { engine: 'duckduckgo', results: res };
  } catch (_) {
    return { engine: 'error', results: [] };
  }
}

export function formatWebSearchContext(query: string, results: WebSearchResult[]): string {
  if (!results.length) return '';
  const lines = [`[Pesquisa Web ao vivo (sem chave) para "${query}"]`];
  results.forEach((r, i) => {
    lines.push(`${i + 1}. ${r.title}\n   URL: ${r.url}${r.snippet ? `\n   Resumo: ${r.snippet}` : ''}`);
  });
  return lines.join('\n');
}
