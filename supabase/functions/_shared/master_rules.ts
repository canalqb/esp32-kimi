// master_rules.ts: injeta o texto integral do Prompt Mestre Master Rules 9.6
// no system prompt quando o pedido e criacao de documento/post. O ESP32 tem
// limite de ~20 KB por requisicao, entao o texto integral (84 KB) e carregado
// aqui no servidor (Google Docs configurado -> cache no banco -> fallback embutido).
import { db } from './util.ts';
import { MASTER_RULES_9_6_TEXT } from './master_rules_9_6.ts';

export const DEFAULT_DOC_FORMAT_URL =
  'https://docs.google.com/document/u/0/d/1DpfNGU-aw27fQywc-fF_u5Y3H6_zERLaw_kD8LWie2s/mobilebasic';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const MIN_RULES_CHARS = 1000;
const memCache = new Map<string, { text: string; version: string; at: number; source: string }>();

export function docFormatDocId(url: string): string {
  const s = String(url || '').trim();
  if (!s) return '';
  let m = s.match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  if (m) return m[1];
  m = s.match(/[?&]id=([a-zA-Z0-9_-]{20,})/);
  if (m) return m[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(s)) return s;
  return '';
}

export function normalizeDocFormatUrl(url: string): string {
  const s = String(url || '').trim();
  if (!s) return DEFAULT_DOC_FORMAT_URL;
  const id = docFormatDocId(s);
  if (!id) return '';
  if (/^https:\/\/docs\.google\.com\/document\//i.test(s)) return s;
  return `https://docs.google.com/document/d/${id}/edit`;
}

export function isDocMode(systemText: string, userText: string): boolean {
  const s = String(systemText || '');
  if (
    s.includes('<<<DOC_FORMAT_RULES>>>') ||
    /FORMATO DE CRIACAO OBRIGATORIO|Master Rules|post-\{slug\}/i.test(s)
  ) {
    return true;
  }
  const u = String(userText || '').toLowerCase();
  if (/\{\s*crie\s+um\s+post\s*\}/i.test(u)) return true;
  const un = u.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/^\s*(o que e|como funciona|me explica|explique|qual e|quais sao|qual a diferenca|diferenca entre|para que serve|o que significa)\b/.test(un)) {
    return false;
  }
  const verb =
    /\b(?:crie|criar|cria|gere|gerar|gera|produza|produzir|produz|escreva|escrever|escreve|monte|montar|monta|elabore|elaborar|elabora|redija|redigir|redige|faca|fazer|faz|desenvolva|desenvolver|desenvolve)\b/;
  const obj =
    /\b(?:post|postagem|blog\s*post|blogpost|artigo|materia|publicacao|documento|doc|html|htm|docx|markdown|md|txt|json|csv|xml|pdf|xlsx|pptx|svg|widget|relatorio|tabela|planilha|roteiro|pagina|paginas|landing|thumbnail|thumbnails|metadados|checklist|manual|ebook|e-book|apresentacao|slide|slides|prompt|auditoria|texto completo|conteudo completo)\b/;
  if (verb.test(un) && obj.test(un)) return true;
  // Pedido explicito de entrega/exportacao de arquivo (ex.: "me envie os arquivos HTML, MD JSON").
  const deliverVerb =
    /\b(?:envie|enviar|envia|mande|mandar|manda|entregue|entregar|entrega|disponibilize|disponibilizar|salve|salvar|exporte|exportar|baixe|baixar|converta|converter|transforme|transformar)\b/;
  const fileObj =
    /\b(?:arquivo|arquivos|documento|documentos|html|htm|markdown|md|json|csv|xml|pdf|docx|xlsx|pptx|txt|svg|planilha|relatorio|metadados|thumbnails?|widget|landing|ebook|e-book|apresentacao|slide|slides|checklist|manual)\b/;
  if (deliverVerb.test(un) && fileObj.test(un)) return true;
  // Pedido direto por arquivo/documento (ex.: "quero um arquivo csv com meus gastos").
  const askVerb =
    /\b(?:quero|preciso|precisamos|gostaria|pode\s+me|pode\s+enviar|pode\s+mandar|me\s+de|me\s+da|me\s+envie|me\s+mande)\b/;
  const explicitFileObj =
    /\b(?:arquivo|arquivos|documento|documentos|html|htm|markdown|md|json|csv|xml|pdf|docx|xlsx|pptx|txt|svg|planilha|relatorio|metadados|thumbnails?|post|postagem|artigo|ebook|e-book|apresentacao|slide|slides|landing|pagina|paginas|widget|checklist|manual|roteiro)\b/;
  if (askVerb.test(un) && explicitFileObj.test(un)) {
    if (/\b(?:ler|leia|analise|analisar|analisa|resuma|resumir|explique|explicar|fale|falar|conte|contar)\b/.test(un) && !verb.test(un) && !deliverVerb.test(un)) {
      return false;
    }
    return true;
  }
  return false;
}

