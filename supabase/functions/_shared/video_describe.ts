import { db } from './util.ts';
import { decryptUserSecret } from './secrets.ts';
import {
  executeMcpToolForChat,
  getMcpConfigForChat,
  type McpServer,
} from './mcp.ts';

export type VideoPlatform = 'youtube' | 'facebook' | 'instagram' | 'tiktok' | 'direct' | 'none';

export interface VideoDescribeIntent {
  matched: boolean;
  explicitNotebookLm: boolean;
  platform: VideoPlatform;
  youtubeUrl: string;
  videoUrl: string;
  videoId: string;
}

const YT_PATTERNS = [
  /https?:\/\/(?:www\.|m\.)?youtube\.com\/watch\?[^\s<>"]*?\bv=([A-Za-z0-9_-]{11})\b[^\s<>"]*/i,
  /https?:\/\/(?:www\.|m\.)?youtube\.com\/shorts\/([A-Za-z0-9_-]{11})(?:[/?#][^\s<>"]*)?/i,
  /https?:\/\/(?:www\.|m\.)?youtube\.com\/live\/([A-Za-z0-9_-]{11})(?:[/?#][^\s<>"]*)?/i,
  /https?:\/\/youtu\.be\/([A-Za-z0-9_-]{11})(?:[/?#][^\s<>"]*)?/i,
];

const FB_VIDEO_RE =
  /https?:\/\/(?:www\.|m\.|mbasic\.|web\.)?(?:facebook\.com\/(?:share\/[vr]\/[^\s<>"]+|reel\/[^\s<>"]+|watch\/?\?[^\s<>"]+|[^/\s<>"]+\/videos\/[^\s<>"]+|video\.php\?[^\s<>"]+)|fb\.watch\/[^\s<>"]+)/i;

const IG_VIDEO_RE =
  /https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:reel|reels|tv|p)\/[A-Za-z0-9_-]+(?:\/[^\s<>"]*)?/i;

const TT_VIDEO_RE =
  /https?:\/\/(?:www\.|m\.|vm\.|vt\.)?tiktok\.com\/(?:@[^\s<>"]+\/video\/\d+|[^\s<>"]+)/i;

const DIRECT_VIDEO_URL_RE = /https?:\/\/[^\s<>"]+\.(?:mp4|webm|mov|m4v)(?:\?[^\s<>"]*)?/i;

const DESCRIBE_ACTION_RE =
  /\b(descrev\w*|descri[cç][aã]o|analis\w*|resum\w*|expli[cq]\w*|transcrev\w*|transcri[cç][aã]o|o\s+que\s+(?:tem|acontece|fala|diz|mostra)|sobre\s+o\s+que|assista|veja\s+(?:esse|este|o)\s+v[ií]deo|pontos?\s+principais?|roteiro|overview|caderno|notebook\s*l{1,2}m)\b/i;

const GENERATE_VIDEO_RE =
  /\b(gerar|gere|criar|crie|produzir|produza|fazer|fa[cç]a)\s+(?:um\s+|novo\s+)?v[ií]deo\b/i;

function cleanMatchedUrl(u: string): string {
  return String(u || '').trim().replace(/[),.;!?]+$/, '');
}

export function extractYouTubeInfo(text: string): { url: string; id: string } | null {
  const s = String(text || '');
  for (const re of YT_PATTERNS) {
    const m = s.match(re);
    if (m && m[1]) {
      return { url: `https://www.youtube.com/watch?v=${m[1]}`, id: m[1] };
    }
  }
  return null;
}

export function detectVideoDescribeIntent(text: string): VideoDescribeIntent {
  const s = String(text || '').trim();
  const explicitNotebookLm = /\bnotebook\s*l{1,2}m\b|\bgemini\s+notebook\b/i.test(s);
  const isJustGenerate = GENERATE_VIDEO_RE.test(s) && !DESCRIBE_ACTION_RE.test(s);

  const yt = extractYouTubeInfo(s);
  if (yt && !isJustGenerate) {
    return {
      matched: true,
      explicitNotebookLm,
      platform: 'youtube',
      youtubeUrl: yt.url,
      videoUrl: yt.url,
      videoId: yt.id,
    };
  }

  const fbMatch = s.match(FB_VIDEO_RE);
  if (fbMatch && !isJustGenerate) {
    const u = cleanMatchedUrl(fbMatch[0]);
    return {
      matched: true,
      explicitNotebookLm,
      platform: 'facebook',
      youtubeUrl: '',
      videoUrl: u,
      videoId: '',
    };
  }

  const igMatch = s.match(IG_VIDEO_RE);
  if (igMatch && !isJustGenerate) {
    const u = cleanMatchedUrl(igMatch[0]);
    return {
      matched: true,
      explicitNotebookLm,
      platform: 'instagram',
      youtubeUrl: '',
      videoUrl: u,
      videoId: '',
    };
  }

  const ttMatch = s.match(TT_VIDEO_RE);
  if (ttMatch && !isJustGenerate) {
    const u = cleanMatchedUrl(ttMatch[0]);
    return {
      matched: true,
      explicitNotebookLm,
      platform: 'tiktok',
      youtubeUrl: '',
      videoUrl: u,
      videoId: '',
    };
  }

  const directMatch = s.match(DIRECT_VIDEO_URL_RE);
  if (directMatch && !isJustGenerate) {
    const u = cleanMatchedUrl(directMatch[0]);
    return {
      matched: true,
      explicitNotebookLm,
      platform: 'direct',
      youtubeUrl: '',
      videoUrl: u,
      videoId: '',
    };
  }

  if (
    explicitNotebookLm &&
    /\b(v[ií]deo|video|descrev\w*|analis\w*|resum\w*|overview|criar|crie|gerar|gere|caderno|audio|[aá]udio)\b/i.test(s)
  ) {
    return {
      matched: true,
      explicitNotebookLm: true,
      platform: 'none',
      youtubeUrl: '',
      videoUrl: '',
      videoId: '',
    };
  }

  return {
    matched: false,
    explicitNotebookLm: false,
    platform: 'none',
    youtubeUrl: '',
    videoUrl: '',
    videoId: '',
  };
}

async function resolveGeminiKeys(deviceId: string, clientId: string): Promise<string[]> {
  const out: string[] = [];
  const seen = new Set<string>();
  try {
    const { data: prov } = await db
      .from('ai_providers')
      .select('id')
      .eq('slug', 'gemini')
      .maybeSingle();
    if (prov?.id) {
      const { data: creds } = await db
        .from('user_model_credentials')
        .select('encrypted_key, client_id')
        .eq('user_id', deviceId)
        .eq('provider_id', prov.id)
        .eq('is_active', true)
        .order('created_at', { ascending: true });
      const ordered = [
        ...(creds || []).filter((c: any) => String(c?.client_id || '') === clientId),
        ...(creds || []).filter((c: any) => String(c?.client_id || '') !== clientId),
      ];
      for (const c of ordered) {
        if (!c?.encrypted_key) continue;
        const k = await decryptUserSecret(String(c.encrypted_key)).catch(() => '');
        if (k && !seen.has(k)) {
          seen.add(k);
          out.push(k);
        }
      }
    }
  } catch (_) {}
  const envKey = Deno.env.get('GEMINI_API_KEY') || '';
  if (envKey && !seen.has(envKey)) out.push(envKey);
  return out;
}

function decodeHtmlEntities(s: string): string {
  return String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => {
      try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; }
    })
    .replace(/&#(\d+);/g, (_, d) => {
      try { return String.fromCodePoint(parseInt(d, 10)); } catch { return ''; }
    })
    .replace(/\u00a0/g, ' ')
    .trim();
}

function decodeJsonEscapedUrl(raw: string): string {
  return decodeHtmlEntities(
    String(raw || '')
      .replace(/\\\//g, '/')
      .replace(/\\u0025/gi, '%')
      .replace(/\\u0026/gi, '&')
      .replace(/\\u003d/gi, '='),
  );
}

function extractMeta(html: string, prop: string): string {
  const esc = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const r1 = new RegExp(`<meta[^>]+(?:property|name)=["']${esc}["'][^>]+content=["']([^"']*)["']`, 'i');
  const r2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${esc}["']`, 'i');
  const m = html.match(r1) || html.match(r2);
  return m && m[1] ? decodeHtmlEntities(m[1]) : '';
}

function isAllowedPublicVideoHost(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '0.0.0.0' ||
      h.endsWith('.local') ||
      h.endsWith('.internal') ||
      /^10\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      /^169\.254\./.test(h) ||
      h.startsWith('[')
    ) {
      return false;
    }
    return true;
  } catch (_) {
    return false;
  }
}

interface SocialVideoMeta {
  finalUrl: string;
  title: string;
  description: string;
  imageUrl: string;
  mp4Url: string;
}

async function extractSocialVideoMeta(pageUrl: string): Promise<SocialVideoMeta> {
  const out: SocialVideoMeta = {
    finalUrl: pageUrl,
    title: '',
    description: '',
    imageUrl: '',
    mp4Url: '',
  };
  if (!isAllowedPublicVideoHost(pageUrl)) return out;

  const uaCandidates = [
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  ];

  for (const ua of uaCandidates) {
    try {
      const res = await fetch(pageUrl, {
        method: 'GET',
        redirect: 'follow',
        headers: {
          'User-Agent': ua,
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
          'Sec-Fetch-Mode': 'navigate',
        },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) continue;
      if (res.url) out.finalUrl = res.url;
      const html = await res.text();
      if (!out.title) out.title = extractMeta(html, 'og:title') || extractMeta(html, 'twitter:title');
      if (!out.description) {
        out.description =
          extractMeta(html, 'og:description') ||
          extractMeta(html, 'twitter:description') ||
          extractMeta(html, 'description');
      }
      if (!out.imageUrl) out.imageUrl = extractMeta(html, 'og:image') || extractMeta(html, 'twitter:image');

      // Prefere versao SD (~4-8 MB) antes da HD (~18-40 MB) para upload rapido e seguro na Edge Function
      const mp4Keys = [
        'browser_native_sd_url',
        'sd_src',
        'playable_url',
        'browser_native_hd_url',
        'hd_src',
        'playable_url_quality_hd',
        'video_url',
      ];
      if (!out.mp4Url) {
        for (const k of mp4Keys) {
          const rx = new RegExp(`"${k}"\\s*:\\s*"([^"]+)"`, 'i');
          const m = html.match(rx);
          if (m && m[1]) {
            const candidate = decodeJsonEscapedUrl(m[1]);
            if (
              candidate.startsWith('http') &&
              !candidate.includes('lookaside.fbsbx.com') &&
              isAllowedPublicVideoHost(candidate)
            ) {
              out.mp4Url = candidate;
              break;
            }
          }
        }
      }
      if (!out.mp4Url) {
        const ogVid = extractMeta(html, 'og:video:secure_url') || extractMeta(html, 'og:video');
        if (ogVid && ogVid.startsWith('http') && isAllowedPublicVideoHost(ogVid)) {
          out.mp4Url = ogVid;
        }
      }
      if (out.mp4Url || out.description || out.title) break;
    } catch (_) {}
  }

  return out;
}

async function fetchYouTubeOEmbed(ytUrl: string): Promise<{ title?: string; author?: string } | null> {
  try {
    const r = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(ytUrl)}&format=json`,
      { signal: AbortSignal.timeout(6000) },
    );
    if (!r.ok) return null;
    const j: any = await r.json();
    return {
      title: String(j?.title || '').trim(),
      author: String(j?.author_name || '').trim(),
    };
  } catch (_) {
    return null;
  }
}

async function downloadBinaryBounded(
  url: string,
  maxBytes: number,
  timeoutMs: number,
): Promise<{ ok: boolean; bytes?: Uint8Array; mime?: string; error?: string }> {
  if (!isAllowedPublicVideoHost(url)) return { ok: false, error: 'host bloqueado' };
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const cl = Number(res.headers.get('content-length') || 0);
    if (cl > maxBytes) return { ok: false, error: `arquivo maior que ${Math.round(maxBytes / 1048576)} MB` };
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      return { ok: false, error: `arquivo maior que ${Math.round(maxBytes / 1048576)} MB` };
    }
    const ct = String(res.headers.get('content-type') || 'video/mp4').split(';')[0].trim();
    return { ok: true, bytes: new Uint8Array(ab), mime: ct || 'video/mp4' };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e).slice(0, 140) };
  }
}

async function uploadToGeminiFilesApi(
  apiKey: string,
  bytes: Uint8Array,
  mimeType: string,
): Promise<{ ok: boolean; fileUri?: string; fileName?: string; error?: string; status?: number }> {
  try {
    const upRes = await fetch(
      `https://generativelanguage.googleapis.com/upload/v1beta/files?uploadType=media&key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': mimeType || 'video/mp4',
        },
        body: bytes,
        signal: AbortSignal.timeout(14000),
      },
    );
    const raw = await upRes.text();
    if (!upRes.ok) {
      return { ok: false, status: upRes.status, error: `upload HTTP ${upRes.status}: ${raw.slice(0, 160)}` };
    }
    const j: any = JSON.parse(raw);
    const fileObj = j?.file || j;
    const fileName = String(fileObj?.name || '').trim();
    const fileUri = String(fileObj?.uri || '').trim();
    let state = String(fileObj?.state || '').toUpperCase();
    if (!fileName || !fileUri) return { ok: false, error: 'resposta upload sem uri' };

    // Aguarda processamento do video na Gemini Files API (max 10s)
    const pollEnd = Date.now() + 10000;
    while (state === 'PROCESSING' && Date.now() < pollEnd) {
      await new Promise((r) => setTimeout(r, 1000));
      const stRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`,
        { signal: AbortSignal.timeout(4000) },
      ).catch(() => null);
      if (stRes && stRes.ok) {
        const sj: any = await stRes.json().catch(() => null);
        state = String(sj?.state || sj?.file?.state || '').toUpperCase();
        if (state === 'ACTIVE') break;
        if (state === 'FAILED') return { ok: false, fileName, error: 'processamento de video falhou no Gemini' };
      }
    }
    if (state && state !== 'ACTIVE') {
      return { ok: false, fileName, error: `video ainda em estado ${state}` };
    }
    return { ok: true, fileUri, fileName };
  } catch (e: any) {
    return { ok: false, error: String(e?.message || e).slice(0, 160) };
  }
}

async function deleteGeminiUploadedFile(apiKey: string, fileName: string) {
  if (!fileName) return;
  try {
    await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`,
      { method: 'DELETE', signal: AbortSignal.timeout(5000) },
    );
  } catch (_) {}
}

function bytesToBase64Chunked(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function callGeminiParts(
  apiKey: string,
  parts: any[],
  timeoutMs = 24000,
): Promise<{ ok: boolean; text?: string; model?: string; error?: string; status?: number }> {
  const models = ['gemini-2.5-flash', 'gemini-2.5-flash-lite'];
  let lastErr = 'falha na API Gemini';
  let lastStatus = 0;
  for (const model of models) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const genCfg: Record<string, unknown> = { temperature: 0.3, maxOutputTokens: 2048 };
      if (model === 'gemini-2.5-flash') {
        genCfg.thinkingConfig = { thinkingBudget: 0 };
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: genCfg,
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      lastStatus = res.status;
      const raw = await res.text();
      if (!res.ok) {
        lastErr = `HTTP ${res.status}: ${raw.slice(0, 220)}`;
        if (res.status === 401 || res.status === 403 || res.status === 429) {
          return { ok: false, status: res.status, error: lastErr };
        }
        continue;
      }
      const data: any = JSON.parse(raw);
      const outParts = data?.candidates?.[0]?.content?.parts || [];
      const text = outParts
        .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim();
      if (text) return { ok: true, text, model };
      lastErr = 'resposta vazia do modelo';
    } catch (e: any) {
      lastErr = String(e?.message || e).slice(0, 200);
    }
  }
  return { ok: false, status: lastStatus, error: lastErr };
}

function buildVideoInstruction(userPrompt: string, contextLines: string[]): string {
  const onlyLink = /^https?:\/\/\S+$/i.test(String(userPrompt || '').trim());
  const ask = onlyLink
    ? 'Descreva completamente este video (resumo, cenas/textos exibidos, falas/audio com marcacoes MM:SS e pontos principais).'
    : userPrompt;
  return [
    'Voce esta atuando pelo plugin NotebookLM (analise multimodal de video).',
    'Assista e analise o video anexado com fidelidade (imagem/cenas, falas/audio e textos exibidos na tela).',
    'Responda em portugues do Brasil, de forma clara e estruturada:',
    '1. Resumo geral do video',
    '2. Descricao detalhada das cenas, textos na tela e falas (com marcacoes de tempo aproximadas MM:SS)',
    '3. Pontos principais, ferramentas/projetos citados e resposta direta ao usuario.',
    ...contextLines.filter(Boolean),
    `Pedido do usuario: ${ask}`,
  ].join('\n');
}

export interface VideoDescribeResult {
  handled: boolean;
  ok: boolean;
  reply: string;
  source:
    | 'notebooklm-mcp'
    | 'notebooklm-gemini-video'
    | 'notebooklm-social-video'
    | 'notebooklm-social-preview'
    | 'notebooklm-disabled'
    | 'notebooklm-help'
    | 'youtube-oembed';
  model: string;
}

export async function runNotebookLmVideoAnalysis(opts: {
  deviceId: string;
  clientId: string;
  prompt: string;
}): Promise<VideoDescribeResult> {
  const intent = detectVideoDescribeIntent(opts.prompt);
  if (!intent.matched) {
    return { handled: false, ok: false, reply: '', source: 'notebooklm-help', model: '' };
  }

  // Verifica estado do plugin NotebookLM na configuracao MCP do usuario
  let nbSrv: McpServer | null = null;
  let mcpCid = opts.clientId || 'default';
  try {
    let loaded = await getMcpConfigForChat(opts.deviceId, mcpCid).catch(() => null);
    let servers = loaded?.config?.servidores || [];
    nbSrv =
      servers.find(
        (s) =>
          /notebook\.googleapis\.com/i.test(String(s.url || '')) ||
          /notebook\s*l{1,2}m/i.test(String(s.nome || '')),
      ) || null;
    if (!nbSrv && mcpCid !== 'default') {
      loaded = await getMcpConfigForChat(opts.deviceId, 'default').catch(() => null);
      servers = loaded?.config?.servidores || [];
      nbSrv =
        servers.find(
          (s) =>
            /notebook\.googleapis\.com/i.test(String(s.url || '')) ||
            /notebook\s*l{1,2}m/i.test(String(s.nome || '')),
        ) || null;
      if (nbSrv) mcpCid = 'default';
    }
  } catch (_) {}

  // Se o plugin NotebookLM existe e foi explicitamente DESATIVADO pelo usuario, respeita o toggle
  if (nbSrv && nbSrv.ativo === false) {
    return {
      handled: true,
      ok: false,
      source: 'notebooklm-disabled',
      model: 'plugin-notebooklm',
      reply:
        'O plugin **NotebookLM** está desativado no momento. Para descrever e analisar vídeos por ele, ative o botão **NotebookLM** em **Configurações → MCP → Plugins do Agente** e envie sua solicitação novamente.',
    };
  }

  // Se pediu NotebookLM sem informar link de video
  if (!intent.videoUrl) {
    if (nbSrv && nbSrv.ativo !== false) {
      const enabledTools = (nbSrv.tools || []).filter((t) => t && t.habilitada);
      const picked =
        enabledTools.find((t) =>
          /(video|overview|studio|generate|create_artifact|create_notebook|ask|query)/i.test(t.name),
        ) || enabledTools[0];
      if (picked) {
        try {
          const execRes = await executeMcpToolForChat(
            opts.deviceId,
            mcpCid,
            nbSrv.id,
            picked.name,
            { prompt: opts.prompt, topic: opts.prompt, title: opts.prompt.slice(0, 80) },
          );
          if (execRes && execRes.ok && !execRes.isError) {
            const txt = (execRes.content || [])
              .map((c: any) => (typeof c?.text === 'string' ? c.text : ''))
              .filter(Boolean)
              .join('\n')
              .trim();
            if (txt) {
              return {
                handled: true,
                ok: true,
                source: 'notebooklm-mcp',
                model: `notebooklm/${picked.name}`,
                reply: `**NotebookLM (${picked.name})**\n\n${txt}`,
              };
            }
          }
        } catch (_) {}
      }
      return {
        handled: true,
        ok: true,
        source: 'notebooklm-help',
        model: 'plugin-notebooklm',
        reply:
          'O plugin **NotebookLM** está **ativo**. Envie o link de um vídeo (YouTube, Facebook, Instagram Reels, TikTok ou `.mp4`) — por exemplo: *"descreva este vídeo https://..."* — que eu assisto e descrevo cenas, falas e pontos principais.',
      };
    }
    return {
      handled: true,
      ok: false,
      source: 'notebooklm-help',
      model: 'plugin-notebooklm',
      reply:
        'O plugin **NotebookLM** ainda não foi ativado. Abra **Configurações → MCP → Plugins do Agente** e clique em **Ativar** no card **NotebookLM (Google)** — ou envie diretamente o link do vídeo que deseja descrever.',
    };
  }

  // Tenta complemento via ferramenta MCP NotebookLM se houver ferramenta habilitada
  let mcpExtra = '';
  if (nbSrv && nbSrv.ativo !== false) {
    const enabledTools = (nbSrv.tools || []).filter((t) => t && t.habilitada);
    const ytTool = enabledTools.find((t) =>
      /(source|youtube|video|summarize|describe|ask|query|overview)/i.test(t.name),
    );
    if (ytTool) {
      try {
        const execRes = await executeMcpToolForChat(opts.deviceId, mcpCid, nbSrv.id, ytTool.name, {
          url: intent.videoUrl,
          source_url: intent.videoUrl,
          prompt: opts.prompt,
          question: opts.prompt,
        });
        if (execRes && execRes.ok && !execRes.isError) {
          const txt = (execRes.content || [])
            .map((c: any) => (typeof c?.text === 'string' ? c.text : ''))
            .filter(Boolean)
            .join('\n')
            .trim();
          if (txt && txt.length > 60) mcpExtra = txt;
        }
      } catch (_) {}
    }
  }

  const geminiKeys = await resolveGeminiKeys(opts.deviceId, opts.clientId || 'default');
  const extraBlock = mcpExtra ? `\n\n---\n**Complemento NotebookLM MCP:**\n${mcpExtra}` : '';

  // 1) Fluxo YouTube: Gemini suporta fileUri diretamente para YouTube
  if (intent.platform === 'youtube') {
    const oembed = await fetchYouTubeOEmbed(intent.youtubeUrl);
    const titleHint = oembed?.title
      ? `${oembed.title}${oembed.author ? ` (${oembed.author})` : ''}`
      : '';
    const instruction = buildVideoInstruction(opts.prompt, [
      titleHint ? `Titulo identificado do video: ${titleHint}` : '',
    ]);
    let lastErr = 'nenhuma chave Gemini configurada';
    for (const key of geminiKeys) {
      const r = await callGeminiParts(key, [
        { fileData: { fileUri: intent.youtubeUrl, mimeType: 'video/*' } },
        { text: instruction },
      ]);
      if (r.ok && r.text) {
        const header = titleHint
          ? `**Descrição do vídeo (Plugin NotebookLM / Gemini):** ${titleHint}\n🔗 ${intent.youtubeUrl}\n\n`
          : `**Descrição do vídeo (Plugin NotebookLM / Gemini):**\n🔗 ${intent.youtubeUrl}\n\n`;
        return {
          handled: true,
          ok: true,
          source: 'notebooklm-gemini-video',
          model: `notebooklm/${r.model || 'gemini-2.5-flash'}`,
          reply: `${header}${r.text}${extraBlock}`,
        };
      }
      if (r.error) lastErr = r.error;
    }
    if (oembed?.title) {
      return {
        handled: true,
        ok: false,
        source: 'youtube-oembed',
        model: 'notebooklm/oembed',
        reply: `Identifiquei o vídeo **${oembed.title}**${oembed.author ? ` (canal: ${oembed.author})` : ''} (${intent.youtubeUrl}), mas não foi possível processar os quadros/áudio agora (${lastErr.slice(0, 140)}).`,
      };
    }
    return {
      handled: true,
      ok: false,
      source: 'notebooklm-gemini-video',
      model: 'notebooklm/error',
      reply: `Não foi possível analisar o vídeo (${intent.youtubeUrl}) agora: ${lastErr.slice(0, 180)}.`,
    };
  }

  // 2) Fluxo Facebook / Instagram / TikTok / MP4 direto
  const socialMeta: SocialVideoMeta =
    intent.platform === 'direct'
      ? { finalUrl: intent.videoUrl, title: '', description: '', imageUrl: '', mp4Url: intent.videoUrl }
      : await extractSocialVideoMeta(intent.videoUrl);

  const platformLabel =
    intent.platform === 'facebook'
      ? 'Facebook'
      : intent.platform === 'instagram'
        ? 'Instagram'
        : intent.platform === 'tiktok'
          ? 'TikTok'
          : 'Vídeo direto';

  const contextLines = [
    `Plataforma: ${platformLabel}`,
    socialMeta.finalUrl ? `URL final: ${socialMeta.finalUrl}` : '',
    socialMeta.title ? `Titulo/Metadados da publicacao: ${socialMeta.title}` : '',
    socialMeta.description ? `Legenda/Descricao da publicacao: ${socialMeta.description}` : '',
  ];

  let lastErr = 'nenhuma chave Gemini configurada';

  // 2a) Tenta baixar o MP4 real (ate 12 MB) e enviar pela Gemini Files API para analise completa de quadros + audio!
  if (socialMeta.mp4Url && geminiKeys.length > 0) {
    const dl = await downloadBinaryBounded(socialMeta.mp4Url, 12 * 1024 * 1024, 10000);
    if (dl.ok && dl.bytes && dl.bytes.byteLength > 1000) {
      const instruction = buildVideoInstruction(opts.prompt, contextLines);
      for (const key of geminiKeys) {
        const up = await uploadToGeminiFilesApi(key, dl.bytes, dl.mime || 'video/mp4');
        if (up.ok && up.fileUri) {
          try {
            const r = await callGeminiParts(
              key,
              [
                { fileData: { fileUri: up.fileUri, mimeType: dl.mime || 'video/mp4' } },
                { text: instruction },
              ],
              22000,
            );
            if (r.ok && r.text) {
              const header = `**Descrição do vídeo (${platformLabel} · Plugin NotebookLM / Gemini):**\n🔗 ${socialMeta.finalUrl || intent.videoUrl}\n\n`;
              return {
                handled: true,
                ok: true,
                source: 'notebooklm-social-video',
                model: `notebooklm/${r.model || 'gemini-2.5-flash'}`,
                reply: `${header}${r.text}${extraBlock}`,
              };
            }
            if (r.error) lastErr = r.error;
            if (r.status !== 401 && r.status !== 403 && r.status !== 429) break;
          } finally {
            await deleteGeminiUploadedFile(key, up.fileName || '');
          }
        } else {
          if (up.fileName) await deleteGeminiUploadedFile(key, up.fileName);
          if (up.error) lastErr = up.error;
          if (up.status !== 401 && up.status !== 403 && up.status !== 429) break;
        }
      }
    } else if (dl.error) {
      lastErr = `download video: ${dl.error}`;
    }
  }

  // 2b) Fallback multimodal rico: imagem de capa (og:image) + legenda/titulo da publicacao
  if ((socialMeta.title || socialMeta.description || socialMeta.imageUrl) && geminiKeys.length > 0) {
    const parts: any[] = [];
    if (socialMeta.imageUrl) {
      const imgDl = await downloadBinaryBounded(socialMeta.imageUrl, 4 * 1024 * 1024, 8000);
      if (imgDl.ok && imgDl.bytes && imgDl.bytes.byteLength > 200) {
        parts.push({
          inlineData: {
            mimeType: imgDl.mime && imgDl.mime.startsWith('image/') ? imgDl.mime : 'image/jpeg',
            data: bytesToBase64Chunked(imgDl.bytes),
          },
        });
      }
    }
    parts.push({
      text: [
        `Analise esta publicacao/video do ${platformLabel} usando a imagem de capa (quando presente) e os metadados/legenda extraidos abaixo.`,
        'Deixe claro o tema, resumo, detalhes visiveis na capa e pontos principais em portugues do Brasil.',
        'Se o stream de video completo nao esteve disponivel publicamente sem login, mencione brevemente que a analise usou a legenda e a capa oficial da publicacao.',
        ...contextLines.filter(Boolean),
        `Pedido do usuario: ${opts.prompt}`,
      ].join('\n'),
    });
    for (const key of geminiKeys) {
      const r = await callGeminiParts(key, parts);
      if (r.ok && r.text) {
        const header = `**Análise do vídeo (${platformLabel} · Plugin NotebookLM):**\n🔗 ${socialMeta.finalUrl || intent.videoUrl}\n\n`;
        return {
          handled: true,
          ok: true,
          source: 'notebooklm-social-preview',
          model: `notebooklm/${r.model || 'gemini-2.5-flash'}`,
          reply: `${header}${r.text}${extraBlock}`,
        };
      }
      if (r.error) lastErr = r.error;
    }
  }

  if (socialMeta.title || socialMeta.description) {
    return {
      handled: true,
      ok: true,
      source: 'notebooklm-social-preview',
      model: 'notebooklm/meta',
      reply: `**Vídeo do ${platformLabel}**\n🔗 ${socialMeta.finalUrl || intent.videoUrl}\n\n${socialMeta.title ? `**Título:** ${socialMeta.title}\n` : ''}${socialMeta.description ? `**Descrição:** ${socialMeta.description}` : ''}`,
    };
  }

  if (mcpExtra) {
    return {
      handled: true,
      ok: true,
      source: 'notebooklm-mcp',
      model: 'notebooklm/mcp',
      reply: `**Análise via NotebookLM MCP:**\n🔗 ${intent.videoUrl}\n\n${mcpExtra}`,
    };
  }

  return {
    handled: true,
    ok: false,
    source: 'notebooklm-social-preview',
    model: 'notebooklm/error',
    reply: `Não foi possível extrair o vídeo público do ${platformLabel} (${intent.videoUrl}) agora (${lastErr.slice(0, 160)}). Verifique se a publicação é pública e não exige login.`,
  };
}
