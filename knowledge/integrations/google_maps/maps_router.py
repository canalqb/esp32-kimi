# -*- coding: utf-8 -*-
"""Roteador de intencoes Google Maps (PT-BR) para o agente CanalQb."""
from __future__ import annotations

import re
import time
import unicodedata
from typing import Any, Dict, List, Optional, Tuple

from .maps_formatter import (
    build_map_fence,
    format_context,
    format_error,
    format_reply,
)
from .maps_gateway import GoogleMapsGateway, MapsApiError
from .maps_security import MapsSecurityError, validate_location
from .maps_visualizer import build_map

NEGATIVE_PATTERNS = [
    r"\bmapa\s+(mental|conceitual|do\s+site|de\s+site|do\s+processo|de\s+processo|de\s+estudo|estrategico|de\s+carreira|de\s+stakeholders|de\s+empatia|da\s+empresa|do\s+projeto|de\s+conteudo|de\s+viagem\s+financeira)\b",
    r"\b(sitemap|site\s*map|mind\s*map)\b",
    r"\bendereco\s+(ip|mac|de\s+rede|eletronico|de\s+e-?mail)\b",
    r"\b(localizacao|localizar)\s+(de\s+|do\s+|da\s+)?(arquivo|arquivos|texto|codigo|funcao|elemento|registro)\b",
    r"\brota\s+de\s+(estudo|aprendizado|aprendizagem|carreira)\b",
    r"\bgoogle\s+(drive|docs|sheets|agenda|calendar|tradutor|translate|search|pesquisa)\b",
    r"\b(o\s+que\s+e|como\s+funciona|api|chave|token|credencial|integracao|documentacao)\b.{0,50}\bgoogle\s*maps\b",
]

ROUTE_TRIGGER_RE = re.compile(
    r"\b(como\s+chegar|chegar|ir|rota|trajeto|caminho|distancia|quanto\s+tempo|quantos\s+km|quilometros?|navegacao|saindo\s+de|saindo\s+da|partindo\s+de|partindo\s+da)\b"
)
DISTANCE_TRIGGER_RE = re.compile(r"\b(distancia|quantos\s+km|quilometros?|quanto\s+tempo)\b")

ROUTE_PATTERNS: List[Tuple[re.Pattern, str]] = [
    (
        re.compile(
            r"\b(?:como\s+chegar|chegar|ir|rota|trajeto|caminho|distancia|quanto\s+tempo|quantos\s+km|quilometros?|navegacao)\b.*?\b(?:de|da|do|das|dos)\s+(.+?)\s+(?:para|pra|ate|a)\s+(.+?)\s*$"
        ),
        "o_d",
    ),
    (
        re.compile(
            r"\b(?:saindo|partindo|sai|parte)\s+(?:de|da|do|das|dos)\s+(.+?)\s+(?:para|pra|ate|a)\s+(.+?)\s*$"
        ),
        "o_d",
    ),
    (
        re.compile(
            r"\b(?:como\s+chegar|chegar|ir)\s+(?:em|para|pra|ate|a|ao|aos|no|na|nas|nos)\s+(.+?)\s+(?:saindo|partindo)\s+(?:de|da|do|das|dos)\s+(.+?)\s*$"
        ),
        "d_o",
    ),
    (
        re.compile(
            r"\b(?:rota|trajeto|caminho|ir|vou|quero\s+ir)\s+(?:para|pra|ate)\s+(.+?)\s+(?:saindo|partindo)\s+(?:de|da|do|das|dos)\s+(.+?)\s*$"
        ),
        "d_o",
    ),
    (re.compile(r"\bentre\s+(.+?)\s+e\s+(.+?)\s*$"), "o_d"),
    (
        re.compile(
            r"\b(?:como\s+chegar|chegar|ir|rota|trajeto|caminho)\s+(?:em|para|pra|ate|a|ao|aos|no|na|nas|nos)\s+(.+?)\s*$"
        ),
        "d_only",
    ),
]

NEARBY_SELF_RE = re.compile(
    r"\b(perto\s+de\s+mim|proxim[oa]s?\s+de\s+mim|aqui\s+perto|por\s+aqui|na\s+minha\s+regiao|ao\s+meu\s+redor|perto\s+daqui|aqui\s+do\s+lado|na\s+minha\s+localizacao)\b"
)
NEARBY_ANY_RE = re.compile(
    r"\b(perto\s+de\s+mim|proxim[oa]s?\s+de\s+mim|aqui\s+perto|por\s+aqui|na\s+minha\s+regiao|ao\s+meu\s+redor|perto\s+daqui|mais\s+proxim[oa]s?|mais\s+perto|proxim[oa]s?|perto)\b"
)
NEARBY_REF_RE = re.compile(
    r"\b(?:perto|proxim[oa]s?)\s+(?:de|da|do|das|dos|ao|aos|a|as|no|na|nos|nas)\s+(.+?)(?:\s+(?:aberto|abertos|agora|hoje|com|que|e|para|pra)\b|$)"
)

COORD_RE = re.compile(r"(-?\d{1,2}\.\d{3,})\s*[,;]\s*(-?\d{1,3}\.\d{3,})")
LAT_LNG_RE = re.compile(
    r"(?:latitude|lat)\s*[:=]?\s*(-?\d{1,2}(?:\.\d+)?)\D{1,30}?(?:longitude|lng|lon)\s*[:=]?\s*(-?\d{1,3}(?:\.\d+)?)"
)

