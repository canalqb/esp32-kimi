// Paridade de funcoes do Chat Web para o WhatsApp (100% nuvem/Supabase):
// - Servidores MCP: listar, ver ferramentas e executar ferramentas (/mcp, /<servidor> <ferramenta> {json})
// - Portais autenticados: listar, acessar, testar e listar arquivos (Nextcloud/Portal de Chamados/generico)
// - Biblioteca do Google Drive: listar e filtrar arquivos (/biblioteca [termo])
// - Projetos do Google Drive: listar projetos (/projetos)
// - Modelos de IA: listar modelos operacionais e modelo ativo (/modelos)
// - Deteccao de impressora (Zebra/Xerox/Lexmark + serie) para oferecer abertura de chamado

import { db } from './util.ts';
import { driveFetch, ensureSubfolder } from './drive.ts';
import { executeTool, listMcpServers, loadMcpConfig } from './mcp.ts';
import {
  decryptPortalPassword,
  nextcloudDavList,
  portalBrowse,
  portalTest,
  type PortalConfig,
} from './portal.ts';
import { classifyPrinterSerial, extractPrinterSerialCandidate } from './ticket_monitor.ts';

export interface WaParityCommand {
  action:
    | 'mcp_list'
    | 'mcp_exec'
    | 'portal_list'
    | 'portal_browse'
    | 'portal_files'
    | 'portal_test'
    | 'library_list'
    | 'projects_list'
    | 'models_list'
    | 'printer_offer'
    | 'local_only';
  target?: string;
  tool?: string;
  argsRaw?: string;
  query?: string;
  brand?: string;
  serial?: string;
  unit?: string;
  raw: string;
}

