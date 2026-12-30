"""Motor de identificacao inteligente multi-fonte.

Combina OUI/MAC, serial (regras de series de impressoras), SNMP (sysDescr,
sysObjectID/PEN, ENTITY-MIB, Printer-MIB), HTTP/HTTPS, mDNS, SSDP/UPnP,
Bluetooth/BLE, USB (VID/PID/descritores), portas seriais e Wi-Fi. Cada
conclusao carrega evidencias e nivel de confiabilidade; nunca declara
identificacao definitiva com base em um unico indicio fraco.
"""

from __future__ import annotations

import re
from typing import Any

from .mib_catalog import manufacturer_from_oid, manufacturer_from_pen
from .models import Device
from .oui import is_random_mac, lookup_vendor, normalize_mac

# Regras de series de impressoras informadas pelo usuario (case-insensitive).
SERIAL_RULES: list[dict[str, Any]] = [
    {
        "name": "zebra_zt411",
        "pattern": re.compile(r"^99[A-Z0-9]{10}$"),
        "manufacturer": "Zebra Technologies",
        "model": "ZT411",
        "family": "Zebra ZT411",
        "device_type": "printer",
        "weight": 45,
        "description": "Serie 99 + 12 caracteres -> Zebra ZT411",
    },
    {
        "name": "xerox_serie_y",
        "pattern": re.compile(r"^Y[A-Z0-9]{8}$"),
        "manufacturer": "Xerox",
        "model": "Serie Y (Xerox)",
        "family": "Xerox",
        "device_type": "printer",
        "weight": 40,
        "description": "Serie Y + 9 caracteres -> Xerox",
    },
    {
        "name": "lexmark_xm3350",
        "pattern": re.compile(r"^7020[A-Z0-9]{9}$"),
        "manufacturer": "Lexmark",
        "model": "XM3350",
        "family": "Lexmark XM3350",
        "device_type": "printer",
        "weight": 45,
        "description": "Serie 7020 + 13 caracteres -> Lexmark XM3350",
    },
    {
        "name": "lexmark_m3350",
        "pattern": re.compile(r"^4620[A-Z0-9]{9}$"),
        "manufacturer": "Lexmark",
        "model": "M3350",
        "family": "Lexmark M3350",
        "device_type": "printer",
        "weight": 45,
        "description": "Serie 4620 + 13 caracteres -> Lexmark M3350",
    },
    {
        "name": "zebra_zq630",
        "pattern": re.compile(r"^(XX|XZ)[A-Z0-9]{12}$"),
        "manufacturer": "Zebra Technologies",
        "model": "ZQ630",
        "family": "Zebra ZQ630",
        "device_type": "printer",
        "weight": 45,
        "description": "Serie XX/XZ + 14 caracteres -> Zebra ZQ630",
    },
]

# Fabricantes reconhecidos em textos (sysDescr, HTTP, UPnP, mDNS...).
VENDOR_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    ("Zebra Technologies", ("zebra", "zt411", "zq630", "link-os", "zpl")),
    ("Lexmark", ("lexmark", "xm3350", "m3350")),
    ("Xerox", ("xerox", "centreware", "workcentre", "versalink", "altalink")),
    ("HP", ("hewlett-packard", "hp laserjet", "hp officejet", "hp deskjet", "hp inc", "procurve", "aruba")),
    ("Aruba/HPE", ("aruba", "arubaos", "instant on")),
    ("Cisco", ("cisco", "ios xe", "ios xr", "catalyst", "nexus")),
    ("MikroTik", ("mikrotik", "routeros", "routerboard")),
    ("Ubiquiti", ("ubiquiti", "unifi", "airmax", "edgeswitch")),
    ("TP-Link", ("tp-link", "tplink", "omada", "archer")),
    ("D-Link", ("d-link", "dlink", "dgs-", "dir-")),
    ("Netgear", ("netgear", "prosafe")),
    ("Zyxel", ("zyxel", "zywall")),
    ("Huawei", ("huawei", "vrp")),
    ("Juniper", ("juniper", "junos")),
    ("Fortinet", ("fortinet", "fortigate", "fortios")),
    ("Dell", ("dell", "idrac", "powerconnect", "optiplex", "poweredge")),
    ("Brother", ("brother",)),
    ("Canon", ("canon", "imagerunner", "imageclass")),
    ("Epson", ("epson", "seiko epson")),
    ("Ricoh", ("ricoh", "lanier", "savin")),
    ("Kyocera", ("kyocera", "ecosys")),
    ("Samsung", ("samsung",)),
    ("Sharp", ("sharp",)),
    ("OKI", ("oki data", "oki electric")),
    ("Intelbras", ("intelbras",)),
    ("VMware", ("vmware", "esxi")),
    ("Microsoft", ("microsoft", "windows", "iis", "hyper-v")),
    ("Apple", ("apple", "mac os", "macos", "airport", "bonjour")),
    ("Linux", ("linux", "ubuntu", "debian", "raspbian", "openwrt", "embedded linux")),
    ("Espressif", ("espressif", "esp32", "esp8266")),
    ("Raspberry Pi", ("raspberry pi",)),
    ("Synology", ("synology", "diskstation")),
    ("QNAP", ("qnap",)),
    ("Hikvision", ("hikvision",)),
    ("Dahua", ("dahua",)),
]

