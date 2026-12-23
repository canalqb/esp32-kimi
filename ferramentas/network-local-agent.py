#!/usr/bin/env python3
"""
Agente local de rede opcional para a Inteligencia CanalQb.

Roda no dispositivo que esta acessando o site (127.0.0.1:8775) e usa os
recursos do proprio sistema operacional para analisar a rede ONDE ELE ESTA:
  - Wi-Fi: SSIDs visiveis, BSSID, sinal, canal, criptografia, congestionamento
  - LAN: ARP + ping sweep da sub-rede local, hostname/MAC/fabricante
  - DLNA/UPnP: descoberta SSDP na rede local do cliente
  - Inspecao de um host da rede local (portas TCP, HTTP, alertas)

O navegador nao expoe varredura Wi-Fi nem ARP/portas da rede local por
seguranca; este agente complementa a pagina quando executado pelo usuario.

Endpoints
---------
GET  /status      -> estado do agente e ferramentas disponiveis
GET  /network     -> IP local, gateway, mascara, SSID atual e hostname
GET  /wifi/scan   -> espectro Wi-Fi da rede onde este dispositivo esta
GET  /lan/scan    -> dispositivos da rede local deste dispositivo
GET  /dlna        -> dispositivos DLNA/UPnP da rede local deste dispositivo
POST /inspect     -> auditoria de um host da rede local (JSON {"ip":"..."})

Seguranca
---------
- Escuta somente em 127.0.0.1.
- Valida cabecalho Origin (localhost, 127.0.0.1, rede privada e hostnames
  CanalQb) para reduzir abuso por paginas de terceiros.
- Opcionalmente exige token: defina NET_AGENT_TOKEN ou use --token.
  A pagina envia o token no cabecalho X-Agent-Token.
- Somente leitura: nao executa comandos arbitrarios e nao aceita alvos
  fora da propria sub-rede local para /inspect.

Observacao sobre HTTPS
----------------------
O navegador pode pedir permissao para a pagina HTTPS acessar dispositivos
na rede local (Private Network Access / Local Network Access). Permita quando
solicitado. Se o navegador bloquear http://127.0.0.1, use a pagina via
http://<ip-do-esp32> ou execute o agente e teste por curl.

Instalacao (opcional, sem dependencias externas)
------------------------------------------------
  python ferramentas/network-local-agent.py --port 8775
  (ou execute ferramentas/iniciar-network-local-agent.bat no Windows)

No Windows, a varredura Wi-Fi usa a WLAN API (wlanapi.dll, IEs completos:
PMF/WPS/802.11r/k/v/HT/VHT/HE/EHT) combinada com `netsh wlan` e exige o
servico de Localizacao ativado (Configuracoes > Privacidade e seguranca >
Localizacao). Em alguns Windows tambem e necessario executar como administrador.
No Linux usa `nmcli` (com WPA-FLAGS/RSN-FLAGS) e `iw scan` como alternativa.
No macOS usa `airport -s` e `system_profiler SPAirPortDataType -json`.
"""
from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import ipaddress
import json
import locale
import os
import platform
import re
import shutil
import socket
import ssl
import subprocess
import sys
import time
import unicodedata
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

VERSION = "1.1.0"
DEFAULT_PORT = 8775
IS_WINDOWS = platform.system().lower() == "windows"
IS_LINUX = platform.system().lower() == "linux"
IS_MAC = platform.system().lower() == "darwin"
_WIN_PROFILE_CACHE = {}

ALLOWED_ORIGIN_PREFIXES = (
    "http://localhost",
    "http://127.0.0.1",
    "https://localhost",
    "https://127.0.0.1",
    "http://192.168.",
    "https://192.168.",
    "http://10.",
    "https://10.",
    "http://172.16.",
    "https://172.16.",
    "http://172.17.",
    "https://172.17.",
    "http://172.18.",
    "https://172.18.",
    "http://172.19.",
    "https://172.19.",
    "http://172.20.",
    "https://172.20.",
    "http://172.21.",
    "https://172.21.",
    "http://172.22.",
    "https://172.22.",
    "http://172.23.",
    "https://172.23.",
    "http://172.24.",
    "https://172.24.",
    "http://172.25.",
    "https://172.25.",
    "http://172.26.",
    "https://172.26.",
    "http://172.27.",
    "https://172.27.",
    "http://172.28.",
    "https://172.28.",
    "http://172.29.",
    "https://172.29.",
    "http://172.30.",
    "https://172.30.",
    "http://172.31.",
    "https://172.31.",
    "https://esp32.canalqb.com.br",
    "https://canalqb.com.br",
)

# Servicos TCP conhecidos (mesma lista usada pelo ESP32 em net_scanner.h).
PORTS = [
    21, 22, 23, 25, 53, 80,
    110, 135, 139, 143, 443, 445,
    548, 554, 631, 873, 993, 995,
    1433, 1883, 1900, 2049, 2222, 3000,
    3306, 3389, 4444, 5000, 5001, 5357,
    5432, 5900, 6379, 6881, 6882, 6889,
    7000, 8000, 8008, 8009, 8080, 8081,
    8200, 8291, 8443, 8883, 8888, 9000,
    9091, 9100, 10000, 27017, 32400, 51413,
    5985, 5986, 8043, 10050, 10051, 10080,
]
PORT_NAMES = {
    21: "FTP", 22: "SSH", 23: "Telnet", 25: "SMTP", 53: "DNS-TCP", 80: "HTTP",
    110: "POP3", 135: "MSRPC", 139: "NetBIOS-SMB", 143: "IMAP", 443: "HTTPS", 445: "SMB-Share",
    548: "AFP-Share", 554: "RTSP-Camera", 631: "IPP-Printer", 873: "Rsync", 993: "IMAPS", 995: "POP3S",
    1433: "MSSQL", 1883: "MQTT", 1900: "UPnP/DLNA", 2049: "NFS-Share", 2222: "SSH-Alt", 3000: "Web/Grafana",
    3306: "MySQL", 3389: "RDP", 4444: "Dev/Backdoor?", 5000: "UPnP/Synology", 5001: "Synology-HTTPS", 5357: "WSDAPI",
    5432: "PostgreSQL", 5900: "VNC", 6379: "Redis", 6881: "uTorrent/P2P", 6882: "uTorrent/P2P", 6889: "uTorrent/P2P",
    7000: "AirPlay", 8000: "HTTP-Alt", 8008: "Chromecast", 8009: "Chromecast-Cast", 8080: "HTTP-Proxy/uTorrent", 8081: "HTTP-Alt",
    8200: "MiniDLNA", 8291: "MikroTik-Winbox", 8443: "HTTPS-Alt", 8883: "MQTTS", 8888: "HTTP-Alt", 9000: "Portainer/Web",
    9091: "Transmission-Web", 9100: "JetDirect-Printer", 10000: "Webmin", 27017: "MongoDB", 32400: "Plex-DLNA", 51413: "Transmission-P2P",
    5985: "WinRM-HTTP", 5986: "WinRM-HTTPS", 8043: "Web-Alt2", 10050: "Zabbix-Agent", 10051: "Zabbix-Server", 10080: "HTTP-Alt3",
}

OUIS = {
    "64:E8:33": "Espressif", "24:0A:C4": "Espressif", "30:AE:A4": "Espressif", "EC:62:60": "Espressif",
    "B8:27:EB": "Raspberry Pi", "DC:A6:32": "Raspberry Pi", "E4:5F:01": "Raspberry Pi",
    "F0:9F:C2": "Ubiquiti", "78:8A:20": "Ubiquiti", "18:E8:29": "Ubiquiti",
    "D4:CA:6D": "MikroTik", "4C:5E:0C": "MikroTik", "CC:2D:E0": "MikroTik",
    "50:C7:BF": "TP-Link", "C0:25:E9": "TP-Link", "98:DA:C4": "TP-Link", "A4:2B:B0": "TP-Link",
    "00:1A:3F": "Intelbras", "38:D2:69": "Intelbras", "F8:E7:1E": "Intelbras",
    "E8:BF:E1": "Intel/PC", "00:1B:21": "Intel", "3C:97:0E": "Lenovo", "D4:BE:D9": "Dell",
    "00:1C:B3": "Apple", "F0:18:98": "Apple", "A4:83:E7": "Apple", "3C:22:FB": "Apple", "DC:A9:04": "Apple", "AC:BC:32": "Apple",
    "00:16:32": "Samsung", "CC:07:AB": "Samsung", "8C:77:12": "Samsung", "BC:72:B1": "Samsung", "D0:22:BE": "Samsung", "50:01:BB": "Samsung",
    "00:E0:91": "LG", "64:BC:0C": "LG", "A8:23:FE": "LG",
    "00:13:A9": "Sony", "FC:F1:52": "Sony",
    "64:CC:2E": "Xiaomi", "28:6C:07": "Xiaomi", "78:11:DC": "Xiaomi", "50:64:2B": "Xiaomi", "98:FA:E3": "Xiaomi",
    "40:78:6A": "Motorola", "EC:88:92": "Motorola", "F4:F5:24": "Motorola",
    "F4:F5:D8": "Google", "54:60:09": "Google/Chromecast", "3C:5A:B4": "Google",
    "44:65:0D": "Amazon", "74:C2:46": "Amazon",
    "00:11:32": "Synology", "24:5E:BE": "QNAP",
    "C0:56:E3": "Hikvision", "3C:EF:8C": "Dahua",
    "00:22:17": "Rede/Switch", "00:1E:58": "D-Link", "2C:4D:54": "Asus",
    # Roteadores / APs / IoT comuns (ampliado na auditoria Wi-Fi 0.8.21)
    "14:CC:20": "TP-Link", "EC:08:6B": "TP-Link", "B0:4E:26": "TP-Link", "F4:F2:6D": "TP-Link",
    "7C:8B:CA": "TP-Link", "60:32:B1": "TP-Link", "D8:0D:17": "TP-Link", "34:60:F9": "TP-Link",
    "9C:A2:F4": "TP-Link", "C4:6E:1F": "TP-Link", "18:A6:F7": "TP-Link", "E8:65:D4": "TP-Link",
    "48:22:54": "TP-Link", "5C:63:BF": "TP-Link", "A8:57:4E": "TP-Link",
    "24:A4:3C": "Ubiquiti", "44:D9:E7": "Ubiquiti", "68:D7:9A": "Ubiquiti", "B4:FB:E4": "Ubiquiti",
    "E0:63:DA": "Ubiquiti", "74:AC:B9": "Ubiquiti", "FC:EC:DA": "Ubiquiti", "F4:92:BF": "Ubiquiti",
    "D0:21:F9": "Ubiquiti", "00:15:6D": "Ubiquiti", "04:18:D6": "Ubiquiti", "80:2A:A8": "Ubiquiti",
    "48:8F:5A": "MikroTik", "6C:3B:6B": "MikroTik", "78:9A:18": "MikroTik", "B8:69:F4": "MikroTik",
    "E4:8D:8C": "MikroTik", "DC:2C:6E": "MikroTik", "74:4D:28": "MikroTik", "2C:C8:1B": "MikroTik",
    "18:FD:74": "MikroTik", "00:0C:42": "MikroTik",
    "00:1F:7A": "Intelbras", "D8:3A:DD": "Raspberry Pi", "2C:CF:67": "Raspberry Pi",
    "00:1C:10": "Cisco", "00:1A:A1": "Cisco", "00:0F:23": "Cisco", "00:23:5E": "Cisco",
    "00:1B:D4": "Cisco", "58:97:BD": "Cisco", "70:DB:98": "Cisco", "00:1E:13": "Cisco",
    "00:0B:86": "Aruba/HPE", "00:1A:1E": "Aruba/HPE", "6C:F3:7F": "Aruba/HPE", "20:4C:03": "Aruba/HPE",
    "94:57:A5": "Aruba/HPE", "F0:5C:19": "Aruba/HPE", "84:D4:7E": "Aruba/HPE", "B4:5D:50": "Aruba/HPE",
    "00:E0:FC": "Huawei", "00:1E:10": "Huawei", "28:6E:D4": "Huawei", "48:46:FB": "Huawei",
    "64:3E:8C": "Huawei", "AC:85:3D": "Huawei", "F4:9F:F3": "Huawei", "54:89:98": "Huawei",
    "14:D6:4D": "D-Link", "28:10:7B": "D-Link", "34:08:04": "D-Link", "5C:D9:98": "D-Link",
    "84:C9:B2": "D-Link", "B8:A3:86": "D-Link", "C8:D3:A3": "D-Link",
    "00:14:6C": "Netgear", "00:1F:33": "Netgear", "20:4E:7F": "Netgear", "2C:B0:5D": "Netgear",
    "44:94:FC": "Netgear", "9C:3D:CF": "Netgear", "A0:04:60": "Netgear", "C0:3F:0E": "Netgear",
    "00:1D:7E": "Cisco/Linksys", "00:1A:70": "Cisco/Linksys", "00:25:9C": "Cisco/Linksys",
    "48:F8:B3": "Cisco/Linksys", "58:6D:8F": "Cisco/Linksys", "C0:56:27": "Cisco/Linksys",
    "F0:27:2D": "Amazon", "68:37:E9": "Amazon", "0C:47:C9": "Amazon", "50:DC:E7": "Amazon",
    "C8:3A:35": "Tenda", "D8:32:14": "Tenda", "04:95:E6": "Tenda", "50:2B:73": "Tenda",
    "C4:E9:84": "Tenda", "84:0D:8E": "Tenda",
    "00:1E:C0": "Fiberhome", "00:1F:A4": "Fiberhome", "34:6B:D3": "Fiberhome", "8C:59:73": "Fiberhome",
    "00:15:EB": "ZTE", "00:19:C6": "ZTE", "00:22:93": "ZTE", "00:26:ED": "ZTE",
    "34:E0:CF": "ZTE", "4C:09:B4": "ZTE", "6C:8D:C1": "ZTE", "9C:2E:A1": "ZTE",
    "00:1E:74": "Sagemcom", "00:1F:9F": "Sagemcom", "00:24:D4": "Sagemcom", "00:26:4D": "Sagemcom",
    "34:7E:5C": "Sagemcom", "44:32:C8": "Sagemcom", "5C:35:3B": "Sagemcom", "7C:03:5E": "Sagemcom",
    "00:1D:68": "Technicolor", "00:1E:2A": "Technicolor", "00:23:4E": "Technicolor", "00:26:24": "Technicolor",
    "38:43:7D": "Technicolor", "44:E9:DD": "Technicolor", "6C:5A:B0": "Technicolor", "AC:84:C6": "Technicolor",
    "00:1D:6A": "Arcadyan", "00:1F:1F": "Arcadyan", "00:23:F8": "Arcadyan", "00:26:36": "Arcadyan",
    "3C:8B:FE": "Arcadyan", "5C:49:7D": "Arcadyan", "74:31:70": "Arcadyan",
    "00:1E:46": "Sercomm", "00:22:3F": "Sercomm", "00:26:B8": "Sercomm", "48:8E:EF": "Sercomm",
    "6C:4B:90": "Sercomm", "B0:B2:8C": "Sercomm",
    "14:59:C0": "Arris", "28:57:BE": "Arris", "44:AA:F5": "Arris", "74:9E:A5": "Arris",
    "18:FE:34": "Espressif", "24:6F:28": "Espressif", "3C:61:05": "Espressif", "40:F5:20": "Espressif",
    "48:3F:DA": "Espressif", "4C:11:AE": "Espressif", "5C:CF:7F": "Espressif", "68:C6:3A": "Espressif",
    "7C:9E:BD": "Espressif", "84:CC:A8": "Espressif", "8C:4F:00": "Espressif", "94:B9:7E": "Espressif",
    "A0:B7:65": "Espressif", "AC:67:B2": "Espressif", "B4:E6:2D": "Espressif", "BC:DD:C2": "Espressif",
    "C4:4F:33": "Espressif", "CC:50:E3": "Espressif", "D8:BF:C0": "Espressif", "DC:4F:22": "Espressif",
    "E0:98:06": "Espressif", "EC:FA:BC": "Espressif", "F0:08:D1": "Espressif", "F4:CF:A2": "Espressif",
    "FC:F5:C4": "Espressif",
    "00:0C:29": "VMware", "00:50:56": "VMware", "00:15:5D": "Microsoft/Hyper-V", "00:1C:42": "Parallels",
}


def _now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def _norm(text: str) -> str:
    text = unicodedata.normalize("NFKD", str(text or ""))
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    return re.sub(r"\s+", " ", text).strip().lower()


def _decode_output(raw: bytes) -> str:
    if not raw:
        return ""
    encodings = ["utf-8"]
    try:
        pref = locale.getpreferredencoding(False)
        if pref:
            encodings.append(pref)
    except Exception:
        pass
    encodings += ["cp850", "cp1252", "latin-1"]
    for enc in encodings:
        try:
            return raw.decode(enc)
        except Exception:
            continue
    return raw.decode("utf-8", errors="replace")


def _run(cmd, timeout: float = 8.0):
    try:
        proc = subprocess.run(cmd, capture_output=True, timeout=timeout)
        return proc.returncode, _decode_output(proc.stdout) + _decode_output(proc.stderr)
    except subprocess.TimeoutExpired:
        return 124, "timeout"
    except Exception as exc:
        return 127, str(exc)


def _run_ps(script: str, timeout: float = 8.0):
    if not IS_WINDOWS:
        return 127, "powershell apenas no Windows"
    wrapped = "[Console]::OutputEncoding=[System.Text.Encoding]::UTF8\n" + script
    return _run(["powershell", "-NoProfile", "-NonInteractive", "-Command", wrapped], timeout)


def _clean_text(value: str, max_len: int = 80) -> str:
    out = []
    for ch in str(value or ""):
        if 32 <= ord(ch) <= 126:
            out.append(ch)
    return "".join(out).strip()[:max_len]