function foldPt(s: string): string {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function parseWhatsAppParityCommand(text: string): WaParityCommand | null {
  const raw = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!raw || raw.length > 1800) return null;
  const fold = foldPt(raw).replace(/\s+/g, ' ').trim();

  // 1) MCP: listar
  if (/^(?:\/mcps?|listar\s+mcps?|meus\s+mcps?|servidores\s+mcp)\s*$/i.test(fold)) {
    return { action: 'mcp_list', raw };
  }

  // 2) Biblioteca do Google Drive
  const libM = raw.match(/^\s*(?:\/biblioteca|listar\s+biblioteca|meus\s+arquivos(?:\s+da\s+biblioteca)?)(?:\s+([\s\S]+))?$/i);
  if (libM) {
    return { action: 'library_list', query: String(libM[1] || '').trim(), raw };
  }

  // 3) Projetos do Google Drive
  if (/^(?:\/projetos|listar\s+projetos|meus\s+projetos)\s*$/i.test(fold)) {
    return { action: 'projects_list', raw };
  }

  // 4) Modelos de IA
  if (/^(?:\/modelos|listar\s+modelos|modelos\s+disponiveis|modelo\s+atual|qual\s+(?:e\s+)?(?:o\s+)?modelo)\s*\??$/i.test(fold)) {
    return { action: 'models_list', raw };
  }

  // 5) Portais: listar, testar, listar arquivos, acessar
  if (/^(?:\/portais|listar\s+portais|meus\s+portais)\s*$/i.test(fold)) {
    return { action: 'portal_list', raw };
  }
  const pTestM = raw.match(/^\s*testar\s+portal\s+(.{2,80})$/i);
  if (pTestM) return { action: 'portal_test', target: pTestM[1].trim(), raw };

  const pFilesM = raw.match(/^\s*listar\s+arquivos(?:\s+do\s+portal|\s+no\s+portal|\s+portal)?\s+(.{2,80})$/i);
  if (pFilesM) return { action: 'portal_files', target: pFilesM[1].trim(), raw };

  const pBrowseM = raw.match(/^\s*(?:\/portal|acessar(?:\s+o)?\s+portal|acessar|navegar(?:\s+no)?\s+portal)\s+([A-Za-z0-9._\-\s]{2,80})$/i);
  if (pBrowseM) {
    const tgt = pBrowseM[1].trim();
    // Evita capturar frases genericas como "acessar o site google" quando nao parece nome de portal
    if (tgt && tgt.split(/\s+/).length <= 5) {
      return { action: 'portal_browse', target: tgt, raw };
    }
  }

  // 6) MCP: executar "/<serverId>" ou "/<serverId> <toolName> [json]"
  const slashM = raw.match(/^\s*\/([a-z0-9_-]{2,32})(?:\s+([a-zA-Z0-9_.:-]{2,80})(?:\s+([\s\S]+))?)?\s*$/i);
  if (slashM) {
    const cmdName = slashM[1].toLowerCase();
    const reserved = new Set(['ajuda', 'help', 'chamado', 'chamados', 'acompanhar', 'biblioteca', 'projetos', 'modelos', 'portais', 'portal', 'mcp', 'mcps', 'manual']);
    if (!reserved.has(cmdName)) {
      return {
        action: 'mcp_exec',
        target: cmdName,
        tool: slashM[2] ? slashM[2].trim() : '',
        argsRaw: slashM[3] ? slashM[3].trim() : '',
        raw,
      };
    }
  }

  // 7) Deteccao de impressora Zebra/Xerox/Lexmark + serie (tambem reconhece automaticamente pelo prefixo/tamanho da serie)
  if (!/\?\s*$/.test(raw) && !/^(?:qual|quais|como|onde|quando|quem|por que|porque|o que|me |explique|fale)\b/.test(fold)) {
    let brand = '';
    if (/\bzebra\b/.test(fold)) brand = 'Zebra';
    else if (/\bxerox\b/.test(fold)) brand = 'Xerox';
    else if (/\blexmark\b/.test(fold)) brand = 'Lexmark';
    const unitM = raw.match(/\b(BR[A-Z]{2}\d{2,4})\b/i);
    const unit = unitM ? unitM[1].toUpperCase() : '';
    let serial = (raw.match(/\bs[e\u00e9]ries?\s*[:#-]?\s*([A-Za-z0-9._-]{3,40})/i)?.[1] || '').trim().toUpperCase();
    if (!serial) serial = extractPrinterSerialCandidate(raw);
    if (serial && unit && serial.toUpperCase() === unit) serial = '';
    const serInfo = serial ? classifyPrinterSerial(serial) : null;
    if (serInfo && serInfo.matchedRule) {
      brand = serInfo.label || serInfo.brand;
      return { action: 'printer_offer', brand, serial: serInfo.serial, unit, raw };
    }
    if (brand && serial) {
      return { action: 'printer_offer', brand, serial, unit, raw };
    }
  }

  // 8) Funcoes estritamente locais do navegador/PC (aviso honesto)
  if (/^(?:escanear\s+(?:rede|wifi|wi-fi|bluetooth)|varredura\s+de\s+rede|parear\s+bluetooth|abrir\s+edge\s+player)\b/i.test(fold)) {
    return { action: 'local_only', raw };
  }

  return null;
}

async function resolvePortalByQuery(deviceId: string, target: string) {
  const q = foldPt(target).replace(/[^a-z0-9]+/g, ' ').trim();
  const { data } = await db
    .from('portal_credentials')
    .select('*')
    .eq('device_id', deviceId)
    .eq('is_active', true)
    .order('name');
  const rows = data || [];
  return (
    rows.find((r: any) => foldPt(r.slug) === q || foldPt(r.name) === q) ||
    rows.find((r: any) => foldPt(r.slug).includes(q) || foldPt(r.name).includes(q)) ||
    null
  );
}

function portalConfigFromRow(row: any): PortalConfig {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    url: row.url,
    kind: row.kind,
    username: row.username || '',
    extra: row.extra || {},
  };
}

export async function runWhatsAppParityCommand(
  ctx: {
    device: any;
    ownerEmail: string;
    ownerDrv: any;
    clientId: string;
    replyModel: string;
  },
  cmd: WaParityCommand,
): Promise<{ handled: boolean; reply: string }> {
  const deviceId = String(ctx.device?.id || '');
  const cid = String(ctx.ownerDrv?.client_id || ctx.clientId || 'default');

  if (cmd.action === 'printer_offer') {
    const serInfo = cmd.serial ? classifyPrinterSerial(cmd.serial) : null;
    if (serInfo && serInfo.matchedRule && !serInfo.valid) {
      return {
        handled: true,
        reply: `${serInfo.error}\nConfira a etiqueta do equipamento e envie o n\u00famero de s\u00e9rie completo para abrir o chamado.`,
      };
    }
    const label = (serInfo && serInfo.matchedRule && serInfo.label) ? serInfo.label : (cmd.brand || '');
    const parts = [
      label ? `impressora *${label}*` : '',
      cmd.serial ? `s\u00e9rie *${cmd.serial}*` : '',
      cmd.unit ? `unidade *${cmd.unit}*` : '',
    ].filter(Boolean);
    return {
      handled: true,
      reply: `Identifiquei ${parts.join(' \u00b7 ')}.\nDeseja abrir um chamado?\n\nResponda *Sim* para registrar e gerar o script (ou *N\u00e3o* para cancelar).`,
    };
  }

  if (cmd.action === 'local_only') {
    return {
      handled: true,
      reply: 'Essa a\u00e7\u00e3o depende do navegador ou da rede local do seu computador (Wi-Fi/LAN/Bluetooth/Edge Player). Acesse o painel em https://esp32.canalqb.com.br/ para execut\u00e1-la.',
    };
  }

  if (cmd.action === 'models_list') {
    const active = ctx.replyModel || ctx.device?.default_model || 'gemini-2.5-flash';
    return {
      handled: true,
      reply: `*Modelo de IA ativo no WhatsApp:* \`${active}\`\n\nPara trocar o modelo padr\u00e3o do WhatsApp, ajuste em Configura\u00e7\u00f5es > WhatsApp no painel web.`,
    };
  }

  if (cmd.action === 'mcp_list') {
    const loaded = await loadMcpConfig(deviceId, cid);
    const servers = listMcpServers(loaded.config, { includeSchema: false });
    if (!servers.length) {
      return {
        handled: true,
        reply: 'Nenhum servidor MCP cadastrado nesta conta.\nCadastre em Configura\u00e7\u00f5es > MCP no painel web.',
      };
    }
    const lines = [`*Servidores MCP (${servers.length}):*`];
    servers.forEach((s: any, i: number) => {
      const st = s.ativo === false ? 'pausado' : (s.status || 'configurado');
      lines.push(`${i + 1}. *${s.nome || s.id}* (\`/${s.id}\`) — ${st} · ${s.tool_count || 0} ferramenta(s)`);
    });
    lines.push('');
    lines.push('Envie `/<id>` para ver as ferramentas ou `/<id> <ferramenta> {"param":"valor"}` para executar.');
    return { handled: true, reply: lines.join('\n') };
  }

  if (cmd.action === 'mcp_exec') {
    const loaded = await loadMcpConfig(deviceId, cid);
    const srvId = String(cmd.target || '').toLowerCase();
    const server = loaded.config?.servers?.[srvId]
      || Object.values(loaded.config?.servers || {}).find((s: any) => foldPt(s.id) === srvId || foldPt(s.nome) === srvId);
    if (!server) {
      return { handled: false, reply: '' };
    }
    const tools = Array.isArray(server.tools) ? server.tools.filter((t: any) => t && t.habilitada !== false) : [];
    if (!cmd.tool) {
      const lines = [`*MCP ${server.nome || server.id}* (\`/${server.id}\`) — ${tools.length} ferramenta(s) ativa(s):`];
      tools.slice(0, 20).forEach((t: any, i: number) => {
        lines.push(`${i + 1}. \`${t.nome}\`${t.descricao ? ' — ' + String(t.descricao).slice(0, 90) : ''}`);
      });
      if (tools.length > 20) lines.push(`... e mais ${tools.length - 20} ferramenta(s).`);
      lines.push('');
      lines.push(`Para executar: \`/${server.id} <ferramenta> {"chave":"valor"}\``);
      return { handled: true, reply: lines.join('\n') };
    }
    let argsObj: Record<string, unknown> = {};
    if (cmd.argsRaw) {
      try {
        const parsed = JSON.parse(cmd.argsRaw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) argsObj = parsed;
        else argsObj = { input: cmd.argsRaw };
      } catch (_) {
        argsObj = { query: cmd.argsRaw, input: cmd.argsRaw };
      }
    }
    const res = await executeTool({
      deviceId,
      cid,
      server,
      toolName: cmd.tool,
      args: argsObj,
      drv: loaded.drv,
      folderId: loaded.folderId,
      config: loaded.config,
    });
    if (!res.ok) {
      return {
        handled: true,
        reply: `Falha ao executar \`/${server.id} ${cmd.tool}\`: ${String(res.error || 'erro desconhecido').slice(0, 300)}`,
      };
    }
    const txt = String(res.text || JSON.stringify(res.data || {}, null, 2)).slice(0, 3200);
    return {
      handled: true,
      reply: `*Resultado \`/${server.id} ${cmd.tool}\`:*\n${txt || '(sem sa\u00edda textual)'}`,
    };
  }

  if (cmd.action === 'portal_list') {
    const { data } = await db
      .from('portal_credentials')
      .select('name,slug,url,kind,is_active')
      .eq('device_id', deviceId)
      .order('name');
    const rows = data || [];
    if (!rows.length) {
      return { handled: true, reply: 'Nenhum portal cadastrado em Configura\u00e7\u00f5es > Portais.' };
    }
    const lines = [`*Portais cadastrados (${rows.length}):*`];
    rows.forEach((p: any, i: number) => {
      lines.push(`${i + 1}. *${p.name}* (\`${p.slug}\`) — ${p.is_active === false ? 'inativo' : 'ativo'} · ${p.url}`);
    });
    lines.push('');
    lines.push('Comandos: `acessar portal <nome>`, `testar portal <nome>`, `listar arquivos <nome>`.');
    return { handled: true, reply: lines.join('\n') };
  }

  if (cmd.action === 'portal_browse' || cmd.action === 'portal_files' || cmd.action === 'portal_test') {
    const row = await resolvePortalByQuery(deviceId, String(cmd.target || ''));
    if (!row) {
      if (cmd.action === 'portal_browse' && !/^\/portal\b|^acessar\s+(?:o\s+)?portal\b/i.test(cmd.raw)) {
        return { handled: false, reply: '' };
      }
      return { handled: true, reply: `Portal "${cmd.target}" n\u00e3o encontrado. Envie \`listar portais\` para ver os cadastrados.` };
    }
    const pKey = Deno.env.get('PORTAL_CREDENTIALS_KEY') || '';
    if (!pKey) return { handled: true, reply: 'Chave de portais n\u00e3o configurada no servidor.' };
    let pwd = '';
    try {
      pwd = row.password_ciphertext
        ? await decryptPortalPassword(pKey, row.password_ciphertext, row.password_iv || '')
        : '';
    } catch (_) {
      return { handled: true, reply: 'Falha ao descriptografar a credencial do portal.' };
    }
    const cfg = portalConfigFromRow(row);
    if (cmd.action === 'portal_test') {
      const r: any = await portalTest(cfg, pwd);
      return {
        handled: true,
        reply: r.ok
          ? `*Portal ${row.name}:* conex\u00e3o OK (HTTP ${r.status || 200}). ${r.snippet || ''}`.trim()
          : `*Portal ${row.name}:* falha (${r.error || 'erro de conex\u00e3o'}).`,
      };
    }
    if (cmd.action === 'portal_files') {
      const r: any = await nextcloudDavList(cfg, pwd, '');
      if (!r.ok) return { handled: true, reply: `*Portal ${row.name}:* ${r.error || 'n\u00e3o foi poss\u00edvel listar arquivos'}.` };
      const files = Array.isArray(r.files) ? r.files : [];
      if (!files.length) return { handled: true, reply: `*Portal ${row.name}:* nenhum arquivo encontrado.` };
      const lines = [`*Arquivos em ${row.name} (${files.length}):*`];
      files.slice(0, 20).forEach((f: any, i: number) => {
        lines.push(`${i + 1}. ${f.isDir ? '[Pasta] ' : ''}${f.name || f.path}`);
      });
      return { handled: true, reply: lines.join('\n') };
    }
    const r: any = await portalBrowse(cfg, pwd, '');
    if (!r.ok) return { handled: true, reply: `*Portal ${row.name}:* ${r.error || 'falha ao acessar'}.` };
    const lines = [`*Portal ${row.name}* — conectado!`];
    if (r.snippet) lines.push(String(r.snippet).slice(0, 600));
    if (Array.isArray(r.functions) && r.functions.length) {
      lines.push('');
      lines.push('*Fun\u00e7\u00f5es dispon\u00edveis:* ' + r.functions.slice(0, 10).map((f: any) => f.name).join(', '));
    }
    return { handled: true, reply: lines.join('\n') };
  }

  if (cmd.action === 'library_list' || cmd.action === 'projects_list') {
    if (!ctx.ownerDrv || !ctx.ownerDrv.access_token || !ctx.ownerDrv.folder_id) {
      return { handled: true, reply: 'Google Drive n\u00e3o conectado nesta conta. Conecte em Configura\u00e7\u00f5es > Google Drive.' };
    }
    const subName = cmd.action === 'library_list' ? 'biblioteca' : 'projetos';
    const subId = await ensureSubfolder(ctx.ownerDrv, String(ctx.ownerDrv.folder_id), subName);
    const filterQ = String(cmd.query || '').replace(/['\\]/g, '').trim();
    const mimeClause = cmd.action === 'projects_list' ? " and mimeType = 'application/vnd.google-apps.folder'" : '';
    const nameClause = filterQ ? ` and name contains '${filterQ}'` : '';
    const q = `'${subId}' in parents and trashed = false${mimeClause}${nameClause}`;
    const url = 'https://www.googleapis.com/drive/v3/files?fields=files(id,name,mimeType,modifiedTime,webViewLink)&orderBy=modifiedTime desc&pageSize=15&q=' + encodeURIComponent(q);
    const res = await driveFetch(ctx.ownerDrv, url, { method: 'GET' });
    if (!res.ok) return { handled: true, reply: `Falha ao consultar ${subName} no Google Drive (HTTP ${res.status}).` };
    const data = await res.json();
    const files = Array.isArray(data?.files) ? data.files : [];
    if (!files.length) {
      return {
        handled: true,
        reply: filterQ
          ? `Nenhum item encontrado em *${subName}* para "${filterQ}".`
          : `Nenhum item encontrado em *${subName}* no Google Drive.`,
      };
    }
    const title = cmd.action === 'library_list' ? 'Biblioteca (Google Drive)' : 'Projetos (Google Drive)';
    const lines = [`*${title} (${files.length}):*`];
    files.forEach((f: any, i: number) => {
      const link = f.webViewLink ? ` — ${f.webViewLink}` : '';
      lines.push(`${i + 1}. *${f.name}*${link}`);
    });
    return { handled: true, reply: lines.join('\n') };
  }

  return { handled: false, reply: '' };
}
