// doc_anchor.ts: "ancora de ajuda" do orquestrador Master Rules 9.6.
// A ancora e um plano persistente (slug, H1, secoes, FAQ, erros, fontes) que
// coordena todas as chamadas ao modelo e permite retomar/reparar qualquer parte.
// Modulo puro (sem Deno/DB) para testes locais.

import { docKeywordFromPrompt, docSlugify } from './doc_validate.ts';

export type AnchorSection = { title: string; goal: string };
export type AnchorSource = { name: string; url: string; org?: string };
export type DocAnchor = {
  slug: string;
  title: string;
  h1: string;
  keyword: string;
  description: string;
  markers: string[];
  hashtags: string[];
  sections: AnchorSection[];
  faq: string[];
  errors: string[];
  sources: AnchorSource[];
  visual_theme: string;
  created_by: string;
};

const BANNED_MARKERS = /^(?:tutorial|passo a passo|guia|como fazer|dicas|novidades|completo|iniciante|blog|post)$/i;

// Fontes oficiais genericas usadas somente como ultimo recurso quando o modelo
// nao devolve fontes suficientes. O HTML deixa {verificar} para revisao humana.
const FALLBACK_SOURCES: AnchorSource[] = [
  { name: 'Portal do Governo Federal (gov.br)', url: 'https://www.gov.br/', org: 'gov.br' },
  { name: 'ANPD - Autoridade Nacional de Protecao de Dados', url: 'https://www.gov.br/anpd/pt-br', org: 'gov.br' },
  { name: 'Blogger Content Policy', url: 'https://www.blogger.com/content-policy', org: 'blogger.com' },
  { name: 'W3C Web Standards', url: 'https://www.w3.org/standards/', org: 'w3.org' },
  { name: 'IAPP Global Privacy Directory', url: 'https://iapp.org/resources/global-privacy-directory', org: 'iapp.org' },
];

function cleanStr(v: unknown, max = 200): string {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
}

function fitTitle(v: string): string {
  let s = cleanStr(v, 80);
  if (!s) return '';
  if (s.length > 60) {
    s = s.slice(0, 60).replace(/\s+\S*$/, '').trim();
  }
  return s;
}

function normalizeHashtags(raw: unknown): string[] {
  const arr = Array.isArray(raw) ? raw : String(raw || '').match(/#?[\w\u00c0-\u017f-]+/g) || [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of arr) {
    let h = cleanStr(item, 40).replace(/^#+/, '');
    if (!h) continue;
    h = '#' + h;
    const k = h.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(h);
  }
  const ci = out.findIndex((x) => x.toLowerCase() === '#canalqb');
  if (ci >= 0) out.splice(ci, 1);
  const fillers = ['#conteudo', '#dicas', '#informacao', '#extra'];
  let fi = 0;
  while (out.length < 2) {
    const f = fillers[fi++ % fillers.length];
    if (!out.some((x) => x.toLowerCase() === f)) out.push(f);
    if (fi > 12) break;
  }
  out.splice(2, 0, '#canalqb');
  while (out.length < 3) out.push('#extra');
  return out.slice(0, 8);
}

function normalizeMarkers(raw: unknown): string[] {
  const arr = Array.isArray(raw) ? raw : String(raw || '').split(',');
  const out: string[] = [];
  for (const item of arr) {
    const m = cleanStr(item, 32).replace(/^#+/, '');
    if (!m || BANNED_MARKERS.test(m)) continue;
    if (out.some((x) => x.toLowerCase() === m.toLowerCase())) continue;
    out.push(m);
  }
  const fb = ['Tecnologia', 'Automacao', 'Produtividade'];
  for (const m of fb) {
    if (out.length >= 3) break;
    if (!out.some((x) => x.toLowerCase() === m.toLowerCase())) out.push(m);
  }
  return out.slice(0, 3);
}

function normalizeSources(raw: unknown): AnchorSource[] {
  const arr = Array.isArray(raw) ? raw : [];
  const out: AnchorSource[] = [];
  const seen = new Set<string>();
  for (const item of arr) {
    const s = item && typeof item === 'object' ? (item as any) : {};
    const url = cleanStr(s.url, 300);
    if (!/^https:\/\//i.test(url)) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    out.push({
      name: cleanStr(s.name || s.title || url, 160) || url,
      url,
      org: cleanStr(s.org || s.domain || '', 80),
    });
  }
  for (const f of FALLBACK_SOURCES) {
    if (out.length >= 4) break;
    if (!seen.has(f.url)) {
      out.push({ ...f });
      seen.add(f.url);
    }
  }
  return out.slice(0, 6);
}

function normalizeSections(raw: unknown, keyword: string): AnchorSection[] {
  const arr = Array.isArray(raw) ? raw : [];
  const out: AnchorSection[] = [];
  const seen = new Set<string>();
  for (const item of arr) {
    const s = item && typeof item === 'object' ? (item as any) : { title: item };
    const title = cleanStr(s.title, 140);
    if (!title) continue;
    const k = title.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ title, goal: cleanStr(s.goal || s.desc || '', 220) });
  }
  const kw = keyword || 'tema';
  const defaults = [
    `O que muda na pratica com ${kw}`,
    `Como funciona ${kw} em 2026`,
    `Passo a passo para aplicar ${kw}`,
    `Ferramentas e recursos para ${kw}`,
    `Erros comuns ao trabalhar com ${kw}`,
    `Boas praticas e seguranca em ${kw}`,
    `Como medir resultados com ${kw}`,
    `Casos de uso reais de ${kw}`,
    `Tendencias e proximos passos para ${kw}`,
  ];
  for (const title of defaults) {
    if (out.length >= 8) break;
    if (!out.some((x) => x.title.toLowerCase() === title.toLowerCase())) {
      out.push({ title, goal: `Explicar ${title.toLowerCase()} com profundidade tecnica, exemplo real e orientacao pratica.` });
    }
  }
  return out.slice(0, 10);
}

