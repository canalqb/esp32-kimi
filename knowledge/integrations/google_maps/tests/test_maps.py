# -*- coding: utf-8 -*-
"""Testes unitarios da integracao Google Maps (sem rede e sem chave real)."""
from __future__ import annotations

import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT.parent) not in sys.path:
    sys.path.insert(0, str(ROOT.parent))

import google_maps  # noqa: E402
from google_maps.maps_gateway import (  # noqa: E402
    GoogleMapsGateway,
    MapsApiError,
    ROUTES_URL,
    PLACES_SEARCH_URL,
    PLACES_NEARBY_URL,
    PLACES_AUTOCOMPLETE_URL,
    LEGACY_GEOCODE_URL,
    STATIC_MAP_URL,
)
from google_maps.maps_router import (  # noqa: E402
    execute_maps_tool,
    parse_maps_query,
    run_maps_query,
)
from google_maps.maps_usage import UsageTracker  # noqa: E402

FAKE_KEY = "TEST-KEY-NOT-REAL-1234567890"


def json_resp(data, status=200):
    return status, {"Content-Type": "application/json"}, json.dumps(data).encode("utf-8")


class FakeTransport:
    def __init__(self, handler):
        self.handler = handler
        self.calls = []

    def __call__(self, method, url, headers, body, timeout):
        self.calls.append({
            "method": method,
            "url": url,
            "headers": dict(headers or {}),
            "body": json.loads(body.decode("utf-8")) if body else None,
            "timeout": timeout,
        })
        return self.handler(method, url, headers, body, timeout)


PLACES_RESP = {
    "places": [
        {
            "id": "ChIJ123abc",
            "displayName": {"text": "Hospital Exemplo"},
            "formattedAddress": "Av. Exemplo, 100 - Bela Vista, Sao Paulo - SP",
            "location": {"latitude": -23.5614, "longitude": -46.6559},
            "types": ["hospital", "point_of_interest"],
            "rating": 4.5,
            "userRatingCount": 1200,
            "nationalPhoneNumber": "(11) 3000-0000",
            "websiteUri": "https://exemplo.org.br",
            "googleMapsUri": "https://maps.google.com/?cid=123",
            "regularOpeningHours": {"openNow": True, "weekdayDescriptions": ["segunda-feira: Aberto 24 horas"]},
            "primaryTypeDisplayName": {"text": "Hospital"},
        },
        {
            "id": "ChIJ456def",
            "displayName": {"text": "Clinica Exemplo"},
            "formattedAddress": "Rua Teste, 200 - Sao Paulo - SP",
            "location": {"latitude": -23.57, "longitude": -46.66},
            "types": ["hospital"],
            "rating": 4.1,
            "userRatingCount": 80,
            "regularOpeningHours": {"openNow": False},
        },
    ]
}

ROUTES_RESP = {
    "routes": [
        {
            "distanceMeters": 12400,
            "duration": "1500s",
            "polyline": {"encodedPolyline": "_p~iF~ps|U_ulLnnqC_mqNvxq`@"},
            "legs": [
                {
                    "distanceMeters": 12400,
                    "duration": "1500s",
                    "startLocation": {"latLng": {"latitude": -23.5614, "longitude": -46.6559}},
                    "endLocation": {"latLng": {"latitude": -23.6261, "longitude": -46.6565}},
                    "steps": [
                        {
                            "distanceMeters": 400,
                            "staticDuration": "60s",
                            "navigationInstruction": {"maneuver": "TURN_RIGHT", "instructions": "Siga na Av. Paulista"},
                            "localizedValues": {
                                "distance": {"text": "0,4 km"},
                                "staticDuration": {"text": "1 min"},
                            },
                        }
                    ],
                }
            ],
        }
    ]
}

AUTOCOMPLETE_RESP = {
    "suggestions": [
        {
            "placePrediction": {
                "placeId": "ChIJauto1",
                "text": {"text": "Avenida Paulista, Sao Paulo"},
                "structuredFormat": {
                    "mainText": {"text": "Avenida Paulista"},
                    "secondaryText": {"text": "Sao Paulo"},
                },
            }
        }
    ]
}


