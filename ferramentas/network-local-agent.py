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

No Windows, a varredura Wi-Fi usa `netsh wlan` e exige o servico de
Localizacao ativado (Configuracoes > Privacidade e seguranca > Localizacao).
Em alguns Windows tambem e necessario executar como administrador.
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

VERSION = "1.0.0"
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
    if 5000 <= f <= 5900:
        return (f - 5000) // 5
    return 0


def _channel_to_band(ch: int) -> str:
    if 1 <= ch <= 14:
        return "2.4 GHz"
    if ch >= 32:
        return "5 GHz"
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


def _parse_netsh_networks(out: str):
    aps = []
    ssid = ""
    hidden = False
    auth = ""
    enc = ""
    current = None
    for raw in out.splitlines():
        line = raw.rstrip()
        m = re.match(r"^\s*BSSID\s+(\d+)\s*:\s*([0-9A-Fa-f:\-]{17})\s*$", line, re.I)
        if m:
            bssid = m.group(2).replace("-", ":").upper()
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
            }
            aps.append(current)
            continue
        m = re.match(r"^\s*SSID\s+(\d+)\s*:\s*(.*)$", line, re.I)
        if m:
            ssid = _clean_text(m.group(2).strip(), 64)
            hidden = (ssid == "")
            auth = ""
            enc = ""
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


def _windows_wifi_scan():
    rc, out = _run(["netsh", "wlan", "show", "networks", "mode=bssid"], 12)
    err = _windows_wifi_error(out)
    if err:
        return [], err[0], err[1]
    if rc != 0 and not out.strip():
        return [], "Falha ao executar netsh wlan show networks.", "Verifique o servico WLAN AutoConfig."
    return _parse_netsh_networks(out), "", ""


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


def _linux_wifi_scan():
    if shutil.which("nmcli"):
        rc, out = _run(["nmcli", "-t", "-f", "IN-USE,SSID,BSSID,CHAN,SIGNAL,SECURITY", "device", "wifi", "list", "--rescan", "yes"], 15)
        if rc == 0:
            aps = []
            for line in out.splitlines():
                parts = _split_nmcli(line)
                if len(parts) < 6:
                    continue
                _in_use, ssid, bssid, chan, signal, security = parts[:6]
                ch = _parse_int(chan)
                sig = _parse_int(signal)
                if not bssid or not ch:
                    continue
                bssid = bssid.replace("-", ":").upper()
                if not re.match(r"^([0-9A-F]{2}:){5}[0-9A-F]{2}$", bssid):
                    continue
                aps.append({
                    "ssid": _clean_text(ssid, 64) or "(oculta)",
                    "bssid": bssid,
                    "hidden": not bool(ssid.strip()),
                    "enc": auth_norm(security),
                    "cipher": "",
                    "signal_pct": max(0, min(100, sig)) if sig is not None else None,
                    "rssi": signal_to_rssi(sig) if sig is not None else -100,
                    "ch": ch,
                    "radio": "",
                })
            return aps, "", ""
    if shutil.which("iw"):
        rc, out = _run(["iw", "dev"], 4)
        iface = ""
        for line in out.splitlines():
            m = re.match(r"^\s*Interface\s+(\S+)", line)
            if m:
                iface = m.group(1)
                break
        if iface:
            rc2, out2 = _run(["iw", "dev", iface, "scan"], 15)
            if rc2 == 0 and out2.strip():
                aps = []
                cur = None
                for line in out2.splitlines():
                    m = re.match(r"^\s*BSS\s+([0-9A-Fa-f:]{17})", line)
                    if m:
                        if cur:
                            aps.append(cur)
                        cur = {
                            "ssid": "(oculta)", "bssid": m.group(1).upper(), "hidden": True,
                            "enc": "DESCONHECIDA", "cipher": "", "signal_pct": None,
                            "rssi": -100, "ch": 0, "radio": "",
                        }
                        continue
                    if cur is None:
                        continue
                    if line.strip().startswith("SSID:"):
                        ssid = _clean_text(line.split(":", 1)[1], 64)
                        if ssid:
                            cur["ssid"] = ssid
                            cur["hidden"] = False
                    elif line.strip().startswith("signal:"):
                        m2 = re.search(r"(-?\d+(?:\.\d+)?)", line)
                        if m2:
                            cur["rssi"] = int(round(float(m2.group(1))))
                            cur["signal_pct"] = wifi_quality_pct(cur["rssi"])
                    elif line.strip().startswith("freq:"):
                        m2 = re.search(r"(\d+)", line)
                        if m2:
                            cur["ch"] = _freq_to_channel(m2.group(1))
                    elif "RSN:" in line:
                        cur["enc"] = "WPA2"
                    elif "WPA:" in line:
                        if cur["enc"] == "DESCONHECIDA":
                            cur["enc"] = "WPA"
                    elif "capability:" in line and "Privacy" not in line and cur["enc"] == "DESCONHECIDA":
                        cur["enc"] = "ABERTA"
                if cur:
                    aps.append(cur)
                aps = [a for a in aps if a.get("ch")]
                return aps, "", ""
            return [], "Falha ao executar iw scan.", "Execute com permissao (CAP_NET_ADMIN) ou use nmcli."
    return [], "Nenhuma ferramenta Wi-Fi encontrada (nmcli/iw).", "Instale NetworkManager (nmcli) ou iw."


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