function normalizeList(raw: unknown, defaults: string[], min: number): string[] {
  const arr = Array.isArray(raw) ? raw : [];
  const out: string[] = [];
  for (const item of arr) {
    const s = cleanStr(item, 180);
    if (s && !out.some((x) => x.toLowerCase() === s.toLowerCase())) out.push(s);
  }
  for (const d of defaults) {
    if (out.length >= min) break;
    if (!out.some((x) => x.toLowerCase() === d.toLowerCase())) out.push(d);
  }
  return out.slice(0, 8);
}

export function normalizeAnchor(raw: unknown, prompt: string): DocAnchor {
  const o = raw && typeof raw === 'object' ? (raw as any) : {};
  const kw = cleanStr(o.keyword, 60) || docKeywordFromPrompt(prompt) || 'conteudo';
  let h1 = fitTitle(o.h1 || o.title || '');
  if (!h1) {
    const base = cleanStr(String(prompt || '').replace(/\{[^}]*\}/g, '').replace(/^(?:crie|criar|gere|gerar|escreva|monte|elabore)\s+(?:um|uma)?\s*(?:post|artigo|documento)?\s*(?:sobre|de|do|da)?\s*/i, ''), 58);
    h1 = fitTitle(base || `${kw} com estrategia e execucao`);
  }
  if (h1.length < 30) {
    h1 = fitTitle(h1 + ' - estrategia pratica com dados verificaveis');
  }
  if (h1.length < 30) {
    h1 = fitTitle((h1 + ' - ' + kw + ' na pratica').slice(0, 60));
  }
  // Remove clickbait e artigo inicial do H1 (regras de validacao do Master Rules 9.6).
  h1 = h1
    .replace(/\s*(?:e\s+)?(?:definitiv[oa]|incr[i\u00ed]vel|chocante|imperd[i\u00ed]vel)\b/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[:\-\u2013]\s*$/, '')
    .trim();
  h1 = h1.replace(/^(?:o|a|os|as|um|uma)\s+/i, '').trim();
  if (h1.length < 30) h1 = fitTitle(h1 + ' com estrategia e dados verificaveis');
  h1 = fitTitle(h1);
  const title = fitTitle(o.title || h1) || h1;
  const slug = docSlugify(o.slug || h1 || kw) || docSlugify(kw) || 'documento';
  const description = cleanStr(o.description || `Entenda ${kw} com dados verificaveis, passos praticos e erros comuns.`, 150);
  const sections = normalizeSections(o.sections, kw);
  const faq = normalizeList(
    o.faq,
    [
      `O que e ${kw} e para quem serve?`,
      `Como comecar com ${kw} sem errar?`,
      `Quais cuidados de seguranca considerar em ${kw}?`,
      `Como medir resultados de ${kw}?`,
      `Quais erros evitar ao aplicar ${kw}?`,
    ],
    5,
  );
  const errors = normalizeList(
    o.errors,
    [
      `Ignorar requisitos antes de configurar ${kw}`,
      `Usar dados ou fontes sem verificacao`,
      `Falta de backup e plano de reversao`,
      `Medir apenas metricas de vaidade`,
      `Nao documentar o processo`,
    ],
    5,
  );
  const sources = normalizeSources(o.sources);
  return {
    slug,
    title,
    h1,
    keyword: kw,
    description,
    markers: normalizeMarkers(o.markers),
    hashtags: normalizeHashtags(o.hashtags),
    sections,
    faq,
    errors,
    sources,
    visual_theme: cleanStr(o.visual_theme || `Cena clara e objetiva sobre ${kw}, com elementos visuais reconheciveis e expressao magnetica.`, 300),
    created_by: 'doc_anchor_9_6',
  };
}