OPEN_NOW_RE = re.compile(r"\b(abert[oa]s?\s+agora|abert[oa]s?\s+neste\s+momento|funcionando\s+agora|abert[oa]s?\s+hoje)\b")

CATEGORIES: List[Tuple[str, List[str], str, str]] = [
    (r"\b(pizzarias?|pizza)\b", ["restaurant"], "pizzaria", "Pizzarias"),
    (r"\b(hamburguerias?|hamburguer|burger)\b", ["restaurant"], "hamburgueria", "Hamburguerias"),
    (r"\b(restaurantes?|onde\s+comer|comer|almocar|jantar|lanchonetes?|lanches)\b", ["restaurant"], "", "Restaurantes"),
    (r"\b(hospitais?|pronto[- ]socorro|pronto\s+socorro|upa|ubs|posto\s+de\s+saude|postos\s+de\s+saude)\b", ["hospital"], "", "Hospitais e unidades de saude"),
    (r"\b(farmacias?|drogaria|drogarias)\b", ["pharmacy"], "", "Farmacias"),
    (r"\b(supermercados?|hipermercados?|mercados?|mercadinhos?)\b", ["supermarket"], "", "Supermercados"),
    (r"\b(hoteis?|hotel|pousadas?|hospedagem|motel|motéis)\b", ["lodging"], "", "Hospedagens"),
    (r"\b(postos?\s+de\s+gasolina|posto\s+de\s+combustivel|postos?|gasolina|combustivel|etanol)\b", ["gas_station"], "", "Postos de combustivel"),
    (r"\b(padarias?|padaria)\b", ["bakery"], "", "Padarias"),
    (r"\b(bares?|pub|cervejaria|cervejarias)\b", ["bar"], "", "Bares"),
    (r"\b(cafes?|cafeterias?|cafeteria)\b", ["cafe"], "", "Cafes"),
    (r"\b(shoppings?|shopping\s+center|centros?\s+comerciais?)\b", ["shopping_mall"], "", "Shoppings"),
    (r"\b(museus?|museu)\b", ["museum"], "", "Museus"),
    (r"\b(pontos?\s+turisticos?|atracoes?\s+turisticas?|turismo|pontos?\s+de\s+interesse)\b", ["tourist_attraction"], "", "Pontos turisticos"),
    (r"\b(parques?|parque)\b", ["park"], "", "Parques"),
    (r"\b(academias?|gym|musculacao)\b", ["gym"], "", "Academias"),
    (r"\b(escolas?|colegios?)\b", ["school"], "", "Escolas"),
    (r"\b(faculdades?|universidades?)\b", ["university"], "", "Faculdades e universidades"),
    (r"\b(bancos?|caixas?\s+eletronicos?)\b", ["bank"], "", "Bancos"),
    (r"\b(correios?|agencia\s+dos\s+correios)\b", ["post_office"], "", "Correios"),
    (r"\b(aeroportos?)\b", ["airport"], "", "Aeroportos"),
    (r"\b(rodoviarias?|terminal\s+rodoviario|estacao\s+de\s+onibus)\b", ["bus_station"], "", "Rodoviarias"),
    (r"\b(oficinas?|mecanicos?|auto\s+center)\b", ["car_repair"], "", "Oficinas"),
    (r"\b(estacionamentos?)\b", ["parking"], "", "Estacionamentos"),
    (r"\b(cinemas?)\b", ["movie_theater"], "", "Cinemas"),
    (r"\b(livrarias?)\b", ["book_store"], "", "Livrarias"),
    (r"\b(lojas?|comercio)\b", ["store"], "", "Lojas"),
    (r"\b(dentistas?|odontologia|odonto)\b", ["dentist"], "", "Dentistas"),
    (r"\b(medicos?|clinicas?|consultorios?)\b", ["doctor"], "", "Medicos e clinicas"),
    (r"\b(veterinarios?|veterinarias?|pet\s*shop|petshop)\b", ["veterinary_care", "pet_store"], "", "Veterinarios e pet shops"),
    (r"\b(delegacias?|policia)\b", ["police"], "", "Delegacias"),
    (r"\b(igrejas?|templos?)\b", ["church"], "", "Igrejas"),
    (r"\b(eletropostos?|postos?\s+de\s+recarga|carregadores?)\b", ["electric_vehicle_charging_station"], "", "Eletropostos"),
]


def strip_accents(text: str) -> str:
    s = unicodedata.normalize("NFD", str(text or ""))
    return "".join(ch for ch in s if unicodedata.category(ch) != "Mn")


def norm(text: str) -> str:
    s = strip_accents(text).lower()
    s = re.sub(r"\s+", " ", s)
    return s.strip(" \t\r\n?!.,;:")


def _clean_part(value: str) -> str:
    s = re.sub(r"\s+", " ", str(value or "")).strip(" \t\r\n?!.,;:")
    s = re.sub(r"\s+(?:de\s+carro|a\s+pe|andando|caminhando|de\s+bicicleta|de\s+bike|de\s+onibus|de\s+trem|de\s+metro|de\s+transporte\s+publico|saindo\s+agora|agora|hoje|por\s+favor)\s*$", "", s)
    s = re.sub(r"^(?:o|a|os|as|no|na|nos|nas|ao|aos|da|do|das|dos|em)\s+", "", s)
    return s.strip(" \t\r\n?!.,;:")[:240]


