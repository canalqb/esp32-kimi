// meta-social: gerenciamento, publicacao e monitoramento horario (1h) de comentarios do Facebook, Instagram e Threads.
// Fluxo de atendimento a comentarios: responde o comentario avisando que enviou mensagem no Messenger/Direct
// e envia o conteudo completo via Meta Private Replies API (Messenger / Instagram Direct).

import { authDevice, cors, db, json, log, randomToken } from '../_shared/util.ts';
import { cleanClientId, getDriveAuth } from '../_shared/drive.ts';
import {
  cleanGraphVersion,
  decryptWhatsappSecret,
  encryptWhatsappSecret,
  maskSecret,
} from '../_shared/whatsapp.ts';
import {
  DEFAULT_PUBLIC_NOTICE,
  discoverMetaPagesAndInstagram,
  executeCommentMessengerReplyFlow,
  fetchFacebookComments,
  fetchFacebookPosts,
  fetchInstagramComments,
  fetchInstagramMedia,
  fetchThreadsPosts,
  fetchThreadsReplies,
  publishFacebookPost,
  publishInstagramPost,
  publishThreadsPost,
  type SocialPlatform,
} from '../_shared/meta_social.ts';

function socialWebhookUrl(): string {
  const base = String(Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '');
  return base ? `${base}/functions/v1/meta-social-webhook` : '';
}

function sanitizeConfig(row: any, ownerEmail: string) {
  if (!row) {
    return {
      configured: false,
      enabled: false,
      owner_email: ownerEmail,
      reuse_whatsapp_token: true,
      has_access_token: false,
      access_token_hint: '',
      has_app_secret: false,
      app_secret_hint: '',
      verify_token: '',
      graph_version: 'v21.0',
      fb_page_id: '',
      fb_page_name: '',
      has_fb_page_token: false,
      ig_account_id: '',
      ig_username: '',
      threads_user_id: '',
      threads_username: '',
      has_threads_token: false,
      threads_token_hint: '',
      auto_reply_comments: true,
      send_dm_on_comment: true,
      monitor_interval_min: 60,
      public_comment_notice: DEFAULT_PUBLIC_NOTICE,
      reply_prompt: 'Responda comentarios de forma cordial, objetiva, util e em portugues do Brasil, representando o canal sem inventar informacoes.',
      webhook_url: socialWebhookUrl(),
      last_polled_at: '',
    };
  }
  return {
    configured: !!(row.fb_page_id || row.ig_account_id || row.threads_user_id || row.access_token_enc || row.reuse_whatsapp_token),
    enabled: !!row.enabled,
    owner_email: ownerEmail,
    reuse_whatsapp_token: row.reuse_whatsapp_token !== false,
    has_access_token: !!row.access_token_enc,
    access_token_hint: String(row.access_token_hint || ''),
    has_app_secret: !!row.app_secret_enc,
    app_secret_hint: String(row.app_secret_hint || ''),
    verify_token: String(row.verify_token || ''),
    graph_version: cleanGraphVersion(row.graph_version),
    fb_page_id: String(row.fb_page_id || ''),
    fb_page_name: String(row.fb_page_name || ''),
    has_fb_page_token: !!row.fb_page_token_enc,
    ig_account_id: String(row.ig_account_id || ''),
    ig_username: String(row.ig_username || ''),
    threads_user_id: String(row.threads_user_id || ''),
    threads_username: String(row.threads_username || ''),
    has_threads_token: !!row.threads_token_enc,
    threads_token_hint: String(row.threads_token_hint || ''),
    auto_reply_comments: row.auto_reply_comments !== false,
    send_dm_on_comment: row.send_dm_on_comment !== false,
    monitor_interval_min: Math.max(60, Number(row.monitor_interval_min || 60) || 60),
    public_comment_notice: String(row.public_comment_notice || DEFAULT_PUBLIC_NOTICE),
    reply_prompt: String(row.reply_prompt || ''),
    webhook_url: socialWebhookUrl(),
    last_polled_at: row.last_polled_at || '',
  };
}