export function fallbackAnchor(prompt: string): DocAnchor {
  return normalizeAnchor({}, prompt);
}

export function anchorSummary(anchor: DocAnchor): string {
  return JSON.stringify({
    slug: anchor.slug,
    title: anchor.title,
    h1: anchor.h1,
    keyword: anchor.keyword,
    description: anchor.description,
    markers: anchor.markers,
    hashtags: anchor.hashtags,
    sections: anchor.sections,
    faq: anchor.faq,
    errors: anchor.errors,
    sources: anchor.sources,
    visual_theme: anchor.visual_theme,
  });
}

export function buildAnchorSystemPrompt(rules: string): string {
  return [
    'Voce e a ANCORA DE ORQUESTRACAO (doc_anchor) do Master Rules 9.6.',
    'Sua funcao e planejar a estrutura completa do post antes da redacao, para que HTML, metadados e thumbnails fiquem coerentes e nunca sejam truncados.',
    'Responda SOMENTE com um JSON valido, sem markdown, sem comentarios e sem texto antes ou depois.',
    '',
    '=== PROMPT MESTRE MASTER RULES 9.6 - TEXTO INTEGRAL OBRIGATORIO (NUCLEO) ===',
    rules,
    '=== FIM DO PROMPT MESTRE MASTER RULES 9.6 ===',
  ].join('\n');
}

export function buildAnchorUserPrompt(prompt: string): string {
  return [
    'Pedido do usuario:',
    prompt,
    '',
    'Gere o plano-ancora do post no seguinte formato JSON exato:',
    '{',
    '  "slug": "minusculas-com-hifens",',
    '  "title": "titulo com 30 a 60 caracteres",',
    '  "h1": "H1 com 30 a 60 caracteres, keyword nas 4 primeiras palavras, sem artigo inicial, sem clickbait",',
    '  "keyword": "palavra-chave principal",',
    '  "description": "descricao de pesquisa com no maximo 150 caracteres",',
    '  "markers": ["Marcador1", "Marcador2", "Marcador3"],',
    '  "hashtags": ["#tema", "#tema2", "#canalqb", "#extra"],',
    '  "sections": [{"title": "H2 em pergunta ou promessa forte", "goal": "o que a secao deve cobrir"}],',
    '  "faq": ["Pergunta 1?", "Pergunta 2?", "Pergunta 3?", "Pergunta 4?", "Pergunta 5?"],',
    '  "errors": ["Erro 1", "Erro 2", "Erro 3", "Erro 4", "Erro 5"],',
    '  "sources": [{"name": "Nome da fonte", "url": "https://...", "org": "dominio"}],',
    '  "visual_theme": "contexto visual para thumbnails"',
    '}',
    'Regras da ancora:',
    '- 8 a 10 secoes de corpo (cada uma vira um H2 com 200+ palavras).',
    '- 5 a 6 perguntas de FAQ e 5 a 6 erros comuns.',
    '- 4 a 6 fontes reais com URL HTTPS (priorize fontes oficiais e verificaveis; nunca invente URLs).',
    '- H1 com 30 a 60 caracteres, keyword nas 4 primeiras palavras, sem artigo inicial e sem clickbait (proibidos: definitivo, incrivel, chocante, imperdivel, segredo revelado, voce nao vai acreditar, ganhe dinheiro, renda extra).',
    '- Exatamente 3 marcadores nao vetados (proibidos: Tutorial, Passo a Passo, Guia, Como Fazer, Dicas, Novidades, Completo, Iniciante, Blog, Post).',
    '- Hashtags unificadas com pelo menos 3 hashtags e #canalqb exatamente na posicao 3.',
    '- Se nao houver busca ao vivo, marque dados incertos como {verificar} e nao invente fontes.',
  ].join('\n');
}

