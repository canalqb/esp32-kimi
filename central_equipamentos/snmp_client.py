"""Cliente SNMP v1/v2c/v3 com rate limit, transporte UDP/TCP e coleta padrao.

Operacoes de leitura (GET, GETNEXT, GETBULK, WALK) sao liberadas. SET exige
confirmacao explicita, ``allow_set=True`` e ``read_only=False`` nas configuracoes.
"""

from __future__ import annotations

import socket
import threading
import time
from typing import Any

from . import snmp_codec as codec
from .config import Settings, get_settings
from .mib_catalog import AUDIT_SCALAR_OIDS, AUDIT_WALK_ROOTS
from .models import SnmpValue, utc_now

SNMP_ERROR_TEXT = {
    1: "tooBig",
    2: "noSuchName",
    3: "badValue",
    4: "readOnly",
    5: "genErr",
    16: "authorizationError",
    17: "notWritable",
    18: "inconsistentName",
}

SENSOR_TYPES = {
    1: "other",
    2: "unknown",
    3: "voltsDC",
    4: "voltsAC",
    5: "amperes",
    6: "watts",
    7: "hertz",
    8: "celsius",
    9: "percentRH",
    10: "rpm",
    11: "cmm",
    12: "truthvalue",
    13: "amperesDC",
    14: "wattsDC",
    15: "degreesKelvin",
}

# RFC 3433 entPhySensorScale: expoente decimal de cada enum (1=yocto ... 9=units ... 17=yotta)
SENSOR_SCALE_EXP = {
    1: -24,
    2: -21,
    3: -18,
    4: -15,
    5: -12,
    6: -9,
    7: -6,
    8: -3,
    9: 0,
    10: 3,
    11: 6,
    12: 9,
    13: 12,
    14: 15,
    15: 18,
    16: 21,
    17: 24,
}

IF_OPER_STATUS = {1: "up", 2: "down", 3: "testing", 4: "unknown", 5: "dormant", 6: "notPresent", 7: "lowerLayerDown"}
IF_TYPE_NAMES = {
    1: "other", 6: "ethernetCsmacd", 24: "softwareLoopback", 53: "propVirtual",
    71: "ieee80211", 131: "tunnel", 135: "l2vlan", 136: "l3ipvlan", 161: "ieee8023adLag",
}


class SnmpError(RuntimeError):
    """Erro SNMP classificado por tipo."""

    def __init__(self, message: str, kind: str = "protocol_error") -> None:
        super().__init__(message)
        self.kind = kind