# Bluetooth SIG Company Identifiers comuns.
BT_COMPANY_IDS: dict[int, str] = {
    0x0006: "Microsoft",
    0x000F: "Broadcom",
    0x001D: "Qualcomm",
    0x004C: "Apple",
    0x0059: "Nordic Semiconductor",
    0x0075: "Samsung",
    0x00E0: "Google",
    0x0087: "Garmin",
    0x0157: "Xiaomi",
    0x000A: "Cambridge Silicon Radio",
    0x0001: "Ericsson",
    0x0002: "Intel",
    0x0078: "Nike",
    0x004F: "Realtek",
}

# USB VID conhecidos (fabricantes de adaptadores/equipamentos).
USB_VID_VENDORS: dict[str, str] = {
    "0403": "FTDI",
    "1A86": "WCH (CH340/CH341)",
    "10C4": "Silicon Labs (CP210x)",
    "067B": "Prolific",
    "2341": "Arduino",
    "303A": "Espressif",
    "0A5F": "Zebra Technologies",
    "04B8": "Epson",
    "04A9": "Canon",
    "03F0": "HP",
    "413C": "Dell",
    "046D": "Logitech",
    "0781": "SanDisk",
    "0951": "Kingston",
    "8087": "Intel",
    "0BDA": "Realtek",
    "04E8": "Samsung",
    "18D1": "Google",
    "05AC": "Apple",
    "0483": "STMicroelectronics",
    "1B1C": "Corsair",
    "0461": "Primax",
    "04F2": "Chicony",
}

# Servicos mDNS/SSDP que indicam tipo de equipamento.
MDNS_SERVICE_HINTS: dict[str, str] = {
    "_ipp._tcp.local": "printer",
    "_ipps._tcp.local": "printer",
    "_printer._tcp.local": "printer",
    "_pdl-datastream._tcp.local": "printer",
    "_http._tcp.local": "web_device",
    "_https._tcp.local": "web_device",
    "_ssh._tcp.local": "server",
    "_sftp-ssh._tcp.local": "server",
    "_smb._tcp.local": "server",
    "_workstation._tcp.local": "workstation",
    "_airplay._tcp.local": "media_device",
    "_raop._tcp.local": "media_device",
    "_googlecast._tcp.local": "media_device",
    "_spotify-connect._tcp.local": "media_device",
    "_scanner._tcp.local": "scanner",
    "_uscan._tcp.local": "scanner",
    "_axis-video._tcp.local": "camera",
    "_rtsp._tcp.local": "camera",
    "_homekit._tcp.local": "iot_device",
    "_hap._tcp.local": "iot_device",
    "_esphomelib._tcp.local": "iot_device",
    "_mqtt._tcp.local": "iot_device",
}

PRINTER_PORTS = {515, 631, 9100, 9101, 9102}
ROUTER_SWITCH_PORTS = {22, 23, 80, 443, 161, 8291}