def _clean_query(value: str) -> str:
    s = re.sub(r"\s+", " ", str(value or "")).strip(" \t\r\n?!.,;:")
    s = re.sub(r"^(?:por\s+favor[, ]+)?(?:me\s+)?(?:mostre|mostrar|encontre|encontrar|procure|procurar|busque|buscar|liste|listar|quais\s+sao|quais|qual|me\s+diga|diga|pesquise|pesquisar)\s+", "", s)
    s = re.sub(r"^(?:onde\s+(?:tem|ha|encontrar|posso\s+encontrar|comprar))\s+", "", s)
    s = re.sub(r"^(?:tem|ha|existe|existem)\s+", "", s)
    s = re.sub(r"\s+(?:no\s+google\s+maps|no\s+maps|pelo\s+google\s+maps|usando\s+o\s+google\s+maps|no\s+mapa|por\s+favor)\s*$", "", s)
    return s.strip(" \t\r\n?!.,;:")[:240]


def _find_category(t: str) -> Optional[Dict[str, Any]]:
    for pat, types, keyword, label in CATEGORIES:
        m = re.search(pat, t)
        if m:
            return {"types": types, "keyword": keyword, "label": label, "match": m.group(0), "pattern": pat}
    return None


def _parse_user_location(user_location: Any) -> Optional[Dict[str, float]]:
    if not user_location:
        return None
    try:
        return validate_location(user_location)
    except MapsSecurityError:
        return None


def _extract_route(t: str) -> Optional[Dict[str, Any]]:
    if not ROUTE_TRIGGER_RE.search(t):
        return None
    tr = re.sub(r"\b(a\s+pe|andando|caminhando|de\s+carro|de\s+bicicleta|de\s+bike|de\s+onibus|de\s+trem|de\s+metro|de\s+transporte\s+publico)\b", " ", t)
    tr = re.sub(r"\s+", " ", tr).strip()
    for pat, kind in ROUTE_PATTERNS:
        m = pat.search(tr)
        if not m:
            continue
        if kind == "o_d":
            o, d = _clean_part(m.group(1)), _clean_part(m.group(2))
            if o and d and o != d:
                return {"origin": o, "destination": d}
        elif kind == "d_o":
            d, o = _clean_part(m.group(1)), _clean_part(m.group(2))
            if o and d and o != d:
                return {"origin": o, "destination": d}
        elif kind == "d_only":
            d = _clean_part(m.group(1))
            if d:
                return {"origin": None, "destination": d}
    return None


def _detect_mode(t: str) -> str:
    if re.search(r"\b(a\s+pe|andando|caminhando|a\s+pie|walking|walk)\b", t):
        return "WALK"
    if re.search(r"\b(bicicleta|de\s+bike|bike|pedalando|cycling|bicycle)\b", t):
        return "BICYCLE"
    if re.search(r"\b(onibus|trem|metro|transporte\s+publico|transit|de\s+onibus|de\s+trem|de\s+metro)\b", t):
        return "TRANSIT"
    return "DRIVE"


def _parse_radius(t: str, default: int = 3000) -> int:
    m = re.search(r"\b(?:raio|ate|dentro de|num raio de)\s+(\d+(?:[.,]\d+)?)\s*(km|quilometros?|m|metros?)\b", t)
    if not m:
        return default
    try:
        n = float(m.group(1).replace(",", "."))
    except ValueError:
        return default
    unit = m.group(2)
    meters = n * 1000 if unit.startswith("k") or unit.startswith("quil") else n
    return max(50, min(50000, int(meters)))


def _parse_max_results(t: str, default: int = 5) -> int:
    if re.search(r"\b(o\s+mais\s+proxim[oa]|mais\s+proxim[oa]|o\s+mais\s+perto)\b", t):
        return 1
    if re.search(r"\b(os\s+mais\s+proxim[oa]s|mais\s+proxim[oa]s)\b", t):
        return 3
    if re.search(r"\b(todos|lista\s+completa|maximo|varios|varias)\b", t):
        return 8
    return default


def _nearby_parts(t: str, category: Optional[Dict[str, Any]]) -> Tuple[Optional[str], List[str], str]:
    """Retorna (keyword, included_types, label) para busca proxima."""
    ref = ""
    m = NEARBY_REF_RE.search(t)
    if m and not NEARBY_SELF_RE.search(m.group(0)):
        ref = _clean_part(m.group(1))
    s = t
    s = NEARBY_SELF_RE.sub(" ", s)
    s = NEARBY_REF_RE.sub(" ", s)
    s = re.sub(r"\b(perto|proxim[oa]s?|aqui|mais\s+proximo|mais\s+perto|ao\s+redor|na\s+minha\s+regiao|por\s+aqui|perto\s+daqui)\b", " ", s)
    s = OPEN_NOW_RE.sub(" ", s)
    s = re.sub(r"\b(abert[oa]s?|agora|hoje)\b", " ", s)
    s = re.sub(r"^(?:por\s+favor[, ]+)?(?:me\s+)?(?:mostre|mostrar|encontre|encontrar|procure|procurar|busque|buscar|liste|listar|quais\s+sao|quais|qual|me\s+diga|diga|onde\s+(?:tem|ha|encontrar|fica|ficam))\s+", "", s)
    s = re.sub(r"^(?:tem|ha|existe|existem)\s+", "", s)
    s = re.sub(r"\s+", " ", s).strip(" \t\r\n?!.,;:")
    label = category["label"] if category else "Locais"
    if not category:
        return (s or "", ["point_of_interest"], label)
    # Remove a expressao da categoria para ver se ha modificadores (ex.: "barato", "infantil").
    rest = re.sub(category["pattern"], " ", s)
    rest = re.sub(r"\s+", " ", rest).strip(" \t\r\n?!.,;:")
    if category["keyword"]:
        kw = (category["keyword"] + (" " + rest if rest else "")).strip()
        return (kw, category["types"], label)
    if rest:
        return (s, category["types"], label)
    return ("", category["types"], label)


