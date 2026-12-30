"""Gateway MQTT para publicar telemetria, status, eventos e configuracoes Bluetooth."""

from __future__ import annotations

import json
import socket
import struct
from typing import Any

try:
    import paho.mqtt.client as paho_mqtt  # type: ignore
    PAHO_AVAILABLE = True
except Exception:  # pragma: no cover
    paho_mqtt = None
    PAHO_AVAILABLE = False


def _encode_remaining_length(length: int) -> bytes:
    out = bytearray()
    while True:
        byte = length % 128
        length //= 128
        if length > 0:
            byte |= 0x80
        out.append(byte)
        if length == 0:
            break
    return bytes(out)


def _mqtt_str(s: str) -> bytes:
    b = s.encode("utf-8")
    return struct.pack("!H", len(b)) + b


def _build_connect_packet(client_id: str, username: str = "", password: str = "") -> bytes:
    flags = 0x02  # Clean Session
    payload = _mqtt_str(client_id)
    if username:
        flags |= 0x80
        payload += _mqtt_str(username)
    if password:
        flags |= 0x40
        payload += _mqtt_str(password)
    var_hdr = _mqtt_str("MQTT") + bytes([4, flags]) + struct.pack("!H", 30)
    body = var_hdr + payload
    return bytes([0x10]) + _encode_remaining_length(len(body)) + body


def _build_publish_packet(topic: str, payload: bytes) -> bytes:
    body = _mqtt_str(topic) + payload
    return bytes([0x30]) + _encode_remaining_length(len(body)) + body


class BluetoothMqttGateway:
    """Publica dados nos topicos bluetooth/devices e bluetooth/device/{id}/*."""

    def __init__(
        self,
        *,
        host: str = "127.0.0.1",
        port: int = 1883,
        client_id: str = "canalqb-bt-gateway",
        username: str = "",
        password: str = "",
        topic_prefix: str = "bluetooth",
        timeout: float = 3.0,
    ) -> None:
        self.host = host
        self.port = port
        self.client_id = client_id
        self.username = username
        self.password = password
        self.topic_prefix = topic_prefix.strip("/")
        self.timeout = timeout
        self.published_log: list[dict[str, Any]] = []

    def topic_for(self, device_id: str | None, channel: str) -> str:
        if device_id is None:
            return f"{self.topic_prefix}/{channel}"
        safe_id = device_id.strip().upper().replace(":", "-")
        return f"{self.topic_prefix}/device/{safe_id}/{channel}"

    def publish(self, topic: str, payload: Any, *, dry_run: bool = False) -> dict[str, Any]:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8") if not isinstance(payload, (bytes, bytearray)) else bytes(payload)
        entry = {"topic": topic, "bytes": len(body), "dry_run": dry_run}
        if dry_run:
            entry["ok"] = True
            self.published_log.append(entry)
            return entry

        if PAHO_AVAILABLE and paho_mqtt is not None:
            try:
                cli = paho_mqtt.Client(client_id=self.client_id)
                if self.username:
                    cli.username_pw_set(self.username, self.password)
                cli.connect(self.host, self.port, 30)
                cli.publish(topic, body)
                cli.disconnect()
                entry["ok"] = True
                entry["transport"] = "paho"
                self.published_log.append(entry)
                return entry
            except Exception as exc:
                entry["ok"] = False
                entry["error"] = str(exc)
                return entry

        # Fallback MQTT 3.1.1 puro em socket TCP (zero dependencias)
        try:
            with socket.create_connection((self.host, self.port), timeout=self.timeout) as sock:
                sock.sendall(_build_connect_packet(self.client_id, self.username, self.password))
                ack = sock.recv(4)
                if len(ack) < 4 or ack[0] != 0x20 or ack[3] != 0x00:
                    raise ConnectionError(f"CONNACK MQTT invalido: {ack.hex()}")
                sock.sendall(_build_publish_packet(topic, body))
                sock.sendall(b"\xe0\x00")  # DISCONNECT
            entry["ok"] = True
            entry["transport"] = "mqtt311_builtin"
            self.published_log.append(entry)
            return entry
        except Exception as exc:
            entry["ok"] = False
            entry["error"] = str(exc)
            return entry

    def publish_devices(self, devices: list[dict[str, Any]], *, dry_run: bool = False) -> dict[str, Any]:
        return self.publish(self.topic_for(None, "devices"), devices, dry_run=dry_run)

    def publish_status(self, device_id: str, status: dict[str, Any], *, dry_run: bool = False) -> dict[str, Any]:
        return self.publish(self.topic_for(device_id, "status"), status, dry_run=dry_run)

    def publish_telemetry(self, device_id: str, telemetry: dict[str, Any], *, dry_run: bool = False) -> dict[str, Any]:
        return self.publish(self.topic_for(device_id, "telemetry"), telemetry, dry_run=dry_run)

    def publish_event(self, device_id: str, event: dict[str, Any], *, dry_run: bool = False) -> dict[str, Any]:
        return self.publish(self.topic_for(device_id, "events"), event, dry_run=dry_run)

    def publish_configuration(self, device_id: str, config: dict[str, Any], *, dry_run: bool = False) -> dict[str, Any]:
        return self.publish(self.topic_for(device_id, "configuration"), config, dry_run=dry_run)