class ParserTests(unittest.TestCase):
    def test_places_search(self):
        p = parse_maps_query("Restaurantes em Sao Paulo")
        self.assertIsNotNone(p)
        self.assertEqual(p["intent"], "search_places")
        self.assertIn("restaurantes", p["query"].lower())
        self.assertEqual(p["category"]["types"], ["restaurant"])

    def test_nearby_needs_location(self):
        p = parse_maps_query("Hospitais perto de mim")
        self.assertEqual(p["intent"], "nearby")
        self.assertTrue(p["needs_location"])
        self.assertEqual(p["included_types"], ["hospital"])

    def test_nearby_with_location(self):
        p = parse_maps_query("Hospitais perto de mim", {"lat": -23.5614, "lng": -46.6559})
        self.assertEqual(p["intent"], "nearby")
        self.assertFalse(p["needs_location"])
        self.assertEqual(p["location"]["lat"], -23.5614)
        self.assertEqual(p["included_types"], ["hospital"])

    def test_nearby_open_now(self):
        p = parse_maps_query("Farmacias abertas agora perto de mim", {"lat": -23.5, "lng": -46.6})
        self.assertEqual(p["intent"], "nearby")
        self.assertTrue(p["open_now"])
        self.assertEqual(p["included_types"], ["pharmacy"])
        self.assertEqual(p["keyword"], "")

    def test_nearby_reference(self):
        p = parse_maps_query("Restaurantes perto da Avenida Paulista")
        self.assertEqual(p["intent"], "nearby")
        self.assertEqual(p["reference"], "avenida paulista")
        self.assertFalse(p["needs_location"])

    def test_directions_pair(self):
        p = parse_maps_query("Como chegar de Avenida Paulista, 1578 para o Aeroporto de Congonhas")
        self.assertEqual(p["intent"], "directions")
        self.assertEqual(p["origin"], "avenida paulista, 1578")
        self.assertEqual(p["destination"], "aeroporto de congonhas")
        self.assertEqual(p["mode"], "DRIVE")

    def test_directions_destination_only_needs_origin(self):
        p = parse_maps_query("Como chegar ao Aeroporto de Congonhas a pe")
        self.assertEqual(p["intent"], "directions")
        self.assertEqual(p["destination"], "aeroporto de congonhas")
        self.assertEqual(p["mode"], "WALK")
        self.assertTrue(p["needs_location"])

    def test_directions_with_user_location(self):
        p = parse_maps_query("Como chegar ao Aeroporto de Congonhas", {"lat": -23.56, "lng": -46.65})
        self.assertEqual(p["intent"], "directions")
        self.assertFalse(p["needs_location"])
        self.assertEqual(p["origin"]["lat"], -23.56)

    def test_directions_saindo_de(self):
        p = parse_maps_query("Rota para o Aeroporto saindo de Avenida Paulista")
        self.assertEqual(p["intent"], "directions")
        self.assertEqual(p["origin"], "avenida paulista")
        self.assertEqual(p["destination"], "aeroporto")

    def test_distance_matrix(self):
        p = parse_maps_query("Distancia entre Curitiba e Florianopolis")
        self.assertEqual(p["intent"], "distance_matrix")
        self.assertEqual(p["origin"], "curitiba")
        self.assertEqual(p["destination"], "florianopolis")

    def test_geocode(self):
        p = parse_maps_query("Qual o endereco da Avenida Paulista, 1578?")
        self.assertEqual(p["intent"], "geocode")
        self.assertEqual(p["query"], "avenida paulista, 1578")

    def test_reverse_geocode(self):
        p = parse_maps_query("Onde fica -23.5614, -46.6559?")
        self.assertEqual(p["intent"], "reverse_geocode")
        self.assertAlmostEqual(p["lat"], -23.5614)
        self.assertAlmostEqual(p["lng"], -46.6559)

    def test_place_details(self):
        p = parse_maps_query("Telefone do hospital Santa Casa")
        self.assertEqual(p["intent"], "place_details")
        self.assertEqual(p["query"], "hospital santa casa")

    def test_autocomplete(self):
        p = parse_maps_query("Sugestoes para Avenida Paulista")
        self.assertEqual(p["intent"], "autocomplete")
        self.assertEqual(p["query"], "avenida paulista")

    def test_explicit_maps_prefix(self):
        p = parse_maps_query("/maps restaurantes em Curitiba")
        self.assertEqual(p["intent"], "search_places")
        self.assertIn("curitiba", p["query"].lower())

    def test_negatives(self):
        for txt in [
            "Crie um mapa mental de vendas",
            "Qual o endereco IP do roteador?",
            "Abra o Google Drive",
            "O que e o Google Maps?",
            "Localizacao de arquivo no projeto",
            "Rota de estudo para concursos",
        ]:
            self.assertIsNone(parse_maps_query(txt), txt)