def _nearby_ref(t: str) -> str:
    m = NEARBY_REF_RE.search(t)
    if not m:
        return ""
    if NEARBY_SELF_RE.search(m.group(0)):
        return ""
    return _clean_part(m.group(1))


def parse_maps_query(text: Any, user_location: Any = None) -> Optional[Dict[str, Any]]:
    raw = str(text or "").strip()
    if not raw:
        return None
    t = norm(raw)
    if not t:
        return None
    for pat in NEGATIVE_PATTERNS:
        if re.search(pat, t):
            return None

    loc = _parse_user_location(user_location)
    explicit = False
    if raw.lower().startswith("/maps"):
        explicit = True
        t = re.sub(r"^/maps\b", "", t).strip()
        if not t:
            return {"intent": "help", "handled": True, "explicit": True}
    if re.search(r"\bgoogle\s*maps\b", t):
        explicit = True
        t = re.sub(r"\b(?:no|pelo|usando o|com o)?\s*google\s*maps\b", " ", t)
        t = re.sub(r"\s+", " ", t).strip(" \t\r\n?!.,;:")
    if not t:
        return {"intent": "help", "handled": True, "explicit": True}

    category = _find_category(t)
    open_now = bool(OPEN_NOW_RE.search(t))
    radius = _parse_radius(t)
    max_results = _parse_max_results(t)

    # 1) Rotas / distancia
    route = _extract_route(t)
    if route:
        mode = _detect_mode(t)
        is_distance = bool(DISTANCE_TRIGGER_RE.search(t)) and not re.search(r"\b(como\s+chegar|rota|trajeto|caminho|ir)\b", t)
        intent = "distance_matrix" if is_distance else "directions"
        origin = route.get("origin")
        dest = route.get("destination")
        if not origin and loc:
            origin = loc
        needs_location = False
        needs_message = ""
        if not origin:
            needs_location = True
            needs_message = "De onde voce esta saindo? Informe o endereco de origem ou permita o acesso a sua localizacao."
        return {
            "intent": intent,
            "origin": origin,
            "destination": dest,
            "mode": mode,
            "needs_location": needs_location,
            "needs_message": needs_message,
            "explicit": explicit,
            "max_results": max_results,
        }

    # 2) Proximos / perto de mim / perto de <local>
    nearby_trigger = bool(NEARBY_ANY_RE.search(t)) or bool(category and re.search(r"\b(onde\s+tem|onde\s+encontrar|onde\s+fica|mais\s+proxim)\b", t))
    if nearby_trigger and (category or NEARBY_SELF_RE.search(t) or NEARBY_REF_RE.search(t) or re.search(r"\b(perto|proxim[oa]s?|mais\s+proximo|mais\s+perto|aqui\s+perto|por\s+aqui)\b", t)):
        ref = _nearby_ref(t)
        keyword, types, label = _nearby_parts(t, category)
        if ref:
            return {
                "intent": "nearby",
                "reference": ref,
                "keyword": keyword,
                "included_types": types,
                "label": label,
                "radius": radius,
                "max_results": max_results,
                "open_now": open_now,
                "needs_location": False,
                "explicit": explicit,
            }
        if loc:
            return {
                "intent": "nearby",
                "location": loc,
                "keyword": keyword,
                "included_types": types,
                "label": label,
                "radius": radius,
                "max_results": max_results,
                "open_now": open_now,
                "needs_location": False,
                "explicit": explicit,
            }
        return {
            "intent": "nearby",
            "reference": "",
            "keyword": keyword,
            "included_types": types,
            "label": label,
            "radius": radius,
            "max_results": max_results,
            "open_now": open_now,
            "needs_location": True,
            "needs_message": "Para procurar locais proximos, permita o acesso a sua localizacao ou informe um endereco de referencia (ex.: perto da Avenida Paulista, Sao Paulo).",
            "explicit": explicit,
        }

    # 3) Coordenadas -> reverse geocode
    cm = COORD_RE.search(t) or LAT_LNG_RE.search(t)
    if cm:
        try:
            la, ln = float(cm.group(1)), float(cm.group(2))
        except ValueError:
            la, ln = 0.0, 0.0
        if not (la == 0.0 and ln == 0.0) and -90 <= la <= 90 and -180 <= ln <= 180:
            wants_reverse = bool(re.search(r"\b(endereco|onde|localizacao|coordenadas|qual|rua|bairro|cidade|estou|fica)\b", t)) or bool(
                re.fullmatch(r"-?\d{1,2}\.\d{3,}\s*[,;]\s*-?\d{1,3}\.\d{3,}", t)
            )
            if wants_reverse:
                return {"intent": "reverse_geocode", "lat": la, "lng": ln, "explicit": explicit}

    # 4) Detalhes de local
    m = re.search(
        r"\b(?:telefone|horario(?:\s+de\s+funcionamento)?|funcionamento|site|avaliacoes?|nota|detalhes|ficha|informacoes|endereco\s+completo)\s+(?:de|da|do|das|dos)\s+(.+?)\s*$",
        t,
    )
    if m and not re.search(r"\b(endereco\s+de|qual\s+o\s+endereco)\b", t):
        q = _clean_query(m.group(1))
        if q:
            return {"intent": "place_details", "query": q, "explicit": explicit}

    # 5) Autocomplete
    m = re.search(r"\b(?:sugestoes?|autocomplete|autocompletar|complete\s+o\s+endereco|sugerir\s+enderecos?)\s+(?:para|de|do|da)?\s*(.+?)\s*$", t)
    if m:
        q = _clean_query(m.group(1))
        if q:
            return {"intent": "autocomplete", "query": q, "location": loc, "explicit": explicit}

    # 6) Geocode / mapa de lugar
    m = re.search(r"\b(?:qual\s+(?:e\s+)?o\s+)?endereco\s+(?:de|da|do|das|dos)\s+(.+?)\s*$", t)
    if m:
        q = _clean_query(m.group(1))
        if q:
            return {"intent": "geocode", "query": q, "explicit": explicit}
    m = re.search(r"\b(?:onde\s+fica|onde\s+ficam|onde\s+e|onde\s+estao)\s+(.+?)\s*$", t)
    if m:
        q = _clean_query(m.group(1))
        if q and not category:
            return {"intent": "geocode", "query": q, "explicit": explicit}
    m = re.search(r"\b(?:coordenadas|latitude\s+e\s+longitude|lat\s+e\s+lng)\s+(?:de|da|do|das|dos)\s+(.+?)\s*$", t)
    if m:
        q = _clean_query(m.group(1))
        if q:
            return {"intent": "geocode", "query": q, "explicit": explicit}
    m = re.search(r"\b(?:mostre|mostrar|exiba|exibir|ver|visualizar|abrir)\s+(?:o\s+)?mapa\s+(?:de|da|do|das|dos)\s+(.+?)\s*$", t)
    if m:
        q = _clean_query(m.group(1))
        if q:
            if category:
                return {"intent": "search_places", "query": q, "category": category, "location": loc, "max_results": max_results, "open_now": open_now, "explicit": explicit}
            return {"intent": "geocode", "query": q, "explicit": explicit}
    m = re.search(r"\bmapa\s+(?:de|da|do|das|dos)\s+(.+?)\s*$", t)
    if m:
        q = _clean_query(m.group(1))
        if q and not category:
            return {"intent": "geocode", "query": q, "explicit": explicit}

    # 7) Busca de locais por categoria / explicit google maps
    if category:
        q = _clean_query(t)
        if open_now:
            q = OPEN_NOW_RE.sub(" ", q)
            q = re.sub(r"\b(abert[oa]s?|agora|hoje)\b", " ", q)
            q = re.sub(r"\s+", " ", q).strip()
        if not q:
            q = category["label"]
        return {
            "intent": "search_places",
            "query": q,
            "category": category,
            "location": loc,
            "max_results": max_results,
            "open_now": open_now,
            "explicit": explicit,
        }

    # 8) "pesquisar X no google maps" / "/maps X" / "google maps X"
    if explicit:
        q = _clean_query(t)
        if q:
            return {"intent": "search_places", "query": q, "location": loc, "max_results": max_results, "open_now": open_now, "explicit": True}

    return None