def _macos_wifi_scan():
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
                    r"^\s*(.*?)\s+([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})\s+(-?\d+)\s+(\d+)(?:,\d+)?\s+(\S+)\s+(\S+)\s+(.*)$",
                    line,
                )
                if not m:
                    continue
                ssid, bssid, rssi, ch, _ht, _cc, security = m.groups()
                ssid = _clean_text(ssid, 64)
                aps.append({
                    "ssid": ssid or "(oculta)",
                    "bssid": bssid.upper(),
                    "hidden": not bool(ssid),
                    "enc": auth_norm(security),
                    "cipher": "",
                    "signal_pct": wifi_quality_pct(int(rssi)),
                    "rssi": int(rssi),
                    "ch": int(ch),
                    "radio": "",
                })
            return aps, "", ""
    if shutil.which("system_profiler"):
        rc, out = _run(["system_profiler", "SPAirPortDataType", "-json"], 18)
        if rc == 0:
            try:
                data = json.loads(out)
                aps = []
                for item in data.get("SPAirPortDataType", []):
                    for iface in item.get("spairport_airport_interfaces", []):
                        nets = []
                        cur = iface.get("spairport_current_network_information")
                        if cur:
                            nets.append(cur)
                        nets += iface.get("spairport_airport_other_local_wireless_networks", []) or []
                        for net in nets:
                            ssid = _clean_text(net.get("_name", ""), 64)
                            ch = _parse_int(net.get("spairport_airport_network_channel", ""))
                            m = re.search(r"(-?\d+)\s*dBm", str(net.get("spairport_airport_network_signal_noise", "")))
                            rssi = int(m.group(1)) if m else -100
                            bssid = str(net.get("spairport_airport_network_bssid", "") or "").upper()
                            if not ch:
                                continue
                            aps.append({
                                "ssid": ssid or "(oculta)",
                                "bssid": bssid,
                                "hidden": not bool(ssid),
                                "enc": auth_norm(net.get("spairport_security_mode", "")),
                                "cipher": "",
                                "signal_pct": wifi_quality_pct(rssi),
                                "rssi": rssi,
                                "ch": ch,
                                "radio": "",
                            })
                return aps, "", ""
            except Exception as exc:
                return [], "Falha ao interpretar system_profiler: " + str(exc), ""
    return [], "Ferramenta Wi-Fi do macOS indisponivel.", "Use airport ou system_profiler."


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
    return [], "Sistema operacional nao suportado.", ""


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


