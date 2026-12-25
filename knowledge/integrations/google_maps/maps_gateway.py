# -*- coding: utf-8 -*-
"""Gateway da integracao Google Maps (servidor).

Usa a credencial compartilhada do ambiente (GOOGLE_MAPS_API_KEY) e nunca a
devolve em respostas, logs ou mensagens de erro. APIs primarias:
  - Places API (New): searchText, searchNearby, autocomplete, place details
  - Routes API: computeRoutes
Fallbacks opcionais: Geocoding API e Maps Static API (se ativadas no projeto).
"""
from __future__ import annotations

import hashlib
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, List, Optional, Tuple

from .maps_security import (
    MapsSecurityError,
    assert_allowed_url,
    get_api_key,
    hash_query,
    normalize_mode,
    redact,
    validate_coords,
    validate_location,
    validate_max_results,
    validate_place_id,
    validate_query,
    validate_radius,
)
from .maps_usage import UsageTracker
from .maps_visualizer import google_maps_directions_url, google_maps_search_url

PLACES_SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"
PLACES_NEARBY_URL = "https://places.googleapis.com/v1/places:searchNearby"
PLACES_AUTOCOMPLETE_URL = "https://places.googleapis.com/v1/places:autocomplete"
PLACES_DETAILS_URL = "https://places.googleapis.com/v1/places/"
ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
LEGACY_GEOCODE_URL = "https://maps.googleapis.com/maps/api/geocode/json"
STATIC_MAP_URL = "https://maps.googleapis.com/maps/api/staticmap"

SEARCH_FIELDS = ",".join([
    "places.id",
    "places.displayName",
    "places.formattedAddress",
    "places.shortFormattedAddress",
    "places.location",
    "places.types",
    "places.rating",
    "places.userRatingCount",
    "places.nationalPhoneNumber",
    "places.internationalPhoneNumber",
    "places.websiteUri",
    "places.googleMapsUri",
    "places.regularOpeningHours.openNow",
    "places.regularOpeningHours.weekdayDescriptions",
    "places.priceLevel",
    "places.businessStatus",
    "places.primaryTypeDisplayName",
    "places.editorialSummary",
])

DETAILS_FIELDS = ",".join([
    "id",
    "displayName",
    "formattedAddress",
    "shortFormattedAddress",
    "location",
    "types",
    "rating",
    "userRatingCount",
    "nationalPhoneNumber",
    "internationalPhoneNumber",
    "websiteUri",
    "googleMapsUri",
    "regularOpeningHours",
    "priceLevel",
    "businessStatus",
    "editorialSummary",
    "primaryTypeDisplayName",
])

ROUTES_FIELDS = ",".join([
    "routes.distanceMeters",
    "routes.duration",
    "routes.description",
    "routes.legs.distanceMeters",
    "routes.legs.duration",
    "routes.legs.startLocation.latLng",
    "routes.legs.endLocation.latLng",
    "routes.legs.steps.navigationInstruction",
    "routes.legs.steps.distanceMeters",
    "routes.legs.steps.staticDuration",
    "routes.legs.steps.localizedValues",
    "routes.polyline.encodedPolyline",
])

ROUTES_FIELDS_BASIC = ",".join([
    "routes.distanceMeters",
    "routes.duration",
    "routes.description",
    "routes.legs.distanceMeters",
    "routes.legs.duration",
    "routes.legs.startLocation.latLng",
    "routes.legs.endLocation.latLng",
    "routes.legs.steps.navigationInstruction",
    "routes.legs.steps.distanceMeters",
    "routes.legs.steps.staticDuration",
    "routes.polyline.encodedPolyline",
])

AUTOCOMPLETE_FIELDS = ",".join([
    "suggestions.placePrediction.placeId",
    "suggestions.placePrediction.text.text",
    "suggestions.placePrediction.structuredFormat.mainText.text",
    "suggestions.placePrediction.structuredFormat.secondaryText.text",
])

CACHE_TTL = {
    "search_places": 600,
    "nearby": 600,
    "geocode": 86400,
    "reverse_geocode": 86400,
    "directions": 300,
    "distance_matrix": 300,
    "autocomplete": 3600,
    "place_details": 3600,
    "static_map": 3600,
}

ACTION_ALIASES = {
    "places": "search_places",
    "places_search": "search_places",
    "search": "search_places",
    "search_places": "search_places",
    "nearby": "nearby",
    "search_nearby": "nearby",
    "geocode": "geocode",
    "geocoding": "geocode",
    "reverse": "reverse_geocode",
    "reverse_geocode": "reverse_geocode",
    "directions": "directions",
    "route": "directions",
    "routes": "directions",
    "distance": "distance_matrix",
    "distance_matrix": "distance_matrix",
    "autocomplete": "autocomplete",
    "place_details": "place_details",
    "details": "place_details",
    "static_map": "static_map",
}


class MapsApiError(Exception):
    def __init__(self, message: str, code: str = "api_error", status: int = 0):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status = status


