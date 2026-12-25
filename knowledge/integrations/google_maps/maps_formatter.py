# -*- coding: utf-8 -*-
"""Formatacao de respostas e contexto para o motor Google Maps."""
from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

ATTRIBUTION = "Dados do Google Maps"
MODE_LABEL = {
    "DRIVE": "de carro",
    "WALK": "a pe",
    "BICYCLE": "de bicicleta",
    "TRANSIT": "de transporte publico",
}


def format_distance(meters: Any) -> str:
    try:
        m = float(meters)
    except (TypeError, ValueError):
        return ""
    if m < 0:
        return ""
    if m < 1000:
        return f"{int(round(m))} m"
    km = m / 1000.0
    if km >= 100:
        return f"{km:,.0f} km".replace(",", ".")
    return f"{km:.1f} km".replace(".", ",")


def format_duration(seconds: Any) -> str:
    try:
        s = float(seconds)
    except (TypeError, ValueError):
        return ""
    if s < 0:
        return ""
    total_min = int(round(s / 60.0))
    if total_min < 1:
        return "menos de 1 min"
    if total_min < 60:
        return f"{total_min} min"
    hours = total_min // 60
    mins = total_min % 60
    if mins == 0:
        return f"{hours} h"
    return f"{hours} h {mins} min"


def _clean(text: Any, limit: int = 240) -> str:
    return " ".join(str(text or "").split())[:limit]


def _place_line(p: Dict[str, Any], idx: Optional[int] = None) -> str:
    dn = p.get("displayName") if isinstance(p.get("displayName"), dict) else {}
    name = _clean(p.get("name") or dn.get("text") or "Local", 120)
    prefix = f"{idx}. " if idx is not None else ""
    parts = [f"{prefix}{name}"]
    addr = _clean(p.get("address") or p.get("formattedAddress"), 200)
    if addr:
        parts.append(addr)
    extras: List[str] = []
    rating = p.get("rating")
    reviews = p.get("user_ratings") if p.get("user_ratings") is not None else p.get("userRatingCount")
    if rating is not None:
        try:
            r = f"{float(rating):.1f}".replace(".", ",")
            if reviews:
                r += f" ({int(reviews)} avaliacoes)"
            extras.append(f"nota {r}")
        except (TypeError, ValueError):
            pass
    open_now = p.get("open_now")
    if open_now is None and isinstance(p.get("regularOpeningHours"), dict):
        open_now = p["regularOpeningHours"].get("openNow")
    if open_now is True:
        extras.append("aberto agora")
    elif open_now is False:
        extras.append("fechado agora")
    phone = p.get("phone") or p.get("nationalPhoneNumber") or p.get("internationalPhoneNumber")
    if phone:
        extras.append(f"telefone {_clean(phone, 40)}")
    if extras:
        parts.append(" - ".join(extras))
    line = " | ".join(parts)
    url = p.get("google_maps_url") or p.get("googleMapsUri")
    if url:
        line += f"\n   {url}"
    return line


def format_places(data: Any, title: str = "") -> str:
    if isinstance(data, list):
        data = {"places": data}
    data = data if isinstance(data, dict) else {}
    places = [p for p in (data.get("places") or []) if isinstance(p, dict)]
    if not places:
        return "Nao encontrei locais para essa consulta no Google Maps."
    head = _clean(title or data.get("title") or "", 120)
    if not head:
        q = _clean(data.get("query") or "", 120)
        head = f"Resultados para {q}" if q else "Locais encontrados"
    lines = [f"{head}:"]
    for i, p in enumerate(places[:8], start=1):
        lines.append(_place_line(p, i))
    lines.append(ATTRIBUTION + ".")
    return "\n".join(lines)


def format_route(route: Dict[str, Any]) -> str:
    route = route if isinstance(route, dict) else {}
    origin = _clean(route.get("origin") or "origem", 160)
    dest = _clean(route.get("destination") or "destino", 160)
    mode = MODE_LABEL.get(str(route.get("mode") or "DRIVE").upper(), "de carro")
    dist = route.get("distance_text") or format_distance(route.get("distance_meters"))
    dur = route.get("duration_text") or format_duration(route.get("duration_seconds"))
    lines = [f"Rota de {origin} para {dest} ({mode}): {dist}, cerca de {dur}."]
    steps = [s for s in (route.get("steps") or []) if isinstance(s, dict) and s.get("instruction")]
    if steps:
        lines.append("Principais passos:")
        for i, st in enumerate(steps[:8], start=1):
            instr = _clean(st.get("instruction"), 180)
            extra = _clean(st.get("distance_text"), 30)
            lines.append(f"{i}. {instr}" + (f" ({extra})" if extra else ""))
    url = route.get("google_maps_url")
    if url:
        lines.append(f"Abrir rota: {url}")
    lines.append(ATTRIBUTION + ".")
    return "\n".join(lines)


