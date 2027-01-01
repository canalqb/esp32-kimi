// wa-group-redirect: link camuflado oficial para grupos WhatsApp com failover automatico
// para o proximo grupo clone quando o anterior atingir o limite de participantes.

import { db } from '../_shared/util.ts';
import { cleanGraphVersion, decryptWhatsappSecret } from '../_shared/whatsapp.ts';
import { ensureCloneIfFull } from '../_shared/whatsapp_groups.ts';

function escHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderLandingPage(group: any, waBusinessPhone: string): Response {
  const icon = group.icon_url
    ? `<img src="${escHtml(group.icon_url)}" alt="${escHtml(group.name)}" style="width:96px;height:96px;border-radius:50%;object-fit:cover;border:3px solid #22c55e;margin-bottom:12px">`
    : `<div style="width:84px;height:84px;border-radius:50%;background:#16a34a;color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:34px;font-weight:700;margin-bottom:12px">WA</div>`;
  const cleanBiz = String(waBusinessPhone || '').replace(/\D+/g, '');
  const waBtn = cleanBiz
    ? `<a href="https://wa.me/${cleanBiz}?text=${encodeURIComponent(`Quero entrar no grupo ${group.name}`)}" style="display:inline-block;margin-top:16px;padding:12px 22px;border-radius:10px;background:#16a34a;color:#fff;text-decoration:none;font-weight:700">Solicitar entrada pelo WhatsApp</a>`
    : '';
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escHtml(group.name)} — Convite de Grupo</title></head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b1220;color:#e5e7eb;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:20px">
<main style="max-width:520px;width:100%;background:#111b2e;border:1px solid #24324d;border-radius:16px;padding:26px;text-align:center;box-shadow:0 16px 40px rgba(0,0,0,.35)">
${icon}
<h1 style="margin:4px 0 8px;font-size:22px;color:#fff">${escHtml(group.name)}</h1>
<p style="margin:0 0 14px;color:#cbd5e1;font-size:14px;line-height:1.5">${escHtml(group.description || 'Grupo técnico oficial administrado pelo Agente IA.')}</p>
<div style="text-align:left;background:#0c1424;border:1px solid #1e2d47;border-radius:10px;padding:12px;font-size:13px;line-height:1.5;white-space:pre-wrap;color:#cbd5e1">${escHtml(group.rules_text || 'Mantenha o foco no tema do grupo.')}</div>
<p style="margin:12px 0 0;font-size:12px;color:#94a3b8">Vagas: ${Number(group.member_count || 1)} / ${Number(group.max_members || 1024)} &middot; Grupo #${Number(group.clone_index || 1)}</p>
${waBtn}
</main></body></html>`;
  return new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const pathParts = url.pathname.split('/').filter(Boolean);
  const slugFromPath = pathParts.length > 0 && pathParts[pathParts.length - 1] !== 'wa-group-redirect'
    ? pathParts[pathParts.length - 1]
    : '';
  const slug = String(url.searchParams.get('g') || url.searchParams.get('slug') || slugFromPath || '').trim().toLowerCase();

  if (!slug) {
    return new Response('Link de grupo invalido.', { status: 400, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  const { data: baseGroup } = await db
    .from('whatsapp_groups')
    .select('*')
    .eq('cloaked_slug', slug)
    .maybeSingle();

  if (!baseGroup) {
    return new Response('Grupo nao encontrado.', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  const masterId = baseGroup.parent_group_id || baseGroup.id;

  // Tenta carregar credenciais Meta do dono para clonar automaticamente caso o grupo atual esteja lotado
  let metaAuth: { phoneId: string; accessToken: string; graphVersion: string } | undefined;
  let displayPhone = '';
  try {
    const { data: waCfg } = await db
      .from('whatsapp_config')
      .select('phone_number_id, access_token_enc, graph_version, display_phone')
      .eq('device_id', baseGroup.device_id)
      .eq('owner_email', baseGroup.owner_email)
      .maybeSingle();
    if (waCfg) {
      displayPhone = String(waCfg.display_phone || '');
      if (waCfg.phone_number_id && waCfg.access_token_enc) {
        const tok = await decryptWhatsappSecret(waCfg.access_token_enc);
        if (tok) {
          metaAuth = {
            phoneId: String(waCfg.phone_number_id),
            accessToken: tok,
            graphVersion: cleanGraphVersion(waCfg.graph_version),
          };
        }
      }
    }
  } catch (_) {}

  const { activeGroup } = await ensureCloneIfFull(masterId, metaAuth);
  const chosen = activeGroup || baseGroup;

  await db
    .from('whatsapp_groups')
    .update({ clicks_count: Number(baseGroup.clicks_count || 0) + 1 })
    .eq('id', baseGroup.id);

  const invite = String(chosen.invite_url || '').trim();
  if (/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{8,}/i.test(invite)) {
    return new Response(null, {
      status: 302,
      headers: {
        Location: invite,
        'Cache-Control': 'no-store',
      },
    });
  }

  // Supabase Edge Functions reescreve Content-Type: text/html para text/plain (sandbox CSP),
  // entao redirecionamos diretamente via 302 para o WhatsApp (wa.me) quando ainda nao ha
  // link chat.whatsapp.com configurado no grupo (ex.: erro Meta #131215).
  const cleanBiz = String(displayPhone || '').replace(/\D+/g, '');
  if (cleanBiz.length >= 10 && url.searchParams.get('preview') !== '1') {
    const waText = `Quero entrar no grupo ${String(chosen.name || slug).trim()}`;
    const waUrl = `https://wa.me/${cleanBiz}?text=${encodeURIComponent(waText)}`;
    return new Response(null, {
      status: 302,
      headers: {
        Location: waUrl,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (url.searchParams.get('format') === 'json') {
    return new Response(
      JSON.stringify({
        ok: true,
        slug,
        name: chosen.name,
        description: chosen.description || '',
        rules_text: chosen.rules_text || '',
        member_count: Number(chosen.member_count || 1),
        max_members: Number(chosen.max_members || 1024),
        clone_index: Number(chosen.clone_index || 1),
        invite_url: invite || null,
        whatsapp_phone: cleanBiz || null,
        status: chosen.status || '',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } },
    );
  }

  return renderLandingPage(chosen, displayPhone);
});
