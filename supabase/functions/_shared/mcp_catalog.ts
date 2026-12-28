// Catalogo de MCPs coletado dos diretorios publicos (mcp.so, PulseMCP, Glama).
// Tabela: esp32.mcp_catalog (migration 0029_mcp_catalog.sql).
import { db } from './util.ts';

export interface McpCatalogItem {
  id: number;
  name: string;
  description: string;
  link: string;
  kind: 'server' | 'client';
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

let facetsCache: { at: number; data: any } | null = null;
const FACETS_TTL_MS = 5 * 60 * 1000;

export async function getCatalogFacets(force = false) {
  const now = Date.now();
  if (!force && facetsCache && (now - facetsCache.at) < FACETS_TTL_MS) return facetsCache.data;
  const { data, error } = await db.rpc('mcp_catalog_facets');
  if (error) throw new Error('falha ao consultar estatisticas do catalogo: ' + error.message);
  facetsCache = { at: now, data: data || {} };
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

  const { data, error, count } = await query.range(from, to);
  if (error) throw new Error('falha ao consultar catalogo: ' + error.message);

  const total = count ?? 0;
  const items: McpCatalogItem[] = (data || []).map((r: any) => ({
    id: r.id,
    name: r.name || 'MCP',
    description: r.description || '',
    link: r.link || '',
    kind: r.kind === 'client' ? 'client' : 'server',
    source: r.source || 'other',
    sources: Array.isArray(r.sources) && r.sources.length ? r.sources.map((s: any) => String(s || '').toLowerCase()).filter(Boolean) : [r.source || 'other'],
    category: r.category || '',
    author: r.author || '',
    remote: !!r.remote,
    endpoint: r.endpoint || '',
    repo_url: r.repo_url || '',
    verified: !!r.verified,
    slug: r.slug || '',
  }));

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
