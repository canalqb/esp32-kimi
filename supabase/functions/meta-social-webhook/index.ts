// meta-social-webhook: webhook oficial em tempo real da Meta para Facebook (feed), Instagram (comments) e Threads,
// alem de gatilho horario (?cron=hourly) para responder comentarios acumulados a cada 1 hora via Messenger/Direct + comentario.
// Deploy com --no-verify-jwt.

import { cors, db, json, log } from '../_shared/util.ts';
import { cleanGraphVersion, decryptWhatsappSecret } from '../_shared/whatsapp.ts';
import {
  DEFAULT_PUBLIC_NOTICE,
  executeCommentMessengerReplyFlow,
  fetchFacebookComments,
  fetchFacebookPosts,
  fetchInstagramComments,
  fetchInstagramMedia,
  fetchThreadsPosts,
  fetchThreadsReplies,
  type SocialPlatform,
} from '../_shared/meta_social.ts';

async function verifyMetaSignature(rawBody: string, headerSig: string, appSecret: string): Promise<boolean> {
  if (!appSecret) return true;
  const sig = String(headerSig || '').trim();
  if (!sig.startsWith('sha256=')) return false;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(appSecret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  const hex = Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, '0')).join('');
  return hex === sig.slice(7).toLowerCase();
}

async function resolveCfgTokens(cfg: any) {
  let mainToken = '';
  if (cfg.access_token_enc && cfg.access_token_iv) {
    try { mainToken = await decryptWhatsappSecret(cfg.access_token_enc, cfg.access_token_iv); } catch (_) {}
  }
  if (!mainToken && cfg.reuse_whatsapp_token !== false) {
    const { data: wa } = await db
      .from('whatsapp_config')
      .select('access_token_enc, access_token_iv')
      .eq('device_id', cfg.device_id)
      .eq('owner_email', cfg.owner_email)
      .maybeSingle();
    if (wa?.access_token_enc && wa?.access_token_iv) {
      try { mainToken = await decryptWhatsappSecret(wa.access_token_enc, wa.access_token_iv); } catch (_) {}
    }
  }
  let pageToken = '';
  if (cfg.fb_page_token_enc && cfg.fb_page_token_iv) {
    try { pageToken = await decryptWhatsappSecret(cfg.fb_page_token_enc, cfg.fb_page_token_iv); } catch (_) {}
  }
  if (!pageToken) pageToken = mainToken;
  let threadsToken = '';
  if (cfg.threads_token_enc && cfg.threads_token_iv) {
    try { threadsToken = await decryptWhatsappSecret(cfg.threads_token_enc, cfg.threads_token_iv); } catch (_) {}
  }
  if (!threadsToken) threadsToken = mainToken;
  return { mainToken, pageToken, threadsToken, ver: cleanGraphVersion(cfg.graph_version || 'v21.0') };
}

