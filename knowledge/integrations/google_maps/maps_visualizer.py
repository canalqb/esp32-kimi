# -*- coding: utf-8 -*-
"""Visualizacao de mapas para a conversa (Leaflet/OSM + fallback SVG).

Nunca usa a chave do Google Maps no navegador: o mapa interativo e desenhado
com tiles publicos do OpenStreetMap e os dados vem do gateway do servidor.
"""
from __future__ import annotations

import html
import json
import math
from typing import Any, Dict, List, Optional, Tuple

ATTRIBUTION = "Dados do Google Maps"
OSM_ATTRIBUTION = "&copy; OpenStreetMap"


def decode_polyline(encoded: str) -> List[Dict[str, float]]:
    """Decodifica uma polyline no formato Google Encoded Polyline."""
    s = str(encoded or "")
    if not s:
        return []
    points: List[Dict[str, float]] = []
    index = 0
    lat = 0
    lng = 0
    length = len(s)
    while index < length:
        for target in ("lat", "lng"):
            shift = 0
            result = 0
            while True:
                if index >= length:
                    return points
                b = ord(s[index]) - 63
                index += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if (result & 1) else (result >> 1)
            if target == "lat":
                lat += delta
            else:
                lng += delta
        points.append({"lat": round(lat / 1e5, 6), "lng": round(lng / 1e5, 6)})
    return points


def _valid_lat_lng(lat: Any, lng: Any) -> Optional[Tuple[float, float]]:
    try:
        la = float(lat)
        ln = float(lng)
    except (TypeError, ValueError):
        return None
    if not (-90.0 <= la <= 90.0 and -180.0 <= ln <= 180.0):
        return None
    if la == 0.0 and ln == 0.0:
        return None
    return la, ln