export function buildHtmlPartSystemPrompt(rules: string, anchor: DocAnchor, part: number, totalParts: number): string {
  const isFirst = part === 1;
  const isLast = part === totalParts;
  return [
    'Voce e o redator tecnico do Master Rules 9.6, coordenado pela ancora de orquestracao.',
    `Nesta chamada gere SOMENTE a parte ${part} de ${totalParts} do fragmento HTML do post.`,
    'Responda SOMENTE com HTML puro (fragmento Blogger), sem markdown, sem cercas de codigo, sem explicacoes e sem preambulo.',
    'NUNCA use <!DOCTYPE>, <html>, <head>, <meta>, <title> ou <body>.',
    'NUNCA use emojis/Unicode decorativo; use <i class="fas fa-..."></i>.',
    'NUNCA invente URLs, fontes, titulos, datas ou IDs de video; use {verificar} quando incerto.',
    isFirst
      ? 'Comece pelo bloco 1 (cabecalho 12.1 com Font Awesome 6.5.0, banner 1280x400, H1), depois <style> com CSS_SIGNATURE na primeira linha e classes post_cqb_, badge de tempo de leitura, TL;DR, video com ID padrao e aviso, disclaimer, introducao Pattern Interrupt, Solucoes Rapidas e as secoes de corpo pedidas. Nao abra <div> ou <article> externo envolvendo o post: cada bloco deve abrir e fechar suas proprias tags.'
      : 'Comece diretamente na primeira <section> pedida (sem repetir cabecalho, H1, <style> ou TL;DR) e siga com as secoes de corpo, FAQ, Erros e Solucoes, Fontes e Referencias e os JSON-LD finais. Se a parte 1 deixou algum container aberto, feche-o no final.',
    isLast
      ? 'Termine com o rodape/CTA, Fontes e Referencias por ultimo (4+ fontes reais, 2+ dominios oficiais, cada uma com URL HTTPS e data de verificacao "Acesso em"), e feche com os scripts JSON-LD BlogPosting e FAQPage e a assinatura "Feito com Master Rules Claude v9.6".'
      : 'Termine exatamente apos a ultima </section> da secao pedida. NAO feche containers externos, NAO escreva rodape, Fontes ou JSON-LD nesta parte; a proxima parte continuara a partir daqui.',
    '',
    '=== PROMPT MESTRE MASTER RULES 9.6 - TEXTO INTEGRAL OBRIGATORIO (NUCLEO) ===',
    rules,
    '=== FIM DO PROMPT MESTRE MASTER RULES 9.6 ===',
  ].join('\n');
}

