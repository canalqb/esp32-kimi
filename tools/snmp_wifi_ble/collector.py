#!/usr/bin/env python3
"""Coletor unico de metricas de hardware por SNMP (Wi-Fi/LAN + ponte BLE).

Compativel com pysnmp 7 (API assincrona pysnmp.hlapi.v3arch.asyncio.get_cmd) e
com fallback automatico para central_equipamentos.snmp.snmp_client (zero dependencias).
Equipamentos desligados registram erro no CSV sem travar o ciclo.
"""
from __future__ import annotations

import argparse
import asyncio
import csv
import datetime as dt
import json
import sys
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

ROOT_DIR = Path(__file__).resolve().parents[2]
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))


async def query_oid_pysnmp7(ip: str, community: str, oid: str, port: int = 161, timeout: float = 2.0) -> Tuple[Optional[str], Optional[str]]:
    """Consulta OID usando pysnmp 7 (v3arch.asyncio.get_cmd)."""
    from pysnmp.hlapi.v3arch.asyncio import (  # type: ignore
        CommunityData,
        ContextData,
        ObjectIdentity,
        ObjectType,
        SnmpEngine,
        UdpTransportTarget,
        get_cmd,
    )

    engine = SnmpEngine()
    try:
        err_ind, err_status, _, var_binds = await get_cmd(
            engine,
            CommunityData(community, mpModel=1),  # SNMPv2c
            await UdpTransportTarget.create((ip, port), timeout=timeout, retries=1),
            ContextData(),
            ObjectType(ObjectIdentity(oid)),
        )
        if err_ind:
            return None, str(err_ind)
        if err_status:
            return None, err_status.prettyPrint()
        for _, val in var_binds:
            return val.prettyPrint(), None
        return None, "sem resposta"
    finally:
        try:
            engine.close_dispatcher()
        except Exception:
            pass


async def query_oid_builtin(ip: str, community: str, oid: str, port: int = 161, timeout: float = 2.0) -> Tuple[Optional[str], Optional[str]]:
    """Fallback zero-dependencia usando central_equipamentos.snmp.snmp_client."""
    from central_equipamentos.snmp.snmp_client import SnmpClient

    def _run():
        client = SnmpClient(host=ip, port=port, community=community, version="2c", timeout=timeout, retries=1)
        res = client.get(oid)
        if not res.ok:
            return None, res.error or "erro SNMP"
        return str(res.value), None

    return await asyncio.to_thread(_run)


async def query_oid(ip: str, community: str, oid: str, port: int = 161, timeout: float = 2.0) -> Tuple[Optional[str], Optional[str]]:
    try:
        return await query_oid_pysnmp7(ip, community, oid, port=port, timeout=timeout)
    except ImportError:
        return await query_oid_builtin(ip, community, oid, port=port, timeout=timeout)
    except Exception as exc:
        return None, str(exc)


async def collect_once(
    devices: List[Dict[str, Any]],
    csv_path: Path,
    fetcher: Callable[..., Any] = query_oid,
) -> List[Dict[str, Any]]:
    """Executa um ciclo completo de coleta e grava no CSV sem travar se algum host falhar."""
    now_iso = dt.datetime.now(dt.timezone.utc).isoformat()
    rows: List[Dict[str, Any]] = []

    async def _poll_metric(dev: Dict[str, Any], metric: Dict[str, Any]) -> Dict[str, Any]:
        name = str(dev.get("name") or dev.get("ip") or "unknown")
        ip = str(dev.get("ip") or "").strip()
        port = int(dev.get("port") or 161)
        community = str(dev.get("community") or "public")
        timeout = float(dev.get("timeout") or 2.0)
        m_name = str(metric.get("name") or metric.get("oid") or "metric")
        oid = str(metric.get("oid") or "").strip()
        scale = float(metric.get("scale") or 1.0)
        unit = str(metric.get("unit") or "")

        if not ip or not oid:
            return {
                "timestamp": now_iso,
                "device": name,
                "ip": ip,
                "metric": m_name,
                "oid": oid,
                "value": "",
                "unit": unit,
                "status": "error",
                "error": "ip ou oid ausente",
            }
        try:
            val, err = await fetcher(ip, community, oid, port=port, timeout=timeout)
        except Exception as exc:
            val, err = None, str(exc)

        if err is not None or val is None:
            return {
                "timestamp": now_iso,
                "device": name,
                "ip": ip,
                "metric": m_name,
                "oid": oid,
                "value": "",
                "unit": unit,
                "status": "error",
                "error": str(err or "sem resposta"),
            }
        out_val = str(val).strip()
        if scale != 1.0:
            try:
                out_val = f"{float(out_val) * scale:.2f}"
            except ValueError:
                pass
        return {
            "timestamp": now_iso,
            "device": name,
            "ip": ip,
            "metric": m_name,
            "oid": oid,
            "value": out_val,
            "unit": unit,
            "status": "ok",
            "error": "",
        }

    tasks = []
    for dev in devices:
        for metric in dev.get("oids") or []:
            tasks.append(_poll_metric(dev, metric))

    if tasks:
        rows = list(await asyncio.gather(*tasks))

    csv_path.parent.mkdir(parents=True, exist_ok=True)
    write_header = not csv_path.exists() or csv_path.stat().st_size == 0
    fieldnames = ["timestamp", "device", "ip", "metric", "oid", "value", "unit", "status", "error"]
    with csv_path.open("a", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=fieldnames)
        if write_header:
            w.writeheader()
        for r in rows:
            w.writerow(r)
    return rows


def main() -> None:
    ap = argparse.ArgumentParser(description="Coletor SNMP (Wi-Fi + ponte BLE) gravando CSV.")
    ap.add_argument("--config", default=str(Path(__file__).with_name("devices.json")), help="Arquivo JSON de equipamentos e OIDs")
    ap.add_argument("--out", default=str(Path(__file__).with_name("metrics.csv")), help="Arquivo CSV de saida")
    ap.add_argument("--interval", type=int, default=30, help="Intervalo em segundos no modo continuo")
    ap.add_argument("--once", action="store_true", help="Executa apenas 1 ciclo e sai")
    args = ap.parse_args()

    cfg_path = Path(args.config)
    data = json.loads(cfg_path.read_text(encoding="utf-8"))
    devices = data.get("devices") if isinstance(data, dict) else data
    if not isinstance(devices, list):
        raise SystemExit("devices.json invalido: esperado lista de equipamentos")

    async def _loop():
        while True:
            rows = await collect_once(devices, Path(args.out))
            ok_cnt = sum(1 for r in rows if r["status"] == "ok")
            err_cnt = len(rows) - ok_cnt
            print(f"[collector] {len(rows)} metrica(s): {ok_cnt} ok, {err_cnt} erro(s) -> {args.out}")
            if args.once:
                break
            await asyncio.sleep(max(5, args.interval))

    asyncio.run(_loop())


if __name__ == "__main__":
    main()
