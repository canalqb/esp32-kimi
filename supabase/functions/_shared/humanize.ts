// humanize.ts: limpa respostas para soarem humanas e diretas.
// Remove metadados internos (Sessao/Validacao previa), marcadores [AUDIO]/[TEXTO],
// frases sobre regras/formato e ofertas de continuacao no final da resposta.
// Preserva blocos de codigo (```...```).

const CODE_FENCE_RE = /```[\s\S]*?```/g;

const SESSION_META_RE =
  /^(?:(?:[-*_]{3,})\s*)?(?:\*\*|__)?\s*Sess(?:\u00e3o|ao)(?:\s+(?:atual|sugerida|do\s+chat))?\s*(?:\*\*|__)?\s*:\s*(?:\*\*|__)?\s*(.+)$/i;
const VALIDATION_META_RE =
  /^(?:(?:[-*_]{3,})\s*)?(?:\*\*|__)?\s*Valida(?:\u00e7\u00e3o|cao)\s+pr(?:\u00e9|e)via\s*(?:\*\*|__)?\s*:\s*.*$/i;

const RULE_TOPIC =
  '(?:instru(?:\\u00e7\\u00f5es|coes)|prompt(?:\\s+mestre)?|master\\s+rules(?:\\s+\\d+(?:\\.\\d+)*)?|formato\\s+obrigat(?:\\u00f3|o)rio|regras\\s+(?:de\\s+)?(?:cria(?:\\u00e7\\u00e3o|cao)|formata(?:\\u00e7\\u00e3o|cao))(?:\\s+(?:de|do|da)\\s+(?:texto|\\u00e1udio|audio|resposta|documento|conte(?:\\u00fado|udo)|prompt|sistema))?(?:\\s+e\\s+(?:texto|\\u00e1udio|audio|formato|resposta))?|regras\\s+(?:de\\s+)?(?:texto|\\u00e1udio|audio|resposta|comunica(?:\\u00e7\\u00e3o|cao)|do\\s+prompt|do\\s+sistema)|diretrizes\\s+(?:do\\s+sistema|do\\s+prompt|de\\s+cria(?:\\u00e7\\u00e3o|cao)|de\\s+formata(?:\\u00e7\\u00e3o|cao)))';

const RULE_CLAUSE_RE = new RegExp(
  '(^|[.!?]\\s+|\\n)([-*\\u2022]\\s*)?(?:seguindo|conforme|de acordo com|respeitando|obedecendo|cumprindo|em conformidade com|aplicando|usando|utilizando|com base nas?|baseado nas?)\\s+(?:as\\s+|o\\s+|a\\s+)?' +
    RULE_TOPIC +
    '(?:\\s*\\([^)]*\\))?\\s*,?\\s*',
  'gim',
);
const RULE_TRAIL_RE = new RegExp(
  '\\s*,?\\s*(?:seguindo|conforme|de acordo com|respeitando|obedecendo|cumprindo|em conformidade com|aplicando|usando|utilizando|com base nas?|baseado nas?)\\s+(?:as\\s+|o\\s+|a\\s+)?' +
    RULE_TOPIC +
    '(?:\\s*\\([^)]*\\))?\\s*(?=[.!?\\n]|$)',
  'gim',
);
const RULE_TALK_TOPIC = '(?:' + RULE_TOPIC + '|regras)';
const RULE_TALK_RE = new RegExp(
  '(^|[.!?]\\s+|\\n)([-*\\u2022]\\s*)?(?:n(?:\\u00e3o|ao)\\s+)?(?:vou|posso|devo)\\s+(?:falar|mencionar|citar|explicar)\\s+(?:sobre\\s+)?(?:as\\s+)?' +
    RULE_TALK_TOPIC +
    '(?:\\s*\\([^)]*\\))?\\s*,?\\s*',
  'gim',
);