def detect_maps_intent(text: Any, user_location: Any = None) -> Optional[Dict[str, Any]]:
    """Detecta a intencao Google Maps sem executar nenhuma chamada externa."""
    return parse_maps_query(text, user_location)


def _map_for_result(action: str, data: Any, title: str = "") -> Optional[Dict[str, Any]]:
    if not isinstance(data, dict):
        return None
    if action in ("search_places", "nearby"):
        return build_map(places=data.get("places") or [], center=data.get("center"), title=title or data.get("title") or "")
    if action == "directions":
        return build_map(route=data, title=title or f"Rota: {data.get('origin', '')} -> {data.get('destination', '')}")
    if action in ("geocode", "reverse_geocode"):
        if data.get("lat") is None or data.get("lng") is None:
            return None
        place = {
            "name": data.get("name") or data.get("formatted_address") or "Local",
            "address": data.get("formatted_address") or "",
            "lat": data.get("lat"),
            "lng": data.get("lng"),
            "place_id": data.get("place_id") or "",
            "google_maps_url": data.get("google_maps_url") or "",
        }
        return build_map(places=[place], center={"lat": data["lat"], "lng": data["lng"]}, title=title or place["address"], kind="location")
    if action == "place_details":
        p = data.get("place") if isinstance(data.get("place"), dict) else data
        if p.get("lat") is None or p.get("lng") is None:
            return None
        return build_map(places=[p], center={"lat": p["lat"], "lng": p["lng"]}, title=p.get("name") or "", kind="location")
    return None


