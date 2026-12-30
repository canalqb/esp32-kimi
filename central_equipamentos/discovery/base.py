"""Interfaces base e registro de adaptadores da Central de Equipamentos."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import asdict, dataclass, field
from typing import Any

from ..database import Database
from ..models import DiscoveryResult, ProtocolInfo


@dataclass
class AdapterMetadata:
    id: str = ""
    name: str = ""
    description: str = ""
    category: str = "discovery"  # discovery | protocol
    library: str = ""
    dependencies: list[str] = field(default_factory=list)
    compatible_interfaces: list[str] = field(default_factory=list)
    supports_discovery: bool = False
    supports_read: bool = True
    supports_write: bool = False
    auth_modes: list[str] = field(default_factory=list)
    permissions: str = "leitura por padrao"
    limitations: list[str] = field(default_factory=list)
    status: str = "available"

    def to_protocol_info(self) -> ProtocolInfo:
        return ProtocolInfo(
            id=self.id,
            name=self.name,
            description=self.description,
            library=self.library,
            dependencies=self.dependencies,
            compatible_interfaces=self.compatible_interfaces,
            supports_discovery=self.supports_discovery,
            supports_read=self.supports_read,
            supports_write=self.supports_write,
            auth_modes=self.auth_modes,
            permissions=self.permissions,
            limitations=self.limitations,
            status=self.status,
            extra={"category": self.category},
        )

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class DiscoveryAdapter(ABC):
    """Adaptador de descoberta para uma tecnologia de conexao."""

    metadata: AdapterMetadata

    @abstractmethod
    def is_available(self) -> tuple[bool, str]:
        """Retorna (disponivel, motivo/observacao)."""

    @abstractmethod
    def discover(self, context: dict[str, Any] | None = None) -> DiscoveryResult:
        """Executa a descoberta respeitando o escopo autorizado."""


class ProtocolAdapter(ABC):
    """Adaptador de protocolo para leitura/consulta em equipamentos."""

    metadata: AdapterMetadata

    @abstractmethod
    def is_available(self) -> tuple[bool, str]:
        """Retorna (disponivel, motivo/observacao)."""

    @abstractmethod
    def probe(self, target: str, options: dict[str, Any] | None = None) -> dict[str, Any]:
        """Consulta o alvo e retorna dados brutos/interpretados."""


class AdapterRegistry:
    """Registro central de adaptadores de descoberta e protocolos."""

    def __init__(self) -> None:
        self._discovery: dict[str, DiscoveryAdapter] = {}
        self._protocols: dict[str, ProtocolAdapter] = {}

    def register_discovery(self, adapter: DiscoveryAdapter) -> None:
        self._discovery[adapter.metadata.id] = adapter

    def register_protocol(self, adapter: ProtocolAdapter) -> None:
        self._protocols[adapter.metadata.id] = adapter

    def get_discovery(self, adapter_id: str) -> DiscoveryAdapter | None:
        return self._discovery.get(adapter_id)

    def get_protocol(self, protocol_id: str) -> ProtocolAdapter | None:
        return self._protocols.get(protocol_id)

    def list_discovery(self) -> list[dict[str, Any]]:
        out = []
        for adapter in self._discovery.values():
            available, reason = adapter.is_available()
            meta = adapter.metadata
            meta.status = "available" if available else "unavailable"
            data = meta.to_dict()
            data["available"] = available
            data["availability_reason"] = reason
            out.append(data)
        return out

    def list_protocols(self) -> list[dict[str, Any]]:
        out = []
        for adapter in self._protocols.values():
            available, reason = adapter.is_available()
            meta = adapter.metadata
            meta.status = "available" if available else "unavailable"
            data = meta.to_dict()
            data["available"] = available
            data["availability_reason"] = reason
            out.append(data)
        return out

    def sync_to_db(self, db: Database) -> int:
        count = 0
        for adapter in list(self._discovery.values()) + list(self._protocols.values()):
            available, reason = adapter.is_available()
            meta = adapter.metadata
            meta.status = "available" if available else "unavailable"
            info = meta.to_protocol_info()
            info.extra["available"] = available
            info.extra["availability_reason"] = reason
            db.upsert_protocol(info)
            count += 1
        return count


def build_default_registry() -> AdapterRegistry:
    """Instancia e registra todos os adaptadores disponiveis."""
    from .bluetooth import BluetoothDiscoveryAdapter
    from .http_probe import HttpProtocolAdapter
    from .lan import LanDiscoveryAdapter
    from .modbus import ModbusProtocolAdapter
    from .mqtt import MqttProtocolAdapter
    from .remote import RemoteDiscoveryAdapter
    from .serial_ports import SerialDiscoveryAdapter
    from .ssh_probe import SshProtocolAdapter
    from .usb import UsbDiscoveryAdapter
    from .wifi import WifiDiscoveryAdapter

    registry = AdapterRegistry()
    for adapter in (
        LanDiscoveryAdapter(),
        WifiDiscoveryAdapter(),
        BluetoothDiscoveryAdapter(),
        UsbDiscoveryAdapter(),
        SerialDiscoveryAdapter(),
        RemoteDiscoveryAdapter(),
    ):
        registry.register_discovery(adapter)
    for proto in (
        HttpProtocolAdapter(),
        SshProtocolAdapter(),
        MqttProtocolAdapter(),
        ModbusProtocolAdapter(),
    ):
        registry.register_protocol(proto)
    return registry