class GatewayTests(unittest.TestCase):
    def _gw(self, handler, usage=None):
        tr = FakeTransport(handler)
        gw = GoogleMapsGateway(api_key=FAKE_KEY, transport=tr, usage=usage or UsageTracker(daily_limit=100, hourly_limit=100))
        return gw, tr

    def test_search_places_headers_and_parse(self):
        gw, tr = self._gw(lambda *a: json_resp(PLACES_RESP))
        res = gw.execute("search_places", {"query": "hospitais em Sao Paulo", "max_results": 2})
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["action"], "search_places")
        self.assertEqual(len(res["data"]["places"]), 2)
        p0 = res["data"]["places"][0]
        self.assertEqual(p0["name"], "Hospital Exemplo")
        self.assertEqual(p0["phone"], "(11) 3000-0000")
        self.assertTrue(p0["open_now"])
        call = tr.calls[0]
        self.assertEqual(call["url"], PLACES_SEARCH_URL)
        self.assertEqual(call["headers"].get("X-Goog-Api-Key"), FAKE_KEY)
        self.assertIn("places.id", call["headers"].get("X-Goog-FieldMask", ""))
        self.assertNotIn(FAKE_KEY, call["url"])
        self.assertEqual(call["body"]["textQuery"], "hospitais em Sao Paulo")

    def test_nearby_types_uses_search_nearby(self):
        gw, tr = self._gw(lambda *a: json_resp(PLACES_RESP))
        res = gw.execute("nearby", {"lat": -23.5614, "lng": -46.6559, "included_types": ["hospital"], "max_results": 2})
        self.assertTrue(res["ok"], res)
        self.assertEqual(tr.calls[0]["url"], PLACES_NEARBY_URL)
        self.assertEqual(tr.calls[0]["body"]["includedTypes"], ["hospital"])
        self.assertEqual(tr.calls[0]["body"]["locationRestriction"]["circle"]["radius"], 3000.0)

    def test_nearby_keyword_uses_search_text(self):
        gw, tr = self._gw(lambda *a: json_resp(PLACES_RESP))
        res = gw.execute("nearby", {"lat": -23.5614, "lng": -46.6559, "keyword": "pizzaria", "max_results": 2})
        self.assertTrue(res["ok"], res)
        self.assertEqual(tr.calls[0]["url"], PLACES_SEARCH_URL)
        self.assertEqual(tr.calls[0]["body"]["textQuery"], "pizzaria")
        self.assertEqual(tr.calls[0]["body"]["rankPreference"], "DISTANCE")

    def test_geocode_primary_places_new(self):
        gw, tr = self._gw(lambda *a: json_resp(PLACES_RESP))
        res = gw.execute("geocode", {"address": "Avenida Paulista, 1578, Sao Paulo"})
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["data"]["source"], "places_new")
        self.assertEqual(res["data"]["lat"], -23.5614)
        self.assertEqual(tr.calls[0]["url"], PLACES_SEARCH_URL)

    def test_geocode_fallback_legacy(self):
        def handler(method, url, headers, body, timeout):
            if url.startswith(PLACES_SEARCH_URL):
                return json_resp({"places": []})
            return json_resp({
                "status": "OK",
                "results": [{
                    "formatted_address": "Av. Paulista, 1578 - Sao Paulo",
                    "geometry": {"location": {"lat": -23.5614, "lng": -46.6559}},
                    "place_id": "ChIJlegacy",
                    "types": ["street_address"],
                }],
            })
        gw, tr = self._gw(handler)
        res = gw.execute("geocode", {"address": "Avenida Paulista, 1578"})
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["data"]["source"], "geocoding")
        self.assertEqual(len(tr.calls), 2)
        self.assertTrue(tr.calls[1]["url"].startswith(LEGACY_GEOCODE_URL))

    def test_reverse_geocode(self):
        gw, tr = self._gw(lambda *a: json_resp(PLACES_RESP))
        res = gw.execute("reverse_geocode", {"lat": -23.5614, "lng": -46.6559})
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["data"]["formatted_address"], "Av. Exemplo, 100 - Bela Vista, Sao Paulo - SP")
        self.assertEqual(tr.calls[0]["url"], PLACES_NEARBY_URL)
        self.assertEqual(tr.calls[0]["body"]["locationRestriction"]["circle"]["radius"], 60.0)

    def test_directions_parse(self):
        gw, tr = self._gw(lambda *a: json_resp(ROUTES_RESP))
        res = gw.execute("directions", {
            "origin": "Avenida Paulista, 1578, Sao Paulo",
            "destination": "Aeroporto de Congonhas, Sao Paulo",
            "mode": "DRIVE",
        })
        self.assertTrue(res["ok"], res)
        d = res["data"]
        self.assertEqual(d["distance_meters"], 12400)
        self.assertEqual(d["distance_text"], "12,4 km")
        self.assertEqual(d["duration_seconds"], 1500)
        self.assertEqual(d["duration_text"], "25 min")
        self.assertEqual(d["steps"][0]["instruction"], "Siga na Av. Paulista")
        self.assertEqual(d["steps"][0]["distance_text"], "0,4 km")
        self.assertEqual(d["start"], {"lat": -23.5614, "lng": -46.6559})
        self.assertIn("google.com/maps/dir", d["google_maps_url"])
        self.assertEqual(tr.calls[0]["url"], ROUTES_URL)
        self.assertIn("routes.legs.steps.navigationInstruction", tr.calls[0]["headers"].get("X-Goog-FieldMask", ""))

    def test_directions_with_coords(self):
        gw, tr = self._gw(lambda *a: json_resp(ROUTES_RESP))
        res = gw.execute("directions", {"origin": {"lat": -23.5614, "lng": -46.6559}, "destination": "Aeroporto", "mode": "WALK"})
        self.assertTrue(res["ok"], res)
        self.assertEqual(tr.calls[0]["body"]["origin"]["location"]["latLng"]["latitude"], -23.5614)
        self.assertEqual(tr.calls[0]["body"]["travelMode"], "WALK")

    def test_distance_matrix(self):
        gw, tr = self._gw(lambda *a: json_resp(ROUTES_RESP))
        res = gw.execute("distance_matrix", {"origins": ["Curitiba"], "destinations": ["Florianopolis", "Sao Paulo"]})
        self.assertTrue(res["ok"], res)
        self.assertEqual(len(res["data"]["pairs"]), 2)
        self.assertEqual(len(tr.calls), 2)
        self.assertTrue(all(p["ok"] for p in res["data"]["pairs"]))

    def test_autocomplete(self):
        gw, tr = self._gw(lambda *a: json_resp(AUTOCOMPLETE_RESP))
        res = gw.execute("autocomplete", {"input": "Avenida Paulista"})
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["data"]["suggestions"][0]["main_text"], "Avenida Paulista")
        self.assertEqual(tr.calls[0]["url"], PLACES_AUTOCOMPLETE_URL)

    def test_place_details(self):
        gw, tr = self._gw(lambda *a: json_resp(PLACES_RESP["places"][0]))
        res = gw.execute("place_details", {"place_id": "ChIJ123abc"})
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["data"]["place"]["name"], "Hospital Exemplo")
        self.assertEqual(res["data"]["place"]["hours"], ["segunda-feira: Aberto 24 horas"])
        self.assertIn("/places/ChIJ123abc", tr.calls[0]["url"])

    def test_error_redacts_key(self):
        def handler(*a):
            return json_resp({"error": {"code": 403, "status": "PERMISSION_DENIED", "message": f"denied for key {FAKE_KEY}"}}, 403)
        gw, _ = self._gw(handler)
        res = gw.execute("search_places", {"query": "teste"})
        self.assertFalse(res["ok"])
        self.assertNotIn(FAKE_KEY, json.dumps(res))
        self.assertIn("[REDACTED]", res["error"])

    def test_static_map_unavailable(self):
        def handler(*a):
            return 403, {"Content-Type": "text/html"}, b"<html>not activated</html>"
        gw, _ = self._gw(handler)
        res = gw.execute("static_map", {"center": {"lat": -23.56, "lng": -46.65}})
        self.assertFalse(res["ok"])
        self.assertEqual(res["code"], "static_map_unavailable")

    def test_usage_limit_and_cache(self):
        usage = UsageTracker(daily_limit=1, hourly_limit=10)
        gw, tr = self._gw(lambda *a: json_resp(PLACES_RESP), usage=usage)
        r1 = gw.execute("search_places", {"query": "hospitais em Sao Paulo"}, device_id="dev1")
        self.assertTrue(r1["ok"])
        r2 = gw.execute("search_places", {"query": "hospitais em Sao Paulo"}, device_id="dev1")
        self.assertTrue(r2["ok"])
        self.assertTrue(r2["cached"])
        r3 = gw.execute("search_places", {"query": "farmacias em Sao Paulo"}, device_id="dev1")
        self.assertFalse(r3["ok"])
        self.assertEqual(r3["code"], "usage_limit")
        self.assertEqual(len(tr.calls), 1)

    def test_invalid_coords_rejected(self):
        gw, tr = self._gw(lambda *a: json_resp(PLACES_RESP))
        res = gw.execute("nearby", {"lat": 0, "lng": 0})
        self.assertFalse(res["ok"])
        self.assertEqual(res["code"], "invalid")
        self.assertEqual(len(tr.calls), 0)

    def test_missing_key(self):
        old = __import__("os").environ.pop("GOOGLE_MAPS_API_KEY", None)
        try:
            gw = GoogleMapsGateway(api_key=None, transport=FakeTransport(lambda *a: json_resp({})))
            res = gw.execute("search_places", {"query": "teste"})
            self.assertFalse(res["ok"])
            self.assertEqual(res["code"], "missing_key")
        finally:
            if old is not None:
                __import__("os").environ["GOOGLE_MAPS_API_KEY"] = old