class MapsUsageError(MapsApiError):
    def __init__(self, message: str, summary: Optional[Dict[str, Any]] = None):
        super().__init__(message, code="usage_limit", status=429)
        self.summary = summary or {}


def _parse_duration(value: Any) -> float:
    if value is None:
        return 0.0
    if isinstance(value, (int, float)):
        return float(value)
    s = str(value).strip().lower()
    if s.endswith("s"):
        s = s[:-1]
    try:
        return float(s)
    except ValueError:
        return 0.0


def _format_distance(meters: Any) -> str:
    try:
        m = float(meters)
    except (TypeError, ValueError):
        return ""
    if m < 1000:
        return f"{int(round(m))} m"
    km = m / 1000.0
    if km >= 100:
        return f"{km:,.0f} km".replace(",", ".")
    return f"{km:.1f} km".replace(".", ",")


def _format_duration(seconds: Any) -> str:
    try:
        s = float(seconds)
    except (TypeError, ValueError):
        return ""
    total_min = int(round(s / 60.0))
    if total_min < 1:
        return "menos de 1 min"
    if total_min < 60:
        return f"{total_min} min"
    h, m = divmod(total_min, 60)
    return f"{h} h" if m == 0 else f"{h} h {m} min"


class _TTLCache:
    def __init__(self, max_items: int = 500):
        self.max_items = max_items
        self._data: Dict[str, Tuple[float, Any]] = {}

    def get(self, key: str) -> Any:
        hit = self._data.get(key)
        if not hit:
            return None
        exp, val = hit
        if exp < time.time():
            self._data.pop(key, None)
            return None
        return val

    def set(self, key: str, value: Any, ttl: int) -> None:
        if len(self._data) >= self.max_items:
            now = time.time()
            for k in [k for k, (exp, _) in self._data.items() if exp < now]:
                self._data.pop(k, None)
            if len(self._data) >= self.max_items:
                oldest = min(self._data.items(), key=lambda kv: kv[1][0])[0]
                self._data.pop(oldest, None)
        self._data[key] = (time.time() + max(1, int(ttl)), value)


def _norm_cache_value(value: Any) -> Any:
    if isinstance(value, str):
        return re.sub(r"\s+", " ", value.strip().lower())[:320]
    if isinstance(value, (int, float)):
        return round(float(value), 5)
    if isinstance(value, dict):
        return {str(k): _norm_cache_value(v) for k, v in sorted(value.items())}
    if isinstance(value, (list, tuple)):
        return [_norm_cache_value(v) for v in value]
    return value


def _default_transport(method: str, url: str, headers: Dict[str, str], body: Optional[bytes], timeout: float) -> Tuple[int, Dict[str, str], bytes]:
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, dict(resp.headers.items()), resp.read()
    except urllib.error.HTTPError as e:
        try:
            raw = e.read()
        except Exception:
            raw = b""
        return int(e.code), dict(e.headers.items()) if e.headers else {}, raw
    except urllib.error.URLError as e:
        reason = getattr(e, "reason", e)
        if "timed out" in str(reason).lower() or "timeout" in str(reason).lower():
            raise MapsApiError("tempo esgotado ao consultar o Google Maps", code="timeout")
        raise MapsApiError(f"falha de rede ao consultar o Google Maps: {reason}", code="network")
    except TimeoutError:
        raise MapsApiError("tempo esgotado ao consultar o Google Maps", code="timeout")