async function resolveMetaTokens(deviceId: string, ownerEmail: string) {
  const { data: cfg } = await db
    .from('social_meta_config')
    .select('*')
    .eq('device_id', deviceId)
    .eq('owner_email', ownerEmail)
    .maybeSingle();

  let mainToken = '';
  if (cfg?.access_token_enc && cfg?.access_token_iv) {
    try { mainToken = await decryptWhatsappSecret(cfg.access_token_enc, cfg.access_token_iv); } catch (_) {}
  }
  if (!mainToken && (!cfg || cfg.reuse_whatsapp_token !== false)) {
    const { data: wa } = await db
      .from('whatsapp_config')
      .select('access_token_enc, access_token_iv')
      .eq('device_id', deviceId)
      .eq('owner_email', ownerEmail)
      .maybeSingle();
    if (wa?.access_token_enc && wa?.access_token_iv) {
      try { mainToken = await decryptWhatsappSecret(wa.access_token_enc, wa.access_token_iv); } catch (_) {}
    }
  }

  let pageToken = '';
  if (cfg?.fb_page_token_enc && cfg?.fb_page_token_iv) {
    try { pageToken = await decryptWhatsappSecret(cfg.fb_page_token_enc, cfg.fb_page_token_iv); } catch (_) {}
  }
  if (!pageToken) pageToken = mainToken;

  let threadsToken = '';
  if (cfg?.threads_token_enc && cfg?.threads_token_iv) {
    try { threadsToken = await decryptWhatsappSecret(cfg.threads_token_enc, cfg.threads_token_iv); } catch (_) {}
  }
  if (!threadsToken) threadsToken = mainToken;

  const ver = cleanGraphVersion(cfg?.graph_version || 'v21.0');
  return { cfg: cfg || null, mainToken, pageToken, threadsToken, ver };
}

async function loadState(deviceId: string, ownerEmail: string) {
  const [{ data: cfg }, { data: posts }, { data: comments }, { data: lastCron }] = await Promise.all([
    db.from('social_meta_config').select('*').eq('device_id', deviceId).eq('owner_email', ownerEmail).maybeSingle(),
    db.from('social_meta_posts').select('*').eq('device_id', deviceId).eq('owner_email', ownerEmail).order('published_at', { ascending: false }).limit(25),
    db.from('social_meta_comments').select('*').eq('device_id', deviceId).eq('owner_email', ownerEmail).order('commented_at', { ascending: false }).limit(60),
    db.from('social_meta_cron_runs').select('id,started_at,finished_at,trigger_source,accounts_scanned,posts_scanned,new_comments,replied_count,dm_sent_count,summary').order('started_at', { ascending: false }).limit(1).maybeSingle(),
  ]);
  return {
    config: sanitizeConfig(cfg, ownerEmail),
    posts: posts || [],
    comments: comments || [],
    cron_status: {
      active: true,
      schedule: '0 * * * *',
      interval_min: 60,
      last_run: lastCron || null,
    },
  };
}