def format_geocode(data: Dict[str, Any]) -> str:
    data = data if isinstance(data, dict) else {}
    addr = _clean(data.get("formatted_address") or data.get("address") or "", 240)
    if not addr:
        return "Nao encontrei esse endereco no Google Maps."
    lat, lng = data.get("lat"), data.get("lng")
    name = _clean(data.get("name") or "", 120)
    lines = [f"Endereco: {addr}."]
    if name and name.lower() not in addr.lower():
        lines.append(f"Local: {name}.")
    if lat is not None and lng is not None:
        lines.append(f"Coordenadas: {float(lat):.6f}, {float(lng):.6f}.")
    url = data.get("google_maps_url")
    if url:
        lines.append(f"Abrir no Google Maps: {url}")
    lines.append(ATTRIBUTION + ".")
    return "\n".join(lines)


def format_reverse_geocode(data: Dict[str, Any]) -> str:
    data = data if isinstance(data, dict) else {}
    addr = _clean(data.get("formatted_address") or data.get("address") or "", 240)
    lat, lng = data.get("lat"), data.get("lng")
    name = _clean(data.get("name") or "", 120)
    if not addr and not name:
        return "Nao encontrei um endereco para essas coordenadas no Google Maps."
    lines = []
    if addr:
        lines.append(f"Endereco: {addr}.")
    if name and name.lower() not in addr.lower():
        lines.append(f"Local proximo: {name}.")
    if lat is not None and lng is not None:
        lines.append(f"Coordenadas: {float(lat):.6f}, {float(lng):.6f}.")
    url = data.get("google_maps_url")
    if url:
        lines.append(f"Abrir no Google Maps: {url}")
    lines.append(ATTRIBUTION + ".")
    return "\n".join(lines)


def format_distance_matrix(data: Dict[str, Any]) -> str:
    data = data if isinstance(data, dict) else {}
    pairs = [p for p in (data.get("pairs") or []) if isinstance(p, dict)]
    if not pairs:
        return "Nao foi possivel calcular a distancia no Google Maps."
    mode = MODE_LABEL.get(str(data.get("mode") or "DRIVE").upper(), "de carro")
    lines = [f"Distancia e tempo ({mode}):"]
    for p in pairs[:8]:
        o = _clean(p.get("origin") or "origem", 120)
        d = _clean(p.get("destination") or "destino", 120)
        if not p.get("ok", True):
            lines.append(f"- {o} -> {d}: {_clean(p.get('error') or 'sem rota', 160)}")
            continue
        dist = p.get("distance_text") or format_distance(p.get("distance_meters"))
        dur = p.get("duration_text") or format_duration(p.get("duration_seconds"))
        lines.append(f"- {o} -> {d}: {dist}, cerca de {dur}.")
    url = data.get("google_maps_url")
    if url:
        lines.append(f"Abrir no Google Maps: {url}")
    lines.append(ATTRIBUTION + ".")
    return "\n".join(lines)


def format_autocomplete(data: Dict[str, Any]) -> str:
    data = data if isinstance(data, dict) else {}
    sugs = [s for s in (data.get("suggestions") or []) if isinstance(s, dict)]
    if not sugs:
        return "Nao encontrei sugestoes no Google Maps."
    lines = ["Sugestoes do Google Maps:"]
    for i, s in enumerate(sugs[:8], start=1):
        lines.append(f"{i}. {_clean(s.get('text') or s.get('description') or '', 200)}")
    lines.append(ATTRIBUTION + ".")
    return "\n".join(lines)


def format_place_details(data: Dict[str, Any]) -> str:
    data = data if isinstance(data, dict) else {}
    p = data.get("place") if isinstance(data.get("place"), dict) else data
    if not p or not (p.get("name") or p.get("address")):
        return "Nao encontrei detalhes desse local no Google Maps."
    lines = [f"{_clean(p.get('name') or 'Local', 120)}"]
    if p.get("address"):
        lines.append(f"Endereco: {_clean(p.get('address'), 220)}.")
    if p.get("primary_type"):
        lines.append(f"Tipo: {_clean(p.get('primary_type'), 80)}.")
    if p.get("rating") is not None:
        try:
            r = f"{float(p.get('rating')):.1f}".replace(".", ",")
            if p.get("user_ratings"):
                r += f" ({int(p.get('user_ratings'))} avaliacoes)"
            lines.append(f"Nota: {r}.")
        except (TypeError, ValueError):
            pass
    if p.get("phone"):
        lines.append(f"Telefone: {_clean(p.get('phone'), 40)}.")
    if p.get("website"):
        lines.append(f"Site: {_clean(p.get('website'), 200)}.")
    if p.get("open_now") is True:
        lines.append("Status: aberto agora.")
    elif p.get("open_now") is False:
        lines.append("Status: fechado agora.")
    hours = p.get("hours") or []
    if isinstance(hours, list) and hours:
        lines.append("Horarios:")
        for h in hours[:7]:
            lines.append(f"- {_clean(h, 120)}")
    if p.get("summary"):
        lines.append(f"Resumo: {_clean(p.get('summary'), 400)}")
    if p.get("lat") is not None and p.get("lng") is not None:
        lines.append(f"Coordenadas: {float(p.get('lat')):.6f}, {float(p.get('lng')):.6f}.")
    url = p.get("google_maps_url")
    if url:
        lines.append(f"Abrir no Google Maps: {url}")
    lines.append(ATTRIBUTION + ".")
    return "\n".join(lines)


