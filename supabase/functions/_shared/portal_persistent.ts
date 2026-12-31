// Acesso persistente aos portais e sistemas corporativos (Chat Web + WhatsApp)
// - Integracoes armazenadas na infraestrutura (portal_credentials), reutilizadas em todas as sessoes
// - Autenticacao compartilhada entre canais, respeitando permissoes e nunca expondo credenciais
// - Consulta automatica quando a pergunta depende de dados dos portais
// - Monitoramento de falhas/expiracao em portal_access_logs

import { db } from './util.ts';
import {
  decryptPortalPassword,
  portalBrowse,
  portalExec,
  type PortalConfig,
} from './portal.ts';

export interface PersistentPortalRow {
  id: string;
  name: string;
  slug: string;
  url: string;
  kind: string;
  username: string;
  is_active: boolean;
  allow_self_signed: boolean;
  has_password: boolean;
  password_ciphertext?: string;
  password_iv?: string;
  extra?: Record<string, any>;
}

function foldStr(s: unknown): string {
  return String(s == null ? '' : s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function cleanStr(v: unknown, max = 300): string {
  return String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max);
}

export async function loadPersistentPortals(deviceId: string, ownerEmail = ''): Promise<PersistentPortalRow[]> {
  try {
    const { data, error } = await db
      .from('portal_credentials')
      .select('id,name,slug,url,kind,username,is_active,shared,created_by,allow_self_signed,password_ciphertext,password_iv')
      .eq('device_id', deviceId)
      .eq('is_active', true)
      .order('name');
    if (error) {
      console.error('[portal_persistent] loadPersistentPortals error:', error.message || error);
      return [];
    }
    const emailNorm = String(ownerEmail || '').trim().toLowerCase();
    const rows = (Array.isArray(data) ? data : []).filter((r: any) => {
      if (r.shared !== false) return true;
      if (!emailNorm) return false;
      return String(r.created_by || '').trim().toLowerCase() === emailNorm;
    });
    return rows.map((r: any) => ({
      id: String(r.id || ''),
      name: cleanStr(r.name || r.slug || 'Portal', 120),
      slug: cleanStr(r.slug || '', 80),
      url: cleanStr(r.url || '', 300),
      kind: cleanStr(r.kind || 'auto', 32),
      username: cleanStr(r.username || '', 120),
      is_active: r.is_active !== false,
      allow_self_signed: !!r.allow_self_signed,
      has_password: !!r.password_ciphertext,
      password_ciphertext: r.password_ciphertext || '',
      password_iv: r.password_iv || '',
      extra: {},
    }));
  } catch (e) {
    console.error('[portal_persistent] loadPersistentPortals exception:', e);
    return [];
  }
}

export function formatPersistentPortalsPrompt(portals: PersistentPortalRow[]): string {
  const lines: string[] = [];
  lines.push(
    'DIRETRIZ 8 - ACESSO AOS PORTAIS E PERSISTENCIA ENTRE SESSOES: ' +
    'O acesso aos portais e sistemas corporativos autorizados e uma capacidade permanente da sua estrutura, ' +
    'disponivel em todas as sessoes e tanto no Chat Web quanto no WhatsApp. ' +
    'Nunca peca ao usuario para acessar o portal manualmente nem reconectar a cada conversa: use as integracoes ja configuradas no servidor. ' +
    'Encerrar uma conversa nao invalida as conexoes. ' +
    'Sempre que a pergunta depender de dados existentes nos portais (clientes, chamados, contratos, faturas, suprimentos, despesas, projetos, arquivos), consulte automaticamente os dados mais atualizados disponiveis. ' +
    'Respeite permissoes de cada usuario, nunca compartilhe senhas, tokens ou dados confidenciais, e nunca altere dados sem autorizacao explicita. ' +
    'Se uma conexao estiver indisponivel ou expirada, informe claramente o problema e solicite apenas a intervencao necessaria, sem inventar dados.',
  );
  if (portals.length) {
    const items = portals.map((p) =>
      `${p.name} (${p.slug || p.kind || 'portal'}) - ${p.url}` +
      (p.username ? ` - login: ${p.username}` : '') +
      (p.has_password ? ' - credencial protegida no servidor' : ' - sem senha cadastrada'),
    );
    lines.push(`Portais autorizados e persistentes configurados (${portals.length}): ${items.join('; ')}.`);
  } else {
    lines.push('Nenhum portal corporativo ativo cadastrado neste dispositivo no momento.');
  }
  return lines.join(' ');
}

export interface PortalCommandMatch {
  action: 'list' | 'browse' | 'test' | 'files';
  portal?: PersistentPortalRow;
  path?: string;
}

function matchPortalInText(text: string, portals: PersistentPortalRow[]): PersistentPortalRow | null {
  if (!portals.length) return null;
  const low = foldStr(text);
  let best: PersistentPortalRow | null = null;
  let bestScore = 0;
  for (const p of portals) {
    let score = 0;
    const nameF = foldStr(p.name);
    const slugF = foldStr(p.slug);
    if (nameF && nameF.length >= 3 && low.includes(nameF)) score += 100;
    if (slugF && slugF.length >= 3 && low.includes(slugF)) score += 90;
    if (nameF) {
      for (const w of nameF.split(/[^a-z0-9]+/).filter((x) => x.length >= 4)) {
        if (low.includes(w)) score += 15;
      }
    }
    try {
      const host = new URL(p.url).hostname.replace(/^www\./, '').toLowerCase();
      const base = host.split('.')[0];
      if (base && base.length >= 4 && low.includes(base)) score += 70;
    } catch (_) { /* ignora URL invalida */ }
    if (p.kind === 'support_portal' && /\b(?:chamado|chamados|suporte|portal)\b/.test(low)) score += 80;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return bestScore >= 15 ? best : null;
}

export function parsePortalCommand(text: string, portals: PersistentPortalRow[]): PortalCommandMatch | null {
  const raw = String(text || '').trim();
  if (!raw || raw.length > 300) return null;
  const f = foldStr(raw);

  if (/^(?:\/\s*portais|listar\s+portais|quais\s+(?:sao\s+os\s+)?portais|ver\s+portais|mostrar\s+portais|portais\s+configurados|meus\s+portais)\b/.test(f)) {
    return { action: 'list' };
  }

  const testM = raw.match(/^(?:testar|teste|verificar|checar)\s+(?:o\s+)?portal\s+([A-Za-z0-9\u00c0-\u00ff._ -]{2,60})/i)
    || raw.match(/^(?:testar|teste)\s+([A-Za-z0-9\u00c0-\u00ff._ -]{2,60})$/i);
  if (testM) {
    const portal = matchPortalInText(testM[1], portals);
    if (portal) return { action: 'test', portal };
  }

  const filesM = raw.match(/^(?:listar\s+arquivos|arquivos|pastas)\s+(?:do\s+|de\s+|no\s+)?(?:portal\s+)?([A-Za-z0-9\u00c0-\u00ff._ -]{2,60}?)(?:\s+(\/\S*))?$/i);
  if (filesM) {
    const portal = matchPortalInText(filesM[1], portals);
    if (portal) return { action: 'files', portal, path: filesM[2] || '' };
  }

  const navM = raw.match(/^(?:\/\s*portal|acessar|acesse|abrir|abra|navegar|navegue|entrar|consulte|consultar)\s+(?:o\s+)?(?:portal\s+)?([A-Za-z0-9\u00c0-\u00ff._ -]{2,60}?)(?:\s+(\/\S*))?$/i);
  if (navM) {
    const portal = matchPortalInText(navM[1], portals);
    if (portal) return { action: 'browse', portal, path: navM[2] || '' };
  }

  return null;
}

export function detectAutoPortalQuery(text: string, portals: PersistentPortalRow[]): {
  portal: PersistentPortalRow;
  path: string;
} | null {
  if (!portals.length) return null;
  const raw = String(text || '').trim();
  if (!raw || raw.length > 600) return null;
  const f = foldStr(raw);

  // Nao interceptar comandos de abertura/atualizacao/encerramento de chamado
  if (/\b(?:abrir|abra|abre|criar|crie|novo|atualizar|atualize|inserir|insira|encerrar|encerre|fechar|feche|anexar|anexe)\s+(?:um\s+|o\s+)?chamado\b/.test(f)) {
    return null;
  }

  const named = matchPortalInText(raw, portals);
  const corpDataRe = /\b(?:portal|portais|sistema\s+corporativo|clientes?|contratos?|faturas?|faturamento|boletos?|suprimentos?|toner|cartucho|consumiveis?|despesas?|reembolsos?|projetos?|arquivos?|pastas?|chamados?|tickets?|protocolos?|incidentes?|unidades?|cnpj)\b/;
  if (named) {
    const pathM = raw.match(/(?:^|\s)(\/[A-Za-z0-9_\-./%]+)/);
    return { portal: named, path: pathM ? pathM[1] : '' };
  }
  if (corpDataRe.test(f)) {
    // Prefere portal de chamados se existir, senao o primeiro ativo
    const sup = portals.find((p) => p.kind === 'support_portal' || /#\/(?:user\/login|app\/requests)/i.test(p.url));
    return { portal: sup || portals[0], path: '' };
  }
  return null;
}

export function formatPortalListReply(portals: PersistentPortalRow[]): string {
  if (!portals.length) {
    return 'Nenhum portal corporativo ativo cadastrado neste dispositivo no momento. Cadastre em Configuracoes > Portais / Credenciais no painel web; a conexao fica salva no servidor e disponivel em todas as sessoes (Chat e WhatsApp).';
  }
  const lines = [`*Portais autorizados e persistentes (${portals.length})*`];
  for (const p of portals) {
    lines.push(`\u2022 *${p.name}* (${p.slug || p.kind}) \u2014 ${p.url}` + (p.username ? ` \u2014 login: ${p.username}` : '') + (p.has_password ? ' \u2014 senha protegida no servidor' : ' \u2014 sem senha cadastrada'));
  }
  lines.push('');
  lines.push('Disponiveis automaticamente no Chat e no WhatsApp em todas as sessoes. Comandos: `acessar portal <nome>`, `testar portal <nome>`, `listar arquivos <nome>`.');
  return lines.join('\n');
}

function logPortalAccess(deviceId: string, portalId: string, action: string, ok: boolean, statusCode: number, error: string, clientId: string) {
  try {
    db.from('portal_access_logs').insert({
      device_id: deviceId,
      portal_id: portalId || null,
      action,
      ok,
      status_code: statusCode || 0,
      error: String(error || '').slice(0, 300),
      client_id: clientId || 'whatsapp',
    }).then(() => {}, () => {});
  } catch (_) { /* auditoria nunca derruba requisicao */ }
}

function briefJson(data: any, maxLen = 1400): string {
  const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 3) + '...' : s);
  if (data === null || data === undefined) return '';
  if (Array.isArray(data)) {
    const arr = data.slice(0, 12).map((x) => {
      if (x && typeof x === 'object') {
        const keep: Record<string, any> = {};
        ['ticketId', 'ticketNumber', 'ticketProtocol', 'status', 'modelOrService', 'problem', 'openedByUser', 'openingDate', 'closeDate', 'name', 'fantasyName', 'cnpj', 'id', 'description', 'code', 'author', 'createDate', 'message', 'contractId', 'contractName'].forEach((k) => {
          if (x[k] !== undefined && x[k] !== null && x[k] !== '') {
            keep[k] = (k === 'message' || k === 'problem' || k === 'description') ? clip(String(x[k]), 180) : x[k];
          }
        });
        return Object.keys(keep).length ? keep : x;
      }
      return x;
    });
    let out = JSON.stringify(arr);
    if (data.length > 12) out += ` ...(+${data.length - 12} itens)`;
    return clip(out, maxLen);
  }
  return clip(typeof data === 'string' ? data : JSON.stringify(data), maxLen);
}

export async function fetchPortalLiveContext(
  deviceId: string,
  portal: PersistentPortalRow,
  opts: { query?: string; path?: string; groupCompanyId?: string | number; clientId?: string } = {},
): Promise<{ ok: boolean; text: string; statusCode: number; error: string }> {
  const secret = Deno.env.get('PORTAL_CREDENTIALS_KEY') || '';
  if (!secret) {
    return {
      ok: false,
      statusCode: 500,
      error: 'PORTAL_CREDENTIALS_KEY nao configurado no servidor',
      text: `Portal ${portal.name}: integracao indisponivel no servidor (PORTAL_CREDENTIALS_KEY ausente). Informe o usuario claramente sem inventar dados.`,
    };
  }
  let password = '';
  try {
    password = portal.password_ciphertext
      ? await decryptPortalPassword(secret, portal.password_ciphertext, portal.password_iv || '')
      : '';
  } catch (e: any) {
    const err = `Falha ao descriptografar credencial: ${String(e?.message || e).slice(0, 140)}`;
    logPortalAccess(deviceId, portal.id, 'browse', false, 500, err, opts.clientId || 'whatsapp');
    return {
      ok: false,
      statusCode: 500,
      error: err,
      text: `Portal ${portal.name}: credencial protegida nao pode ser aberta (${err}). Informe o usuario claramente para revisar a configuracao em Configuracoes > Portais.`,
    };
  }

  const cfg: PortalConfig = {
    id: portal.id,
    name: portal.name,
    slug: portal.slug,
    url: portal.url,
    username: portal.username,
    allow_self_signed: portal.allow_self_signed,
    kind: portal.kind,
  };

  try {
    const res: any = await portalBrowse(cfg, password, opts.path || '', opts.groupCompanyId);
    logPortalAccess(deviceId, portal.id, opts.path ? 'browse' : 'auto', !!res?.ok, Number(res?.status || 0), String(res?.error || ''), opts.clientId || 'whatsapp');
    if (!res?.ok) {
      const err = cleanStr(res?.error || 'falha ao autenticar no portal', 200);
      return {
        ok: false,
        statusCode: Number(res?.status || 0),
        error: err,
        text: `Portal ${portal.name} (${portal.url}): conexao indisponivel ou expirada (${err}). Informe o usuario claramente e solicite apenas a intervencao necessaria; nao invente dados nem peca senha.`,
      };
    }

    const lines: string[] = [];
    lines.push(`### Portal autorizado (persistente): ${portal.name} (${portal.slug || portal.kind})`);
    lines.push(`- URL: ${portal.url}`);
    lines.push(`- Login: ${portal.username || '(nao informado)'} - senha protegida no servidor (nunca exibida)`);
    lines.push(`- Status: autenticado (HTTP ${res.status || 200})`);

    if (res.kind === 'support_portal') {
      const u = res.user || {};
      lines.push(`- Usuario autenticado: ${u.name || u.email || 'usuario'}${u.email ? ` <${u.email}>` : ''}`);
      lines.push(`- Empresa do grupo: ${res.group_company_name || '-'} (id ${res.group_company_id || '-'})`);
      if (Array.isArray(res.group_companies) && res.group_companies.length) {
        lines.push(`- Empresas do grupo: ${res.group_companies.map((g: any) => `${g.fantasyName || g.companyName} (id ${g.id})`).join('; ')}`);
      }
      if (Array.isArray(res.projects) && res.projects.length) {
        lines.push(`- Projetos (${res.projects.length}): ${res.projects.slice(0, 12).map((p: any) => `${p.description} (id ${p.id})`).join('; ')}`);
      }
      if (Array.isArray(res.clients)) {
        lines.push(`- Clientes (${res.clients_total || res.clients.length}): ${res.clients.length ? res.clients.slice(0, 15).map((c: any) => `${c.name}${c.cnpj ? ` [${c.cnpj}]` : ''}`).join('; ') : 'nenhum'}`);
      }
      if (Array.isArray(res.policies) && res.policies.length) {
        lines.push(`- Permissoes: ${res.policies.slice(0, 30).join(', ')}`);
      }
      if (Array.isArray(res.functions) && res.functions.length) {
        lines.push(`- Funcoes disponiveis (${res.functions.length}): ${res.functions.slice(0, 12).map((f: any) => `${f.name} -> ${f.path}`).join('; ')}`);
      }
      if (Array.isArray(res.api_endpoints) && res.api_endpoints.length) {
        lines.push(`- API disponivel (${res.api_endpoints.length}): ${res.api_endpoints.slice(0, 15).map((e: any) => `${e.method} ${e.path}`).join('; ')}`);
      }

      // Consultas automaticas adicionais baseadas na pergunta
      const qFold = foldStr(opts.query || '');
      const gc = opts.groupCompanyId || res.group_company_id;
      const projects = Array.isArray(res.projects) ? res.projects : [];
      const projId = projects.length ? projects[0].id : null;
      if (gc && projId) {
        if (/\b(?:clientes?|unidades?|lojas?|cnpj)\b/.test(qFold)) {
          const cr = await portalExec(cfg, password, {
            method: 'GET',
            path: '/client/byProject',
            query: { groupCompanyId: gc, projectId: projId },
            groupCompanyId: gc,
          }).catch(() => null);
          if (cr && cr.ok) lines.push(`- Clientes do projeto (consulta ao vivo): ${briefJson(cr.data, 1600)}`);
          else if (cr) lines.push(`- Clientes do projeto: falha (${cleanStr(cr.error || 'erro', 120)})`);
        }
        if (/\b(?:chamados?|tickets?|protocolos?|fila|pendentes?)\b/.test(qFold)) {
          const tr = await portalExec(cfg, password, {
            method: 'GET',
            path: `/ticket/my/queue/${gc}/${projId}`,
            groupCompanyId: gc,
          }).catch(() => null);
          if (tr && tr.ok) lines.push(`- Fila de chamados do projeto (consulta ao vivo): ${briefJson(tr.data, 1800)}`);
          else if (tr) lines.push(`- Fila de chamados do projeto: falha (${cleanStr(tr.error || 'erro', 120)})`);
        }
      }
    } else if (res.kind === 'nextcloud') {
      lines.push(`- Usuario: ${res.user?.displayname || res.user?.id || portal.username || '-'}`);
      lines.push(`- Pasta atual: ${res.path || '/'}`);
      const entries = Array.isArray(res.entries) ? res.entries : [];
      lines.push(`- Itens (${res.total || entries.length}): ${entries.length ? entries.slice(0, 25).map((e: any) => `${e.is_dir ? '[Pasta]' : '[Arquivo]'} ${e.name}`).join('; ') : 'pasta vazia'}`);
    } else {
      lines.push(`- Autenticado: ${res.authenticated === false ? 'nao autenticado' : 'sim'}`);
      if (res.title) lines.push(`- Titulo: ${res.title}`);
      if (res.snippet) lines.push(`- Trecho: ${cleanStr(res.snippet, 800)}`);
      if (Array.isArray(res.elements) && res.elements.length) {
        lines.push(`- Elementos (${res.elements.length}): ${res.elements.slice(0, 15).map((e: any) => `${e.kind || 'item'}: ${cleanStr(e.name || e.text || e.label || e.href || '', 60)}`).join('; ')}`);
      }
      if (Array.isArray(res.links) && res.links.length) {
        lines.push(`- Links (${res.links.length}): ${res.links.slice(0, 15).map((l: any) => `${cleanStr(l.text || '', 60)} -> ${cleanStr(l.href || l.path || '', 80)}`).join('; ')}`);
      }
    }

    return { ok: true, statusCode: Number(res.status || 200), error: '', text: lines.join('\n').slice(0, 4200) };
  } catch (e: any) {
    const err = cleanStr(e?.message || e, 180);
    logPortalAccess(deviceId, portal.id, 'auto', false, 0, err, opts.clientId || 'whatsapp');
    return {
      ok: false,
      statusCode: 0,
      error: err,
      text: `Portal ${portal.name} (${portal.url}): falha de conexao (${err}). Informe o usuario claramente e solicite apenas a intervencao necessaria; nao invente dados.`,
    };
  }
}
