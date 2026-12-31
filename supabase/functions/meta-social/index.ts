// meta-social: gerenciamento, publicacao e monitoramento de comentarios do Facebook e Instagram (Meta Graph API).
// Reaproveita opcionalmente o Access Token Meta ja cadastrado no WhatsApp ou utiliza token proprio cifrado (AES-256-GCM).

import { authDevice, cors, db, json, log, randomToken } from '../_shared/util.ts';
import { cleanClientId, getDriveAuth } from '../_shared/drive.ts';
import {
  cleanGraphVersion,
  decryptWhatsappSecret,
  encryptWhatsappSecret,
  maskSecret,
} from '../_shared/whatsapp.ts';
import {
  discoverMetaPagesAndInstagram,
  fetchFacebookComments,
  fetchFacebookPosts,
  fetchInstagramComments,
  fetchInstagramMedia,
  generateSocialCommentReply,
  publishFacebookPost,
  publishInstagramPost,
  replyFacebookComment,
  replyInstagramComment,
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
      auto_reply_comments: true,
      monitor_interval_min: 10,
      reply_prompt: 'Responda comentarios de forma cordial, objetiva, util e em portugues do Brasil, representando o canal sem inventar informacoes.',
      webhook_url: socialWebhookUrl(),
      last_polled_at: '',
    };
  }
  return {
    configured: !!(row.fb_page_id || row.ig_account_id || row.access_token_enc || row.reuse_whatsapp_token),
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
    auto_reply_comments: row.auto_reply_comments !== false,
    monitor_interval_min: Number(row.monitor_interval_min || 10),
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
    try {
      mainToken = await decryptWhatsappSecret(cfg.access_token_enc, cfg.access_token_iv);
    } catch (_) {}
  }
  if (!mainToken && (!cfg || cfg.reuse_whatsapp_token !== false)) {
    const { data: wa } = await db
      .from('whatsapp_config')
      .select('access_token_enc, access_token_iv, graph_version')
      .eq('device_id', deviceId)
      .eq('owner_email', ownerEmail)
      .maybeSingle();
    if (wa?.access_token_enc && wa?.access_token_iv) {
      try {
        mainToken = await decryptWhatsappSecret(wa.access_token_enc, wa.access_token_iv);
      } catch (_) {}
    }
  }

  let pageToken = '';
  if (cfg?.fb_page_token_enc && cfg?.fb_page_token_iv) {
    try {
      pageToken = await decryptWhatsappSecret(cfg.fb_page_token_enc, cfg.fb_page_token_iv);
    } catch (_) {}
  }
  if (!pageToken) pageToken = mainToken;

  const ver = cleanGraphVersion(cfg?.graph_version || 'v21.0');
  return { cfg: cfg || null, mainToken, pageToken, ver };
}

