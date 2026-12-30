"""Motor de auditoria automatica e orquestracao da Central de Equipamentos."""

from __future__ import annotations

import time
from typing import Any

from .config import Settings, get_settings
from .crypto import CredentialVault
from .database import Database
from .discovery.base import AdapterRegistry, build_default_registry
from .discovery.http_probe import probe_http
from .discovery.lan import COMMON_PORTS, HTTP_PORTS, scan_tcp_ports
from .discovery.legacy import legacy_status
from .discovery.modbus import read_modbus_tcp
from .discovery.mqtt import probe_mqtt
from .discovery.serial_ports import list_serial_port_infos
from .discovery.ssh_probe import probe_ssh_banner
from .identification import identify_device
from .mib_repository import MibRepository
from .models import (
    AuditResult,
    Device,
    DiscoveryResult,
    InterfaceInfo,
    ServiceInfo,
    SnmpValue,
    utc_now,
)
from .oui import lookup_vendor, normalize_mac
from .reports import generate_device_report, generate_general_report
from .security import validate_scan_range, validate_target
from .snmp_client import SnmpClient, SnmpError

try:
    import psutil
except Exception:  # pragma: no cover
    psutil = None  # type: ignore[assignment]


class AuditEngine:
    """Coordena deteccao de interfaces, descoberta, identificacao, SNMP e relatorios."""

    def __init__(
        self,
        db: Database | None = None,
        mib_repo: MibRepository | None = None,
        settings: Settings | None = None,
        registry: AdapterRegistry | None = None,
        vault: CredentialVault | None = None,
        reports_dir: Any = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.db = db or Database()
        self.mib_repo = mib_repo or MibRepository(self.db)
        self.registry = registry or build_default_registry()
        self._vault = vault
        self.reports_dir = reports_dir
        self.ensure_initialized()

    @property
    def vault(self) -> CredentialVault:
        if self._vault is None:
            self._vault = CredentialVault()
        return self._vault

    def ensure_initialized(self) -> dict[str, Any]:
        builtin = self.mib_repo.sync_builtin()
        imported = self.mib_repo.import_directory()
        protocols = self.registry.sync_to_db(self.db)
        return {
            "builtin_mib_entries": builtin,
            "imported_mib": imported,
            "protocols_synced": protocols,
        }

    # ------------------------------------------------------------------
    # Interfaces
    # ------------------------------------------------------------------
    def detect_interfaces(self, save: bool = True) -> list[InterfaceInfo]:
        interfaces: list[InterfaceInfo] = []
        net_info: dict[str, Any] = {}
        try:
            from .discovery.legacy import load_network_agent

            legacy = load_network_agent()
            if legacy is not None:
                net_info = legacy.get_network_info() or {}
        except Exception:
            net_info = {}

        if psutil is not None:
            addrs = psutil.net_if_addrs()
            stats = psutil.net_if_stats()
            for name, addr_list in addrs.items():
                st = stats.get(name)
                mac = ""
                ipv4 = ""
                netmask = ""
                for a in addr_list:
                    if a.family == psutil.AF_LINK and not mac:
                        mac = normalize_mac(a.address or "")
                    elif a.family.name in ("AF_INET", "2") and not ipv4:
                        ipv4 = a.address or ""
                        netmask = a.netmask or ""
                low = name.lower()
                if "loopback" in low or "127.0.0.1" == ipv4:
                    kind = "loopback"
                elif any(k in low for k in ("wi-fi", "wifi", "wlan", "wireless")):
                    kind = "wifi"
                elif "bluetooth" in low:
                    kind = "bluetooth"
                elif "usb" in low:
                    kind = "usb"
                elif any(k in low for k in ("vethernet", "hyper-v", "vmware", "virtualbox", "vbox", "docker", "wsl", "tailscale", "zerotier", "tap", "tun", "loopback pseudo")):
                    kind = "virtual"
                else:
                    kind = "ethernet"
                is_up = bool(st.isup) if st else False
                speed = int(st.speed) if st and getattr(st, "speed", 0) else None
                gateway = ""
                if net_info.get("interface") == name or (ipv4 and ipv4 == net_info.get("local_ip")):
                    gateway = str(net_info.get("gateway") or "")
                vendor, _ = lookup_vendor(mac) if mac else ("", "")
                protocols = ["tcp/ip", "udp", "icmp"]
                if kind in ("ethernet", "wifi", "virtual"):
                    protocols += ["arp", "mdns", "ssdp", "snmp", "http", "https", "ssh"]
                if kind == "wifi":
                    protocols += ["wifi"]
                iface = InterfaceInfo(
                    id=name,
                    name=name,
                    description=f"Interface {kind}",
                    kind=kind,
                    mac=mac,
                    ipv4=ipv4,
                    netmask=netmask,
                    gateway=gateway,
                    status="up" if is_up else "down",
                    speed_mbps=speed,
                    is_up=is_up,
                    protocols=protocols,
                    manufacturer=vendor,
                    driver="",
                    extra={"psutil": True},
                )
                interfaces.append(iface)
        else:
            if net_info:
                ip = str(net_info.get("local_ip") or "")
                interfaces.append(
                    InterfaceInfo(
                        id=str(net_info.get("interface") or "lan0"),
                        name=str(net_info.get("interface") or "lan0"),
                        description="Interface principal (network-local-agent)",
                        kind="wifi" if "wi-fi" in str(net_info.get("interface", "")).lower() else "ethernet",
                        mac=normalize_mac(str(net_info.get("mac") or "")),
                        ipv4=ip,
                        netmask=str(net_info.get("mask") or ""),
                        gateway=str(net_info.get("gateway") or ""),
                        status="up",
                        is_up=True,
                        protocols=["tcp/ip", "udp", "icmp", "arp", "mdns", "ssdp", "snmp", "http", "https", "ssh"],
                        extra={"network_info": net_info},
                    )
                )

        # Interface logica Bluetooth/BLE
        bt_available, bt_reason = self.registry.get_discovery("bluetooth").is_available() if self.registry.get_discovery("bluetooth") else (False, "indisponivel")
        interfaces.append(
            InterfaceInfo(
                id="bluetooth0",
                name="Bluetooth / BLE",
                description="Adaptador Bluetooth/BLE gerenciado pelo SO",
                kind="bluetooth",
                status="available" if bt_available else "unavailable",
                is_up=bt_available,
                protocols=["ble", "bluetooth", "gatt"],
                extra={"availability_reason": bt_reason},
            )
        )
        # Interface logica USB
        interfaces.append(
            InterfaceInfo(
                id="usb0",
                name="USB",
                description="Barramento USB local",
                kind="usb",
                status="available",
                is_up=True,
                protocols=["usb"],
            )
        )
        # Portas seriais
        for info in list_serial_port_infos():
            interfaces.append(
                InterfaceInfo(
                    id=f"serial:{info['device']}",
                    name=info["device"],
                    description=info.get("description", ""),
                    kind="serial",
                    status="available",
                    is_up=True,
                    protocols=["serial", "rs232", "rs485", "uart", "usb-serial"],
                    manufacturer=info.get("manufacturer", ""),
                    extra={
                        "hwid": info.get("hwid", ""),
                        "vid": info.get("vid", ""),
                        "pid": info.get("pid", ""),
                        "serial_number": info.get("serial_number", ""),
                    },
                )
            )

        if save:
            for iface in interfaces:
                self.db.upsert_interface(iface)
        return interfaces

    # ------------------------------------------------------------------
    # Descoberta
    # ------------------------------------------------------------------
    def discover(self, adapter_id: str, context: dict[str, Any] | None = None) -> DiscoveryResult:
        adapter = self.registry.get_discovery(adapter_id)
        if adapter is None:
            return DiscoveryResult(
                adapter_id=adapter_id,
                errors=[f"Adaptador de descoberta desconhecido: {adapter_id}"],
                finished_at=utc_now(),
            )
        ctx = dict(context or {})
        ctx.setdefault("db", self.db)
        result = adapter.discover(ctx)
        for dev in result.items:
            uid = self.db.upsert_device(dev)
            dev.uid = uid
            if dev.services:
                self.db.replace_services(uid, dev.services)
        return result

    # ------------------------------------------------------------------
    # Auditoria de alvo unico
    # ------------------------------------------------------------------
    def _add_step(
        self,
        audit: AuditResult,
        step: str,
        status: str,
        detail: str,
        started: float,
    ) -> None:
        audit.steps.append(
            {
                "step": step,
                "status": status,
                "detail": detail,
                "duration_ms": int((time.perf_counter() - started) * 1000),
            }
        )

    def _resolve_snmp_credentials(
        self, options: dict[str, Any]
    ) -> tuple[list[str], list[dict[str, Any]], str]:
        communities: list[str] = [str(c) for c in (options.get("communities") or []) if str(c)]
        v3_creds: list[dict[str, Any]] = list(options.get("v3_credentials") or [])
        community_ref = str(options.get("credential_name") or "")
        if community_ref:
            try:
                cred = self.db.get_credential_secret(community_ref, self.vault)
            except Exception as exc:
                cred = None
                options.setdefault("_warnings", []).append(f"Falha ao abrir credencial {community_ref}: {exc}")
            if cred:
                kind = cred.get("kind", "")
                secret = cred.get("secret") or {}
                if kind in ("snmp_v1", "snmp_v2c"):
                    comm = str(secret.get("community") or "")
                    if comm:
                        communities.insert(0, comm)
                elif kind == "snmp_v3":
                    v3_creds.insert(
                        0,
                        {
                            "username": cred.get("username") or secret.get("username", ""),
                            "security_level": cred.get("security_level") or secret.get("security_level", "authPriv"),
                            "auth_protocol": cred.get("auth_protocol") or secret.get("auth_protocol", "SHA"),
                            "auth_password": secret.get("auth_password") or secret.get("password", ""),
                            "priv_protocol": cred.get("priv_protocol") or secret.get("priv_protocol", "AES"),
                            "priv_password": secret.get("priv_password") or secret.get("password", ""),
                        },
                    )
        if not communities and not v3_creds:
            communities = ["public"]
        return communities, v3_creds, community_ref

    def audit_target(self, target: str, options: dict[str, Any] | None = None) -> AuditResult:
        opts = dict(options or {})
        audit = AuditResult(target=target, started_at=utc_now(), status="running")
        audit_id = self.db.add_audit(audit)
        audit.id = audit_id

        # 1) Validacao de escopo
        t0 = time.perf_counter()
        check = validate_target(target, settings=self.settings, db=self.db)
        if not check["allowed"]:
            audit.status = "error"
            audit.errors.append(f"Escopo bloqueado: {check['reason']}")
            self._add_step(audit, "validar_escopo", "error", check["reason"], t0)
            audit.finished_at = utc_now()
            audit.summary = f"Auditoria bloqueada para {target}: {check['reason']}"
            self.db.update_audit(audit_id, audit)
            return audit
        host = check["ip"] or check["host"]
        self._add_step(audit, "validar_escopo", "ok", f"Alvo permitido ({check['reason']})", t0)

        services: list[ServiceInfo] = []
        http_info: dict[str, Any] = {}
        ssh_info: dict[str, Any] = {}
        mqtt_info: dict[str, Any] = {}
        modbus_info: dict[str, Any] = {}
        snmp_probe: dict[str, Any] = {}
        snmp_collect: dict[str, Any] = {}
        snmp_values: list[SnmpValue] = []
        mac = ""
        hostname = check["host"]
        protocols: list[str] = []

        # 2) Portas TCP
        t0 = time.perf_counter()
        ports = opts.get("ports") or COMMON_PORTS
        port_timeout = float(opts.get("timeout", 0.35))
        try:
            services = scan_tcp_ports(host, ports=ports, timeout=port_timeout)
            self._add_step(
                audit,
                "portas_tcp",
                "ok",
                f"{len(services)} porta(s) aberta(s): {', '.join(str(s.port) for s in services) or 'nenhuma'}",
                t0,
            )
        except Exception as exc:
            audit.errors.append(f"Scan TCP falhou: {exc}")
            self._add_step(audit, "portas_tcp", "error", str(exc), t0)
        open_ports = {s.port for s in services}

        # 3) HTTP/HTTPS
        t0 = time.perf_counter()
        if opts.get("http_port"):
            http_candidates = [int(opts["http_port"])]
        else:
            http_candidates = sorted(open_ports & HTTP_PORTS)
            if opts.get("force_http") and not http_candidates:
                http_candidates = [80, 443]
        for hp in http_candidates:
            scheme = "https" if hp in (443, 8443) else "http"
            info = probe_http(host, port=hp, scheme=scheme, timeout=float(opts.get("http_timeout", self.settings.http_timeout)))
            if not info.get("error") and (info.get("status_code") or info.get("server") or info.get("title")):
                http_info = info
                http_info["port"] = hp
                protocols.append(scheme)
                if not any(s.port == hp for s in services):
                    services.append(
                        ServiceInfo(
                            port=hp,
                            protocol="tcp",
                            name=scheme,
                            state="open",
                            product=info.get("server", ""),
                            extra={"status_code": info.get("status_code"), "title": info.get("title", "")},
                        )
                    )
                break
        if http_info:
            self._add_step(
                audit,
                "http_https",
                "ok",
                f"{http_info.get('scheme')}://{host}:{http_info.get('port')} status={http_info.get('status_code')} server={http_info.get('server') or '-'}",
                t0,
            )
        else:
            self._add_step(audit, "http_https", "skipped", "Nenhum servico HTTP/HTTPS respondeu", t0)

        # 4) SSH
        t0 = time.perf_counter()
        if 22 in open_ports or opts.get("force_ssh"):
            ssh_info = probe_ssh_banner(host, port=22, timeout=min(3.0, float(opts.get("timeout", 3.0))))
            if ssh_info.get("open"):
                protocols.append("ssh")
                if not any(s.port == 22 for s in services):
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
                self._add_step(audit, "ssh_banner", "ok", ssh_info.get("banner", "")[:160], t0)
            else:
                self._add_step(audit, "ssh_banner", "skipped", ssh_info.get("error", ""), t0)
        else:
            self._add_step(audit, "ssh_banner", "skipped", "Porta 22 fechada", t0)

        # 5) MQTT
        t0 = time.perf_counter()
        if (open_ports & {1883, 8883}) or opts.get("probe_mqtt"):
            for port, tls in ((8883, True), (1883, False)):
                if port not in open_ports and not opts.get("probe_mqtt"):
                    continue
                mq = probe_mqtt(host, port=port, timeout=min(3.0, float(opts.get("timeout", 3.0))), use_tls=tls)
                if mq.get("open"):
                    mqtt_info = mq
                    mqtt_info["port"] = port
                    protocols.append("mqtt-tls" if tls else "mqtt")
                    if not any(s.port == port for s in services):
                        services.append(
                            ServiceInfo(
                                port=port,
                                protocol="tcp",
                                name="mqtt-tls" if tls else "mqtt",
                                state="open",
                                extra={"connack": mq.get("connack"), "auth_required": mq.get("auth_required")},
                            )
                        )
                    break
        if mqtt_info:
            self._add_step(audit, "mqtt", "ok", f"Porta {mqtt_info.get('port')} CONNACK={mqtt_info.get('connack')}", t0)
        else:
            self._add_step(audit, "mqtt", "skipped", "MQTT nao detectado/solicitado", t0)

        # 6) Modbus TCP (leitura opcional)
        t0 = time.perf_counter()
        if 502 in open_ports and opts.get("probe_modbus"):
            try:
                modbus_info = read_modbus_tcp(
                    host,
                    port=502,
                    unit_id=int(opts.get("modbus_unit_id", 1)),
                    function=int(opts.get("modbus_function", 3)),
                    address=int(opts.get("modbus_address", 0)),
                    quantity=int(opts.get("modbus_quantity", 10)),
                    timeout=float(opts.get("timeout", 3.0)),
                )
                protocols.append("modbus")
                self._add_step(audit, "modbus_tcp", "ok", f"FC{modbus_info['function']} valores={modbus_info['values'][:20]}", t0)
            except Exception as exc:
                audit.limitations.append(f"Modbus TCP: {exc}")
                self._add_step(audit, "modbus_tcp", "error", str(exc), t0)
        else:
            self._add_step(audit, "modbus_tcp", "skipped", "Porta 502 fechada ou sonda Modbus nao solicitada", t0)

        # 7) SNMP
        t0 = time.perf_counter()
        do_snmp = bool(opts.get("do_snmp", True))
        communities, v3_creds, community_ref = self._resolve_snmp_credentials(opts)
        if do_snmp:
            client = SnmpClient(
                timeout=float(opts.get("snmp_timeout", self.settings.snmp_timeout)),
                retries=int(opts.get("snmp_retries", self.settings.snmp_retries)),
                settings=self.settings,
            )
            snmp_port = int(opts.get("snmp_port", 161))
            try:
                snmp_probe = client.probe(
                    host,
                    port=snmp_port,
                    communities=communities,
                    v3_credentials=v3_creds,
                    try_v3=bool(v3_creds),
                    community_ref=community_ref,
                )
            except Exception as exc:
                snmp_probe = {"supported": False, "error": str(exc), "attempts": []}
            if snmp_probe.get("supported"):
                protocols.append(f"snmp_v{snmp_probe.get('version', '')}")
                self._add_step(
                    audit,
                    "snmp_probe",
                    "ok",
                    f"SNMP v{snmp_probe.get('version')} respondeu: {snmp_probe.get('sys_descr', '')[:120]}",
                    t0,
                )
                t1 = time.perf_counter()
                try:
                    snmp_collect = client.collect_standard(
                        host,
                        version=str(snmp_probe.get("version", "2c")),
                        community=str(snmp_probe.get("community", "")),
                        port=snmp_port,
                        v3_creds=snmp_probe.get("v3_creds"),
                        max_rows_per_walk=int(opts.get("max_rows_per_walk", 200)),
                    )
                    snmp_values = snmp_collect.get("values") or []
                    audit.errors.extend(snmp_collect.get("errors") or [])
                    audit.limitations.extend(snmp_collect.get("limitations") or [])
                    self._add_step(
                        audit,
                        "snmp_coleta",
                        "ok" if snmp_values else "partial",
                        f"{len(snmp_values)} OIDs coletados; {len(snmp_collect.get('interfaces') or [])} interfaces; "
                        f"{len(snmp_collect.get('sensors') or {})} sensores",
                        t1,
                    )
                except Exception as exc:
                    audit.limitations.append(f"Coleta SNMP padrao falhou: {exc}")
                    self._add_step(audit, "snmp_coleta", "error", str(exc), t1)
            else:
                err = snmp_probe.get("error") or "sem resposta SNMP"
                audit.limitations.append(
                    f"SNMP nao detectado em {host}:{snmp_port} ({err}). "
                    "Se o equipamento usar SNMPv3 ou comunidade diferente, cadastre a credencial."
                )
                self._add_step(audit, "snmp_probe", "not_supported", err, t0)
        else:
            self._add_step(audit, "snmp_probe", "skipped", "Sonda SNMP desativada nas opcoes", t0)

        # 8) Montar e identificar dispositivo
        t0 = time.perf_counter()
        snmp_info: dict[str, Any] = {}
        if snmp_probe.get("supported"):
            snmp_info = {
                "sys_descr": snmp_probe.get("sys_descr", ""),
                "sys_object_id": snmp_probe.get("sys_object_id", ""),
                "sys_name": snmp_probe.get("sys_name", ""),
                "sys_uptime": snmp_probe.get("sys_uptime", ""),
                "manufacturer": snmp_collect.get("manufacturer", ""),
                "model": snmp_collect.get("model", ""),
                "serial_number": snmp_collect.get("serial_number", ""),
                "firmware": snmp_collect.get("firmware", ""),
                "printers": snmp_collect.get("printers", {}),
                "interfaces": snmp_collect.get("interfaces", []),
                "bridge": snmp_collect.get("bridge", {}),
            }
        existing = self.db.get_device_by_ip(host) or self.db.get_device_by_mac(mac)
        if existing:
            mac = existing.mac or mac
            hostname = existing.hostname or hostname
        dev = Device(
            uid=existing.uid if existing else "",
            name=hostname or host,
            hostname=hostname,
            mac=mac,
            ip=host if check["ip"] else "",
            address=target,
            connection_type="remote" if (not check["is_private"] and check["authorized_remote"]) else "lan",
            protocols=sorted(set(protocols)),
            services=services,
            snmp_supported=bool(snmp_probe.get("supported")) if do_snmp else (existing.snmp_supported if existing else None),
            snmp_version=str(snmp_probe.get("version", "")) if snmp_probe.get("supported") else "",
            snmp_community_ref=community_ref,
            sys_descr=snmp_info.get("sys_descr", ""),
            sys_object_id=snmp_info.get("sys_object_id", ""),
            sys_uptime=str(snmp_info.get("sys_uptime", "")),
            sensors=snmp_collect.get("sensors") or {},
            metrics=snmp_collect.get("metrics") or {},
            serial_number=snmp_info.get("serial_number", ""),
            firmware=snmp_info.get("firmware", ""),
            status="online",
            audit_status="partial",
            last_audit=utc_now(),
            extra={
                "http": http_info,
                "ssh": ssh_info,
                "mqtt": mqtt_info,
                "modbus": modbus_info,
                "snmp_probe": {
                    "supported": snmp_probe.get("supported"),
                    "version": snmp_probe.get("version"),
                    "error": snmp_probe.get("error"),
                    "attempts": snmp_probe.get("attempts", []),
                },
                "snmp_interfaces": snmp_collect.get("interfaces") or [],
                "snmp_storages": snmp_collect.get("storages") or [],
                "snmp_entities": snmp_collect.get("entities") or [],
                "printers": snmp_collect.get("printers") or {},
                "bridge": snmp_collect.get("bridge") or {},
                "lldp": snmp_collect.get("lldp") or {},
                "scalars": snmp_collect.get("scalars") or {},
            },
        )
        if existing:
            dev.evidence = list(existing.evidence or [])
            dev.first_seen = existing.first_seen
        identify_device(
            dev,
            http_info=http_info or None,
            snmp_info=snmp_info or None,
            bt_info=None,
            usb_info=None,
            wifi_info=None,
            serial_info=None,
        )
        # match MIB
        mib_matches = self.mib_repo.match_device(
            manufacturer=dev.manufacturer,
            model=dev.model,
            sys_object_id=dev.sys_object_id,
            sys_descr=dev.sys_descr,
        )
        dev.mib_matched = mib_matches.get("mibs") or []
        dev.oids_queried = sorted({v.oid for v in snmp_values})
        self._add_step(
            audit,
            "identificacao",
            "ok" if dev.identification_level != "unknown" else "partial",
            f"{dev.manufacturer or 'desconhecido'} {dev.model or ''} ({dev.identification_level}, {dev.confidence}%)",
            t0,
        )

        # 9) Persistir
        t0 = time.perf_counter()
        uid = self.db.upsert_device(dev)
        dev.uid = uid
        if services:
            self.db.replace_services(uid, services)
        if snmp_values:
            self.db.replace_snmp_data(uid, snmp_values)
        audit.device_uid = uid
        if dev.identification_level == "identified" and not audit.errors and not audit.limitations:
            dev.audit_status = "complete"
        elif dev.identification_level != "unknown" or snmp_values or services:
            dev.audit_status = "partial"
        else:
            dev.audit_status = "error"
        dev.last_audit = utc_now()
        self.db.upsert_device(dev)
        self._add_step(audit, "persistencia", "ok", f"Dispositivo salvo no inventario: {uid}", t0)

        # 10) Relatorio
        t0 = time.perf_counter()
        audit.status = "complete" if dev.audit_status == "complete" else ("partial" if dev.audit_status == "partial" else "error")
        audit.summary = (
            f"{dev.name}: {dev.manufacturer or 'fabricante desconhecido'} {dev.model or ''} | "
            f"identificacao={dev.identification_level} ({dev.confidence}%) | "
            f"SNMP={'sim v' + dev.snmp_version if dev.snmp_supported else 'nao/nao verificado'} | "
            f"servicos={len(services)} | OIDs={len(snmp_values)}"
        )
        try:
            report = generate_device_report(
                dev,
                audit,
                snmp_values,
                services,
                mib_matches=mib_matches,
                output_dir=self.reports_dir,
            )
            audit.report_path = report["markdown_path"]
            self._add_step(audit, "relatorio", "ok", report["filename_md"], t0)
        except Exception as exc:
            audit.errors.append(f"Falha ao gerar relatorio: {exc}")
            self._add_step(audit, "relatorio", "error", str(exc), t0)

        # 11) Monitoramento opcional
        if opts.get("monitor"):
            interval = int(opts.get("monitor_interval", self.settings.monitoring_interval_default))
            self.db.upsert_monitoring(uid, interval_seconds=interval, enabled=True)

        audit.finished_at = utc_now()
        self.db.update_audit(audit_id, audit)
        return audit

    def audit_device(self, uid: str, options: dict[str, Any] | None = None) -> AuditResult:
        device = self.db.get_device(uid)
        if device is None:
            audit = AuditResult(device_uid=uid, target="", status="error", errors=[f"Dispositivo nao encontrado: {uid}"])
            audit.finished_at = utc_now()
            return audit
        opts = dict(options or {})
        target = device.ip or device.address or device.name
        if device.connection_type in ("usb", "serial", "ble", "bluetooth") and not device.ip:
            # Auditoria local sem rede: reidentifica com dados existentes e gera relatorio
            audit = AuditResult(device_uid=uid, target=target, started_at=utc_now(), status="partial")
            audit_id = self.db.add_audit(audit)
            audit.id = audit_id
            t0 = time.perf_counter()
            identify_device(
                device,
                usb_info=device.extra if device.connection_type == "usb" else None,
                bt_info=device.extra if device.connection_type in ("ble", "bluetooth") else None,
                serial_info=device.extra if device.connection_type == "serial" else None,
            )
            mib_matches = self.mib_repo.match_device(
                manufacturer=device.manufacturer,
                model=device.model,
                sys_object_id=device.sys_object_id,
                sys_descr=device.sys_descr,
            )
            device.mib_matched = mib_matches.get("mibs") or []
            device.audit_status = "partial"
            device.last_audit = utc_now()
            self.db.upsert_device(device)
            self._add_step(
                audit,
                "auditoria_local",
                "partial",
                f"Dispositivo {device.connection_type} sem IP; identificacao local atualizada",
                t0,
            )
            audit.limitations.append(
                "Equipamento sem endereco IP: consultas SNMP/HTTP nao se aplicam; "
                "auditoria limitada aos descritores locais (USB/Serial/Bluetooth)."
            )
            audit.summary = f"{device.name}: {device.manufacturer or 'desconhecido'} {device.model or ''} ({device.identification_level})"
            report = generate_device_report(
                device,
                audit,
                self.db.list_snmp_data(uid),
                self.db.list_services(uid),
                mib_matches=mib_matches,
                output_dir=self.reports_dir,
            )
            audit.report_path = report["markdown_path"]
            audit.finished_at = utc_now()
            self.db.update_audit(audit_id, audit)
            return audit
        opts.setdefault("monitor", False)
        result = self.audit_target(target, opts)
        return result

    def audit_network(self, cidr: str, options: dict[str, Any] | None = None) -> dict[str, Any]:
        opts = dict(options or {})
        scan = validate_scan_range(cidr, settings=self.settings)
        if not scan["allowed"]:
            return {"ok": False, "error": scan["reason"], "discovery": None, "audits": []}
        disc_ctx = {
            "cidr": cidr,
            "do_snmp": opts.get("do_snmp", True),
            "communities": opts.get("communities"),
            "v3_credentials": opts.get("v3_credentials"),
            "timeout": opts.get("timeout", 0.25),
            "snmp_timeout": opts.get("snmp_timeout", 1.0),
            "scan_mdns": opts.get("scan_mdns", True),
            "scan_ssdp": opts.get("scan_ssdp", True),
        }
        discovery = self.discover("lan", disc_ctx)
        audits: list[AuditResult] = []
        for dev in discovery.items:
            target = dev.ip or dev.address
            if not target:
                continue
            audit_opts = {
                "do_snmp": opts.get("do_snmp", True),
                "communities": opts.get("communities"),
                "v3_credentials": opts.get("v3_credentials"),
                "snmp_timeout": opts.get("snmp_timeout", 1.5),
                "probe_modbus": opts.get("probe_modbus", False),
                "monitor": opts.get("monitor", False),
                "monitor_interval": opts.get("monitor_interval", self.settings.monitoring_interval_default),
            }
            audits.append(self.audit_target(target, audit_opts))
        return {
            "ok": True,
            "cidr": cidr,
            "discovery": discovery.to_dict(),
            "audits": [a.to_dict() for a in audits],
        }

    def generate_report(self, uid: str | None = None) -> dict[str, Any]:
        if not uid:
            return generate_general_report(self.db, output_dir=self.reports_dir)
        device = self.db.get_device(uid)
        if device is None:
            return {"error": f"Dispositivo nao encontrado: {uid}"}
        audits = self.db.list_audits(limit=1, device_uid=uid)
        audit = audits[0] if audits else None
        mib_matches = self.mib_repo.match_device(
            manufacturer=device.manufacturer,
            model=device.model,
            sys_object_id=device.sys_object_id,
            sys_descr=device.sys_descr,
        )
        return generate_device_report(
            device,
            audit,
            self.db.list_snmp_data(uid),
            self.db.list_services(uid),
            mib_matches=mib_matches,
            output_dir=self.reports_dir,
        )

    def status(self) -> dict[str, Any]:
        return {
            "stats": self.db.get_stats(),
            "settings": self.settings.to_dict(mask_secrets=True),
            "legacy": legacy_status(),
            "mib": self.mib_repo.stats(),
            "discovery_adapters": self.registry.list_discovery(),
            "protocol_adapters": self.registry.list_protocols(),
        }