def _is_private_ip(ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
        return addr.version == 4 and addr.is_private and not addr.is_loopback and not addr.is_multicast
    except Exception:
        return False


def _is_private_or_loopback(ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
        return addr.version == 4 and (addr.is_private or addr.is_loopback)
    except Exception:
        return False


def _origin_allowed(origin: str) -> bool:
    if not origin:
        return True
    low = origin.lower().rstrip("/")
    return any(low == p or low.startswith(p) for p in ALLOWED_ORIGIN_PREFIXES)


# ---------------------------------------------------------------------------
# Wi-Fi helpers
# ---------------------------------------------------------------------------

def auth_norm(raw: str) -> str:
    s = _norm(raw)
    if not s:
        return "DESCONHECIDA"
    if re.search(r"(^|\s)owe(\s|$)", s) or "enhanced open" in s:
        return "WPA3 (OWE)"
    if "open" in s or "aberta" in s or s in ("none", "nenhuma", "--"):
        return "ABERTA"
    if "wep" in s:
        return "WEP"
    has_wpa3 = "wpa3" in s or "sae" in s
    has_wpa2 = "wpa2" in s
    has_wpa = "wpa" in s and not has_wpa2 and not has_wpa3
    enterprise = "enterprise" in s or "empresarial" in s or "802.1x" in s
    if has_wpa3 and has_wpa2:
        return "WPA2/WPA3"
    if has_wpa3:
        return "WPA3-Enterprise" if enterprise else "WPA3"
    if has_wpa2:
        return "WPA2-Enterprise" if enterprise else "WPA2"
    if has_wpa:
        return "WPA"
    if "psk" in s or "personal" in s or "pessoal" in s:
        return "WPA2"
    return "DESCONHECIDA"


def auth_is_open(enc: str) -> bool:
    return enc == "ABERTA"


def auth_is_wep(enc: str) -> bool:
    return enc == "WEP"


def auth_is_wpa_legacy(enc: str) -> bool:
    return enc == "WPA"


def auth_has_wpa3(enc: str) -> bool:
    return "WPA3" in enc


def signal_to_rssi(pct) -> int:
    try:
        p = max(0.0, min(100.0, float(pct)))
    except Exception:
        p = 0.0
    return int(round(p / 2.0 - 100.0))


def wifi_quality_pct(rssi) -> int:
    try:
        q = 2 * (int(rssi) + 100)
    except Exception:
        q = 0
    return max(0, min(100, q))


def wifi_quality_label(q: int) -> str:
    if q >= 85:
        return "Excelente"
    if q >= 70:
        return "Boa"
    if q >= 50:
        return "Regular"
    if q >= 30:
        return "Fraca"
    return "Muito fraca"


def wifi_distance_m(rssi) -> int:
    try:
        d = 10.0 ** ((-40.0 - float(rssi)) / 20.0)
    except Exception:
        return 1
    if d < 1:
        d = 1
    if d > 999:
        d = 999
    return int(round(d))


def _parse_pct(value: str):
    m = re.search(r"(\d{1,3})\s*%", str(value or ""))
    if not m:
        return None
    try:
        return max(0, min(100, int(m.group(1))))
    except Exception:
        return None


def _parse_int(value: str):
    m = re.search(r"-?\d+", str(value or ""))
    if not m:
        return None
    try:
        return int(m.group(0))
    except Exception:
        return None


def _freq_to_channel(freq_mhz) -> int:
    try:
        f = int(freq_mhz)
    except Exception:
        return 0
    if 2412 <= f <= 2472:
        return (f - 2407) // 5
    if f == 2484:
        return 14
    if 5000 <= f <= 5925:
        return (f - 5000) // 5
    if 5955 <= f <= 7115:
        return (f - 5950) // 5
    return 0


def _channel_to_band(ch: int, band_hint: str = "", freq_mhz: int = 0) -> str:
    h = _norm(band_hint)
    if "6" in h and "ghz" in h:
        return "6 GHz"
    if "5" in h and "ghz" in h:
        return "5 GHz"
    if ("2.4" in h or "2,4" in h or ("2" in h and "ghz" in h)):
        return "2.4 GHz"
    try:
        f = int(freq_mhz or 0)
    except Exception:
        f = 0
    if f:
        b = _freq_to_band(f)
        if b:
            return b
    try:
        c = int(ch or 0)
    except Exception:
        c = 0
    if 1 <= c <= 14:
        return "2.4 GHz"
    if 32 <= c <= 177:
        return "5 GHz"
    if 178 <= c <= 233:
        return "6 GHz"
    return ""


def _windows_wifi_error(text: str):
    low = _norm(text)
    if ("permissao de local" in low or "location" in low and "permission" in low or
            "erro 5" in low or "error 5" in low or "elevation" in low or "elevacao" in low or
            "access is denied" in low or "acesso negado" in low or "wlanqueryinterface" in low):
        return (
            "Windows bloqueou a leitura WLAN (Localizacao desativada ou falta de elevacao).",
            "Ative Configuracoes > Privacidade e seguranca > Localizacao e permita que aplicativos "
            "da area de trabalho acessem sua localizacao. Se persistir, execute o agente como administrador.",
        )
    if ("no wireless interface" in low or "nao ha interface sem fio" in low or
            "nao existe interface sem fio" in low):
        return (
            "Este dispositivo nao tem interface Wi-Fi ativa.",
            "Conecte o dispositivo ao Wi-Fi (ou use o diagnostico de rede cabeada).",
        )
    return None


def _windows_current_wifi():
    rc, out = _run(["netsh", "wlan", "show", "interfaces"], 8)
    err = _windows_wifi_error(out)
    info = {
        "connected": False, "ssid": "", "bssid": "", "channel": 0,
        "signal_pct": None, "rssi": None, "auth": "DESCONHECIDA", "cipher": "",
        "radio": "", "interface": "", "description": "", "error": "", "hint": "",
    }
    if rc == 0 and not err:
        for raw in out.splitlines():
            if ":" not in raw:
                continue
            k, v = raw.split(":", 1)
            key = _norm(k)
            val = v.strip()
            if key in ("state", "estado"):
                info["connected"] = ("connected" in _norm(val) or "conectado" in _norm(val)) and "disconnected" not in _norm(val) and "desconectado" not in _norm(val)
            elif key == "ssid":
                info["ssid"] = _clean_text(val, 64)
            elif key == "bssid":
                info["bssid"] = val.replace("-", ":").upper()
            elif key in ("channel", "canal"):
                ch = _parse_int(val)
                if ch is not None:
                    info["channel"] = ch
            elif key in ("signal", "sinal"):
                pct = _parse_pct(val)
                info["signal_pct"] = pct
                if pct is not None:
                    info["rssi"] = signal_to_rssi(pct)
            elif key in ("authentication", "autenticacao"):
                info["auth"] = auth_norm(val)
            elif key in ("cipher", "cifra"):
                info["cipher"] = _clean_text(val, 40)
            elif key in ("radio type", "tipo de radio"):
                info["radio"] = _clean_text(val, 40)
            elif key in ("description", "descricao"):
                info["description"] = _clean_text(val, 80)
            elif key in ("name", "nome"):
                info["interface"] = _clean_text(val, 60)
    elif err:
        info["error"], info["hint"] = err

    # Fallback: perfil de conexao do Windows (SSID atual mesmo sem netsh).
    if not info["ssid"] and IS_WINDOWS:
        cached = _WIN_PROFILE_CACHE.get("value")
        if cached and (time.time() - _WIN_PROFILE_CACHE.get("ts", 0.0)) < 60.0:
            info["ssid"] = cached.get("ssid", "")
            info["connected"] = bool(cached.get("connected"))
        else:
            ps = r"""
$ErrorActionPreference='SilentlyContinue'
$p = Get-NetConnectionProfile | Select-Object Name,InterfaceAlias,IPv4Connectivity | ConvertTo-Json -Compress
if (-not $p) { $p='[]' }
$p
"""
            rc2, out2 = _run_ps(ps, 6)
            if rc2 == 0 and out2.strip():
                try:
                    data = json.loads(out2.strip())
                    if isinstance(data, dict):
                        data = [data]
                    for item in data:
                        if not isinstance(item, dict):
                            continue
                        name = str(item.get("Name") or "").strip()
                        alias = _norm(item.get("InterfaceAlias") or "")
                        if not name:
                            continue
                        if ("wi-fi" in alias or "wifi" in alias or "wireless" in alias or "wlan" in alias):
                            info["ssid"] = _clean_text(name, 64)
                            info["connected"] = True
                            break
                except Exception:
                    pass
            if info["ssid"]:
                _WIN_PROFILE_CACHE["value"] = {"ssid": info["ssid"], "connected": info["connected"]}
                _WIN_PROFILE_CACHE["ts"] = time.time()
    if not info["ssid"] and IS_WINDOWS:
        ps = r"""
$ErrorActionPreference='SilentlyContinue'
try {
  [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime] | Out-Null
  $p = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()
  if ($p) { $p.ProfileName } else { '' }
} catch { '' }
"""
        rc3, out3 = _run_ps(ps, 6)
        if rc3 == 0 and out3.strip():
            info["ssid"] = _clean_text(out3.strip().splitlines()[-1], 64)
            info["connected"] = True
    if info["ssid"] and info["rssi"] is None:
        info["rssi"] = None
    return info


def _clean_ssid(value: str, max_len: int = 64) -> str:
    out = []
    for ch in str(value or ""):
        o = ord(ch)
        if o >= 32 and o != 127:
            out.append(ch)
    return "".join(out).strip()[:max_len]


def _freq_to_band(freq_mhz) -> str:
    try:
        f = int(freq_mhz)
    except Exception:
        return ""
    if 2400 <= f <= 2500:
        return "2.4 GHz"
    if 4900 <= f <= 5925:
        return "5 GHz"
    if 5925 < f <= 7125:
        return "6 GHz"
    return ""


def _channel_to_freq(ch: int, band: str = "") -> int:
    try:
        c = int(ch)
    except Exception:
        return 0
    if c <= 0:
        return 0
    b = _norm(band)
    if "6" in b and "ghz" in b:
        return 5950 + 5 * c
    if "5" in b and "ghz" in b:
        return 5000 + 5 * c
    if "2" in b and "ghz" in b:
        return 2484 if c == 14 else 2407 + 5 * c
    if 1 <= c <= 14:
        return 2484 if c == 14 else 2407 + 5 * c
    if 32 <= c <= 177:
        return 5000 + 5 * c
    if 178 <= c <= 233:
        return 5950 + 5 * c
    return 0


_OUI_FILE_CACHE = {"loaded": False, "map": {}}


def _load_oui_file():
    if _OUI_FILE_CACHE["loaded"]:
        return _OUI_FILE_CACHE["map"]
    _OUI_FILE_CACHE["loaded"] = True
    base = os.path.dirname(os.path.abspath(__file__))
    for name in ("oui.csv", "manuf", "oui.txt"):
        path = os.path.join(base, name)
        if not os.path.isfile(path):
            continue
        try:
            with open(path, "r", encoding="utf-8", errors="replace") as fh:
                for line in fh:
                    line = line.strip()
                    if not line or line.startswith("#"):
                        continue
                    parts = re.split(r"[\t,;]", line, maxsplit=1)
                    if len(parts) < 2:
                        continue
                    prefix = parts[0].strip().upper().replace("-", ":")
                    m = re.match(r"^([0-9A-F]{2}:[0-9A-F]{2}:[0-9A-F]{2})", prefix)
                    if not m:
                        continue
                    vendor = _clean_text(parts[1].strip().strip('"'), 60)
                    if vendor:
                        _OUI_FILE_CACHE["map"].setdefault(m.group(1), vendor)
        except Exception:
            continue
    return _OUI_FILE_CACHE["map"]


def wifi_vendor_from_bssid(bssid: str):
    mac = str(bssid or "").upper().replace("-", ":")
    if not re.match(r"^([0-9A-F]{2}:){5}[0-9A-F]{2}$", mac):
        return "", False
    if _is_random_mac(mac):
        return "MAC aleatorio/privado", True
    prefix = mac[:8]
    return (OUIS.get(prefix) or _load_oui_file().get(prefix) or ""), False


_CIPHER_NAMES = {
    0: "GROUP", 1: "WEP-40", 2: "TKIP", 4: "CCMP-128", 5: "WEP-104",
    6: "BIP-CMAC-128", 7: "NAO_PERMITIDO", 8: "GCMP-128", 9: "GCMP-256",
    10: "CCMP-256", 11: "BIP-GMAC-256", 12: "BIP-CMAC-256",
}
_AKM_NAMES = {
    1: "802.1X", 2: "PSK", 3: "FT-802.1X", 4: "FT-PSK", 5: "802.1X-SHA256",
    6: "PSK-SHA256", 7: "TDLS", 8: "SAE", 9: "FT-SAE", 10: "AP-PEERKEY",
    11: "802.1X-SUITE-B", 12: "802.1X-SUITE-B-192", 13: "FT-802.1X-SHA384",
    14: "FILS-SHA256", 15: "FILS-SHA384", 16: "FT-FILS-SHA256",
    17: "FT-FILS-SHA384", 18: "OWE",
}
_PHY_NAMES = {
    4: "802.11a (OFDM)", 5: "802.11b (HR-DSSS)", 6: "802.11g (ERP)",
    7: "802.11n (Wi-Fi 4)", 8: "802.11ac (Wi-Fi 5)", 9: "802.11ad (WiGig)",
    10: "802.11ax (Wi-Fi 6/6E)", 11: "802.11be (Wi-Fi 7)",
}
_WPS_ATTRS = {
    0x104A: "version", 0x1044: "state", 0x1057: "locked", 0x1011: "device_name",
    0x1021: "manufacturer", 0x1023: "model_name", 0x1024: "model_number",
    0x103B: "rf_bands", 0x1042: "serial", 0x1047: "uuid",
    0x1054: "primary_device_type", 0x1056: "response_type", 0x1012: "device_type",
    0x103A: "os_version", 0x1049: "vendor_ext",
}


def _phy_from_bss_type(t):
    try:
        return _PHY_NAMES.get(int(t), "")
    except Exception:
        return ""


def _wifi_gen_from_flags(phy="", ht=False, vht=False, he=False, eht=False):
    p = _norm(phy)
    if eht or "11be" in p or "wi-fi 7" in p:
        return "Wi-Fi 7 (802.11be)"
    if he or "11ax" in p or "wi-fi 6" in p:
        return "Wi-Fi 6/6E (802.11ax)"
    if vht or "11ac" in p or "wi-fi 5" in p:
        return "Wi-Fi 5 (802.11ac)"
    if ht or "11n" in p or "wi-fi 4" in p:
        return "Wi-Fi 4 (802.11n)"
    if "11a" in p or "11g" in p:
        return "802.11a/g (legado)"
    if "11b" in p:
        return "802.11b (legado)"
    return ""


def _parse_rates_list(val: str):
    rates = []
    for m in re.finditer(r"\d+(?:[.,]\d+)?", str(val or "")):
        try:
            r = float(m.group(0).replace(",", "."))
            if r > 0 and r not in rates:
                rates.append(r)
        except Exception:
            pass
    return sorted(rates)


def _parse_rate_mbps(val: str):
    m = re.search(r"(\d+(?:[.,]\d+)?)", str(val or ""))
    if not m:
        return None
    try:
        return float(m.group(1).replace(",", "."))
    except Exception:
        return None


def _parse_rsn_ie(data: bytes):
    out = {
        "version": None, "group_cipher": "", "pairwise": [], "akms": [], "akm_names": [],
        "rsn_caps": 0, "mfpr": False, "mfpc": False, "pmf": "desconhecido",
        "wpa3": False, "wpa2": False, "enterprise": False, "owe": False, "ft": False,
        "cipher": "", "enc": "WPA2",
    }
    if len(data) < 2:
        return out
    out["version"] = int.from_bytes(data[0:2], "little")
    pos = 2
    if pos + 4 <= len(data):
        out["group_cipher"] = _CIPHER_NAMES.get(data[pos + 3], "0x%02x" % data[pos + 3])
        pos += 4
    if pos + 2 <= len(data):
        n = int.from_bytes(data[pos:pos + 2], "little")
        pos += 2
        for _ in range(min(n, 16)):
            if pos + 4 > len(data):
                break
            out["pairwise"].append(_CIPHER_NAMES.get(data[pos + 3], "0x%02x" % data[pos + 3]))
            pos += 4
    if pos + 2 <= len(data):
        n = int.from_bytes(data[pos:pos + 2], "little")
        pos += 2
        for _ in range(min(n, 16)):
            if pos + 4 > len(data):
                break
            oui = data[pos:pos + 3]
            typ = data[pos + 3]
            pos += 4
            out["akms"].append(typ)
            if oui == b"\x00\x0f\xac":
                out["akm_names"].append(_AKM_NAMES.get(typ, "AKM-%d" % typ))
            else:
                out["akm_names"].append("%s:%d" % (oui.hex(":"), typ))
    if pos + 2 <= len(data):
        caps = int.from_bytes(data[pos:pos + 2], "little")
        out["rsn_caps"] = caps
        out["mfpr"] = bool(caps & 0x0040)
        out["mfpc"] = bool(caps & 0x0080)
        if out["mfpr"]:
            out["pmf"] = "obrigatorio"
        elif out["mfpc"]:
            out["pmf"] = "opcional"
        else:
            out["pmf"] = "desligado"
    akms = set(out["akms"])
    out["wpa3"] = bool(akms & {8, 9, 11, 12, 13, 14, 15, 16, 17, 18})
    out["wpa2"] = bool(akms & {1, 2, 3, 4, 5, 6})
    out["enterprise"] = bool(akms & {1, 3, 5, 11, 12, 13, 14, 15, 16, 17})
    out["owe"] = 18 in akms
    out["ft"] = bool(akms & {3, 4, 9, 13, 16, 17})
    ciphers = []
    for c in [out["group_cipher"]] + out["pairwise"]:
        if c and c not in ciphers:
            ciphers.append(c)
    out["cipher"] = "/".join(ciphers)
    if out["owe"] and not (akms & {1, 2, 3, 4, 5, 6, 8, 9, 11, 12, 13, 14, 15, 16, 17}):
        out["enc"] = "WPA3 (OWE)"
    elif akms & {8, 9, 11, 12}:
        if out["enterprise"]:
            out["enc"] = "WPA3-Enterprise"
        elif akms & {2, 4, 6}:
            out["enc"] = "WPA2/WPA3"
        else:
            out["enc"] = "WPA3"
    elif out["enterprise"]:
        out["enc"] = "WPA2-Enterprise"
    else:
        out["enc"] = "WPA2"
    return out


def _parse_wpa_ie(data: bytes):
    out = {
        "version": None, "group_cipher": "", "pairwise": [], "akms": [], "akm_names": [],
        "cipher": "", "enc": "WPA",
    }
    if len(data) < 2:
        return out
    out["version"] = int.from_bytes(data[0:2], "little")
    pos = 2
    if pos + 4 <= len(data):
        out["group_cipher"] = _CIPHER_NAMES.get(data[pos + 3], "0x%02x" % data[pos + 3])
        pos += 4
    if pos + 2 <= len(data):
        n = int.from_bytes(data[pos:pos + 2], "little")
        pos += 2
        for _ in range(min(n, 16)):
            if pos + 4 > len(data):
                break
            out["pairwise"].append(_CIPHER_NAMES.get(data[pos + 3], "0x%02x" % data[pos + 3]))
            pos += 4
    if pos + 2 <= len(data):
        n = int.from_bytes(data[pos:pos + 2], "little")
        pos += 2
        for _ in range(min(n, 16)):
            if pos + 4 > len(data):
                break
            typ = data[pos + 3]
            pos += 4
            out["akms"].append(typ)
            out["akm_names"].append(_AKM_NAMES.get(typ, "AKM-%d" % typ))
    ciphers = []
    for c in [out["group_cipher"]] + out["pairwise"]:
        if c and c not in ciphers:
            ciphers.append(c)
    out["cipher"] = "/".join(ciphers)
    return out


def _parse_wps_ie(data: bytes):
    info = {}
    pos = 0
    n = len(data)
    while pos + 4 <= n:
        typ = int.from_bytes(data[pos:pos + 2], "big")
        ln = int.from_bytes(data[pos + 2:pos + 4], "big")
        pos += 4
        if pos + ln > n:
            break
        val = data[pos:pos + ln]
        pos += ln
        name = _WPS_ATTRS.get(typ)
        if not name:
            continue
        if typ == 0x1044:
            info["state"] = {1: "nao_configurado", 2: "configurado"}.get(
                val[0] if val else 0, str(val[0] if val else ""))
        elif typ == 0x1057:
            info["locked"] = bool(val[0]) if val else False
        elif typ == 0x104A:
            info["version"] = ("%d.%d" % (val[0], val[1])) if len(val) >= 2 else ""
        elif typ == 0x103B:
            info["rf_bands"] = int.from_bytes(val[:2], "big") if len(val) >= 2 else 0
        elif typ in (0x1054, 0x1056, 0x1012):
            info[name] = val.hex()
        else:
            try:
                info[name] = _clean_text(val.decode("utf-8", errors="replace"), 80)
            except Exception:
                info[name] = ""
    return info


def _parse_wifi_ies(ie_bytes: bytes):
    info = {
        "ssid": None, "hidden": None, "ds_channel": 0, "country": "", "bss_load": None,
        "wps": False, "wps_info": {}, "wmm": False, "passpoint": False,
        "roaming_11r": False, "mobility_domain": "", "roaming_11k": False,
        "neighbor_report": False, "roaming_11v": False, "ht": False, "ht_40mhz": False,
        "vht": False, "vht_width": 0, "he": False, "eht": False, "width_mhz": 0,
        "rates_mbps": [], "rsn": None, "wpa": None, "ie_ids": [],
    }
    if not ie_bytes:
        return info
    pos = 0
    n = len(ie_bytes)
    while pos + 2 <= n:
        eid = ie_bytes[pos]
        elen = ie_bytes[pos + 1]
        pos += 2
        if pos + elen > n:
            break
        data = ie_bytes[pos:pos + elen]
        pos += elen
        info["ie_ids"].append(eid)
        if eid == 0:
            ssid = _clean_ssid(data.decode("utf-8", errors="replace"), 64)
            info["ssid"] = ssid
            info["hidden"] = (ssid == "")
        elif eid in (1, 50):
            for b in data:
                rate = (b & 0x7F) * 0.5
                if rate > 0 and rate not in info["rates_mbps"]:
                    info["rates_mbps"].append(rate)
        elif eid == 3 and data:
            info["ds_channel"] = data[0]
        elif eid == 7 and len(data) >= 2:
            info["country"] = _clean_text(data[0:2].decode("ascii", errors="ignore"), 2).upper()
        elif eid == 11 and len(data) >= 3:
            stations = int.from_bytes(data[0:2], "little")
            util = data[2]
            avail = int.from_bytes(data[3:5], "little") if len(data) >= 5 else 0
            info["bss_load"] = {
                "stations": stations,
                "utilization_pct": int(round(util * 100.0 / 255.0)),
                "utilization_raw": util,
                "available_admission": avail,
            }
        elif eid == 45 and len(data) >= 2:
            info["ht"] = True
            cap = int.from_bytes(data[0:2], "little")
            info["ht_40mhz"] = bool(cap & 0x0002)
        elif eid == 61 and len(data) >= 2:
            info["ht"] = True
            if data[1] in (1, 3):
                info["ht_40mhz"] = True
        elif eid == 48:
            info["rsn"] = _parse_rsn_ie(data)
        elif eid == 54 and len(data) >= 3:
            info["roaming_11r"] = True
            info["mobility_domain"] = data[0:2].hex().upper()
        elif eid == 70 and len(data) >= 1:
            info["roaming_11k"] = True
            info["neighbor_report"] = bool(data[0] & 0x02)
        elif eid == 127 and len(data) >= 3:
            info["roaming_11v"] = bool(data[2] & 0x08)
        elif eid == 191 and len(data) >= 4:
            info["vht"] = True
            cap = int.from_bytes(data[0:4], "little")
            if cap & 0x00000004:
                info["vht_width"] = 160
        elif eid == 192 and len(data) >= 1:
            info["vht"] = True
            w = data[0]
            if w == 1:
                info["width_mhz"] = 80
            elif w == 2:
                info["width_mhz"] = 160
            elif w == 3:
                info["width_mhz"] = 160
            elif w == 0 and info["ht_40mhz"]:
                info["width_mhz"] = 40
        elif eid == 221 and len(data) >= 4:
            oui = data[0:3]
            typ = data[3]
            body = data[4:]
            if oui == b"\x00\x50\xf2" and typ == 1:
                info["wpa"] = _parse_wpa_ie(body)
            elif oui == b"\x00\x50\xf2" and typ == 2:
                info["wmm"] = True
            elif oui == b"\x00\x50\xf2" and typ == 4:
                info["wps"] = True
                info["wps_info"] = _parse_wps_ie(body)
            elif oui == b"\x50\x6f\x9a" and typ in (0x10, 0x11, 0x12, 0x16, 0x17):
                info["passpoint"] = True
        elif eid == 255 and len(data) >= 1:
            ext = data[0]
            body = data[1:]
            if ext == 35:
                info["he"] = True
            elif ext == 36:
                info["he"] = True
                if len(body) >= 6:
                    he_ops = int.from_bytes(body[0:3], "little")
                    off = 6
                    if he_ops & 0x4000 and len(body) >= off + 3:
                        w = body[off]
                        if w == 1:
                            info["width_mhz"] = max(info["width_mhz"], 80)
                        elif w in (2, 3):
                            info["width_mhz"] = max(info["width_mhz"], 160)
                        elif w == 0 and info["ht_40mhz"]:
                            info["width_mhz"] = max(info["width_mhz"], 40)
                        off += 3
                    if he_ops & 0x8000 and len(body) >= off + 1:
                        off += 1
                    if he_ops & 0x20000 and len(body) >= off + 5:
                        ctrl = body[off + 1]
                        w6 = ctrl & 0x03
                        if w6 == 1:
                            info["width_mhz"] = max(info["width_mhz"], 40)
                        elif w6 == 2:
                            info["width_mhz"] = max(info["width_mhz"], 80)
                        elif w6 == 3:
                            info["width_mhz"] = max(info["width_mhz"], 160)
            elif ext == 106:
                info["eht"] = True
                if len(body) >= 2 and (body[0] & 0x01):
                    w = body[1] & 0x07
                    width_map = {1: 40, 2: 80, 3: 160, 4: 320}
                    if w in width_map:
                        info["width_mhz"] = max(info["width_mhz"], width_map[w])
            elif ext == 108:
                info["eht"] = True
    return info


def _parse_netsh_networks(out: str):
    aps = []
    ssid = ""
    hidden = False
    auth = ""
    enc = ""
    net_type = ""
    band = ""
    basic_rates = []
    other_rates = []
    current = None
    for raw in out.splitlines():
        line = raw.rstrip()
        m = re.match(r"^\s*BSSID\s+(\d+)\s*:\s*([0-9A-Fa-f:\-]{17})\s*$", line, re.I)
        if m:
            bssid = m.group(2).replace("-", ":").upper()
            all_rates = sorted(set(basic_rates + other_rates))
            current = {
                "ssid": ssid if ssid else "(oculta)",
                "bssid": bssid,
                "hidden": hidden,
                "enc": auth_norm(auth),
                "cipher": enc,
                "signal_pct": None,
                "rssi": None,
                "ch": 0,
                "radio": "",
                "band": band,
                "network_type": net_type,
                "rates_mbps": all_rates,
                "max_rate_mbps": max(all_rates) if all_rates else None,
            }
            aps.append(current)
            continue
        m = re.match(r"^\s*SSID\s+(\d+)\s*:\s*(.*)$", line, re.I)
        if m:
            ssid = _clean_ssid(m.group(2).strip(), 64)
            hidden = (ssid == "")
            auth = ""
            enc = ""
            net_type = ""
            band = ""
            basic_rates = []
            other_rates = []
            current = None
            continue
        if ":" not in line:
            continue
        k, v = line.split(":", 1)
        key = _norm(k)
        val = v.strip()
        if key in ("authentication", "autenticacao"):
            auth = val
            if current is not None:
                current["enc"] = auth_norm(auth)
        elif key in ("encryption", "cifra", "criptografia"):
            enc = val
            if current is not None:
                current["cipher"] = enc
        elif key in ("network type", "tipo de rede"):
            net_type = _clean_text(val, 40)
            if current is not None:
                current["network_type"] = net_type
        elif key in ("band", "banda"):
            band = _clean_text(val, 20)
            if current is not None:
                current["band"] = band
        elif key in ("basic rates (mbps)", "taxas basicas (mbps)"):
            basic_rates = _parse_rates_list(val)
            if current is not None:
                all_rates = sorted(set(basic_rates + other_rates))
                current["rates_mbps"] = all_rates
                current["max_rate_mbps"] = max(all_rates) if all_rates else None
        elif key in ("other rates (mbps)", "outras taxas (mbps)"):
            other_rates = _parse_rates_list(val)
            if current is not None:
                all_rates = sorted(set(basic_rates + other_rates))
                current["rates_mbps"] = all_rates
                current["max_rate_mbps"] = max(all_rates) if all_rates else None
        elif current is not None:
            if key in ("signal", "sinal"):
                pct = _parse_pct(val)
                current["signal_pct"] = pct
                if pct is not None:
                    current["rssi"] = signal_to_rssi(pct)
            elif key in ("channel", "canal"):
                ch = _parse_int(val)
                if ch is not None:
                    current["ch"] = ch
            elif key in ("radio type", "tipo de radio"):
                current["radio"] = _clean_text(val, 40)
    return [a for a in aps if a.get("ch") and a.get("bssid")]


def _merge_wifi_ap(base, extra):
    out = dict(base or {})
    for k, v in (extra or {}).items():
        if v is None or v == "" or v == [] or v == {}:
            continue
        if k == "ssid" and out.get(k) and out.get(k) != "(oculta)" and v == "(oculta)":
            continue
        if k == "enc" and out.get("enc") and out.get("enc") != "DESCONHECIDA" and v == "DESCONHECIDA":
            continue
        out[k] = v
    return out


def _windows_wlanapi_scan():
    meta = {"tool": "wlanapi", "interface": "", "adapter": "", "notes": ""}
    if not IS_WINDOWS:
        return [], "wlanapi apenas no Windows", "", meta
    try:
        import ctypes
        from ctypes import wintypes
    except Exception as exc:
        return [], "ctypes indisponivel: " + str(exc), "", meta
    try:
        wlanapi = ctypes.WinDLL("wlanapi", use_last_error=True)
    except Exception as exc:
        return [], "wlanapi.dll indisponivel: " + str(exc), "", meta

    DWORD = wintypes.DWORD
    HANDLE = wintypes.HANDLE

    class GUID(ctypes.Structure):
        _fields_ = [
            ("Data1", ctypes.c_ulong), ("Data2", ctypes.c_ushort),
            ("Data3", ctypes.c_ushort), ("Data4", ctypes.c_ubyte * 8),
        ]

    class DOT11_SSID(ctypes.Structure):
        _fields_ = [("uSSIDLength", ctypes.c_ulong), ("ucSSID", ctypes.c_ubyte * 32)]

    class WLAN_RATE_SET(ctypes.Structure):
        _fields_ = [("uRateSetLength", ctypes.c_ulong), ("usRateSet", ctypes.c_ushort * 126)]

    class WLAN_BSS_ENTRY(ctypes.Structure):
        _fields_ = [
            ("dot11Ssid", DOT11_SSID),
            ("uPhyId", ctypes.c_ulong),
            ("dot11Bssid", ctypes.c_ubyte * 6),
            ("dot11BssType", ctypes.c_int),
            ("dot11BssPhyType", ctypes.c_int),
            ("lRssi", ctypes.c_long),
            ("uLinkQuality", ctypes.c_ulong),
            ("bInRegDomain", ctypes.c_ubyte),
            ("usBeaconPeriod", ctypes.c_ushort),
            ("ullTimestamp", ctypes.c_ulonglong),
            ("ullHostTimestamp", ctypes.c_ulonglong),
            ("usCapabilityInformation", ctypes.c_ushort),
            ("ulChCenterFrequency", ctypes.c_ulong),
            ("wlanRateSet", WLAN_RATE_SET),
            ("ulIeOffset", ctypes.c_ulong),
            ("ulIeSize", ctypes.c_ulong),
        ]

    try:
        wlanapi.WlanOpenHandle.argtypes = [DWORD, ctypes.c_void_p, ctypes.POINTER(DWORD), ctypes.POINTER(HANDLE)]
        wlanapi.WlanOpenHandle.restype = DWORD
        wlanapi.WlanCloseHandle.argtypes = [HANDLE, ctypes.c_void_p]
        wlanapi.WlanCloseHandle.restype = DWORD
        wlanapi.WlanEnumInterfaces.argtypes = [HANDLE, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]
        wlanapi.WlanEnumInterfaces.restype = DWORD
        wlanapi.WlanFreeMemory.argtypes = [ctypes.c_void_p]
        wlanapi.WlanFreeMemory.restype = None
        wlanapi.WlanScan.argtypes = [HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p]
        wlanapi.WlanScan.restype = DWORD
        wlanapi.WlanGetNetworkBssList.argtypes = [
            HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int,
            wintypes.BOOL, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p),
        ]
        wlanapi.WlanGetNetworkBssList.restype = DWORD
    except Exception as exc:
        return [], "Falha ao configurar wlanapi: " + str(exc), "", meta

    negotiated = DWORD()
    handle = HANDLE()
    rc = wlanapi.WlanOpenHandle(2, None, ctypes.byref(negotiated), ctypes.byref(handle))
    if rc != 0:
        return [], "WlanOpenHandle retornou erro %d" % rc, "", meta

    iface_ptr = ctypes.c_void_p()
    aps = []
    try:
        rc = wlanapi.WlanEnumInterfaces(handle, None, ctypes.byref(iface_ptr))
        if rc != 0 or not iface_ptr.value:
            return [], "WlanEnumInterfaces retornou erro %d" % rc, "", meta
        iface_count = ctypes.c_ulong.from_address(iface_ptr.value).value
        iface_size = 532
        items = []
        for i in range(min(iface_count, 8)):
            addr = iface_ptr.value + 8 + i * iface_size
            desc = ctypes.wstring_at(addr + 16, 256).split("\x00", 1)[0]
            state = ctypes.c_int.from_address(addr + 528).value
            items.append((addr, desc, state))
        for addr, desc, state in items:
            if desc and not meta["adapter"]:
                meta["adapter"] = _clean_text(desc, 80)
            if desc and not meta["interface"]:
                meta["interface"] = _clean_text(desc, 60)
            try:
                wlanapi.WlanScan(handle, ctypes.c_void_p(addr), None, None, None)
            except Exception:
                pass
        if items:
            time.sleep(1.2)
        seen = set()
        entry_size = ctypes.sizeof(WLAN_BSS_ENTRY)
        for addr, desc, state in items:
            bss_ptr = ctypes.c_void_p()
            rc2 = wlanapi.WlanGetNetworkBssList(
                handle, ctypes.c_void_p(addr), None, 3, False, None, ctypes.byref(bss_ptr))
            if rc2 != 0 or not bss_ptr.value:
                continue
            try:
                total = ctypes.c_ulong.from_address(bss_ptr.value).value
                n = ctypes.c_ulong.from_address(bss_ptr.value + 4).value
                limit = bss_ptr.value + max(total, 8 + n * entry_size)
                for idx in range(min(n, 512)):
                    entry_addr = bss_ptr.value + 8 + idx * entry_size
                    if entry_addr + entry_size > limit:
                        break
                    e = WLAN_BSS_ENTRY.from_address(entry_addr)
                    bssid = ":".join("%02X" % b for b in bytes(e.dot11Bssid))
                    if not re.match(r"^([0-9A-F]{2}:){5}[0-9A-F]{2}$", bssid) or bssid in seen:
                        continue
                    seen.add(bssid)
                    ssid_len = min(int(e.dot11Ssid.uSSIDLength), 32)
                    raw_ssid = bytes(e.dot11Ssid.ucSSID[:ssid_len])
                    ssid = _clean_ssid(raw_ssid.decode("utf-8", errors="replace"), 64)
                    hidden = not bool(ssid)
                    freq_mhz = int(round(int(e.ulChCenterFrequency) / 1000.0))
                    ch = _freq_to_channel(freq_mhz)
                    band = _freq_to_band(freq_mhz)
                    ie_bytes = b""
                    if e.ulIeSize and e.ulIeOffset:
                        ie_start = entry_addr + int(e.ulIeOffset)
                        if ie_start + int(e.ulIeSize) <= limit:
                            ie_bytes = ctypes.string_at(ie_start, int(e.ulIeSize))
                    ie = _parse_wifi_ies(ie_bytes)
                    if ie.get("ssid") is not None:
                        ssid = ie["ssid"] or ""
                        hidden = (ssid == "")
                    if not ch and ie.get("ds_channel") and band == "2.4 GHz":
                        ch = int(ie["ds_channel"])
                    rssi = int(e.lRssi)
                    link_q = int(e.uLinkQuality)
                    signal_pct = link_q if 0 <= link_q <= 100 else wifi_quality_pct(rssi)
                    cap = int(e.usCapabilityInformation)
                    privacy = bool(cap & 0x0010)
                    rsn = ie.get("rsn")
                    wpa = ie.get("wpa")
                    if rsn and rsn.get("enc"):
                        enc = rsn["enc"]
                    elif wpa and wpa.get("enc"):
                        enc = wpa["enc"]
                    elif privacy:
                        enc = "WEP"
                    else:
                        enc = "ABERTA"
                    cipher = ""
                    if rsn and rsn.get("cipher"):
                        cipher = rsn["cipher"]
                    elif wpa and wpa.get("cipher"):
                        cipher = wpa["cipher"]
                    security_flags = []
                    for nm in ((rsn or {}).get("akm_names") or []) + ((wpa or {}).get("akm_names") or []):
                        if nm and nm not in security_flags:
                            security_flags.append(nm)
                    akms = []
                    for a in ((rsn or {}).get("akms") or []) + ((wpa or {}).get("akms") or []):
                        if a not in akms:
                            akms.append(a)
                    pmf = (rsn or {}).get("pmf") or "desconhecido"
                    wpa3 = bool((rsn or {}).get("wpa3"))
                    wpa2 = bool((rsn or {}).get("wpa2"))
                    owe = bool((rsn or {}).get("owe"))
                    enterprise = bool((rsn or {}).get("enterprise"))
                    wpa_legacy = bool(wpa)
                    roaming_11r = bool(ie.get("roaming_11r") or (rsn or {}).get("ft"))
                    rates = []
                    rs = e.wlanRateSet
                    rcnt = min(int(rs.uRateSetLength), 126)
                    for j in range(rcnt):
                        try:
                            rv = round(float(rs.usRateSet[j]) * 0.5, 1)
                            if rv > 0 and rv not in rates:
                                rates.append(rv)
                        except Exception:
                            pass
                    for rv in ie.get("rates_mbps") or []:
                        rv = round(float(rv), 1)
                        if rv > 0 and rv not in rates:
                            rates.append(rv)
                    rates.sort()
                    width = int(ie.get("width_mhz") or 0)
                    if not width:
                        if ie.get("vht_width"):
                            width = int(ie["vht_width"])
                        elif ie.get("ht_40mhz"):
                            width = 40
                        else:
                            width = 20
                    phy = _phy_from_bss_type(e.dot11BssPhyType)
                    if not phy:
                        if ie.get("eht"):
                            phy = "802.11be (Wi-Fi 7)"
                        elif ie.get("he"):
                            phy = "802.11ax (Wi-Fi 6/6E)"
                        elif ie.get("vht"):
                            phy = "802.11ac (Wi-Fi 5)"
                        elif ie.get("ht"):
                            phy = "802.11n (Wi-Fi 4)"
                    wifi_gen = _wifi_gen_from_flags(
                        phy, ht=bool(ie.get("ht")), vht=bool(ie.get("vht")),
                        he=bool(ie.get("he")), eht=bool(ie.get("eht")))
                    bss_type = {1: "infrastructure", 2: "ad-hoc"}.get(int(e.dot11BssType), str(int(e.dot11BssType)))
                    wps_info = ie.get("wps_info") or {}
                    ap = {
                        "ssid": ssid or "(oculta)",
                        "bssid": bssid,
                        "hidden": hidden,
                        "enc": enc,
                        "cipher": cipher,
                        "signal_pct": signal_pct,
                        "rssi": rssi,
                        "ch": ch,
                        "radio": phy,
                        "phy": phy,
                        "wifi_gen": wifi_gen,
                        "band": band,
                        "freq_mhz": freq_mhz,
                        "width_mhz": width,
                        "security_flags": security_flags,
                        "akms": akms,
                        "pmf": pmf,
                        "wpa3": wpa3,
                        "wpa2": wpa2,
                        "wpa": wpa_legacy,
                        "owe": owe,
                        "enterprise": enterprise,
                        "wps": bool(ie.get("wps")),
                        "wps_info": wps_info,
                        "wps_locked": bool(wps_info.get("locked")),
                        "roaming_11r": roaming_11r,
                        "roaming_11k": bool(ie.get("roaming_11k")),
                        "roaming_11v": bool(ie.get("roaming_11v")),
                        "neighbor_report": bool(ie.get("neighbor_report")),
                        "mobility_domain": ie.get("mobility_domain") or "",
                        "wmm": bool(ie.get("wmm")),
                        "bss_load": ie.get("bss_load"),
                        "country": ie.get("country") or "",
                        "passpoint": bool(ie.get("passpoint")),
                        "max_rate_mbps": max(rates) if rates else None,
                        "rates_mbps": rates,
                        "beacon_interval_ms": round(int(e.usBeaconPeriod) * 1.024, 1),
                        "link_quality": link_q,
                        "bss_type": bss_type,
                        "in_reg_domain": bool(e.bInRegDomain),
                        "capabilities": cap,
                        "ie_ids": ie.get("ie_ids") or [],
                        "ie_count": len(ie.get("ie_ids") or []),
                        "ht_40mhz": bool(ie.get("ht_40mhz")),
                        "vht": bool(ie.get("vht")),
                        "he": bool(ie.get("he")),
                        "eht": bool(ie.get("eht")),
                    }
                    aps.append(ap)
            finally:
                try:
                    wlanapi.WlanFreeMemory(bss_ptr)
                except Exception:
                    pass
    finally:
        if iface_ptr.value:
            try:
                wlanapi.WlanFreeMemory(iface_ptr)
            except Exception:
                pass
        try:
            wlanapi.WlanCloseHandle(handle, None)
        except Exception:
            pass
    if not aps:
        return [], "WlanGetNetworkBssList nao retornou redes", "", meta
    meta["notes"] = "WLAN API (IEs completos: PMF/WPS/802.11r/k/v/HT/VHT/HE/EHT)"
    return aps, "", "", meta


def _windows_wifi_scan():
    rc, out = _run(["netsh", "wlan", "show", "networks", "mode=bssid"], 12)
    nerr = _windows_wifi_error(out)
    netsh_aps = []
    if not nerr:
        if rc == 0 and out.strip():
            netsh_aps = _parse_netsh_networks(out)
        elif rc != 0 and not out.strip():
            nerr = ("Falha ao executar netsh wlan show networks.", "Verifique o servico WLAN AutoConfig.")
    wlan_aps, werr, whint, wmeta = _windows_wlanapi_scan()
    merged = {}
    for ap in netsh_aps:
        b = ap.get("bssid", "")
        if b:
            merged[b] = dict(ap)
    for ap in wlan_aps:
        b = ap.get("bssid", "")
        if not b:
            continue
        if b in merged:
            merged[b] = _merge_wifi_ap(merged[b], ap)
        else:
            merged[b] = dict(ap)
    aps = list(merged.values())
    for ap in aps:
        if not ap.get("band"):
            ap["band"] = _channel_to_band(int(ap.get("ch") or 0), "", ap.get("freq_mhz") or 0)
        if not ap.get("freq_mhz"):
            ap["freq_mhz"] = _channel_to_freq(int(ap.get("ch") or 0), ap.get("band") or "")
    meta = {
        "tool": "", "platform": platform.system(),
        "interface": wmeta.get("interface", ""), "adapter": wmeta.get("adapter", ""),
        "notes": "",
    }
    if aps:
        if netsh_aps and wlan_aps:
            meta["tool"] = "wlanapi+netsh"
            meta["notes"] = "WLAN API (IEs completos) + netsh"
        elif wlan_aps:
            meta["tool"] = "wlanapi"
            meta["notes"] = wmeta.get("notes", "")
        else:
            meta["tool"] = "netsh"
            meta["notes"] = "netsh wlan show networks mode=bssid"
        if not meta["interface"]:
            meta["interface"] = "Wi-Fi"
        return aps, "", "", meta
    if nerr:
        return [], nerr[0], nerr[1], meta
    if werr and not netsh_aps and rc != 0:
        return [], werr, whint, meta
    return [], "", "", meta
def _split_nmcli(line: str):
    parts = []
    cur = []
    esc = False
    for ch in line:
        if esc:
            cur.append(ch)
            esc = False
        elif ch == "\\":
            esc = True
        elif ch == ":":
            parts.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
    parts.append("".join(cur))
    return parts


def _linux_current_wifi():
    info = {
        "connected": False, "ssid": "", "bssid": "", "channel": 0,
        "signal_pct": None, "rssi": None, "auth": "DESCONHECIDA", "cipher": "",
        "radio": "", "interface": "", "description": "", "error": "", "hint": "",
    }
    if shutil.which("nmcli"):
        rc, out = _run(["nmcli", "-t", "-f", "IN-USE,SSID,BSSID,CHAN,SIGNAL,SECURITY", "device", "wifi", "list", "--rescan", "yes"], 12)
        if rc == 0:
            for line in out.splitlines():
                parts = _split_nmcli(line)
                if len(parts) < 6:
                    continue
                in_use, ssid, bssid, chan, signal, security = parts[:6]
                if in_use.strip() != "*":
                    continue
                info["connected"] = True
                info["ssid"] = _clean_text(ssid, 64)
                info["bssid"] = bssid.replace("-", ":").upper()
                ch = _parse_int(chan)
                if ch is not None:
                    info["channel"] = ch
                sig = _parse_int(signal)
                if sig is not None:
                    info["signal_pct"] = max(0, min(100, sig))
                    info["rssi"] = signal_to_rssi(sig)
                info["auth"] = auth_norm(security)
                return info
    if shutil.which("iwgetid"):
        rc, out = _run(["iwgetid", "-r"], 4)
        if rc == 0 and out.strip():
            info["ssid"] = _clean_text(out.strip().splitlines()[0], 64)
            info["connected"] = True
    if shutil.which("iw"):
        rc, out = _run(["iw", "dev"], 4)
        iface = ""
        for line in out.splitlines():
            m = re.match(r"^\s*Interface\s+(\S+)", line)
            if m:
                iface = m.group(1)
                break
        if iface:
            info["interface"] = iface
            rc2, out2 = _run(["iw", "dev", iface, "link"], 4)
            if rc2 == 0:
                for line in out2.splitlines():
                    if "Connected to" in line:
                        m = re.search(r"([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})", line)
                        if m:
                            info["bssid"] = m.group(1).upper()
                            info["connected"] = True
                    elif line.strip().startswith("SSID:"):
                        info["ssid"] = _clean_text(line.split(":", 1)[1], 64)
                    elif line.strip().startswith("signal:"):
                        m = re.search(r"(-?\d+)", line)
                        if m:
                            info["rssi"] = int(m.group(1))
                            info["signal_pct"] = wifi_quality_pct(info["rssi"])
                    elif line.strip().startswith("freq:"):
                        m = re.search(r"(\d+)", line)
                        if m:
                            info["channel"] = _freq_to_channel(m.group(1))
    if not info["ssid"]:
        info["error"] = "Nao foi possivel identificar a conexao Wi-Fi atual."
        info["hint"] = "Instale/use nmcli (NetworkManager) ou execute com permissao para ler iw."
    return info


def _nmcli_flags_parse(wpa_flags: str, rsn_flags: str):
    out = {
        "wpa": False, "wpa2": False, "wpa3": False, "owe": False, "enterprise": False,
        "ft": False, "pmf": "desconhecido", "cipher": "", "akms": [], "security_flags": [],
    }
    ciphers = []
    akms = []
    flags = []
    for raw, is_rsn in ((wpa_flags, False), (rsn_flags, True)):
        toks = [t for t in re.split(r"[\s,]+", str(raw or "").strip().lower()) if t]
        if not toks:
            continue
        for t in toks:
            if t not in flags:
                flags.append(t)
            if t.startswith("pairwise_") or t.startswith("group_"):
                c = t.split("_", 1)[1].upper().replace("_", "-")
                if c == "CCMP":
                    c = "CCMP-128"
                elif c == "GCMP":
                    c = "GCMP-128"
                if c not in ciphers:
                    ciphers.append(c)
            elif t in ("psk", "psk-sha256", "psk2"):
                if "PSK" not in akms:
                    akms.append("PSK")
                if is_rsn:
                    out["wpa2"] = True
                else:
                    out["wpa"] = True
            elif t == "sae" or t.startswith("sae-"):
                if "SAE" not in akms:
                    akms.append("SAE")
                out["wpa3"] = True
            elif t == "owe":
                if "OWE" not in akms:
                    akms.append("OWE")
                out["owe"] = True
                out["wpa3"] = True
            elif t == "802.1x" or t.startswith("802.1x-"):
                if "802.1X" not in akms:
                    akms.append("802.1X")
                out["enterprise"] = True
                if is_rsn:
                    out["wpa2"] = True
            elif t.startswith("ft-"):
                out["ft"] = True
                if "ft" not in flags:
                    flags.append("ft")
            elif t in ("mfpr", "pmf_required", "mfp-required"):
                out["pmf"] = "obrigatorio"
            elif t in ("mfpc", "pmf_capable", "mfp-capable"):
                if out["pmf"] != "obrigatorio":
                    out["pmf"] = "opcional"
    out["cipher"] = "/".join(ciphers)
    out["akms"] = akms
    out["security_flags"] = akms + [f for f in flags if f in ("mfpr", "mfpc", "ft") and f not in akms]
    return out


def _linux_wifi_scan_nmcli():
    if not shutil.which("nmcli"):
        return None
    fields_full = "IN-USE,SSID,BSSID,CHAN,FREQ,RATE,SIGNAL,BAND,SECURITY,WPA-FLAGS,RSN-FLAGS"
    rc, out = _run(["nmcli", "-t", "-f", fields_full, "device", "wifi", "list", "--rescan", "yes"], 15)
    extended = True
    if rc != 0 or not out.strip():
        fields_basic = "IN-USE,SSID,BSSID,CHAN,SIGNAL,SECURITY"
        rc, out = _run(["nmcli", "-t", "-f", fields_basic, "device", "wifi", "list", "--rescan", "yes"], 15)
        extended = False
    if rc != 0:
        return None
    aps = []
    for line in out.splitlines():
        parts = _split_nmcli(line)
        if len(parts) < 6:
            continue
        if extended:
            while len(parts) < 11:
                parts.append("")
            _in_use, ssid, bssid, chan, freq_s, rate_s, signal_s, band_s, security, wpa_fl, rsn_fl = parts[:11]
        else:
            _in_use, ssid, bssid, chan, signal_s, security = parts[:6]
            freq_s = ""
            rate_s = ""
            band_s = ""
            wpa_fl = ""
            rsn_fl = ""
        bssid = bssid.replace("-", ":").upper()
        if not re.match(r"^([0-9A-F]{2}:){5}[0-9A-F]{2}$", bssid):
            continue
        ch = _parse_int(chan)
        freq_mhz = _parse_int(freq_s)
        if not ch and freq_mhz:
            ch = _freq_to_channel(freq_mhz)
        if not ch:
            continue
        band = _clean_text(band_s, 20)
        if not band and freq_mhz:
            band = _freq_to_band(freq_mhz)
        if not band:
            band = _channel_to_band(ch)
        if not freq_mhz:
            freq_mhz = _channel_to_freq(ch, band)
        sig = _parse_int(signal_s)
        sig_pct = max(0, min(100, sig)) if sig is not None else None
        rssi = signal_to_rssi(sig_pct) if sig_pct is not None else -100
        fl = _nmcli_flags_parse(wpa_fl, rsn_fl)
        enc = auth_norm(security)
        if fl["owe"] and not (fl["wpa2"] or fl["wpa"] or fl["enterprise"]):
            enc = "WPA3 (OWE)"
        elif fl["wpa3"]:
            if fl["enterprise"]:
                enc = "WPA3-Enterprise"
            elif fl["wpa2"]:
                enc = "WPA2/WPA3"
            else:
                enc = "WPA3"
        elif fl["enterprise"] and fl["wpa2"]:
            enc = "WPA2-Enterprise"
        elif fl["wpa2"]:
            enc = "WPA2"
        elif fl["wpa"]:
            enc = "WPA"
        elif enc == "DESCONHECIDA" and "wpa" in _norm(security):
            enc = auth_norm(security)
        rate = _parse_rate_mbps(rate_s)
        ssid_clean = _clean_ssid(ssid, 64)
        aps.append({
            "ssid": ssid_clean or "(oculta)",
            "bssid": bssid,
            "hidden": not bool(ssid_clean),
            "enc": enc,
            "cipher": fl["cipher"],
            "signal_pct": sig_pct,
            "rssi": rssi,
            "ch": ch,
            "radio": "",
            "band": band,
            "freq_mhz": freq_mhz,
            "max_rate_mbps": rate,
            "rates_mbps": [rate] if rate else [],
            "wpa3": fl["wpa3"],
            "wpa2": fl["wpa2"],
            "wpa": fl["wpa"],
            "owe": fl["owe"],
            "enterprise": fl["enterprise"],
            "roaming_11r": fl["ft"],
            "pmf": fl["pmf"],
            "akms": fl["akms"],
            "security_flags": fl["security_flags"],
        })
    return aps


def _parse_iw_scan_output(out: str):
    aps = []
    cur = None
    block = ""
    block_indent = 0

    def ensure(ap):
        if ap is None:
            return
        if "rsn" not in ap:
            ap["rsn"] = None
        if "wpa" not in ap:
            ap["wpa"] = None

    for raw in out.splitlines():
        line = raw.rstrip()
        m = re.match(r"^BSS\s+([0-9A-Fa-f:]{17})(?:\s+\(on\s+(\S+)\))?", line)
        if m:
            if cur:
                aps.append(cur)
            cur = {
                "ssid": "(oculta)", "bssid": m.group(1).upper(), "hidden": True,
                "enc": "DESCONHECIDA", "cipher": "", "signal_pct": None, "rssi": -100,
                "ch": 0, "radio": "", "band": "", "freq_mhz": 0, "width_mhz": 0,
                "rsn": None, "wpa": None, "wps": False, "wps_info": {}, "wps_locked": False,
                "roaming_11r": False, "roaming_11k": False, "roaming_11v": False,
                "neighbor_report": False, "mobility_domain": "", "country": "", "wmm": False,
                "bss_load": None, "ht": False, "ht_40mhz": False, "vht": False, "he": False,
                "eht": False, "rates_mbps": [], "beacon_interval_ms": None, "passpoint": False,
                "security_flags": [], "akms": [], "pmf": "desconhecido",
                "interface": m.group(2) or "",
            }
            block = ""
            block_indent = 0
            continue
        if cur is None:
            continue
        stripped = line.strip()
        if not stripped:
            continue
        indent = len(line) - len(line.lstrip())
        if indent > block_indent and block:
            # nested content of a block
            if block == "RSN":
                if stripped.startswith("* Version:"):
                    cur["rsn"] = cur["rsn"] or {"version": _parse_int(stripped), "group_cipher": "", "pairwise": [], "akms": [], "akm_names": [], "rsn_caps": 0, "mfpr": False, "mfpc": False, "pmf": "desconhecido", "wpa3": False, "wpa2": False, "enterprise": False, "owe": False, "ft": False, "cipher": "", "enc": "WPA2"}
                elif stripped.startswith("* Group cipher:"):
                    cur["rsn"] = cur["rsn"] or {"version": 1, "group_cipher": "", "pairwise": [], "akms": [], "akm_names": [], "rsn_caps": 0, "mfpr": False, "mfpc": False, "pmf": "desconhecido", "wpa3": False, "wpa2": False, "enterprise": False, "owe": False, "ft": False, "cipher": "", "enc": "WPA2"}
                    cur["rsn"]["group_cipher"] = _clean_text(stripped.split(":", 1)[1], 30).upper()
                elif stripped.startswith("* Pairwise ciphers:"):
                    cur["rsn"] = cur["rsn"] or {"version": 1, "group_cipher": "", "pairwise": [], "akms": [], "akm_names": [], "rsn_caps": 0, "mfpr": False, "mfpc": False, "pmf": "desconhecido", "wpa3": False, "wpa2": False, "enterprise": False, "owe": False, "ft": False, "cipher": "", "enc": "WPA2"}
                    cur["rsn"]["pairwise"] = [x.upper() for x in stripped.split(":", 1)[1].split() if x]
                elif stripped.startswith("* Authentication suites:"):
                    cur["rsn"] = cur["rsn"] or {"version": 1, "group_cipher": "", "pairwise": [], "akms": [], "akm_names": [], "rsn_caps": 0, "mfpr": False, "mfpc": False, "pmf": "desconhecido", "wpa3": False, "wpa2": False, "enterprise": False, "owe": False, "ft": False, "cipher": "", "enc": "WPA2"}
                    names = [x.upper() for x in stripped.split(":", 1)[1].split() if x]
                    cur["rsn"]["akm_names"] = names
                    for nm in names:
                        if nm in ("SAE", "FT/SAE", "FT-SAE"):
                            cur["rsn"]["wpa3"] = True
                        if nm in ("PSK", "FT/PSK", "FT-PSK", "PSK-SHA256"):
                            cur["rsn"]["wpa2"] = True
                        if "802.1X" in nm or "802.1x" in nm:
                            cur["rsn"]["enterprise"] = True
                        if nm == "OWE":
                            cur["rsn"]["owe"] = True
                            cur["rsn"]["wpa3"] = True
                        if nm.startswith("FT"):
                            cur["rsn"]["ft"] = True
                elif stripped.startswith("* Capabilities:"):
                    cur["rsn"] = cur["rsn"] or {"version": 1, "group_cipher": "", "pairwise": [], "akms": [], "akm_names": [], "rsn_caps": 0, "mfpr": False, "mfpc": False, "pmf": "desconhecido", "wpa3": False, "wpa2": False, "enterprise": False, "owe": False, "ft": False, "cipher": "", "enc": "WPA2"}
                    cap = stripped.split(":", 1)[1]
                    if "MFP-required" in cap or "MFPR" in cap:
                        cur["rsn"]["mfpr"] = True
                        cur["rsn"]["pmf"] = "obrigatorio"
                    elif "MFP-capable" in cap or "MFPC" in cap:
                        cur["rsn"]["mfpc"] = True
                        cur["rsn"]["pmf"] = "opcional"
            elif block == "WPA":
                if stripped.startswith("* Group cipher:"):
                    cur["wpa"] = cur["wpa"] or {"version": 1, "group_cipher": "", "pairwise": [], "akms": [], "akm_names": [], "cipher": "", "enc": "WPA"}
                    cur["wpa"]["group_cipher"] = _clean_text(stripped.split(":", 1)[1], 30).upper()
                elif stripped.startswith("* Pairwise ciphers:"):
                    cur["wpa"] = cur["wpa"] or {"version": 1, "group_cipher": "", "pairwise": [], "akms": [], "akm_names": [], "cipher": "", "enc": "WPA"}
                    cur["wpa"]["pairwise"] = [x.upper() for x in stripped.split(":", 1)[1].split() if x]
                elif stripped.startswith("* Authentication suites:"):
                    cur["wpa"] = cur["wpa"] or {"version": 1, "group_cipher": "", "pairwise": [], "akms": [], "akm_names": [], "cipher": "", "enc": "WPA"}
                    cur["wpa"]["akm_names"] = [x.upper() for x in stripped.split(":", 1)[1].split() if x]
            elif block == "WPS":
                if stripped.startswith("* Version:"):
                    cur["wps_info"]["version"] = _clean_text(stripped.split(":", 1)[1], 10)
                elif stripped.startswith("* AP setup locked:"):
                    raw_val = stripped.split(":", 1)[1].strip()
                    try:
                        val = int(raw_val, 16) if raw_val.lower().startswith("0x") else int(_parse_int(raw_val) or 0)
                    except Exception:
                        val = 0
                    cur["wps_locked"] = bool(val)
                    cur["wps_info"]["locked"] = bool(val)
                elif stripped.startswith("* Manufacturer:"):
                    cur["wps_info"]["manufacturer"] = _clean_text(stripped.split(":", 1)[1], 80)
                elif stripped.startswith("* Model:"):
                    cur["wps_info"]["model_name"] = _clean_text(stripped.split(":", 1)[1], 80)
                elif stripped.startswith("* Model Number:"):
                    cur["wps_info"]["model_number"] = _clean_text(stripped.split(":", 1)[1], 80)
                elif stripped.startswith("* Device name:"):
                    cur["wps_info"]["device_name"] = _clean_text(stripped.split(":", 1)[1], 80)
                elif stripped.startswith("* Config methods:"):
                    cur["wps_info"]["config_methods"] = _clean_text(stripped.split(":", 1)[1], 80)
            elif block == "BSS_LOAD":
                if stripped.startswith("* Stations:"):
                    cur["bss_load"] = cur["bss_load"] or {"stations": 0, "utilization_pct": 0, "utilization_raw": 0, "available_admission": 0}
                    cur["bss_load"]["stations"] = _parse_int(stripped.split(":", 1)[1]) or 0
                elif stripped.startswith("* Channel Utilization:"):
                    cur["bss_load"] = cur["bss_load"] or {"stations": 0, "utilization_pct": 0, "utilization_raw": 0, "available_admission": 0}
                    m2 = re.search(r"(\d+)\s*/\s*(\d+)", stripped)
                    if m2:
                        raw = int(m2.group(1))
                        den = int(m2.group(2)) or 255
                        cur["bss_load"]["utilization_raw"] = raw
                        cur["bss_load"]["utilization_pct"] = int(round(raw * 100.0 / den))
                elif stripped.startswith("* Available Admission Capacity:"):
                    cur["bss_load"] = cur["bss_load"] or {"stations": 0, "utilization_pct": 0, "utilization_raw": 0, "available_admission": 0}
                    cur["bss_load"]["available_admission"] = _parse_int(stripped.split(":", 1)[1]) or 0
            elif block == "VHT_OP":
                m2 = re.search(r"channel width:\s*(\d+)", stripped)
                if m2:
                    w = int(m2.group(1))
                    cur["width_mhz"] = max(cur.get("width_mhz") or 0, {0: 20, 1: 80, 2: 160, 3: 160}.get(w, 0))
            elif block == "HT_OP":
                if "secondary channel offset: above" in stripped or "secondary channel offset: below" in stripped:
                    cur["ht_40mhz"] = True
                    cur["width_mhz"] = max(cur.get("width_mhz") or 0, 40)
            elif block == "HE_OP":
                if "channel width" in stripped:
                    m2 = re.search(r"(\d+)\s*MHz", stripped)
                    if m2:
                        cur["width_mhz"] = max(cur.get("width_mhz") or 0, int(m2.group(1)))
                if "6 GHz" in stripped and "channel width" in stripped:
                    m2 = re.search(r"(\d+)\s*MHz", stripped)
                    if m2:
                        cur["width_mhz"] = max(cur.get("width_mhz") or 0, int(m2.group(1)))
            elif block == "EHT_OP":
                if "channel width" in stripped:
                    m2 = re.search(r"(\d+)\s*MHz", stripped)
                    if m2:
                        cur["width_mhz"] = max(cur.get("width_mhz") or 0, int(m2.group(1)))
            elif block == "EXT_CAP":
                if "BSS Transition" in stripped:
                    cur["roaming_11v"] = True
            elif block == "RM_CAP":
                if "Neighbor Report" in stripped:
                    cur["neighbor_report"] = True
            continue
        # top-level line inside BSS
        block = ""
        block_indent = indent
        if stripped.startswith("SSID:"):
            ssid = _clean_ssid(stripped.split(":", 1)[1], 64)
            if ssid:
                cur["ssid"] = ssid
                cur["hidden"] = False
        elif stripped.startswith("freq:"):
            freq_mhz = _parse_int(stripped.split(":", 1)[1]) or 0
            cur["freq_mhz"] = freq_mhz
            ch = _freq_to_channel(freq_mhz)
            if ch:
                cur["ch"] = ch
            cur["band"] = _freq_to_band(freq_mhz) or _channel_to_band(ch)
        elif stripped.startswith("signal:"):
            m2 = re.search(r"(-?\d+(?:\.\d+)?)", stripped)
            if m2:
                cur["rssi"] = int(round(float(m2.group(1))))
                cur["signal_pct"] = wifi_quality_pct(cur["rssi"])
        elif stripped.startswith("capability:"):
            if "Privacy" not in stripped and cur["enc"] == "DESCONHECIDA":
                cur["enc"] = "ABERTA"
        elif stripped.startswith("beacon interval:"):
            m2 = re.search(r"(\d+)", stripped)
            if m2:
                cur["beacon_interval_ms"] = round(int(m2.group(1)) * 1.024, 1)
        elif stripped.startswith("DS Parameter set:"):
            m2 = re.search(r"channel\s+(\d+)", stripped)
            if m2:
                cur["ds_channel"] = int(m2.group(1))
                if not cur["ch"]:
                    cur["ch"] = int(m2.group(1))
        elif stripped.startswith("Supported rates:") or stripped.startswith("Extended supported rates:"):
            for b in re.findall(r"(\d+(?:\.\d+)?)", stripped.split(":", 1)[1]):
                try:
                    rv = float(b)
                    if rv > 0 and rv not in cur["rates_mbps"]:
                        cur["rates_mbps"].append(rv)
                except Exception:
                    pass
        elif stripped.startswith("Country:"):
            m2 = re.search(r"Country:\s*([A-Za-z]{2})", stripped)
            if m2:
                cur["country"] = m2.group(1).upper()
        elif stripped.startswith("RSN:"):
            block = "RSN"
            block_indent = indent
            if cur["rsn"] is None:
                cur["rsn"] = {"version": 1, "group_cipher": "", "pairwise": [], "akms": [], "akm_names": [], "rsn_caps": 0, "mfpr": False, "mfpc": False, "pmf": "desconhecido", "wpa3": False, "wpa2": False, "enterprise": False, "owe": False, "ft": False, "cipher": "", "enc": "WPA2"}
        elif stripped.startswith("WPA:"):
            block = "WPA"
            block_indent = indent
            if cur["wpa"] is None:
                cur["wpa"] = {"version": 1, "group_cipher": "", "pairwise": [], "akms": [], "akm_names": [], "cipher": "", "enc": "WPA"}
        elif stripped.startswith("WPS:"):
            cur["wps"] = True
            block = "WPS"
            block_indent = indent
        elif stripped.startswith("WMM:"):
            cur["wmm"] = True
        elif stripped.startswith("BSS Load:"):
            block = "BSS_LOAD"
            block_indent = indent
        elif stripped.startswith("HT capabilities:"):
            cur["ht"] = True
        elif stripped.startswith("HT operation:"):
            cur["ht"] = True
            block = "HT_OP"
            block_indent = indent
        elif stripped.startswith("VHT capabilities:"):
            cur["vht"] = True
        elif stripped.startswith("VHT operation:"):
            cur["vht"] = True
            block = "VHT_OP"
            block_indent = indent
        elif stripped.startswith("HE capabilities:"):
            cur["he"] = True
        elif stripped.startswith("HE operation:"):
            cur["he"] = True
            block = "HE_OP"
            block_indent = indent
        elif stripped.startswith("EHT capabilities:"):
            cur["eht"] = True
        elif stripped.startswith("EHT operation:"):
            cur["eht"] = True
            block = "EHT_OP"
            block_indent = indent
        elif stripped.startswith("Mobility Domain:"):
            cur["roaming_11r"] = True
            m2 = re.search(r"([0-9a-fA-F]{4})", stripped)
            if m2:
                cur["mobility_domain"] = m2.group(1).upper()
        elif stripped.startswith("RM enabled capabilities:"):
            cur["roaming_11k"] = True
            block = "RM_CAP"
            block_indent = indent
        elif stripped.startswith("Extended capabilities:"):
            if "BSS Transition" in stripped:
                cur["roaming_11v"] = True
            block = "EXT_CAP"
            block_indent = indent
        elif stripped.startswith("Interworking:") or stripped.startswith("HS20"):
            cur["passpoint"] = True
    if cur:
        aps.append(cur)
    out_aps = []
    for ap in aps:
        ensure(ap)
        if not ap.get("ch"):
            continue
        rsn = ap.get("rsn") or {}
        wpa = ap.get("wpa") or {}
        if rsn:
            ciphers = []
            for c in [rsn.get("group_cipher", "")] + list(rsn.get("pairwise") or []):
                if c and c not in ciphers:
                    ciphers.append(c)
            ap["cipher"] = "/".join(ciphers)
            ap["security_flags"] = list(rsn.get("akm_names") or [])
            ap["akms"] = list(rsn.get("akm_names") or [])
            ap["pmf"] = rsn.get("pmf") or "desconhecido"
            ap["wpa3"] = bool(rsn.get("wpa3"))
            ap["wpa2"] = bool(rsn.get("wpa2"))
            ap["owe"] = bool(rsn.get("owe"))
            ap["enterprise"] = bool(rsn.get("enterprise"))
            ap["roaming_11r"] = bool(ap.get("roaming_11r") or rsn.get("ft"))
            if ap["owe"] and not (ap["wpa2"] or ap["enterprise"]):
                ap["enc"] = "WPA3 (OWE)"
            elif ap["wpa3"]:
                if ap["enterprise"]:
                    ap["enc"] = "WPA3-Enterprise"
                elif ap["wpa2"]:
                    ap["enc"] = "WPA2/WPA3"
                else:
                    ap["enc"] = "WPA3"
            elif ap["enterprise"]:
                ap["enc"] = "WPA2-Enterprise"
            elif ap["wpa2"]:
                ap["enc"] = "WPA2"
            else:
                ap["enc"] = "WPA2"
        elif wpa:
            ap["enc"] = "WPA"
            ap["wpa"] = True
            ciphers = []
            for c in [wpa.get("group_cipher", "")] + list(wpa.get("pairwise") or []):
                if c and c not in ciphers:
                    ciphers.append(c)
            ap["cipher"] = "/".join(ciphers)
            ap["security_flags"] = list(wpa.get("akm_names") or [])
            ap["akms"] = list(wpa.get("akm_names") or [])
        elif ap["enc"] == "DESCONHECIDA":
            ap["enc"] = "ABERTA"
        ap["rates_mbps"] = sorted(set(ap.get("rates_mbps") or []))
        ap["max_rate_mbps"] = max(ap["rates_mbps"]) if ap["rates_mbps"] else None
        width = int(ap.get("width_mhz") or 0)
        if not width:
            width = 40 if ap.get("ht_40mhz") else 20
        ap["width_mhz"] = width
        phy = ""
        if ap.get("eht"):
            phy = "802.11be (Wi-Fi 7)"
        elif ap.get("he"):
            phy = "802.11ax (Wi-Fi 6/6E)"
        elif ap.get("vht"):
            phy = "802.11ac (Wi-Fi 5)"
        elif ap.get("ht"):
            phy = "802.11n (Wi-Fi 4)"
        elif ap.get("band") == "5 GHz":
            phy = "802.11a (OFDM)"
        elif ap.get("band") == "2.4 GHz":
            phy = "802.11g (ERP)"
        ap["phy"] = phy
        ap["radio"] = phy
        ap["wifi_gen"] = _wifi_gen_from_flags(phy, ht=bool(ap.get("ht")), vht=bool(ap.get("vht")), he=bool(ap.get("he")), eht=bool(ap.get("eht")))
        ap["wps_info"] = ap.get("wps_info") or {}
        ap["wps_locked"] = bool(ap.get("wps_locked") or ap["wps_info"].get("locked"))
        ap["neighbor_report"] = bool(ap.get("roaming_11k"))
        out_aps.append(ap)
    return out_aps


def _linux_wifi_scan():
    meta = {"tool": "", "platform": platform.system(), "interface": "", "adapter": "", "notes": ""}
    if shutil.which("nmcli"):
        aps = _linux_wifi_scan_nmcli()
        if aps:
            meta["tool"] = "nmcli"
            meta["notes"] = "nmcli device wifi list (WPA-FLAGS/RSN-FLAGS)"
            return aps, "", "", meta
    if shutil.which("iw"):
        rc, out = _run(["iw", "dev"], 4)
        iface = ""
        if rc == 0:
            for line in out.splitlines():
                m = re.match(r"^\s*Interface\s+(\S+)", line)
                if m:
                    iface = m.group(1)
                    break
        if iface:
            meta["interface"] = iface
            rc2, out2 = _run(["iw", "dev", iface, "scan"], 15)
            if rc2 == 0 and out2.strip():
                aps = _parse_iw_scan_output(out2)
                if aps:
                    meta["tool"] = "iw"
                    meta["notes"] = "iw dev %s scan (IEs: RSN/WPA/WPS/HT/VHT/HE/EHT)" % iface
                    return aps, "", "", meta
            else:
                return [], "Falha ao executar iw scan.", "Execute com permissao (CAP_NET_ADMIN) ou use nmcli.", meta
    if shutil.which("nmcli"):
        return [], "", "", meta
    return [], "Nenhuma ferramenta Wi-Fi encontrada (nmcli/iw).", "Instale NetworkManager (nmcli) ou iw.", meta


def _macos_airport_path() -> str:
    path = "/System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport"
    return path if os.path.exists(path) else ""


def _macos_current_wifi():
    info = {
        "connected": False, "ssid": "", "bssid": "", "channel": 0,
        "signal_pct": None, "rssi": None, "auth": "DESCONHECIDA", "cipher": "",
        "radio": "", "interface": "", "description": "", "error": "", "hint": "",
    }
    airport = _macos_airport_path()
    if airport:
        rc, out = _run([airport, "-I"], 6)
        if rc == 0:
            for line in out.splitlines():
                if ":" not in line:
                    continue
                k, v = line.split(":", 1)
                key = _norm(k)
                val = v.strip()
                if key == "ssid":
                    info["ssid"] = _clean_text(val, 64)
                    info["connected"] = bool(val)
                elif key == "bssid":
                    info["bssid"] = val.upper()
                elif key == "channel":
                    ch = _parse_int(val)
                    if ch is not None:
                        info["channel"] = ch
                elif key == "agrctlrsni":
                    rssi = _parse_int(val)
                    if rssi is not None:
                        info["rssi"] = rssi
                        info["signal_pct"] = wifi_quality_pct(rssi)
                elif key == "link auth":
                    info["auth"] = auth_norm(val)
            return info
    if shutil.which("system_profiler"):
        rc, out = _run(["system_profiler", "SPAirPortDataType", "-json"], 12)
        if rc == 0:
            try:
                data = json.loads(out)
                for item in data.get("SPAirPortDataType", []):
                    for iface in item.get("spairport_airport_interfaces", []):
                        cur = iface.get("spairport_current_network_information") or {}
                        if cur:
                            info["connected"] = True
                            info["ssid"] = _clean_text(cur.get("_name", ""), 64)
                            info["bssid"] = str(cur.get("spairport_airport_network_bssid", "") or "").upper()
                            ch = _parse_int(cur.get("spairport_airport_network_channel", ""))
                            if ch is not None:
                                info["channel"] = ch
                            m = re.search(r"(-?\d+)\s*dBm", str(cur.get("spairport_airport_network_signal_noise", "")))
                            if m:
                                info["rssi"] = int(m.group(1))
                                info["signal_pct"] = wifi_quality_pct(info["rssi"])
                            info["auth"] = auth_norm(cur.get("spairport_security_mode", ""))
                            return info
            except Exception:
                pass
    info["error"] = "Nao foi possivel ler a conexao Wi-Fi atual no macOS."
    info["hint"] = "Verifique se o Wi-Fi esta ativo e permita Localizacao para o terminal."
    return info


def _parse_macos_channel(raw):
    s = str(raw or "").strip()
    if not s:
        return 0, "", 0, 0
    m = re.match(r"^\s*(\d+)\s*\(([^)]*)\)", s)
    if m:
        ch = int(m.group(1))
        inner = m.group(2)
        band = _channel_to_band(ch)
        if "6GHz" in inner.replace(" ", ""):
            band = "6 GHz"
        elif "5GHz" in inner.replace(" ", ""):
            band = "5 GHz"
        elif "2.4GHz" in inner.replace(" ", "") or "2GHz" in inner.replace(" ", ""):
            band = "2.4 GHz"
        wm = re.search(r"(\d+)\s*MHz", inner)
        width = int(wm.group(1)) if wm else 0
        return ch, band, _channel_to_freq(ch, band), width
    m = re.match(r"^\s*(\d+)(?:\s*,\s*([+-]?\d+))?", s)
    if m:
        ch = int(m.group(1))
        return ch, _channel_to_band(ch), _channel_to_freq(ch, _channel_to_band(ch)), 0
    return 0, "", 0, 0


def _parse_macos_signal_noise(raw):
    s = str(raw or "")
    m = re.search(r"(-?\d+)\s*dBm", s)
    if not m:
        return None, None, None
    rssi = int(m.group(1))
    noise = None
    m2 = re.search(r"/\s*(-?\d+)\s*dBm", s)
    if m2:
        noise = int(m2.group(1))
    snr = (rssi - noise) if noise is not None else None
    return rssi, noise, snr


def _macos_wifi_scan():
    meta = {"tool": "", "platform": platform.system(), "interface": "", "adapter": "", "notes": ""}
    airport = _macos_airport_path()
    if airport:
        rc, out = _run([airport, "-s"], 15)
        if rc == 0:
            aps = []
            for line in out.splitlines():
                line = line.rstrip()
                if not line or line.lstrip().startswith("SSID "):
                    continue
                m = re.match(
                    r"^\s*(.*?)\s+([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})\s+(-?\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(.*)$",
                    line,
                )
                if not m:
                    continue
                ssid, bssid, rssi, ch_raw, ht, cc, security = m.groups()
                ssid = _clean_ssid(ssid, 64)
                ch, band, freq_mhz, width = _parse_macos_channel(ch_raw)
                if not ch:
                    continue
                rssi_i = int(rssi)
                enc = auth_norm(security)
                ht_flag = str(ht).upper() == "Y"
                wpa3 = auth_has_wpa3(enc)
                wpa2 = enc in ("WPA2", "WPA2-Enterprise", "WPA2/WPA3", "WPA3-Enterprise")
                aps.append({
                    "ssid": ssid or "(oculta)",
                    "bssid": bssid.upper(),
                    "hidden": not bool(ssid),
                    "enc": enc,
                    "cipher": "",
                    "signal_pct": wifi_quality_pct(rssi_i),
                    "rssi": rssi_i,
                    "ch": ch,
                    "band": band,
                    "freq_mhz": freq_mhz,
                    "width_mhz": width or (40 if ht_flag else 20),
                    "country": _clean_text(cc, 2).upper(),
                    "radio": "802.11n (Wi-Fi 4)" if ht_flag else "",
                    "ht": ht_flag,
                    "wpa3": wpa3,
                    "wpa2": wpa2,
                    "pmf": "obrigatorio" if enc == "WPA3" else ("opcional" if wpa3 and wpa2 else "desconhecido"),
                })
            if aps:
                meta["tool"] = "airport"
                meta["notes"] = "airport -s (canal/largura/HT/pais)"
                return aps, "", "", meta
    if shutil.which("system_profiler"):
        rc, out = _run(["system_profiler", "SPAirPortDataType", "-json"], 18)
        if rc == 0:
            try:
                data = json.loads(out)
                aps = []
                for item in data.get("SPAirPortDataType", []):
                    for iface in item.get("spairport_airport_interfaces", []):
                        iname = _clean_text(str(iface.get("_name", "") or ""), 60)
                        if iname and not meta["interface"]:
                            meta["interface"] = iname
                        nets = []
                        cur = iface.get("spairport_current_network_information")
                        if cur:
                            nets.append(cur)
                        nets += iface.get("spairport_airport_other_local_wireless_networks", []) or []
                        for net in nets:
                            ssid = _clean_ssid(net.get("_name", ""), 64)
                            ch, band, freq_mhz, width = _parse_macos_channel(net.get("spairport_airport_network_channel", ""))
                            if not ch:
                                continue
                            rssi, noise, snr = _parse_macos_signal_noise(net.get("spairport_airport_network_signal_noise", ""))
                            if rssi is None:
                                rssi = -100
                            bssid = str(net.get("spairport_airport_network_bssid", "") or "").upper()
                            sec = str(net.get("spairport_security_mode", "") or "")
                            enc = auth_norm(sec)
                            phy = _clean_text(str(net.get("spairport_phy_mode", "") or ""), 40)
                            wpa3 = auth_has_wpa3(enc)
                            wpa2 = enc in ("WPA2", "WPA2-Enterprise", "WPA2/WPA3", "WPA3-Enterprise")
                            ap = {
                                "ssid": ssid or "(oculta)",
                                "bssid": bssid,
                                "hidden": not bool(ssid),
                                "enc": enc,
                                "cipher": "",
                                "signal_pct": wifi_quality_pct(rssi),
                                "rssi": rssi,
                                "ch": ch,
                                "band": band,
                                "freq_mhz": freq_mhz,
                                "width_mhz": width or 20,
                                "noise_dbm": noise,
                                "snr_db": snr,
                                "country": _clean_text(str(net.get("spairport_country_code", "") or ""), 2).upper(),
                                "radio": phy,
                                "phy": phy,
                                "wpa3": wpa3,
                                "wpa2": wpa2,
                                "pmf": "obrigatorio" if enc == "WPA3" else ("opcional" if wpa3 and wpa2 else "desconhecido"),
                                "security_flags": [sec] if sec else [],
                            }
                            aps.append(ap)
                if aps:
                    meta["tool"] = "system_profiler"
                    meta["notes"] = "system_profiler SPAirPortDataType -json"
                    return aps, "", "", meta
            except Exception as exc:
                return [], "Falha ao interpretar system_profiler: " + str(exc), "", meta
    return [], "Ferramenta Wi-Fi do macOS indisponivel.", "Use airport ou system_profiler.", meta


def current_wifi():
    if IS_WINDOWS:
        return _windows_current_wifi()
    if IS_LINUX:
        return _linux_current_wifi()
    if IS_MAC:
        return _macos_current_wifi()
    return {"connected": False, "ssid": "", "bssid": "", "channel": 0, "signal_pct": None,
            "rssi": None, "auth": "DESCONHECIDA", "cipher": "", "radio": "", "interface": "",
            "description": "", "error": "Sistema operacional nao suportado.", "hint": ""}


def scan_wifi_aps():
    if IS_WINDOWS:
        return _windows_wifi_scan()
    if IS_LINUX:
        return _linux_wifi_scan()
    if IS_MAC:
        return _macos_wifi_scan()
    return [], "Sistema operacional nao suportado.", "", {"tool": "", "platform": platform.system(), "interface": "", "adapter": "", "notes": ""}


# ---------------------------------------------------------------------------
# Network info / LAN / ARP / ping
# ---------------------------------------------------------------------------

def _primary_local_ip() -> str:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except Exception:
        pass
    finally:
        try:
            s.close()
        except Exception:
            pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if _is_private_ip(ip):
                return ip
    except Exception:
        pass
    return ""


def _windows_network_info():
    local_ip = _primary_local_ip()
    rc, out = _run(["ipconfig", "/all"], 6)
    lines = out.splitlines()
    blocks = []
    cur = None
    for raw in lines:
        line = raw.rstrip()
        stripped = line.strip()
        if not stripped:
            continue
        # Cabecalho de adaptador: sem indentacao, termina com ':' e nao e linha "chave . . . : valor".
        is_header = (not line.startswith((" ", "\t"))) and stripped.endswith(":") and " . " not in stripped and "..." not in stripped
        if is_header:
            cur = {"header": stripped.rstrip(":"), "lines": []}
            blocks.append(cur)
        elif cur is not None:
            cur["lines"].append(line)
    chosen = None
    for block in blocks:
        if local_ip and local_ip in "\n".join(block["lines"]):
            chosen = block
            break
    if chosen is None:
        for block in blocks:
            text = "\n".join(block["lines"])
            if re.search(r"\b(?:192\.168|10\.|172\.(?:1[6-9]|2\d|3[01]))\.", text) and "gateway" in _norm(text):
                chosen = block
                break
    info = {"local_ip": local_ip, "gateway": "", "mask": "255.255.255.0", "dns": "", "mac": "", "interface": ""}
    if chosen:
        info["interface"] = _clean_text(chosen["header"], 60)
        gw_next = False
        dns_next = False
        for raw in chosen["lines"]:
            low = _norm(raw)
            if "ipv4" in low:
                m = re.search(r"(\d{1,3}(?:\.\d{1,3}){3})", raw)
                if m and not info["local_ip"]:
                    info["local_ip"] = m.group(1)
            elif ("mascara" in low or "subnet mask" in low) and "ipv4" not in low:
                m = re.search(r"(\d{1,3}(?:\.\d{1,3}){3})", raw)
                if m:
                    info["mask"] = m.group(1)
            elif "gateway" in low:
                m = re.search(r"(\d{1,3}(?:\.\d{1,3}){3})", raw)
                if m:
                    info["gateway"] = m.group(1)
                    gw_next = False
                else:
                    gw_next = True
                dns_next = False
            elif gw_next and not info["gateway"]:
                m = re.search(r"(\d{1,3}(?:\.\d{1,3}){3})", raw)
                if m:
                    info["gateway"] = m.group(1)
                    gw_next = False
            elif ("fisico" in low or "physical" in low) and not info["mac"]:
                m = re.search(r"([0-9A-Fa-f]{2}(?:[-:][0-9A-Fa-f]{2}){5})", raw)
                if m:
                    info["mac"] = m.group(1).replace("-", ":").upper()
            elif ("servidores dns" in low or "servidor dns" in low or "dns servers" in low) and not info["dns"]:
                m = re.search(r"(\d{1,3}(?:\.\d{1,3}){3})", raw)
                if m:
                    info["dns"] = m.group(1)
                    dns_next = False
                else:
                    dns_next = True
            elif dns_next and not info["dns"]:
                m = re.search(r"(\d{1,3}(?:\.\d{1,3}){3})", raw)
                if m:
                    info["dns"] = m.group(1)
                    dns_next = False
    if not info["local_ip"]:
        info["local_ip"] = local_ip
    return info


def _linux_network_info():
    info = {"local_ip": _primary_local_ip(), "gateway": "", "mask": "255.255.255.0", "dns": "", "mac": "", "interface": ""}
    rc, out = _run(["ip", "-4", "route", "show", "default"], 4)
    if rc == 0:
        m = re.search(r"default\s+via\s+(\d{1,3}(?:\.\d{1,3}){3})\s+dev\s+(\S+)", out)
        if m:
            info["gateway"] = m.group(1)
            info["interface"] = m.group(2)
    if info["interface"]:
        rc2, out2 = _run(["ip", "-4", "addr", "show", "dev", info["interface"]], 4)
        if rc2 == 0:
            m = re.search(r"inet\s+(\d{1,3}(?:\.\d{1,3}){3})/(\d+)", out2)
            if m:
                info["local_ip"] = m.group(1)
                try:
                    info["mask"] = str(ipaddress.ip_interface(f"{m.group(1)}/{m.group(2)}").netmask)
                except Exception:
                    pass
        mac_path = f"/sys/class/net/{info['interface']}/address"
        try:
            with open(mac_path, "r", encoding="utf-8") as fh:
                info["mac"] = fh.read().strip().upper()
        except Exception:
            pass
    try:
        with open("/etc/resolv.conf", "r", encoding="utf-8") as fh:
            for line in fh:
                if line.strip().startswith("nameserver"):
                    info["dns"] = line.split()[1]
                    break
    except Exception:
        pass
    return info


def _macos_network_info():
    info = {"local_ip": _primary_local_ip(), "gateway": "", "mask": "255.255.255.0", "dns": "", "mac": "", "interface": ""}
    rc, out = _run(["route", "-n", "get", "default"], 4)
    if rc == 0:
        for line in out.splitlines():
            if "gateway:" in line:
                info["gateway"] = line.split(":", 1)[1].strip()
            elif "interface:" in line:
                info["interface"] = line.split(":", 1)[1].strip()
    if info["interface"]:
        rc2, out2 = _run(["ifconfig", info["interface"]], 4)
        if rc2 == 0:
            m = re.search(r"inet\s+(\d{1,3}(?:\.\d{1,3}){3})\s+netmask\s+(0x[0-9a-fA-F]+)", out2)
            if m:
                info["local_ip"] = m.group(1)
                try:
                    info["mask"] = str(ipaddress.IPv4Address(int(m.group(2), 16)))
                except Exception:
                    pass
            m2 = re.search(r"ether\s+([0-9a-fA-F:]{17})", out2)
            if m2:
                info["mac"] = m2.group(1).upper()
    return info


def get_network_info():
    if IS_WINDOWS:
        info = _windows_network_info()
    elif IS_LINUX:
        info = _linux_network_info()
    elif IS_MAC:
        info = _macos_network_info()
    else:
        info = {"local_ip": _primary_local_ip(), "gateway": "", "mask": "255.255.255.0", "dns": "", "mac": "", "interface": ""}
    ip = info.get("local_ip", "")
    if not ip:
        info["error"] = "Nao foi possivel identificar o IP local deste dispositivo."
        return info
    parts = ip.split(".")
    if len(parts) == 4:
        info["subnet"] = ".".join(parts[:3])
        if not info.get("gateway"):
            info["gateway"] = info["subnet"] + ".1"
        info["cidr"] = info["subnet"] + ".0/24"
    info["hostname"] = socket.gethostname()
    info["platform"] = platform.platform()
    return info


def get_arp_table():
    table = {}
    if IS_WINDOWS:
        rc, out = _run(["arp", "-a"], 6)
        for line in out.splitlines():
            m = re.search(r"(\d{1,3}(?:\.\d{1,3}){3})\s+([0-9A-Fa-f]{2}(?:[-:][0-9A-Fa-f]{2}){5})\s+", line)
            if m:
                ip = m.group(1)
                mac = m.group(2).replace("-", ":").upper()
                if _is_private_ip(ip) and mac not in ("FF:FF:FF:FF:FF:FF", "00:00:00:00:00:00"):
                    table[ip] = mac
    elif IS_LINUX:
        try:
            with open("/proc/net/arp", "r", encoding="utf-8") as fh:
                next(fh, None)
                for line in fh:
                    parts = line.split()
                    if len(parts) >= 4 and _is_private_ip(parts[0]):
                        mac = parts[3].upper()
                        if mac != "00:00:00:00:00:00":
                            table[parts[0]] = mac
        except Exception:
            rc, out = _run(["ip", "neigh", "show"], 6)
            for line in out.splitlines():
                m = re.match(r"^(\d{1,3}(?:\.\d{1,3}){3})\s+dev\s+\S+\s+lladdr\s+([0-9A-Fa-f:]{17})", line)
                if m and _is_private_ip(m.group(1)):
                    table[m.group(1)] = m.group(2).upper()
    elif IS_MAC:
        rc, out = _run(["arp", "-an"], 6)
        for line in out.splitlines():
            m = re.search(r"\((\d{1,3}(?:\.\d{1,3}){3})\)\s+at\s+([0-9A-Fa-f:]{17})", line)
            if m and _is_private_ip(m.group(1)):
                table[m.group(1)] = m.group(2).upper()
    return table


def ping_host(ip: str) -> bool:
    if IS_WINDOWS:
        cmd = ["ping", "-n", "1", "-w", "300", ip]
    elif IS_MAC:
        cmd = ["ping", "-c", "1", "-W", "1000", ip]
    else:
        cmd = ["ping", "-c", "1", "-W", "1", ip]
    rc, out = _run(cmd, 1.5)
    low = out.lower()
    return rc == 0 or "ttl=" in low or "ttl =" in low


def netbios_name(ip: str) -> str:
    req = bytes([
        0xA2, 0x48, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        0x20, 0x43, 0x4B, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
        0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41,
        0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x41, 0x00, 0x00, 0x21,
        0x00, 0x01,
    ])
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.settimeout(0.25)
    try:
        sock.sendto(req, (ip, 137))
        data, _ = sock.recvfrom(512)
        if len(data) >= 72:
            raw = data[57:72]
            name = "".join(chr(b) for b in raw if 33 <= b <= 126).strip()
            return _clean_text(name, 40)
    except Exception:
        pass
    finally:
        try:
            sock.close()
        except Exception:
            pass
    return ""


def reverse_dns(ip: str) -> str:
    old = socket.getdefaulttimeout()
    try:
        socket.setdefaulttimeout(0.35)
        name = socket.gethostbyaddr(ip)[0]
        return _clean_text(name.split(".")[0], 40)
    except Exception:
        return ""
    finally:
        try:
            socket.setdefaulttimeout(old)
        except Exception:
            pass


def _is_random_mac(mac: str) -> bool:
    if not mac or len(mac) < 2:
        return False
    try:
        first = int(mac.split(":")[0], 16)
        return (first & 0x02) != 0
    except Exception:
        return False


def vendor_from_mac(mac: str) -> str:
    if not mac or len(mac) < 8:
        return ""
    if _is_random_mac(mac):
        return "Dispositivo Mobile (MAC Privado)"
    return OUIS.get(mac[:8].upper(), "")


def _guess_type(is_gw: bool, is_self: bool, vendor: str, hostname: str, open_ports=None, dlna: str = "") -> str:
    if is_self:
        return "pc"
    if is_gw:
        return "router"
    text = _norm(vendor + " " + hostname + " " + dlna)
    ports = set(open_ports or [])
    if "tv" in text or "bravia" in text or "webos" in text or "tizen" in text or "chromecast" in text or "roku" in text or "dlna" in text or "mediarenderer" in text:
        return "tv"
    if "router" in text or "gateway" in text or "mikrotik" in text or "ubiquiti" in text or "tp-link" in text or "intelbras" in text or "switch" in text or "access point" in text:
        return "router"
    if "mobile" in text or "iphone" in text or "android" in text or "galaxy" in text or "xiaomi" in text or "pixel" in text:
        return "mobile"
    if 9100 in ports or 631 in ports or "printer" in text or "epson" in text or "brother" in text or "hp " in text:
        return "printer"
    if 554 in ports or "hikvision" in text or "dahua" in text or "camera" in text:
        return "camera"
    if 445 in ports or 3389 in ports or "windows" in text or "linux" in text or "synology" in text or "desktop" in text or "intel/pc" in text:
        return "pc"
    if "espressif" in text or "esp32" in text or "tuya" in text:
        return "iot"
    if 80 in ports or 443 in ports or 8080 in ports:
        return "server"
    return "device"


def _guess_os(mac: str, vendor: str, hostname: str) -> str:
    v = _norm(vendor)
    h = _norm(hostname)
    if _is_random_mac(mac):
        return "iOS / Android (MAC privado)"
    if "apple" in v or "iphone" in h or "ipad" in h or "macbook" in h:
        return "iOS / macOS"
    if any(x in v for x in ("samsung", "xiaomi", "motorola", "google")) or any(x in h for x in ("android", "galaxy", "redmi", "poco", "moto", "pixel")):
        return "Android"
    if "windows" in h or "desktop" in h or "intel/pc" in v:
        return "Windows"
    if "linux" in h:
        return "Linux"
    return ""


def _tcp_open(ip: str, port: int, timeout: float = 0.25) -> bool:
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(timeout)
    try:
        return sock.connect_ex((ip, port)) == 0
    except Exception:
        return False
    finally:
        try:
            sock.close()
        except Exception:
            pass


def scan_lan():
    t0 = time.time()
    net = get_network_info()
    local_ip = net.get("local_ip", "")
    if not local_ip:
        return {"ok": False, "error": net.get("error") or "IP local nao identificado"}
    subnet = net.get("subnet") or ".".join(local_ip.split(".")[:3])
    gateway = net.get("gateway", "")
    hosts = [f"{subnet}.{i}" for i in range(1, 255)]
    # Dispara ARP/ping em paralelo para popular a tabela ARP local.
    with concurrent.futures.ThreadPoolExecutor(max_workers=64) as pool:
        list(pool.map(ping_host, hosts))
    arp = get_arp_table()
    # Garante gateway e o proprio dispositivo na lista.
    if gateway and gateway not in arp:
        arp[gateway] = ""
    if local_ip not in arp:
        arp[local_ip] = net.get("mac", "")
    arp_ips = [ip for ip in arp.keys() if ip.startswith(subnet + ".") and ip.split(".")[-1] not in ("0", "255")]

    def _hostname(ip):
        if ip == local_ip:
            return ip, net.get("hostname") or "este-dispositivo"
        if gateway and ip == gateway:
            return ip, "roteador"
        return ip, netbios_name(ip) or ""

    with concurrent.futures.ThreadPoolExecutor(max_workers=32) as pool:
        host_map = dict(pool.map(_hostname, arp_ips))

    probe_ports = [80, 443, 22, 445, 3389, 9100, 631, 554, 8080]
    tasks = [(ip, p) for ip in arp_ips for p in probe_ports]
    with concurrent.futures.ThreadPoolExecutor(max_workers=64) as pool:
        probe_results = list(pool.map(lambda t: (t[0], t[1], _tcp_open(t[0], t[1], 0.18)), tasks))
    ports_by_ip = {}
    for ip, port, ok in probe_results:
        if ok:
            ports_by_ip.setdefault(ip, []).append(port)

    devices = []
    for ip in sorted(arp_ips, key=lambda x: tuple(int(p) for p in x.split("."))):
        mac = arp.get(ip, "")
        if mac in ("FF:FF:FF:FF:FF:FF", "00:00:00:00:00:00"):
            mac = ""
        is_gw = bool(gateway and ip == gateway)
        is_self = bool(ip == local_ip)
        if is_gw:
            vendor = "Roteador/Gateway"
        elif is_self:
            vendor = "Este dispositivo"
        else:
            vendor = vendor_from_mac(mac) if mac else ""
        hostname = host_map.get(ip) or ip
        open_ports = sorted(ports_by_ip.get(ip, []))
        dev_type = _guess_type(is_gw, is_self, vendor, hostname, open_ports)
        os_guess = "" if (is_gw or is_self) else _guess_os(mac, vendor, hostname)
        mac_random = (not is_gw and not is_self and _is_random_mac(mac))
        dev = {
            "ip": ip,
            "mac": mac,
            "vendor": vendor,
            "hostname": hostname,
            "online": True,
            "is_gateway": is_gw,
            "is_self": is_self,
            "type": dev_type,
            "device_type": dev_type,
            "mac_random": mac_random,
            "source": "client-local-agent",
            "network_scope": "client",
            "open_ports_hint": open_ports,
        }
        if os_guess:
            dev["os_guess"] = os_guess
        devices.append(dev)
    return {
        "ok": True,
        "source": "client-local-agent",
        "source_label": "Dispositivo que esta acessando (agente local)",
        "network": net,
        "subnet": subnet + ".0/24",
        "count": len(devices),
        "devices": devices,
        "scan_ms": int((time.time() - t0) * 1000),
        "measured_at": _now_iso(),
    }


# ---------------------------------------------------------------------------
# DLNA / UPnP
# ---------------------------------------------------------------------------

def _xml_tag(xml: str, tag: str) -> str:
    m = re.search(rf"<{tag}[^>]*>(.*?)</{tag}>", xml, re.I | re.S)
    if not m:
        return ""
    return _clean_text(re.sub(r"<[^>]+>", "", m.group(1)), 80)


def discover_dlna():
    t0 = time.time()
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_UDP)
    sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    sock.settimeout(0.25)
    msg = (
        "M-SEARCH * HTTP/1.1\r\n"
        "HOST: 239.255.255.250:1900\r\n"
        'MAN: "ssdp:discover"\r\n'
        "MX: 2\r\n"
        "ST: ssdp:all\r\n\r\n"
    ).encode("ascii", errors="ignore")
    found = {}
    try:
        sock.bind(("", 0))
        for _ in range(2):
            try:
                sock.sendto(msg, ("239.255.255.250", 1900))
            except Exception:
                pass
            time.sleep(0.08)
        deadline = time.time() + 2.0
        while time.time() < deadline:
            try:
                data, addr = sock.recvfrom(2048)
            except socket.timeout:
                continue
            except Exception:
                break
            ip = addr[0]
            if not _is_private_ip(ip):
                continue
            text = data.decode("utf-8", errors="replace")
            low = _norm(text)
            def hdr(key):
                m = re.search(rf"(?im)^{re.escape(key)}\s*:\s*(.+)$", text)
                return _clean_text(m.group(1), 160) if m else ""
            if ip not in found:
                found[ip] = {
                    "ip": ip,
                    "server": hdr("SERVER"),
                    "st": hdr("ST"),
                    "location": hdr("LOCATION"),
                }
    finally:
        try:
            sock.close()
        except Exception:
            pass
    devices = []
    for ip, item in found.items():
        friendly = manuf = model = dev_type = ""
        loc = item.get("location", "")
        if loc.startswith("http://"):
            try:
                req = urllib.request.Request(loc, headers={"User-Agent": "CanalQbNetworkAgent/1.0"})
                with urllib.request.urlopen(req, timeout=0.8) as resp:
                    xml = resp.read(4096).decode("utf-8", errors="replace")
                friendly = _xml_tag(xml, "friendlyName")
                manuf = _xml_tag(xml, "manufacturer")
                model = _xml_tag(xml, "modelName")
                dev_type = _xml_tag(xml, "deviceType")
            except Exception:
                pass
        hn = friendly or model or ip
        dev = {
            "ip": ip,
            "online": True,
            "dlna": True,
            "hostname": hn,
            "vendor": manuf,
            "model": model,
            "server": item.get("server", ""),
            "st": item.get("st", ""),
            "location": loc,
            "type": _guess_type("gateway" in item.get("st", "").lower(), False, manuf, hn, [], dev_type + " " + item.get("st", "") + " dlna"),
            "source": "client-local-agent",
            "network_scope": "client",
        }
        devices.append(dev)
    return {
        "ok": True,
        "source": "client-local-agent",
        "protocol": "DLNA/UPnP SSDP",
        "count": len(devices),
        "devices": devices,
        "scan_ms": int((time.time() - t0) * 1000),
        "measured_at": _now_iso(),
    }


