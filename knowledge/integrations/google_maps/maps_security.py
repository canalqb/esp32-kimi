# -*- coding: utf-8 -*-
"""Seguranca da integracao Google Maps (credencial compartilhada do servidor)."""
from __future__ import annotations

import hashlib
import hmac
import os
import re
from typing import Any, Dict, Tuple
from urllib.parse import urlparse

KEY_ENV = "GOOGLE_MAPS_API_KEY"
ALLOWED_HOSTS = {
    "places.googleapis.com",
    "routes.googleapis.com",
    "maps.googleapis.com",
}
KEY_PATTERN = re.compile(r"AIza[0-9A-Za-z_-]{20,}")
PLACE_ID_PATTERN = re.compile(r"^[A-Za-z0-9_\-:.]{5,300}$")
MODE_MAP = {
    "drive": "DRIVE",
    "carro": "DRIVE",
    "car": "DRIVE",
    "driving": "DRIVE",
    "walk": "WALK",
    "a pe": "WALK",
    "ape": "WALK",
    "walking": "WALK",
    "bicycle": "BICYCLE",
    "bicicleta": "BICYCLE",
    "bike": "BICYCLE",
    "transit": "TRANSIT",
    "transporte publico": "TRANSIT",
    "onibus": "TRANSIT",
    "trem": "TRANSIT",
}


class MapsSecurityError(Exception):
    """Erro de validacao/seguranca da integracao Google Maps."""


def get_api_key() -> str:
    """Le a credencial compartilhada somente do ambiente do servidor."""
    key = os.environ.get(KEY_ENV, "").strip()
    if not key:
        raise MapsSecurityError(
            f"{KEY_ENV} nao configurada no ambiente seguro do servidor"
        )
    return key


def redact(text: Any, key: str = "") -> str:
    """Remove a chave e qualquer token Google de mensagens de erro/log."""
    s = str(text or "")
    if key:
        s = s.replace(key, "[REDACTED]")
    s = KEY_PATTERN.sub("[REDACTED]", s)
    return s


def validate_query(value: Any, label: str = "query", max_len: int = 320) -> str:
    s = re.sub(r"\s+", " ", str(value or "")).strip()
    if not s:
        raise MapsSecurityError(f"{label} vazio")
    if len(s) > max_len:
        s = s[:max_len].strip()
    return s


def validate_coords(lat: Any, lng: Any, label: str = "location") -> Tuple[float, float]:
    try:
        la = float(lat)
        ln = float(lng)
    except (TypeError, ValueError):
        raise MapsSecurityError(f"{label} invalida: coordenadas devem ser numeros")
    if not (-90.0 <= la <= 90.0 and -180.0 <= ln <= 180.0):
        raise MapsSecurityError(f"{label} invalida: fora do intervalo permitido")
    if la == 0.0 and ln == 0.0:
        raise MapsSecurityError(f"{label} invalida: coordenadas 0,0 nao sao aceitas")
    return la, ln


def validate_location(value: Any) -> Dict[str, float]:
    if isinstance(value, dict):
        if "lat" in value and "lng" in value:
            la, ln = validate_coords(value.get("lat"), value.get("lng"))
            return {"lat": la, "lng": ln}
        if "latitude" in value and "longitude" in value:
            la, ln = validate_coords(value.get("latitude"), value.get("longitude"))
            return {"lat": la, "lng": ln}
    raise MapsSecurityError("location deve ser {lat, lng}")


def validate_radius(value: Any, default: int = 3000, max_radius: int = 50000) -> int:
    try:
        n = int(float(value))
    except (TypeError, ValueError):
        n = default
    if n < 50:
        n = default
    if n > max_radius:
        n = max_radius
    return n


def validate_max_results(value: Any, default: int = 8, max_results: int = 10) -> int:
    try:
        n = int(float(value))
    except (TypeError, ValueError):
        n = default
    if n < 1:
        n = 1
    if n > max_results:
        n = max_results
    return n


def validate_place_id(value: Any) -> str:
    s = str(value or "").strip()
    if not PLACE_ID_PATTERN.match(s):
        raise MapsSecurityError("place_id invalido")
    return s


def normalize_mode(value: Any, default: str = "DRIVE") -> str:
    s = re.sub(r"\s+", " ", str(value or "").strip().lower())
    if not s:
        return default
    return MODE_MAP.get(s, default)


def assert_allowed_url(url: str) -> str:
    """Garante que o gateway so chame hosts oficiais do Google Maps por HTTPS."""
    parsed = urlparse(str(url or ""))
    if parsed.scheme != "https" or parsed.hostname not in ALLOWED_HOSTS:
        raise MapsSecurityError("host nao permitido para a integracao Google Maps")
    return url


def hash_query(value: Any) -> str:
    s = re.sub(r"\s+", " ", str(value or "")).strip().lower()
    return hashlib.sha256(s.encode("utf-8")).hexdigest()[:16]


def sign_static_token(payload: str, secret: str) -> str:
    """Assinatura HMAC para URLs temporarias de mapa estatico, se usadas."""
    return hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()


def verify_static_token(payload: str, signature: str, secret: str) -> bool:
    expected = sign_static_token(payload, secret)
    return hmac.compare_digest(expected, str(signature or ""))