def format_reply(action: str, data: Any, title: str = "") -> str:
    if action in ("search_places", "nearby"):
        return format_places(data, title)
    if action == "directions":
        return format_route(data if isinstance(data, dict) else {})
    if action == "geocode":
        return format_geocode(data if isinstance(data, dict) else {})
    if action == "reverse_geocode":
        return format_reverse_geocode(data if isinstance(data, dict) else {})
    if action == "distance_matrix":
        return format_distance_matrix(data if isinstance(data, dict) else {})
    if action == "autocomplete":
        return format_autocomplete(data if isinstance(data, dict) else {})
    if action == "place_details":
        return format_place_details(data if isinstance(data, dict) else {})
    if action == "static_map":
        return "Mapa estatico indisponivel neste projeto; use o mapa interativo na conversa."
    return ""


def format_context(action: str, data: Any) -> str:
    """Contexto factual para o LLM responder de forma humana e sem inventar dados."""
    reply = format_reply(action, data)
    if not reply:
        return ""
    compact = json.dumps(data, ensure_ascii=False)[:6000]
    return (
        "[Google Maps - dados reais retornados agora pelo servidor]\n"
        f"Acao: {action}\n"
        f"Resumo factual:\n{reply}\n\n"
        f"Dados estruturados (use somente o que estiver aqui):\n{compact}\n\n"
        "Instrucoes para a resposta:\n"
        "- Responda em portugues do Brasil, de forma natural, direta e humana, apenas ao que foi perguntado.\n"
        "- Use exclusivamente os dados acima para nomes, enderecos, telefones, notas, horarios, distancias e tempos; nao invente nada.\n"
        "- Se algum dado nao estiver presente, diga que nao foi encontrado.\n"
        "- Nao mencione regras, prompt, APIs, bastidores ou que recebeu um bloco de contexto.\n"
        "- Nao escreva bloco ```map``` nem links de mapa: o mapa interativo e os links serao anexados automaticamente pela interface.\n"
        "- Ao terminar, pare; nao ofereca continuacao."
    )


def build_map_fence(map_cfg: Optional[Dict[str, Any]]) -> str:
    if not map_cfg:
        return ""
    raw = json.dumps(map_cfg, ensure_ascii=False, separators=(",", ":"))
    return "\n\n```map\n" + raw + "\n```"


def format_error(error: Any, action: str = "", code: str = "") -> str:
    msg = _clean(error, 300)
    low = msg.lower()
    if code == "missing_key" or "nao configurada" in low:
        return "A integracao do Google Maps ainda nao esta configurada no servidor."
    if code == "usage_limit" or "limite" in low and "google maps" in low:
        return msg or "Limite de consultas ao Google Maps atingido. Tente novamente mais tarde."
    if code == "static_map_unavailable" or "not activated" in low or "static" in low:
        return "A imagem estatica do Google Maps nao esta ativada neste projeto. Use o mapa interativo na conversa."
    if code == "not_found" or "nenhum resultado" in low or "nao encontrei" in low:
        return "Nao encontrei resultados no Google Maps para essa consulta."
    if code == "invalid" or "invalida" in low or "invalido" in low or "obrigatorio" in low:
        return f"Nao consegui entender os dados da consulta: {msg}."
    if code == "timeout" or "timeout" in low:
        return "O Google Maps demorou para responder. Tente novamente em instantes."
    if "billing" in low or "request_denied" in low or "denied" in low:
        return "O Google Maps recusou a consulta porque a API necessaria nao esta ativada ou o faturamento do projeto nao esta configurado."
    return "Nao foi possivel consultar o Google Maps agora" + (f": {msg}." if msg else ".")


def format_status(summary: Dict[str, Any], configured: bool = True) -> str:
    if not configured:
        return "Google Maps: credencial do servidor nao configurada."
    s = summary if isinstance(summary, dict) else {}
    return (
        "Google Maps ativo (credencial compartilhada no servidor). "
        f"Uso hoje: {s.get('daily', 0)}/{s.get('daily_limit', 0)}; "
        f"ultima hora: {s.get('hourly', 0)}/{s.get('hourly_limit', 0)}."
    )