const OFFER_START_RE =
  /^(?:[-*\u2022]\s*)?(?:se\s+(?:quiser|precisar|desejar|necessitar)|quando\s+quiser|caso\s+(?:queira|precise)|posso\b|como\s+posso\b|em\s+que\s+posso\b|o\s+que\s+(?:mais\s+)?posso\b|mais\s+alguma\s+coisa|quer\s+que\s+eu|gostaria\s+que\s+eu|gostaria\s+de\b|voc(?:\u00ea|e)\s+gostaria\s+que\s+eu|deseja\b|precisa\s+de\b|devo\b|aguardo\b|me\s+avise|me\s+diga|me\s+chame|(?:\u00e9|e)\s+s(?:\u00f3|o)|basta\b|fico\b|estou\b|qualquer\s+(?:d(?:\u00favida|uvida)|coisa)|tem\s+mais\s+alguma\s+coisa|algo\s+mais|s(?:\u00f3|o)\s+me|pode\s+me|se\s+tiver\s+(?:mais\s+)?alguma\s+d(?:\u00favida|uvida)|fique\s+(?:\u00e0|a)\s+vontade|conte\s+comigo|espero\s+(?:ter\s+ajudado|que\s+(?:isso\s+)?ajude)|n(?:\u00e3o|ao)\s+hesite|let\s+me\s+know|feel\s+free|if\s+you\s+(?:want|need|'d\s+like)|i\s+can\b|would\s+you\s+like|how\s+can\s+i\s+help|how\s+may\s+i\s+help|is\s+there\s+anything\s+else|what\s+else\s+can\s+i\s+do|happy\s+to\s+help|hope\s+this\s+helps|anything\s+else|don'?t\s+hesitate|si\s+quieres|si\s+necesitas|puedo\b|en\s+qu(?:\u00e9|e)\s+puedo\s+ayudar|c(?:\u00f3|o)mo\s+puedo\s+ayudar|av(?:\u00ed|i)same|estoy\s+aqu(?:\u00ed|i)\s+para\s+ayudar|cualquier\s+duda|algo\s+m(?:\u00e1|a)s)/i;

const OFFER_CUE_RE =
  /\b(?:posso\s+(?:te\s+|lhe\s+)?(?:ajudar|auxiliar|ser\s+[u\u00fa]til|fazer|gerar|criar|explicar|mostrar|buscar|procurar|continuar|fornecer|preparar|montar|desenvolver|escrever|listar|resumir|traduzir|calcular|verificar|analisar|comparar|sugerir|indicar|enviar|compartilhar|adaptar|ajustar|refinar|ampliar|converter|organizar|revisar|corrigir|trazer|adicionar|incluir|remover|alterar|mudar)|como\s+posso\s+(?:te\s+|lhe\s+)?(?:ajudar|auxiliar|ser\s+[u\u00fa]til)|em\s+que\s+posso\b|o\s+que\s+(?:mais\s+)?posso\s+(?:fazer|ajudar)|mais\s+alguma\s+coisa|quer\s+mais\s+alguma\s+coisa|posso\s+ajudar|quer\s+que\s+eu|gostaria\s+que\s+eu|gostaria\s+de\s+(?:mais\s+)?alguma|voc(?:\u00ea|e)\s+gostaria\s+que\s+eu|deseja\s+(?:mais\s+)?alguma\s+coisa|deseja\s+que\s+eu|precisa\s+de\s+(?:mais\s+)?alguma\s+coisa|precisa\s+de\s+ajuda|devo\s+continuar|aguardo\s+(?:seu\s+)?retorno|fico\s+no\s+aguardo|qualquer\s+coisa|me\s+avise|me\s+diga\s+se|me\s+chame|(?:\u00e9|e)\s+s(?:\u00f3|o)\s+(?:me\s+)?(?:dizer|falar|pedir|avisar|chamar|perguntar)|basta\s+(?:me\s+)?(?:dizer|falar|pedir|avisar|perguntar)|fico\s+(?:\u00e0|a)\s+disposi(?:\u00e7\u00e3o|cao)|estou\s+(?:\u00e0|a)\s+disposi(?:\u00e7\u00e3o|cao)|estou\s+aqui\b|qualquer\s+d(?:\u00favida|uvida)|tem\s+mais\s+alguma\s+coisa|algo\s+mais|s(?:\u00f3|o)\s+(?:me\s+)?(?:dizer|falar|pedir|avisar|chamar|perguntar)|pode\s+(?:me\s+)?(?:pedir|dizer|falar|avisar|contar|perguntar)|se\s+tiver\s+(?:mais\s+)?alguma\s+d(?:\u00favida|uvida)|fique\s+(?:\u00e0|a)\s+vontade|conte\s+comigo|espero\s+(?:ter\s+ajudado|que\s+(?:isso\s+)?ajude)|n(?:\u00e3o|ao)\s+hesite|eu\s+(?:te\s+|lhe\s+)?(?:mostro|explico|ajudo|fa(?:\u00e7|c)o|monto|preparo|envio|busco|procuro|gero|crio|escrevo|listo|resumo|traduzo|calculo|verifico|analiso|comparo|sugiro|indico|compartilho|adapto|ajusto|refino|amplio|converto|organizo|reviso|corrijo|trago|adiciono|incluo|removo|altero|mudo)|let\s+me\s+know|feel\s+free|i\s+can\b|would\s+you\s+like|how\s+can\s+i\s+help|how\s+may\s+i\s+help|is\s+there\s+anything\s+else|what\s+else\s+can\s+i\s+do|can\s+i\s+help|happy\s+to\s+help|hope\s+this\s+helps|anything\s+else|don'?t\s+hesitate|si\s+quieres|si\s+necesitas|puedo\b|en\s+qu(?:\u00e9|e)\s+puedo\s+ayudar|c(?:\u00f3|o)mo\s+puedo\s+ayudar|puedo\s+ayudar(?:te|le)?\s+en\s+algo|av(?:\u00ed|i)same|estoy\s+aqu(?:\u00ed|i)\b|cualquier\s+duda|algo\s+m(?:\u00e1|a)s)\b/i;

function normalizeForOffer(s: string): string {
  return String(s || '')
    .trim()
    .replace(/^(?:[-*\u2022>]\s*)+/, '')
    .replace(/^[\s\p{Extended_Pictographic}\uFE0F\u200D\u2600-\u27BF*_~`\u00bf\u00a1]+/u, '')
    .replace(/[\s\p{Extended_Pictographic}\uFE0F\u200D\u2600-\u27BF*_~`]+$/u, '')
    .trim();
}

function isOfferSentence(s: string): boolean {
  const t = normalizeForOffer(s);
  if (!t) return false;
  if (!OFFER_START_RE.test(t)) return false;
  return OFFER_CUE_RE.test(t);
}

function isSessionMetaLine(line: string): boolean {
  const m = line.trim().match(SESSION_META_RE);
  if (!m) return false;
  const bold = /\*\*|__/.test(line);
  const title = String(m[1] || '').replace(/[*_]+/g, '').trim();
  if (bold) return true;
  if (title.length >= 12 && !/^\d{1,2}[:h]\d{0,2}/i.test(title)) return true;
  return false;
}

function removeMetaTailLines(input: string): string {
  const lines = input.split('\n');
  let seen = 0;
  let removed = false;
  for (let i = lines.length - 1; i >= 0 && seen < 6; i--) {
    const t = lines[i].trim();
    if (!t) continue;
    if (/^[-*_]{3,}$/.test(t)) continue;
    seen++;
    if (isSessionMetaLine(lines[i]) || VALIDATION_META_RE.test(t)) {
      lines[i] = '';
      removed = true;
    }
  }
  if (!removed) return input;
  return lines.join('\n').replace(/(?:\n[ \t]*(?:[-*_]{3,})[ \t]*)+\s*$/g, '');
}

function stripTrailingOffers(input: string): string {
  let s = String(input || '').replace(/\s+$/, '');
  for (let guard = 0; guard < 8; guard++) {
    const lines = s.split('\n');
    while (
      lines.length &&
      (/^\s*$/.test(lines[lines.length - 1]) || /^\s*(?:[-*_]{3,})\s*$/.test(lines[lines.length - 1]))
    ) {
      lines.pop();
    }
    if (!lines.length) return '';
    const last = lines[lines.length - 1];
    const sentences = last.match(/[^.!?]+(?:[.!?]+|$)/g) || [last];
    let lastKeep = -1;
    let sawOffer = false;
    for (let i = sentences.length - 1; i >= 0; i--) {
      const cand = sentences[i].trim();
      if (!cand) continue;
      if (isOfferSentence(cand)) {
        sawOffer = true;
        continue;
      }
      if (/^[\s*_~`.,;:!?\-\u2022\u00bf\u00a1\p{Extended_Pictographic}\uFE0F\u200D\u2600-\u27BF]+$/u.test(cand)) {
        continue;
      }
      lastKeep = i;
      break;
    }
    if (sawOffer) {
      const newLast = lastKeep >= 0 ? sentences.slice(0, lastKeep + 1).join('').trim() : '';
      if (newLast) lines[lines.length - 1] = newLast;
      else lines.pop();
      s = lines.join('\n').replace(/\s+$/, '');
      continue;
    }
    let found = -1;
    for (let i = Math.max(0, lines.length - 8); i < lines.length; i++) {
      const rawLine = lines[i];
      const t = rawLine.trim();
      if (!t) continue;
      const norm = normalizeForOffer(t);
      const openEnd = /[:,\u2014-]$/.test(norm);
      if (!isOfferSentence(t) && !(openEnd && OFFER_START_RE.test(norm))) continue;
      let ok = true;
      for (let j = i + 1; j < lines.length; j++) {
        const u = lines[j].trim();
        if (!u) continue;
        if (/^(?:[-*\u2022]|\d+[.)])\s+/.test(u)) continue;
        if (/^\s{2,}/.test(lines[j])) continue;
        if (openEnd) continue;
        ok = false;
        break;
      }
      if (ok) {
        found = i;
        break;
      }
    }
    if (found >= 0) {
      s = lines.slice(0, found).join('\n').replace(/\s+$/, '');
      continue;
    }
    break;
  }
  return s;
}

export function cleanHumanReply(raw: string): string {
  const original = String(raw ?? '').replace(/\r\n?/g, '\n');
  if (!original.trim()) return original.trim();
  const fences: string[] = [];
  let s = original.replace(CODE_FENCE_RE, (m) => {
    const idx = fences.push(m) - 1;
    return `\u0000CODE${idx}\u0000`;
  });
  s = s.replace(/(?:\*\*|__)?\[(AUDIO|TEXTO|TEXT)\](?:\*\*|__)?/gi, '');
  // Vazamentos do gatilho e da assinatura do Prompt Mestre fora dos blocos de codigo.
  s = s.replace(/(^|\n)\s*(?:\*\*|__)?\s*\{Crie um post\}\s*(?:\*\*|__)?\s*(?=\n|$)/gi, '$1');
  s = s.replace(/^\s*(?:\*\*|__)?\s*\{Crie um post\}\s*(?:\*\*|__)?\s*[:\-]?\s*/i, '');
  s = s.replace(/(^|\n)\s*(?:\*\*|__)?\s*Feito com Master Rules Claude v9\.6\s*(?:\*\*|__)?\s*(?=\n|$)/gi, '$1');
  s = s.replace(/^\s*(?:\*\*|__)?\s*Feito com Master Rules Claude v9\.6\s*(?:\*\*|__)?\s*[:\-]?\s*/i, '');
  s = removeMetaTailLines(s);
  s = s.replace(RULE_CLAUSE_RE, '$1$2');
  s = s.replace(RULE_TRAIL_RE, '');
  s = s.replace(RULE_TALK_RE, '$1$2');
  let emojiTail = '';
  const em = s.match(
    /(?:\s*(?:\p{Extended_Pictographic}[\uFE0F\u200D\p{Extended_Pictographic}]*|[\u2600-\u27BF]))+\s*$/u,
  );
  if (em) {
    emojiTail = em[0];
    s = s.slice(0, s.length - emojiTail.length);
  }
  const beforeOffers = s;
  s = stripTrailingOffers(s);
  if (s === beforeOffers && emojiTail) s += emojiTail;
  s = s.replace(/[ \t]+\n/g, '\n');
  s = s.replace(/\n{3,}/g, '\n\n');
  s = s.replace(/(^|\n)[ \t]*[.,;:]+[ \t]*(?=\n|$)/g, '$1');
  s = s.replace(/(?:\n[ \t]*(?:[-*_]{3,})[ \t]*)+\s*$/g, '');
  s = s.trim();
  s = s.replace(/\u0000CODE(\d+)\u0000/g, (_, i) => fences[Number(i)] ?? '');
  return s.trim() || original.trim();
}