class SnmpClient:
    """Cliente SNMP leve sem dependencias externas."""

    def __init__(
        self,
        timeout: float | None = None,
        retries: int | None = None,
        rate_limit_per_sec: float | None = None,
        transport: str = "udp",
        settings: Settings | None = None,
    ) -> None:
        cfg = settings or get_settings()
        self.timeout = float(timeout if timeout is not None else cfg.snmp_timeout)
        self.retries = int(retries if retries is not None else cfg.snmp_retries)
        self.rate_limit_per_sec = float(
            rate_limit_per_sec if rate_limit_per_sec is not None else cfg.snmp_rate_limit_per_sec
        )
        self.transport = (transport or "udp").lower()
        self.settings = cfg
        self._req_lock = threading.Lock()
        self._req_id = int(time.time()) & 0x7FFFFFFF
        self._rate_lock = threading.Lock()
        self._next_allowed = 0.0

    # ------------------------------------------------------------------
    # Infraestrutura
    # ------------------------------------------------------------------
    def _next_request_id(self) -> int:
        with self._req_lock:
            self._req_id = (self._req_id + 1) & 0x7FFFFFFF
            if self._req_id == 0:
                self._req_id = 1
            return self._req_id

    def _apply_rate_limit(self) -> None:
        if self.rate_limit_per_sec <= 0:
            return
        interval = 1.0 / self.rate_limit_per_sec
        with self._rate_lock:
            now = time.monotonic()
            wait = self._next_allowed - now
            if wait > 0:
                time.sleep(min(wait, 5.0))
                now = time.monotonic()
            self._next_allowed = now + interval

    def _exchange_udp(self, host: str, port: int, payload: bytes) -> bytes:
        last_err: Exception | None = None
        for attempt in range(self.retries + 1):
            self._apply_rate_limit()
            sock = socket.socket(socket.AF_INET6 if ":" in host else socket.AF_INET, socket.SOCK_DGRAM)
            try:
                sock.settimeout(self.timeout)
                sock.sendto(payload, (host, int(port)))
                data, _ = sock.recvfrom(65535)
                return data
            except socket.timeout as exc:
                last_err = SnmpError(f"Timeout SNMP em {host}:{port}", kind="timeout")
                last_err.__cause__ = exc
            except ConnectionResetError as exc:
                # Windows retorna WSAECONNRESET (10054) quando a porta UDP esta fechada (ICMP)
                last_err = SnmpError(
                    f"Timeout SNMP em {host}:{port} (porta fechada/ICMP)", kind="timeout"
                )
                last_err.__cause__ = exc
            except OSError as exc:
                last_err = SnmpError(f"Erro de rede SNMP em {host}:{port}: {exc}", kind="network_error")
                last_err.__cause__ = exc
            finally:
                sock.close()
        assert last_err is not None
        raise last_err

    def _exchange_tcp(self, host: str, port: int, payload: bytes) -> bytes:
        last_err: Exception | None = None
        for _ in range(self.retries + 1):
            self._apply_rate_limit()
            try:
                with socket.create_connection((host, int(port)), timeout=self.timeout) as sock:
                    sock.settimeout(self.timeout)
                    sock.sendall(payload)
                    header = sock.recv(2)
                    if len(header) < 2:
                        raise SnmpError("Resposta TCP SNMP vazia", kind="protocol_error")
                    tag = header[0]
                    first_len = header[1]
                    if first_len < 0x80:
                        length = first_len
                        prefix = header
                    else:
                        nbytes = first_len & 0x7F
                        extra = _recv_exact(sock, nbytes)
                        length = int.from_bytes(extra, "big")
                        prefix = header + extra
                    if tag != codec.TAG_SEQUENCE:
                        raise SnmpError("Resposta TCP SNMP invalida", kind="protocol_error")
                    body = _recv_exact(sock, length)
                    return prefix + body
            except SnmpError as exc:
                last_err = exc
            except socket.timeout as exc:
                last_err = SnmpError(f"Timeout SNMP/TCP em {host}:{port}", kind="timeout")
                last_err.__cause__ = exc
            except OSError as exc:
                last_err = SnmpError(f"Erro de rede SNMP/TCP em {host}:{port}: {exc}", kind="network_error")
                last_err.__cause__ = exc
        assert last_err is not None
        raise last_err

    def _exchange(self, host: str, port: int, payload: bytes) -> bytes:
        if self.transport == "tcp":
            return self._exchange_tcp(host, port, payload)
        return self._exchange_udp(host, port, payload)

    # ------------------------------------------------------------------
    # v1/v2c
    # ------------------------------------------------------------------
    def _request_v1v2(
        self,
        host: str,
        port: int,
        version: str,
        community: str,
        pdu_type: int,
        varbinds: list[tuple[str, Any, int | None]] | list[tuple[str, Any]],
        error_status: int = 0,
        error_index: int = 0,
    ) -> dict[str, Any]:
        ver_num = codec.SNMP_V1 if str(version).lower() in ("1", "v1") else codec.SNMP_V2C
        req_id = self._next_request_id()
        pdu = codec.encode_pdu(pdu_type, req_id, error_status, error_index, varbinds)
        msg = codec.encode_message_v1v2(ver_num, community or "", pdu)
        raw = self._exchange(host, port, msg)
        try:
            resp = codec.decode_message_v1v2(raw)
        except Exception as exc:
            raise SnmpError(f"Resposta SNMP invalida: {exc}", kind="protocol_error") from exc
        return resp

    # ------------------------------------------------------------------
    # v3 USM
    # ------------------------------------------------------------------
    def _v3_discover(self, host: str, port: int) -> dict[str, Any]:
        msg_id = self._next_request_id()
        req_id = self._next_request_id()
        pdu = codec.encode_pdu(
            codec.PDU_GET_REQUEST, req_id, 0, 0, [("1.3.6.1.6.3.10.2.1.1.0", None)]
        )
        scoped = codec.encode_scoped_pdu(b"", "", pdu)
        sec = codec.encode_usm_security_params(b"", 0, 0, "", b"", b"")
        msg = codec.encode_snmpv3_message(msg_id, 65507, 0x04, sec, scoped, encrypted=False)
        raw = self._exchange(host, port, msg)
        try:
            resp = codec.decode_snmpv3_message(raw)
        except Exception as exc:
            raise SnmpError(f"Falha na descoberta SNMPv3: {exc}", kind="protocol_error") from exc
        sp = resp["security_params"]
        engine_id = sp.get("engine_id", b"")
        if not engine_id:
            raise SnmpError("Agente SNMPv3 nao retornou engineID", kind="auth_error")
        return {
            "engine_id": engine_id,
            "engine_boots": int(sp.get("engine_boots", 0) or 0),
            "engine_time": int(sp.get("engine_time", 0) or 0),
        }

    def _request_v3(
        self,
        host: str,
        port: int,
        username: str,
        security_level: str,
        auth_protocol: str,
        auth_password: str,
        priv_protocol: str,
        priv_password: str,
        pdu_type: int,
        varbinds: list[tuple[str, Any, int | None]] | list[tuple[str, Any]],
        error_status: int = 0,
        error_index: int = 0,
        engine_info: dict[str, Any] | None = None,
        context_name: str = "",
    ) -> dict[str, Any]:
        level = (security_level or "noAuthNoPriv").strip()
        if level not in ("noAuthNoPriv", "authNoPriv", "authPriv"):
            raise SnmpError(f"Nivel de seguranca SNMPv3 invalido: {level}", kind="protocol_error")
        info = engine_info or self._v3_discover(host, port)
        engine_id = info["engine_id"]
        boots = int(info.get("engine_boots", 0))
        eng_time = int(info.get("engine_time", 0))

        auth_key = b""
        if level in ("authNoPriv", "authPriv"):
            ku = codec.password_to_key(auth_password, auth_protocol)
            auth_key = codec.localize_key(ku, engine_id, auth_protocol)

        msg_id = self._next_request_id()
        req_id = self._next_request_id()
        pdu = codec.encode_pdu(pdu_type, req_id, error_status, error_index, varbinds)
        scoped = codec.encode_scoped_pdu(engine_id, context_name, pdu)

        priv_params = b""
        encrypted = False
        msg_data = scoped
        flags = 0x04  # reportable
        if level in ("authNoPriv", "authPriv"):
            flags |= 0x01
        if level == "authPriv":
            flags |= 0x02
            encrypted = True
            priv_params = codec.random_priv_params()
            msg_data = codec.encrypt_scoped_pdu(
                scoped,
                priv_protocol,
                priv_password,
                engine_id,
                boots,
                eng_time,
                priv_params,
                auth_protocol,
            )

        if level == "noAuthNoPriv":
            sec = codec.encode_usm_security_params(
                engine_id, boots, eng_time, username, b"", b""
            )
            msg = codec.encode_snmpv3_message(
                msg_id, 65507, flags, sec, msg_data, encrypted=False
            )
        else:
            msg = codec.build_v3_authenticated_message(
                msg_id,
                flags,
                engine_id,
                boots,
                eng_time,
                username,
                auth_key,
                auth_protocol,
                msg_data,
                encrypted=encrypted,
                priv_params=priv_params,
            )

        raw = self._exchange(host, port, msg)
        try:
            resp = codec.decode_snmpv3_message(raw)
        except Exception as exc:
            raise SnmpError(f"Resposta SNMPv3 invalida: {exc}", kind="protocol_error") from exc

        sp = resp["security_params"]
        pdu_resp = resp.get("scoped_pdu")
        if resp.get("encrypted"):
            if level != "authPriv":
                raise SnmpError(
                    "Agente respondeu cifrado, mas credencial nao usa authPriv",
                    kind="auth_error",
                )
            try:
                plain = codec.decrypt_scoped_pdu(
                    resp["ciphertext"],
                    priv_protocol,
                    priv_password,
                    sp.get("engine_id", engine_id),
                    int(sp.get("engine_boots", boots)),
                    int(sp.get("engine_time", eng_time)),
                    sp.get("priv_params", b""),
                    auth_protocol,
                )
                pdu_resp = codec.decode_scoped_pdu(plain)
            except Exception as exc:
                raise SnmpError(
                    f"Falha ao decifrar resposta SNMPv3: {exc}", kind="auth_error"
                ) from exc
        if pdu_resp is None:
            raise SnmpError("Resposta SNMPv3 sem PDU", kind="protocol_error")

        pdu_data = pdu_resp["pdu"]
        if pdu_data["pdu_type"] == codec.PDU_REPORT:
            report_name = "usmReport"
            if pdu_data["varbinds"]:
                oid = pdu_data["varbinds"][0]["oid"]
                report_name = codec.USM_REPORT_OIDS.get(oid, oid)
            raise SnmpError(f"Agente SNMPv3 retornou Report: {report_name}", kind="auth_error")

        return {
            "version": 3,
            "engine_info": {
                "engine_id": sp.get("engine_id", engine_id),
                "engine_boots": int(sp.get("engine_boots", boots)),
                "engine_time": int(sp.get("engine_time", eng_time)),
            },
            "pdu": pdu_data,
        }

    # ------------------------------------------------------------------
    # API de alto nivel
    # ------------------------------------------------------------------
    def _pdu_to_values(self, pdu: dict[str, Any]) -> list[SnmpValue]:
        err_status = int(pdu.get("error_status", 0) or 0)
        if err_status:
            err_text = SNMP_ERROR_TEXT.get(err_status, f"errorStatus={err_status}")
            if err_status in (2, 16, 17, 18):
                raise SnmpError(f"Erro SNMP: {err_text}", kind="auth_error" if err_status == 16 else "protocol_error")
            raise SnmpError(f"Erro SNMP: {err_text}", kind="protocol_error")
        out: list[SnmpValue] = []
        for vb in pdu.get("varbinds", []):
            type_name = vb.get("type", "")
            available = type_name not in ("NoSuchObject", "NoSuchInstance", "EndOfMibView")
            out.append(
                SnmpValue(
                    oid=vb["oid"],
                    value=vb.get("value"),
                    snmp_type=type_name,
                    supported=available,
                    available=available,
                    error="" if available else type_name,
                    collected_at=utc_now(),
                )
            )
        return out

    def _dispatch(
        self,
        host: str,
        port: int,
        version: str,
        community: str,
        pdu_type: int,
        varbinds: list[tuple[str, Any, int | None]] | list[tuple[str, Any]],
        error_status: int = 0,
        error_index: int = 0,
        v3_creds: dict[str, Any] | None = None,
        engine_info: dict[str, Any] | None = None,
    ) -> tuple[dict[str, Any], dict[str, Any] | None]:
        ver = str(version or "2c").lower().replace("v", "")
        if ver == "3":
            creds = v3_creds or {}
            resp = self._request_v3(
                host,
                port,
                username=creds.get("username", ""),
                security_level=creds.get("security_level", "noAuthNoPriv"),
                auth_protocol=creds.get("auth_protocol", "SHA"),
                auth_password=creds.get("auth_password", ""),
                priv_protocol=creds.get("priv_protocol", "AES"),
                priv_password=creds.get("priv_password", ""),
                pdu_type=pdu_type,
                varbinds=varbinds,
                error_status=error_status,
                error_index=error_index,
                engine_info=engine_info,
            )
            return resp["pdu"], resp.get("engine_info")
        resp = self._request_v1v2(
            host, port, ver, community, pdu_type, varbinds, error_status, error_index
        )
        return resp["pdu"], None

    def get(
        self,
        host: str,
        oids: list[str],
        version: str = "2c",
        community: str = "public",
        port: int = 161,
        v3_creds: dict[str, Any] | None = None,
    ) -> list[SnmpValue]:
        varbinds = [(oid, None) for oid in oids]
        pdu, _ = self._dispatch(
            host, port, version, community, codec.PDU_GET_REQUEST, varbinds, v3_creds=v3_creds
        )
        return self._pdu_to_values(pdu)

    def get_next(
        self,
        host: str,
        oids: list[str],
        version: str = "2c",
        community: str = "public",
        port: int = 161,
        v3_creds: dict[str, Any] | None = None,
    ) -> list[SnmpValue]:
        varbinds = [(oid, None) for oid in oids]
        pdu, _ = self._dispatch(
            host, port, version, community, codec.PDU_GET_NEXT_REQUEST, varbinds, v3_creds=v3_creds
        )
        return self._pdu_to_values(pdu)

    def get_bulk(
        self,
        host: str,
        oids: list[str],
        max_repetitions: int = 10,
        non_repeaters: int = 0,
        version: str = "2c",
        community: str = "public",
        port: int = 161,
        v3_creds: dict[str, Any] | None = None,
    ) -> list[SnmpValue]:
        if str(version).lower().replace("v", "") == "1":
            raise SnmpError("GETBULK nao e suportado em SNMPv1; use versao 2c ou 3", kind="unsupported")
        varbinds = [(oid, None) for oid in oids]
        pdu, _ = self._dispatch(
            host,
            port,
            version,
            community,
            codec.PDU_GET_BULK_REQUEST,
            varbinds,
            error_status=max(0, int(non_repeaters)),
            error_index=max(0, int(max_repetitions)),
            v3_creds=v3_creds,
        )
        return self._pdu_to_values(pdu)

    def walk(
        self,
        host: str,
        root_oid: str,
        version: str = "2c",
        community: str = "public",
        port: int = 161,
        max_rows: int = 300,
        v3_creds: dict[str, Any] | None = None,
    ) -> list[SnmpValue]:
        """Percorre subarvore com GETNEXT (ou GETBULK em v2c/v3)."""
        root = root_oid.strip(".")
        results: list[SnmpValue] = []
        current = root
        ver = str(version or "2c").lower().replace("v", "")
        engine_info: dict[str, Any] | None = None
        if ver == "3":
            engine_info = self._v3_discover(host, port)
        while len(results) < max_rows:
            if ver in ("2c", "3"):
                batch = self.get_bulk(
                    host,
                    [current],
                    max_repetitions=min(25, max_rows - len(results)),
                    version=version,
                    community=community,
                    port=port,
                    v3_creds=v3_creds,
                )
            else:
                batch = self.get_next(
                    host,
                    [current],
                    version=version,
                    community=community,
                    port=port,
                    v3_creds=v3_creds,
                )
            if not batch:
                break
            advanced = False
            for item in batch:
                if not item.available:
                    return results
                if not _is_under_root(item.oid, root):
                    return results
                if item.oid == current and not advanced:
                    return results
                results.append(item)
                current = item.oid
                advanced = True
                if len(results) >= max_rows:
                    break
            if not advanced:
                break
        return results

    def set(
        self,
        host: str,
        oid: str,
        value: Any,
        value_type: str = "OCTET STRING",
        version: str = "2c",
        community: str = "public",
        port: int = 161,
        v3_creds: dict[str, Any] | None = None,
        confirm: bool = False,
        authorization: str = "",
    ) -> SnmpValue:
        """Operacao SET (escrita). Bloqueada por padrao; exige confirmacao explicita."""
        if self.settings.read_only or not self.settings.allow_set:
            raise SnmpError(
                "Operacao SET bloqueada: modo somente leitura ativo. "
                "Defina read_only=false e allow_set=true na configuracao.",
                kind="security_blocked",
            )
        if not confirm or not authorization.strip():
            raise SnmpError(
                "Operacao SET exige confirm=true e authorization nao vazia (autorizacao explicita).",
                kind="security_blocked",
            )
        tag_map = {
            "INTEGER": codec.TAG_INTEGER,
            "OCTET STRING": codec.TAG_OCTET_STRING,
            "OID": codec.TAG_OID,
            "IPADDRESS": codec.TAG_IPADDRESS,
            "COUNTER32": codec.TAG_COUNTER32,
            "GAUGE32": codec.TAG_GAUGE32,
            "TIMETICKS": codec.TAG_TIMETICKS,
        }
        tag = tag_map.get(value_type.strip().upper())
        if tag is None:
            raise SnmpError(f"Tipo de valor nao suportado para SET: {value_type}", kind="unsupported")
        pdu, _ = self._dispatch(
            host,
            port,
            version,
            community,
            codec.PDU_SET_REQUEST,
            [(oid, value, tag)],
            v3_creds=v3_creds,
        )
        values = self._pdu_to_values(pdu)
        return values[0] if values else SnmpValue(oid=oid, value=value, snmp_type=value_type)

    # ------------------------------------------------------------------
    # Sonda e coleta padrao
    # ------------------------------------------------------------------
    def probe(
        self,
        host: str,
        port: int = 161,
        communities: list[str] | None = None,
        v3_credentials: list[dict[str, Any]] | None = None,
        try_v3: bool = True,
        try_v1: bool = True,
        community_ref: str = "",
    ) -> dict[str, Any]:
        """Detecta suporte SNMP e tenta v3 (se creds), v2c e v1 com leitura de sysDescr."""
        result: dict[str, Any] = {
            "supported": False,
            "version": "",
            "community": "",
            "community_ref": community_ref,
            "sys_descr": "",
            "sys_object_id": "",
            "sys_name": "",
            "sys_uptime": "",
            "v3_creds": None,
            "error": "",
            "attempts": [],
        }
        probe_oids = [
            "1.3.6.1.2.1.1.1.0",
            "1.3.6.1.2.1.1.2.0",
            "1.3.6.1.2.1.1.5.0",
            "1.3.6.1.2.1.1.3.0",
        ]
        # 1) SNMPv3 com credenciais fornecidas
        if try_v3 and v3_credentials:
            for creds in v3_credentials:
                try:
                    vals = self.get(host, probe_oids, version="3", port=port, v3_creds=creds)
                    self._fill_probe_result(result, vals, "3", "", creds)
                    result["supported"] = True
                    return result
                except SnmpError as exc:
                    result["attempts"].append({"version": "3", "error": str(exc), "kind": exc.kind})
        # 2) v2c
        comms = list(communities) if communities is not None else ["public"]
        for comm in comms:
            if not comm:
                continue
            try:
                vals = self.get(host, probe_oids, version="2c", community=comm, port=port)
                if any(v.available for v in vals):
                    self._fill_probe_result(result, vals, "2c", comm, None)
                    result["supported"] = True
                    return result
            except SnmpError as exc:
                result["attempts"].append({"version": "2c", "error": str(exc), "kind": exc.kind})
                if exc.kind in ("timeout", "network_error"):
                    # sem resposta UDP: nao adianta tentar v1
                    result["error"] = str(exc)
                    return result
        # 3) v1
        if try_v1:
            for comm in comms:
                if not comm:
                    continue
                try:
                    vals = self.get(host, probe_oids, version="1", community=comm, port=port)
                    if any(v.available for v in vals):
                        self._fill_probe_result(result, vals, "1", comm, None)
                        result["supported"] = True
                        return result
                except SnmpError as exc:
                    result["attempts"].append({"version": "1", "error": str(exc), "kind": exc.kind})
        if not result["error"] and result["attempts"]:
            result["error"] = result["attempts"][-1]["error"]
        return result

    def _fill_probe_result(
        self,
        result: dict[str, Any],
        vals: list[SnmpValue],
        version: str,
        community: str,
        v3_creds: dict[str, Any] | None,
    ) -> None:
        by_oid = {v.oid: v.value for v in vals if v.available}
        result["version"] = version
        result["community"] = community
        result["v3_creds"] = v3_creds
        result["sys_descr"] = str(by_oid.get("1.3.6.1.2.1.1.1.0", "") or "")
        result["sys_object_id"] = str(by_oid.get("1.3.6.1.2.1.1.2.0", "") or "")
        result["sys_name"] = str(by_oid.get("1.3.6.1.2.1.1.5.0", "") or "")
        result["sys_uptime"] = str(by_oid.get("1.3.6.1.2.1.1.3.0", "") or "")

    def collect_standard(
        self,
        host: str,
        version: str = "2c",
        community: str = "public",
        port: int = 161,
        v3_creds: dict[str, Any] | None = None,
        max_rows_per_walk: int = 200,
    ) -> dict[str, Any]:
        """Coleta scalars e tabelas padrao para auditoria."""
        collected: list[SnmpValue] = []
        errors: list[str] = []
        limitations: list[str] = []

        # Scalars
        scalar_oids = [oid for oid, _ in AUDIT_SCALAR_OIDS]
        try:
            scalar_vals = self.get(
                host, scalar_oids, version=version, community=community, port=port, v3_creds=v3_creds
            )
            label_map = {f"{oid}": label for oid, label in AUDIT_SCALAR_OIDS}
            for val in scalar_vals:
                val.label = label_map.get(val.oid, val.oid)
                collected.append(val)
        except SnmpError as exc:
            errors.append(f"GET scalars: {exc}")
            if exc.kind in ("timeout", "network_error"):
                return {
                    "values": collected,
                    "metrics": {},
                    "sensors": {},
                    "interfaces": [],
                    "errors": errors,
                    "limitations": limitations,
                }

        # Walks padrao
        for root, label in AUDIT_WALK_ROOTS:
            try:
                vals = self.walk(
                    host,
                    root,
                    version=version,
                    community=community,
                    port=port,
                    max_rows=max_rows_per_walk,
                    v3_creds=v3_creds,
                )
                for item in vals:
                    item.label = label
                    collected.append(item)
            except SnmpError as exc:
                if exc.kind == "timeout":
                    limitations.append(f"WALK {label} ({root}) sem resposta: {exc}")
                elif exc.kind == "unsupported":
                    limitations.append(f"WALK {label} nao suportado: {exc}")
                else:
                    limitations.append(f"WALK {label} falhou: {exc}")
            except Exception as exc:
                limitations.append(f"WALK {label} erro inesperado: {exc}")

        interpreted = interpret_snmp_values(collected)
        return {
            "values": collected,
            "errors": errors,
            "limitations": limitations,
            **interpreted,
        }


