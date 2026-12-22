#!/usr/bin/env python3
"""
Agente auxiliar local opcional para a plataforma Bluetooth da Inteligencia CanalQb.

Objetivo
--------
O navegador (Web Bluetooth) so acessa BLE/GATT com autorizacao explicita e nao
oferece Bluetooth Classic, RFCOMM/SPP nem audio do sistema. Este agente local
roda apenas em 127.0.0.1 (porta 8769) e expoe leitura via HTTP para a pagina
web complementar essas capacidades quando instalado.

Endpoints
---------
GET /status            -> estado do agente e bibliotecas disponiveis
GET /scan              -> descoberta BLE via bleak (se instalado)
GET /device/<address>  -> servicos/caracteristicas GATT (somente leitura)
GET /classic/scan      -> Bluetooth Classic via PyBluez (ativo) ou lista de
                          dispositivos conhecidos/pareados no Windows (limitado)
GET /known             -> dispositivos Bluetooth conhecidos/pareados no Windows

Honestidade
-----------
Nada e simulado. Se `bleak` nao estiver instalado, /scan e /device respondem
503 com instrucao de instalacao. PyBluez nao possui wheel para Python 3.15 no
Windows; nesse caso /classic/scan informa o modo limitado e lista apenas os
dispositivos conhecidos/pareados no Windows (sem descoberta ativa). O agente
nao executa comandos arbitrarios, nao grava caracteristicas e nao contorna
pareamento/autenticacao.

Instalacao (opcional)
---------------------
  python -m pip install -r ferramentas/requirements-bt-local-agent.txt
  python ferramentas/bt-local-agent.py --port 8769
  (ou execute ferramentas/iniciar-bt-local-agent.bat)

Seguranca
---------
- Escuta somente em 127.0.0.1.
- Valida cabecalho Origin (localhost, 127.0.0.1, rede privada e hostnames
  CanalQb) para reduzir abuso por paginas de terceiros.
- Opcionalmente exige token: defina BT_AGENT_TOKEN ou use --token.
  A pagina envia o token no cabecalho X-Agent-Token.
- Somente leitura: nao ha escrita GATT nem execucao de comandos.

Observacao sobre HTTPS
----------------------
Se a pagina do ESP32 for aberta em https://, o navegador pode bloquear
fetch para http://127.0.0.1 (conteudo misto). Nesse caso use a pagina via
http://<ip-do-esp32> ou trate a deteccao como indisponivel; o agente continua
util por linha de comando/curl.
"""
import argparse
import asyncio
import importlib.metadata
import json
import os
import platform
import re
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote, urlparse

VERSION = "1.1.0"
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

try:
    from bleak import BleakClient, BleakScanner  # type: ignore
    BLEAK_AVAILABLE = True
    BLEAK_IMPORT_ERROR = ""
except Exception as exc:  # pragma: no cover - depende do ambiente
    BleakClient = None
    BleakScanner = None
    BLEAK_AVAILABLE = False
    BLEAK_IMPORT_ERROR = str(exc)

try:
    BLEAK_VERSION = importlib.metadata.version("bleak") if BLEAK_AVAILABLE else ""
except Exception:
    BLEAK_VERSION = ""

try:
    import bluetooth as pybluez  # type: ignore
    PYBLUEZ_AVAILABLE = True
    PYBLUEZ_IMPORT_ERROR = ""
except Exception as exc:  # pragma: no cover - depende do ambiente
    pybluez = None
    PYBLUEZ_AVAILABLE = False
    PYBLUEZ_IMPORT_ERROR = str(exc)

IS_WINDOWS = platform.system().lower() == "windows"


def _origin_allowed(origin: str) -> bool:
    if not origin:
        return True  # curl/agente local sem Origin
    low = origin.lower().rstrip("/")
    return any(low == p or low.startswith(p) for p in ALLOWED_ORIGIN_PREFIXES)


def _classic_mode() -> str:
    if PYBLUEZ_AVAILABLE:
        return "pybluez_active"
    if IS_WINDOWS:
        return "windows_known"
    return "unavailable"


def _windows_known_bluetooth():
    """Lista dispositivos Bluetooth conhecidos/pareados no Windows (limitado).

    Usa Get-PnpDevice (somente leitura). Nao faz descoberta ativa de Classic.
    """
    if not IS_WINDOWS:
        return []
    ps = r"""
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$ErrorActionPreference='SilentlyContinue'
$items = Get-PnpDevice -Class Bluetooth -Status OK | Where-Object {
  $_.InstanceId -match '^(BTHENUM\\|BTHLE\\DEV_)'
} | Select-Object FriendlyName,InstanceId,Status
if ($items) { $items | ConvertTo-Json -Compress } else { '[]' }
"""
    try:
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=15,
        )
    except Exception:
        return []
    raw = (proc.stdout or "").strip()
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except Exception:
        return []
    if isinstance(data, dict):
        data = [data]
    out = []
    seen = set()
    for item in data:
        if not isinstance(item, dict):
            continue
        inst = str(item.get("InstanceId") or "")
        name = str(item.get("FriendlyName") or "").strip()
        if not inst or inst in seen:
            continue
        seen.add(inst)
        m = re.search(r"(?:DEV_|Dev_)([0-9A-Fa-f]{12})", inst)
        addr = ""
        if m:
            h = m.group(1).upper()
            addr = ":".join(h[i:i + 2] for i in range(0, 12, 2))
        kind = "ble" if inst.upper().startswith("BTHLE") else "classic"
        if not name and not addr:
            continue
        out.append({
            "address": addr or inst,
            "id": inst,
            "name": name,
            "type": kind,
            "paired": True,
            "source": "windows_pnp",
            "note": "Dispositivo conhecido/pareado no Windows (descoberta ativa Classic requer PyBluez/BlueZ)",
        })
    return out