class FormatterVisualizerTests(unittest.TestCase):
    def test_decode_polyline(self):
        pts = google_maps.decode_polyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@")
        self.assertEqual(len(pts), 3)
        self.assertAlmostEqual(pts[0]["lat"], 38.5, places=3)
        self.assertAlmostEqual(pts[0]["lng"], -120.2, places=3)
        self.assertAlmostEqual(pts[2]["lat"], 43.252, places=3)
        self.assertAlmostEqual(pts[2]["lng"], -126.453, places=3)

    def test_build_map_places(self):
        places = [
            {"name": "A", "address": "Rua A", "lat": -23.56, "lng": -46.65, "place_id": "p1"},
            {"name": "B", "address": "Rua B", "lat": -23.57, "lng": -46.66, "place_id": "p2"},
        ]
        cfg = google_maps.build_map(places=places, title="Teste")
        self.assertEqual(cfg["kind"], "places")
        self.assertEqual(len(cfg["places"]), 2)
        self.assertEqual(cfg["attribution"], "Dados do Google Maps")
        self.assertIn("links", cfg)
        self.assertNotIn(FAKE_KEY, json.dumps(cfg))

    def test_build_map_route(self):
        route = {
            "origin": "A",
            "destination": "B",
            "mode": "DRIVE",
            "distance_meters": 1000,
            "distance_text": "1,0 km",
            "duration_seconds": 300,
            "duration_text": "5 min",
            "polyline": "_p~iF~ps|U_ulLnnqC_mqNvxq`@",
            "start": {"lat": 38.5, "lng": -120.2},
            "end": {"lat": 43.252, "lng": -126.453},
            "steps": [{"instruction": "Siga", "distance_text": "1 km"}],
        }
        cfg = google_maps.build_map(route=route, title="Rota")
        self.assertEqual(cfg["kind"], "route")
        self.assertEqual(cfg["route"]["distance_text"], "1,0 km")
        self.assertIn("links", cfg)
        svg = google_maps.build_svg(cfg)
        self.assertIn("<svg", svg)
        self.assertIn("<path", svg)
        html = google_maps.build_interactive_html(cfg)
        self.assertIn("leaflet", html.lower())
        self.assertNotIn(FAKE_KEY, html)

    def test_formatters(self):
        txt = google_maps.format_places({"places": PLACES_RESP["places"]})
        self.assertIn("Hospital Exemplo", txt)
        self.assertIn("Dados do Google Maps", txt)
        route = {
            "origin": "A", "destination": "B", "mode": "DRIVE",
            "distance_meters": 12400, "distance_text": "12,4 km",
            "duration_seconds": 1500, "duration_text": "25 min",
            "steps": [{"instruction": "Siga na Av. Paulista", "distance_text": "0,4 km"}],
        }
        rtxt = google_maps.format_route(route)
        self.assertIn("12,4 km", rtxt)
        self.assertIn("25 min", rtxt)
        self.assertIn("Dados do Google Maps", rtxt)
        self.assertIn("configurada", google_maps.format_error("GOOGLE_MAPS_API_KEY nao configurada", code="missing_key"))
        self.assertIn("limite", google_maps.format_error("limite diario de consultas ao Google Maps atingido", code="usage_limit").lower())


