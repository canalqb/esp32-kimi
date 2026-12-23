// whatsapp-webhook: webhook oficial multiusuario da WhatsApp Business Cloud API (Meta).
// Deploy com --no-verify-jwt (a Meta chama este endpoint diretamente).
// Cada phone_number_id pertence a um owner_email isolado (salvo no Google Drive
// pessoal do usuario em CanalQb_AI/config/config_whatsapp.json).
// Seguranca:
//   - GET valida hub.verify_token contra esp32.whatsapp_config.verify_token ou env WHATSAPP_VERIFY_TOKEN.
//   - POST valida X-Hub-Signature-256 (HMAC-SHA256) com o app_secret do dono daquela conta.
//   - Somente numeros ativos na allowlist daquele owner_email recebem resposta;
//     numeros desconhecidos sao sempre ignorados silenciosamente (W03).
//   - Idempotencia por (device_id, owner_email, wa_message_id).

import { cors, db, json, log } from '../_shared/util.ts';
import { ensureSubfolder, getDriveAuth, readDriveJsonFile, upsertDriveJsonFile } from '../_shared/drive.ts';
import { decryptUserSecret } from '../_shared/secrets.ts';
import {
  cleanGraphVersion,
  cleanTriggers,
  decryptWhatsappSecret,
  matchTrigger,
  normalizePhone,
  phoneVariants,
  sendWhatsAppText,
  verifyMetaSignature,
} from '../_shared/whatsapp.ts';

const KEY_ENV: Record<string, string> = {
  nvidia_nim: 'NVIDIA_API_KEY',
  gemini: 'GEMINI_API_KEY',
  ollama_cloud: 'OLLAMA_CLOUD_KEY',
  deepseek: 'DEEPSEEK_API_KEY',
  openrouter: 'OPENROUTER_API_KEY',
  tokenrouter: 'TOKENROUTER_API_KEY',
  deepinfra: 'DEEPINFRA_API_KEY',
};

const FAST_CHAIN = [
  { provider: 'gemini', model: 'gemini-2.5-flash' },
  { provider: 'deepseek', model: 'deepseek-chat' },
  { provider: 'tokenrouter', model: 'deepseek/deepseek-v4.1-flash-1017-free' },
  { provider: 'nvidia_nim', model: 'moonshotai/kimi-k3.1-pro' },
  { provider: 'nvidia_nim', model: 'minimaxai/minimax-m3.1-flash' },
];

async function resolveOwnerDrive(deviceId: string, ownerEmail: string, preferredClientId: string) {
  if (preferredClientId) {
    const d = await getDriveAuth(deviceId, preferredClientId);
    if (d && String(d.conn?.account_email || '').toLowerCase() === ownerEmail) return d;
  }
  const { data: conn } = await db
    .from('drive_connections')
    .select('client_id')
    .eq('device_id', deviceId)
    .ilike('account_email', ownerEmail)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!conn?.client_id) return null;
  const d = await getDriveAuth(deviceId, String(conn.client_id));
  if (d && String(d.conn?.account_email || '').toLowerCase() === ownerEmail) return d;
  return null;
}

/** Le config_whatsapp.json do Drive pessoal do usuario como fallback de credenciais cifradas. */
async function readOwnerDriveWhatsappConfig(drv: any) {
  try {
    if (!drv?.access) return null;
    const folderId = drv.conn?.config_folder_id ||
      (drv.conn?.root_folder_id ? await ensureSubfolder(drv.access, String(drv.conn.root_folder_id), 'config') : '');
    if (!folderId) return null;
    return await readDriveJsonFile(drv.access, String(folderId), 'config_whatsapp.json');
  } catch (_) {
    return null;
  }
}

