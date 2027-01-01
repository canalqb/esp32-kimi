// Integracao Google Maps Platform (Places API New + Routes API) para Chat Web, ESP32 e WhatsApp.
// A chave GOOGLE_MAPS_API_KEY nunca sai do servidor e todas as mensagens passam por redactMapsSecrets().

import { db } from './util.ts';

const PLACES_BASE = 'https://places.googleapis.com/v1';
const ROUTES_BASE = 'https://routes.googleapis.com/directions/v2:computeRoutes';

const DEFAULT_HOURLY_LIMIT = Number(Deno.env.get('MAPS_HOURLY_LIMIT_PER_DEVICE') || 60);
const DEFAULT_DAILY_LIMIT = Number(Deno.env.get('MAPS_DAILY_LIMIT_PER_DEVICE') || 300);

type CacheEntry = { expiresAt: number; value: any };
const cache = new Map<string, CacheEntry>();

export function redactMapsSecrets(text: string): string {
  return String(text || '').replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_MAPS_KEY]');
}

export function getMapsApiKey(): string {
  return (Deno.env.get('GOOGLE_MAPS_API_KEY') || '').trim();
}

export function isMapsConfigured(): boolean {
  return getMapsApiKey().length > 10;
}

function cacheGet(key: string): any | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    cache.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key: string, value: any, ttlSec: number): void {
  const override = Number(Deno.env.get('MAPS_CACHE_TTL_SECONDS') || 0);
  const ttl = (override > 0 ? override : ttlSec) * 1000;
  cache.set(key, { expiresAt: Date.now() + ttl, value });
  if (cache.size > 300) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
}

export function validateCoords(lat: unknown, lng: unknown): { lat: number; lng: number } | null {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
  if (la < -90 || la > 90 || ln < -180 || ln > 180) return null;
  if (la === 0 && ln === 0) return null;
  return { lat: la, lng: ln };
}

export async function checkAndRecordMapsQuota(
  deviceId: string,
  clientId: string,
  action: string,
  queryPreview: string,
): Promise<{ allowed: boolean; reason?: string }> {
  try {
    const now = Date.now();
    const hourAgo = new Date(now - 3600_000).toISOString();
    const dayAgo = new Date(now - 86400_000).toISOString();
    const { data: dayRows } = await db
      .from('maps_usage')
      .select('created_at')
      .eq('device_id', deviceId)
      .gte('created_at', dayAgo);
    const list = Array.isArray(dayRows) ? dayRows : [];
    const hourCount = list.filter((r: any) => String(r.created_at || '') >= hourAgo).length;
    if (hourCount >= DEFAULT_HOURLY_LIMIT) {
      return { allowed: false, reason: `Limite horario de consultas Google Maps atingido (${DEFAULT_HOURLY_LIMIT}/h).` };
    }
    if (list.length >= DEFAULT_DAILY_LIMIT) {
      return { allowed: false, reason: `Limite diario de consultas Google Maps atingido (${DEFAULT_DAILY_LIMIT}/dia).` };
    }
    await db.from('maps_usage').insert({
      device_id: deviceId,
      client_id: (clientId || '').slice(0, 64),
      action: action.slice(0, 40),
      query_preview: redactMapsSecrets(queryPreview).slice(0, 160),
      status: 'ok',
      api_calls: 1,
    });
  } catch (_) {
    // Se a tabela ainda nao existir antes da migration, nao derruba o servico
  }
  return { allowed: true };
}