def _error_result(intent: str, message: str, code: str = "", action: str = "") -> Dict[str, Any]:
    reply = format_error(message, action or intent, code)
    return {
        "handled": True,
        "ok": False,
        "action": action or intent,
        "needs_location": False,
        "direct_reply": reply,
        "reply": reply,
        "context": "",
        "map": None,
        "error": message,
        "code": code,
    }


def run_maps_query(
    text: Any,
    user_location: Any = None,
    device_id: str = "default",
    gateway: Optional[GoogleMapsGateway] = None,
) -> Dict[str, Any]:
    t0 = time.time()
    parsed = parse_maps_query(text, user_location)
    if not parsed:
        return {"handled": False}
    intent = str(parsed.get("intent") or "")
    if intent == "help":
        reply = (
            "Google Maps: peca locais (ex.: restaurantes em Sao Paulo), proximos "
            "(ex.: farmacias perto de mim), enderecos (ex.: endereco da Avenida Paulista, 1578), "
            "rotas (ex.: como chegar de Avenida Paulista, 1578 ao Aeroporto de Congonhas) "
            "ou distancias (ex.: distancia entre Curitiba e Florianopolis)."
        )
        return {
            "handled": True,
            "ok": True,
            "action": "help",
            "needs_location": False,
            "direct_reply": reply,
            "reply": reply,
            "context": "",
            "map": None,
            "error": "",
            "code": "",
            "ms": int((time.time() - t0) * 1000),
        }
    if parsed.get("needs_location"):
        msg = str(parsed.get("needs_message") or "Preciso da sua localizacao para continuar.")
        return {
            "handled": True,
            "ok": False,
            "action": intent,
            "needs_location": True,
            "direct_reply": msg,
            "reply": msg,
            "context": "",
            "map": None,
            "error": "localizacao necessaria",
            "code": "needs_location",
            "ms": int((time.time() - t0) * 1000),
        }

    gw = gateway or GoogleMapsGateway()
    device_id = str(device_id or "default")[:80]
    title = ""

    try:
        if intent == "nearby":
            lat = parsed.get("location", {}).get("lat") if isinstance(parsed.get("location"), dict) else None
            lng = parsed.get("location", {}).get("lng") if isinstance(parsed.get("location"), dict) else None
            if lat is None or lng is None:
                ref = str(parsed.get("reference") or "").strip()
                if not ref:
                    return _error_result(intent, "informe um endereco de referencia ou permita o acesso a sua localizacao", "invalid")
                geo = gw.execute("geocode", {"address": ref}, device_id)
                if not geo.get("ok"):
                    return _error_result(intent, geo.get("error") or "nao encontrei o endereco de referencia", geo.get("code") or "")
                gd = geo.get("data") or {}
                lat, lng = gd.get("lat"), gd.get("lng")
                if lat is None or lng is None:
                    return _error_result(intent, "nao encontrei o endereco de referencia", "not_found")
            params: Dict[str, Any] = {
                "lat": lat,
                "lng": lng,
                "radius": parsed.get("radius", 3000),
                "max_results": parsed.get("max_results", 5),
                "open_now": bool(parsed.get("open_now")),
            }
            if parsed.get("included_types"):
                params["included_types"] = parsed["included_types"]
            if parsed.get("keyword"):
                params["keyword"] = parsed["keyword"]
            res = gw.execute("nearby", params, device_id)
            action = "nearby"
            title = str(parsed.get("label") or "Locais proximos")
        elif intent == "search_places":
            params = {
                "query": parsed.get("query") or "",
                "max_results": parsed.get("max_results", 5),
                "open_now": bool(parsed.get("open_now")),
            }
            if isinstance(parsed.get("location"), dict):
                params["location"] = parsed["location"]
                params["radius"] = 5000
            res = gw.execute("search_places", params, device_id)
            action = "search_places"
            cat = parsed.get("category") if isinstance(parsed.get("category"), dict) else None
            title = str(cat.get("label")) if cat else _clean_query(parsed.get("query") or "")[:80]
        elif intent in ("directions", "distance_matrix"):
            origin = parsed.get("origin")
            dest = parsed.get("destination")
            if not origin:
                return _error_result(intent, "informe a origem ou permita o acesso a sua localizacao", "invalid")
            if not dest:
                return _error_result(intent, "informe o destino", "invalid")
            if intent == "directions":
                res = gw.execute(
                    "directions",
                    {"origin": origin, "destination": dest, "mode": parsed.get("mode", "DRIVE")},
                    device_id,
                )
                action = "directions"
                o_txt = origin if isinstance(origin, str) else f"{origin.get('lat')},{origin.get('lng')}"
                title = f"Rota: {o_txt} -> {dest}"
            else:
                res = gw.execute(
                    "distance_matrix",
                    {"origins": [origin], "destinations": [dest], "mode": parsed.get("mode", "DRIVE")},
                    device_id,
                )
                action = "distance_matrix"
        elif intent == "geocode":
            res = gw.execute("geocode", {"address": parsed.get("query")}, device_id)
            action = "geocode"
            title = str((res.get("data") or {}).get("formatted_address") or parsed.get("query") or "")
        elif intent == "reverse_geocode":
            res = gw.execute("reverse_geocode", {"lat": parsed.get("lat"), "lng": parsed.get("lng")}, device_id)
            action = "reverse_geocode"
            title = str((res.get("data") or {}).get("formatted_address") or "")
        elif intent == "autocomplete":
            params = {"input": parsed.get("query")}
            if isinstance(parsed.get("location"), dict):
                params["location"] = parsed["location"]
            res = gw.execute("autocomplete", params, device_id)
            action = "autocomplete"
        elif intent == "place_details":
            q = str(parsed.get("query") or "")
            sr = gw.execute("search_places", {"query": q, "max_results": 1}, device_id)
            if not sr.get("ok"):
                return _error_result(intent, sr.get("error") or "local nao encontrado", sr.get("code") or "")
            places = (sr.get("data") or {}).get("places") or []
            pid = ""
            if places and isinstance(places[0], dict):
                pid = str(places[0].get("place_id") or places[0].get("id") or "")
            if not pid:
                return _error_result(intent, "nenhum resultado encontrado para esse local", "not_found")
            res = gw.execute("place_details", {"place_id": pid}, device_id)
            action = "place_details"
            title = str(places[0].get("name") or q)
        else:
            return {"handled": False}
    except MapsApiError as e:
        return _error_result(intent, e.message, e.code)
    except Exception as e:
        return _error_result(intent, str(e), "internal")

    if not res.get("ok"):
        return _error_result(intent, res.get("error") or "falha ao consultar o Google Maps", res.get("code") or "", action)

    data = res.get("data")
    reply = format_reply(action, data, title)
    context = format_context(action, data)
    map_cfg = _map_for_result(action, data, title)
    return {
        "handled": True,
        "ok": True,
        "action": action,
        "needs_location": False,
        "direct_reply": "",
        "reply": reply,
        "context": context,
        "map": map_cfg,
        "map_fence": build_map_fence(map_cfg),
        "data": data,
        "cached": bool(res.get("cached")),
        "error": "",
        "code": "",
        "ms": int((time.time() - t0) * 1000),
    }