async function generateAiReply(
  device: any,
  messages: { role: string; content: string }[],
  preferredModel: string,
): Promise<{ ok: boolean; content: string; model: string; error?: string }> {
  const { data: providers } = await db.from('ai_providers').select('*').eq('is_active', true);
  const { data: userCreds } = await db
    .from('user_model_credentials')
    .select('provider_id, encrypted_key, client_id')
    .eq('user_id', device.id)
    .eq('is_active', true);
  const provMap = new Map<string, any>();
  const provById = new Map<string, any>();
  for (const p of providers || []) {
    provMap.set(p.slug, p);
    provById.set(p.id, p);
  }
  const userKeyMap = new Map<string, string>();
  // Prefere credenciais do cliente 'default'; depois qualquer outro client_id ativo.
  const sortedCreds = [...(userCreds || [])].sort((a: any, b: any) =>
    (a.client_id === 'default' ? 0 : 1) - (b.client_id === 'default' ? 0 : 1)
  );
  for (const uc of sortedCreds) {
    if (!uc.encrypted_key) continue;
    const p = provById.get(uc.provider_id);
    if (!p || userKeyMap.has(p.slug)) continue;
    const plain = await decryptUserSecret(uc.encrypted_key);
    if (plain) userKeyMap.set(p.slug, plain);
  }

  const resolveKey = (p: any) =>
    userKeyMap.get(p.slug) ||
    Deno.env.get(KEY_ENV[p.slug] || '') ||
    (p.api_key_env ? Deno.env.get(p.api_key_env) : '') ||
    '';

  const candidates: { provider: any; modelId: string }[] = [];
  const seen = new Set<string>();
  const push = (slug: string, modelId: string) => {
    const p = provMap.get(slug);
    if (!p || !modelId) return;
    if (p.auth_type === 'bearer' && !resolveKey(p)) return;
    const key = `${slug}:${modelId}`;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push({ provider: p, modelId });
  };

  if (preferredModel) {
    const { data: mod } = await db.from('ai_models').select('model_id, provider_id').eq('model_id', preferredModel).maybeSingle();
    if (mod) {
      const p = (providers || []).find((x: any) => x.id === mod.provider_id);
      if (p) push(p.slug, mod.model_id);
    }
  }
  for (const item of FAST_CHAIN) push(item.provider, item.model);

  if (!candidates.length) {
    return { ok: false, content: '', model: '', error: 'nenhum provedor de IA configurado no servidor' };
  }

  const deadline = Date.now() + 26000;
  let lastErr = 'falha nos provedores de IA';

  for (const c of candidates) {
    const left = deadline - Date.now();
    if (left < 3500) break;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(14000, left - 500));
    try {
      const url = `${String(c.provider.base_url).replace(/\/+$/, '')}/chat/completions`;
      const key = resolveKey(c.provider);
      const r = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(key ? { Authorization: `Bearer ${key}` } : {}),
        },
        body: JSON.stringify({
          model: c.modelId,
          messages,
          temperature: 0.4,
          max_tokens: 1400,
          stream: false,
        }),
        signal: ctrl.signal,
      });
      const j = await r.json().catch(() => ({}));
      const txt = String(j?.choices?.[0]?.message?.content || '').trim();
      if (r.ok && txt) {
        return { ok: true, content: txt, model: `${c.provider.slug}/${c.modelId}` };
      }
      lastErr = String(j?.error?.message || j?.error || `HTTP ${r.status}`).slice(0, 180);
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, content: '', model: '', error: lastErr };
}

