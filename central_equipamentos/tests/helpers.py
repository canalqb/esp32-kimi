"""Servidores locais de apoio aos testes (HTTP/UPnP, SSH, MQTT, Modbus TCP)."""

from __future__ import annotations

import http.server
import socket
import struct
import threading
from typing import Any

DEFAULT_UPNP_XML = (
    '<?xml version="1.0"?>'
    '<root xmlns="urn:schemas-upnp-org:device-1-0">'
    "<device>"
    "<deviceType>urn:schemas-upnp-org:device:Printer:1</deviceType>"
    "<friendlyName>Impressora Lab</friendlyName>"
    "<manufacturer>Lexmark</manufacturer>"
    "<modelName>XM3350</modelName>"
    "<modelNumber>7525</modelNumber>"
    "<serialNumber>7020123456789</serialNumber>"
    "</device>"
    "</root>"
)


class LocalHttpServer:
    """Servidor HTTP local com pagina HTML e descricao UPnP."""

    def __init__(
        self,
        html_title: str = "Lexmark XM3350 Web",
        server_header: str = "Lexmark_HTTP",
        upnp_xml: str = DEFAULT_UPNP_XML,
    ) -> None:
        self.html_title = html_title
        self.server_header = server_header
        self.upnp_xml = upnp_xml
        outer = self

        class Handler(http.server.BaseHTTPRequestHandler):
            def version_string(self) -> str:  # noqa: N802
                return outer.server_header

            def do_GET(self) -> None:  # noqa: N802
                if self.path.startswith("/desc.xml"):
                    body = outer.upnp_xml.encode("utf-8")
                    ctype = "text/xml; charset=utf-8"
                else:
                    body = (
                        f"<html><head><title>{outer.html_title}</title></head>"
                        "<body>ok</body></html>"
                    ).encode("utf-8")
                    ctype = "text/html; charset=utf-8"
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *_args: Any) -> None:
                pass

        self._server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = int(self._server.server_address[1])
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()

    def close(self) -> None:
        self._server.shutdown()
        self._server.server_close()
        self._thread.join(timeout=1.0)

    def __enter__(self) -> "LocalHttpServer":
        return self

    def __exit__(self, *_exc: Any) -> None:
        self.close()


class _TcpMockBase:
    def __init__(self) -> None:
        self._sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self._sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self._sock.bind(("127.0.0.1", 0))
        self._sock.listen(5)
        self._sock.settimeout(0.2)
        self.port = int(self._sock.getsockname()[1])
        self._stop = threading.Event()
        self._thread = threading.Thread(target=self._serve, daemon=True)
        self._thread.start()

    def _serve(self) -> None:  # pragma: no cover - sobrescrito
        raise NotImplementedError

    def close(self) -> None:
        self._stop.set()
        try:
            self._sock.close()
        except Exception:
            pass
        if self._thread.is_alive():
            self._thread.join(timeout=1.0)

    def __enter__(self) -> "_TcpMockBase":
        return self

    def __exit__(self, *_exc: Any) -> None:
        self.close()


class MockSshServer(_TcpMockBase):
    """Servidor TCP que envia banner SSH-2.0."""

    def __init__(self, banner: str = "SSH-2.0-OpenSSH_9.6p1 Ubuntu-3ubuntu13\r\n") -> None:
        self.banner = banner
        super().__init__()

    def _serve(self) -> None:
        while not self._stop.is_set():
            try:
                conn, _ = self._sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            try:
                conn.sendall(self.banner.encode("utf-8"))
            except OSError:
                pass
            finally:
                conn.close()


class MockMqttBroker(_TcpMockBase):
    """Broker MQTT 3.1.1 minimo que responde CONNACK."""

    def __init__(self, connack_rc: int = 0) -> None:
        self.connack_rc = connack_rc
        self.received: list[bytes] = []
        super().__init__()

    def _serve(self) -> None:
        while not self._stop.is_set():
            try:
                conn, _ = self._sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            try:
                conn.settimeout(1.0)
                data = conn.recv(1024)
                self.received.append(data)
                conn.sendall(bytes([0x20, 0x02, 0x00, self.connack_rc]))
                try:
                    conn.recv(64)
                except Exception:
                    pass
            except OSError:
                pass
            finally:
                conn.close()


class MockModbusTcpServer(_TcpMockBase):
    """Servidor Modbus TCP minimo para FC 1/2/3/4."""

    def __init__(self, registers: tuple[int, ...] = (0x1234, 0x5678)) -> None:
        self.registers = list(registers)
        super().__init__()

    def _serve(self) -> None:
        while not self._stop.is_set():
            try:
                conn, _ = self._sock.accept()
            except socket.timeout:
                continue
            except OSError:
                break
            try:
                conn.settimeout(1.0)
                req = b""
                while len(req) < 12:
                    chunk = conn.recv(12 - len(req))
                    if not chunk:
                        break
                    req += chunk
                if len(req) >= 12:
                    tid, _proto, _length, unit = struct.unpack("!HHHB", req[:7])
                    function = req[7]
                    qty = struct.unpack("!H", req[10:12])[0]
                    if function in (3, 4):
                        vals = self.registers[:qty]
                        payload = b"".join(struct.pack("!H", v) for v in vals)
                    elif function in (1, 2):
                        nbytes = (qty + 7) // 8
                        payload = b"\x05" + b"\x00" * max(0, nbytes - 1)
                    else:
                        payload = b""
                    pdu = bytes([function, len(payload)]) + payload
                    resp = struct.pack("!HHHB", tid, 0, len(pdu) + 1, unit) + pdu
                    conn.sendall(resp)
            except OSError:
                pass
            finally:
                conn.close()
