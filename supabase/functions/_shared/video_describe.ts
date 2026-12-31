import { db } from './util.ts';
import { decryptUserSecret } from './secrets.ts';
import {
  executeMcpToolForChat,
  getMcpConfigForChat,
  type McpServer,
} from './mcp.ts';

export interface VideoDescribeIntent {
  matched: boolean;
  explicitNotebookLm: boolean;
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

const DIRECT_VIDEO_URL_RE = /https?:\/\/[^\s<>"]+\.(?:mp4|webm|mov|m4v)(?:\?[^\s<>"]*)?/i;

const DESCRIBE_ACTION_RE =
  /\b(descrev\w*|descri[cç][aã]o|analis\w*|resum\w*|expli[cq]\w*|transcrev\w*|transcri[cç][aã]o|o\s+que\s+(?:tem|acontece|fala|diz|mostra)|sobre\s+o\s+que|assista|veja\s+(?:esse|este|o)\s+v[ií]deo|pontos?\s+principais?|roteiro|overview|caderno|notebook\s*lm)\b/i;

const GENERATE_VIDEO_RE =
  /\b(gerar|gere|criar|crie|produzir|produza|fazer|fa[cç]a)\s+(?:um\s+|novo\s+)?v[ií]deo\b/i;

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
  const yt = extractYouTubeInfo(s);
  const directMatch = s.match(DIRECT_VIDEO_URL_RE);
  const directUrl = directMatch ? directMatch[0] : '';

  if (yt) {
    // Se tem URL do YouTube e nao e pedido para gerar um video novo do zero
    const isJustGenerate = GENERATE_VIDEO_RE.test(s) && !DESCRIBE_ACTION_RE.test(s);
    if (!isJustGenerate) {
      return {
        matched: true,
        explicitNotebookLm,
        youtubeUrl: yt.url,
        videoUrl: yt.url,
        videoId: yt.id,
      };
    }
  }

  if (directUrl && DESCRIBE_ACTION_RE.test(s)) {
    return {
      matched: true,
      explicitNotebookLm,
      youtubeUrl: '',
      videoUrl: directUrl,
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
      youtubeUrl: '',
      videoUrl: '',
      videoId: '',
    };
  }

  return {
    matched: false,
    explicitNotebookLm: false,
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

async function callGeminiVideoDescribe(
  apiKey: string,
  videoUrl: string,
  userPrompt: string,
  titleHint: string,
): Promise<{ ok: boolean; text?: string; model?: string; error?: string }> {
  const models = ['gemini-2.5-flash', 'gemini-2.0-flash'];
  const instruction = [
    'Voce esta atuando pelo plugin NotebookLM (analise multimodal de video).',
    'Assista e analise o video anexado com fidelidade (imagem/cenas, falas/audio e textos exibidos na tela).',
    'Responda em portugues do Brasil, de forma clara e estruturada:',
    '1. Resumo geral do video',
    '2. Descricao detalhada das cenas e falas (com marcacoes de tempo aproximadas MM:SS quando possivel)',
    '3. Pontos principais e resposta direta ao pedido do usuario.',
    titleHint ? `Titulo identificado do video: ${titleHint}` : '',
    `Pedido do usuario: ${userPrompt}`,
  ]
    .filter(Boolean)
    .join('\n');

  let lastErr = 'falha na API Gemini';
  for (const model of models) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const body = {
        contents: [
          {
            role: 'user',
            parts: [
              { fileData: { fileUri: videoUrl, mimeType: 'video/*' } },
              { text: instruction },
            ],
          },
        ],
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 2400,
        },
      };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(48000),
      });
      const raw = await res.text();
      if (!res.ok) {
        lastErr = `HTTP ${res.status}: ${raw.slice(0, 220)}`;
        continue;
      }
      const data: any = JSON.parse(raw);
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const text = parts
        .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim();
      if (text) return { ok: true, text, model };
      lastErr = 'resposta vazia do modelo';
    } catch (e: any) {
      lastErr = String(e?.message || e).slice(0, 200);
    }
  }
  return { ok: false, error: lastErr };
}

export interface VideoDescribeResult {
  handled: boolean;
  ok: boolean;
  reply: string;
  source: 'notebooklm-mcp' | 'notebooklm-gemini-video' | 'notebooklm-disabled' | 'notebooklm-help' | 'youtube-oembed';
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

  // Se pediu NotebookLM sem informar link de video, tenta ferramenta MCP se disponivel ou orienta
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
          'O plugin **NotebookLM** está **ativo**. Envie o link de um vídeo (ex.: YouTube `https://youtu.be/...` ou `https://www.youtube.com/watch?v=...`) junto com o que deseja — por exemplo: *"descreva este vídeo https://youtu.be/..."* — que eu assisto e descrevo cenas, falas e pontos principais.',
      };
    }
    return {
      handled: true,
      ok: false,
      source: 'notebooklm-help',
      model: 'plugin-notebooklm',
      reply:
        'O plugin **NotebookLM** ainda não foi ativado. Abra **Configurações → MCP → Plugins do Agente** e clique em **Ativar** no card **NotebookLM (Google)** — ou envie diretamente o link do vídeo do YouTube que deseja descrever.',
    };
  }

  // Temos URL de video (YouTube ou link direto): tenta primeiro MCP NotebookLM se houver ferramenta de analise de fonte/video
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

  const oembed = intent.youtubeUrl ? await fetchYouTubeOEmbed(intent.youtubeUrl) : null;
  const titleHint = oembed?.title
    ? `${oembed.title}${oembed.author ? ` (${oembed.author})` : ''}`
    : '';

  const geminiKeys = await resolveGeminiKeys(opts.deviceId, opts.clientId || 'default');
  let lastErr = 'nenhuma chave Gemini configurada';
  for (const key of geminiKeys) {
    const r = await callGeminiVideoDescribe(key, intent.videoUrl, opts.prompt, titleHint);
    if (r.ok && r.text) {
      const header = titleHint
        ? `**Descrição do vídeo (Plugin NotebookLM / Gemini):** ${titleHint}\n🔗 ${intent.videoUrl}\n\n`
        : `**Descrição do vídeo (Plugin NotebookLM / Gemini):**\n🔗 ${intent.videoUrl}\n\n`;
      const extraBlock = mcpExtra ? `\n\n---\n**Complemento NotebookLM MCP:**\n${mcpExtra}` : '';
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

  if (mcpExtra) {
    return {
      handled: true,
      ok: true,
      source: 'notebooklm-mcp',
      model: 'notebooklm/mcp',
      reply: `**Análise via NotebookLM MCP:**\n🔗 ${intent.videoUrl}\n\n${mcpExtra}`,
    };
  }

  if (oembed?.title) {
    return {
      handled: true,
      ok: false,
      source: 'youtube-oembed',
      model: 'notebooklm/oembed',
      reply: `Identifiquei o vídeo **${oembed.title}**${oembed.author ? ` (canal: ${oembed.author})` : ''} (${intent.videoUrl}), mas não foi possível processar os quadros/áudio automaticamente agora (${lastErr.slice(0, 140)}). Verifique se o vídeo é público e se sua chave Gemini está ativa em Configurações → Tokens e APIs.`,
    };
  }

  return {
    handled: true,
    ok: false,
    source: 'notebooklm-gemini-video',
    model: 'notebooklm/error',
    reply: `Não foi possível analisar o vídeo (${intent.videoUrl}) agora: ${lastErr.slice(0, 180)}. Verifique se o link é público e se a chave Gemini ou o OAuth do NotebookLM está ativo.`,
  };
}