/** Grava/atualiza a sessao do WhatsApp na pasta CanalQb_AI/sessoes/ do Drive pessoal do usuario dono. */
async function syncWhatsappSessionToDrive(
  drv: any,
  allowedRow: any,
  fromPhone: string,
  userText: string,
  botReply: string,
  model: string,
): Promise<string> {
  try {
    if (!drv?.access || !drv?.conn?.root_folder_id) return '';
    const sessFolderId = await ensureSubfolder(drv.access, String(drv.conn.root_folder_id), 'sessoes');
    if (!sessFolderId) return '';

    const filename = `whatsapp-${fromPhone}.json`;
    const existing = await readDriveJsonFile(drv.access, sessFolderId, filename);
    const nowIso = new Date().toISOString();
    const label = allowedRow?.label ? `${allowedRow.label} (${fromPhone})` : fromPhone;
    const prevMsgs = Array.isArray(existing?.messages) ? existing.messages : [];
    const nextMsgs = [
      ...prevMsgs,
      { role: 'user', content: userText, ts: nowIso, channel: 'whatsapp' },
      { role: 'assistant', content: botReply, model, ts: nowIso, channel: 'whatsapp' },
    ].slice(-80);

    const doc = {
      title: existing?.title || `WhatsApp - ${label}`,
      channel: 'whatsapp',
      phone: fromPhone,
      created_at: existing?.created_at || nowIso,
      updated_at: nowIso,
      messages: nextMsgs,
    };
    const up = await upsertDriveJsonFile(drv.access, sessFolderId, filename, doc);
    return up.ok ? String(up.id || '') : '';
  } catch (_) {
    return '';
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  // 1. Verificacao do webhook pela Meta (GET)
  if (req.method === 'GET') {
    const u = new URL(req.url);
    const mode = u.searchParams.get('hub.mode') || '';
    const token = u.searchParams.get('hub.verify_token') || '';
    const challenge = u.searchParams.get('hub.challenge') || '';
    if (mode !== 'subscribe' || !token || !challenge) {
      return new Response('Parametros invalidos', { status: 400 });
    }
    const envToken = String(Deno.env.get('WHATSAPP_VERIFY_TOKEN') || '').trim();
    let ok = !!envToken && token === envToken;
    if (!ok) {
      const { data } = await db
        .from('whatsapp_config')
        .select('id')
        .eq('verify_token', token)
        .limit(1)
        .maybeSingle();
      ok = !!data?.id;
    }
    if (!ok) return new Response('Verify token invalido', { status: 403 });
    return new Response(challenge, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  if (req.method !== 'POST') return json({ ok: false, error: 'metodo nao suportado' }, 405);

  const rawBody = await req.text();
  let payload: any = null;
  try {
    payload = JSON.parse(rawBody);
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  const sigHeader = req.headers.get('x-hub-signature-256');
  let processed = 0;

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : [];
    for (const ch of changes) {
      const val = ch?.value || {};
      const phoneNumberId = String(val?.metadata?.phone_number_id || '').trim();
      const messages = Array.isArray(val?.messages) ? val.messages : [];
      if (!phoneNumberId || !messages.length) continue;

      // Roteia pelo phone_number_id para a conta pessoal (owner_email) correspondente
      const { data: cfg } = await db
        .from('whatsapp_config')
        .select('*')
        .eq('phone_number_id', phoneNumberId)
        .maybeSingle();
      if (!cfg || !cfg.owner_email) continue;

      const ownerEmail = String(cfg.owner_email).toLowerCase();
      const { data: device } = await db.from('devices').select('*').eq('id', cfg.device_id).maybeSingle();
      if (!device) continue;

      // Conecta ao Drive pessoal do dono (usado para fallback de credenciais e salvar sessoes)
      const ownerDrv = await resolveOwnerDrive(device.id, ownerEmail, String(cfg.drive_client_id || ''));
      let driveCfg: any = null;
      if ((!cfg.access_token_enc || !cfg.app_secret_enc) && ownerDrv) {
        driveCfg = await readOwnerDriveWhatsappConfig(ownerDrv);
      }

      // Valida assinatura HMAC-SHA256 usando o app_secret daquela conta
      const appSecretEnc = cfg.app_secret_enc || driveCfg?.app_secret_enc || '';
      const appSecret = appSecretEnc ? await decryptWhatsappSecret(appSecretEnc) : '';
      if (appSecret) {
        const validSig = await verifyMetaSignature(rawBody, sigHeader, appSecret);
        if (!validSig) {
          await log(device.id, 'warn', 'whatsapp webhook assinatura invalida', { owner: ownerEmail, phone_number_id: phoneNumberId });
          return json({ ok: false, error: 'assinatura invalida' }, 401);
        }
      }

      const accessTokenEnc = cfg.access_token_enc || driveCfg?.access_token_enc || '';
      const accessToken = accessTokenEnc ? await decryptWhatsappSecret(accessTokenEnc) : '';
      const graphVer = cleanGraphVersion(cfg.graph_version);
      const requireTrigger = cfg.require_trigger !== false;
      const triggers = cleanTriggers(cfg.triggers);

      for (const m of messages) {
        const waMsgId = String(m?.id || '').trim();
        const fromRaw = normalizePhone(m?.from);
        if (!waMsgId || !fromRaw) continue;

        // Idempotencia por (device_id, owner_email, wa_message_id)
        const { data: dup } = await db
          .from('whatsapp_messages')
          .select('id')
          .eq('device_id', device.id)
          .eq('owner_email', ownerEmail)
          .eq('wa_message_id', waMsgId)
          .maybeSingle();
        if (dup) continue;

        const msgType = String(m?.type || '');
        const textBody = msgType === 'text' ? String(m?.text?.body || '').trim() : '';

        if (!cfg.enabled) {
          await db.from('whatsapp_messages').insert({
            device_id: device.id,
            owner_email: ownerEmail,
            wa_message_id: waMsgId,
            from_phone: fromRaw,
            body: textBody.slice(0, 1000),
            status: 'ignored_disabled',
          });
          continue;
        }

        // Allowlist isolada por owner_email: desconhecidos sao sempre ignorados (W02/W03)
        const variants = phoneVariants(fromRaw);
        const { data: allowed } = await db
          .from('whatsapp_allowed_numbers')
          .select('*')
          .eq('device_id', device.id)
          .eq('owner_email', ownerEmail)
          .in('phone_e164', variants)
          .eq('is_active', true)
          .maybeSingle();

        if (!allowed) {
          await db.from('whatsapp_messages').insert({
            device_id: device.id,
            owner_email: ownerEmail,
            wa_message_id: waMsgId,
            from_phone: fromRaw,
            body: textBody.slice(0, 400),
            status: 'ignored_unauthorized',
          });
          continue;
        }

        if (msgType !== 'text' || !textBody) {
          await db.from('whatsapp_messages').insert({
            device_id: device.id,
            owner_email: ownerEmail,
            wa_message_id: waMsgId,
            from_phone: fromRaw,
            body: `[${msgType || 'midia'}]`,
            status: 'ignored_non_text',
          });
          continue;
        }

        const trig = matchTrigger(textBody, requireTrigger, triggers);
        if (!trig.matched) {
          await db.from('whatsapp_messages').insert({
            device_id: device.id,
            owner_email: ownerEmail,
            wa_message_id: waMsgId,
            from_phone: fromRaw,
            body: textBody.slice(0, 1000),
            status: 'ignored_no_trigger',
          });
          continue;
        }

        const userPrompt = trig.cleanText || 'Ol\u00e1! Como voc\u00ea pode me ajudar?';

        // Historico recente das ultimas 6 trocas respondidas desta conta + remetente
        const { data: prevRows } = await db
          .from('whatsapp_messages')
          .select('body, reply')
          .eq('device_id', device.id)
          .eq('owner_email', ownerEmail)
          .in('from_phone', variants)
          .eq('status', 'replied')
          .order('created_at', { ascending: false })
          .limit(6);

        const sysBase =
          'Voc\u00ea \u00e9 o assistente da Intelig\u00eancia CanalQb respondendo pelo WhatsApp. ' +
          'Responda sempre em portugu\u00eas do Brasil (pt-BR), de forma clara, objetiva e bem formatada para leitura no celular (evite HTML). ' +
          (cfg.system_prompt ? `Instru\u00e7\u00f5es adicionais: ${cfg.system_prompt}` : '');

        const aiMessages: { role: string; content: string }[] = [{ role: 'system', content: sysBase }];
        for (const r of (prevRows || []).reverse()) {
          if (r.body) aiMessages.push({ role: 'user', content: String(r.body).slice(0, 1500) });
          if (r.reply) aiMessages.push({ role: 'assistant', content: String(r.reply).slice(0, 2000) });
        }
        aiMessages.push({ role: 'user', content: userPrompt });

        const ai = await generateAiReply(device, aiMessages, String(cfg.reply_model || device.default_model || ''));
        if (!ai.ok || !ai.content) {
          await db.from('whatsapp_messages').insert({
            device_id: device.id,
            owner_email: ownerEmail,
            wa_message_id: waMsgId,
            from_phone: fromRaw,
            body: userPrompt.slice(0, 2000),
            status: 'error',
            error: `IA: ${ai.error || 'sem resposta'}`.slice(0, 300),
          });
          continue;
        }

        if (!accessToken) {
          await db.from('whatsapp_messages').insert({
            device_id: device.id,
            owner_email: ownerEmail,
            wa_message_id: waMsgId,
            from_phone: fromRaw,
            body: userPrompt.slice(0, 2000),
            reply: ai.content.slice(0, 4000),
            model: ai.model,
            status: 'error',
            error: 'Access Token da Meta nao configurado',
          });
          continue;
        }

        const sendRes = await sendWhatsAppText(phoneNumberId, accessToken, fromRaw, ai.content, graphVer);
        const driveSessId = sendRes.ok
          ? await syncWhatsappSessionToDrive(ownerDrv, allowed, fromRaw, userPrompt, ai.content, ai.model)
          : '';

        await db.from('whatsapp_messages').insert({
          device_id: device.id,
          owner_email: ownerEmail,
          wa_message_id: waMsgId,
          from_phone: fromRaw,
          body: userPrompt.slice(0, 2000),
          reply: ai.content.slice(0, 4000),
          model: ai.model,
          drive_session_id: driveSessId,
          status: sendRes.ok ? 'replied' : 'error',
          error: sendRes.ok ? '' : String(sendRes.error || 'falha ao enviar').slice(0, 300),
        });

        await db
          .from('whatsapp_allowed_numbers')
          .update({
            last_message_at: new Date().toISOString(),
            message_count: Number(allowed.message_count || 0) + 1,
          })
          .eq('id', allowed.id);

        processed++;
      }
    }
  }

  return json({ ok: true, processed });
});
