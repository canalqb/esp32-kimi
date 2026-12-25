// voice-config: configuracoes e provedores do Motor de Inteligencia Vocal.
// Configuracao por usuario em CanalQb_AI/config/config_voz.json (Google Drive),
// tokens cifrados (AES-256-GCM), espelho operacional no banco.
// Acoes: catalog, get/list, save, delete/del, settings, test, ticket.
import { authDevice, cors, json, log } from '../_shared/util.ts';
import { cleanClientId } from '../_shared/drive.ts';
import {
  VOICE_DRIVE_PATH,
  VOICE_PROVIDER_CATALOG,
  sanitizeVoiceConfig,
} from '../_shared/voice/voice_config.ts';
import {
  deleteProviderConfig,
  loadVoiceConfig,
  saveProviderConfig,
  testVoiceProvider,
  updateVoiceSettings,
} from '../_shared/voice/voice_orchestrator.ts';
import { signVoiceTicket } from '../_shared/voice/voice_ticket.ts';

function payload(deviceId: string, cid: string, loaded: Awaited<ReturnType<typeof loadVoiceConfig>>, ticket: string, extra?: Record<string, any>) {
  return {
    ok: true,
    client_id: cid,
    ...sanitizeVoiceConfig(loaded.config, loaded.providers, {
      ticket,
      drive_connected: loaded.drive_connected,
      account: loaded.account,
      atualizado_em: loaded.atualizado_em,
      source: loaded.source,
    }),
    ...(extra || {}),
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = auth.device.id;
  const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';

  if (req.method === 'GET') {
    const u = new URL(req.url);
    const cid = cleanClientId(u.searchParams.get('cid') || req.headers.get('x-client-id'));
    const loaded = await loadVoiceConfig(deviceId, cid);
    const ticket = await signVoiceTicket({ deviceId, clientId: cid });
    return json(payload(deviceId, cid, loaded, ticket));
  }
  if (req.method !== 'POST') return json({ ok: false, error: 'use GET ou POST' }, 405);

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }
  const action = String(body.action || 'get').trim().toLowerCase();
  const cid = cleanClientId(body.client_id || req.headers.get('x-client-id'));

  if (action === 'catalog') {
    return json({ ok: true, catalog: VOICE_PROVIDER_CATALOG, drive_file: VOICE_DRIVE_PATH });
  }

  if (action === 'get' || action === 'list') {
    const loaded = await loadVoiceConfig(deviceId, cid);
    const ticket = await signVoiceTicket({ deviceId, clientId: cid });
    return json(payload(deviceId, cid, loaded, ticket));
  }

  if (action === 'ticket') {
    const ticket = await signVoiceTicket({ deviceId, clientId: cid });
    return json({ ok: !!ticket, ticket, client_id: cid });
  }

  if (action === 'settings') {
    const res = await updateVoiceSettings(deviceId, cid, body.settings || body);
    if (!res.ok) return json({ ok: false, error: res.error }, 400);
    const ticket = await signVoiceTicket({ deviceId, clientId: cid });
    return json({ ...res, ticket, client_id: cid });
  }

  if (action === 'save') {
    const res = await saveProviderConfig(deviceId, cid, body);
    if (!res.ok) return json({ ok: false, error: res.error }, 400);
    await log(deviceId, 'info', `configuracao vocal salva: ${res.provider}`, { client_id: cid });
    const ticket = await signVoiceTicket({ deviceId, clientId: cid });
    return json({ ...res, ticket, client_id: cid });
  }

  if (action === 'delete' || action === 'del') {
    const res = await deleteProviderConfig(deviceId, cid, String(body.provider || ''));
    if (!res.ok) return json({ ok: false, error: res.error }, 400);
    await log(deviceId, 'info', `configuracao vocal removida: ${body.provider}`, { client_id: cid });
    const ticket = await signVoiceTicket({ deviceId, clientId: cid });
    return json({ ...res, ticket, client_id: cid });
  }

  if (action === 'test') {
    const res = await testVoiceProvider(deviceId, cid, String(body.provider || ''), geminiKey);
    return json({ ...res, client_id: cid }, res.ok ? 200 : 400);
  }

  return json({ ok: false, error: 'acao invalida' }, 400);
});
