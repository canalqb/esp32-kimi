// mcp: gerenciamento multiusuario de servidores MCP (Model Context Protocol).
// - Configuracao e segredos ficam no Google Drive pessoal do usuario:
//   CanalQb_AI/config/config_mcp.json (segredos cifrados com AES-256-GCM).
// - GET /oauth/callback: retorno OAuth (state cifrado + pending nonce no Drive).
// - POST autenticado por dispositivo (Authorization: Bearer <token>):
//   list, save_server, connect/reconnect/discover, oauth_start, toggle_server,
//   delete_server, set_tool/toggle_tool, execute, audit, oauth_callback.
// - Deploy com --no-verify-jwt: o callback OAuth nao envia JWT do Supabase;
//   as acoes POST sao autenticadas por authDevice e o callback por state cifrado.

import { authDevice, cors, json, log } from '../_shared/util.ts';
import { cleanClientId } from '../_shared/drive.ts';
import { getCatalogFacets, searchCatalog } from '../_shared/mcp_catalog.ts';
import {
  buildMcpToolResultForModel,
  dedupeServers,
  deleteServer,
  executeTool,
  finishOAuth,
  listMcpServers,
  loadMcpConfig,
  logMcp,
  McpError,
  MCP_DRIVE_PATH,
  mcpRedirectUrl,
  oauthResultHtml,
  oauthReturnTarget,
  saveServer,
  setTool,
  startOAuth,
  toggleServer,
} from '../_shared/mcp.ts';