def _recv_exact(sock: socket.socket, size: int) -> bytes:
    buf = bytearray()
    while len(buf) < size:
        chunk = sock.recv(size - len(buf))
        if not chunk:
            raise SnmpError("Conexao TCP encerrada antes do fim da mensagem", kind="protocol_error")
        buf.extend(chunk)
    return bytes(buf)


def _is_under_root(oid: str, root: str) -> bool:
    return oid == root or oid.startswith(root + ".")


def _index_from_oid(oid: str, prefix: str) -> str:
    base = prefix.rstrip(".")
    if oid.startswith(base + "."):
        return oid[len(base) + 1 :]
    return ""


def interpret_snmp_values(values: list[SnmpValue]) -> dict[str, Any]:
    """Interpreta valores SNMP coletados em metricas, sensores e inventario."""
    by_oid = {v.oid: v.value for v in values if v.available and v.value is not None}
    scalars: dict[str, Any] = {}
    for oid, label in AUDIT_SCALAR_OIDS:
        if oid in by_oid:
            scalars[label] = by_oid[oid]

    # Interfaces (ifTable + ifXTable)
    if_prefix = "1.3.6.1.2.1.2.2.1."
    ifx_prefix = "1.3.6.1.2.1.31.1.1.1."
    if_map: dict[str, dict[str, Any]] = {}
    for oid, value in by_oid.items():
        for field, col in (
            ("index", "1"), ("descr", "2"), ("type", "3"), ("mtu", "4"), ("speed", "5"),
            ("mac", "6"), ("admin_status", "7"), ("oper_status", "8"), ("in_octets", "10"),
            ("in_ucast", "11"), ("in_discards", "13"), ("in_errors", "14"), ("out_octets", "16"),
            ("out_ucast", "17"), ("out_discards", "19"), ("out_errors", "20"),
        ):
            prefix = if_prefix + col + "."
            idx = _index_from_oid(oid, prefix)
            if idx:
                if_map.setdefault(idx, {})[field] = value
        for field, col in (("name", "1"), ("high_speed_mbps", "15"), ("alias", "18")):
            prefix = ifx_prefix + col + "."
            idx = _index_from_oid(oid, prefix)
            if idx:
                if_map.setdefault(idx, {})[field] = value
    interfaces: list[dict[str, Any]] = []
    for idx, data in sorted(if_map.items(), key=lambda kv: int(kv[0]) if kv[0].isdigit() else 0):
        oper = data.get("oper_status")
        itype = data.get("type")
        mac = data.get("mac")
        if isinstance(mac, str):
            if mac.startswith("0x") and len(mac) == 14:
                hexpart = mac[2:]
                mac = ":".join(hexpart[i : i + 2] for i in range(0, 12, 2)).upper()
            elif len(mac) == 6:
                mac = ":".join(f"{ord(c):02X}" for c in mac)
        interfaces.append(
            {
                "index": idx,
                "name": data.get("name") or data.get("descr") or f"if{idx}",
                "descr": data.get("descr", ""),
                "type": IF_TYPE_NAMES.get(itype, str(itype)) if isinstance(itype, int) else str(itype or ""),
                "mtu": data.get("mtu"),
                "speed_bps": data.get("speed"),
                "high_speed_mbps": data.get("high_speed_mbps"),
                "mac": mac or "",
                "admin_status": IF_OPER_STATUS.get(data.get("admin_status"), str(data.get("admin_status", ""))),
                "oper_status": IF_OPER_STATUS.get(oper, str(oper or "")),
                "in_octets": data.get("in_octets"),
                "out_octets": data.get("out_octets"),
                "in_errors": data.get("in_errors"),
                "out_errors": data.get("out_errors"),
                "in_discards": data.get("in_discards"),
                "out_discards": data.get("out_discards"),
                "alias": data.get("alias", ""),
            }
        )

    # CPU (hrProcessorLoad)
    cpu_values: list[int] = []
    for oid, value in by_oid.items():
        if _index_from_oid(oid, "1.3.6.1.2.1.25.3.3.1.2.") and isinstance(value, int):
            cpu_values.append(value)
    cpu_avg = round(sum(cpu_values) / len(cpu_values), 1) if cpu_values else None

    # Memoria / armazenamento (hrStorageTable)
    storage_map: dict[str, dict[str, Any]] = {}
    for oid, value in by_oid.items():
        for field, col in (
            ("descr", "3"), ("alloc_units", "4"), ("size", "5"), ("used", "6"),
        ):
            prefix = f"1.3.6.1.2.1.25.2.3.1.{col}."
            idx = _index_from_oid(oid, prefix)
            if idx:
                storage_map.setdefault(idx, {})[field] = value
    storages: list[dict[str, Any]] = []
    for idx, data in storage_map.items():
        alloc = data.get("alloc_units") or 1
        size = data.get("size") or 0
        used = data.get("used") or 0
        total_bytes = int(size) * int(alloc)
        used_bytes = int(used) * int(alloc)
        storages.append(
            {
                "index": idx,
                "descr": data.get("descr", ""),
                "total_bytes": total_bytes,
                "used_bytes": used_bytes,
                "used_percent": round((used_bytes / total_bytes) * 100, 1) if total_bytes else None,
            }
        )

    # Entidades fisicas (ENTITY-MIB)
    ent_map: dict[str, dict[str, Any]] = {}
    for oid, value in by_oid.items():
        for field, col in (
            ("descr", "2"), ("class", "5"), ("name", "7"), ("hw_rev", "8"),
            ("fw_rev", "9"), ("sw_rev", "10"), ("serial", "11"), ("mfg", "12"), ("model", "13"),
        ):
            prefix = f"1.3.6.1.2.1.47.1.1.1.1.{col}."
            idx = _index_from_oid(oid, prefix)
            if idx:
                ent_map.setdefault(idx, {})[field] = value
    entities = [v for v in ent_map.values() if any(v.values())]
    serial_number = ""
    firmware = ""
    model = ""
    manufacturer = ""
    for ent in entities:
        if not serial_number and ent.get("serial"):
            serial_number = str(ent["serial"])
        if not firmware and (ent.get("fw_rev") or ent.get("sw_rev")):
            firmware = str(ent.get("fw_rev") or ent.get("sw_rev"))
        if not model and ent.get("model"):
            model = str(ent["model"])
        if not manufacturer and ent.get("mfg"):
            manufacturer = str(ent["mfg"])

    # Sensores (ENTITY-SENSOR-MIB)
    sensor_map: dict[str, dict[str, Any]] = {}
    for oid, value in by_oid.items():
        for field, col in (
            ("type", "1"), ("scale", "2"), ("precision", "3"), ("value", "4"), ("status", "5"),
        ):
            prefix = f"1.3.6.1.2.1.99.1.1.1.{col}."
            idx = _index_from_oid(oid, prefix)
            if idx:
                sensor_map.setdefault(idx, {})[field] = value
    sensors: dict[str, Any] = {}
    for idx, data in sensor_map.items():
        raw_val = data.get("value")
        if raw_val is None:
            continue
        exp = SENSOR_SCALE_EXP.get(data.get("scale", 9), 0)
        precision = int(data.get("precision") or 0)
        try:
            converted = round(float(raw_val) * (10 ** exp) / (10 ** max(0, precision)), 6)
        except Exception:
            converted = raw_val
        stype = SENSOR_TYPES.get(data.get("type", 1), "other")
        sensors[f"sensor_{idx}_{stype}"] = {
            "type": stype,
            "value": converted,
            "raw": raw_val,
            "status": data.get("status"),
        }

    # Printer-MIB
    printers: dict[str, Any] = {}
    prt_name = by_oid.get("1.3.6.1.2.1.43.5.1.1.15.1")
    prt_serial = by_oid.get("1.3.6.1.2.1.43.5.1.1.17.1")
    if prt_name:
        printers["name"] = prt_name
    if prt_serial:
        printers["serial"] = prt_serial
        if not serial_number:
            serial_number = str(prt_serial)
    supplies: list[dict[str, Any]] = []
    sup_map: dict[str, dict[str, Any]] = {}
    for oid, value in by_oid.items():
        for field, col in (
            ("type", "5"), ("descr", "6"), ("max_capacity", "8"), ("level", "9"),
        ):
            prefix = f"1.3.6.1.2.1.43.11.1.1.{col}."
            idx = _index_from_oid(oid, prefix)
            if idx:
                sup_map.setdefault(idx, {})[field] = value
    for idx, data in sup_map.items():
        level = data.get("level")
        max_cap = data.get("max_capacity")
        pct = None
        if isinstance(level, int) and isinstance(max_cap, int) and max_cap > 0 and level >= 0:
            pct = round((level / max_cap) * 100, 1)
        supplies.append(
            {
                "index": idx,
                "type": data.get("type"),
                "description": data.get("descr", ""),
                "level": level,
                "max_capacity": max_cap,
                "percent": pct,
            }
        )
    if supplies:
        printers["supplies"] = supplies
    life_counts = [
        {"oid": oid, "value": value}
        for oid, value in by_oid.items()
        if _index_from_oid(oid, "1.3.6.1.2.1.43.10.2.1.4.") and isinstance(value, int)
    ]
    if life_counts:
        printers["life_counts"] = life_counts

    # BRIDGE-MIB
    bridge: dict[str, Any] = {}
    bridge_addr = by_oid.get("1.3.6.1.2.1.17.1.1.0", by_oid.get("1.3.6.1.2.1.17.1.1"))
    if bridge_addr is not None:
        if isinstance(bridge_addr, str):
            if bridge_addr.startswith("0x") and len(bridge_addr) == 14:
                hexpart = bridge_addr[2:]
                bridge_addr = ":".join(hexpart[i : i + 2] for i in range(0, 12, 2)).upper()
            elif len(bridge_addr) == 6:
                bridge_addr = ":".join(f"{ord(c):02X}" for c in bridge_addr)
        bridge["base_address"] = bridge_addr
    bridge_ports = by_oid.get("1.3.6.1.2.1.17.1.2.0", by_oid.get("1.3.6.1.2.1.17.1.2"))
    if bridge_ports is not None:
        bridge["num_ports"] = bridge_ports
    fdb_map: dict[str, dict[str, Any]] = {}
    for oid, value in by_oid.items():
        for field, col in (("mac", "1"), ("port", "2"), ("status", "3")):
            prefix = f"1.3.6.1.2.1.17.4.3.1.{col}."
            idx = _index_from_oid(oid, prefix)
            if idx:
                fdb_map.setdefault(idx, {})[field] = value
    if fdb_map:
        bridge["fdb_entries"] = len(fdb_map)

    # LLDP-MIB
    lldp: dict[str, Any] = {}
    for oid, value in by_oid.items():
        if oid.startswith("0.0.8802.1.1.2.1.3."):
            lldp[oid] = value
        elif oid.startswith("0.0.8802.1.1.2.1.4.1.1."):
            lldp[oid] = value

    metrics: dict[str, Any] = {}
    if cpu_avg is not None:
        metrics["cpu_load_avg_percent"] = cpu_avg
        metrics["cpu_load_cores"] = cpu_values
    if storages:
        metrics["storage"] = storages
    if scalars.get("sysUpTime") is not None:
        ticks = scalars["sysUpTime"]
        if isinstance(ticks, int):
            metrics["uptime_seconds"] = ticks // 100
    if scalars.get("sysName"):
        metrics["sys_name"] = scalars["sysName"]
    if scalars.get("sysLocation"):
        metrics["sys_location"] = scalars["sysLocation"]
    if scalars.get("sysContact"):
        metrics["sys_contact"] = scalars["sysContact"]
    if scalars.get("sysDescr"):
        metrics["sys_descr"] = scalars["sysDescr"]
    if scalars.get("sysObjectID"):
        metrics["sys_object_id"] = scalars["sysObjectID"]
    if interfaces:
        metrics["interface_count"] = len(interfaces)
    if bridge:
        metrics["bridge"] = bridge
    if lldp:
        metrics["lldp"] = lldp

    return {
        "scalars": scalars,
        "interfaces": interfaces,
        "storages": storages,
        "entities": entities,
        "sensors": sensors,
        "printers": printers,
        "bridge": bridge,
        "lldp": lldp,
        "metrics": metrics,
        "serial_number": serial_number,
        "firmware": firmware,
        "model": model,
        "manufacturer": manufacturer,
    }
