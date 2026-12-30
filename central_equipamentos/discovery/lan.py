"""Descoberta em rede local (LAN): ARP, portas TCP, mDNS, SSDP/UPnP e SNMP."""

from __future__ import annotations

import concurrent.futures
import socket
import struct
import urllib.request
import xml.etree.ElementTree as ET
from typing import Any

from ..config import get_settings
from ..identification import identify_device
from ..models import Device, DiscoveryResult, ServiceInfo, utc_now
from ..security import validate_scan_range, validate_target
from ..snmp_client import SnmpClient
from .base import AdapterMetadata, DiscoveryAdapter
from .http_probe import probe_http
from .legacy import load_network_agent

COMMON_PORTS: dict[int, str] = {
    21: "ftp",
    22: "ssh",
    23: "telnet",
    25: "smtp",
    53: "dns",
    80: "http",
    81: "http-alt",
    135: "msrpc",
    139: "netbios-ssn",
    443: "https",
    445: "smb",
    502: "modbus",
    515: "printer-lpd",
    548: "afp",
    554: "rtsp",
    631: "ipp",
    1883: "mqtt",
    3389: "rdp",
    5000: "http-alt/upnp",
    5357: "wsd",
    8000: "http-alt",
    8080: "http-proxy",
    8291: "mikrotik-winbox",
    8443: "https-alt",
    8883: "mqtt-tls",
    9100: "printer-raw",
    9101: "printer-raw",
    9102: "printer-raw",
}

HTTP_PORTS = {80, 81, 443, 631, 5000, 8000, 8080, 8443}


# ----------------------------------------------------------------------
# Portas TCP
# ----------------------------------------------------------------------
def scan_tcp_ports(
    host: str,
    ports: dict[int, str] | list[int] | None = None,
    timeout: float = 0.25,
    max_workers: int = 8,
) -> list[ServiceInfo]:
    port_map = ports if isinstance(ports, dict) else COMMON_PORTS
    port_list = list(port_map.keys()) if isinstance(port_map, dict) else list(port_map or [])
    services: list[ServiceInfo] = []

    def check(port: int) -> ServiceInfo | None:
        try:
            with socket.create_connection((host, int(port)), timeout=timeout):
                name = port_map.get(port, "") if isinstance(port_map, dict) else f"tcp-{port}"
                return ServiceInfo(port=int(port), protocol="tcp", name=name, state="open")
        except Exception:
            return None

    workers = max(1, min(int(max_workers), len(port_list) or 1))
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        for svc in pool.map(check, port_list):
            if svc is not None:
                services.append(svc)
    services.sort(key=lambda s: s.port)
    return services


# ----------------------------------------------------------------------
# mDNS (DNS minimo)
# ----------------------------------------------------------------------
def _encode_dns_name(name: str) -> bytes:
    out = bytearray()
    for label in name.strip(".").split("."):
        if not label:
            continue
        raw = label.encode("utf-8")
        out.append(len(raw))
        out.extend(raw)
    out.append(0)
    return bytes(out)


def build_mdns_query(service: str = "_services._dns-sd._udp.local", qtype: int = 12) -> bytes:
    header = struct.pack("!HHHHHH", 0, 0, 1, 0, 0, 0)
    question = _encode_dns_name(service) + struct.pack("!HH", qtype, 1)
    return header + question


def parse_dns_name(data: bytes, offset: int, depth: int = 0) -> tuple[str, int]:
    if depth > 10:
        return "", offset
    labels: list[str] = []
    pos = offset
    while pos < len(data):
        length = data[pos]
        if length == 0:
            pos += 1
            break
        if (length & 0xC0) == 0xC0:
            if pos + 1 >= len(data):
                break
            pointer = ((length & 0x3F) << 8) | data[pos + 1]
            name, _ = parse_dns_name(data, pointer, depth + 1)
            if name:
                labels.append(name)
            pos += 2
            return ".".join(labels), pos
        pos += 1
        labels.append(data[pos : pos + length].decode("utf-8", errors="replace"))
        pos += length
    return ".".join(labels), pos