def identify_from_serial(serial: str) -> dict[str, Any] | None:
    """Aplica regras de series de impressoras ao numero de serie."""
    if not serial:
        return None
    norm = str(serial).strip().upper()
    if not norm:
        return None
    for rule in SERIAL_RULES:
        if rule["pattern"].match(norm):
            return {
                "rule": rule["name"],
                "manufacturer": rule["manufacturer"],
                "model": rule["model"],
                "family": rule["family"],
                "device_type": rule["device_type"],
                "weight": rule["weight"],
                "description": rule["description"],
            }
    return None


def detect_vendor_from_text(text: str) -> str:
    low = (text or "").lower()
    if not low:
        return ""
    for vendor, keywords in VENDOR_KEYWORDS:
        for kw in keywords:
            if kw in low:
                return vendor
    return ""


def detect_model_from_text(text: str, vendor: str = "") -> str:
    if not text:
        return ""
    patterns = [
        r"\b(ZT411|ZQ630|ZT410|ZT420|ZD420|ZD620|GK420|GX430)\b",
        r"\b(XM3350|M3350|MX622|CX622|MS822|CS820)\b",
        r"\b(LaserJet\s+[A-Z0-9\- ]{2,20})\b",
        r"\b(WorkCentre\s+[A-Z0-9\- ]{2,20})\b",
        r"\b(VersaLink\s+[A-Z0-9\- ]{2,20})\b",
        r"\b(ECOSYS\s+[A-Z0-9\- ]{2,20})\b",
        r"\b(RouterOS\s+[0-9.]+)\b",
        r"\b(Catalyst\s+[A-Z0-9\-]+)\b",
        r"\b(UniFi\s+[A-Za-z0-9\- ]{2,20})\b",
        r"\b(ArubaOS[^\s,;]*)\b",
    ]
    for pat in patterns:
        m = re.search(pat, text, re.I)
        if m:
            return " ".join(m.group(1).split())
    return ""


def _add_evidence(
    evidence: list[dict[str, Any]],
    source: str,
    detail: str,
    weight: int,
    manufacturer: str = "",
    model: str = "",
    device_type: str = "",
) -> None:
    if not detail:
        return
    key = (source, detail)
    if any((e.get("source"), e.get("detail")) == key for e in evidence):
        return
    evidence.append(
        {
            "source": source,
            "detail": detail,
            "weight": int(weight),
            "manufacturer": manufacturer,
            "model": model,
            "device_type": device_type,
        }
    )