async def _ble_scan(timeout: float = 6.0):
    devices = await BleakScanner.discover(timeout=timeout, return_adv=True)
    out = []
    for addr, pair in devices.items():
        dev, adv = pair
        out.append({
            "address": addr,
            "name": dev.name or adv.local_name or "",
            "local_name": adv.local_name or "",
            "rssi": adv.rssi,
            "tx_power": adv.tx_power,
            "manufacturer_data": {str(k): v.hex() for k, v in (adv.manufacturer_data or {}).items()},
            "service_uuids": list(adv.service_uuids or []),
            "service_data": {str(k): v.hex() for k, v in (adv.service_data or {}).items()},
            "source": "bleak",
        })
    out.sort(key=lambda x: (x.get("rssi") if x.get("rssi") is not None else -999), reverse=True)
    return out


async def _ble_device(address: str):
    async with BleakClient(address, timeout=12.0) as client:
        connected = bool(client.is_connected)
        services = []
        char_count = 0
        for svc in client.services:
            chars = []
            for ch in svc.characteristics:
                props = sorted(list(ch.properties or []))
                value_hex = ""
                if "read" in props:
                    try:
                        raw = await client.read_gatt_char(ch)
                        value_hex = bytes(raw).hex()
                    except Exception:
                        value_hex = ""
                chars.append({
                    "uuid": ch.uuid,
                    "handle": ch.handle,
                    "description": ch.description,
                    "properties": props,
                    "value_hex": value_hex,
                })
                char_count += 1
            services.append({
                "uuid": svc.uuid,
                "handle": svc.handle,
                "description": svc.description,
                "characteristics": chars,
            })
        return {
            "connected": connected,
            "address": address,
            "read_only": True,
            "services_count": len(services),
            "characteristics_count": char_count,
            "services": services,
        }


def _status_payload():
    caps = {
        "ble_scan": BLEAK_AVAILABLE,
        "ble_gatt_read": BLEAK_AVAILABLE,
        "bluetooth_classic": PYBLUEZ_AVAILABLE,
        "bluetooth_classic_known": IS_WINDOWS,
        "audio_system": False,
        "write_gatt": False,
        "arbitrary_commands": False,
    }
    if BLEAK_AVAILABLE and PYBLUEZ_AVAILABLE:
        note = "Agente local somente leitura (BLE via bleak; Classic via PyBluez)."
    elif BLEAK_AVAILABLE and IS_WINDOWS:
        note = "Agente local somente leitura (BLE via bleak; Classic limitado a dispositivos conhecidos/pareados no Windows)."
    elif BLEAK_AVAILABLE:
        note = "Agente local somente leitura (BLE via bleak; Classic indisponivel neste sistema)."
    else:
        note = "Agente local somente leitura. Instale bleak para habilitar /scan e /device."
    return {
        "ok": True,
        "agent": "bt-local-agent",
        "version": VERSION,
        "platform": platform.platform(),
        "python": platform.python_version(),
        "bleak_available": BLEAK_AVAILABLE,
        "bleak_version": BLEAK_VERSION,
        "bleak_error": BLEAK_IMPORT_ERROR,
        "pybluez_available": PYBLUEZ_AVAILABLE,
        "pybluez_error": PYBLUEZ_IMPORT_ERROR,
        "windows_known_fallback": IS_WINDOWS,
        "classic_mode": _classic_mode(),
        "capabilities": caps,
        "endpoints": ["/status", "/scan", "/device/<address>", "/classic/scan", "/known"],
        "note": note,
    }