export function buildHtmlPartUserPrompt(anchor: DocAnchor, prompt: string, part: number, totalParts: number): string {
  const sections = anchor.sections;
  const mid = Math.max(1, Math.ceil(sections.length / 2));
  const mine = part === 1 ? sections.slice(0, mid) : sections.slice(mid);
  const isLast = part === totalParts;
  const lines: string[] = [
    'Pedido original do usuario:',
    prompt,
    '',
    'ANCORA DE ORQUESTRACAO (use exatamente estes dados):',
    anchorSummary(anchor),
    '',
    `SECOES DE CORPO DESTA PARTE (${part}/${totalParts}):`,
    ...mine.map((s, i) => `${i + 1}. ${s.title}${s.goal ? ' - ' + s.goal : ''}`),
    '',
  ];
  if (part === 1) {
    lines.push(
      'Requisitos da parte 1:',
      '- Bloco 1: link Font Awesome 6.5.0, <hr>, link do YouTube, <hr>, banner 1280x400 com alt/fetchpriority/decoding, H1, <hr>.',
      '- Bloco 2: <style> com a primeira linha exatamente /* @CanalQb - Exclusive Design License 2026 */ e classes post_cqb_.',
      '- Bloco 3-8: H1, badge de tempo de leitura, TL;DR com 3 bullets, video (ID padrao DUDla8Bya8M + aviso de substituir), disclaimer e introducao Pattern Interrupt.',
      '- Bloco 9: Solucoes Rapidas com 3 a 6 itens e ancora #erros-solucoes.',
      '- Corpo: cada H2 pedida com answer target de 40-60 palavras e explicacao completa (minimo 220 palavras por H2), usando <ol class="post_steps"> quando houver passos.',
      '- Meta aproximada desta parte: 1400 a 1800 palavras visiveis.',
    );
  } else {
    lines.push(
      'Requisitos da parte 2:',
      '- Comece direto nas <section> das secoes de corpo pedidas (cada H2 com 220+ palavras visiveis).',
      '- Inclua a secao <h2>Perguntas frequentes</h2> com 5 a 6 <details class="post_cqb_faq_item"> (cada resposta com 60+ palavras e 1 link interno via https://www.canalqb.com.br/search?q=).',
      '- Inclua <section id="erros-solucoes"> com 5+ cards class="post_cqb_erro_card" (mensagem literal, causa, solucao copiavel, prevencao).',
      '- Inclua o rodape/CTA e, por ULTIMO, <section> Fontes e Referencias com 4+ fontes reais (2+ oficiais), cada uma com URL HTTPS e "Acesso em".',
      '- Inclua os scripts JSON-LD BlogPosting e FAQPage (com todos os campos exigidos) e a assinatura "Feito com Master Rules Claude v9.6".',
      '- Meta aproximada desta parte: 1600 a 2100 palavras visiveis.',
    );
  }
  if (!isLast) {
    lines.push('- NAO encerre o post nesta parte; a parte seguinte continuara o HTML.');
  }
  lines.push('Responda apenas com o HTML desta parte, sem cercas de codigo.');
  return lines.join('\n');
}

export function buildHtmlContinueUserPrompt(anchor: DocAnchor, part: number, totalParts: number, tail: string, missing: string): string {
  return [
    'A parte ' + part + ' de ' + totalParts + ' do HTML foi interrompida antes de terminar.',
    'Continue EXATAMENTE do ponto onde o trecho abaixo parou, sem repetir o que ja foi escrito, mantendo as mesmas classes e estrutura.',
    'NAO reescreva secoes, FAQ, Erros e Solucoes, Fontes ou scripts que ja aparecem no trecho final. Gere SOMENTE o que ainda falta.',
    missing ? 'Ainda falta: ' + missing + '.' : '',
    'ANCORA: ' + anchorSummary(anchor),
    '',
    '[TRECHO FINAL JA ESCRITO]',
    tail,
    '',
    'Responda apenas com a continuacao do HTML puro, sem cercas de codigo e sem preambulo.',
  ].filter(Boolean).join('\n');
}