def identify_device(
    device: Device,
    http_info: dict[str, Any] | None = None,
    snmp_info: dict[str, Any] | None = None,
    bt_info: dict[str, Any] | None = None,
    usb_info: dict[str, Any] | None = None,
    mdns_info: dict[str, Any] | None = None,
    ssdp_info: dict[str, Any] | None = None,
    wifi_info: dict[str, Any] | None = None,
    serial_info: dict[str, Any] | None = None,
) -> Device:
    """Enriquece o Device com fabricante, modelo, tipo, confianca e evidencias."""
    evidence: list[dict[str, Any]] = list(device.evidence or [])
    mfg_votes: dict[str, int] = {}
    model_votes: dict[str, int] = {}
    type_votes: dict[str, int] = {}
    strong_sources: set[str] = set()

    def vote_mfg(name: str, weight: int, source: str) -> None:
        if not name:
            return
        mfg_votes[name] = mfg_votes.get(name, 0) + weight
        if weight >= 35:
            strong_sources.add(source)

    def vote_model(name: str, weight: int, source: str) -> None:
        if not name:
            return
        model_votes[name] = model_votes.get(name, 0) + weight
        if weight >= 35:
            strong_sources.add(source)

    def vote_type(name: str, weight: int) -> None:
        if name:
            type_votes[name] = type_votes.get(name, 0) + weight

    # 1) OUI/MAC
    mac = normalize_mac(device.mac)
    if mac:
        vendor, src = lookup_vendor(mac)
        if vendor:
            vote_mfg(vendor, 30, "oui")
            _add_evidence(evidence, "oui", f"MAC {mac} (OUI {mac[:8]}) -> {vendor}", 30, manufacturer=vendor)
        elif src == "random_mac" or is_random_mac(mac):
            _add_evidence(evidence, "oui", f"MAC {mac} localmente administrado (possivel aleatorizacao)", 5)

    # 2) Serial (regras de series de impressoras)
    serial = device.serial_number or (usb_info or {}).get("serial", "") or (snmp_info or {}).get("serial_number", "")
    if serial:
        rule = identify_from_serial(serial)
        if rule:
            vote_mfg(rule["manufacturer"], rule["weight"], "serial_rule")
            vote_model(rule["model"], rule["weight"], "serial_rule")
            vote_type(rule["device_type"], 40)
            _add_evidence(
                evidence,
                "serial_rule",
                f"Serial '{serial}' atende regra {rule['description']}",
                rule["weight"],
                manufacturer=rule["manufacturer"],
                model=rule["model"],
                device_type=rule["device_type"],
            )
            device.family = rule["family"]
            device.manufacturer = rule["manufacturer"]
            device.model = rule["model"]
            device.device_type = rule["device_type"]
            device.serial_number = serial

    # 3) SNMP
    if snmp_info:
        sys_descr = str(snmp_info.get("sys_descr") or snmp_info.get("sysDescr") or device.sys_descr or "")
        sys_oid = str(snmp_info.get("sys_object_id") or snmp_info.get("sysObjectID") or device.sys_object_id or "")
        if sys_descr:
            vendor = detect_vendor_from_text(sys_descr)
            model = detect_model_from_text(sys_descr, vendor)
            if vendor:
                vote_mfg(vendor, 38, "snmp_sysdescr")
                _add_evidence(evidence, "snmp", f"sysDescr: {sys_descr[:160]}", 38, manufacturer=vendor, model=model)
            else:
                _add_evidence(evidence, "snmp", f"sysDescr: {sys_descr[:160]}", 20)
            if model:
                vote_model(model, 35, "snmp_sysdescr")
        if sys_oid:
            mfg_pen = manufacturer_from_oid(sys_oid) or (
                manufacturer_from_pen(_pen_from_oid(sys_oid)) if _pen_from_oid(sys_oid) else ""
            )
            if mfg_pen:
                vote_mfg(mfg_pen, 35, "snmp_sysobjectid")
                _add_evidence(evidence, "snmp", f"sysObjectID {sys_oid} (PEN {mfg_pen})", 35, manufacturer=mfg_pen)
        ent_mfg = str(snmp_info.get("manufacturer") or "")
        ent_model = str(snmp_info.get("model") or "")
        if ent_mfg:
            vote_mfg(ent_mfg, 42, "snmp_entity")
            _add_evidence(evidence, "snmp_entity", f"entPhysicalMfgName: {ent_mfg}", 42, manufacturer=ent_mfg)
        if ent_model:
            vote_model(ent_model, 42, "snmp_entity")
            _add_evidence(evidence, "snmp_entity", f"entPhysicalModelName: {ent_model}", 42, model=ent_model)
        if snmp_info.get("printers", {}).get("name"):
            pname = str(snmp_info["printers"]["name"])
            vendor = detect_vendor_from_text(pname)
            model = detect_model_from_text(pname, vendor)
            if vendor:
                vote_mfg(vendor, 35, "snmp_printer")
                _add_evidence(evidence, "snmp_printer", f"prtGeneralPrinterName: {pname}", 35, manufacturer=vendor, model=model)
            if model:
                vote_model(model, 35, "snmp_printer")
            vote_type("printer", 40)
        if snmp_info.get("printers", {}).get("serial"):
            pserial = str(snmp_info["printers"]["serial"])
            if not device.serial_number:
                device.serial_number = pserial
            rule = identify_from_serial(pserial)
            if rule:
                vote_mfg(rule["manufacturer"], rule["weight"], "serial_rule")
                vote_model(rule["model"], rule["weight"], "serial_rule")
                vote_type(rule["device_type"], 40)
                _add_evidence(
                    evidence,
                    "serial_rule",
                    f"prtGeneralSerialNumber '{pserial}' -> {rule['description']}",
                    rule["weight"],
                    manufacturer=rule["manufacturer"],
                    model=rule["model"],
                    device_type=rule["device_type"],
                )
        if snmp_info.get("interfaces") and len(snmp_info["interfaces"]) > 4:
            vote_type("switch", 12)
        if snmp_info.get("bridge"):
            vote_type("switch", 25)
        if snmp_info.get("scalars", {}).get("sysDescr"):
            pass
        # se sysDescr contem printer/impressora/MFP ou fabricante tipico de impressora
        low_descr = (sys_descr or "").lower()
        printer_vendors = {
            "Lexmark",
            "Xerox",
            "Zebra Technologies",
            "Brother",
            "Canon",
            "Epson",
            "Ricoh",
            "Kyocera",
            "OKI",
        }
        descr_vendor = detect_vendor_from_text(sys_descr)
        if any(
            k in low_descr
            for k in (
                "printer",
                "laserjet",
                "impressora",
                "print server",
                "mfp",
                "multifunction",
                "workcentre",
                "versalink",
                "centreware",
            )
        ) or descr_vendor in printer_vendors:
            vote_type("printer", 35)

    # 4) HTTP/HTTPS
    if http_info:
        server = str(http_info.get("server") or "")
        title = str(http_info.get("title") or "")
        powered = str(http_info.get("x_powered_by") or "")
        realm = str(http_info.get("www_authenticate") or "")
        combined = " ".join([server, title, powered, realm])
        vendor = detect_vendor_from_text(combined)
        model = detect_model_from_text(combined, vendor)
        if vendor:
            vote_mfg(vendor, 28, "http")
            _add_evidence(evidence, "http", f"HTTP Server/Title: {combined[:160]}", 28, manufacturer=vendor, model=model)
        elif combined.strip():
            _add_evidence(evidence, "http", f"HTTP Server/Title: {combined[:160]}", 12)
        if model:
            vote_model(model, 28, "http")
        if http_info.get("printer_hint"):
            vote_type("printer", 35)
        if any(k in combined.lower() for k in ("router", "routeros", "openwrt", "modem", "gateway", "mikrotik")):
            vote_type("router", 25)
        if any(k in combined.lower() for k in ("switch", "omada", "unifi", "procurve", "catalyst")):
            vote_type("switch", 25)
        if any(k in combined.lower() for k in ("camera", "ipcam", "hikvision", "dahua", "axis")):
            vote_type("camera", 25)
        if any(k in combined.lower() for k in ("esxi", "vmware", "proxmox")):
            vote_type("hypervisor", 25)

    # 5) mDNS
    if mdns_info:
        services = mdns_info.get("services") or []
        for svc in services:
            hint = MDNS_SERVICE_HINTS.get(str(svc).lower(), "")
            if hint:
                vote_type(hint, 20)
        txt = " ".join(
            f"{k}={v}" for k, v in (mdns_info.get("txt") or {}).items()
        )
        combined = " ".join([str(mdns_info.get("name") or ""), txt, " ".join(map(str, services))])
        vendor = detect_vendor_from_text(combined)
        model = detect_model_from_text(combined, vendor)
        if vendor:
            vote_mfg(vendor, 25, "mdns")
            _add_evidence(evidence, "mdns", f"mDNS: {combined[:160]}", 25, manufacturer=vendor, model=model)
        if model:
            vote_model(model, 25, "mdns")
        if txt:
            _add_evidence(evidence, "mdns", f"mDNS TXT: {txt[:160]}", 15)

    # 6) SSDP/UPnP
    if ssdp_info:
        combined = " ".join(
            str(ssdp_info.get(k) or "")
            for k in ("server", "st", "usn", "friendly_name", "manufacturer", "model_name", "model_number")
        )
        mfg = str(ssdp_info.get("manufacturer") or "")
        mdl = str(ssdp_info.get("model_name") or "") or str(ssdp_info.get("model_number") or "")
        vendor = mfg or detect_vendor_from_text(combined)
        model = mdl or detect_model_from_text(combined, vendor)
        if vendor:
            vote_mfg(vendor, 28, "ssdp")
            _add_evidence(evidence, "ssdp", f"SSDP/UPnP: {combined[:160]}", 28, manufacturer=vendor, model=model)
        if model:
            vote_model(model, 28, "ssdp")
        if ssdp_info.get("device_type"):
            dtype = str(ssdp_info["device_type"]).lower()
            if "printer" in dtype:
                vote_type("printer", 35)
            elif "internetgateway" in dtype or "wan" in dtype:
                vote_type("router", 30)
            elif "mediarenderer" in dtype or "mediaserver" in dtype:
                vote_type("media_device", 25)
            elif "camera" in dtype:
                vote_type("camera", 30)

    # 7) USB
    if usb_info:
        vid = str(usb_info.get("vid") or "").upper().replace("0X", "").zfill(4)
        pid = str(usb_info.get("pid") or "").upper().replace("0X", "").zfill(4)
        usb_mfg = str(usb_info.get("manufacturer") or "")
        usb_prod = str(usb_info.get("product") or "")
        usb_class = str(usb_info.get("device_class") or "")
        vendor = usb_mfg or USB_VID_VENDORS.get(vid, "") or detect_vendor_from_text(f"{usb_mfg} {usb_prod}")
        model = usb_prod or ""
        if vendor:
            vote_mfg(vendor, 42, "usb")
            _add_evidence(
                evidence,
                "usb",
                f"USB VID:PID {vid}:{pid} fabricante='{usb_mfg}' produto='{usb_prod}'",
                42,
                manufacturer=vendor,
                model=model,
            )
        if model:
            vote_model(model, 40, "usb")
        if usb_info.get("serial"):
            rule = identify_from_serial(str(usb_info["serial"]))
            if rule:
                vote_mfg(rule["manufacturer"], rule["weight"], "serial_rule")
                vote_model(rule["model"], rule["weight"], "serial_rule")
                vote_type(rule["device_type"], 40)
                _add_evidence(
                    evidence,
                    "serial_rule",
                    f"Serial USB '{usb_info['serial']}' -> {rule['description']}",
                    rule["weight"],
                    manufacturer=rule["manufacturer"],
                    model=rule["model"],
                    device_type=rule["device_type"],
                )
        low_class = usb_class.lower()
        if "printer" in low_class or "impressora" in low_class:
            vote_type("printer", 40)
        elif "hid" in low_class:
            vote_type("hid", 30)
        elif "mass storage" in low_class or "armazenamento" in low_class:
            vote_type("storage", 30)
        elif "serial" in low_class or "com" in low_class or vid in ("0403", "1A86", "10C4", "067B"):
            vote_type("serial_adapter", 30)
        elif "network" in low_class or "rede" in low_class:
            vote_type("network_adapter", 30)

    # 8) Bluetooth/BLE
    if bt_info:
        name = str(bt_info.get("name") or bt_info.get("local_name") or "")
        vendor = detect_vendor_from_text(name)
        for comp_id in bt_info.get("company_ids") or []:
            try:
                cid = int(comp_id)
            except Exception:
                continue
            if cid in BT_COMPANY_IDS:
                vendor = vendor or BT_COMPANY_IDS[cid]
                _add_evidence(evidence, "bluetooth", f"Company ID 0x{cid:04X} -> {BT_COMPANY_IDS[cid]}", 28, manufacturer=BT_COMPANY_IDS[cid])
        if vendor:
            vote_mfg(vendor, 25, "bluetooth")
            _add_evidence(evidence, "bluetooth", f"Nome Bluetooth/BLE: {name}", 25, manufacturer=vendor)
        services = bt_info.get("service_uuids") or []
        if services:
            _add_evidence(evidence, "bluetooth", f"Servicos GATT/anunciados: {', '.join(map(str, services))[:160]}", 15)
        if bt_info.get("connection_type") == "ble":
            vote_type("ble_device", 20)
        else:
            vote_type("bluetooth_device", 20)

    # 9) Wi-Fi
    if wifi_info:
        ssid = str(wifi_info.get("ssid") or "")
        vendor = detect_vendor_from_text(ssid)
        if vendor:
            vote_mfg(vendor, 18, "wifi")
            _add_evidence(evidence, "wifi", f"SSID: {ssid}", 18, manufacturer=vendor)
        vote_type("access_point", 10)

    # 10) Porta serial
    if serial_info:
        descr = " ".join(
            str(serial_info.get(k) or "")
            for k in ("description", "manufacturer", "product", "hwid")
        )
        vendor = detect_vendor_from_text(descr)
        if not vendor and serial_info.get("vid"):
            vendor = USB_VID_VENDORS.get(str(serial_info["vid"]).upper().replace("0X", "").zfill(4), "")
        if vendor:
            vote_mfg(vendor, 30, "serial_port")
            _add_evidence(evidence, "serial_port", f"Porta serial: {descr[:160]}", 30, manufacturer=vendor)
        vote_type("serial_device", 20)

    # 11) Portas/servicos
    ports = {int(s.port) for s in (device.services or []) if s.state == "open"}
    if ports & PRINTER_PORTS:
        vote_type("printer", 35)
    if 22 in ports or 23 in ports:
        vote_type("network_device", 10)
    if 1883 in ports or 8883 in ports:
        vote_type("iot_device", 20)
    if 502 in ports:
        vote_type("industrial_device", 25)
    if 554 in ports or 8554 in ports:
        vote_type("camera", 20)
    if 3389 in ports:
        vote_type("workstation", 15)

    # Consolida fabricante/modelo/tipo
    if mfg_votes:
        best_mfg = max(mfg_votes.items(), key=lambda kv: kv[1])[0]
        if not device.manufacturer or mfg_votes.get(device.manufacturer, 0) < mfg_votes.get(best_mfg, 0):
            device.manufacturer = best_mfg
    if model_votes:
        best_model = max(model_votes.items(), key=lambda kv: kv[1])[0]
        if not device.model or model_votes.get(device.model, 0) < model_votes.get(best_model, 0):
            device.model = best_model
    if type_votes:
        best_type = max(type_votes.items(), key=lambda kv: kv[1])[0]
        if not device.device_type or device.device_type == "unknown":
            device.device_type = best_type
        elif type_votes.get(device.device_type, 0) < type_votes.get(best_type, 0) and best_type != "network_device":
            device.device_type = best_type

    # Familia
    if not device.family and device.manufacturer:
        device.family = f"{device.manufacturer} {device.model}".strip()

    # Confianca e nivel de identificacao
    total_weight = 0
    seen_sources: set[str] = set()
    for ev in evidence:
        src = ev.get("source", "")
        w = int(ev.get("weight", 0) or 0)
        if src in seen_sources:
            # fontes repetidas contribuem parcialmente (reforco)
            total_weight += max(2, w // 4)
        else:
            total_weight += w
            seen_sources.add(src)
    # bonus por consistencia de fabricante entre fontes fortes
    consistent = False
    if device.manufacturer:
        supporting = {
            ev.get("source")
            for ev in evidence
            if ev.get("manufacturer") == device.manufacturer and int(ev.get("weight", 0)) >= 25
        }
        if len(supporting) >= 2:
            total_weight += 15
            consistent = True
    confidence = max(0, min(100, total_weight))

    has_strong_mfg = bool(device.manufacturer) and (
        "serial_rule" in strong_sources
        or "usb" in strong_sources
        or "snmp_entity" in strong_sources
        or ("snmp_sysdescr" in strong_sources and "snmp_sysobjectid" in strong_sources)
        or ("http" in strong_sources and bool(device.model))
        or consistent
    )
    has_model = bool(device.model) and device.model not in ("unknown", "Desconhecido")

    if has_strong_mfg and (has_model or confidence >= 70):
        device.identification_level = "identified"
    elif confidence >= 20 and (device.manufacturer or device.model or device.device_type != "unknown"):
        device.identification_level = "partial"
    else:
        device.identification_level = "unknown"
    device.confidence = confidence
    device.evidence = evidence

    if not device.name:
        device.name = (
            device.hostname
            or (f"{device.manufacturer} {device.model}".strip() if device.manufacturer or device.model else "")
            or device.ip
            or device.address
            or device.uid
        )
    return device


def _pen_from_oid(oid: str) -> int | None:
    parts = [p for p in str(oid or "").strip(".").split(".") if p]
    if len(parts) >= 7 and parts[:6] == ["1", "3", "6", "1", "4", "1"]:
        try:
            return int(parts[6])
        except ValueError:
            return None
    return None
