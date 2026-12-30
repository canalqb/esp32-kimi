// Edge Function /maps — Proxy seguro do Google Maps Platform para ESP32, Chat Web e WhatsApp.

import { corsHeaders, json, readJson } from '../_shared/util.ts';
import { authDevice } from '../_shared/supabase.ts';
import {
  checkAndRecordMapsQuota,
  computeRoute,
  formatMapsAnswerPtBr,
  isMapsConfigured,
  redactMapsSecrets,
  runMapsNaturalQuery,
  searchPlaces,
} from '../_shared/maps.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'Use POST' }, 405);

  const auth = await authDevice(req);
  if (!auth.ok || !auth.device) return json({ ok: false, error: auth.error || 'Nao autorizado' }, 401);

  const body = await readJson(req);
  const action = String(body?.action || 'query').trim().toLowerCase();
  const clientId = String(body?.client_id || '').trim();

  if (action === 'status') {
    return json({ ok: true, configured: isMapsConfigured() });
  }
  if (!isMapsConfigured()) {
    return json({ ok: false, error: 'GOOGLE_MAPS_API_KEY nao configurada nos secrets do Supabase.' }, 503);
  }

  const queryPreview = String(body?.query || body?.origin || '').trim();
  const quota = await checkAndRecordMapsQuota(auth.device.id, clientId, action, queryPreview);
  if (!quota.allowed) {
    return json({ ok: false, error: quota.reason }, 429);
  }

  try {
    let result: any;
    if (action === 'directions') {
      result = await computeRoute(String(body?.origin || ''), String(body?.destination || ''), String(body?.mode || 'DRIVE'));
    } else if (action === 'search_places' || action === 'nearby' || action === 'geocode') {
      result = await searchPlaces(String(body?.query || ''), {
        lat: body?.lat,
        lng: body?.lng,
        radius: body?.radius,
        maxResults: body?.max_results,
      });
    } else {
      result = await runMapsNaturalQuery(String(body?.query || ''), { lat: body?.lat, lng: body?.lng });
    }
    return json({
      ok: true,
      result,
      formatted: formatMapsAnswerPtBr(result),
    });
  } catch (err) {
    return json({ ok: false, error: redactMapsSecrets(err instanceof Error ? err.message : String(err)) }, 502);
  }
});
