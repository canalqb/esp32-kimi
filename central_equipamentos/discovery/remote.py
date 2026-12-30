"""Descoberta de alvos remotos autorizados (Internet/WAN/VPN/dominios cadastrados).

Nunca realiza varredura indiscriminada de enderecos publicos: cada alvo precisa
estar previamente cadastrado em ``authorized_remote_targets`` (config ou banco).
"""

from __future__ import annotations

from typing import Any

from ..config import get_settings
from ..identification import identify_device
from ..models import Device, DiscoveryResult, ServiceInfo, utc_now
from ..security import validate_target
from ..snmp_client import SnmpClient
from .base import AdapterMetadata, DiscoveryAdapter
from .http_probe import probe_http
from .mqtt import probe_mqtt
from .ssh_probe import probe_ssh_banner


class RemoteDiscoveryAdapter(DiscoveryAdapter):
    metadata = AdapterMetadata(
        id="remote",
        name="Internet / Alvos remotos autorizados",
        description="Consulta HTTP/HTTPS, SSH, MQTT e SNMP em dominios/IPs publicos previamente cadastrados.",
        category="discovery",
        library="socket + httpx/urllib + snmp_client",
        dependencies=["httpx (opcional)"],
        compatible_interfaces=["ethernet", "wifi"],
        supports_discovery=True,
        supports_read=True,
        supports_write=False,
        auth_modes=["none", "snmp_v2c", "snmp_v3", "tls"],
        permissions="somente leitura em alvos explicitamente autorizados",
        limitations=[
            "Bloqueia qualquer alvo publico nao cadastrado",
            "Nao realiza varredura de faixas publicas nem exploracao de vulnerabilidades",
        ],
    )

    def is_available(self) -> tuple[bool, str]:
        return True, "stdlib disponivel"

    def discover(self, context: dict[str, Any] | None = None) -> DiscoveryResult:
        ctx = context or {}
        cfg = get_settings()
        db = ctx.get("db")
        result = DiscoveryResult(adapter_id="remote", started_at=utc_now())

        targets: list[str] = [str(t) for t in (ctx.get("targets") or []) if str(t).strip()]
        if not targets:
            targets = [str(t) for t in (cfg.authorized_remote_targets or []) if str(t).strip()]
            if db is not None:
                for row in db.list_remote_targets():
                    t = str(row.get("target") or "").strip()
                    if t and t not in targets:
                        targets.append(t)
        if not targets:
            result.limitations.append(
                "Nenhum alvo remoto autorizado cadastrado. Use a aba Credenciais/Configuracoes "
                "ou /api/remote-targets para cadastrar dominios/IPs explicitamente."
            )
            result.finished_at = utc_now()
            return result

        communities = ctx.get("communities") or ["public"]
        v3_creds = ctx.get("v3_credentials") or []
        timeout = float(ctx.get("timeout", cfg.http_timeout))
        snmp_client = SnmpClient(timeout=float(ctx.get("snmp_timeout", cfg.snmp_timeout)), retries=0, settings=cfg)

        for target in targets:
            check = validate_target(target, settings=cfg, db=db)
            if not check["allowed"]:
                result.errors.append(f"Alvo remoto bloqueado {target}: {check['reason']}")
                continue
            host = check["ip"] or check["host"]
            services: list[ServiceInfo] = []
            protocols: list[str] = []
            http_info: dict[str, Any] = {}
            snmp_probe: dict[str, Any] = {}
            snmp_info: dict[str, Any] = {}

            # HTTPS e HTTP
            for port, scheme in ((443, "https"), (80, "http")):
                info = probe_http(host, port=port, scheme=scheme, timeout=timeout)
                if info.get("status_code") or info.get("server") or info.get("title"):
                    services.append(
                        ServiceInfo(
                            port=port,
                            protocol="tcp",
                            name=scheme,
                            state="open",
                            product=info.get("server", ""),
                            extra={"status_code": info.get("status_code"), "title": info.get("title", "")},
                        )
                    )
                    protocols.append(scheme)
                    if not http_info:
                        http_info = info
                        http_info["port"] = port

            # SSH banner
            ssh_info = probe_ssh_banner(host, port=22, timeout=min(3.0, timeout))
            if ssh_info.get("open"):
                services.append(
                    ServiceInfo(
                        port=22,
                        protocol="tcp",
                        name="ssh",
                        state="open",
                        product=ssh_info.get("product", ""),
                        version=ssh_info.get("version", ""),
                        banner=ssh_info.get("banner", ""),
                    )
                )
                protocols.append("ssh")

            # MQTT (somente se solicitado ou TLS 8883)
            if ctx.get("probe_mqtt", False):
                for port, tls in ((8883, True), (1883, False)):
                    mq = probe_mqtt(host, port=port, timeout=min(3.0, timeout), use_tls=tls)
                    if mq.get("open"):
                        services.append(
                            ServiceInfo(
                                port=port,
                                protocol="tcp",
                                name="mqtt-tls" if tls else "mqtt",
                                state="open",
                                extra={"connack": mq.get("connack"), "auth_required": mq.get("auth_required")},
                            )
                        )
                        protocols.append("mqtt-tls" if tls else "mqtt")

            # SNMP
            if ctx.get("do_snmp", True):
                try:
                    snmp_probe = snmp_client.probe(
                        host,
                        port=int(ctx.get("snmp_port", 161)),
                        communities=communities,
                        v3_credentials=v3_creds,
                        try_v3=bool(v3_creds),
                    )
                    if snmp_probe.get("supported"):
                        snmp_info = {
                            "sys_descr": snmp_probe.get("sys_descr", ""),
                            "sys_object_id": snmp_probe.get("sys_object_id", ""),
                            "sys_name": snmp_probe.get("sys_name", ""),
                            "sys_uptime": snmp_probe.get("sys_uptime", ""),
                        }
                        protocols.append(f"snmp_v{snmp_probe.get('version', '')}")
                except Exception as exc:
                    result.limitations.append(f"SNMP {target}: {exc}")

            if not services and not snmp_probe.get("supported"):
                result.limitations.append(f"Alvo {target} autorizado, mas nenhum servico respondeu")
                continue

            dev = Device(
                name=check["host"],
                hostname=check["host"],
                ip=check["ip"],
                address=check["host"],
                connection_type="remote",
                protocols=protocols,
                services=services,
                snmp_supported=bool(snmp_probe.get("supported")) if snmp_probe else None,
                snmp_version=str(snmp_probe.get("version", "")) if snmp_probe.get("supported") else "",
                sys_descr=snmp_info.get("sys_descr", ""),
                sys_object_id=snmp_info.get("sys_object_id", ""),
                status="online",
                extra={
                    "authorized_remote": True,
                    "http": http_info,
                    "ssh": ssh_info,
                    "snmp_probe": {
                        "supported": snmp_probe.get("supported"),
                        "version": snmp_probe.get("version"),
                        "error": snmp_probe.get("error"),
                    },
                },
            )
            identify_device(dev, http_info=http_info or None, snmp_info=snmp_info or None)
            result.items.append(dev)

        result.stats = {"targets": len(targets), "online": len(result.items)}
        result.finished_at = utc_now()
        return result