# ---------------------------------------------------------------------------
# Inspect host
# ---------------------------------------------------------------------------

def _http_inspect(ip: str, port: int):
    out = {"port": port, "status": 0, "server": "", "powered_by": "", "title": ""}
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(1.0)
    try:
        if sock.connect_ex((ip, port)) != 0:
            return out
        req = f"GET / HTTP/1.0\r\nHost: {ip}\r\nUser-Agent: CanalQbNetworkAgent/1.0\r\nConnection: close\r\n\r\n"
        sock.sendall(req.encode("ascii", errors="ignore"))
        chunks = []
        total = 0
        while total < 4096:
            data = sock.recv(1024)
            if not data:
                break
            chunks.append(data)
            total += len(data)
        raw = b"".join(chunks).decode("utf-8", errors="replace")
        head, _, body = raw.partition("\r\n\r\n")
        m = re.match(r"HTTP/\d\.\d\s+(\d+)", head)
        if m:
            out["status"] = int(m.group(1))
        for line in head.splitlines():
            if line.lower().startswith("server:"):
                out["server"] = _clean_text(line.split(":", 1)[1], 120)
            elif line.lower().startswith("x-powered-by:"):
                out["powered_by"] = _clean_text(line.split(":", 1)[1], 120)
        mt = re.search(r"<title[^>]*>(.*?)</title>", body, re.I | re.S)
        if mt:
            out["title"] = _clean_text(re.sub(r"\s+", " ", mt.group(1)), 120)
    except Exception:
        pass
    finally:
        try:
            sock.close()
        except Exception:
            pass
    return out