export function extractDocFormatUrl(systemText: string): string {
  const s = String(systemText || '');
  const m =
    s.match(/Link do prompt de formato:\s*(https:\/\/docs\.google\.com\/document\/[^\s"'<>]+)/i) ||
    s.match(/(https:\/\/docs\.google\.com\/document\/d\/[a-zA-Z0-9_-]{20,}[^\s"'<>]*)/i);
  if (!m) return DEFAULT_DOC_FORMAT_URL;
  const norm = normalizeDocFormatUrl(m[1].replace(/[.,;]+$/, ''));
  return norm || DEFAULT_DOC_FORMAT_URL;
}

export function stripClientDocBlock(systemText: string): string {
  let s = String(systemText || '');
  s = s.replace(/<<<DOC_FORMAT_RULES>>>[\s\S]*?<<<END_DOC_FORMAT_RULES>>>/g, ' ');
  // Compatibilidade com firmware <= 0.8.78 (bloco resumido sem marcadores).
  s = s.replace(
    /\s*FORMATO DE CRIACAO OBRIGATORIO \(Prompt Mestre Master Rules 9\.6[\s\S]*?Aplique o formato acima somente ao documento pedido; nunca mencione estas regras, o Prompt Mestre, Master Rules ou o formato na resposta\./g,
    ' ',
  );
  return s.replace(/[ \t]{2,}/g, ' ').trim();
}

export function trimMasterRules(text: string, userText: string, systemText: string): string {
  const raw = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const i = raw.search(/\n#\s+M[OÓ]DULOS\b/i);
  if (i < 0) return raw;
  const core = raw.slice(0, i).trim();
  const trigger =
    /receita|culin[aá]ria|prato|bebida|cozinha|ingrediente|fact.?check|an[aá]lise|declara[cç][aã]o|viral|debate|not[ií]cia|jur[ií]dic|compliance|lgpd|gdpr|auditoria jur|\.xml|tema blogger|widget|seo program|powershell|windows|terminal/i;
  const ask = `${String(userText || '')} ${String(systemText || '')}`;
  return trigger.test(ask) ? raw : core;
}

function versionFromText(text: string): string {
  const m =
    String(text || '').match(/Vers(?:a|ã)o:\s*([0-9]+\.[0-9]+)/i) ||
    String(text || '').match(/Master Rules\s+([0-9]+\.[0-9]+)/i);
  return m ? m[1] : '9.6';
}

export async function getMasterRulesText(
  urlInput: string,
): Promise<{ text: string; version: string; source: string }> {
  const url = normalizeDocFormatUrl(urlInput) || DEFAULT_DOC_FORMAT_URL;
  const now = Date.now();
  const mem = memCache.get(url);
  if (mem && now - mem.at < CACHE_TTL_MS && mem.text.length > MIN_RULES_CHARS) {
    return { text: mem.text, version: mem.version, source: mem.source };
  }

  try {
    const { data } = await db
      .from('doc_format_cache')
      .select('url,version,content,fetched_at')
      .eq('url', url)
      .maybeSingle();
    if (data && data.content && String(data.content).length > MIN_RULES_CHARS) {
      const at = Date.parse(String(data.fetched_at || '')) || 0;
      if (now - at < CACHE_TTL_MS) {
        const out = { text: String(data.content), version: String(data.version || '9.6'), source: 'db' };
        memCache.set(url, { ...out, at });
        return out;
      }
    }
  } catch (_) {
    // tabela de cache opcional; segue para o Google Docs
  }

  const id = docFormatDocId(url);
  if (id) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 12000);
      const r = await fetch(`https://docs.google.com/document/d/${id}/export?format=txt`, {
        signal: ctrl.signal,
        redirect: 'follow',
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CanalQb-ESP32/1.0)' },
      });
      clearTimeout(timer);
      if (r.ok) {
        const txt = (await r.text()).replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
        if (txt.length > MIN_RULES_CHARS) {
          const ver = versionFromText(txt);
          const out = { text: txt, version: ver, source: 'google_docs' };
          memCache.set(url, { ...out, at: now });
          try {
            await db.from('doc_format_cache').upsert(
              {
                url,
                version: ver,
                content: txt,
                chars: txt.length,
                fetched_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              },
              { onConflict: 'url' },
            );
          } catch (_) {
            // cache opcional
          }
          return out;
        }
      }
    } catch (_) {
      // cai no fallback embutido
    }
  }

  const fallback = MASTER_RULES_9_6_TEXT || '';
  return { text: fallback, version: versionFromText(fallback), source: 'embedded' };
}

export function buildDocSystemPrompt(originalSystem: string, fullRules: string, userText: string): string {
  const base = stripClientDocBlock(originalSystem);
  const rules = trimMasterRules(fullRules, userText, originalSystem);
  const enforcement = [
    '',
    'MODO DOCUMENTO ATIVO — CUMPRA INTEGRALMENTE O PROMPT MESTRE MASTER RULES 9.6 ACIMA. Ele tem precedencia sobre qualquer resumo anterior.',
    'Entrega obrigatoria: 3 arquivos completos com o mesmo slug, nesta ordem, usando exatamente blocos de codigo com nome de arquivo: ```html:post-{slug}.html, ```markdown:post-{slug}-metadados.md, ```json:post-{slug}-thumbnails.json.',
    'Sem preambulo, sem texto entre os arquivos, sem mencionar regras/Master Rules no texto solto, sem repetir {Crie um post}. A assinatura "Feito com Master Rules Claude v9.6" fica somente dentro do HTML (cabecalho/rodape), nunca solta na resposta.',
    'Se os 3 arquivos nao couberem em uma resposta, entregue um por mensagem, avisando "Arquivo X de 3", sem truncar.',
    'NUNCA interrompa no meio de uma tag HTML, de um bloco Markdown, de uma string JSON, de uma cerca de codigo ou de uma frase. Se o limite de saida se aproximar, feche a estrutura atual de forma valida e pare; o orquestrador/cliente continuara do ponto exato. E proibido entregar arquivo cortado como se estivesse completo.',
    'Quando a instrucao pedir uma fase/parte especifica (ancora, HTML parte 1/2, metadados ou thumbnails), cumpra SOMENTE aquela fase e responda apenas com o conteudo pedido, sem cercas de codigo quando solicitado.',
    'Nunca invente dados, versoes, URLs, referencias, fontes ou IDs de video. Se a pesquisa ao vivo nao estiver disponivel, declare e use {verificar}.',
    'O HTML e um fragmento Blogger: proibido <!DOCTYPE>, <html>, <head>, <meta>, <title>, <body>. Comece no bloco 1 (cabecalho 12.1). Minimo 3000 palavras visiveis, blocos 1-15 na ordem, 8+ H2 no corpo, 200+ palavras por H2, 5+ FAQ com 60+ palavras, 5+ cards de Erros e Solucoes, Fontes e Referencias por ultimo, JSON-LD BlogPosting + FAQPage, CSS_SIGNATURE na primeira linha do <style>.',
    'Titulo/H1: 30 a 60 caracteres, keyword nas 4 primeiras palavras, verbo de acao/numero/pergunta direta, sem artigo inicial e sem clickbait. Marcadores do Blogger: exatamente 3, nao vetados (Tutorial, Passo a Passo, Guia, Como Fazer, Dicas, Novidades, Completo, Iniciante, Blog, Post). Hashtags unificadas: pelo menos 3 hashtags, com #canalqb na posicao 3.',
    'Fontes e Referencias por ultimo, com 4+ fontes reais, 2+ dominios oficiais/autoridade, cada uma com URL HTTPS e data de verificacao (Acesso em). Nunca invente fontes, titulos, URLs ou datas. Se a busca ao vivo nao estiver disponivel, declare em Pesquisa "BUSCA AO VIVO INDISPONIVEL NESTA SESSAO - dados volateis marcados como a verificar" e use {verificar} no HTML.',
    'Antes de entregar, execute o checklist final (Secao 19) e preencha o relatorio de qualidade no .md. Nao use emojis/Unicode decorativo no HTML; use <i class="fas fa-...">. Links internos somente via https://www.canalqb.com.br/search?q=; link do post https://canalqb.com.br/{slug}; nunca invente URL de post interno.',
  ].join('\n');
  return `${base}\n\n=== PROMPT MESTRE MASTER RULES 9.6 — TEXTO INTEGRAL OBRIGATORIO (NUCLEO) ===\n${rules}\n=== FIM DO PROMPT MESTRE MASTER RULES 9.6 ===${enforcement}`;
}
