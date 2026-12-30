#!/usr/bin/env python3
"""Gateway BLE -> arquivo com timestamp + ponte de leitura para Net-SNMP extend.

Fase 5: le uma caracteristica GATT de um ESP32-S3/C3 em BLE usando `bleak` e
grava em arquivo JSON com timestamp, com reconexao automatica se o sinal cair.
Fase 6: `--read-for-snmp` le o arquivo para o `extend` do snmpd e devolve
`UNAVAILABLE` caso a leitura esteja vencida (ESP32 BLE desligado/fora de alcance).
"""
from __future__ import annotations

import argparse
import asyncio
import datetime as dt
import json
import time
from pathlib import Path
from typing import Optional


def write_ble_reading(state_file: Path, value: str, device_addr: str, char_uuid: str, ts: Optional[float] = None) -> None:
    now_ts = time.time() if ts is None else float(ts)
    payload = {
        "value": str(value).strip(),
        "device": device_addr,
        "characteristic": char_uuid,
        "timestamp": now_ts,
        "iso": dt.datetime.fromtimestamp(now_ts, tz=dt.timezone.utc).isoformat(),
    }
    state_file.parent.mkdir(parents=True, exist_ok=True)
    tmp = state_file.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
    tmp.replace(state_file)


def read_for_snmp(state_file: Path, max_age_seconds: int = 90, now_ts: Optional[float] = None) -> str:
    """Retorna o valor valido ou 'UNAVAILABLE' se ausente ou vencido."""
    if not state_file.exists():
        return "UNAVAILABLE"
    try:
        data = json.loads(state_file.read_text(encoding="utf-8"))
    except Exception:
        return "UNAVAILABLE"
    ts = float(data.get("timestamp") or 0)
    cur = time.time() if now_ts is None else float(now_ts)
    if ts <= 0 or (cur - ts) > max_age_seconds:
        return "UNAVAILABLE"
    val = str(data.get("value") or "").strip()
    return val if val else "UNAVAILABLE"


async def run_ble_loop(address: str, char_uuid: str, state_file: Path, interval: int = 15) -> None:
    from bleak import BleakClient  # type: ignore

    while True:
        try:
            async with BleakClient(address, timeout=10.0) as client:
                raw = await client.read_gatt_char(char_uuid)
                text = raw.decode("utf-8", errors="replace").strip()
                write_ble_reading(state_file, text, address, char_uuid)
                print(f"[ble-gateway] {address} -> {text}")
        except Exception as exc:
            print(f"[ble-gateway] falha/reconectando ({address}): {exc}")
        await asyncio.sleep(max(3, interval))


def main() -> None:
    ap = argparse.ArgumentParser(description="Gateway BLE -> Net-SNMP extend.")
    ap.add_argument("--state-file", default="/tmp/esp32_ble_sensor.json", help="Arquivo de estado com timestamp")
    ap.add_argument("--read-for-snmp", action="store_true", help="Modo ponte Net-SNMP: imprime valor ou UNAVAILABLE")
    ap.add_argument("--max-age", type=int, default=90, help="Idade maxima em segundos antes de marcar como UNAVAILABLE")
    ap.add_argument("--address", default="", help="Endereco MAC/UUID do ESP32 BLE")
    ap.add_argument("--char-uuid", default="", help="UUID da caracteristica GATT do sensor")
    ap.add_argument("--interval", type=int, default=15, help="Intervalo de leitura BLE em segundos")
    args = ap.parse_args()

    sf = Path(args.state_file)
    if args.read_for_snmp:
        print(read_for_snmp(sf, max_age_seconds=args.max_age))
        return
    if not args.address or not args.char_uuid:
        ap.error("Informe --address e --char-uuid para iniciar o gateway BLE (ou --read-for-snmp).")
    asyncio.run(run_ble_loop(args.address, args.char_uuid, sf, interval=args.interval))


if __name__ == "__main__":
    main()
