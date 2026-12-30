"""Descoberta de redes/APs Wi-Fi reutilizando o network-local-agent."""

from __future__ import annotations

from typing import Any

from ..identification import identify_device
from ..models import Device, DiscoveryResult, utc_now
from ..oui import lookup_vendor, normalize_mac
from .base import AdapterMetadata, DiscoveryAdapter
from .legacy import load_network_agent


class WifiDiscoveryAdapter(DiscoveryAdapter):
    metadata = AdapterMetadata(
        id="wifi",
        name="Wi-Fi (2.4/5/6 GHz)",
        description="Lista redes/APs Wi-Fi visiveis (SSID, BSSID, canal, sinal, seguranca) e rede atual.",
        category="discovery",
        library="network-local-agent.py (netsh/nl80211/airport)",
        dependencies=["network-local-agent.py"],
        compatible_interfaces=["wifi"],
        supports_discovery=True,
        supports_read=True,
        supports_write=False,
        auth_modes=["none (consulta local de redes visiveis)"],
        permissions="somente leitura; nao associa nem desconecta redes",
        limitations=[
            "Dispositivos clientes associados nao sao presumidos nem listados sem captura passiva/monitor mode",
            "No Windows, o scan pode exigir localizacao ativada ou execucao elevada",
        ],
    )

    def is_available(self) -> tuple[bool, str]:
        legacy = load_network_agent()
        if legacy is None or not hasattr(legacy, "scan_wifi_aps"):
            return False, "network-local-agent.py indisponivel"
        return True, "network-local-agent.py carregado"

    def discover(self, context: dict[str, Any] | None = None) -> DiscoveryResult:
        result = DiscoveryResult(adapter_id="wifi", started_at=utc_now())
        legacy = load_network_agent()
        if legacy is None:
            result.errors.append("network-local-agent.py nao encontrado")
            result.finished_at = utc_now()
            return result
        aps: list[dict[str, Any]] = []
        current: dict[str, Any] = {}
        try:
            raw = legacy.scan_wifi_aps()
            if isinstance(raw, tuple) and len(raw) >= 4:
                aps = raw[0] or []
                err = raw[1] or ""
                tool = raw[2] or ""
                meta = raw[3] or {}
                if err:
                    result.limitations.append(f"Scan Wi-Fi: {err}")
                result.stats["tool"] = tool
                result.stats["meta"] = meta
            elif isinstance(raw, list):
                aps = raw
        except Exception as exc:
            result.errors.append(f"Falha no scan Wi-Fi: {exc}")
        try:
            current = legacy.current_wifi() or {}
        except Exception as exc:
            result.limitations.append(f"Rede atual indisponivel: {exc}")

        seen_bssid: set[str] = set()
        for ap in aps:
            if not isinstance(ap, dict):
                continue
            ssid = str(ap.get("ssid") or ap.get("name") or "")
            bssid = normalize_mac(str(ap.get("bssid") or ""))
            if bssid:
                seen_bssid.add(bssid)
            addr = bssid or f"ssid:{ssid}"
            dev = Device(
                name=ssid or bssid or "Rede Wi-Fi oculta",
                mac=bssid,
                address=addr,
                connection_type="wifi",
                protocols=["wifi"],
                status="online",
                extra={
                    "ssid": ssid,
                    "bssid": bssid,
                    "channel": ap.get("channel"),
                    "signal_pct": ap.get("signal_pct", ap.get("signal")),
                    "rssi": ap.get("rssi"),
                    "security": ap.get("auth") or ap.get("security") or ap.get("cipher") or "",
                    "band": ap.get("radio") or ap.get("band") or "",
                    "current": bool(bssid and current.get("bssid") and normalize_mac(current["bssid"]) == bssid),
                },
            )
            if bssid:
                vendor, _ = lookup_vendor(bssid)
                if vendor:
                    dev.manufacturer = vendor
            identify_device(dev, wifi_info=ap)
            result.items.append(dev)

        # Se o scan completo nao retornou a rede atual, inclui-la com transparencia
        if current.get("connected") and current.get("ssid"):
            cur_bssid = normalize_mac(str(current.get("bssid") or ""))
            if not cur_bssid or cur_bssid not in seen_bssid:
                dev = Device(
                    name=str(current.get("ssid")),
                    mac=cur_bssid,
                    address=cur_bssid or f"ssid:{current.get('ssid')}",
                    connection_type="wifi",
                    protocols=["wifi"],
                    status="online",
                    extra={
                        "ssid": current.get("ssid"),
                        "bssid": cur_bssid,
                        "channel": current.get("channel"),
                        "signal_pct": current.get("signal_pct"),
                        "rssi": current.get("rssi"),
                        "security": current.get("auth", ""),
                        "band": current.get("radio", ""),
                        "current": True,
                        "note": "Rede atual reportada pelo SO; scan completo pode estar bloqueado",
                    },
                )
                identify_device(dev, wifi_info=current)
                result.items.append(dev)

        if not result.items and not result.errors:
            result.limitations.append("Nenhuma rede Wi-Fi retornada pelo sistema operacional")
        result.limitations.append(
            "Redes/APs listados nao implicam dispositivos clientes associados; captura de clientes exige monitor mode."
        )
        result.stats.update(
            {
                "count": len(result.items),
                "current_ssid": current.get("ssid", ""),
                "current_connected": bool(current.get("connected")),
            }
        )
        result.finished_at = utc_now()
        return result