def _place_marker(p: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    loc_raw = p.get("location") if isinstance(p.get("location"), dict) else {}
    lat = p.get("lat") if p.get("lat") is not None else loc_raw.get("latitude")
    lng = p.get("lng") if p.get("lng") is not None else loc_raw.get("longitude")
    loc = _valid_lat_lng(lat, lng)
    if not loc:
        return None
    dn = p.get("displayName") if isinstance(p.get("displayName"), dict) else {}
    name = str(p.get("name") or dn.get("text") or p.get("formattedAddress") or p.get("address") or "Local").strip()
    out: Dict[str, Any] = {
        "name": name[:120],
        "address": str(p.get("address") or p.get("formattedAddress") or "").strip()[:240],
        "lat": loc[0],
        "lng": loc[1],
    }
    pid = p.get("place_id") or p.get("id")
    if pid:
        out["place_id"] = str(pid)[:300]
    rating = p.get("rating")
    if rating is not None:
        try:
            out["rating"] = float(rating)
        except (TypeError, ValueError):
            pass
    reviews = p.get("user_ratings") if p.get("user_ratings") is not None else p.get("userRatingCount")
    if reviews is not None:
        try:
            out["reviews"] = int(reviews)
        except (TypeError, ValueError):
            pass
    phone = p.get("phone") or p.get("nationalPhoneNumber") or p.get("internationalPhoneNumber")
    website = p.get("website") or p.get("websiteUri")
    gmaps = p.get("google_maps_url") or p.get("googleMapsUri")
    pt = p.get("primary_type") or ((p.get("primaryTypeDisplayName") or {}).get("text") if isinstance(p.get("primaryTypeDisplayName"), dict) else "")
    for key, val in (("phone", phone), ("website", website), ("google_maps_url", gmaps), ("primary_type", pt)):
        if val:
            out[key] = str(val)[:300]
    open_now = p.get("open_now")
    if open_now is None and isinstance(p.get("regularOpeningHours"), dict):
        open_now = p["regularOpeningHours"].get("openNow")
    if open_now is not None:
        out["open_now"] = bool(open_now)
    return out


def google_maps_search_url(name: str = "", address: str = "", place_id: str = "", lat: Any = None, lng: Any = None) -> str:
    query = " ".join(x for x in (str(name or "").strip(), str(address or "").strip()) if x).strip()
    loc = _valid_lat_lng(lat, lng)
    if not query and loc:
        query = f"{loc[0]},{loc[1]}"
    if not query:
        return ""
    from urllib.parse import quote

    url = "https://www.google.com/maps/search/?api=1&query=" + quote(query, safe="")
    if place_id:
        url += "&query_place_id=" + quote(str(place_id), safe="")
    return url


def google_maps_directions_url(origin: str = "", destination: str = "", mode: str = "DRIVE", origin_ll: Any = None, dest_ll: Any = None) -> str:
    from urllib.parse import quote

    o = str(origin or "").strip()
    d = str(destination or "").strip()
    if not o and isinstance(origin_ll, dict):
        o = f"{origin_ll.get('lat')},{origin_ll.get('lng')}"
    if not d and isinstance(dest_ll, dict):
        d = f"{dest_ll.get('lat')},{dest_ll.get('lng')}"
    if not o or not d:
        return ""
    travel = {"DRIVE": "driving", "WALK": "walking", "BICYCLE": "bicycling", "TRANSIT": "transit"}.get(
        str(mode or "").upper(), "driving"
    )
    return (
        "https://www.google.com/maps/dir/?api=1&origin="
        + quote(o, safe="")
        + "&destination="
        + quote(d, safe="")
        + "&travelmode="
        + travel
    )


def _center_from_points(points: List[Tuple[float, float]]) -> Tuple[float, float]:
    if not points:
        return -23.5505, -46.6333  # Sao Paulo como fallback neutro
    if len(points) == 1:
        return points[0]
    lats = [p[0] for p in points]
    lngs = [p[1] for p in points]
    return (min(lats) + max(lats)) / 2.0, (min(lngs) + max(lngs)) / 2.0


def _zoom_for_points(points: List[Tuple[float, float]]) -> int:
    if len(points) <= 1:
        return 15
    lats = [p[0] for p in points]
    lngs = [p[1] for p in points]
    span = max(max(lats) - min(lats), max(lngs) - min(lngs))
    if span <= 0.005:
        return 15
    if span <= 0.02:
        return 14
    if span <= 0.05:
        return 13
    if span <= 0.15:
        return 12
    if span <= 0.5:
        return 10
    if span <= 2.0:
        return 8
    if span <= 8.0:
        return 6
    return 4


def build_map(
    places: Optional[List[Dict[str, Any]]] = None,
    route: Optional[Dict[str, Any]] = None,
    center: Optional[Dict[str, float]] = None,
    title: str = "",
    zoom: Optional[int] = None,
    links: Optional[List[Dict[str, str]]] = None,
    kind: Optional[str] = None,
) -> Dict[str, Any]:
    """Monta a configuracao do bloco ```map``` exibido no chat."""
    markers: List[Dict[str, Any]] = []
    for p in (places or [])[:8]:
        if not isinstance(p, dict):
            continue
        m = _place_marker(p)
        if m:
            markers.append(m)

    route_cfg: Optional[Dict[str, Any]] = None
    pts: List[Tuple[float, float]] = [(m["lat"], m["lng"]) for m in markers]

    if isinstance(route, dict):
        poly = decode_polyline(str(route.get("polyline") or ""))
        start = route.get("start") if isinstance(route.get("start"), dict) else None
        end = route.get("end") if isinstance(route.get("end"), dict) else None
        if not start and poly:
            start = poly[0]
        if not end and poly:
            end = poly[-1]
        steps_out: List[Dict[str, Any]] = []
        for st in (route.get("steps") or [])[:12]:
            if not isinstance(st, dict):
                continue
            instr = str(st.get("instruction") or "").strip()
            if not instr:
                continue
            steps_out.append({
                "instruction": instr[:220],
                "distance_text": str(st.get("distance_text") or "").strip()[:40],
                "duration_text": str(st.get("duration_text") or "").strip()[:40],
            })
        route_cfg = {
            "origin": str(route.get("origin") or "").strip()[:200],
            "destination": str(route.get("destination") or "").strip()[:200],
            "mode": str(route.get("mode") or "DRIVE").upper(),
            "distance_meters": route.get("distance_meters"),
            "distance_text": str(route.get("distance_text") or "").strip()[:40],
            "duration_seconds": route.get("duration_seconds"),
            "duration_text": str(route.get("duration_text") or "").strip()[:40],
            "polyline": str(route.get("polyline") or "")[:12000],
            "steps": steps_out,
        }
        if isinstance(start, dict) and _valid_lat_lng(start.get("lat"), start.get("lng")):
            route_cfg["start"] = {"lat": float(start["lat"]), "lng": float(start["lng"])}
            pts.append((float(start["lat"]), float(start["lng"])))
        if isinstance(end, dict) and _valid_lat_lng(end.get("lat"), end.get("lng")):
            route_cfg["end"] = {"lat": float(end["lat"]), "lng": float(end["lng"])}
            pts.append((float(end["lat"]), float(end["lng"])))
        for pt in poly:
            pts.append((pt["lat"], pt["lng"]))

    c_lat_lng = None
    if isinstance(center, dict):
        c_lat_lng = _valid_lat_lng(center.get("lat"), center.get("lng"))
    if not c_lat_lng:
        c_lat_lng = _center_from_points(pts)
    z = zoom if isinstance(zoom, int) and 3 <= zoom <= 20 else _zoom_for_points(pts)

    if not kind:
        if route_cfg:
            kind = "route"
        elif len(markers) > 1:
            kind = "places"
        elif markers:
            kind = "location"
        else:
            kind = "map"

    out_links: List[Dict[str, str]] = []
    seen_urls = set()
    for lk in links or []:
        if not isinstance(lk, dict):
            continue
        url = str(lk.get("url") or "").strip()
        label = str(lk.get("label") or "Abrir no Google Maps").strip()
        if url and url not in seen_urls:
            seen_urls.add(url)
            out_links.append({"label": label[:60], "url": url[:800]})

    if route_cfg:
        durl = google_maps_directions_url(
            route_cfg.get("origin", ""),
            route_cfg.get("destination", ""),
            route_cfg.get("mode", "DRIVE"),
            route_cfg.get("start"),
            route_cfg.get("end"),
        )
        if durl and durl not in seen_urls:
            seen_urls.add(durl)
            out_links.insert(0, {"label": "Abrir rota no Google Maps", "url": durl})
    if not out_links and markers:
        m0 = markers[0]
        surl = m0.get("google_maps_url") or google_maps_search_url(
            m0.get("name", ""), m0.get("address", ""), m0.get("place_id", ""), m0.get("lat"), m0.get("lng")
        )
        if surl:
            out_links.append({"label": "Abrir no Google Maps", "url": surl})

    cfg: Dict[str, Any] = {
        "version": 1,
        "kind": kind,
        "title": str(title or "").strip()[:140],
        "center": {"lat": round(c_lat_lng[0], 6), "lng": round(c_lat_lng[1], 6)},
        "zoom": z,
        "places": markers,
        "attribution": ATTRIBUTION,
        "source": "google_maps",
    }
    if route_cfg:
        cfg["route"] = route_cfg
    if out_links:
        cfg["links"] = out_links
    return cfg


def _project(points: List[Tuple[float, float]], width: int, height: int, pad: int = 28) -> List[Tuple[float, float]]:
    if not points:
        return []
    lats = [p[0] for p in points]
    lngs = [p[1] for p in points]
    min_lat, max_lat = min(lats), max(lats)
    min_lng, max_lng = min(lngs), max(lngs)
    span_lat = max(max_lat - min_lat, 1e-5)
    span_lng = max(max_lng - min_lng, 1e-5)
    cos_lat = max(0.2, math.cos(math.radians((min_lat + max_lat) / 2.0)))
    adj_lng = span_lng * cos_lat
    scale = min((width - 2 * pad) / adj_lng, (height - 2 * pad) / span_lat)
    out: List[Tuple[float, float]] = []
    for lat, lng in points:
        x = pad + (lng - min_lng) * cos_lat * scale
        y = height - pad - (lat - min_lat) * scale
        out.append((round(x, 1), round(y, 1)))
    return out


def build_svg(map_cfg: Dict[str, Any], width: int = 640, height: int = 340) -> str:
    """Fallback SVG inline (sem CDN) para o card de mapa."""
    places = [p for p in (map_cfg.get("places") or []) if isinstance(p, dict)]
    route = map_cfg.get("route") if isinstance(map_cfg.get("route"), dict) else None
    poly = decode_polyline(str(route.get("polyline") or "")) if route else []
    raw_pts: List[Tuple[float, float]] = [(float(p["lat"]), float(p["lng"])) for p in places if p.get("lat") is not None]
    if route:
        for key in ("start", "end"):
            pt = route.get(key)
            if isinstance(pt, dict) and pt.get("lat") is not None:
                raw_pts.append((float(pt["lat"]), float(pt["lng"])))
        for pt in poly:
            raw_pts.append((pt["lat"], pt["lng"]))
    if not raw_pts:
        c = map_cfg.get("center") or {}
        raw_pts = [(float(c.get("lat", -23.5505)), float(c.get("lng", -46.6333)))]
    proj = _project(raw_pts, width, height)
    n_places = len(places)
    place_xy = proj[:n_places] if n_places else []
    offset = n_places
    route_xy: List[Tuple[float, float]] = []
    if route:
        extra = 0
        if isinstance(route.get("start"), dict):
            extra += 1
        if isinstance(route.get("end"), dict):
            extra += 1
        route_xy = proj[offset + extra:] if poly else []
    title = html.escape(str(map_cfg.get("title") or "Mapa"))
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="100%" height="auto" role="img" aria-label="{title}">',
        f'<rect width="{width}" height="{height}" rx="12" fill="#eef3f8"/>',
    ]
    for gx in range(40, width, 80):
        parts.append(f'<line x1="{gx}" y1="0" x2="{gx}" y2="{height}" stroke="#dbe5ef" stroke-width="1"/>')
    for gy in range(40, height, 80):
        parts.append(f'<line x1="0" y1="{gy}" x2="{width}" y2="{gy}" stroke="#dbe5ef" stroke-width="1"/>')
    if route_xy:
        d = " ".join(f"{'M' if i == 0 else 'L'}{x},{y}" for i, (x, y) in enumerate(route_xy))
        parts.append(f'<path d="{d}" fill="none" stroke="#2563eb" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>')
    for i, (p, xy) in enumerate(zip(places, place_xy), start=1):
        x, y = xy
        parts.append(f'<circle cx="{x}" cy="{y}" r="12" fill="#dc2626" stroke="#fff" stroke-width="2"/>')
        parts.append(f'<text x="{x}" y="{y + 4}" text-anchor="middle" font-family="Arial,sans-serif" font-size="12" font-weight="700" fill="#fff">{i}</text>')
    if route and route_xy:
        for xy, color in ((route_xy[0], "#16a34a"), (route_xy[-1], "#dc2626")):
            x, y = xy
            parts.append(f'<circle cx="{x}" cy="{y}" r="8" fill="{color}" stroke="#fff" stroke-width="2"/>')
    parts.append(f'<text x="12" y="{height - 12}" font-family="Arial,sans-serif" font-size="11" fill="#475569">{html.escape(str(map_cfg.get("attribution") or ATTRIBUTION))} - OpenStreetMap</text>')
    parts.append("</svg>")
    return "".join(parts)