def parse_mdns_response(data: bytes) -> list[dict[str, Any]]:
    if len(data) < 12:
        return []
    _, _, qdcount, ancount, nscount, arcount = struct.unpack("!HHHHHH", data[:12])
    pos = 12
    for _ in range(qdcount):
        _, pos = parse_dns_name(data, pos)
        pos += 4
    records: list[dict[str, Any]] = []
    for _ in range(ancount + nscount + arcount):
        if pos >= len(data):
            break
        name, pos = parse_dns_name(data, pos)
        if pos + 10 > len(data):
            break
        rtype, rclass, ttl, rdlength = struct.unpack("!HHIH", data[pos : pos + 10])
        pos += 10
        rdata_start = pos
        rdata = data[pos : pos + rdlength]
        pos += rdlength
        rec: dict[str, Any] = {"name": name, "type": rtype, "ttl": ttl}
        if rtype == 12:  # PTR
            target, _ = parse_dns_name(data, rdata_start)
            rec["value"] = target
        elif rtype == 1 and len(rdata) == 4:  # A
            rec["value"] = ".".join(str(b) for b in rdata)
        elif rtype == 28 and len(rdata) == 16:  # AAAA
            rec["value"] = socket.inet_ntop(socket.AF_INET6, rdata)
        elif rtype == 33 and len(rdata) >= 6:  # SRV
            priority, weight, port = struct.unpack("!HHH", rdata[:6])
            target, _ = parse_dns_name(data, rdata_start + 6)
            rec["srv"] = {"priority": priority, "weight": weight, "port": port, "target": target}
        elif rtype == 16:  # TXT
            txt: dict[str, str] = {}
            idx = 0
            while idx < len(rdata):
                ln = rdata[idx]
                idx += 1
                item = rdata[idx : idx + ln].decode("utf-8", errors="replace")
                idx += ln
                if "=" in item:
                    k, v = item.split("=", 1)
                    txt[k] = v
                elif item:
                    txt[item] = ""
            rec["txt"] = txt
        else:
            rec["value"] = rdata.hex()
        records.append(rec)
    return records


def mdns_discover(timeout: float = 1.5) -> tuple[dict[str, dict[str, Any]], str]:
    """Envia consultas mDNS e agrupa respostas por IP."""
    found: dict[str, dict[str, Any]] = {}
    error = ""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    try:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.settimeout(0.25)
        sock.bind(("", 0))
        queries = [
            build_mdns_query("_services._dns-sd._udp.local", 12),
            build_mdns_query("_ipp._tcp.local", 12),
            build_mdns_query("_http._tcp.local", 12),
            build_mdns_query("_ssh._tcp.local", 12),
            build_mdns_query("_workstation._tcp.local", 12),
        ]
        for q in queries:
            try:
                sock.sendto(q, ("224.0.0.251", 5353))
            except Exception:
                pass
        import time

        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                data, addr = sock.recvfrom(4096)
            except socket.timeout:
                continue
            except Exception as exc:
                error = str(exc)
                break
            ip = addr[0]
            entry = found.setdefault(ip, {"ip": ip, "services": [], "name": "", "hostname": "", "txt": {}})
            for rec in parse_mdns_response(data):
                if rec["type"] == 12 and rec.get("value"):
                    svc = str(rec["value"])
                    if svc not in entry["services"]:
                        entry["services"].append(svc)
                elif rec["type"] == 1 and rec.get("value"):
                    entry["ip"] = rec["value"]
                elif rec["type"] == 33 and rec.get("srv"):
                    entry["hostname"] = rec["srv"].get("target", "")
                elif rec["type"] == 16 and rec.get("txt"):
                    entry["txt"].update(rec["txt"])
                if rec["name"] and not entry["name"]:
                    entry["name"] = rec["name"].split(".")[0]
    except Exception as exc:
        error = str(exc)
    finally:
        sock.close()
    return found, error


# ----------------------------------------------------------------------
# SSDP / UPnP
# ----------------------------------------------------------------------
def build_ssdp_msearch(st: str = "ssdp:all", mx: int = 2) -> bytes:
    msg = (
        "M-SEARCH * HTTP/1.1\r\n"
        "HOST: 239.255.255.250:1900\r\n"
        'MAN: "ssdp:discover"\r\n'
        f"MX: {int(mx)}\r\n"
        f"ST: {st}\r\n"
        "\r\n"
    )
    return msg.encode("ascii", errors="ignore")