class Handler(BaseHTTPRequestHandler):
    server_version = "CanalQbBtAgent/" + VERSION

    def log_message(self, fmt, *args):
        sys.stderr.write("[bt-local-agent] " + (fmt % args) + "\n")

    def _cors(self):
        origin = self.headers.get("Origin", "")
        if origin and _origin_allowed(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-Agent-Token")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        if self.headers.get("Access-Control-Request-Private-Network", "").lower() == "true":
            self.send_header("Access-Control-Allow-Private-Network", "true")

    def _json(self, code: int, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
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
        token = self.server.token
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

        if path == "/status":
            self._json(200, _status_payload())
            return

        if path == "/scan":
            if not BLEAK_AVAILABLE:
                self._json(503, {
                    "ok": False,
                    "error": "bleak nao instalado",
                    "hint": "python -m pip install bleak",
                    "detail": BLEAK_IMPORT_ERROR,
                })
                return
            try:
                timeout = 6.0
                q = urlparse(self.path).query
                if "timeout=" in q:
                    try:
                        timeout = max(2.0, min(20.0, float(q.split("timeout=")[1].split("&")[0])))
                    except Exception:
                        pass
                devices = asyncio.run(_ble_scan(timeout))
                self._json(200, {
                    "ok": True,
                    "source": "bleak",
                    "bleak_version": BLEAK_VERSION,
                    "timeout": timeout,
                    "count": len(devices),
                    "devices": devices,
                })
            except Exception as exc:
                self._json(500, {"ok": False, "error": "falha no scan BLE: " + str(exc)})
            return

        if path.startswith("/device/"):
            addr = unquote(path[len("/device/"):]).strip()
            if not addr:
                self._json(400, {"ok": False, "error": "informe o endereco BLE"})
                return
            if not BLEAK_AVAILABLE:
                self._json(503, {
                    "ok": False,
                    "error": "bleak nao instalado",
                    "hint": "python -m pip install bleak",
                    "detail": BLEAK_IMPORT_ERROR,
                })
                return
            try:
                info = asyncio.run(_ble_device(addr))
                self._json(200, {"ok": True, "device": info})
            except Exception as exc:
                self._json(500, {"ok": False, "error": "falha ao consultar dispositivo: " + str(exc)})
            return

        if path == "/classic/scan":
            if PYBLUEZ_AVAILABLE:
                try:
                    found = pybluez.discover_devices(duration=6, flush_cache=True, lookup_names=True)
                    out = [{"address": a, "id": a, "name": n, "type": "classic", "paired": False, "source": "pybluez"} for a, n in found]
                    self._json(200, {"ok": True, "active": True, "mode": "pybluez_active", "count": len(out), "devices": out})
                except Exception as exc:
                    self._json(500, {"ok": False, "error": "falha no scan Classic: " + str(exc)})
                return
            if IS_WINDOWS:
                known = _windows_known_bluetooth()
                self._json(200, {
                    "ok": True,
                    "active": False,
                    "mode": "windows_known",
                    "warning": "PyBluez nao instalado (sem wheel para Python 3.15/Windows). Lista limitada de dispositivos conhecidos/pareados no Windows; descoberta ativa Classic requer PyBluez/BlueZ.",
                    "count": len(known),
                    "devices": known,
                })
                return
            self._json(503, {
                "ok": False,
                "error": "PyBluez nao instalado",
                "hint": "pip install pybluez (ou use BlueZ no Linux)",
                "detail": PYBLUEZ_IMPORT_ERROR,
            })
            return

        if path == "/known":
            known = _windows_known_bluetooth() if IS_WINDOWS else []
            self._json(200, {
                "ok": True,
                "mode": "windows_known" if IS_WINDOWS else "unavailable",
                "warning": "" if IS_WINDOWS else "Lista de conhecidos via PnP disponivel apenas no Windows.",
                "count": len(known),
                "devices": known,
            })
            return

        self._json(404, {"ok": False, "error": "endpoint nao encontrado"})


def main():
    ap = argparse.ArgumentParser(description="Agente local Bluetooth (somente leitura) - Inteligencia CanalQb")
    ap.add_argument("--host", default="127.0.0.1", help="Endereco de escuta (padrao 127.0.0.1)")
    ap.add_argument("--port", type=int, default=8769, help="Porta HTTP local (padrao 8769)")
    ap.add_argument("--token", default=os.environ.get("BT_AGENT_TOKEN", ""), help="Token opcional (X-Agent-Token)")
    ap.add_argument("--check", action="store_true", help="Imprime o status JSON e sai")
    ap.add_argument("--version", action="version", version="bt-local-agent " + VERSION)
    args = ap.parse_args()
    if args.check:
        print(json.dumps(_status_payload(), ensure_ascii=False, indent=2))
        return
    if args.host not in ("127.0.0.1", "localhost", "::1"):
        print("AVISO: recomenda-se escutar apenas em 127.0.0.1.", file=sys.stderr)
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    httpd.token = args.token or ""
    print(f"[bt-local-agent] v{VERSION} em http://{args.host}:{args.port} (bleak={BLEAK_AVAILABLE} {BLEAK_VERSION}, pybluez={PYBLUEZ_AVAILABLE}, classic={_classic_mode()})")
    if not BLEAK_AVAILABLE:
        print("[bt-local-agent] BLE indisponivel: instale com 'python -m pip install bleak' para habilitar /scan e /device.", file=sys.stderr)
    if not PYBLUEZ_AVAILABLE and IS_WINDOWS:
        print("[bt-local-agent] Classic ativo indisponivel (PyBluez sem wheel); /classic/scan usara lista limitada de conhecidos do Windows.", file=sys.stderr)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