async function runHourlyBatchForAllConfigs() {
  const { data: configs } = await db
    .from('social_meta_config')
    .select('*')
    .eq('enabled', true)
    .limit(50);

  let accountsRun = 0;
  let totalReplied = 0;
  let totalDmSent = 0;

  for (const cfg of (configs || [])) {
    const intervalMin = Math.max(60, Number(cfg.monitor_interval_min || 60) || 60);
    if (cfg.last_polled_at) {
      const elapsed = Date.now() - new Date(cfg.last_polled_at).getTime();
      if (elapsed < (intervalMin - 2) * 60 * 1000) continue;
    }
    const { mainToken, pageToken, threadsToken, ver } = await resolveCfgTokens(cfg);
    if (!mainToken && !pageToken && !threadsToken) continue;
    accountsRun++;

    const enqueue = async (platform: SocialPlatform, postId: string, caption: string, comments: any[]) => {
      for (const c of comments) {
        const { data: ex } = await db
          .from('social_meta_comments')
          .select('id, status')
          .eq('device_id', cfg.device_id)
          .eq('owner_email', cfg.owner_email)
          .eq('platform', platform)
          .eq('remote_comment_id', c.remote_comment_id)
          .maybeSingle();
        if (ex) continue;
        await db.from('social_meta_comments').upsert({
          device_id: cfg.device_id,
          owner_email: cfg.owner_email,
          platform,
          remote_post_id: postId,
          post_caption: caption.slice(0, 500),
          remote_comment_id: c.remote_comment_id,
          author_id: c.author_id || '',
          author_name: c.author_name || '',
          comment_text: c.text || '',
          status: 'pending',
          commented_at: c.created_time || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }, { onConflict: 'device_id,owner_email,platform,remote_comment_id' });
      }
    };

    if (cfg.fb_page_id && (pageToken || mainToken)) {
      const posts = await fetchFacebookPosts(cfg.fb_page_id, pageToken || mainToken, 6, ver);
      for (const p of posts) {
        const cs = await fetchFacebookComments(p.remote_post_id, pageToken || mainToken, cfg.fb_page_id, 15, ver);
        await enqueue('facebook', p.remote_post_id, p.caption, cs);
      }
    }
    if (cfg.ig_account_id && (mainToken || pageToken)) {
      const posts = await fetchInstagramMedia(cfg.ig_account_id, mainToken || pageToken, 6, ver);
      for (const p of posts) {
        const cs = await fetchInstagramComments(p.remote_post_id, mainToken || pageToken, cfg.ig_username || '', 15, ver);
        await enqueue('instagram', p.remote_post_id, p.caption, cs);
      }
    }
    if (cfg.threads_user_id && (threadsToken || mainToken)) {
      const posts = await fetchThreadsPosts(cfg.threads_user_id, threadsToken || mainToken, 6);
      for (const p of posts) {
        const cs = await fetchThreadsReplies(p.remote_post_id, threadsToken || mainToken, cfg.threads_username || '', 15);
        await enqueue('threads', p.remote_post_id, p.caption, cs);
      }
    }

    if (cfg.auto_reply_comments !== false) {
      const { data: pending } = await db
        .from('social_meta_comments')
        .select('*')
        .eq('device_id', cfg.device_id)
        .eq('owner_email', cfg.owner_email)
        .eq('status', 'pending')
        .limit(25);
      for (const row of (pending || [])) {
        const flow = await executeCommentMessengerReplyFlow({
          platform: row.platform as SocialPlatform,
          commentId: row.remote_comment_id,
          authorName: row.author_name || '',
          commentText: row.comment_text || '',
          postCaption: row.post_caption || '',
          fbPageId: cfg.fb_page_id || '',
          igAccountId: cfg.ig_account_id || '',
          threadsUserId: cfg.threads_user_id || '',
          pageToken: pageToken || mainToken,
          mainToken: mainToken || pageToken,
          threadsToken: threadsToken || mainToken,
          graphVersion: ver,
          sendDm: cfg.send_dm_on_comment !== false,
          publicNoticeTemplate: String(cfg.public_comment_notice || DEFAULT_PUBLIC_NOTICE),
          replyPrompt: cfg.reply_prompt || '',
        });
        await db.from('social_meta_comments').update({
          reply_text: flow.publicReplyText,
          reply_comment_id: flow.publicReplyId,
          dm_sent: flow.dmSent,
          dm_text: flow.dmText,
          dm_message_id: flow.dmMessageId,
          dm_error: flow.dmError,
          status: flow.ok ? 'replied' : 'error',
          error: flow.error,
          replied_at: flow.ok ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        }).eq('id', row.id);
        if (flow.ok) {
          totalReplied++;
          if (flow.dmSent) totalDmSent++;
        }
      }
    }

    await db.from('social_meta_config').update({ last_polled_at: new Date().toISOString() }).eq('id', cfg.id);
  }

  return { accountsRun, totalReplied, totalDmSent };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

  const url = new URL(req.url);
  if (req.method === 'GET') {
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token') || '';
    const challenge = url.searchParams.get('hub.challenge') || '';
    if (mode !== 'subscribe' || !token) return new Response('Forbidden', { status: 403 });
    const envTok = String(Deno.env.get('META_SOCIAL_VERIFY_TOKEN') || Deno.env.get('WHATSAPP_VERIFY_TOKEN') || '').trim();
    if (envTok && token === envTok) return new Response(challenge, { status: 200 });
    const { data } = await db.from('social_meta_config').select('id').eq('verify_token', token).limit(1);
    if (Array.isArray(data) && data.length > 0) return new Response(challenge, { status: 200 });
    return new Response('Forbidden', { status: 403 });
  }

  if (req.method !== 'POST') return json({ ok: false, error: 'method not allowed' }, 405);

  // Gatilho do ciclo horario (pg_cron / scheduler externo com segredo de servico)
  if (url.searchParams.get('cron') === 'hourly') {
    const cronSecret = String(Deno.env.get('META_SOCIAL_CRON_SECRET') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '').trim();
    const gotAuth = String(req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!cronSecret || gotAuth !== cronSecret) {
      return json({ ok: false, error: 'unauthorized cron trigger' }, 401);
    }
    const res = await runHourlyBatchForAllConfigs();
    return json({ ok: true, mode: 'hourly_batch', ...res });
  }

  const rawBody = await req.text();
  let payload: any = {};
  try {
    payload = JSON.parse(rawBody);
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  const obj = String(payload?.object || '').toLowerCase();
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  const sigHeader = req.headers.get('x-hub-signature-256') || '';
  let queued = 0;

  for (const entry of entries) {
    const accountId = String(entry?.id || '').trim();
    if (!accountId) continue;

    const { data: configs } = await db
      .from('social_meta_config')
      .select('*')
      .eq('enabled', true)
      .or(obj === 'instagram' ? `ig_account_id.eq.${accountId}` : `fb_page_id.eq.${accountId}`)
      .limit(5);

    for (const cfg of (configs || [])) {
      if (cfg.app_secret_enc && cfg.app_secret_iv) {
        try {
          const sec = await decryptWhatsappSecret(cfg.app_secret_enc, cfg.app_secret_iv);
          if (!(await verifyMetaSignature(rawBody, sigHeader, sec))) continue;
        } catch (_) {
          continue;
        }
      }

      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const ch of changes) {
        const field = String(ch?.field || '').toLowerCase();
        const val = ch?.value || {};
        let platform: SocialPlatform | null = null;
        let commentId = '';
        let postId = '';
        let authorId = '';
        let authorName = '';
        let commentText = '';

        if (obj === 'page' && field === 'feed' && val?.item === 'comment' && val?.verb === 'add') {
          platform = 'facebook';
          commentId = String(val?.comment_id || '').trim();
          postId = String(val?.post_id || '').trim();
          authorId = String(val?.from?.id || '').trim();
          authorName = String(val?.from?.name || 'Usuario Facebook').trim();
          commentText = String(val?.message || '').trim();
          if (authorId && authorId === String(cfg.fb_page_id || '')) continue;
        } else if (obj === 'instagram' && field === 'comments') {
          platform = 'instagram';
          commentId = String(val?.id || '').trim();
          postId = String(val?.media?.id || '').trim();
          authorId = String(val?.from?.id || '').trim();
          authorName = String(val?.from?.username || 'usuario_ig').trim();
          commentText = String(val?.text || '').trim();
          if (cfg.ig_username && authorName.toLowerCase() === String(cfg.ig_username).toLowerCase()) continue;
        }
        if (!platform || !commentId || !commentText) continue;

        // Enfileira como pending para ser respondido no ciclo de 1 hora (Messenger/Direct + aviso no comentario)
        const { data: ex } = await db
          .from('social_meta_comments')
          .select('id, status')
          .eq('device_id', cfg.device_id)
          .eq('owner_email', cfg.owner_email)
          .eq('platform', platform)
          .eq('remote_comment_id', commentId)
          .maybeSingle();
        if (ex && (ex.status === 'replied' || ex.status === 'ignored')) continue;

        await db.from('social_meta_comments').upsert({
          device_id: cfg.device_id,
          owner_email: cfg.owner_email,
          platform,
          remote_post_id: postId || 'unknown',
          remote_comment_id: commentId,
          author_id: authorId,
          author_name: authorName,
          comment_text: commentText.slice(0, 1200),
          status: 'pending',
          commented_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }, { onConflict: 'device_id,owner_email,platform,remote_comment_id' });

        await log(cfg.device_id, 'info', `meta social comentario ${platform} enfileirado (ciclo 1h)`, {
          owner: cfg.owner_email,
          comment_id: commentId,
          author: authorName,
        });
        queued++;
      }
    }
  }

  return json({ ok: true, queued, mode: 'hourly_queue' });
});
