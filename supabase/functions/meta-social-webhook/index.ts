// meta-social-webhook: webhook oficial em tempo real da Meta para comentarios do Facebook (feed) e Instagram (comments).
// Deploy com --no-verify-jwt (a Meta chama este endpoint diretamente).
// Ao receber um novo comentario em qualquer postagem do Facebook ou Instagram, registra no banco e,
// se auto_reply_comments estiver ativo, gera resposta com IA e publica automaticamente.

import { cors, db, json, log } from '../_shared/util.ts';
import { cleanGraphVersion, decryptWhatsappSecret } from '../_shared/whatsapp.ts';
import {
  generateSocialCommentReply,
  replyFacebookComment,
  replyInstagramComment,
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

  // Verificacao GET do Webhook no Meta Developers
  if (req.method === 'GET') {
    const url = new URL(req.url);
    const mode = url.searchParams.get('hub.mode');
    const token = url.searchParams.get('hub.verify_token') || '';
    const challenge = url.searchParams.get('hub.challenge') || '';
    if (mode !== 'subscribe' || !token) return new Response('Forbidden', { status: 403 });
    const envTok = String(Deno.env.get('META_SOCIAL_VERIFY_TOKEN') || Deno.env.get('WHATSAPP_VERIFY_TOKEN') || '').trim();
    if (envTok && token === envTok) return new Response(challenge, { status: 200 });
    const { data } = await db
      .from('social_meta_config')
      .select('id')
      .eq('verify_token', token)
      .limit(1);
    if (Array.isArray(data) && data.length > 0) {
      return new Response(challenge, { status: 200 });
    }
    return new Response('Forbidden', { status: 403 });
  }

  if (req.method !== 'POST') return json({ ok: false, error: 'method not allowed' }, 405);

  const rawBody = await req.text();
  let payload: any = {};
  try {
    payload = JSON.parse(rawBody);
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  const obj = String(payload?.object || '').toLowerCase(); // 'page' (Facebook) | 'instagram'
  const entries = Array.isArray(payload?.entry) ? payload.entry : [];
  const sigHeader = req.headers.get('x-hub-signature-256') || '';
  let processed = 0;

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
      const ver = cleanGraphVersion(cfg.graph_version || 'v21.0');

      const changes = Array.isArray(entry?.changes) ? entry.changes : [];
      for (const ch of changes) {
        const field = String(ch?.field || '').toLowerCase();
        const val = ch?.value || {};

        let platform: 'facebook' | 'instagram' | null = null;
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

        const { data: existing } = await db
          .from('social_meta_comments')
          .select('id, status')
          .eq('device_id', cfg.device_id)
          .eq('owner_email', cfg.owner_email)
          .eq('platform', platform)
          .eq('remote_comment_id', commentId)
          .maybeSingle();
        if (existing && existing.status === 'replied') continue;

        let status = 'pending';
        let replyText = '';
        let replyId = '';
        let errTxt = '';

        if (cfg.auto_reply_comments !== false && (pageToken || mainToken)) {
          replyText = await generateSocialCommentReply(commentText, authorName, '', platform, cfg.reply_prompt || '');
          const repRes = platform === 'facebook'
            ? await replyFacebookComment(commentId, pageToken || mainToken, replyText, ver)
            : await replyInstagramComment(commentId, mainToken || pageToken, replyText, ver);
          if (repRes.ok) {
            status = 'replied';
            replyId = repRes.replyId || '';
          } else {
            status = 'error';
            errTxt = repRes.error || 'Falha ao responder via webhook';
          }
        }

        await db.from('social_meta_comments').upsert({
          device_id: cfg.device_id,
          owner_email: cfg.owner_email,
          platform,
          remote_post_id: postId || 'unknown',
          remote_comment_id: commentId,
          author_id: authorId,
          author_name: authorName,
          comment_text: commentText.slice(0, 1200),
          reply_text: replyText,
          reply_comment_id: replyId,
          status,
          error: errTxt,
          commented_at: new Date().toISOString(),
          replied_at: status === 'replied' ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'device_id,owner_email,platform,remote_comment_id' });

        await log(cfg.device_id, status === 'error' ? 'warn' : 'info', `meta social comentario ${platform} (${status})`, {
          owner: cfg.owner_email,
          comment_id: commentId,
          author: authorName,
          error: errTxt || undefined,
        });
        processed++;
      }
    }
  }

  return json({ ok: true, processed });
});