async function placesFetch(path: string, body: any, fieldMask: string): Promise<any> {
  const key = getMapsApiKey();
  if (!key) throw new Error('GOOGLE_MAPS_API_KEY nao configurada no servidor.');
  const resp = await fetch(`${PLACES_BASE}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': fieldMask,
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(12_000),
  });
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(redactMapsSecrets(`Google Places HTTP ${resp.status}: ${text.slice(0, 200)}`));
  }
  return text ? JSON.parse(text) : {};
}

export async function searchPlaces(query: string, opts?: { lat?: number; lng?: number; radius?: number; maxResults?: number }): Promise<any> {
  const q = String(query || '').trim().slice(0, 200);
  if (!q) throw new Error('Consulta de local vazia.');
  const maxResultCount = Math.min(10, Math.max(1, Number(opts?.maxResults || 5)));
  const cKey = `search:${q}:${opts?.lat || ''}:${opts?.lng || ''}:${maxResultCount}`;
  const cached = cacheGet(cKey);
  if (cached) return cached;

  if (isMapsConfigured()) {
    try {
      const payload: any = { textQuery: q, languageCode: 'pt-BR', maxResultCount };
      const coords = validateCoords(opts?.lat, opts?.lng);
      if (coords) {
        const radius = Math.min(50000, Math.max(50, Number(opts?.radius || 5000)));
        payload.locationBias = { circle: { center: { latitude: coords.lat, longitude: coords.lng }, radius } };
      }
      const mask = 'places.id,places.displayName,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.nationalPhoneNumber,places.websiteUri,places.googleMapsUri,places.currentOpeningHours.openNow';
      const raw = await placesFetch('/places:searchText', payload, mask);
      const places = (raw.places || []).map((p: any) => ({
        place_id: p.id || '',
        name: p.displayName?.text || '',
        address: p.formattedAddress || '',
        lat: p.location?.latitude ?? null,
        lng: p.location?.longitude ?? null,
        rating: p.rating ?? null,
        reviews: p.userRatingCount ?? null,
        phone: p.nationalPhoneNumber || '',
        website: p.websiteUri || '',
        open_now: p.currentOpeningHours?.openNow ?? null,
        maps_url: p.googleMapsUri || (p.location ? `https://www.google.com/maps/search/?api=1&query=${p.location.latitude},${p.location.longitude}` : ''),
      }));
      const out = { action: 'search_places', provider: 'google_maps', query: q, count: places.length, places };
      cacheSet(cKey, out, 600);
      return out;
    } catch (_) {
      // Cai para OpenStreetMap Nominatim gratuito se a chave Google Maps falhar ou estiver sem cota
    }
  }

  // Fallback gratuito 1: ArcGIS World Geocoding (sem API key, cloud-friendly, nivel de rua no Brasil)
  let places: any[] = [];
  try {
    const arcUrl = `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?SingleLine=${encodeURIComponent(q)}&f=json&maxLocations=${maxResultCount}&outFields=Match_addr,PlaceName,City,Region,Postal,Country`;
    const ar = await fetch(arcUrl, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8_000),
    });
    if (ar.ok) {
      const aj = await ar.json();
      const cands = Array.isArray(aj?.candidates) ? aj.candidates : [];
      places = cands
        .filter((c: any) => c?.location && Number.isFinite(Number(c.location.y)) && Number.isFinite(Number(c.location.x)))
        .map((c: any) => {
          const lat = Number(c.location.y);
          const lng = Number(c.location.x);
          const addr = String(c.address || c.attributes?.Match_addr || q).trim();
          const title = String(c.attributes?.PlaceName || addr.split(',')[0] || q).trim();
          return {
            place_id: '',
            name: title,
            address: addr,
            lat,
            lng,
            rating: null,
            reviews: null,
            phone: '',
            website: '',
            open_now: null,
            maps_url: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
          };
        });
    }
  } catch (_) {}

  // Fallback gratuito 2: Photon (OpenStreetMap/Komoot)
  if (!places.length) {
    try {
      const phUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=${maxResultCount}`;
      const pr = await fetch(phUrl, {
        headers: { Accept: 'application/json', 'User-Agent': 'CanalQb-ESP32-Maps/1.0' },
        signal: AbortSignal.timeout(8_000),
      });
      if (pr.ok) {
        const pj = await pr.json();
        const feats = Array.isArray(pj?.features) ? pj.features : [];
        places = feats.map((f: any) => {
          const coords = Array.isArray(f?.geometry?.coordinates) ? f.geometry.coordinates : [];
          const lng = Number(coords[0]);
          const lat = Number(coords[1]);
          const hasCoord = Number.isFinite(lat) && Number.isFinite(lng);
          const prop = f?.properties || {};
          const title = String(prop.name || prop.street || prop.city || q).trim();
          const addrParts = [
            prop.street ? `${prop.street}${prop.housenumber ? ', ' + prop.housenumber : ''}` : '',
            prop.district || prop.locality || '',
            prop.city || '',
            prop.state || '',
            prop.postcode || '',
            prop.country || '',
          ].filter(Boolean);
          const address = addrParts.join(' - ') || title;
          return {
            place_id: String(prop.osm_id || ''),
            name: title,
            address,
            lat: hasCoord ? lat : null,
            lng: hasCoord ? lng : null,
            rating: null,
            reviews: null,
            phone: '',
            website: '',
            open_now: null,
            maps_url: hasCoord
              ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
              : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`,
          };
        });
      }
    } catch (_) {}
  }

  if (!places.length) {
    // Terceiro fallback: link direto do Google Maps para o usuario abrir imediatamente
    places = [{
      place_id: '',
      name: q,
      address: q,
      lat: null,
      lng: null,
      rating: null,
      reviews: null,
      phone: '',
      website: '',
      open_now: null,
      maps_url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`,
    }];
  }

  const out = { action: 'search_places', provider: places[0]?.lat != null ? 'arcgis_osm' : 'google_maps_link', query: q, count: places.length, places };
  cacheSet(cKey, out, 600);
  return out;
}

export async function computeRoute(origin: string, destination: string, mode = 'DRIVE'): Promise<any> {
  const travelMode = ['DRIVE', 'WALK', 'BICYCLE', 'TRANSIT'].includes(mode.toUpperCase()) ? mode.toUpperCase() : 'DRIVE';
  const cKey = `route:${origin}:${destination}:${travelMode}`;
  const cached = cacheGet(cKey);
  if (cached) return cached;

  if (isMapsConfigured()) {
    try {
      const key = getMapsApiKey();
      const resp = await fetch(ROUTES_BASE, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.description,routes.legs.startLocation,routes.legs.endLocation',
        },
        body: JSON.stringify({
          origin: { address: origin.slice(0, 200) },
          destination: { address: destination.slice(0, 200) },
          travelMode,
          languageCode: 'pt-BR',
          units: 'METRIC',
        }),
        signal: AbortSignal.timeout(12_000),
      });
      const text = await resp.text();
      if (resp.ok) {
        const raw = text ? JSON.parse(text) : {};
        const route = (raw.routes || [])[0];
        if (route) {
          const distKm = Number(((route.distanceMeters || 0) / 1000).toFixed(2));
          const durSec = parseInt(String(route.duration || '0').replace('s', ''), 10) || 0;
          const durMin = Math.max(1, Math.round(durSec / 60));
          const out = {
            action: 'directions',
            provider: 'google_maps',
            origin,
            destination,
            travel_mode: travelMode,
            distance_km: distKm,
            duration_minutes: durMin,
            summary: route.description || '',
            maps_url: `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}`,
          };
          cacheSet(cKey, out, 300);
          return out;
        }
      }
    } catch (_) {
      // Fallback automatico para OSRM gratuito
    }
  }

  // Fallback gratuito: geocodifica origem/destino no Nominatim + calcula rota real no OSRM
  const [oRes, dRes] = await Promise.all([
    searchPlaces(origin, { maxResults: 1 }),
    searchPlaces(destination, { maxResults: 1 }),
  ]);
  const o0 = oRes?.places?.[0];
  const d0 = dRes?.places?.[0];
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}`;
  if (!o0 || !d0 || o0.lat == null || d0.lat == null) {
    throw new Error('Nao foi possivel localizar origem ou destino para calcular a rota.');
  }
  const osrmProfile = travelMode === 'WALK' ? 'foot' : (travelMode === 'BICYCLE' ? 'bike' : 'driving');
  const osrmUrl = `https://router.project-osrm.org/route/v1/${osrmProfile}/${o0.lng},${o0.lat};${d0.lng},${d0.lat}?overview=false`;
  const r = await fetch(osrmUrl, { signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`OSRM HTTP ${r.status}`);
  const j = await r.json();
  const rt = (j?.routes || [])[0];
  if (!rt) throw new Error('Nenhuma rota encontrada entre origem e destino.');
  const distKm = Number(((rt.distance || 0) / 1000).toFixed(2));
  const durMin = Math.max(1, Math.round((rt.duration || 0) / 60));
  const out = {
    action: 'directions',
    provider: 'openstreetmap_osrm',
    origin: o0.name || origin,
    destination: d0.name || destination,
    travel_mode: travelMode,
    distance_km: distKm,
    duration_minutes: durMin,
    summary: '',
    maps_url: mapsUrl,
  };
  cacheSet(cKey, out, 300);
  return out;
}

export function detectMapsIntent(rawText: string): { isMaps: boolean; query: string } {
  const txt = String(rawText || '').trim();
  if (!txt) return { isMaps: false, query: '' };
  if (/^\/maps(?:\s+|$)/i.test(txt)) {
    return { isMaps: true, query: txt.replace(/^\/maps\s*/i, '').trim() };
  }
  const fold = txt.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (
    /\b(?:google\s*maps|no\s+mapa|como\s+chegar\s+(?:de|em|a|ao|na|no)|rota\s+(?:de|entre|para|ate)|distancia\s+(?:de|entre)|quanto\s+tempo\s+(?:de\s+carro|a\s+pe|leva\s+de)\s+.+\s+(?:para|ate))\b/.test(fold) ||
    /^(?:onde\s+fica|qual\s+(?:e\s+)?o\s+endere[cç]o\s+(?:de|da|do)|localiza[cç][aã]o\s+(?:de|da|do)|mapa\s+(?:de|da|do))\s+/.test(fold)
  ) {
    return { isMaps: true, query: txt };
  }
  return { isMaps: false, query: '' };
}

export async function runMapsNaturalQuery(query: string, opts?: { lat?: number; lng?: number }): Promise<any> {
  const clean = String(query || '').replace(/^\/maps\s*/i, '').trim();
  const routeMatch = clean.match(/(?:como chegar|rota|dist[aâ]ncia|quanto tempo[^a-z0-9]+)(?:\s+de|\s+entre)?\s+(.+?)\s+(?:para|ate|at[eé]|ao|a|e)\s+(.+)$/i);
  if (routeMatch) {
    return await computeRoute(routeMatch[1].trim(), routeMatch[2].trim());
  }
  const placeClean = clean
    .replace(/^(?:onde\s+fica|qual\s+(?:[eé]\s+)?o\s+endere[cç]o\s+(?:de|da|do)|localiza[cç][aã]o\s+(?:de|da|do)|mapa\s+(?:de|da|do)|google\s*maps\s*[:\-]?)\s*/i, '')
    .replace(/[?!.]+$/, '')
    .trim();
  return await searchPlaces(placeClean || clean, opts);
}

export function formatMapsAnswerPtBr(res: any): string {
  if (!res) return 'Nenhum resultado retornado pelo mapa.';
  const srcNote = res.provider === 'google_maps' ? 'Google Maps' : 'Mapa (OpenStreetMap + Google Maps)';
  if (res.action === 'directions') {
    return [
      `Rota de **${res.origin}** até **${res.destination}** (${res.travel_mode} · ${srcNote}):`,
      `- Distância: **${res.distance_km} km**`,
      `- Tempo estimado: **${res.duration_minutes} min**`,
      res.summary ? `- Via: ${res.summary}` : '',
      `- Abrir no Google Maps: ${res.maps_url}`,
    ].filter(Boolean).join('\n');
  }
  const places = res.places || [];
  if (!places.length) return `Nenhum local encontrado para "${res.query || ''}".`;
  const lines = [`Locais encontrados para **${res.query}** (${places.length} · ${srcNote}):`];
  places.forEach((p: any, i: number) => {
    const rating = p.rating ? ` · nota ${p.rating}` : '';
    const phone = p.phone ? ` · tel: ${p.phone}` : '';
    const open = p.open_now === true ? ' · aberto agora' : (p.open_now === false ? ' · fechado' : '');
    const coords = (p.lat != null && p.lng != null) ? ` (${Number(p.lat).toFixed(5)}, ${Number(p.lng).toFixed(5)})` : '';
    lines.push(`${i + 1}. **${p.name}**${rating}${open}${phone}\n   ${p.address}${coords}${p.maps_url ? `\n   ${p.maps_url}` : ''}`);
  });
  return lines.join('\n');
}
