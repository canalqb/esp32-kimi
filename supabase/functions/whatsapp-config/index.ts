// whatsapp-config: gerenciamento da integracao WhatsApp Business Cloud API (Meta).
// Autenticado por authDevice + verificacao de administrador no servidor (R06).
// Os tokens da Meta ficam cifrados em esp32.whatsapp_config (AES-256-GCM) e nunca
// sao retornados em texto puro para o ESP32 ou navegador.

import { authDevice, cors, db, json, log, randomToken } from '../_shared/util.ts';
import { cleanClientId, getDriveAuth } from '../_shared/drive.ts';
import {
  checkWhatsAppPhoneMeta,
  cleanGraphVersion,
  cleanTriggers,
  decryptWhatsappSecret,
  encryptWhatsappSecret,
  maskSecret,
  normalizePhone,
  phoneVariants,
  sendWhatsAppText,
} from '../_shared/whatsapp.ts';

async function isAdminFor(deviceId: string, adminEmail: string, clientId: string): Promise<boolean> {
  if (!adminEmail) return false;
  const drv = await getDriveAuth(deviceId, clientId);
  const acc = String(drv?.conn?.account_email || '').toLowerCase();
  return !!acc && acc === adminEmail.toLowerCase();
}

function webhookUrl(): string {
  const base = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  return base ? `${base}/functions/v1/whatsapp-webhook` : '';
}

function sanitizeConfig(row: any) {
  const hasEnvToken = !!Deno.env.get('WHATSAPP_TOKEN');
  const hasEnvSecret = !!Deno.env.get('WHATSAPP_APP_SECRET');
  const hasEnvVerify = !!Deno.env.get('WHATSAPP_VERIFY_TOKEN');
  if (!row) {
    return {
      enabled: false,
      phone_number_id: Deno.env.get('WHATSAPP_PHONE_NUMBER_ID') || '',
      display_phone: '',
      waba_id: '',
      has_access_token: hasEnvToken,
      access_token_hint: hasEnvToken ? 'via secret de ambiente' : '',
      has_app_secret: hasEnvSecret,
      app_secret_hint: hasEnvSecret ? 'via secret de ambiente' : '',
      verify_token: '',
      has_env_verify_token: hasEnvVerify,
      require_trigger: true,
      triggers: ['Agente', 'CanalQb'],
      reply_model: '',
      system_prompt: '',
      graph_version: 'v21.0',
      webhook_url: webhookUrl(),
      updated_at: '',
    };
  }
  return {
    enabled: !!row.enabled,
    phone_number_id: row.phone_number_id || '',
    display_phone: row.display_phone || '',
    waba_id: row.waba_id || '',
    has_access_token: !!row.access_token_enc || hasEnvToken,
    access_token_hint: row.access_token_hint || (hasEnvToken ? 'via secret de ambiente' : ''),
    has_app_secret: !!row.app_secret_enc || hasEnvSecret,
    app_secret_hint: row.app_secret_hint || (hasEnvSecret ? 'via secret de ambiente' : ''),
    verify_token: row.verify_token || '',
    has_env_verify_token: hasEnvVerify,
    require_trigger: row.require_trigger !== false,
    triggers: cleanTriggers(row.triggers),
    reply_model: row.reply_model || '',
    system_prompt: row.system_prompt || '',
    graph_version: cleanGraphVersion(row.graph_version),
    webhook_url: webhookUrl(),
    updated_at: row.updated_at || '',
  };
}

async function loadState(deviceId: string) {
  const [{ data: cfg }, { data: nums }, { data: msgs }] = await Promise.all([
    db.from('whatsapp_config').select('*').eq('device_id', deviceId).maybeSingle(),
    db.from('whatsapp_allowed_numbers').select('id, phone_e164, label, is_active, last_message_at, message_count, created_at').eq('device_id', deviceId).order('created_at', { ascending: true }),
    db.from('whatsapp_messages').select('id, from_phone, body, reply, status, model, error, created_at').eq('device_id', deviceId).order('created_at', { ascending: false }).limit(20),
  ]);
  return {
    config: sanitizeConfig(cfg),
    allowed_numbers: nums || [],
    recent_messages: (msgs || []).map((m: any) => ({
      id: m.id,
      from_phone: m.from_phone,
      body: String(m.body || '').slice(0, 180),
      reply: String(m.reply || '').slice(0, 180),
      status: m.status,
      model: m.model || '',
      error: m.error || '',
      created_at: m.created_at,
    })),
  };
}

