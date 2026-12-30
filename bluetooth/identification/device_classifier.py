"""Classificacao de equipamentos Bluetooth baseada em evidencias tecnicas."""

from __future__ import annotations

from typing import Any

# Perfis Bluetooth suportados na classificacao
KNOWN_UUID_PROFILES: dict[str, tuple[str, str]] = {
    "00001101": ("SPP", "serial_controller"),
    "00001812": ("HID", "hid_peripheral"),
    "00001124": ("HID", "hid_peripheral"),
    "00001115": ("PAN", "network_device"),
    "00001116": ("PAN", "network_device"),
    "0000110b": ("Audio", "audio_device"),
    "00001108": ("Audio", "audio_device"),
    "0000181a": ("GATT:Environmental", "industrial_sensor"),
    "0000180d": ("GATT:HeartRate", "measurement_instrument"),
    "0000180f": ("GATT:Battery", "iot_device"),
    "0000180a": ("GATT:DeviceInfo", "iot_device"),
    "6e400001": ("GATT:NordicUART", "controller"),
    "49535343": ("GATT:MicrochipUART", "controller"),
    "0000ffe0": ("GATT:HM10-UART", "iot_device"),
    "e7810a71": ("GATT:ThermalPrinter", "thermal_printer"),
    "38eb4a80": ("GATT:ZebraPrinter", "thermal_printer"),
}


def _short_uuid(u: str) -> str:
    clean = (u or "").strip().lower().replace("-", "")
    if len(clean) >= 8:
        return clean[:8]
    return clean


def classify_device(
    *,
    service_uuids: list[str] | None = None,
    manufacturer: str = "",
    bt_type: str = "unknown",
    name: str = "",
    pnp_info: str = "",
    has_serial_port: bool = False,
) -> dict[str, Any]:
    """Classifica categoria e perfis usando evidencias tecnicas (UUIDs, fabricante, portas)."""
    uuids = [str(u).lower() for u in (service_uuids or [])]
    profiles: list[str] = []
    evidences: list[str] = []
    category = "unknown"
    confidence = "low"

    if bt_type in ("ble", "dual_mode"):
        profiles.append("BLE_GATT")
    if bt_type in ("classic", "dual_mode") and has_serial_port:
        profiles.append("SPP")
        evidences.append("serial_port:rfcomm_com")

    for u in uuids:
        prefix = _short_uuid(u)
        if prefix in KNOWN_UUID_PROFILES:
            prof, cat = KNOWN_UUID_PROFILES[prefix]
            if prof not in profiles:
                profiles.append(prof)
            evidences.append(f"uuid:{u}->{prof}")
            if category == "unknown" or cat in ("thermal_printer", "industrial_sensor", "controller", "network_device"):
                category = cat
                confidence = "high"

    mfg_low = (manufacturer or "").lower()
    if "zebra" in mfg_low:
        category = "thermal_printer"
        confidence = "high"
        evidences.append(f"manufacturer:{manufacturer}")
    elif "espressif" in mfg_low:
        category = "esp32_esp8266"
        confidence = "high"
        evidences.append(f"manufacturer:{manufacturer}")
    elif "hc-05" in mfg_low or "hc-06" in mfg_low or "bolutek" in mfg_low:
        category = "controller"
        if "SPP" not in profiles:
            profiles.append("SPP")
        confidence = "high"
        evidences.append(f"manufacturer:{manufacturer}")
    elif "apple" in mfg_low or "samsung" in mfg_low or "xiaomi" in mfg_low or "google" in mfg_low:
        if category == "unknown":
            category = "mobile_device"
            confidence = "medium"
            evidences.append(f"manufacturer:{manufacturer}")
    elif "microsoft" in mfg_low or "intel" in mfg_low:
        if category == "unknown":
            category = "computer"
            confidence = "medium"
            evidences.append(f"manufacturer:{manufacturer}")

    pnp_low = (pnp_info or "").lower()
    if "rfcomm" in pnp_low and "SPP" not in profiles:
        profiles.append("SPP")
        evidences.append("pnp:rfcomm")
    if "hid" in pnp_low or "mouse" in pnp_low or "keyboard" in pnp_low:
        if "HID" not in profiles:
            profiles.append("HID")
        if category == "unknown":
            category = "hid_peripheral"
            confidence = "medium"
            evidences.append("pnp:hid")

    # Nome anunciado usado APENAS como pista secundaria (nunca confirmacao)
    name_low = (name or "").lower()
    hint_only = ""
    if category == "unknown" and name_low:
        if any(k in name_low for k in ("zq630", "zt411", "zebra", "printer", "impressora", "mpt-", "rp58")):
            hint_only = "thermal_printer"
        elif any(k in name_low for k in ("esp32", "esp8266")):
            hint_only = "esp32_esp8266"
        elif any(k in name_low for k in ("hc-05", "hc-06", "rs232", "rs485")):
            hint_only = "controller"
        elif any(k in name_low for k in ("sensor", "temp", "ruuvi", "therm")):
            hint_only = "industrial_sensor"
        elif any(k in name_low for k in ("plc", "modbus", "autom")):
            hint_only = "automation"
        elif any(k in name_low for k in ("meter", "multimeter", "scale", "balanca")):
            hint_only = "measurement_instrument"
        if hint_only:
            evidences.append(f"name_hint_unconfirmed:{hint_only}")

    return {
        "category": category,
        "name_hint": hint_only,
        "confidence": confidence,
        "profiles": sorted(set(profiles)),
        "evidences": evidences,
    }