def inspect_host(ip: str):
    t0 = time.time()
    if not _is_private_or_loopback(ip):
        return {"ok": False, "error": "IP invalido ou fora de rede privada"}
    net = get_network_info()
    local_ip = net.get("local_ip", "")
    subnet = net.get("subnet", "")
    if subnet and not ip.startswith(subnet + ".") and ip != local_ip:
        return {"ok": False, "error": "IP fora da rede local deste dispositivo (sub-rede " + subnet + ".0/24)"}
    open_ports = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=24) as pool:
        results = list(pool.map(lambda p: (p, _tcp_open(ip, p, 0.22)), PORTS))
    for port, ok in results:
        if ok:
            open_ports.append({"port": port, "proto": "TCP", "service": PORT_NAMES.get(port, "TCP")})
    open_ports.sort(key=lambda x: x["port"])
    port_set = {p["port"] for p in open_ports}
    arp = get_arp_table()
    mac = arp.get(ip, "")
    if ip == local_ip:
        mac = net.get("mac", "") or mac
    vendor = vendor_from_mac(mac) if mac else ""
    is_gw = bool(net.get("gateway") and ip == net["gateway"])
    is_self = bool(ip == local_ip)
    hostname = ""
    if is_self:
        hostname = net.get("hostname") or "este-dispositivo"
    elif is_gw:
        hostname = "roteador"
    else:
        hostname = netbios_name(ip)
    if not hostname:
        hostname = ip
    http_info = None
    for hp in (80, 8080, 8000, 8008):
        if hp in port_set:
            http_info = _http_inspect(ip, hp)
            if http_info.get("status"):
                break
    alerts = []
    if 23 in port_set:
        alerts.append("ALTO: Telnet (23) aberto. Desative e use SSH.")
    if 21 in port_set:
        alerts.append("ALTO: FTP (21) aberto. Prefira SFTP/FTPS.")
    if 445 in port_set:
        alerts.append("MEDIO: SMB/445 exposto na rede local. Restrinja compartilhamentos e senhas fortes.")
    if 3389 in port_set:
        alerts.append("MEDIO: RDP (3389) exposto. Use VPN/autenticacao forte e limite origem.")
    if 5900 in port_set:
        alerts.append("ALTO: VNC (5900) aberto. Proteja com senha forte/VPN.")
    if 6379 in port_set:
        alerts.append("ALTO: Redis (6379) aberto sem TLS. Restrinja a localhost/rede confiavel.")
    if 27017 in port_set:
        alerts.append("ALTO: MongoDB (27017) aberto. Ative autenticacao e limite acesso.")
    if 4444 in port_set:
        alerts.append("ALTO: Porta 4444 aberta (uso suspeito/backdoor). Investigue o processo.")
    if not open_ports:
        alerts.append("INFO: Nenhuma porta TCP comum aberta entre as 60 portas testadas.")
    dev_type = _guess_type(is_gw, is_self, vendor, hostname, list(port_set), "dlna" if 1900 in port_set else "")
    os_guess = _guess_os(mac, vendor, hostname)
    result = {
        "ok": True,
        "source": "client-local-agent",
        "network_scope": "client",
        "ip": ip,
        "mac": mac,
        "vendor": vendor,
        "online": bool(open_ports) or ip in arp or is_self or is_gw,
        "hostname": hostname,
        "type": dev_type,
        "os_guess": os_guess,
        "is_gateway": is_gw,
        "is_self": is_self,
        "open_ports": open_ports,
        "udp_ports": [],
        "http": http_info,
        "snmp": {"active": False},
        "windows": {"agent_available": False},
        "alerts": alerts,
        "scan_ms": int((time.time() - t0) * 1000),
        "measured_at": _now_iso(),
        "network": net,
    }
    return result