def parse_ssdp_response(data: bytes) -> dict[str, Any]:
    text = data.decode("utf-8", errors="replace")
    out: dict[str, Any] = {}
    for line in text.splitlines()[1:]:
        if ":" not in line:
            continue
        k, v = line.split(":", 1)
        key = k.strip().lower()
        if key in ("server", "st", "usn", "location", "cache-control"):
            out[key.replace("-", "_")] = v.strip()
    return out


def fetch_upnp_description(location: str, timeout: float = 2.0) -> dict[str, Any]:
    info: dict[str, Any] = {}
    if not location.lower().startswith(("http://", "https://")):
        return info
    try:
        req = urllib.request.Request(location, headers={"User-Agent": "CentralEquipamentos/1.0"})
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read(100000)
        root = ET.fromstring(raw)
        wanted = {
            "manufacturer": "manufacturer",
            "modelname": "model_name",
            "modelnumber": "model_number",
            "friendlyname": "friendly_name",
            "devicetype": "device_type",
            "serialnumber": "serial_number",
        }
        for elem in root.iter():
            tag = elem.tag.split("}")[-1].lower()
            if tag in wanted and not info.get(wanted[tag]):
                info[wanted[tag]] = (elem.text or "").strip()
    except Exception:
        pass
    return info


def ssdp_discover(timeout: float = 2.0) -> tuple[dict[str, dict[str, Any]], str]:
    found: dict[str, dict[str, Any]] = {}
    error = ""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    try:
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.settimeout(0.25)
        sock.bind(("", 0))
        msg = build_ssdp_msearch()
        for _ in range(2):
            try:
                sock.sendto(msg, ("239.255.255.250", 1900))
            except Exception:
                pass
        import time

        deadline = time.time() + timeout
        while time.time() < deadline:
            try:
                data, addr = sock.recvfrom(4096)
            except socket.timeout:
                continue
            except Exception as exc:
                error = str(exc)
                break
            ip = addr[0]
            parsed = parse_ssdp_response(data)
            entry = found.setdefault(ip, {"ip": ip})
            for k, v in parsed.items():
                if k not in entry:
                    entry[k] = v
            loc = parsed.get("location", "")
            if loc and "upnp" not in entry:
                entry["upnp"] = fetch_upnp_description(loc)
                for k, v in entry["upnp"].items():
                    if v and not entry.get(k):
                        entry[k] = v
    except Exception as exc:
        error = str(exc)
    finally:
        sock.close()
    return found, error