class FakeGateway:
    def __init__(self, responses):
        self.responses = responses
        self.calls = []

    def execute(self, action, params=None, device_id="default"):
        self.calls.append((action, params or {}))
        r = self.responses.get(action)
        if callable(r):
            r = r(params or {})
        if r is None:
            return {"ok": False, "action": action, "error": "sem mock", "code": "not_found"}
        return r


class RouterRunTests(unittest.TestCase):
    def _places_res(self):
        return {"ok": True, "action": "search_places", "data": {"query": "hospitais", "places": PLACES_RESP["places"], "count": 2, "source": "places_new"}, "cached": False, "ms": 5}

    def test_run_nearby_ok(self):
        gw = FakeGateway({"nearby": {"ok": True, "action": "nearby", "data": {"query": "hospital", "places": PLACES_RESP["places"], "count": 2, "center": {"lat": -23.5614, "lng": -46.6559}, "radius": 3000, "source": "places_new"}, "cached": False, "ms": 5}})
        res = run_maps_query("Hospitais perto de mim", {"lat": -23.5614, "lng": -46.6559}, "dev1", gateway=gw)
        self.assertTrue(res["handled"])
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["action"], "nearby")
        self.assertEqual(res["map"]["kind"], "places")
        self.assertIn("Dados do Google Maps", res["reply"])
        self.assertIn("Google Maps", res["context"])
        self.assertIn("```map", res["map_fence"])
        self.assertEqual(gw.calls[0][0], "nearby")
        self.assertEqual(gw.calls[0][1]["included_types"], ["hospital"])

    def test_run_nearby_reference_geocodes(self):
        gw = FakeGateway({
            "geocode": {"ok": True, "action": "geocode", "data": {"lat": -23.5614, "lng": -46.6559, "formatted_address": "Av. Paulista", "source": "places_new"}},
            "nearby": {"ok": True, "action": "nearby", "data": {"query": "restaurante", "places": PLACES_RESP["places"], "count": 2, "center": {"lat": -23.5614, "lng": -46.6559}, "radius": 3000, "source": "places_new"}},
        })
        res = run_maps_query("Restaurantes perto da Avenida Paulista", None, "dev1", gateway=gw)
        self.assertTrue(res["ok"], res)
        self.assertEqual([c[0] for c in gw.calls], ["geocode", "nearby"])
        self.assertEqual(gw.calls[0][1]["address"], "avenida paulista")

    def test_run_directions(self):
        data = {
            "origin": "avenida paulista, 1578", "destination": "aeroporto de congonhas", "mode": "DRIVE",
            "distance_meters": 12400, "distance_text": "12,4 km", "duration_seconds": 1500, "duration_text": "25 min",
            "steps": [{"instruction": "Siga na Av. Paulista", "distance_text": "0,4 km"}],
            "polyline": "_p~iF~ps|U_ulLnnqC_mqNvxq`@",
            "start": {"lat": -23.5614, "lng": -46.6559}, "end": {"lat": -23.6261, "lng": -46.6565},
            "google_maps_url": "https://www.google.com/maps/dir/?api=1&origin=a&destination=b",
            "source": "routes_new",
        }
        gw = FakeGateway({"directions": {"ok": True, "action": "directions", "data": data, "cached": False, "ms": 8}})
        res = run_maps_query("Como chegar de Avenida Paulista, 1578 para o Aeroporto de Congonhas", None, "dev1", gateway=gw)
        self.assertTrue(res["ok"], res)
        self.assertEqual(res["action"], "directions")
        self.assertEqual(res["map"]["kind"], "route")
        self.assertIn("12,4 km", res["reply"])

    def test_run_place_details_two_steps(self):
        gw = FakeGateway({
            "search_places": self._places_res(),
            "place_details": {"ok": True, "action": "place_details", "data": {"place": google_maps.GoogleMapsGateway(api_key=FAKE_KEY, transport=FakeTransport(lambda *a: json_resp({})))._normalize_place(PLACES_RESP["places"][0])}},
        })
        res = run_maps_query("Telefone do hospital Santa Casa", None, "dev1", gateway=gw)
        self.assertTrue(res["ok"], res)
        self.assertEqual([c[0] for c in gw.calls], ["search_places", "place_details"])
        self.assertIn("(11) 3000-0000", res["reply"])
        self.assertEqual(res["map"]["kind"], "location")

    def test_run_needs_location(self):
        gw = FakeGateway({})
        res = run_maps_query("Hospitais perto de mim", None, "dev1", gateway=gw)
        self.assertTrue(res["handled"])
        self.assertFalse(res["ok"])
        self.assertTrue(res["needs_location"])
        self.assertEqual(len(gw.calls), 0)
        self.assertIn("localizacao", res["direct_reply"].lower())

    def test_run_not_maps(self):
        gw = FakeGateway({})
        res = run_maps_query("Explique redes neurais", None, "dev1", gateway=gw)
        self.assertFalse(res["handled"])
        self.assertEqual(len(gw.calls), 0)

    def test_run_error_reply(self):
        gw = FakeGateway({"search_places": {"ok": False, "action": "search_places", "error": "REQUEST_DENIED", "code": "request_denied"}})
        res = run_maps_query("Restaurantes em Sao Paulo", None, "dev1", gateway=gw)
        self.assertTrue(res["handled"])
        self.assertFalse(res["ok"])
        self.assertIn("Google Maps", res["direct_reply"])

    def test_execute_tool_search(self):
        gw = FakeGateway({"search_places": self._places_res()})
        res = execute_maps_tool("maps_search_places", {"query": "hospitais em Sao Paulo", "max_results": 2}, "dev1", gateway=gw)
        self.assertTrue(res["ok"], res)
        self.assertIn("Hospital Exemplo", res["text"])
        self.assertEqual(res["map"]["kind"], "places")
        self.assertIn("```map", res["map_fence"])


if __name__ == "__main__":
    unittest.main()