class GoogleMapsGateway:
    def __init__(
        self,
        api_key: Optional[str] = None,
        usage: Optional[UsageTracker] = None,
        timeout: float = 12.0,
        cache: Optional[_TTLCache] = None,
        transport: Optional[Callable[..., Tuple[int, Dict[str, str], bytes]]] = None,
        language: str = "pt-BR",
    ) -> None:
        self._api_key = api_key
        self.usage = usage if usage is not None else UsageTracker()
        self.timeout = float(timeout)
        self.cache = cache if cache is not None else _TTLCache()
        self._transport = transport or _default_transport
        self.language = language

    @property
    def api_key(self) -> str:
        if not self._api_key:
            try:
                self._api_key = get_api_key()
            except MapsSecurityError as e:
                raise MapsApiError(str(e), code="missing_key")
        return self._api_key

    def _headers(self, field_mask: str = "") -> Dict[str, str]:
        h = {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": self.api_key,
        }
        if field_mask:
            h["X-Goog-FieldMask"] = field_mask
        return h

    def _http(self, method: str, url: str, headers: Dict[str, str], body: Optional[bytes] = None) -> Tuple[int, Dict[str, str], bytes]:
        assert_allowed_url(url)
        try:
            return self._transport(method, url, headers, body, self.timeout)
        except MapsApiError:
            raise
        except Exception as e:
            raise MapsApiError(redact(e, self._api_key), code="network")

    def _json_request(
        self,
        method: str,
        url: str,
        headers: Dict[str, str],
        payload: Optional[Dict[str, Any]] = None,
        params: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        if params:
            clean = {k: v for k, v in params.items() if v is not None and v != ""}
            sep = "&" if "?" in url else "?"
            url = url + sep + urllib.parse.urlencode(clean)
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
        status, _hdrs, raw = self._http(method, url, headers, body)
        text = raw.decode("utf-8", "replace") if raw else ""
        try:
            data = json.loads(text) if text else {}
        except ValueError:
            data = {}
        if not isinstance(data, dict):
            data = {}
        if status >= 400 or isinstance(data.get("error"), dict):
            err = data.get("error") if isinstance(data.get("error"), dict) else {}
            msg = str(err.get("message") or data.get("error_message") or text[:300] or f"HTTP {status}")
            msg = redact(msg, self._api_key)
            ecode = str(err.get("status") or "").upper()
            if status == 429 or "RESOURCE_EXHAUSTED" in ecode or "quota" in msg.lower():
                code = "quota"
            elif status in (401, 403) or "PERMISSION_DENIED" in ecode or "REQUEST_DENIED" in msg.upper():
                code = "request_denied"
            elif status == 400 or "INVALID_ARGUMENT" in ecode:
                code = "invalid"
            else:
                code = "api_error"
            raise MapsApiError(msg, code=code, status=status)
        # Legacy APIs retornam HTTP 200 com status no corpo.
        legacy_status = str(data.get("status") or "").upper()
        if legacy_status and legacy_status not in ("OK", "ZERO_RESULTS"):
            msg = redact(data.get("error_message") or legacy_status, self._api_key)
            if legacy_status in ("REQUEST_DENIED", "OVER_DAILY_LIMIT"):
                code = "request_denied" if legacy_status == "REQUEST_DENIED" else "quota"
            elif legacy_status in ("OVER_QUERY_LIMIT",):
                code = "quota"
            elif legacy_status in ("INVALID_REQUEST", "NOT_FOUND"):
                code = "not_found" if legacy_status == "NOT_FOUND" else "invalid"
            else:
                code = "api_error"
            raise MapsApiError(msg, code=code, status=status)
        return data

    # ------------------------------------------------------------------ Places

    def _normalize_place(self, p: Dict[str, Any]) -> Dict[str, Any]:
        p = p if isinstance(p, dict) else {}
        loc = p.get("location") if isinstance(p.get("location"), dict) else {}
        lat, lng = loc.get("latitude"), loc.get("longitude")
        name = str((p.get("displayName") or {}).get("text") or p.get("name") or "").strip()
        addr = str(p.get("formattedAddress") or p.get("shortFormattedAddress") or "").strip()
        hours_obj = p.get("regularOpeningHours") if isinstance(p.get("regularOpeningHours"), dict) else {}
        phone = str(p.get("nationalPhoneNumber") or p.get("internationalPhoneNumber") or "").strip()
        website = str(p.get("websiteUri") or "").strip()
        gmaps = str(p.get("googleMapsUri") or "").strip()
        place_id = str(p.get("id") or "").strip()
        rating = p.get("rating")
        reviews = p.get("userRatingCount")
        out: Dict[str, Any] = {
            "place_id": place_id,
            "name": name or addr or "Local",
            "address": addr,
            "lat": float(lat) if lat is not None else None,
            "lng": float(lng) if lng is not None else None,
            "types": p.get("types") if isinstance(p.get("types"), list) else [],
            "rating": float(rating) if rating is not None else None,
            "user_ratings": int(reviews) if reviews is not None else None,
            "phone": phone,
            "website": website,
            "google_maps_url": gmaps or google_maps_search_url(name, addr, place_id, lat, lng),
            "open_now": hours_obj.get("openNow") if isinstance(hours_obj.get("openNow"), bool) else None,
            "hours": hours_obj.get("weekdayDescriptions") if isinstance(hours_obj.get("weekdayDescriptions"), list) else [],
            "price_level": p.get("priceLevel") or "",
            "status": p.get("businessStatus") or "",
            "primary_type": str((p.get("primaryTypeDisplayName") or {}).get("text") or "").strip(),
            "summary": str((p.get("editorialSummary") or {}).get("text") or "").strip(),
        }
        return out

    def _places_search_raw(
        self,
        query: str,
        max_results: int,
        location: Optional[Dict[str, float]] = None,
        radius: int = 3000,
        open_now: bool = False,
        language: str = "",
        rank_preference: str = "",
    ) -> List[Dict[str, Any]]:
        body: Dict[str, Any] = {
            "textQuery": query,
            "languageCode": language or self.language,
            "maxResultCount": max_results,
        }
        if location:
            body["locationBias"] = {
                "circle": {
                    "center": {"latitude": location["lat"], "longitude": location["lng"]},
                    "radius": float(radius),
                }
            }
        if open_now:
            body["openNow"] = True
        if rank_preference:
            body["rankPreference"] = rank_preference
        try:
            data = self._json_request("POST", PLACES_SEARCH_URL, self._headers(SEARCH_FIELDS), payload=body)
        except MapsApiError as e:
            # Alguns campos opcionais podem ser recusados: tenta versoes mais simples.
            if e.status == 400 and (open_now or rank_preference):
                body.pop("openNow", None)
                body.pop("rankPreference", None)
                data = self._json_request("POST", PLACES_SEARCH_URL, self._headers(SEARCH_FIELDS), payload=body)
            else:
                raise
        places = [self._normalize_place(p) for p in (data.get("places") or []) if isinstance(p, dict)]
        if open_now:
            filtered = [p for p in places if p.get("open_now") is not False]
            if filtered:
                places = filtered
        return places[:max_results]

    def search_places(
        self,
        query: Any,
        max_results: Any = 8,
        location: Any = None,
        radius: Any = 3000,
        open_now: bool = False,
        language: str = "",
        device_id: str = "default",
    ) -> Dict[str, Any]:
        q = validate_query(query, "query")
        n = validate_max_results(max_results, default=8, max_results=10)
        loc = validate_location(location) if location else None
        r = validate_radius(radius, default=3000)
        places = self._places_search_raw(q, n, loc, r, bool(open_now), language)
        out: Dict[str, Any] = {"query": q, "places": places, "count": len(places), "source": "places_new"}
        if loc:
            out["center"] = loc
            out["radius"] = r
        return out

    def search_nearby(
        self,
        lat: Any,
        lng: Any,
        radius: Any = 3000,
        included_types: Any = None,
        keyword: Any = "",
        max_results: Any = 8,
        open_now: bool = False,
        language: str = "",
        device_id: str = "default",
    ) -> Dict[str, Any]:
        la, ln = validate_coords(lat, lng, "location")
        r = validate_radius(radius, default=3000)
        n = validate_max_results(max_results, default=8, max_results=10)
        kw = validate_query(keyword, "keyword", 160) if keyword else ""
        if kw:
            places = self._places_search_raw(
                kw, n, {"lat": la, "lng": ln}, r, bool(open_now), language, rank_preference="DISTANCE"
            )
        else:
            types = included_types if isinstance(included_types, list) else []
            types = [str(t).strip() for t in types if str(t).strip()][:5]
            body = {
                "locationRestriction": {
                    "circle": {
                        "center": {"latitude": la, "longitude": ln},
                        "radius": float(r),
                    }
                },
                "maxResultCount": n,
                "rankPreference": "DISTANCE",
                "languageCode": language or self.language,
            }
            if types:
                body["includedTypes"] = types
            data = self._json_request("POST", PLACES_NEARBY_URL, self._headers(SEARCH_FIELDS), payload=body)
            places = [self._normalize_place(p) for p in (data.get("places") or []) if isinstance(p, dict)]
            if open_now:
                filtered = [p for p in places if p.get("open_now") is not False]
                if filtered:
                    places = filtered
            places = places[:n]
        return {
            "query": kw if kw else ",".join(types),
            "places": places,
            "count": len(places),
            "center": {"lat": la, "lng": ln},
            "radius": r,
            "source": "places_new",
        }

    def autocomplete(
        self,
        input_text: Any,
        location: Any = None,
        radius: Any = 3000,
        language: str = "",
        device_id: str = "default",
    ) -> Dict[str, Any]:
        q = validate_query(input_text, "input", 160)
        loc = validate_location(location) if location else None
        r = validate_radius(radius, default=3000)
        body: Dict[str, Any] = {
            "input": q,
            "languageCode": language or self.language,
            "includedRegionCodes": ["br"],
        }
        if loc:
            body["locationBias"] = {
                "circle": {"center": {"latitude": loc["lat"], "longitude": loc["lng"]}, "radius": float(r)}
            }
        data = self._json_request("POST", PLACES_AUTOCOMPLETE_URL, self._headers(AUTOCOMPLETE_FIELDS), payload=body)
        sugs: List[Dict[str, Any]] = []
        for s in data.get("suggestions") or []:
            if not isinstance(s, dict):
                continue
            pp = s.get("placePrediction")
            if not isinstance(pp, dict):
                continue
            sf = pp.get("structuredFormat") if isinstance(pp.get("structuredFormat"), dict) else {}
            sugs.append({
                "place_id": str(pp.get("placeId") or ""),
                "text": str((pp.get("text") or {}).get("text") or "").strip(),
                "main_text": str((sf.get("mainText") or {}).get("text") or "").strip(),
                "secondary_text": str((sf.get("secondaryText") or {}).get("text") or "").strip(),
            })
        return {"input": q, "suggestions": sugs[:8], "source": "places_new"}

    def place_details(self, place_id: Any, language: str = "", device_id: str = "default") -> Dict[str, Any]:
        pid = validate_place_id(place_id)
        url = PLACES_DETAILS_URL + urllib.parse.quote(pid, safe="")
        params = {"languageCode": language or self.language}
        data = self._json_request("GET", url, self._headers(DETAILS_FIELDS), params=params)
        place = self._normalize_place(data)
        return {"place": place, "source": "places_new"}

    # --------------------------------------------------------------- Geocoding

    def _legacy_geocode(self, address: str, language: str = "") -> List[Dict[str, Any]]:
        params = {
            "address": address,
            "key": self.api_key,
            "language": language or self.language,
            "region": "br",
        }
        data = self._json_request("GET", LEGACY_GEOCODE_URL, {}, params=params)
        out: List[Dict[str, Any]] = []
        for r in data.get("results") or []:
            if not isinstance(r, dict):
                continue
            geo = (r.get("geometry") or {}).get("location") or {}
            lat, lng = geo.get("lat"), geo.get("lng")
            if lat is None or lng is None:
                continue
            addr = str(r.get("formatted_address") or "").strip()
            pid = str(r.get("place_id") or "")
            out.append({
                "formatted_address": addr,
                "lat": float(lat),
                "lng": float(lng),
                "place_id": pid,
                "name": addr,
                "types": r.get("types") or [],
                "google_maps_url": google_maps_search_url(addr, "", pid, lat, lng),
                "source": "geocoding",
            })
        return out

    def _legacy_reverse(self, lat: float, lng: float, language: str = "") -> List[Dict[str, Any]]:
        params = {
            "latlng": f"{lat},{lng}",
            "key": self.api_key,
            "language": language or self.language,
            "region": "br",
        }
        data = self._json_request("GET", LEGACY_GEOCODE_URL, {}, params=params)
        out: List[Dict[str, Any]] = []
        for r in data.get("results") or []:
            if not isinstance(r, dict):
                continue
            geo = (r.get("geometry") or {}).get("location") or {}
            rlat, rlng = geo.get("lat", lat), geo.get("lng", lng)
            addr = str(r.get("formatted_address") or "").strip()
            pid = str(r.get("place_id") or "")
            out.append({
                "formatted_address": addr,
                "lat": float(rlat),
                "lng": float(rlng),
                "place_id": pid,
                "name": addr,
                "types": r.get("types") or [],
                "google_maps_url": google_maps_search_url(addr, "", pid, rlat, rlng),
                "source": "geocoding",
            })
        return out

    def geocode(self, address: Any, language: str = "", device_id: str = "default") -> Dict[str, Any]:
        q = validate_query(address, "address")
        places = self._places_search_raw(q, 1, None, 3000, False, language)
        if places:
            p = places[0]
            if p.get("lat") is not None and p.get("lng") is not None:
                return {
                    "query": q,
                    "formatted_address": p.get("address") or p.get("name") or q,
                    "lat": p["lat"],
                    "lng": p["lng"],
                    "place_id": p.get("place_id") or "",
                    "name": p.get("name") or "",
                    "types": p.get("types") or [],
                    "google_maps_url": p.get("google_maps_url") or "",
                    "source": "places_new",
                }
        try:
            legacy = self._legacy_geocode(q, language)
            if legacy:
                out = legacy[0]
                out["query"] = q
                return out
        except MapsApiError as e:
            if e.code == "not_found":
                pass
            elif e.code not in ("request_denied", "quota"):
                raise
        raise MapsApiError("nenhum resultado encontrado para o endereco", code="not_found")

    def reverse_geocode(self, lat: Any, lng: Any, language: str = "", device_id: str = "default") -> Dict[str, Any]:
        la, ln = validate_coords(lat, lng, "location")
        for radius in (60, 300):
            try:
                res = self.search_nearby(la, ln, radius=radius, max_results=1, language=language)
                places = res.get("places") or []
                if places:
                    p = places[0]
                    return {
                        "lat": la,
                        "lng": ln,
                        "formatted_address": p.get("address") or p.get("name") or "",
                        "name": p.get("name") or "",
                        "place_id": p.get("place_id") or "",
                        "types": p.get("types") or [],
                        "google_maps_url": p.get("google_maps_url") or google_maps_search_url("", "", p.get("place_id", ""), la, ln),
                        "source": "places_new",
                    }
            except MapsApiError:
                break
        try:
            legacy = self._legacy_reverse(la, ln, language)
            if legacy:
                out = legacy[0]
                out["lat"] = la
                out["lng"] = ln
                return out
        except MapsApiError as e:
            if e.code not in ("request_denied", "quota", "not_found"):
                raise
        raise MapsApiError("nenhum endereco encontrado para essas coordenadas", code="not_found")

    # ------------------------------------------------------------------ Routes

    def _route_endpoint(self, value: Any, label: str) -> Tuple[Dict[str, Any], str]:
        if isinstance(value, dict):
            loc = validate_location(value)
            return (
                {"location": {"latLng": {"latitude": loc["lat"], "longitude": loc["lng"]}}},
                f"{loc['lat']},{loc['lng']}",
            )
        s = validate_query(value, label, 240)
        if re.match(r"^-?\d{1,2}(\.\d+)?\s*,\s*-?\d{1,3}(\.\d+)?$", s):
            parts = [x.strip() for x in s.split(",")]
            la, ln = validate_coords(parts[0], parts[1], label)
            return (
                {"location": {"latLng": {"latitude": la, "longitude": ln}}},
                f"{la},{ln}",
            )
        return {"address": s}, s

    def _compute_route_raw(
        self,
        origin: Any,
        destination: Any,
        mode: str,
        language: str,
        alternatives: bool = False,
        departure_time: Optional[str] = None,
    ) -> Dict[str, Any]:
        o_obj, o_text = self._route_endpoint(origin, "origin")
        d_obj, d_text = self._route_endpoint(destination, "destination")
        m = normalize_mode(mode, "DRIVE")
        body: Dict[str, Any] = {
            "origin": o_obj,
            "destination": d_obj,
            "travelMode": m,
            "languageCode": language or self.language,
            "units": "METRIC",
            "computeAlternativeRoutes": bool(alternatives),
        }
        if m == "TRANSIT":
            dep = departure_time
            if not dep:
                dep = (datetime.now(timezone.utc) + timedelta(minutes=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
            body["departureTime"] = dep
        try:
            data = self._json_request("POST", ROUTES_URL, self._headers(ROUTES_FIELDS), payload=body)
        except MapsApiError as e:
            if e.status == 400 and "localizedValues" in str(e.message):
                data = self._json_request("POST", ROUTES_URL, self._headers(ROUTES_FIELDS_BASIC), payload=body)
            else:
                raise
        routes = data.get("routes") or []
        if not routes or not isinstance(routes[0], dict):
            raise MapsApiError("nenhuma rota encontrada entre origem e destino", code="not_found")
        r = routes[0]
        legs = r.get("legs") if isinstance(r.get("legs"), list) else []
        leg = legs[0] if legs and isinstance(legs[0], dict) else {}
        dist_m = r.get("distanceMeters", leg.get("distanceMeters"))
        dur_s = _parse_duration(r.get("duration") or leg.get("duration"))
        steps_out: List[Dict[str, Any]] = []
        for st in leg.get("steps") or []:
            if not isinstance(st, dict):
                continue
            nav = st.get("navigationInstruction") if isinstance(st.get("navigationInstruction"), dict) else {}
            instr = str(nav.get("instructions") or nav.get("instruction") or "").strip()
            if not instr:
                continue
            lv = st.get("localizedValues") if isinstance(st.get("localizedValues"), dict) else {}
            dist_txt = str((lv.get("distance") or {}).get("text") or "").strip() or _format_distance(st.get("distanceMeters"))
            dur_txt = str((lv.get("staticDuration") or {}).get("text") or "").strip() or _format_duration(
                _parse_duration(st.get("staticDuration"))
            )
            steps_out.append({
                "instruction": instr,
                "maneuver": str(nav.get("maneuver") or ""),
                "distance_text": dist_txt,
                "duration_text": dur_txt,
            })
        start_ll = ((leg.get("startLocation") or {}).get("latLng") or {}) if isinstance(leg.get("startLocation"), dict) else {}
        end_ll = ((leg.get("endLocation") or {}).get("latLng") or {}) if isinstance(leg.get("endLocation"), dict) else {}
        start = None
        end = None
        if start_ll.get("latitude") is not None and start_ll.get("longitude") is not None:
            start = {"lat": float(start_ll["latitude"]), "lng": float(start_ll["longitude"])}
        if end_ll.get("latitude") is not None and end_ll.get("longitude") is not None:
            end = {"lat": float(end_ll["latitude"]), "lng": float(end_ll["longitude"])}
        poly = str((r.get("polyline") or {}).get("encodedPolyline") or "")
        return {
            "origin": o_text,
            "destination": d_text,
            "mode": m,
            "distance_meters": int(dist_m) if dist_m is not None else None,
            "distance_text": _format_distance(dist_m),
            "duration_seconds": int(round(dur_s)) if dur_s else None,
            "duration_text": _format_duration(dur_s),
            "steps": steps_out,
            "polyline": poly,
            "start": start,
            "end": end,
            "google_maps_url": google_maps_directions_url(o_text, d_text, m, start, end),
            "source": "routes_new",
        }

    def directions(
        self,
        origin: Any,
        destination: Any,
        mode: Any = "DRIVE",
        language: str = "",
        alternatives: bool = False,
        departure_time: Optional[str] = None,
        device_id: str = "default",
    ) -> Dict[str, Any]:
        return self._compute_route_raw(origin, destination, str(mode or "DRIVE"), language, bool(alternatives), departure_time)

    def _as_list(self, value: Any, label: str) -> List[Any]:
        if isinstance(value, (list, tuple)):
            items = [v for v in value if v is not None and str(v).strip()]
        else:
            s = str(value or "").strip()
            items = [x.strip() for x in s.split("|") if x.strip()] if "|" in s else ([s] if s else [])
        if not items:
            raise MapsApiError(f"{label} obrigatorio", code="invalid")
        return items[:4]

    def distance_matrix(
        self,
        origins: Any,
        destinations: Any,
        mode: Any = "DRIVE",
        language: str = "",
        device_id: str = "default",
    ) -> Dict[str, Any]:
        o_list = self._as_list(origins, "origins")
        d_list = self._as_list(destinations, "destinations")
        m = normalize_mode(mode, "DRIVE")
        pairs: List[Dict[str, Any]] = []
        for o in o_list:
            for d in d_list[:4]:
                if len(pairs) >= 8:
                    break
                try:
                    r = self._compute_route_raw(o, d, m, language, False)
                    pairs.append({
                        "origin": r["origin"],
                        "destination": r["destination"],
                        "ok": True,
                        "distance_meters": r["distance_meters"],
                        "distance_text": r["distance_text"],
                        "duration_seconds": r["duration_seconds"],
                        "duration_text": r["duration_text"],
                        "error": "",
                    })
                except MapsApiError as e:
                    pairs.append({
                        "origin": str(o),
                        "destination": str(d),
                        "ok": False,
                        "error": e.message,
                    })
        if not any(p.get("ok") for p in pairs):
            first_err = next((p.get("error") for p in pairs if p.get("error")), "nenhuma rota encontrada")
            raise MapsApiError(str(first_err), code="not_found")
        first_ok = next(p for p in pairs if p.get("ok"))
        return {
            "mode": m,
            "pairs": pairs,
            "google_maps_url": google_maps_directions_url(first_ok["origin"], first_ok["destination"], m),
            "source": "routes_new",
        }

    # --------------------------------------------------------------- Static map

    def static_map(
        self,
        center: Any,
        zoom: Any = 14,
        size: str = "640x400",
        markers: Any = None,
        device_id: str = "default",
    ) -> Dict[str, Any]:
        if isinstance(center, dict):
            loc = validate_location(center)
            center_txt = f"{loc['lat']},{loc['lng']}"
        else:
            s = str(center or "").strip()
            parts = [x.strip() for x in s.split(",")]
            if len(parts) != 2:
                raise MapsApiError("center deve ser {lat, lng} ou 'lat,lng'", code="invalid")
            la, ln = validate_coords(parts[0], parts[1], "center")
            center_txt = f"{la},{ln}"
        try:
            z = int(float(zoom))
        except (TypeError, ValueError):
            z = 14
        z = max(1, min(20, z))
        sz = str(size or "640x400").strip().lower()
        if not re.match(r"^\d{2,4}x\d{2,4}$", sz):
            sz = "640x400"
        w, h = [int(x) for x in sz.split("x")]
        if w > 640 or h > 640:
            sz = "640x400"
        params: Dict[str, Any] = {
            "center": center_txt,
            "zoom": z,
            "size": sz,
            "language": self.language,
            "key": self.api_key,
        }
        if markers:
            mlist = markers if isinstance(markers, list) else [markers]
            parts_m: List[str] = []
            for m in mlist[:10]:
                if isinstance(m, dict) and m.get("lat") is not None and m.get("lng") is not None:
                    la, ln = validate_coords(m.get("lat"), m.get("lng"), "marker")
                    parts_m.append(f"{la},{ln}")
                elif isinstance(m, str) and re.match(r"^-?\d", m.strip()):
                    parts_m.append(m.strip())
            if parts_m:
                params["markers"] = "|".join(parts_m)
        url = STATIC_MAP_URL + "?" + urllib.parse.urlencode(params)
        status, hdrs, raw = self._http("GET", url, {})
        if status >= 400 or not raw or (hdrs.get("Content-Type", "").lower().startswith("text/")):
            raise MapsApiError(
                "Maps Static API nao esta ativada no projeto Google Cloud",
                code="static_map_unavailable",
                status=status,
            )
        return {
            "center": center_txt,
            "zoom": z,
            "size": sz,
            "content_type": hdrs.get("Content-Type", "image/png"),
            "bytes": len(raw),
            "available": True,
            "source": "static_maps",
        }

    # ----------------------------------------------------------------- Execute

    def _dispatch(self, action: str, params: Dict[str, Any], device_id: str) -> Any:
        p = params if isinstance(params, dict) else {}
        if action == "search_places":
            return self.search_places(
                query=p.get("query") or p.get("q") or p.get("text"),
                max_results=p.get("max_results", 8),
                location=p.get("location"),
                radius=p.get("radius", 3000),
                open_now=bool(p.get("open_now", False)),
                language=str(p.get("language") or self.language),
                device_id=device_id,
            )
        if action == "nearby":
            return self.search_nearby(
                lat=p.get("lat", p.get("latitude")),
                lng=p.get("lng", p.get("longitude")),
                radius=p.get("radius", 3000),
                included_types=p.get("included_types") or p.get("types"),
                keyword=p.get("keyword") or p.get("query") or "",
                max_results=p.get("max_results", 8),
                open_now=bool(p.get("open_now", False)),
                language=str(p.get("language") or self.language),
                device_id=device_id,
            )
        if action == "geocode":
            return self.geocode(p.get("address") or p.get("query"), language=str(p.get("language") or self.language), device_id=device_id)
        if action == "reverse_geocode":
            return self.reverse_geocode(
                p.get("lat", p.get("latitude")),
                p.get("lng", p.get("longitude")),
                language=str(p.get("language") or self.language),
                device_id=device_id,
            )
        if action == "directions":
            return self.directions(
                origin=p.get("origin"),
                destination=p.get("destination"),
                mode=p.get("mode", "DRIVE"),
                language=str(p.get("language") or self.language),
                alternatives=bool(p.get("alternatives", False)),
                departure_time=p.get("departure_time"),
                device_id=device_id,
            )
        if action == "distance_matrix":
            return self.distance_matrix(
                origins=p.get("origins") if p.get("origins") is not None else p.get("origin"),
                destinations=p.get("destinations") if p.get("destinations") is not None else p.get("destination"),
                mode=p.get("mode", "DRIVE"),
                language=str(p.get("language") or self.language),
                device_id=device_id,
            )
        if action == "autocomplete":
            return self.autocomplete(
                input_text=p.get("input") or p.get("query"),
                location=p.get("location"),
                radius=p.get("radius", 3000),
                language=str(p.get("language") or self.language),
                device_id=device_id,
            )
        if action == "place_details":
            return self.place_details(
                p.get("place_id") or p.get("id"),
                language=str(p.get("language") or self.language),
                device_id=device_id,
            )
        if action == "static_map":
            return self.static_map(
                center=p.get("center") or {"lat": p.get("lat"), "lng": p.get("lng")},
                zoom=p.get("zoom", 14),
                size=p.get("size", "640x400"),
                markers=p.get("markers"),
                device_id=device_id,
            )
        raise MapsApiError("acao do Google Maps invalida", code="invalid")

    def execute(self, action: Any, params: Optional[Dict[str, Any]] = None, device_id: str = "default") -> Dict[str, Any]:
        t0 = time.time()
        raw_action = str(action or "").strip().lower()
        act = ACTION_ALIASES.get(raw_action, raw_action)
        device_id = str(device_id or "default")[:80]
        if act not in CACHE_TTL:
            return {
                "ok": False,
                "action": raw_action,
                "error": "acao do Google Maps invalida",
                "code": "invalid",
                "cached": False,
                "ms": int((time.time() - t0) * 1000),
            }
        params = params if isinstance(params, dict) else {}
        cache_key = hashlib.sha256(
            json.dumps({"a": act, "p": _norm_cache_value(params)}, ensure_ascii=False, sort_keys=True).encode("utf-8")
        ).hexdigest()[:24]
        hit = self.cache.get(cache_key)
        if hit is not None:
            try:
                self.usage.record(device_id, act, ok=True, cached=True, units=0)
            except Exception:
                pass
            return {
                "ok": True,
                "action": act,
                "data": hit,
                "cached": True,
                "ms": int((time.time() - t0) * 1000),
            }
        try:
            st = self.usage.check(device_id, act)
            if not st.get("allowed"):
                raise MapsUsageError(st.get("reason") or "limite de consultas ao Google Maps atingido", st)
            data = self._dispatch(act, params, device_id)
            self.cache.set(cache_key, data, CACHE_TTL.get(act, 600))
            self.usage.record(device_id, act, ok=True, cached=False, units=1)
            return {
                "ok": True,
                "action": act,
                "data": data,
                "cached": False,
                "ms": int((time.time() - t0) * 1000),
            }
        except MapsUsageError as e:
            try:
                self.usage.record(device_id, act, ok=False, cached=False, units=0, error=e.message)
            except Exception:
                pass
            return {
                "ok": False,
                "action": act,
                "error": e.message,
                "code": e.code,
                "summary": getattr(e, "summary", {}),
                "cached": False,
                "ms": int((time.time() - t0) * 1000),
            }
        except MapsApiError as e:
            msg = redact(e.message, self._api_key)
            try:
                self.usage.record(device_id, act, ok=False, cached=False, units=0, error=msg)
            except Exception:
                pass
            return {
                "ok": False,
                "action": act,
                "error": msg,
                "code": e.code,
                "cached": False,
                "ms": int((time.time() - t0) * 1000),
            }
        except MapsSecurityError as e:
            msg = redact(e, self._api_key)
            try:
                self.usage.record(device_id, act, ok=False, cached=False, units=0, error=msg)
            except Exception:
                pass
            return {
                "ok": False,
                "action": act,
                "error": msg,
                "code": "invalid",
                "cached": False,
                "ms": int((time.time() - t0) * 1000),
            }
        except Exception as e:
            msg = redact(e, self._api_key)
            try:
                self.usage.record(device_id, act, ok=False, cached=False, units=0, error=msg)
            except Exception:
                pass
            return {
                "ok": False,
                "action": act,
                "error": msg,
                "code": "internal",
                "cached": False,
                "ms": int((time.time() - t0) * 1000),
            }