def analyze_wifi(aps, own, net_info, scan_ms, wifi_error="", wifi_hint=""):
    t0 = time.time()
    clean = []
    for ap in aps or []:
        ch = int(ap.get("ch") or 0)
        if ch <= 0:
            continue
        rssi = _rssi_of_ap(ap)
        bssid = str(ap.get("bssid") or "").upper()
        ssid = _clean_text(ap.get("ssid") or "(oculta)", 64) or "(oculta)"
        hidden = bool(ap.get("hidden")) or ssid == "(oculta)"
        enc = auth_norm(ap.get("enc") or "")
        clean.append({
            "ssid": ssid, "bssid": bssid, "rssi": rssi, "ch": ch, "enc": enc,
            "hidden": hidden, "signal_pct": ap.get("signal_pct"),
            "cipher": ap.get("cipher") or "", "radio": ap.get("radio") or "",
        })
    clean.sort(key=lambda a: a["rssi"], reverse=True)
    used = len(clean)

    own_ssid = _clean_text((own or {}).get("ssid") or "", 64)
    own_bssid = str((own or {}).get("bssid") or "").upper()
    own_ch = int((own or {}).get("channel") or 0)
    own_rssi = (own or {}).get("rssi")
    own_enc = auth_norm((own or {}).get("auth") or "")
    own_found = False
    for ap in clean:
        if own_bssid and ap["bssid"] and ap["bssid"] == own_bssid:
            own_found = True
            if not own_ch:
                own_ch = ap["ch"]
            if own_rssi is None:
                own_rssi = ap["rssi"]
            if own_enc == "DESCONHECIDA":
                own_enc = ap["enc"]
            break
    if not own_found and own_ssid:
        for ap in clean:
            if ap["ssid"] == own_ssid:
                own_found = True
                if not own_ch:
                    own_ch = ap["ch"]
                if own_rssi is None:
                    own_rssi = ap["rssi"]
                if own_enc == "DESCONHECIDA":
                    own_enc = ap["enc"]
                break
    if own_ssid and own_rssi is None and (own or {}).get("signal_pct") is not None:
        own_rssi = signal_to_rssi((own or {}).get("signal_pct"))
    if own_rssi is not None:
        try:
            own_rssi = int(own_rssi)
        except Exception:
            own_rssi = None
    has_own = bool(own_ssid or own_bssid)

    ch_aps = {c: 0 for c in range(1, 14)}
    ch_score = {c: 0 for c in range(1, 14)}
    ch5_aps = {}
    ch5_score = {}
    open_count = wep_count = wpa2_count = wpa3_count = hidden_count = 0
    for ap in clean:
        if ap["hidden"]:
            hidden_count += 1
        if auth_is_open(ap["enc"]):
            open_count += 1
        if auth_is_wep(ap["enc"]):
            wep_count += 1
        if ap["enc"] in ("WPA2", "WPA2-Enterprise"):
            wpa2_count += 1
        if auth_has_wpa3(ap["enc"]):
            wpa3_count += 1
        if ap["rssi"] < -88:
            continue
        w = max(4, 100 + ap["rssi"])
        ch = ap["ch"]
        if 1 <= ch <= 13:
            ch_aps[ch] += 1
            for c in range(1, 14):
                d = abs(c - ch)
                f = 1.0 if d == 0 else (0.5 if d <= 2 else (0.25 if d <= 4 else 0.0))
                ch_score[c] += int(w * f)
        else:
            ch5_aps[ch] = ch5_aps.get(ch, 0) + 1
            ch5_score[ch] = ch5_score.get(ch, 0) + w
            for c in (ch - 4, ch + 4):
                if c >= 32:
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

    own_ch_aps = 0
    strongest_same_ch = -127
    for ap in clean:
        if own_bssid and ap["bssid"] and ap["bssid"] == own_bssid:
            continue
        if own_ch and ap["ch"] == own_ch:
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
        if own_ch and own_ch != best_non_overlap:
            add_alert("INFO", f"Canal recomendado em 2,4 GHz: {best_non_overlap} (1/6/11 nao se sobrepoem).")
    if open_count > 0:
        add_alert("INFO", f"{open_count} rede(s) vizinha(s) aberta(s) no alcance. Nao se conecte a elas.")
    if used >= 20:
        add_alert("INFO", f"Ambiente Wi-Fi muito congestionado ({used} APs visiveis). Use 5 GHz quando possivel.")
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
        score = max(0, score)

    channel_load = []
    for c in range(1, 14):
        channel_load.append({
            "ch": c, "aps": ch_aps[c], "score": ch_score[c],
            "own": bool(own_ch == c), "recommended": bool(c == best_non_overlap),
        })
    channel_load_5g = []
    for c in sorted(ch5_aps.keys()):
        channel_load_5g.append({
            "ch": c, "aps": ch5_aps[c], "score": ch5_score.get(c, 0),
            "own": bool(own_ch == c), "recommended": bool(c == best_5g),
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
                    if other["ch"] != ap["ch"]:
                        same_ssid_other_ch += 1
        tech = []
        enc = ap["enc"]
        if auth_has_wpa3(enc):
            tech.append("WPA2/WPA3 misto (PMF/802.11w provavel)" if enc == "WPA2/WPA3" else "WPA3 (PMF/802.11w obrigatorio)")
        elif enc == "WPA2-Enterprise":
            tech.append("WPA2-Enterprise (802.1X/RADIUS)")
        elif enc == "WPA3-Enterprise":
            tech.append("WPA3-Enterprise (802.1X/RADIUS)")
        elif auth_is_open(enc):
            tech.append("ABERTA (sem criptografia)")
        elif auth_is_wep(enc):
            tech.append("WEP (obsoleto e quebravel)")
        elif auth_is_wpa_legacy(enc):
            tech.append("WPA/TKIP legado")
        radio = _norm(ap.get("radio") or "")
        if "ax" in radio or "wi-fi 6" in radio or "wifi 6" in radio:
            tech.append("Wi-Fi 6/AX (802.11ax)")
        elif "ac" in radio or "wi-fi 5" in radio or "wifi 5" in radio:
            tech.append("Wi-Fi 5/AC (802.11ac)")
        elif "n" in radio and "802.11" in radio:
            tech.append("Wi-Fi 4/N (802.11n)")
        if same_ssid >= 1:
            tech.append(f"mesh/repetidor/roaming: mesmo SSID em {same_ssid + 1} BSSIDs")
        if same_ssid_other_ch >= 1:
            tech.append("band steering / multi-AP: mesmo SSID em canais diferentes")
        if 1 <= ap["ch"] <= 13 and ap["ch"] not in (1, 6, 11):
            tech.append(f"canal {ap['ch']} fora do padrao 1/6/11 (sobreposicao)")
        if ap["ch"] >= 32:
            tech.append("5 GHz (menos interferencia)")
        if not tech:
            tech.append("sem indicios adicionais no beacon")
        aps_out.append({
            "ssid": ap["ssid"], "bssid": ap["bssid"], "rssi": ap["rssi"], "ch": ap["ch"],
            "enc": enc, "hidden": ap["hidden"], "quality": wifi_quality_pct(ap["rssi"]),
            "own": bool(own_bssid and ap["bssid"] and ap["bssid"] == own_bssid),
            "distance_m": wifi_distance_m(ap["rssi"]),
            "same_ssid_bssids": same_ssid + 1,
            "tech": tech,
            "band": _channel_to_band(ap["ch"]),
            "signal_pct": ap.get("signal_pct"),
            "radio": ap.get("radio") or "",
        })

    groups = []
    for ap in clean:
        if ap["hidden"]:
            continue
        if any(g["ssid"] == ap["ssid"] for g in groups):
            continue
        bssids = [x for x in clean if not x["hidden"] and x["ssid"] == ap["ssid"]]
        chans = sorted({x["ch"] for x in bssids})
        groups.append({
            "ssid": ap["ssid"],
            "bssids": len(bssids),
            "channels": len(chans),
            "best_rssi": max(x["rssi"] for x in bssids),
            "enc": ap["enc"],
            "own": bool(own_ssid and ap["ssid"] == own_ssid),
            "mesh_like": len(bssids) > 1,
        })

    own_out = None
    if has_own:
        own_out = {
            "ssid": own_ssid or "(oculta)",
            "bssid": own_bssid,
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
        }

    reason = ""
    if has_own and own_measured:
        if own_ch == best_non_overlap:
            reason = f"O canal atual ({own_ch}) ja e o menos congestionado entre 1/6/11."
        else:
            reason = f"Canal {best_non_overlap} esta mais livre que o atual ({own_ch}). Se o roteador estiver em canal automatico, force o canal {best_non_overlap}."
    elif has_own:
        reason = "Sem medicao de sinal/canal da rede atual; a varredura Wi-Fi do sistema nao retornou dados."
    else:
        reason = "Sem conexao Wi-Fi atual; a analise mostra apenas o ambiente ao alcance."

    has_5g = any(a["ch"] >= 32 for a in clean) or own_ch >= 32
    bands = "2.4 GHz + 5 GHz" if has_5g else "2.4 GHz"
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
        "measured_at": _now_iso(),
        "band": bands,
        "aps_total": used,
        "aps_listed": used,
        "hostname": net_info.get("hostname", ""),
        "platform": net_info.get("platform", ""),
        "network": net_info,
        "own": own_out,
        "link": {
            "ip": net_info.get("local_ip", ""),
            "gateway": net_info.get("gateway", ""),
            "mask": net_info.get("mask", ""),
            "dns": net_info.get("dns", ""),
            "mac": net_info.get("mac", ""),
        },
        "counts": {
            "open": open_count, "wep": wep_count, "wpa2": wpa2_count,
            "wpa3": wpa3_count, "hidden": hidden_count, "own_channel_aps": own_ch_aps,
        },
        "channel_load": channel_load,
        "channel_load_5g": channel_load_5g,
        "recommended_channel": best_non_overlap,
        "recommended_channel_5g": best_5g,
        "best_channel_any": best_any,
        "own_channel_score": ch_score.get(own_ch, 0) if 1 <= own_ch <= 13 else 0,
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
    aps, err, hint = scan_wifi_aps()
    scan_ms = int((time.time() - t0) * 1000)
    if not aps and own.get("error") and not err:
        err = own.get("error", "")
        hint = own.get("hint", "")
    return analyze_wifi(aps, own, net, scan_ms, err, hint)


# ---------------------------------------------------------------------------
# Status / HTTP server
# ---------------------------------------------------------------------------

def _wifi_tool_name() -> str:
    if IS_WINDOWS:
        return "netsh" if shutil.which("netsh") else ""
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