async function resolveTokenAndPhone(deviceId: string) {
  const { data: cfg } = await db.from('whatsapp_config').select('*').eq('device_id', deviceId).maybeSingle();
  const phoneId = String(cfg?.phone_number_id || Deno.env.get('WHATSAPP_PHONE_NUMBER_ID') || '').trim();
  const token = (cfg?.access_token_enc ? await decryptWhatsappSecret(cfg.access_token_enc) : '') || String(Deno.env.get('WHATSAPP_TOKEN') || '').trim();
  const ver = cleanGraphVersion(cfg?.graph_version);
  return { cfg, phoneId, token, ver };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);

  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = auth.device.id;
  const adminEmail = String(auth.device.admin_email || '');

  let body: Record<string, any> = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  const cid = cleanClientId(body.client_id || req.headers.get('x-client-id'));
  const isAdmin = await isAdminFor(deviceId, adminEmail, cid);
  if (!isAdmin) {
    return json({ ok: false, error: 'Acesso restrito ao administrador do dispositivo', is_admin: false }, 403);
  }

  const action = String(body.action || 'get').trim().toLowerCase();

  try {
    if (action === 'get' || action === 'list_logs') {
      const state = await loadState(deviceId);
      return json({ ok: true, is_admin: true, ...state });
    }

    if (action === 'save_config') {
      const { data: existing } = await db.from('whatsapp_config').select('*').eq('device_id', deviceId).maybeSingle();
      const phoneNumberId = String(body.phone_number_id ?? existing?.phone_number_id ?? '').trim().replace(/[^0-9]/g, '').slice(0, 32);
      const displayPhone = String(body.display_phone ?? existing?.display_phone ?? '').trim().slice(0, 32);
      const wabaId = String(body.waba_id ?? existing?.waba_id ?? '').trim().replace(/[^0-9]/g, '').slice(0, 32);
      const enabled = body.enabled !== undefined ? !!body.enabled : !!existing?.enabled;
      const requireTrigger = body.require_trigger !== undefined ? !!body.require_trigger : (existing ? !!existing.require_trigger : true);
      const triggers = body.triggers !== undefined ? cleanTriggers(body.triggers) : cleanTriggers(existing?.triggers);
      const replyModel = String(body.reply_model ?? existing?.reply_model ?? '').trim().slice(0, 120);
      const systemPrompt = String(body.system_prompt ?? existing?.system_prompt ?? '').trim().slice(0, 2000);
      const graphVersion = cleanGraphVersion(body.graph_version ?? existing?.graph_version ?? 'v21.0');

      let verifyToken = String(existing?.verify_token || '').trim();
      if (!verifyToken || body.rotate_verify_token === true) {
        verifyToken = `cqb_wa_${randomToken(16)}`;
      }

      let accessTokenEnc = String(existing?.access_token_enc || '');
      let accessTokenHint = String(existing?.access_token_hint || '');
      const newToken = String(body.access_token || '').trim();
      if (newToken) {
        accessTokenEnc = await encryptWhatsappSecret(newToken);
        accessTokenHint = maskSecret(newToken);
      } else if (body.clear_access_token === true) {
        accessTokenEnc = '';
        accessTokenHint = '';
      }

      let appSecretEnc = String(existing?.app_secret_enc || '');
      let appSecretHint = String(existing?.app_secret_hint || '');
      const newSecret = String(body.app_secret || '').trim();
      if (newSecret) {
        appSecretEnc = await encryptWhatsappSecret(newSecret);
        appSecretHint = maskSecret(newSecret);
      } else if (body.clear_app_secret === true) {
        appSecretEnc = '';
        appSecretHint = '';
      }

      const row = {
        device_id: deviceId,
        enabled,
        phone_number_id: phoneNumberId,
        display_phone: displayPhone,
        waba_id: wabaId,
        access_token_enc: accessTokenEnc,
        access_token_hint: accessTokenHint,
        app_secret_enc: appSecretEnc,
        app_secret_hint: appSecretHint,
        verify_token: verifyToken,
        require_trigger: requireTrigger,
        triggers,
        reply_model: replyModel,
        system_prompt: systemPrompt,
        graph_version: graphVersion,
      };

      const { error } = await db.from('whatsapp_config').upsert(row, { onConflict: 'device_id' });
      if (error) return json({ ok: false, error: `Falha ao salvar configuracao: ${error.message}` }, 500);
      await log(deviceId, 'info', 'whatsapp config atualizada', { enabled, require_trigger: requireTrigger, has_phone_id: !!phoneNumberId });
      const state = await loadState(deviceId);
      return json({ ok: true, is_admin: true, message: 'Configuracao do WhatsApp salva com sucesso.', ...state });
    }

    if (action === 'add_number') {
      const phone = normalizePhone(body.phone_e164 || body.phone);
      if (!phone) return json({ ok: false, error: 'Informe um numero valido com DDI + DDD (ex.: 5511999999999)' }, 400);
      const label = String(body.label || '').trim().slice(0, 60);
      const isActive = body.is_active !== false;
      const { error } = await db.from('whatsapp_allowed_numbers').upsert(
        {
          device_id: deviceId,
          phone_e164: phone,
          label,
          is_active: isActive,
          drive_client_id: cid,
        },
        { onConflict: 'device_id,phone_e164' },
      );
      if (error) return json({ ok: false, error: `Falha ao salvar numero: ${error.message}` }, 500);
      await log(deviceId, 'info', 'whatsapp numero autorizado', { phone_tail: phone.slice(-4), label });
      const state = await loadState(deviceId);
      return json({ ok: true, is_admin: true, message: `Numero ${phone} autorizado.`, ...state });
    }

    if (action === 'toggle_number') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'id obrigatorio' }, 400);
      const { data: cur } = await db.from('whatsapp_allowed_numbers').select('id, is_active').eq('id', id).eq('device_id', deviceId).maybeSingle();
      if (!cur) return json({ ok: false, error: 'numero nao encontrado' }, 404);
      const next = body.is_active !== undefined ? !!body.is_active : !cur.is_active;
      await db.from('whatsapp_allowed_numbers').update({ is_active: next }).eq('id', id).eq('device_id', deviceId);
      const state = await loadState(deviceId);
      return json({ ok: true, is_admin: true, ...state });
    }

    if (action === 'delete_number') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'id obrigatorio' }, 400);
      await db.from('whatsapp_allowed_numbers').delete().eq('id', id).eq('device_id', deviceId);
      const state = await loadState(deviceId);
      return json({ ok: true, is_admin: true, message: 'Numero removido da lista autorizada.', ...state });
    }

    if (action === 'test_connection') {
      const { phoneId, token, ver } = await resolveTokenAndPhone(deviceId);
      if (!phoneId) return json({ ok: false, error: 'Informe e salve o Phone Number ID primeiro.' }, 400);
      if (!token) return json({ ok: false, error: 'Informe e salve o Access Token da Meta primeiro.' }, 400);
      const res = await checkWhatsAppPhoneMeta(phoneId, token, ver);
      if (!res.ok) return json({ ok: false, status: res.status, error: res.error || 'Falha na Graph API' }, 502);
      if (res.data?.display_phone_number) {
        await db.from('whatsapp_config').update({ display_phone: String(res.data.display_phone_number).slice(0, 32) }).eq('device_id', deviceId);
      }
      return json({
        ok: true,
        status: 200,
        display_phone_number: res.data?.display_phone_number || '',
        verified_name: res.data?.verified_name || '',
        quality_rating: res.data?.quality_rating || '',
        message: `Conexao Meta OK (${res.data?.verified_name || 'WhatsApp'} · ${res.data?.display_phone_number || phoneId})`,
      });
    }

    if (action === 'send_test') {
      const toRaw = normalizePhone(body.to || body.phone_e164);
      if (!toRaw) return json({ ok: false, error: 'Numero de destino invalido' }, 400);
      const variants = phoneVariants(toRaw);
      const { data: allowed } = await db
        .from('whatsapp_allowed_numbers')
        .select('id, phone_e164, is_active')
        .eq('device_id', deviceId)
        .in('phone_e164', variants)
        .eq('is_active', true)
        .maybeSingle();
      if (!allowed) return json({ ok: false, error: 'Envio de teste permitido apenas para numeros ativos na allowlist.' }, 403);
      const { phoneId, token, ver } = await resolveTokenAndPhone(deviceId);
      if (!phoneId || !token) return json({ ok: false, error: 'Configure Phone Number ID e Access Token primeiro.' }, 400);
      const msgText = String(body.text || '').trim().slice(0, 500) ||
        'Teste do Intelig\u00eancia CanalQb (ESP32): sua integra\u00e7\u00e3o WhatsApp Cloud API est\u00e1 ativa.';
      const res = await sendWhatsAppText(phoneId, token, allowed.phone_e164, msgText, ver);
      if (!res.ok) return json({ ok: false, status: res.status, error: res.error }, 502);
      return json({ ok: true, message_id: res.messageId || '', message: `Mensagem de teste enviada para ${allowed.phone_e164}.` });
    }

    return json({ ok: false, error: `acao desconhecida: ${action}` }, 400);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await log(deviceId, 'error', 'whatsapp-config erro', { action, error: msg.slice(0, 300) });
    return json({ ok: false, error: msg.slice(0, 300) }, 500);
  }
});