export function buildMdSystemPrompt(rules: string): string {
  return [
    'Voce e o redator de metadados do Master Rules 9.6, coordenado pela ancora de orquestracao.',
    'Nesta chamada gere SOMENTE o arquivo post-{slug}-metadados.md COMPLETO.',
    'Responda SOMENTE com Markdown puro, sem cercas de codigo, sem preambulo e sem texto fora do arquivo.',
    'Ordem FIXA: ## 0. Bloco Compartilhado; ## 1. Blogger; ## 2. YouTube; ## 3. Instagram; ## 4. Twitter / X; ## 5. Facebook; ## 6. Reddit; ## 7. Outras redes; e no fim RELATORIO DE QUALIDADE - MASTER RULES v9.6.',
    'Regras: descricao de pesquisa <=150 caracteres; exatamente 3 marcadores nao vetados; hashtags unificadas com >=3 hashtags e #canalqb na posicao 3; quebras de linha reais; nunca inventar fontes/URLs/dados.',
    '',
    '=== PROMPT MESTRE MASTER RULES 9.6 - TEXTO INTEGRAL OBRIGATORIO (NUCLEO) ===',
    rules,
    '=== FIM DO PROMPT MESTRE MASTER RULES 9.6 ===',
  ].join('\n');
}

export function buildMdUserPrompt(anchor: DocAnchor, prompt: string, htmlExcerpt: string): string {
  return [
    'Pedido original do usuario:',
    prompt,
    '',
    'ANCORA DE ORQUESTRACAO:',
    anchorSummary(anchor),
    '',
    'Resumo do HTML ja gerado (use para manter coerencia, sem copiar o HTML):',
    String(htmlExcerpt || '').slice(0, 5000),
    '',
    'Gere o arquivo post-' + anchor.slug + '-metadados.md completo, com todos os blocos 0 a 7 e o RELATORIO DE QUALIDADE no fim. Responda apenas com o Markdown puro.',
  ].join('\n');
}

export function buildJsonSystemPrompt(rules: string): string {
  return [
    'Voce e o redator de thumbnails do Master Rules 9.6, coordenado pela ancora de orquestracao.',
    'Nesta chamada gere SOMENTE o arquivo post-{slug}-thumbnails.json COMPLETO.',
    'Responda SOMENTE com JSON valido, sem cercas de codigo, sem comentarios e sem preambulo.',
    'Inclua canalqb_thumbnails com: arquivo, post, tema, palavra_chave, expressao, cor_destaque, contexto_visual, os 6 formatos (formato_16x9 1920x1080, formato_9x16 1080x1920, formato_1x1 1080x1080, formato_4x5 1080x1350, formato_191x1 1200x628, formato_2x3 1000x1500), cada um com modelo "imagen-3.0-generate-002", aspectRatio, resolucao, uso, prompt completo e negativePrompt contendo "menor de idade, crianca, adolescente, pessoa real identificavel, celebridade, politico, logotipo de terceiros, personagem protegido, conteudo sexualizado, sangue"; e instrucoes com plataforma, endpoint, formatos_obrigatorios e notas.',
    'Nunca invente URL de imagem; fundo sempre claro.',
    '',
    '=== PROMPT MESTRE MASTER RULES 9.6 - TEXTO INTEGRAL OBRIGATORIO (NUCLEO) ===',
    rules,
    '=== FIM DO PROMPT MESTRE MASTER RULES 9.6 ===',
  ].join('\n');
}

export function buildJsonUserPrompt(anchor: DocAnchor, prompt: string): string {
  return [
    'Pedido original do usuario:',
    prompt,
    '',
    'ANCORA DE ORQUESTRACAO:',
    anchorSummary(anchor),
    '',
    'Gere o arquivo post-' + anchor.slug + '-thumbnails.json completo e valido. Responda apenas com o JSON puro.',
  ].join('\n');
}

export function buildMdRepairUserPrompt(anchor: DocAnchor, md: string, issues: string[]): string {
  return [
    'O arquivo de metadados abaixo foi reprovado na validacao automatica do Master Rules 9.6.',
    'Corrija TODOS os problemas e devolva o arquivo post-' + anchor.slug + '-metadados.md COMPLETO, em Markdown puro, sem cercas de codigo e sem preambulo.',
    'Problemas: ' + issues.slice(0, 12).join('; ') + '.',
    'ANCORA: ' + anchorSummary(anchor),
    '',
    '[ARQUIVO ATUAL]',
    String(md || '').slice(0, 30000),
  ].join('\n');
}

