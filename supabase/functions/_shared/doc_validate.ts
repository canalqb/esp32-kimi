// doc_validate.ts: parser, montagem e validacao do Master Rules 9.6.
// Modulo puro (sem Deno/DB) para ser reutilizado pelo orquestrador, pelo
// ai-router e pelos testes locais em Node.

export type DocKind = 'html' | 'md' | 'json';
export type DocFile = { name: string; content: string; lang?: string };
export type DocFiles = { html: DocFile | null; md: DocFile | null; json: DocFile | null };
export type DocValidation = { issues: string[]; warnings: string[]; stats: Record<string, any> };
export type ParsedFence = { lang: string; fn: string; content: string; closed: boolean };

export function docNormText(v: unknown): string {
  return String(v == null ? '' : v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function docSlugify(v: unknown): string {
  return docNormText(v).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

export function docKeywordFromPrompt(t: unknown): string {
  const s = String(t || '').replace(/\{[^}]*\}/g, ' ').replace(/\s+/g, ' ').trim();
  const m = s.match(
    /\b(?:sobre|acerca de|a respeito de|de|do|da)\s+([A-Za-z\u00c0-\u017f0-9]+(?:\s+[A-Za-z\u00c0-\u017f0-9]+){0,2})/i,
  );
  if (!m) return '';
  const k = m[1].trim().replace(/[.,;:!?]+$/, '');
  if (!k || k.length < 3) return '';
  return docNormText(k).split(/\s+/)[0];
}

export function docParseFences(raw: unknown): ParsedFence[] {
  const s = String(raw || '');
  const out: ParsedFence[] = [];
  const re = /```([^\n]*)\n([\s\S]*?)```/g;
  let m: RegExpExecArray | null;
  let lastEnd = 0;
  while ((m = re.exec(s))) {
    const info = String(m[1] || '').trim();
    let lang = '';
    let fn = '';
    if (info.includes(':')) {
      const p = info.split(':');
      lang = p[0].trim();
      fn = p.slice(1).join(':').trim();
    } else if (info.includes(' ')) {
      const p = info.split(/\s+/);
      lang = p[0].trim();
      fn = p[1].trim();
    } else {
      lang = info;
    }
    out.push({
      lang: lang.toLowerCase(),
      fn: fn.replace(/^["'`]+|["'`]+$/g, ''),
      content: m[2].replace(/\n$/, ''),
      closed: true,
    });
    lastEnd = re.lastIndex;
  }
  // Fence truncada no fim da resposta: preserva o trecho para checkpoint/analise
  // (nunca e aceita como arquivo completo pela validacao).
  const rest = s.slice(lastEnd);
  const open = rest.indexOf('```');
  if (open >= 0) {
    const nl = rest.indexOf('\n', open + 3);
    if (nl >= 0) {
      const info = rest.slice(open + 3, nl).trim();
      let lang = '';
      let fn = '';
      if (info.includes(':')) {
        const p = info.split(':');
        lang = p[0].trim();
        fn = p.slice(1).join(':').trim();
      } else if (info.includes(' ')) {
        const p = info.split(/\s+/);
        lang = p[0].trim();
        fn = p[1].trim();
      } else {
        lang = info;
      }
      const content = rest.slice(nl + 1).replace(/\n$/, '');
      if (content.trim()) {
        out.push({
          lang: lang.toLowerCase(),
          fn: fn.replace(/^["'`]+|["'`]+$/g, ''),
          content,
          closed: false,
        });
      }
    }
  }
  return out;
}

export function docExtractJsonObject(s: unknown): string {
  const text = String(s || '');
  const key = '"canalqb_thumbnails"';
  const ki = text.indexOf(key);
  if (ki < 0) return '';
  for (let p = text.lastIndexOf('{', ki); p >= 0; p = text.lastIndexOf('{', p - 1)) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    for (let i = p; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') {
        inStr = true;
        continue;
      }
      if (ch === '{') depth++;
      else if (ch === '}') {
        depth--;
        if (depth === 0) {
          const cand = text.slice(p, i + 1);
          if (cand.indexOf(key) >= 0) {
            try {
              const o = JSON.parse(cand);
              if (o && (o.canalqb_thumbnails || o.formato_16x9)) return cand;
            } catch (_) {
              /* tenta o proximo { */
            }
          }
          break;
        }
      }
    }
  }
  return '';
}

export function docSalvageHtml(h: unknown): string {
  let s = String(h || '').replace(/\r\n?/g, '\n');
  if (!/<!DOCTYPE\b|<html\b|<head\b|<body\b/i.test(s)) return s.trim();
  const styles = s.match(/<style[^>]*>[\s\S]*?<\/style>/gi) || [];
  const fa = (s.match(/<link[^>]+font-awesome[^>]*>/gi) || [])[0] || '';
  let body = s;
  const bm = s.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (bm) body = bm[1];
  else body = s.replace(/<head[^>]*>[\s\S]*?<\/head>/gi, '');
  body = body
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<\/?html[^>]*>/gi, '')
    .replace(/<\/?head[^>]*>/gi, '')
    .replace(/<\/?body[^>]*>/gi, '')
    .replace(/<meta[^>]*>/gi, '')
    .replace(/<title[^>]*>[\s\S]*?<\/title>/gi, '');
  const bodyNoStyles = body.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
  let out = '';
  if (fa && !/font-awesome/i.test(bodyNoStyles)) out += fa + '\n';
  if (styles.length) out += styles.join('\n') + '\n';
  out += bodyNoStyles.trim();
  return out.trim();
}

export function docEnsureHtmlSignature(h: unknown): string {
  let s = String(h || '');
  const cssSig = '/* @CanalQb - Exclusive Design License 2026 */';
  s = s.replace(/<style([^>]*)>([\s\S]*?)<\/style>/i, function (all, attrs, body) {
    if (/^\s*\/\*\s*@CanalQb - Exclusive Design License 2026\s*\*\//.test(body)) return all;
    return '<style' + attrs + '>\n' + cssSig + '\n' + String(body).replace(/^\n+/, '') + '</style>';
  });
  if (/Feito com Master Rules Claude v9\.6/i.test(s)) return s;
  const sig = '\n<p style="text-align:center;font-size:0.85em;color:#555555">Feito com Master Rules Claude v9.6</p>';
  if (/<\/h1>/i.test(s)) return s.replace(/<\/h1>/i, function (x) { return x + sig; });
  return sig + '\n' + s;
}

export function docClassifyFile(f: ParsedFence): DocKind | '' {
  const fn = (f.fn || '').toLowerCase();
  const c = String(f.content || '');
  if (/\.html?$/.test(fn) || /^html?$/.test(f.lang) || /^\s*<(?:link|style|h1|section|article|div)\b/i.test(c)) return 'html';
  if (/(?:metadados|metadata)\.md$/.test(fn) || /^#\s*Metadados\b/i.test(c)) return 'md';
  if (/thumbnails?\.json$/.test(fn) || /"canalqb_thumbnails"|"formato_16x9"/.test(c)) return 'json';
  return '';
}

export function docNormalizeMd(md: unknown): string {
  let s = String(md || '');
  s = s.split('\n').map(function (line) {
    if (line.indexOf('\\n') < 0) return line;
    if (!/^\|\s*[^|]*(?:Descri[c\u00e7][a\u00e3]o|Legenda|Fio|Post|Tweet|Corpo|Telegram|LinkedIn|Pinterest|TikTok|Threads)[^|]*\|/i.test(line)) return line;
    return line.replace(/\\n/g, '\n');
  }).join('\n');
  s = s.replace(/^(\|\s*[^\n|]*Hashtags unificadas[^\n|]*\|\s*)([^\n|]+)(\|)/mi, function (all, pre, val, post) {
    const hs: string[] = String(val).match(/#[\w\u00c0-\u017f-]+/g) || [];
    if (!hs.length) return all;
    const low = hs.map(function (x) { return x.toLowerCase(); });
    const idx = low.indexOf('#canalqb');
    if (idx >= 0) hs.splice(idx, 1);
    if (hs.length >= 2) hs.splice(2, 0, '#canalqb');
    else if (idx < 0) hs.push('#canalqb');
    else hs.splice(Math.min(2, hs.length), 0, '#canalqb');
    return pre + hs.join(' ') + post;
  });
  return s;
}

export function docExtractFiles(raw: unknown): { files: DocFiles; slug: string } {
  const files: DocFiles = { html: null, md: null, json: null };
  const fences = docParseFences(raw);
  for (const f of fences) {
    const kind = docClassifyFile(f);
    if (kind === 'json' && !/"canalqb_thumbnails"|"formato_16x9"/.test(String(f.content || ''))) continue;
    if (kind) files[kind] = { name: f.fn || '', content: f.content, lang: f.lang || '' };
  }
  const s = String(raw || '');
  if (!files.html) {
    const m =
      s.match(/<!DOCTYPE\s+html[\s\S]*?<\/html>/i) ||
      s.match(/<link[^>]+font-awesome[\s\S]*?(?=\n\s*(?:#\s*Metadados|ARQUIVO\s*[23]|```|\{\s*"canalqb_thumbnails")|$)/i);
    if (m) files.html = { name: '', content: m[0].trim(), lang: 'html' };
  }
  if (!files.md) {
    const m = s.match(/#\s*Metadados\s*[\u2014-][\s\S]*?(?=\n\s*(?:ARQUIVO\s*3|```json|\{\s*"canalqb_thumbnails")|$)/i);
    if (m) files.md = { name: '', content: m[0].trim(), lang: 'markdown' };
  }
  if (!files.json) {
    const j = docExtractJsonObject(s);
    if (j) files.json = { name: '', content: j, lang: 'json' };
  }
  if (files.md) files.md.content = docNormalizeMd(files.md.content);
  const nameSlug = function (n: unknown) {
    let x = String(n || '').split(/[\\/]/).pop() || '';
    x = x.replace(/^post-/, '').replace(/-metadados\.md$/, '').replace(/-thumbnails\.json$/, '').replace(/\.(?:html?|md|json)$/, '');
    return docSlugify(x);
  };
  let slug =
    nameSlug(files.html && files.html.name) ||
    nameSlug(files.md && files.md.name) ||
    nameSlug(files.json && files.json.name);
  if (!slug && files.html) {
    const tm = String(files.html.content).match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (tm) slug = docSlugify(tm[1].replace(/<[^>]+>/g, ' '));
  }
  if (!slug) slug = 'documento';
  if (files.html) files.html.content = docEnsureHtmlSignature(docSalvageHtml(files.html.content));
  return { files, slug };
}

export function docCanonicalName(kind: DocKind, slug: string): string {
  if (kind === 'html') return 'post-' + slug + '.html';
  if (kind === 'md') return 'post-' + slug + '-metadados.md';
  return 'post-' + slug + '-thumbnails.json';
}

export function docFormatFiles(files: DocFiles, slug: string): string {
  const order: DocKind[] = ['html', 'md', 'json'];
  const lang: Record<DocKind, string> = { html: 'html', md: 'markdown', json: 'json' };
  const parts: string[] = [];
  for (const k of order) {
    const f = files[k];
    if (!f) continue;
    const name = docCanonicalName(k, slug);
    parts.push('```' + lang[k] + ':' + name + '\n' + String(f.content || '').replace(/\r\n?/g, '\n').replace(/\s+$/, '') + '\n```');
  }
  return parts.join('\n\n');
}

export function docHtmlVisibleText(html: unknown): string {
  let s = String(html || '');
  s = s.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  s = s.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&[a-z]+;/gi, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

export function docHtmlLooksComplete(html: unknown): boolean {
  let h = String(html || '').trim();
  // A assinatura final pode vir logo apos o ultimo bloco HTML (fora de <section>).
  h = h.replace(/\s*Feito com Master Rules Claude v9\.6\s*$/i, '').trim();
  if (h.length < 500) return false;
  if (/```/.test(h)) return false;
  if (!/Fontes e Refer[e\u00ea]ncias/i.test(h)) return false;
  if (!/"@type"\s*:\s*"BlogPosting"/.test(h) || !/"@type"\s*:\s*"FAQPage"/.test(h)) return false;
  if (!/<\/script>/i.test(h)) return false;
  // Nao pode terminar no meio de uma tag ou de uma palavra de atributo.
  if (/<[^>]*$/.test(h)) return false;
  if (!/<\/(?:section|div|article|p|ul|ol|footer|script)>$/i.test(h)) return false;
  const markup = h.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const openSec = (markup.match(/<section\b/gi) || []).length;
  const closeSec = (markup.match(/<\/section>/gi) || []).length;
  if (openSec > 0 && closeSec < openSec) return false;
  const openDiv = (markup.match(/<div\b/gi) || []).length;
  const closeDiv = (markup.match(/<\/div>/gi) || []).length;
  if (openDiv > 0 && closeDiv < openDiv) return false;
  return true;
}

export function docMdLooksComplete(md: unknown): boolean {
  const s = String(md || '');
  if (s.length < 300) return false;
  if (!/RELAT[O\u00d3]RIO DE QUALIDADE/i.test(s)) return false;
  if (!/^##\s*0\.\s*Bloco Compartilhado/mi.test(s)) return false;
  if (!/^##\s*7\.\s*Outras redes/mi.test(s)) return false;
  if (/```/.test(s)) return false;
  return true;
}

export function docJsonLooksComplete(json: unknown): boolean {
  const s = String(json || '');
  if (!/"canalqb_thumbnails"|"formato_16x9"/.test(s)) return false;
  if (/```/.test(s)) return false;
  try {
    const o = JSON.parse(s);
    const r = o && (o.canalqb_thumbnails || o);
    return !!(r && r.formato_16x9 && r.formato_9x16 && r.formato_1x1 && r.formato_4x5 && r.formato_191x1 && r.formato_2x3);
  } catch (_) {
    return false;
  }
}

export function docFileComplete(kind: DocKind, content: unknown): boolean {
  if (kind === 'html') return docHtmlLooksComplete(content);
  if (kind === 'md') return docMdLooksComplete(content);
  if (kind === 'json') return docJsonLooksComplete(content);
  return false;
}

export function docValidateFiles(files: DocFiles, slug: string, userText: string): DocValidation {
  const issues: string[] = [];
  const warnings: string[] = [];
  const stats: Record<string, any> = {};
  if (!files.html) issues.push('falta o arquivo ' + docCanonicalName('html', slug));
  if (!files.md) issues.push('falta o arquivo ' + docCanonicalName('md', slug));
  if (!files.json) issues.push('falta o arquivo ' + docCanonicalName('json', slug));
  if (files.html) {
    const h = String(files.html.content || '');
    const vis = docHtmlVisibleText(h);
    const words = vis ? vis.split(/\s+/).filter(Boolean).length : 0;
    stats.words = words;
    if (words < 3000) issues.push('HTML com ' + words + ' palavras visiveis (minimo 3000)');
    if (/<!DOCTYPE\b|<html\b|<head\b|<body\b|<meta\b|<title\b/i.test(h)) {
      issues.push('HTML contem tags de pagina (DOCTYPE/html/head/body/meta/title); deve ser fragmento Blogger');
    }
    if (!/font-awesome/i.test(h)) issues.push('HTML sem link do Font Awesome');
    const stM = h.match(/<style[^>]*>\s*([\s\S]*?)<\/style>/i);
    if (!stM || !/^\/\*\s*@CanalQb - Exclusive Design License 2026\s*\*\//.test(stM[1].trim())) {
      issues.push('primeira linha do <style> deve ser CSS_SIGNATURE');
    }
    if (!/post_cqb_/.test(h)) issues.push('HTML sem prefixo CSS post_cqb_');
    if (!/post_steps/.test(h)) issues.push('HTML sem <ol class="post_steps">');
    if (!/TL;?\s*DR/i.test(h)) issues.push('HTML sem bloco TL;DR');
    if (!/Solu[c\u00e7][o\u00f5]es R[a\u00e1]pidas|post_cqb_quickfix/i.test(h)) issues.push('HTML sem bloco Solucoes Rapidas');
    if (!/Erros e Solu[c\u00e7][o\u00f5]es|erros-solucoes/i.test(h)) issues.push('HTML sem bloco Erros e Solucoes');
    if (!/Fontes e Refer[e\u00ea]ncias/i.test(h)) issues.push('HTML sem bloco Fontes e Referencias');
    if (!/"@type"\s*:\s*"BlogPosting"/.test(h)) issues.push('HTML sem JSON-LD BlogPosting');
    if (!/"@type"\s*:\s*"FAQPage"/.test(h)) issues.push('HTML sem JSON-LD FAQPage');
    if (!/Perguntas frequentes/i.test(h)) issues.push('HTML sem secao Perguntas frequentes');
    const h2 = (h.match(/<h2\b/gi) || []).length;
    stats.h2 = h2;
    if (h2 < 8) issues.push('HTML com ' + h2 + ' H2 (minimo 8 no total; 6+ no corpo sem apoio)');
    const faq = (h.match(/post_cqb_faq_item|<details\b/gi) || []).length;
    stats.faq = faq;
    if (faq < 5) issues.push('FAQ com ' + faq + ' perguntas (minimo 5)');
    const cards = (h.match(/post_cqb_erro_card/gi) || []).length;
    stats.erroCards = cards;
    if (cards < 5) issues.push('Erros e Solucoes com ' + cards + ' cards (minimo 5)');
    const h1m = h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (!h1m) issues.push('HTML sem H1');
    else {
      const title = h1m[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
      stats.title = title;
      if (title.length < 30 || title.length > 60) {
        issues.push('H1 com ' + title.length + ' caracteres (exigido 30-60): "' + title + '"');
      }
      if (/\b(?:tutorial|guia|dicas|como fazer|completo|iniciante|blog|post|passo a passo)\b/i.test(title)) {
        warnings.push('H1 contem termo vetado para marcadores (nao e proibido no titulo): "' + title + '"');
      }
      if (/^(?:o|a|os|as|um|uma)\s+/i.test(title)) issues.push('H1 comeca com artigo: "' + title + '"');
      if (/\b(?:incr[i\u00ed]vel|chocante|imperd[i\u00ed]vel|definitivo|segredo revelado|voc[e\u00ea] n[a\u00e3]o vai acreditar|ganhe dinheiro|renda extra)\b/i.test(title)) {
        issues.push('H1 com clickbait: "' + title + '"');
      }
      const kw = docKeywordFromPrompt(userText);
      if (kw) {
        const first4 = docNormText(title).split(/\s+/).slice(0, 4).join(' ');
        if (first4.indexOf(kw) < 0) issues.push('H1 sem a keyword "' + kw + '" nas 4 primeiras palavras');
      }
    }
    if (/canalqb\.blogspot\.com/i.test(h)) issues.push('HTML usa canalqb.blogspot.com (proibido)');
    if (/http:\/\/(?!www\.w3\.org)/i.test(h)) issues.push('HTML contem URL http:// (usar HTTPS)');
    if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(h)) warnings.push('HTML contem emoji/Unicode decorativo (usar Font Awesome)');
    if (/canalqb\.com\.br\/(?:assets|thumbs?|img)\//i.test(h)) issues.push('HTML contem URL inventada de asset/thumbnail do CanalQb');
    if (/href\s*=\s*["']#["']/i.test(h)) warnings.push('HTML contem link placeholder href="#"');
    const pFontes = h.search(/Fontes e Refer[e\u00ea]ncias/i);
    const pErros = h.search(/Erros e Solu[c\u00e7][o\u00f5]es|erros-solucoes/i);
    if (pFontes >= 0 && pErros >= 0 && pFontes < pErros) {
      issues.push('Fontes e Referencias deve ser a ultima sessao (depois de Erros e Solucoes)');
    }
    if (pFontes >= 0) {
      let refHtml = h.slice(pFontes);
      const listEnd = refHtml.search(/<\/(?:ul|ol)>/i);
      if (listEnd >= 0) refHtml = refHtml.slice(0, listEnd + 5);
      else {
        const cut = refHtml.search(/<script\b|<hr\b/i);
        if (cut >= 0) refHtml = refHtml.slice(0, cut);
      }
      const urls = refHtml.match(/https?:\/\/[^\s"'<>)]+/g) || [];
      const items = refHtml.match(/<li\b/gi) || [];
      const official = urls.filter(function (u) {
        return /(?:\.gov(?:\.br)?|\.edu(?:\.br)?|\.org(?:\.br)?|\.int|\.ac\.[a-z]{2}|embrapa\.br|usp\.br|unicamp\.br|unesp\.br|ufrgs\.br|ufsc\.br|fao\.org|who\.int|w3\.org|github\.com|docs\.|developers\.)/i.test(u);
      });
      const dates = refHtml.match(/(?:acesso|acessado|consultado|consulta|verificado)\s+em/gi) || [];
      stats.refUrls = urls.length;
      stats.refItems = items.length;
      stats.refOfficial = official.length;
      stats.refDates = dates.length;
      if (urls.length < 4) issues.push('Fontes e Referencias com ' + urls.length + ' URLs HTTPS (minimo 4 fontes reais com link)');
      if (items.length < 4) issues.push('Fontes e Referencias com ' + items.length + ' fontes (minimo 4)');
      if (official.length < 2) issues.push('Fontes e Referencias com ' + official.length + ' dominios oficiais/autoridade (minimo 2)');
      if (dates.length < 4) issues.push('Fontes e Referencias com ' + dates.length + ' datas de verificacao (minimo 1 por fonte)');
    }
    // Completude estrutural: impede entregar HTML cortado no meio.
    if (!docHtmlLooksComplete(h)) {
      issues.push('HTML parece incompleto/truncado (sem fechamento valido, Fontes, JSON-LD ou fence aberta)');
    }
  }
  if (files.md) {
    const md = String(files.md.content || '');
    const order = ['0. Bloco Compartilhado', '1. Blogger', '2. YouTube', '3. Instagram', '4. Twitter / X', '5. Facebook', '6. Reddit', '7. Outras redes'];
    let last = -1;
    for (const h of order) {
      const esc = h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const idx = md.search(new RegExp('^##\\s*' + esc, 'mi'));
      if (idx < 0) issues.push('metadados sem bloco "## ' + h + '"');
      else if (idx < last) issues.push('ordem dos metadados incorreta em "' + h + '"');
      else last = idx;
    }
    if (!/RELAT[O\u00d3]RIO DE QUALIDADE/i.test(md)) issues.push('metadados sem RELATORIO DE QUALIDADE no fim');
    if (/canalqb\.blogspot\.com/i.test(md)) issues.push('metadados usam canalqb.blogspot.com (proibido)');
    if (/http:\/\//i.test(md)) issues.push('metadados contem URL http:// (usar HTTPS)');
    if (md.indexOf('\\n') >= 0) warnings.push('metadados parecem conter quebras \\n literais');
    const descM = md.match(/\|\s*[^\n|]*Descri[c\u00e7][a\u00e3]o de pesquisa[^\n|]*\|\s*([^\n|]+)\|/i);
    if (!descM) issues.push('metadados sem campo Descricao de pesquisa');
    else {
      const d = descM[1].trim();
      stats.desc = d.length;
      if (d.length > 150) issues.push('Descricao de pesquisa com ' + d.length + ' caracteres (max 150)');
    }
    const labM = md.match(/\|\s*[^\n|]*Marcadores[^\n|]*\|\s*([^\n|]+)\|/i);
    if (!labM) issues.push('metadados sem campo Marcadores (Labels)');
    else {
      const labs = labM[1].split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      stats.labels = labs;
      if (labs.length !== 3) issues.push('Blogger com ' + labs.length + ' marcadores (exigido exatamente 3)');
      if (labs.some(function (x) { return /^(?:tutorial|passo a passo|guia|como fazer|dicas|novidades|completo|iniciante|blog|post)$/i.test(x); })) {
        issues.push('Blogger usa marcador vetado: ' + labs.join(', '));
      }
    }
    const hashM = md.match(/\|\s*[^\n|]*Hashtags unificadas[^\n|]*\|\s*([^\n|]+)\|/i);
    if (!hashM) warnings.push('metadados sem Hashtags unificadas no Bloco 0');
    else {
      const hs: string[] = hashM[1].match(/#[\w\u00c0-\u017f-]+/g) || [];
      stats.hashtags = hs.length;
      if (hs.length < 3) issues.push('Hashtags unificadas com ' + hs.length + ' hashtags (minimo 3, com #canalqb na posicao 3)');
      else if (hs[2].toLowerCase() !== '#canalqb') issues.push('#canalqb nao esta na posicao 3 das hashtags');
    }
    if (!/Imagem gerada por IA\s*[|:]\s*Sim/i.test(md)) warnings.push('metadados sem "Imagem gerada por IA: Sim"');
    if (!/Pesquisa/i.test(md)) warnings.push('metadados sem campo de Pesquisa');
    if (/(?:\u2264|<=|m[a\u00e1]ximo de|no m[a\u00e1]ximo|limite de|at[e\u00e9])\s*\d+\s*(?:palavras|caracteres)/i.test(md)) {
      issues.push('metadados exibem contagem/limite de palavras ou caracteres');
    }
    if (/canalqb\.com\.br\/(?:assets|thumbs?|img)\//i.test(md)) issues.push('metadados contem URL inventada de asset/thumbnail do CanalQb');
    if (!docMdLooksComplete(md)) issues.push('metadados parecem incompletos/truncados');
  }
  if (files.json) {
    const js = String(files.json.content || '');
    let obj: any = null;
    try {
      obj = JSON.parse(js);
    } catch (e) {
      issues.push('thumbnails.json invalido: ' + String(e && (e as any).message ? (e as any).message : e));
    }
    if (obj) {
      const root = obj.canalqb_thumbnails || obj;
      const fmts = [
        ['formato_16x9', '1920x1080'],
        ['formato_9x16', '1080x1920'],
        ['formato_1x1', '1080x1080'],
        ['formato_4x5', '1080x1350'],
        ['formato_191x1', '1200x628'],
        ['formato_2x3', '1000x1500'],
      ];
      stats.formats = [];
      for (const pair of fmts) {
        const k = pair[0];
        const res = pair[1];
        const f = root[k];
        if (!f || typeof f !== 'object') {
          issues.push('thumbnails.json sem ' + k);
          continue;
        }
        stats.formats.push(k);
        for (const fld of ['modelo', 'aspectRatio', 'resolucao', 'uso', 'prompt', 'negativePrompt']) {
          if (!f[fld] || String(f[fld]).trim().length < 2) issues.push('thumbnails.json ' + k + ' sem campo ' + fld);
        }
        if (f.resolucao && String(f.resolucao).replace(/\s/g, '') !== res) {
          warnings.push('thumbnails.json ' + k + ' resolucao ' + f.resolucao + ' (esperado ' + res + ')');
        }
        if (f.negativePrompt && !/menor de idade|crian[c\u00e7]a|adolescente/i.test(String(f.negativePrompt))) {
          issues.push('thumbnails.json ' + k + ' negativePrompt sem bloqueio de menores');
        }
      }
      if (!root.contexto_visual) issues.push('thumbnails.json sem contexto_visual');
      if (!root.instrucoes || !root.instrucoes.formatos_obrigatorios) {
        warnings.push('thumbnails.json sem instrucoes.formatos_obrigatorios');
      }
    }
    if (/canalqb\.com\.br\/(?:assets|thumbs?|img)\//i.test(js)) issues.push('thumbnails.json contem URL inventada de asset/thumbnail do CanalQb');
    if (/http:\/\//i.test(js)) issues.push('thumbnails.json contem URL http:// (usar HTTPS)');
    if (!docJsonLooksComplete(js)) issues.push('thumbnails.json parece incompleto/truncado');
  }
  return { issues, warnings, stats };
}

export function docValidationScore(v: DocValidation | null | undefined): number {
  if (!v) return -1e9;
  const issues = Array.isArray(v.issues) ? v.issues.length : 99;
  const warnings = Array.isArray(v.warnings) ? v.warnings.length : 99;
  const words = Number(v.stats && v.stats.words ? v.stats.words : 0);
  return -issues * 1000 - warnings * 10 + Math.min(words, 6000) / 1000;
}

export function docIssuesByKind(v: DocValidation): { html: string[]; md: string[]; json: string[] } {
  const out = { html: [] as string[], md: [] as string[], json: [] as string[] };
  for (const issue of v.issues || []) {
    if (/^falta o arquivo .*\.html$/.test(issue)) out.html.push(issue);
    else if (/^falta o arquivo .*\.md$/.test(issue)) out.md.push(issue);
    else if (/^falta o arquivo .*\.json$/.test(issue)) out.json.push(issue);
    else if (/thumbnails\.json/i.test(issue)) out.json.push(issue);
    else if (/metadados|Blogger|Descricao de pesquisa|marcador|RELATORIO DE QUALIDADE|#canalqb|Hashtags unificadas/i.test(issue)) out.md.push(issue);
    else out.html.push(issue);
  }
  return out;
}