function isCallbackRequest(req: Request, u: URL): boolean {
  if (req.method !== 'GET') return false;
  if (u.pathname.toLowerCase().endsWith('/oauth/callback')) return true;
  return String(u.searchParams.get('action') || '').toLowerCase() === 'oauth_callback';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const u = new URL(req.url);

  // Documento de metadados do cliente OAuth (CIMD): permite usar o callback
  // HTTPS do ESP32 sem registro dinamico, em provedores que anunciam
  // client_id_metadata_document_supported (ex.: Base44).
  if (
    req.method === 'GET' &&
    (u.pathname.toLowerCase().endsWith('/client-metadata.json') ||
      String(u.searchParams.get('action') || '').toLowerCase() === 'client_metadata')
  ) {
    const pubBase = (Deno.env.get('SUPABASE_URL') || u.origin).replace(/^http:/i, 'https:').replace(/\/+$/, '');
    const selfUrl = `${pubBase}/functions/v1${u.pathname}`;
    return new Response(JSON.stringify({
      client_id: selfUrl,
      client_name: 'CanalQb Agent',
      client_uri: 'https://esp32.canalqb.com.br/',
      redirect_uris: [
        'https://esp32.canalqb.com.br/mcp/oauth/callback',
        'http://127.0.0.1:8787/oauth/callback',
      ],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    }), {
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
    });
  }

  // Retorno do provedor OAuth (sem JWT do Supabase): valida state cifrado + nonce no Drive.
  // Padrao: 302 para return_url sanitizado (ou https://esp32.canalqb.com.br/) com
  // mcp_oauth=ok|error&mcp_server=...&mcp_error=...; evita HTML bloqueado por CSP sandbox.
  if (isCallbackRequest(req, u)) {
    const fmt = String(u.searchParams.get('format') || '').toLowerCase();
    const noRedirect = String(u.searchParams.get('redirect') || '').toLowerCase() === '0';
    const wantsHtml = fmt === 'html' || noRedirect;
    try {
      const res = await finishOAuth(u.searchParams);
      if (fmt === 'json') return json(res, res.ok ? 200 : 400);
      if (wantsHtml) return oauthResultHtml(res);
      return new Response(null, {
        status: 302,
        headers: {
          Location: oauthReturnTarget(res),
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
        },
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const res = { ok: false, error: msg.slice(0, 300), server_id: '', return_url: '' };
      if (fmt === 'json') return json(res, 500);
      if (wantsHtml) return oauthResultHtml(res);
      return new Response(null, {
        status: 302,
        headers: {
          Location: oauthReturnTarget(res),
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
        },
      });
    }
  }

  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = auth.device.id;

  if (req.method === 'GET') {
    try {
      const cid = cleanClientId(u.searchParams.get('client_id') || req.headers.get('x-client-id'));
      const loaded = await loadMcpConfig(deviceId, cid);
      if (!loaded.ok) return json({ ok: false, error: loaded.error }, 403);
      const inc = String(u.searchParams.get('include_schema') || '').toLowerCase();
      const includeSchema = inc === '1' || inc === 'true' || inc === 'yes';
      return json({
        ok: true,
        owner_email: loaded.config.owner_email,
        drive_path: MCP_DRIVE_PATH,
        restored_from_drive: loaded.restored,
        oauth_redirect_url_default: mcpRedirectUrl(),
        servers: listMcpServers(loaded.config, { includeSchema }),
        audit: [...(loaded.config.audit || [])].slice(-15).reverse(),
        has_key: true,
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return json({ ok: false, error: msg.slice(0, 300) }, 500);
    }
  }

  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  const cid = cleanClientId(body.client_id || req.headers.get('x-client-id'));
  const action = String(body.action || 'list').trim().toLowerCase();

  try {
    if (action === 'list' || action === 'get' || action === 'audit') {
      const loaded = await loadMcpConfig(deviceId, cid);
      if (!loaded.ok) return json({ ok: false, error: loaded.error }, 403);
      const audit = [...(loaded.config.audit || [])].slice(-15).reverse();
      const includeSchema = body.include_schema === true || body.include_schema === '1' || body.include_schema === 'true';
      return json({
        ok: true,
        owner_email: loaded.config.owner_email,
        drive_path: MCP_DRIVE_PATH,
        restored_from_drive: loaded.restored,
        oauth_redirect_url_default: mcpRedirectUrl(),
        servers: listMcpServers(loaded.config, { includeSchema }),
        audit,
        has_key: true,
        message: loaded.restored
          ? 'Configuracao MCP carregada do seu Google Drive.'
          : 'Nenhuma configuracao MCP no Drive ainda. Conecte um servidor para comecar.',
      });
    }

    if (action === 'save_server') {
      const res = await saveServer(deviceId, cid, body);
      await logMcp(deviceId, 'info', 'mcp servidor salvo', {
        server_id: res.server?.id,
        status: res.status,
        url_host: (() => {
          try { return new URL(res.server?.url || '').hostname; } catch (_) { return ''; }
        })(),
        tools: res.tools_count ?? res.server?.tool_count ?? 0,
        drive_saved: res.drive_saved,
      });
      return json(res);
    }

    if (action === 'connect' || action === 'reconnect' || action === 'discover' || action === 'oauth_start') {
      const id = String(body.id || body.server_id || body.server || '').trim();
      if (!id) return json({ ok: false, error: 'id do servidor obrigatorio' }, 400);
      const res = await startOAuth(deviceId, cid, id, body.return_url);
      await logMcp(deviceId, 'info', 'mcp conexao', {
        server_id: id,
        action,
        status: res.status,
        tools: res.tools_count ?? 0,
      });
      return json(res);
    }

    if (action === 'toggle_server') {
      const id = String(body.id || body.server_id || '').trim();
      if (!id) return json({ ok: false, error: 'id do servidor obrigatorio' }, 400);
      const ativo = body.ativo !== undefined ? !!body.ativo : (body.active !== undefined ? !!body.active : true);
      const res = await toggleServer(deviceId, cid, id, ativo);
      await logMcp(deviceId, 'info', 'mcp servidor atualizado', { server_id: id, ativo });
      return json(res);
    }

    if (action === 'delete_server') {
      const id = String(body.id || body.server_id || '').trim();
      if (!id) return json({ ok: false, error: 'id do servidor obrigatorio' }, 400);
      const res = await deleteServer(deviceId, cid, id);
      await logMcp(deviceId, 'info', 'mcp servidor removido', { server_id: id });
      return json(res);
    }

    if (action === 'dedupe_servers' || action === 'dedupe' || action === 'cleanup_duplicates') {
      const res = await dedupeServers(deviceId, cid);
      if (res.merged.length) {
        await logMcp(deviceId, 'info', 'mcp servidores duplicados removidos', {
          merged: res.merged.map((m) => `${m.from}->${m.to}`),
          removed: res.removed,
        });
      }
      return json(res);
    }

    if (action === 'set_tool' || action === 'toggle_tool') {
      const id = String(body.id || body.server_id || '').trim();
      const tool = String(body.tool || body.tool_name || body.name || '').trim();
      if (!id || !tool) return json({ ok: false, error: 'id e tool obrigatorios' }, 400);
      const patch: { habilitada?: boolean; exigeAprovacao?: boolean } = {};
      if (body.habilitada !== undefined) patch.habilitada = !!body.habilitada;
      if (body.enabled !== undefined && patch.habilitada === undefined) patch.habilitada = !!body.enabled;
      if (body.exigeAprovacao !== undefined) patch.exigeAprovacao = !!body.exigeAprovacao;
      if (body.require_approval !== undefined && patch.exigeAprovacao === undefined) patch.exigeAprovacao = !!body.require_approval;
      if (patch.habilitada === undefined && patch.exigeAprovacao === undefined) {
        return json({ ok: false, error: 'informe habilitada e/ou exigeAprovacao' }, 400);
      }
      const res = await setTool(deviceId, cid, id, tool, patch);
      await logMcp(deviceId, 'info', 'mcp ferramenta atualizada', { server_id: id, tool, ...patch });
      return json(res);
    }

    if (action === 'execute') {
      const id = String(body.id || body.server_id || '').trim();
      const tool = String(body.tool || body.tool_name || body.name || '').trim();
      if (!id || !tool) return json({ ok: false, error: 'id e tool obrigatorios' }, 400);
      let args: Record<string, unknown> = {};
      if (typeof body.args === 'string' && body.args.trim()) {
        try {
          const parsed = JSON.parse(body.args);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return json({ ok: false, error: 'args deve ser um objeto JSON' }, 400);
          }
          args = parsed;
        } catch (_) {
          return json({ ok: false, error: 'args deve ser um JSON valido' }, 400);
        }
      } else if (body.args && typeof body.args === 'object' && !Array.isArray(body.args)) {
        args = body.args;
      }
      const loaded = await loadMcpConfig(deviceId, cid);
      if (!loaded.ok) return json({ ok: false, error: loaded.error }, 403);
      const server = loaded.config.servers[id];
      if (!server) return json({ ok: false, error: 'Servidor MCP nao encontrado' }, 404);
      const result = await executeTool({
        deviceId,
        cid,
        config: loaded.config,
        drv: loaded.drv,
        folderId: loaded.folderId,
        server,
        toolName: tool,
        args,
        timeoutMs: body.timeout_ms !== undefined ? Number(body.timeout_ms) : undefined,
        approve: body.approve === true,
        saveImages: body.save_images !== false,
        audit: true,
        via: 'manual',
      });
      await logMcp(deviceId, result.ok ? 'info' : 'warn', 'mcp ferramenta executada', {
        server_id: id,
        tool,
        ok: result.ok,
        ms: result.ms,
        images: result.images?.length || 0,
      });
      return json({
        ok: true,
        result,
        text: buildMcpToolResultForModel(result, id, tool),
        is_error: result.isError,
        images: result.images,
        ms: result.ms,
      });
    }

    if (action === 'oauth_callback') {
      const params = new URLSearchParams();
      for (const k of ['state', 'code', 'error', 'error_description', 'iss']) {
        const v = body[k];
        if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
      }
      const res = await finishOAuth(params);
      return json(res, res.ok ? 200 : 400);
    }

    if (action === 'catalog' || action === 'list_catalog' || action === 'catalog_search') {
      const res = await searchCatalog({
        q: body.q,
        kind: body.kind,
        source: body.source,
        category: body.category,
        page: body.page,
        limit: body.limit,
        remote_only: body.remote_only === true || body.remote_only === '1' || body.remote_only === 'true',
      });
      const facets = await getCatalogFacets().catch(() => null);
      return json({ ...res, facets });
    }

    if (action === 'catalog_facets') {
      const facets = await getCatalogFacets(true);
      return json({ ok: true, facets });
    }

    return json({ ok: false, error: `acao desconhecida: ${action}` }, 400);
  } catch (e) {
    if (e instanceof McpError) {
      await log(deviceId, 'warn', 'mcp erro de validacao', { action, code: e.code, error: e.message.slice(0, 200) });
      return json({ ok: false, error: e.message, code: e.code }, e.status);
    }
    const msg = e instanceof Error ? e.message : String(e);
    await log(deviceId, 'error', 'mcp erro', { action, error: msg.slice(0, 300) });
    return json({ ok: false, error: msg.slice(0, 300) }, 500);
  }
});