async function loadState(deviceId: string, ownerEmail: string) {
  const [{ data: cfg }, { data: posts }, { data: comments }] = await Promise.all([
    db.from('social_meta_config').select('*').eq('device_id', deviceId).eq('owner_email', ownerEmail).maybeSingle(),
    db.from('social_meta_posts').select('*').eq('device_id', deviceId).eq('owner_email', ownerEmail).order('published_at', { ascending: false }).limit(20),
    db.from('social_meta_comments').select('*').eq('device_id', deviceId).eq('owner_email', ownerEmail).order('commented_at', { ascending: false }).limit(50),
  ]);
  return {
    config: sanitizeConfig(cfg, ownerEmail),
    posts: posts || [],
    comments: comments || [],
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ ok: false, error: 'use POST' }, 405);

  const auth = await authDevice(req);
  if (!auth.ok) return json({ ok: false, error: auth.error }, 401);
  const deviceId = auth.device_id;

  let body: any = {};
  try {
    body = await req.json();
  } catch (_) {
    return json({ ok: false, error: 'JSON invalido' }, 400);
  }

  const cid = cleanClientId(body.client_id);
  if (!cid) return json({ ok: false, error: 'client_id obrigatorio' }, 400);
  const drv = await getDriveAuth(deviceId, cid);
  if (!drv.ok || !drv.account_email) {
    return json({ ok: false, error: 'Conecte o Google Drive primeiro.' }, 401);
  }
  const ownerEmail = drv.account_email.toLowerCase();
  const action = String(body.action || 'get').trim().toLowerCase();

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
        accEnc = enc.ciphertext;
        accIv = enc.iv;
        accHint = maskSecret(rawTok);
      } else if (body.clear_access_token === true) {
        accEnc = ''; accIv = ''; accHint = '';
      }

      let secEnc = existing?.app_secret_enc || '';
      let secIv = existing?.app_secret_iv || '';
      let secHint = existing?.app_secret_hint || '';
      const rawSec = String(body.app_secret || '').trim();
      if (rawSec) {
        const enc = await encryptWhatsappSecret(rawSec);
        secEnc = enc.ciphertext;
        secIv = enc.iv;
        secHint = maskSecret(rawSec);
      }

      let pageTokEnc = existing?.fb_page_token_enc || '';
      let pageTokIv = existing?.fb_page_token_iv || '';
      const rawPageTok = String(body.fb_page_token || '').trim();
      if (rawPageTok) {
        const enc = await encryptWhatsappSecret(rawPageTok);
        pageTokEnc = enc.ciphertext;
        pageTokIv = enc.iv;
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
        auto_reply_comments: body.auto_reply_comments !== undefined ? !!body.auto_reply_comments : (existing?.auto_reply_comments !== false),
        monitor_interval_min: Math.max(1, Math.min(120, Number(body.monitor_interval_min ?? existing?.monitor_interval_min ?? 10) || 10)),
        reply_prompt: String(body.reply_prompt ?? existing?.reply_prompt ?? '').trim().slice(0, 1500),
        updated_at: new Date().toISOString(),
      };

      const { error } = await db.from('social_meta_config').upsert(row, { onConflict: 'device_id,owner_email' });
      if (error) return json({ ok: false, error: `Falha ao salvar configuracao Meta Social: ${error.message}` }, 500);
      const st = await loadState(deviceId, ownerEmail);
      await log(deviceId, 'info', 'meta social configuracao salva', { owner: ownerEmail, fb_page_id: row.fb_page_id, ig_account_id: row.ig_account_id });
      return json({ ok: true, message: 'Configuracao de Facebook & Instagram salva!', ...st });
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
          error: `${disc.error} — Confirme que o token Meta possui permissoes pages_show_list, pages_read_engagement, pages_manage_posts, pages_manage_engagement, instagram_basic, instagram_content_publish e instagram_manage_comments.`,
        }, 200);
      }
      // Se encontrou pelo menos 1 pagina e ainda nao ha configurada, preenche automaticamente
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
          : 'Nenhuma pagina do Facebook vinculada a este token Meta. Verifique as permissoes pages_show_list / instagram_basic no Meta Developers.',
        ...st,
      });
    }

    if (action === 'publish') {
      const platform = String(body.platform || 'facebook').trim().toLowerCase();
      const message = String(body.message || body.caption || '').trim();
      const imageUrl = String(body.image_url || body.media_url || '').trim();
      const link = String(body.link || '').trim();
      const { cfg, mainToken, pageToken, ver } = await resolveMetaTokens(deviceId, ownerEmail);
      if (!cfg) return json({ ok: false, error: 'Configure Facebook & Instagram em Configuracoes primeiro.' }, 400);

      const results: Array<{ platform: string; ok: boolean; post_id?: string; permalink?: string; error?: string }> = [];
      if (platform === 'facebook' || platform === 'both') {
        if (!cfg.fb_page_id) {
          results.push({ platform: 'facebook', ok: false, error: 'ID da Pagina do Facebook nao configurado.' });
        } else {
          const rFb = await publishFacebookPost(cfg.fb_page_id, pageToken || mainToken, message, { imageUrl, link, graphVersion: ver });
          results.push({ platform: 'facebook', ok: rFb.ok, post_id: rFb.postId, permalink: rFb.permalink, error: rFb.error });
          if (rFb.ok && rFb.postId) {
            await db.from('social_meta_posts').upsert({
              device_id: deviceId,
              owner_email: ownerEmail,
              platform: 'facebook',
              remote_post_id: rFb.postId,
              caption: message.slice(0, 1000),
              media_url: imageUrl,
              permalink: rFb.permalink || '',
              status: 'published',
              published_at: new Date().toISOString(),
            }, { onConflict: 'device_id,owner_email,platform,remote_post_id' });
          }
        }
      }
      if (platform === 'instagram' || platform === 'both') {
        if (!cfg.ig_account_id) {
          results.push({ platform: 'instagram', ok: false, error: 'ID da conta Instagram Business nao configurado.' });
        } else {
          const rIg = await publishInstagramPost(cfg.ig_account_id, mainToken || pageToken, message, imageUrl, ver);
          results.push({ platform: 'instagram', ok: rIg.ok, post_id: rIg.postId, permalink: rIg.permalink, error: rIg.error });
          if (rIg.ok && rIg.postId) {
            await db.from('social_meta_posts').upsert({
              device_id: deviceId,
              owner_email: ownerEmail,
              platform: 'instagram',
              remote_post_id: rIg.postId,
              caption: message.slice(0, 1000),
              media_url: imageUrl,
              permalink: rIg.permalink || '',
              status: 'published',
              published_at: new Date().toISOString(),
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
      const { cfg, mainToken, pageToken, ver } = await resolveMetaTokens(deviceId, ownerEmail);
      if (!cfg) return json({ ok: false, error: 'Configure Facebook & Instagram primeiro.' }, 400);
      const doReply = autoReply !== undefined ? autoReply : (cfg.auto_reply_comments !== false);

      let postsScanned = 0;
      let newComments = 0;
      let repliedCount = 0;
      const errors: string[] = [];

      const processPostComments = async (
        platform: 'facebook' | 'instagram',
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
          let errTxt = '';

          if (doReply) {
            replyText = await generateSocialCommentReply(c.text, c.author_name, postCaption, platform, cfg.reply_prompt || '');
            const repRes = platform === 'facebook'
              ? await replyFacebookComment(c.remote_comment_id, pageToken || mainToken, replyText, ver)
              : await replyInstagramComment(c.remote_comment_id, mainToken || pageToken, replyText, ver);
            if (repRes.ok) {
              status = 'replied';
              replyId = repRes.replyId || '';
              repliedCount++;
            } else {
              status = 'error';
              errTxt = repRes.error || 'Falha ao responder';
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
            device_id: deviceId,
            owner_email: ownerEmail,
            platform: 'facebook',
            remote_post_id: p.remote_post_id,
            caption: p.caption,
            permalink: p.permalink,
            status: 'synced',
            published_at: p.created_time,
          }, { onConflict: 'device_id,owner_email,platform,remote_post_id' });
          const fbComments = await fetchFacebookComments(p.remote_post_id, pageToken || mainToken, cfg.fb_page_id, 20, ver);
          await processPostComments('facebook', p.remote_post_id, p.caption, fbComments);
        }
      }

      if (cfg.ig_account_id && (mainToken || pageToken)) {
        const igPosts = await fetchInstagramMedia(cfg.ig_account_id, mainToken || pageToken, 8, ver);
        for (const p of igPosts) {
          postsScanned++;
          await db.from('social_meta_posts').upsert({
            device_id: deviceId,
            owner_email: ownerEmail,
            platform: 'instagram',
            remote_post_id: p.remote_post_id,
            caption: p.caption,
            permalink: p.permalink,
            status: 'synced',
            published_at: p.created_time,
          }, { onConflict: 'device_id,owner_email,platform,remote_post_id' });
          const igComments = await fetchInstagramComments(p.remote_post_id, mainToken || pageToken, cfg.ig_username || '', 20, ver);
          await processPostComments('instagram', p.remote_post_id, p.caption, igComments);
        }
      }

      await db
        .from('social_meta_config')
        .update({ last_polled_at: new Date().toISOString() })
        .eq('device_id', deviceId)
        .eq('owner_email', ownerEmail);

      const st = await loadState(deviceId, ownerEmail);
      return json({
        ok: true,
        posts_scanned: postsScanned,
        new_comments: newComments,
        replied_count: repliedCount,
        errors,
        message: `Varredura concluida: ${postsScanned} post(s), ${newComments} comentario(s) novo(s), ${repliedCount} respondido(s).`,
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
      const { cfg, mainToken, pageToken, ver } = await resolveMetaTokens(deviceId, ownerEmail);
      const replyText = manualText || await generateSocialCommentReply(
        row.comment_text,
        row.author_name,
        row.post_caption || '',
        row.platform,
        cfg?.reply_prompt || '',
      );
      const repRes = row.platform === 'facebook'
        ? await replyFacebookComment(row.remote_comment_id, pageToken || mainToken, replyText, ver)
        : await replyInstagramComment(row.remote_comment_id, mainToken || pageToken, replyText, ver);
      await db.from('social_meta_comments').update({
        reply_text: replyText,
        reply_comment_id: repRes.replyId || '',
        status: repRes.ok ? 'replied' : 'error',
        error: repRes.ok ? '' : String(repRes.error || 'Falha ao responder'),
        replied_at: repRes.ok ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
      }).eq('id', id);
      const st = await loadState(deviceId, ownerEmail);
      return json({
        ok: repRes.ok,
        reply_text: replyText,
        message: repRes.ok ? 'Resposta publicada no comentario!' : `Falha ao responder: ${repRes.error}`,
        error: repRes.ok ? undefined : repRes.error,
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
