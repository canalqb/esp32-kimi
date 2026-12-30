"""Adaptadores de descoberta e protocolos da Central de Equipamentos."""

from __future__ import annotations

from .base import (
    AdapterMetadata,
    AdapterRegistry,
    DiscoveryAdapter,
    ProtocolAdapter,
    build_default_registry,
)

__all__ = [
    "AdapterMetadata",
    "AdapterRegistry",
    "DiscoveryAdapter",
    "ProtocolAdapter",
    "build_default_registry",
]