# ---------------------------------------------------------------------------
# Wi-Fi analysis (mesmo formato do /api/wifi/diag do ESP32)
# ---------------------------------------------------------------------------

def _rssi_of_ap(ap):
    r = ap.get("rssi")
    if r is None:
        pct = ap.get("signal_pct")
        r = signal_to_rssi(pct) if pct is not None else -100
    try:
        return int(r)
    except Exception:
        return -100


def analyze_wifi(aps, own, net_info, scan_ms, wifi_error="", wifi_hint="", meta=None):
    t0 = time.time()
    measured_at = _now_iso()
    clean = []
    for ap in aps or []:
        ch = int(ap.get("ch") or 0)
        if ch <= 0:
            continue
        rssi = _rssi_of_ap(ap)
        bssid = str(ap.get("bssid") or "").upper()
        ssid = _clean_ssid(ap.get("ssid") or "", 64) or "(oculta)"
        hidden = bool(ap.get("hidden")) or ssid == "(oculta)"
        enc = auth_norm(ap.get("enc") or "")
        band_hint = ap.get("band") or ""
        freq_mhz = int(ap.get("freq_mhz") or 0)
        band = _channel_to_band(ch, band_hint, freq_mhz)
        if not freq_mhz:
            freq_mhz = _channel_to_freq(ch, band)
        if not band:
            band = _freq_to_band(freq_mhz)
        width = int(ap.get("width_mhz") or 0)
        if not width:
            width = 40 if ap.get("ht_40mhz") else 20
        phy = _clean_text(ap.get("phy") or ap.get("radio") or "", 40)
        ht = bool(ap.get("ht") or ap.get("ht_40mhz"))
        vht = bool(ap.get("vht"))
        he = bool(ap.get("he"))
        eht = bool(ap.get("eht"))
        wifi_gen = _clean_text(ap.get("wifi_gen") or "", 40) or _wifi_gen_from_flags(phy, ht=ht, vht=vht, he=he, eht=eht)
        if not phy:
            if eht:
                phy = "802.11be (Wi-Fi 7)"
            elif he:
                phy = "802.11ax (Wi-Fi 6/6E)"
            elif vht:
                phy = "802.11ac (Wi-Fi 5)"
            elif ht:
                phy = "802.11n (Wi-Fi 4)"
            elif band == "5 GHz":
                phy = "802.11a (OFDM)"
            elif band == "2.4 GHz":
                phy = "802.11g (ERP)"
        wpa3 = bool(ap.get("wpa3")) or auth_has_wpa3(enc)
        wpa2 = bool(ap.get("wpa2")) or enc in ("WPA2", "WPA2-Enterprise", "WPA2/WPA3")
        wpa_legacy = bool(ap.get("wpa")) or auth_is_wpa_legacy(enc)
        owe = bool(ap.get("owe")) or enc == "WPA3 (OWE)"
        enterprise = bool(ap.get("enterprise")) or "Enterprise" in enc
        pmf = str(ap.get("pmf") or "").strip().lower()
        if pmf not in ("obrigatorio", "opcional", "desligado"):
            if enc == "WPA3" or owe:
                pmf = "obrigatorio"
            elif enc == "WPA2/WPA3":
                pmf = "opcional"
            else:
                pmf = "desconhecido"
        wps_info = ap.get("wps_info") if isinstance(ap.get("wps_info"), dict) else {}
        bss_load = ap.get("bss_load") if isinstance(ap.get("bss_load"), dict) else None
        vendor, randomized = wifi_vendor_from_bssid(bssid)
        sig_pct = ap.get("signal_pct")
        if sig_pct is None:
            sig_pct = wifi_quality_pct(rssi)
        rates = []
        for rv in ap.get("rates_mbps") or []:
            try:
                rv = round(float(rv), 1)
                if rv > 0 and rv not in rates:
                    rates.append(rv)
            except Exception:
                pass
        rates.sort()
        max_rate = ap.get("max_rate_mbps")
        if max_rate is None and rates:
            max_rate = max(rates)
        try:
            max_rate = round(float(max_rate), 1) if max_rate is not None else None
        except Exception:
            max_rate = None
        clean.append({
            "ssid": ssid, "bssid": bssid, "rssi": rssi, "ch": ch, "enc": enc,
            "hidden": hidden, "signal_pct": sig_pct,
            "cipher": _clean_text(ap.get("cipher") or "", 40),
            "radio": phy, "phy": phy, "wifi_gen": wifi_gen,
            "band": band, "freq_mhz": freq_mhz, "width_mhz": width,
            "vendor": vendor, "randomized_mac": randomized,
            "wpa3": wpa3, "wpa2": wpa2, "wpa": wpa_legacy, "owe": owe, "enterprise": enterprise,
            "pmf": pmf,
            "wps": bool(ap.get("wps")), "wps_info": wps_info,
            "wps_locked": bool(ap.get("wps_locked") or wps_info.get("locked")),
            "roaming_11r": bool(ap.get("roaming_11r")),
            "roaming_11k": bool(ap.get("roaming_11k")),
            "roaming_11v": bool(ap.get("roaming_11v")),
            "neighbor_report": bool(ap.get("neighbor_report")),
            "mobility_domain": _clean_text(ap.get("mobility_domain") or "", 8),
            "wmm": bool(ap.get("wmm")),
            "bss_load": bss_load,
            "country": _clean_text(ap.get("country") or "", 3).upper(),
            "passpoint": bool(ap.get("passpoint")),
            "max_rate_mbps": max_rate, "rates_mbps": rates,
            "beacon_interval_ms": ap.get("beacon_interval_ms"),
            "noise_dbm": ap.get("noise_dbm"), "snr_db": ap.get("snr_db"),
            "link_quality": ap.get("link_quality"),
            "bss_type": _clean_text(ap.get("bss_type") or "", 20),
            "in_reg_domain": bool(ap.get("in_reg_domain")),
            "capabilities": ap.get("capabilities"),
            "ie_ids": list(ap.get("ie_ids") or [])[:32],
            "ie_count": int(ap.get("ie_count") or len(ap.get("ie_ids") or [])),
            "security_flags": list(ap.get("security_flags") or []),
            "akms": list(ap.get("akms") or []),
            "ht_40mhz": bool(ap.get("ht_40mhz")), "vht": vht, "he": he, "eht": eht,
        })
    clean.sort(key=lambda a: a["rssi"], reverse=True)
    used = len(clean)

    own_ssid = _clean_ssid((own or {}).get("ssid") or "", 64)
    own_bssid = str((own or {}).get("bssid") or "").upper()
    own_ch = int((own or {}).get("channel") or 0)
    own_rssi = (own or {}).get("rssi")
    own_enc = auth_norm((own or {}).get("auth") or "")
    own_ap = None
    for ap in clean:
        if own_bssid and ap["bssid"] and ap["bssid"] == own_bssid:
            own_ap = ap
            break
    if own_ap is None and own_ssid:
        for ap in clean:
            if not ap["hidden"] and ap["ssid"] == own_ssid:
                own_ap = ap
                break
    if own_ap is not None:
        if not own_ch:
            own_ch = own_ap["ch"]
        if own_rssi is None:
            own_rssi = own_ap["rssi"]
        if own_enc == "DESCONHECIDA":
            own_enc = own_ap["enc"]
    if own_ssid and own_rssi is None and (own or {}).get("signal_pct") is not None:
        own_rssi = signal_to_rssi((own or {}).get("signal_pct"))
    if own_rssi is not None:
        try:
            own_rssi = int(own_rssi)
        except Exception:
            own_rssi = None
    has_own = bool(own_ssid or own_bssid)
    own_found = own_ap is not None
    own_band = own_ap["band"] if own_ap else _channel_to_band(own_ch, (own or {}).get("band") or "", (own or {}).get("freq_mhz") or 0)

    ch_aps = {c: 0 for c in range(1, 14)}
    ch_score = {c: 0 for c in range(1, 14)}
    ch5_aps = {}
    ch5_score = {}
    ch6_aps = {}
    ch6_score = {}
    open_count = wep_count = wpa2_count = wpa3_count = hidden_count = 0
    wpa_count = wps_count = pmf_req = pmf_opt = pmf_off = 0
    wifi6_count = wifi7_count = ghz5_count = ghz6_count = 0
    enterprise_count = owe_count = passpoint_count = 0
    r11r_count = r11k_count = r11v_count = 0
    for ap in clean:
        if ap["hidden"]:
            hidden_count += 1
        if auth_is_open(ap["enc"]):
            open_count += 1
        if auth_is_wep(ap["enc"]):
            wep_count += 1
        if ap["wpa2"]:
            wpa2_count += 1
        if ap["wpa3"]:
            wpa3_count += 1
        if ap["wpa"]:
            wpa_count += 1
        if ap["wps"]:
            wps_count += 1
        if ap["pmf"] == "obrigatorio":
            pmf_req += 1
        elif ap["pmf"] == "opcional":
            pmf_opt += 1
        elif ap["pmf"] == "desligado":
            pmf_off += 1
        if ap["eht"] or "Wi-Fi 7" in ap["wifi_gen"]:
            wifi7_count += 1
        elif ap["he"] or "Wi-Fi 6" in ap["wifi_gen"]:
            wifi6_count += 1
        if ap["band"] == "6 GHz":
            ghz6_count += 1
        elif ap["band"] == "5 GHz":
            ghz5_count += 1
        if ap["enterprise"]:
            enterprise_count += 1
        if ap["owe"]:
            owe_count += 1
        if ap["passpoint"]:
            passpoint_count += 1
        if ap["roaming_11r"]:
            r11r_count += 1
        if ap["roaming_11k"]:
            r11k_count += 1
        if ap["roaming_11v"]:
            r11v_count += 1
        if ap["rssi"] < -88:
            continue
        w = max(4, 100 + ap["rssi"])
        ch = ap["ch"]
        width = int(ap.get("width_mhz") or 20)
        if ap["band"] == "2.4 GHz" or 1 <= ch <= 14:
            if 1 <= ch <= 13:
                ch_aps[ch] += 1
                for c in range(1, 14):
                    d = abs(c - ch)
                    f = 1.0 if d == 0 else (0.5 if d <= 2 else (0.25 if d <= 4 else 0.0))
                    ch_score[c] += int(w * f)
        elif ap["band"] == "6 GHz" or ch >= 178:
            ch6_aps[ch] = ch6_aps.get(ch, 0) + 1
            ch6_score[ch] = ch6_score.get(ch, 0) + w
            offsets = [4]
            if width >= 40:
                offsets.append(8)
            if width >= 80:
                offsets += [12, 16]
            if width >= 160:
                offsets += [20, 24, 28, 32]
            for off in offsets:
                for c in (ch - off, ch + off):
                    if 1 <= c <= 233:
                        ch6_score[c] = ch6_score.get(c, 0) + int(w * 0.25)
        else:
            ch5_aps[ch] = ch5_aps.get(ch, 0) + 1
            ch5_score[ch] = ch5_score.get(ch, 0) + w
            offsets = [4]
            if width >= 40:
                offsets.append(8)
            if width >= 80:
                offsets += [12, 16]
            if width >= 160:
                offsets += [20, 24, 28, 32]
            for off in offsets:
                for c in (ch - off, ch + off):
                    if 32 <= c <= 177:
                        ch5_score[c] = ch5_score.get(c, 0) + int(w * 0.25)

    best_non_overlap = 1
    best_non_overlap_score = 10 ** 9
    for c in (1, 6, 11):
        if ch_score[c] < best_non_overlap_score:
            best_non_overlap_score = ch_score[c]
            best_non_overlap = c
    best_any = min(range(1, 14), key=lambda c: ch_score[c])
    best_5g = 36
    best_5g_score = 10 ** 9
    for c in (36, 40, 44, 48, 149, 153, 157, 161):
        s = ch5_score.get(c, 0)
        if s < best_5g_score:
            best_5g_score = s
            best_5g = c
    psc_6g = (5, 21, 37, 53, 69, 85, 101, 117, 133, 149, 165, 181, 197, 213, 229)
    best_6g = 5
    best_6g_score = 10 ** 9
    for c in psc_6g:
        s = ch6_score.get(c, 0)
        if s < best_6g_score:
            best_6g_score = s
            best_6g = c

    own_ch_aps = 0
    strongest_same_ch = -127
    for ap in clean:
        if own_bssid and ap["bssid"] and ap["bssid"] == own_bssid:
            continue
        if own_ch and ap["ch"] == own_ch and (not own_band or ap["band"] == own_band):
            own_ch_aps += 1
            if ap["rssi"] > strongest_same_ch:
                strongest_same_ch = ap["rssi"]

    own_measured = bool(has_own and own_rssi is not None and own_ch)
    alerts = []

    def add_alert(level, text):
        alerts.append({"level": level, "text": text})

    if not has_own:
        add_alert("INFO", "Sem conexao Wi-Fi ativa neste dispositivo (ex.: Ethernet/cabo ou Wi-Fi desligado). O espectro abaixo mostra as redes ao alcance.")
    elif not own_measured:
        add_alert("INFO", f"Conexao Wi-Fi atual identificada como '{own_ssid or own_bssid}', mas a varredura Wi-Fi do sistema nao retornou sinal, canal e criptografia.")
    else:
        if auth_is_open(own_enc):
            add_alert("ALTO", "A rede Wi-Fi atual esta ABERTA (sem senha). Ative WPA2/WPA3 imediatamente no roteador.")
        elif auth_is_wep(own_enc):
            add_alert("ALTO", "A rede Wi-Fi atual usa WEP, que e quebravel em minutos. Troque para WPA2-AES ou WPA3.")
        elif auth_is_wpa_legacy(own_enc):
            add_alert("ALTO", "A rede Wi-Fi atual usa WPA/TKIP (obsoleto). Configure WPA2-AES ou WPA2/WPA3 misto.")
        elif auth_has_wpa3(own_enc):
            add_alert("INFO", "Boa: WPA3 ativo (ou modo misto WPA2/WPA3) na rede atual.")
        elif own_found:
            add_alert("MEDIO", "A rede atual esta em WPA2. Se o roteador suportar, habilite WPA2/WPA3 misto.")
        if own_rssi is not None and own_rssi < -70:
            add_alert("MEDIO", f"Sinal fraco no ponto de uso ({own_rssi} dBm). Aproxime o dispositivo do roteador ou use repetidor/mesh.")
        if own_ch_aps >= 3:
            add_alert("MEDIO", f"{own_ch_aps} AP(s) vizinho(s) no mesmo canal {own_ch}. Migre para o canal {best_non_overlap}.")
        if strongest_same_ch > (own_rssi if own_rssi is not None else -127) + 10:
            add_alert("MEDIO", f"Ha um AP vizinho mais forte que o seu no mesmo canal ({strongest_same_ch} dBm).")
        if own_ch and own_band == "2.4 GHz" and own_ch != best_non_overlap:
            add_alert("INFO", f"Canal recomendado em 2,4 GHz: {best_non_overlap} (1/6/11 nao se sobrepoem).")
        if own_ap is not None:
            if own_ap["pmf"] == "desligado" and not (auth_is_open(own_enc) or auth_is_wep(own_enc) or auth_is_wpa_legacy(own_enc)):
                add_alert("MEDIO", "PMF (802.11w) desligado na rede atual. Ative PMF opcional/obrigatorio para proteger contra desautenticacao forjada.")
            if own_ap["wps"]:
                add_alert("MEDIO", "WPS ativo na rede atual (risco de forca bruta no PIN). Desative o WPS no roteador.")
            if own_ap["band"] == "2.4 GHz" and int(own_ap.get("width_mhz") or 20) >= 40:
                add_alert("MEDIO", "Largura de 40 MHz em 2,4 GHz aumenta interferencia. Prefira 20 MHz em 2,4 GHz e 80 MHz em 5 GHz.")
            if own_ap.get("bss_load") and int(own_ap["bss_load"].get("utilization_pct") or 0) >= 60:
                add_alert("MEDIO", f"Alta ocupacao do canal na rede atual (BSS Load {own_ap['bss_load'].get('utilization_pct')}%). Reduza clientes ou migre para 5 GHz.")
            roam = [x for x, ok in (("802.11r", own_ap["roaming_11r"]), ("802.11k", own_ap["roaming_11k"]), ("802.11v", own_ap["roaming_11v"])) if ok]
            if roam:
                add_alert("INFO", "Roaming rapido detectado na rede atual: " + ", ".join(roam) + ".")
            if own_ap["passpoint"]:
                add_alert("INFO", "Beacon com indicacao Passpoint/Hotspot 2.0 na rede atual.")
    if open_count > 0:
        add_alert("INFO", f"{open_count} rede(s) vizinha(s) aberta(s) no alcance. Nao se conecte a elas.")
    if wpa_count > 0:
        add_alert("INFO", f"{wpa_count} rede(s) ainda usam WPA/TKIP legado. Atualize para WPA2-AES ou WPA3.")
    if wps_count > 0:
        add_alert("INFO", f"{wps_count} rede(s) no alcance anunciam WPS ativo. Desative WPS nos roteadores.")
    if hidden_count > 0:
        add_alert("INFO", f"{hidden_count} BSSID(s) com SSID oculto no alcance (ocultar SSID nao substitui criptografia forte).")
    if ghz6_count > 0:
        add_alert("INFO", f"{ghz6_count} rede(s) em 6 GHz (Wi-Fi 6E/7) detectada(s). 6 GHz oferece menos interferencia quando o cliente suporta.")
    if wifi7_count > 0:
        add_alert("INFO", f"{wifi7_count} rede(s) com 802.11be (Wi-Fi 7) no alcance.")
    if passpoint_count > 0:
        add_alert("INFO", f"{passpoint_count} rede(s) com Passpoint/Hotspot 2.0 no alcance.")
    if used >= 20:
        add_alert("INFO", f"Ambiente Wi-Fi muito congestionado ({used} APs visiveis). Use 5 GHz ou 6 GHz quando possivel.")
    if wifi_error and not any(wifi_error in a["text"] for a in alerts):
        add_alert("INFO", "Varredura Wi-Fi indisponivel: " + wifi_error)

    score = None
    if has_own and own_measured:
        score = 100
        if auth_is_open(own_enc):
            score -= 60
        elif auth_is_wep(own_enc):
            score -= 50
        elif auth_is_wpa_legacy(own_enc):
            score -= 30
        elif auth_has_wpa3(own_enc):
            score -= 0
        elif own_found:
            score -= 12
        if own_rssi is not None and own_rssi < -70:
            score -= 10
        if own_ch_aps >= 3:
            score -= 8
        if used >= 20:
            score -= 5
        if own_ap is not None:
            if own_ap["wps"]:
                score -= 8
            if own_ap["pmf"] == "desligado" and not (auth_is_open(own_enc) or auth_is_wep(own_enc) or auth_is_wpa_legacy(own_enc)):
                score -= 5
        score = max(0, score)

    channel_load = []
    for c in range(1, 14):
        channel_load.append({
            "ch": c, "aps": ch_aps[c], "score": ch_score[c],
            "own": bool(own_ch == c and own_band == "2.4 GHz"), "recommended": bool(c == best_non_overlap),
        })
    channel_load_5g = []
    for c in sorted(ch5_aps.keys()):
        channel_load_5g.append({
            "ch": c, "aps": ch5_aps[c], "score": ch5_score.get(c, 0),
            "own": bool(own_ch == c and own_band == "5 GHz"), "recommended": bool(c == best_5g),
        })
    channel_load_6g = []
    for c in sorted(ch6_aps.keys()):
        channel_load_6g.append({
            "ch": c, "aps": ch6_aps[c], "score": ch6_score.get(c, 0),
            "own": bool(own_ch == c and own_band == "6 GHz"), "recommended": bool(c == best_6g),
        })

    aps_out = []
    for ap in clean:
        same_ssid = 0
        same_ssid_other_ch = 0
        if not ap["hidden"]:
            for other in clean:
                if other is ap or other["hidden"]:
                    continue
                if other["ssid"] == ap["ssid"]:
                    same_ssid += 1
                    if other["ch"] != ap["ch"] or other["band"] != ap["band"]:
                        same_ssid_other_ch += 1
        tech = []
        enc = ap["enc"]
        if ap["owe"]:
            tech.append("WPA3-OWE (Enhanced Open, sem senha mas criptografado)")
        elif auth_has_wpa3(enc):
            if enc == "WPA2/WPA3":
                tech.append("WPA2/WPA3 misto (PMF " + ("obrigatorio" if ap["pmf"] == "obrigatorio" else "opcional/provavel") + ")")
            elif "Enterprise" in enc:
                tech.append("WPA3-Enterprise (802.1X/RADIUS)")
            else:
                tech.append("WPA3 (PMF/802.11w obrigatorio)")
        elif enc == "WPA2-Enterprise":
            tech.append("WPA2-Enterprise (802.1X/RADIUS)")
        elif auth_is_open(enc):
            tech.append("ABERTA (sem criptografia)")
        elif auth_is_wep(enc):
            tech.append("WEP (obsoleto e quebravel)")
        elif auth_is_wpa_legacy(enc):
            tech.append("WPA/TKIP legado")
        elif enc == "WPA2":
            tech.append("WPA2" + (" (PMF opcional)" if ap["pmf"] == "opcional" else ""))
        if ap["pmf"] == "obrigatorio":
            tech.append("PMF 802.11w obrigatorio")
        elif ap["pmf"] == "opcional":
            tech.append("PMF 802.11w opcional")
        elif ap["pmf"] == "desligado":
            tech.append("PMF 802.11w desligado")
        if ap["wps"]:
            wps_txt = "WPS ativo"
            if ap["wps_locked"]:
                wps_txt += " (bloqueado)"
            if ap["wps_info"].get("manufacturer"):
                wps_txt += " - " + ap["wps_info"]["manufacturer"]
            tech.append(wps_txt)
        if ap["roaming_11r"]:
            tech.append("802.11r FT (roaming rapido)" + ((" dom " + ap["mobility_domain"]) if ap["mobility_domain"] else ""))
        if ap["roaming_11k"]:
            tech.append("802.11k (neighbor report)" if ap["neighbor_report"] else "802.11k (radio resource)")
        if ap["roaming_11v"]:
            tech.append("802.11v (BSS transition)")
        if ap["wmm"]:
            tech.append("WMM/QoS")
        if ap["passpoint"]:
            tech.append("Passpoint/Hotspot 2.0")
        if ap["width_mhz"]:
            tech.append("largura " + str(ap["width_mhz"]) + " MHz")
        if ap["wifi_gen"]:
            tech.append(ap["wifi_gen"])
        if ap["country"]:
            tech.append("pais " + ap["country"])
        if ap["max_rate_mbps"]:
            tech.append("taxa maxima " + str(ap["max_rate_mbps"]) + " Mbps")
        if ap["bss_load"]:
            tech.append("BSS Load " + str(ap["bss_load"].get("utilization_pct", 0)) + "% (" + str(ap["bss_load"].get("stations", 0)) + " clientes)")
        if ap["noise_dbm"] is not None:
            tech.append("ruido " + str(ap["noise_dbm"]) + " dBm" + ((" / SNR " + str(ap["snr_db"]) + " dB") if ap["snr_db"] is not None else ""))
        if ap["vendor"]:
            tech.append("fabricante " + ap["vendor"])
        if ap["randomized_mac"]:
            tech.append("MAC aleatorio/privado")
        if same_ssid >= 1:
            tech.append(f"mesh/repetidor/roaming: mesmo SSID em {same_ssid + 1} BSSIDs")
        if same_ssid_other_ch >= 1:
            tech.append("band steering / multi-AP: mesmo SSID em canais/bandas diferentes")
        if ap["band"] == "2.4 GHz" and ap["ch"] not in (1, 6, 11):
            tech.append(f"canal {ap['ch']} fora do padrao 1/6/11 (sobreposicao)")
        if ap["band"] == "5 GHz":
            tech.append("5 GHz (menos interferencia)")
        if ap["band"] == "6 GHz":
            tech.append("6 GHz (Wi-Fi 6E/7, pouca interferencia)")
        if not tech:
            tech.append("sem indicios adicionais no beacon")
        aps_out.append({
            "ssid": ap["ssid"], "bssid": ap["bssid"], "rssi": ap["rssi"], "ch": ap["ch"],
            "enc": enc, "hidden": ap["hidden"], "quality": wifi_quality_pct(ap["rssi"]),
            "own": bool((own_bssid and ap["bssid"] and ap["bssid"] == own_bssid) or (own_ap is ap)),
            "distance_m": wifi_distance_m(ap["rssi"]),
            "same_ssid_bssids": same_ssid + 1,
            "tech": tech,
            "band": ap["band"], "freq_mhz": ap["freq_mhz"], "width_mhz": ap["width_mhz"],
            "signal_pct": ap["signal_pct"], "radio": ap["radio"], "phy": ap["phy"], "wifi_gen": ap["wifi_gen"],
            "vendor": ap["vendor"], "randomized_mac": ap["randomized_mac"],
            "cipher": ap["cipher"], "security_flags": ap["security_flags"], "akms": ap["akms"],
            "pmf": ap["pmf"], "wpa3": ap["wpa3"], "wpa2": ap["wpa2"], "wpa": ap["wpa"],
            "owe": ap["owe"], "enterprise": ap["enterprise"],
            "wps": ap["wps"], "wps_info": ap["wps_info"], "wps_locked": ap["wps_locked"],
            "roaming_11r": ap["roaming_11r"], "roaming_11k": ap["roaming_11k"], "roaming_11v": ap["roaming_11v"],
            "neighbor_report": ap["neighbor_report"], "mobility_domain": ap["mobility_domain"],
            "wmm": ap["wmm"], "bss_load": ap["bss_load"], "country": ap["country"], "passpoint": ap["passpoint"],
            "max_rate_mbps": ap["max_rate_mbps"], "rates_mbps": ap["rates_mbps"],
            "beacon_interval_ms": ap["beacon_interval_ms"], "noise_dbm": ap["noise_dbm"], "snr_db": ap["snr_db"],
            "link_quality": ap["link_quality"], "bss_type": ap["bss_type"], "in_reg_domain": ap["in_reg_domain"],
            "capabilities": ap["capabilities"], "ie_count": ap["ie_count"], "ie_ids": ap["ie_ids"],
            "ht_40mhz": ap["ht_40mhz"], "vht": ap["vht"], "he": ap["he"], "eht": ap["eht"],
        })

    def _gen_rank(g):
        if "Wi-Fi 7" in g or "11be" in g:
            return 6
        if "Wi-Fi 6" in g or "11ax" in g:
            return 5
        if "Wi-Fi 5" in g or "11ac" in g:
            return 4
        if "Wi-Fi 4" in g or "11n" in g:
            return 3
        if "11a" in g or "11g" in g:
            return 2
        if "11b" in g:
            return 1
        return 0

    groups = []
    seen_ssids = set()
    for ap in clean:
        if ap["hidden"] or ap["ssid"] in seen_ssids:
            continue
        seen_ssids.add(ap["ssid"])
        bssids = [x for x in clean if not x["hidden"] and x["ssid"] == ap["ssid"]]
        chans = sorted({x["ch"] for x in bssids})
        bands = sorted({x["band"] for x in bssids if x["band"]})
        widths = sorted({x["width_mhz"] for x in bssids if x["width_mhz"]})
        vendors = sorted({x["vendor"] for x in bssids if x["vendor"]})
        best = bssids[0]
        top_gen = max((x["wifi_gen"] for x in bssids), key=_gen_rank)
        top_rate = max((x["max_rate_mbps"] or 0) for x in bssids)
        own_group = bool(own_ssid and ap["ssid"] == own_ssid) or any(x["bssid"] == own_bssid for x in bssids)
        groups.append({
            "ssid": ap["ssid"],
            "bssids": len(bssids),
            "channels": len(chans),
            "best_rssi": best["rssi"],
            "enc": best["enc"],
            "own": own_group,
            "mesh_like": len(bssids) > 1,
            "hidden": False,
            "bands": bands,
            "channels_list": chans,
            "channel_widths": widths,
            "vendors": vendors,
            "pmf": best["pmf"],
            "wpa3": any(x["wpa3"] for x in bssids),
            "wpa2": any(x["wpa2"] for x in bssids),
            "wps": any(x["wps"] for x in bssids),
            "roaming_11r": any(x["roaming_11r"] for x in bssids),
            "roaming_11k": any(x["roaming_11k"] for x in bssids),
            "roaming_11v": any(x["roaming_11v"] for x in bssids),
            "wifi_gen": top_gen,
            "max_rate_mbps": top_rate if top_rate else None,
            "band_steering": (len(bands) > 1 or len(chans) > 1),
            "bssid_details": [
                {
                    "bssid": x["bssid"], "rssi": x["rssi"], "ch": x["ch"], "band": x["band"],
                    "width_mhz": x["width_mhz"], "enc": x["enc"], "pmf": x["pmf"],
                    "wps": x["wps"], "wifi_gen": x["wifi_gen"], "vendor": x["vendor"],
                }
                for x in bssids
            ],
        })
    for ap in clean:
        if not ap["hidden"]:
            continue
        groups.append({
            "ssid": "(oculta)",
            "bssids": 1,
            "channels": 1,
            "best_rssi": ap["rssi"],
            "enc": ap["enc"],
            "own": False,
            "mesh_like": False,
            "hidden": True,
            "bands": [ap["band"]] if ap["band"] else [],
            "channels_list": [ap["ch"]],
            "channel_widths": [ap["width_mhz"]],
            "vendors": [ap["vendor"]] if ap["vendor"] else [],
            "pmf": ap["pmf"],
            "wpa3": ap["wpa3"],
            "wpa2": ap["wpa2"],
            "wps": ap["wps"],
            "roaming_11r": ap["roaming_11r"],
            "roaming_11k": ap["roaming_11k"],
            "roaming_11v": ap["roaming_11v"],
            "wifi_gen": ap["wifi_gen"],
            "max_rate_mbps": ap["max_rate_mbps"],
            "band_steering": False,
            "bssid_details": [
                {
                    "bssid": ap["bssid"], "rssi": ap["rssi"], "ch": ap["ch"], "band": ap["band"],
                    "width_mhz": ap["width_mhz"], "enc": ap["enc"], "pmf": ap["pmf"],
                    "wps": ap["wps"], "wifi_gen": ap["wifi_gen"], "vendor": ap["vendor"],
                }
            ],
        })
    groups.sort(key=lambda g: g["best_rssi"], reverse=True)

    own_out = None
    if has_own:
        own_out = {
            "ssid": own_ssid or "(oculta)",
            "bssid": own_bssid or (own_ap["bssid"] if own_ap else ""),
            "rssi": own_rssi if own_measured else None,
            "channel": own_ch if own_measured else None,
            "enc": own_enc,
            "enc_found": own_found,
            "wpa3": auth_has_wpa3(own_enc),
            "open": auth_is_open(own_enc),
            "wep": auth_is_wep(own_enc),
            "quality": wifi_quality_pct(own_rssi) if own_measured else None,
            "quality_label": wifi_quality_label(wifi_quality_pct(own_rssi)) if own_measured else "Nao medido",
            "distance_m": wifi_distance_m(own_rssi) if own_measured else None,
            "signal_pct": (own or {}).get("signal_pct"),
            "radio": (own or {}).get("radio") or "",
            "measured": own_measured,
            "band": own_band,
            "freq_mhz": own_ap["freq_mhz"] if own_ap else ((own or {}).get("freq_mhz") or _channel_to_freq(own_ch, own_band)),
            "width_mhz": own_ap["width_mhz"] if own_ap else None,
            "phy": own_ap["phy"] if own_ap else "",
            "wifi_gen": own_ap["wifi_gen"] if own_ap else "",
            "vendor": own_ap["vendor"] if own_ap else "",
            "pmf": own_ap["pmf"] if own_ap else "desconhecido",
            "wps": own_ap["wps"] if own_ap else False,
            "wps_locked": own_ap["wps_locked"] if own_ap else False,
            "roaming_11r": own_ap["roaming_11r"] if own_ap else False,
            "roaming_11k": own_ap["roaming_11k"] if own_ap else False,
            "roaming_11v": own_ap["roaming_11v"] if own_ap else False,
            "bss_load": own_ap["bss_load"] if own_ap else None,
            "country": own_ap["country"] if own_ap else "",
            "max_rate_mbps": own_ap["max_rate_mbps"] if own_ap else None,
            "cipher": own_ap["cipher"] if own_ap else "",
            "security_flags": own_ap["security_flags"] if own_ap else [],
            "akms": own_ap["akms"] if own_ap else [],
            "noise_dbm": own_ap["noise_dbm"] if own_ap else None,
            "snr_db": own_ap["snr_db"] if own_ap else None,
        }

    reason = ""
    if has_own and own_measured:
        if own_band == "6 GHz":
            reason = f"Rede atual em 6 GHz (canal {own_ch}); canal PSC recomendado: {best_6g}."
        elif own_band == "5 GHz":
            reason = f"Rede atual em 5 GHz (canal {own_ch}); canal 5 GHz recomendado: {best_5g}."
        elif own_ch == best_non_overlap:
            reason = f"O canal atual ({own_ch}) ja e o menos congestionado entre 1/6/11."
        else:
            reason = f"Canal {best_non_overlap} esta mais livre que o atual ({own_ch}). Se o roteador estiver em canal automatico, force o canal {best_non_overlap}."
    elif has_own:
        reason = "Sem medicao de sinal/canal da rede atual; a varredura Wi-Fi do sistema nao retornou dados."
    else:
        reason = "Sem conexao Wi-Fi atual; a analise mostra apenas o ambiente ao alcance."

    has_5g = any(a["band"] == "5 GHz" or 32 <= a["ch"] <= 177 for a in clean) or own_band == "5 GHz"
    has_6g = any(a["band"] == "6 GHz" or a["ch"] >= 178 for a in clean) or own_band == "6 GHz"
    band_parts = []
    if any(a["band"] == "2.4 GHz" for a in clean) or own_band == "2.4 GHz" or (not has_5g and not has_6g):
        band_parts.append("2.4 GHz")
    if has_5g:
        band_parts.append("5 GHz")
    if has_6g:
        band_parts.append("6 GHz")
    bands = " + ".join(band_parts) if band_parts else "2.4 GHz"
    meta_in = meta if isinstance(meta, dict) else {}
    scan_meta = {
        "tool": meta_in.get("tool", ""),
        "platform": meta_in.get("platform", "") or net_info.get("platform", ""),
        "interface": meta_in.get("interface", ""),
        "adapter": meta_in.get("adapter", ""),
        "notes": meta_in.get("notes", ""),
        "scan_ms": scan_ms,
        "measured_at": measured_at,
        "hostname": net_info.get("hostname", ""),
        "aps_total": used,
        "source": "client-local-agent",
    }
    return {
        "ok": True,
        "source": "client-local-agent",
        "source_label": "Dispositivo que esta acessando (agente local)",
        "readonly": True,
        "wifi_available": bool(clean) or own_measured,
        "wifi_connected": has_own,
        "wifi_error": wifi_error,
        "wifi_hint": wifi_hint,
        "scan_ms": scan_ms,
        "measured_at": measured_at,
        "band": bands,
        "has_5g": has_5g,
        "has_6g": has_6g,
        "aps_total": used,
        "aps_listed": used,
        "hostname": net_info.get("hostname", ""),
        "platform": net_info.get("platform", ""),
        "network": net_info,
        "wifi_scan_meta": scan_meta,
        "own": own_out,
        "link": {
            "ip": net_info.get("local_ip", ""),
            "gateway": net_info.get("gateway", ""),
            "mask": net_info.get("mask", ""),
            "dns": net_info.get("dns", ""),
            "mac": net_info.get("mac", ""),
        },
        "counts": {
            "open": open_count, "wep": wep_count, "wpa": wpa_count, "wpa2": wpa2_count,
            "wpa3": wpa3_count, "hidden": hidden_count, "own_channel_aps": own_ch_aps,
            "wps": wps_count, "pmf_required": pmf_req, "pmf_optional": pmf_opt, "pmf_off": pmf_off,
            "wifi6": wifi6_count, "wifi7": wifi7_count, "ghz5": ghz5_count, "ghz6": ghz6_count,
            "enterprise": enterprise_count, "owe": owe_count, "passpoint": passpoint_count,
            "roaming_11r": r11r_count, "roaming_11k": r11k_count, "roaming_11v": r11v_count,
            "mesh_like": sum(1 for g in groups if g["mesh_like"]),
            "total_ssids": len([g for g in groups if not g["hidden"]]),
            "total_bssids": used,
        },
        "channel_load": channel_load,
        "channel_load_5g": channel_load_5g,
        "channel_load_6g": channel_load_6g,
        "recommended_channel": best_non_overlap,
        "recommended_channel_5g": best_5g,
        "recommended_channel_6g": best_6g if has_6g else None,
        "best_channel_any": best_any,
        "own_channel_score": ch_score.get(own_ch, 0) if (1 <= own_ch <= 13 and own_band == "2.4 GHz") else 0,
        "recommended_score": best_non_overlap_score,
        "recommended_reason": reason,
        "score": score,
        "alerts": alerts,
        "ssid_groups": groups,
        "aps": aps_out,
        "analysis_ms": int((time.time() - t0) * 1000),
    }