# ----------------------------------------------------------------------
# Adaptador LAN
# ----------------------------------------------------------------------
class LanDiscoveryAdapter(DiscoveryAdapter):
    metadata = AdapterMetadata(
        id="lan",
        name="Rede local (LAN)",
        description="Descoberta por ARP, portas TCP, DNS reverso, NetBIOS, mDNS, SSDP/UPnP e sonda SNMP.",
        category="discovery",
        library="stdlib + network-local-agent.py",
        dependencies=["socket", "subprocess", "network-local-agent.py"],
        compatible_interfaces=["ethernet", "wifi", "loopback"],
        supports_discovery=True,
        supports_read=True,
        supports_write=False,
        auth_modes=["none", "snmp_v1", "snmp_v2c", "snmp_v3"],
        permissions="somente leitura; varredura restrita a redes privadas autorizadas (/24)",
        limitations=[
            "LLDP/CDP passivo requer Scapy/Npcap ou consulta SNMP ao switch",
            "SNMP testa apenas comunidades fornecidas (padrao 'public') e credenciais v3 cadastradas",
            "Varredura limitada a redes privadas de ate /24",
        ],
    )

    def is_available(self) -> tuple[bool, str]:
        return True, "stdlib disponivel" + (" + network-local-agent.py" if load_network_agent() else "")

    def discover(self, context: dict[str, Any] | None = None) -> DiscoveryResult:
        ctx = context or {}
        cfg = get_settings()
        result = DiscoveryResult(adapter_id="lan", started_at=utc_now())
        legacy = load_network_agent()
        targets: list[str] = []
        cidr = str(ctx.get("cidr") or "").strip()
        raw_targets = ctx.get("targets") or []

        if raw_targets:
            for t in raw_targets:
                check = validate_target(str(t), settings=cfg, db=ctx.get("db"))
                if check["allowed"]:
                    targets.append(check["ip"] or check["host"])
                else:
                    result.errors.append(f"Alvo bloqueado {t}: {check['reason']}")
        elif cidr:
            scan = validate_scan_range(cidr, settings=cfg)
            if not scan["allowed"]:
                result.errors.append(scan["reason"])
                result.finished_at = utc_now()
                return result
            targets = scan["hosts"]
            if scan.get("truncated"):
                result.limitations.append("Faixa truncada para respeitar max_scan_hosts")
        else:
            # Detecta rede local automaticamente
            detected_cidr = ""
            if legacy is not None:
                try:
                    info = legacy.get_network_info()
                    detected_cidr = str(info.get("cidr") or "")
                except Exception:
                    pass
            if detected_cidr:
                scan = validate_scan_range(detected_cidr, settings=cfg)
                if scan["allowed"]:
                    targets = scan["hosts"]
                    cidr = detected_cidr
                else:
                    result.errors.append(scan["reason"])
            if not targets:
                targets = ["127.0.0.1"]
                cidr = "127.0.0.1/32"
                result.limitations.append("Nenhuma rede privada detectada; usando loopback 127.0.0.1")

        if not targets:
            result.finished_at = utc_now()
            return result

        # ARP
        arp: dict[str, str] = {}
        if legacy is not None:
            try:
                arp = legacy.get_arp_table() or {}
            except Exception as exc:
                result.limitations.append(f"Falha ao ler tabela ARP: {exc}")

        # mDNS e SSDP (uma vez)
        mdns_map: dict[str, dict[str, Any]] = {}
        ssdp_map: dict[str, dict[str, Any]] = {}
        if ctx.get("scan_mdns", True):
            try:
                mdns_map, err = mdns_discover(timeout=float(ctx.get("mdns_timeout", 1.5)))
                if err:
                    result.limitations.append(f"mDNS: {err}")
            except Exception as exc:
                result.limitations.append(f"mDNS indisponivel: {exc}")
        if ctx.get("scan_ssdp", True):
            try:
                ssdp_map, err = ssdp_discover(timeout=float(ctx.get("ssdp_timeout", 2.0)))
                if err:
                    result.limitations.append(f"SSDP: {err}")
            except Exception as exc:
                result.limitations.append(f"SSDP indisponivel: {exc}")

        ports = ctx.get("ports") or COMMON_PORTS
        port_timeout = float(ctx.get("timeout", 0.25))
        do_snmp = bool(ctx.get("do_snmp", True))
        communities = ctx.get("communities") or ["public"]
        v3_creds = ctx.get("v3_credentials") or []
        do_ping = bool(ctx.get("do_ping", False))
        max_workers = max(1, min(int(ctx.get("max_workers", 12)), int(cfg.max_concurrency) * 2))

        snmp_client = SnmpClient(
            timeout=float(ctx.get("snmp_timeout", 1.0)),
            retries=0,
            rate_limit_per_sec=cfg.snmp_rate_limit_per_sec,
            settings=cfg,
        )

        def probe_host(ip: str) -> Device | None:
            mac = arp.get(ip, "")
            services = scan_tcp_ports(ip, ports=ports, timeout=port_timeout)
            online = bool(services) or bool(mac)
            if not online and do_ping and legacy is not None:
                try:
                    online = bool(legacy.ping_host(ip))
                except Exception:
                    online = False
            if not online:
                return None

            hostname = ""
            if legacy is not None:
                try:
                    hostname = legacy.reverse_dns(ip) or ""
                except Exception:
                    hostname = ""
                if not hostname:
                    try:
                        hostname = legacy.netbios_name(ip) or ""
                    except Exception:
                        hostname = ""
            if not hostname:
                try:
                    hostname = socket.gethostbyaddr(ip)[0]
                except Exception:
                    hostname = ""

            mdns_info = mdns_map.get(ip)
            ssdp_info = ssdp_map.get(ip)
            if mdns_info and not hostname and mdns_info.get("hostname"):
                hostname = mdns_info["hostname"]
            if not mac and mdns_info and mdns_info.get("ip") == ip:
                mac = ""

            http_info: dict[str, Any] = {}
            open_ports = {s.port for s in services}
            for hp in sorted(open_ports & HTTP_PORTS):
                scheme = "https" if hp in (443, 8443) else "http"
                info = probe_http(ip, port=hp, scheme=scheme, timeout=min(3.0, cfg.http_timeout))
                if not info.get("error") and (info.get("status_code") or info.get("server") or info.get("title")):
                    http_info = info
                    http_info["port"] = hp
                    break

            snmp_info: dict[str, Any] = {}
            snmp_probe: dict[str, Any] = {}
            if do_snmp:
                try:
                    snmp_probe = snmp_client.probe(
                        ip,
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
                except Exception:
                    snmp_probe = {}

            protocols: list[str] = []
            if 22 in open_ports:
                protocols.append("ssh")
            if 23 in open_ports:
                protocols.append("telnet")
            if 80 in open_ports or 8080 in open_ports or 8000 in open_ports:
                protocols.append("http")
            if 443 in open_ports or 8443 in open_ports:
                protocols.append("https")
            if 445 in open_ports:
                protocols.append("smb")
            if 1883 in open_ports:
                protocols.append("mqtt")
            if 8883 in open_ports:
                protocols.append("mqtt-tls")
            if 502 in open_ports:
                protocols.append("modbus")
            if open_ports & {515, 631, 9100, 9101, 9102}:
                protocols.append("printer")
            if snmp_probe.get("supported"):
                protocols.append(f"snmp_v{snmp_probe.get('version', '')}")

            dev = Device(
                name=hostname or (mdns_info or {}).get("name") or (ssdp_info or {}).get("friendly_name") or ip,
                hostname=hostname,
                mac=mac,
                ip=ip,
                address=ip,
                connection_type="lan",
                protocols=protocols,
                services=services,
                snmp_supported=bool(snmp_probe.get("supported")) if snmp_probe else None,
                snmp_version=str(snmp_probe.get("version", "")) if snmp_probe.get("supported") else "",
                snmp_community_ref=str(snmp_probe.get("community_ref", "")) if snmp_probe.get("supported") else "",
                sys_descr=snmp_info.get("sys_descr", ""),
                sys_object_id=snmp_info.get("sys_object_id", ""),
                sys_uptime=str(snmp_info.get("sys_uptime", "")),
                status="online",
                extra={
                    "arp": bool(mac),
                    "http": http_info,
                    "mdns": mdns_info or {},
                    "ssdp": ssdp_info or {},
                    "snmp_probe": {
                        "supported": snmp_probe.get("supported"),
                        "version": snmp_probe.get("version"),
                        "error": snmp_probe.get("error"),
                        "attempts": snmp_probe.get("attempts", []),
                    },
                },
            )
            if snmp_info.get("sys_name") and not dev.hostname:
                dev.hostname = str(snmp_info["sys_name"])
            identify_device(
                dev,
                http_info=http_info or None,
                snmp_info=snmp_info or None,
                mdns_info=mdns_info,
                ssdp_info=ssdp_info,
            )
            return dev

        items: list[Device] = []
        try:
            with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as pool:
                futures = {pool.submit(probe_host, ip): ip for ip in targets}
                for fut in concurrent.futures.as_completed(futures):
                    ip = futures[fut]
                    try:
                        dev = fut.result()
                        if dev is not None:
                            items.append(dev)
                    except Exception as exc:
                        result.limitations.append(f"Host {ip}: {exc}")
        except Exception as exc:
            result.errors.append(f"Falha na varredura LAN: {exc}")

        # Deduplicacao por MAC (nao aleatorio) ou IP
        dedup: dict[str, Device] = {}
        from ..oui import is_random_mac, normalize_mac

        for dev in items:
            norm_mac = normalize_mac(dev.mac)
            key = f"mac:{norm_mac}" if norm_mac and not is_random_mac(norm_mac) else f"ip:{dev.ip}"
            if key in dedup:
                existing = dedup[key]
                existing.services = sorted(
                    {**{s.port: s for s in existing.services}, **{s.port: s for s in dev.services}}.values(),
                    key=lambda s: s.port,
                )
                existing.protocols = sorted({*existing.protocols, *dev.protocols})
                if not existing.mac and dev.mac:
                    existing.mac = dev.mac
            else:
                dedup[key] = dev

        result.items = list(dedup.values())
        result.stats = {
            "cidr": cidr,
            "hosts_scanned": len(targets),
            "online": len(result.items),
            "with_snmp": sum(1 for d in result.items if d.snmp_supported),
            "mdns_entries": len(mdns_map),
            "ssdp_entries": len(ssdp_map),
        }
        result.finished_at = utc_now()
        return result
