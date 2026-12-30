"""Descoberta de servicos GATT, caracteristicas e descritores."""

from __future__ import annotations

from typing import Any

from .gatt_services import STANDARD_CHARACTERISTICS, decode_characteristic_value, describe_service


async def discover_gatt_profile(client: Any, *, read_readable: bool = False) -> dict[str, Any]:
    """Enumera Primary/Secondary Services, Characteristics, Descriptors e propriedades."""
    services_out: list[dict[str, Any]] = []
    chars_flat: list[dict[str, Any]] = []
    services = getattr(client, "services", None)
    if services is None and hasattr(client, "get_services"):
        services = await client.get_services()

    for svc in services or []:
        svc_uuid = str(svc.uuid).lower()
        svc_entry: dict[str, Any] = {
            "uuid": svc_uuid,
            "name": describe_service(svc_uuid),
            "is_primary": bool(getattr(svc, "primary", True)),
            "characteristics": [],
        }
        for ch in getattr(svc, "characteristics", None) or []:
            ch_uuid = str(ch.uuid).lower()
            props = [str(p).lower() for p in (getattr(ch, "properties", None) or [])]
            descs = [
                {"uuid": str(d.uuid).lower(), "handle": getattr(d, "handle", None)}
                for d in (getattr(ch, "descriptors", None) or [])
            ]
            spec = STANDARD_CHARACTERISTICS.get(ch_uuid, {})
            ch_entry: dict[str, Any] = {
                "service_uuid": svc_uuid,
                "uuid": ch_uuid,
                "name": spec.get("name", ch_uuid),
                "data_type": spec.get("type", "bytes"),
                "unit": spec.get("unit", ""),
                "properties": props,
                "permissions": {
                    "read": "read" in props,
                    "write": "write" in props,
                    "write_without_response": "write-without-response" in props,
                    "notify": "notify" in props,
                    "indicate": "indicate" in props,
                },
                "descriptors": descs,
                "value": None,
                "interpretation_source": "bluetooth_sig_standard" if spec else "uninterpreted_raw",
            }
            if read_readable and "read" in props:
                try:
                    raw = bytes(await client.read_gatt_char(ch_uuid))
                    decoded = decode_characteristic_value(ch_uuid, raw)
                    ch_entry["value"] = decoded["value"]
                    ch_entry["raw_hex"] = decoded["raw_hex"]
                    ch_entry["interpretation_source"] = decoded["interpretation_source"]
                except Exception as exc:
                    ch_entry["read_error"] = str(exc)
            svc_entry["characteristics"].append(ch_entry)
            chars_flat.append(ch_entry)
        services_out.append(svc_entry)

    return {
        "mtu_size": getattr(client, "mtu_size", 23),
        "services": services_out,
        "characteristics": chars_flat,
    }