def scan_wifi_payload():
    t0 = time.time()
    net = get_network_info()
    own = current_wifi()
    aps, err, hint, meta = scan_wifi_aps()
    scan_ms = int((time.time() - t0) * 1000)
    if not aps and own.get("error") and not err:
        err = own.get("error", "")
        hint = own.get("hint", "")
    return analyze_wifi(aps, own, net, scan_ms, err, hint, meta)


# ---------------------------------------------------------------------------
# Status / HTTP server
# ---------------------------------------------------------------------------

def _wifi_tool_name() -> str:
    if IS_WINDOWS:
        if shutil.which("netsh"):
            return "wlanapi+netsh"
        return "wlanapi"
    if IS_LINUX:
        if shutil.which("nmcli"):
            return "nmcli"
        if shutil.which("iw"):
            return "iw"
        return ""
    if IS_MAC:
        if _macos_airport_path():
            return "airport"
        if shutil.which("system_profiler"):
            return "system_profiler"
        return ""
    return ""


def status_payload():
    tool = _wifi_tool_name()
    note = "Agente local de rede: mede Wi-Fi e LAN do dispositivo que esta acessando a pagina."
    if IS_WINDOWS:
        note += " No Windows, a varredura Wi-Fi exige Localizacao ativada e pode exigir execucao como administrador."
    return {
        "ok": True,
        "agent": "network-local-agent",
        "version": VERSION,
        "platform": platform.platform(),
        "python": platform.python_version(),
        "hostname": socket.gethostname(),
        "wifi_tool": tool,
        "capabilities": {
            "wifi_scan": bool(tool),
            "lan_scan": True,
            "inspect": True,
            "dlna": True,
            "arbitrary_commands": False,
            "write": False,
        },
        "endpoints": ["/status", "/network", "/wifi/scan", "/lan/scan", "/dlna", "/inspect"],
        "note": note,
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "CanalQbNetworkAgent/" + VERSION

    def log_message(self, fmt, *args):
        sys.stderr.write("[network-local-agent] " + (fmt % args) + "\n")

    def _cors(self):
        origin = self.headers.get("Origin", "")
        if origin and _origin_allowed(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Agent-Token")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        if self.headers.get("Access-Control-Request-Private-Network", "").lower() == "true":
            self.send_header("Access-Control-Allow-Private-Network", "true")

    def _json(self, code: int, obj):
        body = json.dumps(obj, ensure_ascii=True).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(body)

    def _check_security(self) -> bool:
        origin = self.headers.get("Origin", "")
        if not _origin_allowed(origin):
            self._json(403, {"ok": False, "error": "origem nao autorizada"})
            return False
        token = getattr(self.server, "token", "")
        if token:
            got = self.headers.get("X-Agent-Token", "")
            if got != token:
                self._json(401, {"ok": False, "error": "token ausente ou invalido (X-Agent-Token)"})
                return False
        return True

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self):
        if not self._check_security():
            return
        path = urlparse(self.path).path.rstrip("/") or "/"
        try:
            if path == "/status":
                self._json(200, status_payload())
                return
            if path == "/network":
                net = get_network_info()
                own = current_wifi()
                net = dict(net)
                net["ssid"] = own.get("ssid", "")
                net["wifi_connected"] = bool(own.get("connected"))
                net["wifi_error"] = own.get("error", "")
                net["wifi_hint"] = own.get("hint", "")
                net["ok"] = bool(net.get("local_ip"))
                if not net.get("local_ip"):
                    net["error"] = net.get("error") or "IP local nao identificado"
                self._json(200, net)
                return
            if path == "/wifi/scan":
                self._json(200, scan_wifi_payload())
                return
            if path == "/lan/scan":
                self._json(200, scan_lan())
                return
            if path == "/dlna":
                self._json(200, discover_dlna())
                return
            self._json(404, {"ok": False, "error": "endpoint nao encontrado"})
        except Exception as exc:
            self._json(500, {"ok": False, "error": "falha no agente: " + str(exc)})

    def do_POST(self):
        if not self._check_security():
            return
        path = urlparse(self.path).path.rstrip("/") or "/"
        if path != "/inspect":
            self._json(404, {"ok": False, "error": "endpoint nao encontrado"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0") or "0")
            if length <= 0 or length > 4096:
                self._json(400, {"ok": False, "error": "corpo JSON invalido ou muito grande"})
                return
            raw = self.rfile.read(length)
            data = json.loads(raw.decode("utf-8", errors="replace"))
            ip = str(data.get("ip") or "").strip()
            if not ip:
                self._json(400, {"ok": False, "error": "informe o IP no corpo JSON"})
                return
            self._json(200, inspect_host(ip))
        except Exception as exc:
            self._json(500, {"ok": False, "error": "falha na inspecao: " + str(exc)})


class AgentHTTPServer(ThreadingHTTPServer):
    # No Windows, SO_REUSEADDR permite dois processos na mesma porta; desabilita.
    allow_reuse_address = False
    daemon_threads = True


def main():
    ap = argparse.ArgumentParser(description="Agente local de rede (Wi-Fi/LAN do dispositivo cliente) - Inteligencia CanalQb")
    ap.add_argument("--host", default="127.0.0.1", help="Endereco de escuta (padrao 127.0.0.1)")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"Porta HTTP local (padrao {DEFAULT_PORT})")
    ap.add_argument("--token", default=os.environ.get("NET_AGENT_TOKEN", ""), help="Token opcional (X-Agent-Token)")
    ap.add_argument("--check", action="store_true", help="Imprime o status JSON e sai")
    ap.add_argument("--version", action="version", version="network-local-agent " + VERSION)
    args = ap.parse_args()
    if args.check:
        print(json.dumps(status_payload(), ensure_ascii=False, indent=2))
        return
    if args.host not in ("127.0.0.1", "localhost", "::1"):
        print("AVISO: recomenda-se escutar apenas em 127.0.0.1.", file=sys.stderr)
    try:
        httpd = AgentHTTPServer((args.host, args.port), Handler)
    except OSError as exc:
        print(f"[network-local-agent] ERRO: nao foi possivel escutar em {args.host}:{args.port}: {exc}", file=sys.stderr)
        sys.exit(1)
    httpd.token = args.token or ""
    print(f"[network-local-agent] v{VERSION} em http://{args.host}:{args.port} (wifi_tool={_wifi_tool_name() or 'nenhum'}, lan=ok)")
    if IS_WINDOWS:
        print("[network-local-agent] Dica Windows: ative Localizacao e, se necessario, execute como administrador para o netsh wlan.", file=sys.stderr)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