function timingSafeEqualStr(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function runSocialCommentsScanForAccount(
  deviceId: string,
  ownerEmail: string,
  opts: { autoReply?: boolean; respectInterval?: boolean } = {},
) {
  const { cfg, mainToken, pageToken, threadsToken, ver } = await resolveMetaTokens(deviceId, ownerEmail);
  if (!cfg) {
    return {
      ok: false,
      skipped: false,
      error: 'Configure Facebook, Instagram e Threads primeiro.',
      posts_scanned: 0,
      new_comments: 0,
      replied_count: 0,
      dm_sent_count: 0,
      errors: [] as string[],
      message: 'Configure Facebook, Instagram e Threads primeiro.',
    };
  }

  const intervalMin = Math.max(60, Number(cfg.monitor_interval_min || 60) || 60);
  // Tolerancia de 5 min no cron horario (55 min) para evitar pular um tick por jitter de segundos do pg_cron
  const effectiveMs = Math.max(55, intervalMin - 5) * 60 * 1000;
  if (opts.respectInterval && cfg.last_polled_at) {
    const elapsedMs = Date.now() - new Date(cfg.last_polled_at).getTime();
    if (elapsedMs >= 0 && elapsedMs < effectiveMs) {
      const waitMin = Math.max(1, Math.ceil((intervalMin * 60 * 1000 - elapsedMs) / 60000));
      return {
        ok: true,
        skipped: true,
        error: '',
        posts_scanned: 0,
        new_comments: 0,
        replied_count: 0,
        dm_sent_count: 0,
        errors: [] as string[],
        message: `Ciclo de 1 hora respeitado: proxima execucao automatica em ~${waitMin} min.`,
      };
    }
  }

  const doReply = opts.autoReply !== undefined ? opts.autoReply : (cfg.auto_reply_comments !== false);
  const sendDm = cfg.send_dm_on_comment !== false;
  const publicNotice = String(cfg.public_comment_notice || DEFAULT_PUBLIC_NOTICE);

  let postsScanned = 0;
  let newComments = 0;
  let repliedCount = 0;
  let dmSentCount = 0;
  const errors: string[] = [];

  const upsertAndMaybeReply = async (
    platform: SocialPlatform,
    postId: string,
    postCaption: string,
    comments: Array<{ remote_comment_id: string; author_id: string; author_name: string; text: string; created_time: string }>,
  ) => {
    for (const c of comments) {
      const { data: ex } = await db
        .from('social_meta_comments')
        .select('id, status')
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .eq('platform', platform)
        .eq('remote_comment_id', c.remote_comment_id)
        .maybeSingle();
      if (ex && (ex.status === 'replied' || ex.status === 'ignored')) continue;
      if (!ex) newComments++;

      let status = ex?.status || 'pending';
      let replyText = '';
      let replyId = '';
      let dmSent = false;
      let dmText = '';
      let dmMessageId = '';
      let dmError = '';
      let errTxt = '';

      if (doReply) {
        const flow = await executeCommentMessengerReplyFlow({
          platform,
          commentId: c.remote_comment_id,
          authorName: c.author_name,
          commentText: c.text,
          postCaption,
          fbPageId: cfg.fb_page_id || '',
          igAccountId: cfg.ig_account_id || '',
          threadsUserId: cfg.threads_user_id || '',
          pageToken: pageToken || mainToken,
          mainToken: mainToken || pageToken,
          threadsToken: threadsToken || mainToken,
          graphVersion: ver,
          sendDm,
          publicNoticeTemplate: publicNotice,
          replyPrompt: cfg.reply_prompt || '',
        });
        replyText = flow.publicReplyText;
        replyId = flow.publicReplyId;
        dmSent = flow.dmSent;
        dmText = flow.dmText;
        dmMessageId = flow.dmMessageId;
        dmError = flow.dmError;
        errTxt = flow.error;
        if (flow.ok) {
          status = 'replied';
          repliedCount++;
          if (dmSent) dmSentCount++;
        } else {
          status = 'error';
          errors.push(`${platform}/${c.remote_comment_id}: ${errTxt}`);
        }
      }

      await db.from('social_meta_comments').upsert({
        device_id: deviceId,
        owner_email: ownerEmail,
        platform,
        remote_post_id: postId,
        post_caption: postCaption.slice(0, 500),
        remote_comment_id: c.remote_comment_id,
        author_id: c.author_id,
        author_name: c.author_name,
        comment_text: c.text,
        reply_text: replyText,
        reply_comment_id: replyId,
        dm_sent: dmSent,
        dm_text: dmText,
        dm_message_id: dmMessageId,
        dm_error: dmError,
        status,
        error: errTxt,
        commented_at: c.created_time || new Date().toISOString(),
        replied_at: status === 'replied' ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'device_id,owner_email,platform,remote_comment_id' });
    }
  };

  if (cfg.fb_page_id && (pageToken || mainToken)) {
    const fbPosts = await fetchFacebookPosts(cfg.fb_page_id, pageToken || mainToken, 8, ver);
    for (const p of fbPosts) {
      postsScanned++;
      await db.from('social_meta_posts').upsert({
        device_id: deviceId, owner_email: ownerEmail, platform: 'facebook',
        remote_post_id: p.remote_post_id, caption: p.caption, permalink: p.permalink,
        status: 'synced', published_at: p.created_time,
      }, { onConflict: 'device_id,owner_email,platform,remote_post_id' });
      const fbComments = await fetchFacebookComments(p.remote_post_id, pageToken || mainToken, cfg.fb_page_id, 20, ver);
      await upsertAndMaybeReply('facebook', p.remote_post_id, p.caption, fbComments);
    }
  }

  if (cfg.ig_account_id && (mainToken || pageToken)) {
    const igPosts = await fetchInstagramMedia(cfg.ig_account_id, mainToken || pageToken, 8, ver);
    for (const p of igPosts) {
      postsScanned++;
      await db.from('social_meta_posts').upsert({
        device_id: deviceId, owner_email: ownerEmail, platform: 'instagram',
        remote_post_id: p.remote_post_id, caption: p.caption, permalink: p.permalink,
        status: 'synced', published_at: p.created_time,
      }, { onConflict: 'device_id,owner_email,platform,remote_post_id' });
      const igComments = await fetchInstagramComments(p.remote_post_id, mainToken || pageToken, cfg.ig_username || '', 20, ver);
      await upsertAndMaybeReply('instagram', p.remote_post_id, p.caption, igComments);
    }
  }

  if (cfg.threads_user_id && (threadsToken || mainToken)) {
    const thPosts = await fetchThreadsPosts(cfg.threads_user_id, threadsToken || mainToken, 8);
    for (const p of thPosts) {
      postsScanned++;
      await db.from('social_meta_posts').upsert({
        device_id: deviceId, owner_email: ownerEmail, platform: 'threads',
        remote_post_id: p.remote_post_id, caption: p.caption, permalink: p.permalink,
        status: 'synced', published_at: p.created_time,
      }, { onConflict: 'device_id,owner_email,platform,remote_post_id' });
      const thComments = await fetchThreadsReplies(p.remote_post_id, threadsToken || mainToken, cfg.threads_username || '', 20);
      await upsertAndMaybeReply('threads', p.remote_post_id, p.caption, thComments);
    }
  }

  // Tambem processa quaisquer comentarios pendentes recebidos via webhook na ultima hora
  if (doReply) {
    const { data: pendRows } = await db
      .from('social_meta_comments')
      .select('*')
      .eq('device_id', deviceId)
      .eq('owner_email', ownerEmail)
      .eq('status', 'pending')
      .limit(30);
    for (const row of (pendRows || [])) {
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
        sendDm,
        publicNoticeTemplate: publicNotice,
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
        repliedCount++;
        if (flow.dmSent) dmSentCount++;
      } else {
        errors.push(`${row.platform}/${row.remote_comment_id}: ${flow.error}`);
      }
    }
  }

  await db
    .from('social_meta_config')
    .update({ last_polled_at: new Date().toISOString() })
    .eq('device_id', deviceId)
    .eq('owner_email', ownerEmail);

  return {
    ok: true,
    skipped: false,
    error: '',
    posts_scanned: postsScanned,
    new_comments: newComments,
    replied_count: repliedCount,
    dm_sent_count: dmSentCount,
    errors,
    message: `Varredura concluida (ciclo 1h): ${postsScanned} post(s), ${newComments} novo(s), ${repliedCount} respondido(s), ${dmSentCount} enviado(s) no Messenger/Direct.`,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);

  let body: any = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  // Disparo automatico horario do servidor via pg_cron + pg_net (autenticado por x-cron-token interno)
  const cronHeader = String(req.headers.get('x-cron-token') || '').trim();
  const rawAction = String(body.action || 'get').trim().toLowerCase();
  if (cronHeader && rawAction === 'cron_sync_all') {
    const { data: tokRow } = await db
      .from('system_cron_tokens')
      .select('token')
      .eq('name', 'meta_social_hourly')
      .maybeSingle();
    if (!tokRow?.token || !timingSafeEqualStr(cronHeader, String(tokRow.token))) {
      return json({ ok: false, error: 'cron token invalido' }, 401);
    }

    const startedAt = new Date().toISOString();
    const triggerSource = String(body.trigger_source || 'pg_cron').slice(0, 40);
    const respectInterval = body.respect_interval !== false;
    const { data: configs } = await db
      .from('social_meta_config')
      .select('device_id, owner_email, fb_page_id, ig_account_id, threads_user_id')
      .eq('enabled', true);

    let accountsScanned = 0;
    let postsScanned = 0;
    let newComments = 0;
    let repliedCount = 0;
    let dmSentCount = 0;
    const allErrors: string[] = [];

    for (const row of (configs || [])) {
      if (!row.fb_page_id && !row.ig_account_id && !row.threads_user_id) continue;
      accountsScanned++;
      try {
        const res = await runSocialCommentsScanForAccount(
          String(row.device_id || ''),
          String(row.owner_email || '').toLowerCase(),
          { autoReply: undefined, respectInterval },
        );
        postsScanned += res.posts_scanned;
        newComments += res.new_comments;
        repliedCount += res.replied_count;
        dmSentCount += res.dm_sent_count;
        if (res.errors.length) allErrors.push(...res.errors.slice(0, 10));
        if (!res.ok && res.error) allErrors.push(`${row.owner_email}: ${res.error}`);
      } catch (err) {
        allErrors.push(`${row.owner_email}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const summary = accountsScanned
      ? `Ciclo 1h automatico: ${accountsScanned} conta(s), ${postsScanned} post(s), ${newComments} novo(s), ${repliedCount} respondido(s), ${dmSentCount} DM(s).`
      : 'Ciclo 1h automatico: nenhuma conta Meta Social ativa configurada ainda.';

    await db.from('social_meta_cron_runs').insert({
      started_at: startedAt,
      finished_at: new Date().toISOString(),
      trigger_source: triggerSource,
      accounts_scanned: accountsScanned,
      posts_scanned: postsScanned,
      new_comments: newComments,
      replied_count: repliedCount,
      dm_sent_count: dmSentCount,
      errors: allErrors.slice(0, 30),
      summary,
    });

    await log(null, 'meta_social_cron_hourly', {
      trigger_source: triggerSource,
      accounts_scanned: accountsScanned,
      posts_scanned: postsScanned,
      new_comments: newComments,
      replied_count: repliedCount,
      dm_sent_count: dmSentCount,
      errors_count: allErrors.length,
    });

    return json({
      ok: true,
      accounts_scanned: accountsScanned,
      posts_scanned: postsScanned,
      new_comments: newComments,
      replied_count: repliedCount,
      dm_sent_count: dmSentCount,
      errors: allErrors.slice(0, 20),
      summary,
    });
  }

  const auth = await authDevice(req);
  if (!auth.ok) return json({ ok: false, error: auth.error }, 401);
  const deviceId = auth.device_id;

  const cid = cleanClientId(body.client_id);
  if (!cid) return json({ ok: false, error: 'client_id obrigatorio' }, 400);
  const drv = await getDriveAuth(deviceId, cid);
  if (!drv.ok || !drv.account_email) {
    return json({ ok: false, error: 'Conecte o Google Drive primeiro.' }, 401);
  }
  const ownerEmail = drv.account_email.toLowerCase();
  const action = rawAction;

  try {
    if (action === 'get') {
      const st = await loadState(deviceId, ownerEmail);
      return json({ ok: true, owner_email: ownerEmail, ...st });
    }

    if (action === 'save_config') {
      const { data: existing } = await db
        .from('social_meta_config')
        .select('*')
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();

      const verifyToken = (body.rotate_verify_token || !existing?.verify_token)
        ? `cqb_meta_${randomToken(18)}`
        : String(existing.verify_token);

      let accEnc = existing?.access_token_enc || '';
      let accIv = existing?.access_token_iv || '';
      let accHint = existing?.access_token_hint || '';
      const rawTok = String(body.access_token || '').trim();
      if (rawTok) {
        const enc = await encryptWhatsappSecret(rawTok);
        accEnc = enc.ciphertext; accIv = enc.iv; accHint = maskSecret(rawTok);
      }

      let secEnc = existing?.app_secret_enc || '';
      let secIv = existing?.app_secret_iv || '';
      let secHint = existing?.app_secret_hint || '';
      const rawSec = String(body.app_secret || '').trim();
      if (rawSec) {
        const enc = await encryptWhatsappSecret(rawSec);
        secEnc = enc.ciphertext; secIv = enc.iv; secHint = maskSecret(rawSec);
      }

      let pageTokEnc = existing?.fb_page_token_enc || '';
      let pageTokIv = existing?.fb_page_token_iv || '';
      const rawPageTok = String(body.fb_page_token || '').trim();
      if (rawPageTok) {
        const enc = await encryptWhatsappSecret(rawPageTok);
        pageTokEnc = enc.ciphertext; pageTokIv = enc.iv;
      }

      let thrTokEnc = existing?.threads_token_enc || '';
      let thrTokIv = existing?.threads_token_iv || '';
      let thrTokHint = existing?.threads_token_hint || '';
      const rawThrTok = String(body.threads_token || '').trim();
      if (rawThrTok) {
        const enc = await encryptWhatsappSecret(rawThrTok);
        thrTokEnc = enc.ciphertext; thrTokIv = enc.iv; thrTokHint = maskSecret(rawThrTok);
      }

      const row = {
        device_id: deviceId,
        owner_email: ownerEmail,
        enabled: body.enabled !== undefined ? !!body.enabled : (existing ? !!existing.enabled : true),
        reuse_whatsapp_token: body.reuse_whatsapp_token !== undefined ? !!body.reuse_whatsapp_token : (existing?.reuse_whatsapp_token !== false),
        access_token_enc: accEnc,
        access_token_iv: accIv,
        access_token_hint: accHint,
        app_secret_enc: secEnc,
        app_secret_iv: secIv,
        app_secret_hint: secHint,
        verify_token: verifyToken,
        graph_version: cleanGraphVersion(body.graph_version ?? existing?.graph_version ?? 'v21.0'),
        fb_page_id: String(body.fb_page_id ?? existing?.fb_page_id ?? '').trim().slice(0, 80),
        fb_page_name: String(body.fb_page_name ?? existing?.fb_page_name ?? '').trim().slice(0, 120),
        fb_page_token_enc: pageTokEnc,
        fb_page_token_iv: pageTokIv,
        ig_account_id: String(body.ig_account_id ?? existing?.ig_account_id ?? '').trim().slice(0, 80),
        ig_username: String(body.ig_username ?? existing?.ig_username ?? '').trim().slice(0, 120),
        threads_user_id: String(body.threads_user_id ?? existing?.threads_user_id ?? '').trim().slice(0, 80),
        threads_username: String(body.threads_username ?? existing?.threads_username ?? '').trim().slice(0, 120),
        threads_token_enc: thrTokEnc,
        threads_token_iv: thrTokIv,
        threads_token_hint: thrTokHint,
        auto_reply_comments: body.auto_reply_comments !== undefined ? !!body.auto_reply_comments : (existing?.auto_reply_comments !== false),
        send_dm_on_comment: body.send_dm_on_comment !== undefined ? !!body.send_dm_on_comment : (existing?.send_dm_on_comment !== false),
        monitor_interval_min: Math.max(60, Math.min(1440, Number(body.monitor_interval_min ?? existing?.monitor_interval_min ?? 60) || 60)),
        public_comment_notice: String(body.public_comment_notice ?? existing?.public_comment_notice ?? DEFAULT_PUBLIC_NOTICE).trim().slice(0, 600) || DEFAULT_PUBLIC_NOTICE,
        reply_prompt: String(body.reply_prompt ?? existing?.reply_prompt ?? '').trim().slice(0, 1500),
        updated_at: new Date().toISOString(),
      };

      const { error } = await db.from('social_meta_config').upsert(row, { onConflict: 'device_id,owner_email' });
      if (error) return json({ ok: false, error: `Falha ao salvar configuracao Meta Social: ${error.message}` }, 500);
      const st = await loadState(deviceId, ownerEmail);
      await log(deviceId, 'info', 'meta social configuracao salva', {
        owner: ownerEmail,
        fb_page_id: row.fb_page_id,
        ig_account_id: row.ig_account_id,
        threads_user_id: row.threads_user_id,
        interval_min: row.monitor_interval_min,
      });
      return json({ ok: true, message: 'Configuracao de Facebook, Instagram e Threads salva!', ...st });
    }

    if (action === 'discover_pages') {
      const overrideTok = String(body.access_token || '').trim();
      const { mainToken, ver } = await resolveMetaTokens(deviceId, ownerEmail);
      const tok = overrideTok || mainToken;
      if (!tok) return json({ ok: false, error: 'Configure o Access Token Meta (ou ative reaproveitar token do WhatsApp) primeiro.' }, 400);
      const disc = await discoverMetaPagesAndInstagram(tok, ver);
      if (!disc.ok) {
        return json({
          ok: false,
          error: `${disc.error} — Confirme que o token Meta possui permissoes pages_show_list, pages_read_engagement, pages_manage_posts, pages_manage_engagement, pages_messaging, instagram_basic, instagram_content_publish, instagram_manage_comments e instagram_manage_messages.`,
        }, 200);
      }
      if (disc.pages.length && body.auto_select !== false) {
        const first = disc.pages[0];
        const ptEnc = first.page_access_token ? await encryptWhatsappSecret(first.page_access_token) : { ciphertext: '', iv: '' };
        const { data: existing } = await db.from('social_meta_config').select('*').eq('device_id', deviceId).eq('owner_email', ownerEmail).maybeSingle();
        await db.from('social_meta_config').upsert({
          device_id: deviceId,
          owner_email: ownerEmail,
          enabled: true,
          reuse_whatsapp_token: existing?.reuse_whatsapp_token !== false,
          verify_token: existing?.verify_token || `cqb_meta_${randomToken(18)}`,
          fb_page_id: first.page_id,
          fb_page_name: first.page_name,
          fb_page_token_enc: ptEnc.ciphertext,
          fb_page_token_iv: ptEnc.iv,
          ig_account_id: first.ig_account_id || existing?.ig_account_id || '',
          ig_username: first.ig_username || existing?.ig_username || '',
          monitor_interval_min: Math.max(60, Number(existing?.monitor_interval_min || 60)),
          updated_at: new Date().toISOString(),
        }, { onConflict: 'device_id,owner_email' });
      }
      const st = await loadState(deviceId, ownerEmail);
      return json({
        ok: true,
        pages: disc.pages.map((p) => ({
          page_id: p.page_id,
          page_name: p.page_name,
          ig_account_id: p.ig_account_id,
          ig_username: p.ig_username,
        })),
        message: disc.pages.length
          ? `${disc.pages.length} pagina(s) Meta localizada(s) e vinculada(s)!`
          : 'Nenhuma pagina do Facebook vinculada a este token Meta.',
        ...st,
      });
    }

    if (action === 'publish') {
      const platform = String(body.platform || 'facebook').trim().toLowerCase();
      const message = String(body.message || body.caption || '').trim();
      const imageUrl = String(body.image_url || body.media_url || '').trim();
      const link = String(body.link || '').trim();
      const { cfg, mainToken, pageToken, threadsToken, ver } = await resolveMetaTokens(deviceId, ownerEmail);
      if (!cfg) return json({ ok: false, error: 'Configure Facebook, Instagram e Threads em Configuracoes primeiro.' }, 400);

      const results: Array<{ platform: string; ok: boolean; post_id?: string; permalink?: string; error?: string }> = [];
      const wantFb = platform === 'facebook' || platform === 'both' || platform === 'all';
      const wantIg = platform === 'instagram' || platform === 'both' || platform === 'all';
      const wantTh = platform === 'threads' || platform === 'all';

      if (wantFb) {
        if (!cfg.fb_page_id) {
          results.push({ platform: 'facebook', ok: false, error: 'ID da Pagina do Facebook nao configurado.' });
        } else {
          const rFb = await publishFacebookPost(cfg.fb_page_id, pageToken || mainToken, message, { imageUrl, link, graphVersion: ver });
          results.push({ platform: 'facebook', ok: rFb.ok, post_id: rFb.postId, permalink: rFb.permalink, error: rFb.error });
          if (rFb.ok && rFb.postId) {
            await db.from('social_meta_posts').upsert({
              device_id: deviceId, owner_email: ownerEmail, platform: 'facebook',
              remote_post_id: rFb.postId, caption: message.slice(0, 1000), media_url: imageUrl,
              permalink: rFb.permalink || '', status: 'published', published_at: new Date().toISOString(),
            }, { onConflict: 'device_id,owner_email,platform,remote_post_id' });
          }
        }
      }
      if (wantIg) {
        if (!cfg.ig_account_id) {
          results.push({ platform: 'instagram', ok: false, error: 'ID da conta Instagram Business nao configurado.' });
        } else {
          const rIg = await publishInstagramPost(cfg.ig_account_id, mainToken || pageToken, message, imageUrl, ver);
          results.push({ platform: 'instagram', ok: rIg.ok, post_id: rIg.postId, permalink: rIg.permalink, error: rIg.error });
          if (rIg.ok && rIg.postId) {
            await db.from('social_meta_posts').upsert({
              device_id: deviceId, owner_email: ownerEmail, platform: 'instagram',
              remote_post_id: rIg.postId, caption: message.slice(0, 1000), media_url: imageUrl,
              permalink: rIg.permalink || '', status: 'published', published_at: new Date().toISOString(),
            }, { onConflict: 'device_id,owner_email,platform,remote_post_id' });
          }
        }
      }
      if (wantTh) {
        if (!cfg.threads_user_id) {
          results.push({ platform: 'threads', ok: false, error: 'ID do usuario Threads nao configurado.' });
        } else {
          const rTh = await publishThreadsPost(cfg.threads_user_id, threadsToken || mainToken, message, imageUrl);
          results.push({ platform: 'threads', ok: rTh.ok, post_id: rTh.postId, permalink: rTh.permalink, error: rTh.error });
          if (rTh.ok && rTh.postId) {
            await db.from('social_meta_posts').upsert({
              device_id: deviceId, owner_email: ownerEmail, platform: 'threads',
              remote_post_id: rTh.postId, caption: message.slice(0, 1000), media_url: imageUrl,
              permalink: rTh.permalink || '', status: 'published', published_at: new Date().toISOString(),
            }, { onConflict: 'device_id,owner_email,platform,remote_post_id' });
          }
        }
      }

      const anyOk = results.some((x) => x.ok);
      const st = await loadState(deviceId, ownerEmail);
      await log(deviceId, anyOk ? 'info' : 'warn', 'meta social publicacao executada', { owner: ownerEmail, platform, results });
      return json({
        ok: anyOk,
        results,
        message: anyOk
          ? 'Publicacao realizada com sucesso!'
          : (results.map((x) => `${x.platform}: ${x.error}`).join(' | ') || 'Falha ao publicar.'),
        error: anyOk ? undefined : results.map((x) => `${x.platform}: ${x.error}`).join(' | '),
        ...st,
      });
    }

    if (action === 'sync_comments') {
      const autoReply = body.auto_reply !== undefined ? !!body.auto_reply : undefined;
      const respectInterval = !!body.respect_interval;
      const res = await runSocialCommentsScanForAccount(deviceId, ownerEmail, { autoReply, respectInterval });
      if (!res.ok) return json({ ok: false, error: res.error || res.message }, 400);
      const st = await loadState(deviceId, ownerEmail);
      return json({
        ok: true,
        skipped: res.skipped,
        posts_scanned: res.posts_scanned,
        new_comments: res.new_comments,
        replied_count: res.replied_count,
        dm_sent_count: res.dm_sent_count,
        errors: res.errors,
        message: res.message,
        ...st,
      });
    }

    if (action === 'reply_comment') {
      const id = String(body.id || '').trim();
      const manualText = String(body.reply_text || '').trim();
      if (!id) return json({ ok: false, error: 'id do comentario obrigatorio.' }, 400);
      const { data: row } = await db
        .from('social_meta_comments')
        .select('*')
        .eq('id', id)
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail)
        .maybeSingle();
      if (!row) return json({ ok: false, error: 'Comentario nao encontrado.' }, 404);
      const { cfg, mainToken, pageToken, threadsToken, ver } = await resolveMetaTokens(deviceId, ownerEmail);
      const flow = await executeCommentMessengerReplyFlow({
        platform: row.platform as SocialPlatform,
        commentId: row.remote_comment_id,
        authorName: row.author_name || '',
        commentText: row.comment_text || '',
        postCaption: row.post_caption || '',
        fbPageId: cfg?.fb_page_id || '',
        igAccountId: cfg?.ig_account_id || '',
        threadsUserId: cfg?.threads_user_id || '',
        pageToken: pageToken || mainToken,
        mainToken: mainToken || pageToken,
        threadsToken: threadsToken || mainToken,
        graphVersion: ver,
        sendDm: cfg?.send_dm_on_comment !== false,
        publicNoticeTemplate: String(cfg?.public_comment_notice || DEFAULT_PUBLIC_NOTICE),
        replyPrompt: cfg?.reply_prompt || '',
        manualReplyText: manualText,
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
      }).eq('id', id);
      const st = await loadState(deviceId, ownerEmail);
      return json({
        ok: flow.ok,
        dm_sent: flow.dmSent,
        reply_text: flow.publicReplyText,
        message: flow.ok
          ? (flow.dmSent
            ? 'Mensagem enviada no Messenger/Direct e aviso publicado no comentario!'
            : 'Resposta publicada no comentario!' + (flow.dmError ? ` (DM: ${flow.dmError})` : ''))
          : `Falha ao responder: ${flow.error}`,
        error: flow.ok ? undefined : flow.error,
        ...st,
      });
    }

    if (action === 'ignore_comment') {
      const id = String(body.id || '').trim();
      if (!id) return json({ ok: false, error: 'id obrigatorio' }, 400);
      await db.from('social_meta_comments').update({ status: 'ignored', updated_at: new Date().toISOString() }).eq('id', id).eq('device_id', deviceId).eq('owner_email', ownerEmail);
      const st = await loadState(deviceId, ownerEmail);
      return json({ ok: true, message: 'Comentario marcado como ignorado.', ...st });
    }

    return json({ ok: false, error: `acao desconhecida: ${action}` }, 400);
  } catch (e) {
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