export function buildJsonRepairUserPrompt(anchor: DocAnchor, json: string, issues: string[]): string {
  return [
    'O arquivo de thumbnails abaixo foi reprovado na validacao automatica do Master Rules 9.6.',
    'Corrija TODOS os problemas e devolva o post-' + anchor.slug + '-thumbnails.json COMPLETO e valido, em JSON puro, sem cercas de codigo e sem preambulo.',
    'Problemas: ' + issues.slice(0, 12).join('; ') + '.',
    'ANCORA: ' + anchorSummary(anchor),
    '',
    '[ARQUIVO ATUAL]',
    String(json || '').slice(0, 30000),
  ].join('\n');
}

export function buildHtmlAppendUserPrompt(anchor: DocAnchor, issues: string[], tail: string): string {
  return [
    'O HTML abaixo foi reprovado na validacao automatica do Master Rules 9.6 por estar incompleto ou sem blocos obrigatorios.',
    'Gere SOMENTE o trecho HTML adicional necessario para completar o post, em HTML puro (sem cercas de codigo, sem preambulo).',
    'O trecho sera inserido antes do fechamento final do HTML. Inclua apenas o que falta, na ordem correta: secoes de corpo adicionais, Perguntas frequentes, Erros e Solucoes, Fontes e Referencias e JSON-LD BlogPosting + FAQPage, conforme os problemas.',
    'Problemas: ' + issues.slice(0, 12).join('; ') + '.',
    'ANCORA: ' + anchorSummary(anchor),
    '',
    '[TRECHO FINAL DO HTML ATUAL]',
    tail,
  ].join('\n');
}

export function buildHtmlSourcesUserPrompt(anchor: DocAnchor, issues: string[]): string {
  return [
    'Gere SOMENTE o bloco HTML completo de Fontes e Referencias para substituir o bloco atual.',
    'Requisitos: comecar com <section class="post_cqb_sources"> e titulo <h2>Fontes e Referencias</h2>, lista <ul> com 4 a 6 <li>, cada um com nome da fonte, URL HTTPS real e data de verificacao no formato "Acesso em DD/MM/AAAA".',
    'Inclua pelo menos 2 dominios oficiais/autoridade (gov.br, edu.br, org.br, embrapa.br, who.int, w3.org, github.com, docs., developers.). Nunca invente fontes, titulos, URLs ou datas; se incerto use {verificar}.',
    'Problemas atuais: ' + issues.slice(0, 8).join('; ') + '.',
    'ANCORA: ' + anchorSummary(anchor),
    'Responda apenas com o HTML do bloco, sem cercas de codigo.',
  ].join('\n');
}

export function buildHtmlH1UserPrompt(anchor: DocAnchor, issues: string[]): string {
  return [
    'Gere SOMENTE uma unica linha HTML <h1>...</h1> corrigida para o post.',
    'Requisitos: 30 a 60 caracteres visiveis, keyword "' + anchor.keyword + '" nas 4 primeiras palavras, sem artigo inicial (o/a/os/as/um/uma), sem clickbait, sem emojis.',
    'Problemas atuais: ' + issues.slice(0, 6).join('; ') + '.',
    'ANCORA: ' + anchorSummary(anchor),
    'Responda apenas com a linha <h1>...</h1>, sem cercas de codigo.',
  ].join('\n');
}

export function buildHtmlFullRepairUserPrompt(anchor: DocAnchor, html: string, issues: string[]): string {
  return [
    'O HTML abaixo foi reprovado na validacao automatica do Master Rules 9.6.',
    'Corrija TODOS os problemas e devolva o fragmento HTML COMPLETO e fechado, em HTML puro, sem cercas de codigo e sem preambulo.',
    'Problemas: ' + issues.slice(0, 12).join('; ') + '.',
    'ANCORA: ' + anchorSummary(anchor),
    '',
    '[HTML ATUAL]',
    String(html || '').slice(0, 70000),
  ].join('\n');
}