# ------------------------------------------------------------------ Ferramentas

MAPS_TOOL_DEFS: List[Dict[str, Any]] = [
    {
        "name": "maps_search_places",
        "description": "Pesquisa estabelecimentos, enderecos ou pontos de interesse no Google Maps (ex.: restaurantes em Sao Paulo, hospitais, pontos turisticos).",
        "parameters": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Texto da pesquisa (ex.: restaurantes em Curitiba)"},
                "max_results": {"type": "integer", "description": "Quantidade maxima de resultados (1 a 10)"},
                "open_now": {"type": "boolean", "description": "Somente locais abertos agora"},
                "lat": {"type": "number", "description": "Latitude opcional para priorizar resultados proximos"},
                "lng": {"type": "number", "description": "Longitude opcional para priorizar resultados proximos"},
            },
            "required": ["query"],
        },
    },
    {
        "name": "maps_nearby",
        "description": "Pesquisa locais proximos a uma coordenada (ex.: hospitais, farmacias, restaurantes).",
        "parameters": {
            "type": "object",
            "properties": {
                "lat": {"type": "number", "description": "Latitude do centro da busca"},
                "lng": {"type": "number", "description": "Longitude do centro da busca"},
                "keyword": {"type": "string", "description": "Categoria ou termo (ex.: hospital, pizzaria, farmacia)"},
                "radius": {"type": "integer", "description": "Raio em metros (50 a 50000)"},
                "max_results": {"type": "integer", "description": "Quantidade maxima de resultados (1 a 10)"},
                "open_now": {"type": "boolean", "description": "Somente locais abertos agora"},
            },
            "required": ["lat", "lng"],
        },
    },
    {
        "name": "maps_geocode",
        "description": "Converte um endereco ou nome de local em endereco formatado e coordenadas.",
        "parameters": {
            "type": "object",
            "properties": {"address": {"type": "string", "description": "Endereco ou local"}},
            "required": ["address"],
        },
    },
    {
        "name": "maps_reverse_geocode",
        "description": "Descobre o endereco correspondente a latitude e longitude.",
        "parameters": {
            "type": "object",
            "properties": {
                "lat": {"type": "number", "description": "Latitude"},
                "lng": {"type": "number", "description": "Longitude"},
            },
            "required": ["lat", "lng"],
        },
    },
    {
        "name": "maps_directions",
        "description": "Calcula rota entre origem e destino com distancia, tempo, passos e mapa.",
        "parameters": {
            "type": "object",
            "properties": {
                "origin": {"type": "string", "description": "Endereco ou coordenadas de origem"},
                "destination": {"type": "string", "description": "Endereco ou coordenadas de destino"},
                "mode": {"type": "string", "enum": ["DRIVE", "WALK", "BICYCLE", "TRANSIT"], "description": "Modo de viagem"},
            },
            "required": ["origin", "destination"],
        },
    },
    {
        "name": "maps_distance_matrix",
        "description": "Calcula distancia e tempo entre origens e destinos.",
        "parameters": {
            "type": "object",
            "properties": {
                "origins": {"type": "array", "items": {"type": "string"}, "description": "Lista de origens"},
                "destinations": {"type": "array", "items": {"type": "string"}, "description": "Lista de destinos"},
                "mode": {"type": "string", "enum": ["DRIVE", "WALK", "BICYCLE", "TRANSIT"], "description": "Modo de viagem"},
            },
            "required": ["origins", "destinations"],
        },
    },
    {
        "name": "maps_place_details",
        "description": "Consulta telefone, site, horarios, avaliacoes e coordenadas de um place_id do Google Maps.",
        "parameters": {
            "type": "object",
            "properties": {"place_id": {"type": "string", "description": "ID do local retornado por outra ferramenta"}},
            "required": ["place_id"],
        },
    },
    {
        "name": "maps_autocomplete",
        "description": "Sugere enderecos e locais a partir de um texto parcial.",
        "parameters": {
            "type": "object",
            "properties": {"input": {"type": "string", "description": "Texto parcial do endereco ou local"}},
            "required": ["input"],
        },
    },
]


