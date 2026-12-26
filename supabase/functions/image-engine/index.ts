// image-engine: configuracoes e execucao do motor de imagens (pesquisa/geracao/video).
// Configuracao por usuario em CanalQb_AI/config/config_imagens.json (Google Drive),
// tokens cifrados (AES-256-GCM). Acoes: catalog, get, save, delete, settings, test,
// search, generate, video, auto.
import { authDevice, cors, json, log } from '../_shared/util.ts';
import { cleanClientId } from '../_shared/drive.ts';
import {
  IMAGE_CATALOG,
  IMAGE_DRIVE_PATH,
  deleteProviderConfig,
  formatGenerateReply,
  formatSearchReply,
  formatVideoReply,
  generateImage,
  generateVideo,
  imageCaption,
  loadImageConfig,
  runImageIntent,
  sanitizeImageConfig,
  saveProviderConfig,
  searchImages,
  testImageProvider,
  updateImageSettings,
} from '../_shared/image_engine.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);
  const deviceId = auth.device.id;

  if (req.method === 'GET') {
    const u = new URL(req.url);
    const cid = cleanClientId(u.searchParams.get('cid') || req.headers.get('x-client-id'));
    const cfg = await loadImageConfig(deviceId, cid);
    return json({
      ok: true,
      client_id: cid,
      drive_file: IMAGE_DRIVE_PATH,
      catalog: IMAGE_CATALOG,
      ...sanitizeImageConfig(cfg),
    });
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
    return json({ ok: true, catalog: IMAGE_CATALOG, drive_file: IMAGE_DRIVE_PATH });
  }

  if (action === 'get' || action === 'list') {
    const cfg = await loadImageConfig(deviceId, cid);
    return json({
      ok: true,
      client_id: cid,
      drive_file: IMAGE_DRIVE_PATH,
      catalog: IMAGE_CATALOG,
      ...sanitizeImageConfig(cfg),
    });
  }

  if (action === 'save') {
    const res = await saveProviderConfig(deviceId, cid, body);
    if (!res.ok) return json({ ok: false, error: res.error }, 400);
    await log(deviceId, 'info', `configuracao de imagem salva: ${res.provider}`, { client_id: cid });
    return json({ ...res, client_id: cid, catalog: IMAGE_CATALOG });
  }

  if (action === 'delete' || action === 'del') {
    const res = await deleteProviderConfig(deviceId, cid, String(body.provider || ''));
    if (!res.ok) return json({ ok: false, error: res.error }, 400);
    await log(deviceId, 'info', `configuracao de imagem removida: ${body.provider}`, { client_id: cid });
    return json({ ...res, client_id: cid, catalog: IMAGE_CATALOG });
  }

  if (action === 'settings') {
    const res = await updateImageSettings(deviceId, cid, body.settings || body);
    if (!res.ok) return json({ ok: false, error: res.error }, 400);
    return json({ ...res, client_id: cid, catalog: IMAGE_CATALOG });
  }

  if (action === 'test') {
    const res = await testImageProvider(deviceId, cid, String(body.provider || ''));
    return json({ ...res, client_id: cid }, res.ok ? 200 : 400);
  }

  if (action === 'search') {
    const res = await searchImages(deviceId, cid, String(body.query || body.prompt || ''));
    return json({
      ok: res.ok,
      client_id: cid,
      mode: 'search',
      media_type: 'image',
      error: res.ok ? '' : (res.message || res.error || 'falha na pesquisa'),
      file_id: res.fileId || '',
      provider: res.provider || '',
      provider_name: res.providerName || '',
      title: res.title || '',
      author: res.author || '',
      license: res.license || '',
      source_url: res.sourceUrl || '',
      page_url: res.pageUrl || '',
      reply: res.ok ? formatSearchReply(res) : (res.message || ''),
      caption: res.ok ? imageCaption(res) : '',
    }, res.ok ? 200 : 502);
  }

  if (action === 'generate') {
    const res = await generateImage(deviceId, cid, String(body.prompt || body.query || ''));
    return json({
      ok: res.ok,
      client_id: cid,
      mode: 'generate',
      media_type: 'image',
      error: res.ok ? '' : (res.message || res.error || 'falha na geracao'),
      file_id: res.fileId || '',
      provider: res.provider || '',
      provider_name: res.providerName || '',
      model: res.model || '',
      reply: res.ok ? formatGenerateReply(res) : (res.message || ''),
      caption: res.ok ? imageCaption(res) : '',
    }, res.ok ? 200 : 502);
  }

  if (action === 'video') {
    const res = await generateVideo(deviceId, cid, String(body.prompt || body.query || ''));
    return json({
      ok: res.ok,
      client_id: cid,
      mode: 'video',
      media_type: 'video',
      error: res.ok ? '' : (res.message || res.error || 'falha na geracao de video'),
      file_id: res.fileId || '',
      provider: res.provider || '',
      provider_name: res.providerName || '',
      model: res.model || '',
      source_url: res.sourceUrl || '',
      reply: res.ok ? formatVideoReply(res) : (res.message || ''),
      caption: res.ok ? imageCaption(res) : '',
    }, res.ok ? 200 : 502);
  }

  if (action === 'auto') {
    const prompt = String(body.prompt || body.message || body.query || '');
    const res = await runImageIntent(deviceId, cid, prompt);
    if (!res) return json({ ok: true, handled: false, client_id: cid, reply: '' });
    return json({
      ok: res.ok,
      handled: true,
      client_id: cid,
      mode: res.mode,
      media_type: res.mediaType || (res.mode === 'video' ? 'video' : 'image'),
      error: res.ok ? '' : (res.message || res.error || 'falha'),
      file_id: res.fileId || '',
      provider: res.provider || '',
      provider_name: res.providerName || '',
      model: res.model || '',
      title: res.title || '',
      author: res.author || '',
      license: res.license || '',
      source_url: res.sourceUrl || '',
      page_url: res.pageUrl || '',
      reply: res.reply || '',
      caption: res.caption || '',
    }, res.ok ? 200 : 502);
  }

  return json({ ok: false, error: 'acao invalida' }, 400);
});