def build_interactive_html(map_cfg: Dict[str, Any], height: int = 340) -> str:
    """HTML autocontido com Leaflet/OSM (usado para preview e testes)."""
    safe_json = json.dumps(map_cfg, ensure_ascii=False).replace("</", "<\\/")
    return f"""<!DOCTYPE html>
<html lang="pt-BR"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<style>html,body,#map{{margin:0;height:{height}px;width:100%;background:#eef3f8}} .attr{{position:absolute;right:6px;bottom:4px;z-index:500;font:10px Arial;color:#334155;background:rgba(255,255,255,.8);padding:1px 4px;border-radius:3px}}</style>
</head><body><div id="map"></div><div class="attr">Dados do Google Maps - &copy; OpenStreetMap</div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
(function(){{
  var cfg = {safe_json};
  var el = document.getElementById('map');
  if (!window.L) {{ el.innerHTML = '<div style="padding:16px;font:13px Arial;color:#334155">Mapa interativo indisponivel offline.</div>'; return; }}
  var map = L.map(el, {{zoomControl:true, attributionControl:false}}).setView([cfg.center.lat, cfg.center.lng], cfg.zoom || 14);
  L.tileLayer('https://{{s}}.tile.openstreetmap.org/{{z}}/{{x}}/{{y}}.png', {{maxZoom:19}}).addTo(map);
  var pts = [];
  (cfg.places || []).forEach(function(p, i) {{
    if (typeof p.lat !== 'number' || typeof p.lng !== 'number') return;
    var m = L.marker([p.lat, p.lng]).addTo(map);
    var html = '<b>' + (i + 1) + '. ' + String(p.name || '').replace(/[<>&]/g, '') + '</b>';
    if (p.address) html += '<br>' + String(p.address).replace(/[<>&]/g, '');
    if (p.google_maps_url) html += '<br><a href="' + p.google_maps_url + '" target="_blank" rel="noopener">Abrir no Google Maps</a>';
    m.bindPopup(html);
    pts.push([p.lat, p.lng]);
  }});
  if (cfg.route && cfg.route.polyline) {{
    try {{
      var coords = [];
      var s = cfg.route.polyline, idx = 0, lat = 0, lng = 0;
      while (idx < s.length) {{
        for (var k = 0; k < 2; k++) {{
          var shift = 0, result = 0, b;
          do {{ b = s.charCodeAt(idx++) - 63; result |= (b & 0x1f) << shift; shift += 5; }} while (b >= 0x20);
          var d = (result & 1) ? ~(result >> 1) : (result >> 1);
          if (k === 0) lat += d; else lng += d;
        }}
        coords.push([lat / 1e5, lng / 1e5]);
      }}
      if (coords.length) {{
        L.polyline(coords, {{color:'#2563eb', weight:5}}).addTo(map);
        coords.forEach(function(c) {{ pts.push(c); }});
      }}
    }} catch (e) {{}}
  }}
  if (pts.length > 1) map.fitBounds(L.latLngBounds(pts).pad(0.15));
}})();
</script></body></html>"""