def maps_tool_schemas() -> List[Dict[str, Any]]:
    return [
        {
            "type": "function",
            "function": {
                "name": d["name"],
                "description": d["description"],
                "parameters": d["parameters"],
            },
        }
        for d in MAPS_TOOL_DEFS
    ]


def execute_maps_tool(
    tool_name: Any,
    args: Optional[Dict[str, Any]] = None,
    device_id: str = "default",
    gateway: Optional[GoogleMapsGateway] = None,
) -> Dict[str, Any]:
    name = str(tool_name or "").strip()
    a = args if isinstance(args, dict) else {}
    gw = gateway or GoogleMapsGateway()
    device_id = str(device_id or "default")[:80]
    if name == "maps_search_places":
        params: Dict[str, Any] = {
            "query": a.get("query") or a.get("q") or "",
            "max_results": a.get("max_results", 5),
            "open_now": bool(a.get("open_now", False)),
        }
        if a.get("lat") is not None and a.get("lng") is not None:
            params["location"] = {"lat": a.get("lat"), "lng": a.get("lng")}
            params["radius"] = a.get("radius", 5000)
        res = gw.execute("search_places", params, device_id)
        action = "search_places"
        title = _clean_query(str(params["query"]))[:80]
    elif name == "maps_nearby":
        kw = str(a.get("keyword") or a.get("category") or "").strip()
        cat = _find_category(norm(kw)) if kw else None
        params = {
            "lat": a.get("lat"),
            "lng": a.get("lng"),
            "radius": a.get("radius", 3000),
            "max_results": a.get("max_results", 5),
            "open_now": bool(a.get("open_now", False)),
        }
        if cat:
            params["included_types"] = cat["types"]
            if cat["keyword"]:
                params["keyword"] = kw
        elif kw:
            params["keyword"] = kw
        res = gw.execute("nearby", params, device_id)
        action = "nearby"
        title = cat["label"] if cat else (kw or "Locais proximos")
    elif name == "maps_geocode":
        res = gw.execute("geocode", {"address": a.get("address") or a.get("query")}, device_id)
        action = "geocode"
        title = str((res.get("data") or {}).get("formatted_address") or "")
    elif name == "maps_reverse_geocode":
        res = gw.execute("reverse_geocode", {"lat": a.get("lat"), "lng": a.get("lng")}, device_id)
        action = "reverse_geocode"
        title = str((res.get("data") or {}).get("formatted_address") or "")
    elif name == "maps_directions":
        res = gw.execute(
            "directions",
            {"origin": a.get("origin"), "destination": a.get("destination"), "mode": a.get("mode", "DRIVE")},
            device_id,
        )
        action = "directions"
        title = f"Rota: {a.get('origin', '')} -> {a.get('destination', '')}"
    elif name == "maps_distance_matrix":
        res = gw.execute(
            "distance_matrix",
            {
                "origins": a.get("origins") if a.get("origins") is not None else a.get("origin"),
                "destinations": a.get("destinations") if a.get("destinations") is not None else a.get("destination"),
                "mode": a.get("mode", "DRIVE"),
            },
            device_id,
        )
        action = "distance_matrix"
    elif name == "maps_place_details":
        res = gw.execute("place_details", {"place_id": a.get("place_id") or a.get("id")}, device_id)
        action = "place_details"
        title = str(((res.get("data") or {}).get("place") or {}).get("name") or "")
    elif name == "maps_autocomplete":
        res = gw.execute("autocomplete", {"input": a.get("input") or a.get("query")}, device_id)
        action = "autocomplete"
    else:
        return {"ok": False, "isError": True, "text": f"ERRO: ferramenta Google Maps desconhecida: {name}", "error": "ferramenta desconhecida", "map": None}

    if not res.get("ok"):
        err = format_error(res.get("error"), action, res.get("code") or "")
        return {"ok": False, "isError": True, "action": action, "text": f"ERRO: {err}", "error": res.get("error") or "", "code": res.get("code") or "", "map": None}
    data = res.get("data")
    reply = format_reply(action, data, title)
    context = format_context(action, data)
    map_cfg = _map_for_result(action, data, title)
    text = reply + "\n\n" + context + "\n\nO mapa interativo (se houver) sera anexado automaticamente pela interface; nao escreva bloco ```map```."
    return {
        "ok": True,
        "isError": False,
        "action": action,
        "text": text,
        "reply": reply,
        "context": context,
        "data": data,
        "map": map_cfg,
        "map_fence": build_map_fence(map_cfg),
        "cached": bool(res.get("cached")),
        "ms": res.get("ms", 0),
    }
