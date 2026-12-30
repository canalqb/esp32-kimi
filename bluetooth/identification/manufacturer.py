"""Identificacao de fabricantes por Bluetooth SIG Company ID e OUI."""

from __future__ import annotations

from typing import Any

# Bluetooth SIG Assigned Company Identifiers (selecao de fabricantes relevantes)
BLUETOOTH_COMPANY_IDS: dict[int, str] = {
    0x0002: "Intel Corp.",
    0x0006: "Microsoft",
    0x000D: "Texas Instruments Inc.",
    0x000F: "Broadcom Corporation",
    0x001D: "Qualcomm",
    0x004C: "Apple, Inc.",
    0x0059: "Nordic Semiconductor ASA",
    0x0075: "Samsung Electronics Co. Ltd.",
    0x0087: "Garmin International, Inc.",
    0x00E0: "Google",
    0x0131: "Cypress Semiconductor",
    0x0157: "Anhui Huami Information Technology",
    0x02E5: "Espressif Inc.",
    0x02FF: "Silicon Laboratories",
    0x038F: "Xiaomi Inc.",
    0x0499: "Ruuvi Innovations Ltd.",
    0x0590: "Zebra Technologies Corp.",
    0x0030: "ST Microelectronics",
    0x0118: "Honeywell International Inc.",
    0x00C4: "LG Electronics",
    0x012D: "Sony Corporation",
    0x0171: "Amazon.com Services, LLC",
    0x027D: "Huawei Technologies Co., Ltd.",
}

OUI_PREFIXES: dict[str, str] = {
    "24:0A:C4": "Espressif Inc.",
    "30:AE:A4": "Espressif Inc.",
    "7C:DF:A1": "Espressif Inc.",
    "84:CC:A8": "Espressif Inc.",
    "94:B9:7E": "Espressif Inc.",
    "A0:B7:65": "Espressif Inc.",
    "AC:67:B2": "Espressif Inc.",
    "C8:C9:A3": "Espressif Inc.",
    "DC:54:75": "Espressif Inc.",
    "F4:12:FA": "Espressif Inc.",
    "00:07:4D": "Zebra Technologies",
    "00:A0:F8": "Zebra Technologies",
    "AC:3F:A4": "Zebra Technologies",
    "CC:78:AB": "Texas Instruments",
    "00:1A:7D": "Cyber-Blue (BT Dongle)",
    "98:D3:31": "HC-05/HC-06 (Bolutek)",
    "98:D3:32": "HC-05/HC-06 (Bolutek)",
    "20:16:08": "HC-05/HC-06 Module",
}


def identify_manufacturer(
    *,
    company_ids: list[int] | None = None,
    address: str = "",
    pnp_vendor_id: str = "",
    device_info_manufacturer: str = "",
) -> tuple[str, str]:
    """Retorna (fabricante, evidencia_tecnica)."""
    if device_info_manufacturer and device_info_manufacturer.strip():
        return device_info_manufacturer.strip(), "gatt:device_information_service"
    for cid in company_ids or []:
        if cid in BLUETOOTH_COMPANY_IDS:
            return BLUETOOTH_COMPANY_IDS[cid], f"bluetooth_sig_company_id:0x{cid:04X}"
    norm = (address or "").strip().upper().replace("-", ":")
    if len(norm) >= 8 and norm[:8] in OUI_PREFIXES:
        return OUI_PREFIXES[norm[:8]], f"mac_oui:{norm[:8]}"
    if pnp_vendor_id:
        low = pnp_vendor_id.upper()
        if "VID_8087" in low:
            return "Intel Corp.", "pnp:VID_8087"
        if "VID_0A12" in low:
            return "Qualcomm / CSR", "pnp:VID_0A12"
    return "", ""
