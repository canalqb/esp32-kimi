"""Interface de linha de comando da Central Universal de Equipamentos."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

from . import __version__
from .audit_engine import AuditEngine
from .config import MIBS_DIR, Settings, get_settings
from .crypto import CredentialVault
from .database import Database
from .discovery.modbus import read_modbus_rtu, read_modbus_tcp
from .mib_repository import MibRepository
from .models import AuditResult
from .snmp_client import SnmpClient, SnmpError


def _print(data: Any) -> None:
    if isinstance(data, str):
        print(data)
    else:
        print(json.dumps(data, ensure_ascii=False, indent=2, default=str))


def _engine() -> AuditEngine:
    return AuditEngine()


def cmd_init(_args: argparse.Namespace) -> int:
    eng = _engine()
    info = eng.ensure_initialized()
    interfaces = eng.detect_interfaces(save=True)
    _print(
        {
            "ok": True,
            "version": __version__,
            "initialization": info,
            "interfaces": len(interfaces),
            "stats": eng.db.get_stats(),
        }
    )
    return 0


def cmd_status(_args: argparse.Namespace) -> int:
    eng = _engine()
    data = eng.status()
    data["version"] = __version__
    _print(data)
    return 0


def cmd_interfaces(_args: argparse.Namespace) -> int:
    eng = _engine()
    items = eng.detect_interfaces(save=True)
    _print({"interfaces": [i.to_dict() for i in items], "count": len(items)})
    return 0


def cmd_discover(args: argparse.Namespace) -> int:
    eng = _engine()
    ctx: dict[str, Any] = {}
    if args.cidr:
        ctx["cidr"] = args.cidr
    if args.target:
        ctx["targets"] = args.target
    if args.timeout is not None:
        ctx["timeout"] = args.timeout
    if args.no_snmp:
        ctx["do_snmp"] = False
    if args.community:
        ctx["communities"] = args.community
    if args.gatt_address:
        ctx["gatt_address"] = args.gatt_address
    if args.do_ping:
        ctx["do_ping"] = True
    result = eng.discover(args.adapter, ctx)
    _print(result.to_dict())
    return 0 if not result.errors else 2


def cmd_audit(args: argparse.Namespace) -> int:
    eng = _engine()
    opts: dict[str, Any] = {
        "do_snmp": not args.no_snmp,
        "monitor": bool(args.monitor),
        "probe_modbus": bool(args.probe_modbus),
    }
    if args.community:
        opts["communities"] = args.community
    if args.credential:
        opts["credential_name"] = args.credential
    if args.snmp_timeout is not None:
        opts["snmp_timeout"] = args.snmp_timeout
    if args.v3_user:
        opts["v3_credentials"] = [
            {
                "username": args.v3_user,
                "security_level": args.v3_level or "authPriv",
                "auth_protocol": args.v3_auth or "SHA",
                "auth_password": args.v3_auth_pass or "",
                "priv_protocol": args.v3_priv or "AES",
                "priv_password": args.v3_priv_pass or "",
            }
        ]
    result = eng.audit_target(args.target, opts)
    _print(result.to_dict())
    return 0 if result.status in ("complete", "partial") else 2


def cmd_audit_network(args: argparse.Namespace) -> int:
    eng = _engine()
    opts: dict[str, Any] = {
        "do_snmp": not args.no_snmp,
        "monitor": bool(args.monitor),
        "probe_modbus": bool(args.probe_modbus),
    }
    if args.community:
        opts["communities"] = args.community
    if args.credential:
        opts["credential_name"] = args.credential
    result = eng.audit_network(args.cidr, opts)
    _print(result)
    return 0 if result.get("ok") else 2


def cmd_inventory(args: argparse.Namespace) -> int:
    eng = _engine()
    devices = eng.db.list_devices(
        connection_type=args.connection_type or "",
        manufacturer=args.manufacturer or "",
        query=args.q or "",
        limit=args.limit,
    )
    if args.json:
        _print({"devices": [d.to_dict() for d in devices], "count": len(devices)})
    else:
        for d in devices:
            snmp_txt = f"SNMP v{d.snmp_version}" if d.snmp_supported else "sem SNMP"
            print(
                f"{d.uid:16s} | {d.connection_type:8s} | {d.name[:28]:28s} | "
                f"{(d.manufacturer or '-')[:18]:18s} | {(d.model or '-')[:18]:18s} | "
                f"{d.identification_level:10s} {d.confidence:3d}% | {snmp_txt} | {d.address or d.ip}"
            )
        print(f"\nTotal: {len(devices)} dispositivo(s)")
    return 0


def cmd_device(args: argparse.Namespace) -> int:
    eng = _engine()
    dev = eng.db.get_device(args.uid)
    if dev is None:
        _print({"error": f"Dispositivo nao encontrado: {args.uid}"})
        return 1
    _print(
        {
            "device": dev.to_dict(),
            "services": [s.to_dict() for s in eng.db.list_services(args.uid)],
            "snmp_data": [v.to_dict() for v in eng.db.list_snmp_data(args.uid)],
            "audits": [a.to_dict() for a in eng.db.list_audits(limit=10, device_uid=args.uid)],
        }
    )
    return 0


def cmd_mib_search(args: argparse.Namespace) -> int:
    eng = _engine()
    entries = eng.mib_repo.search(
        query=args.q or "",
        manufacturer=args.manufacturer or "",
        model=args.model or "",
        oid=args.oid or "",
        limit=args.limit,
    )
    _print({"entries": [e.to_dict() for e in entries], "count": len(entries)})
    return 0


def cmd_mib_import(args: argparse.Namespace) -> int:
    eng = _engine()
    if args.file:
        path = Path(args.file).expanduser().resolve()
        if not path.is_file():
            _print({"error": f"Arquivo nao encontrado: {path}"})
            return 1
        entries = eng.mib_repo.import_mib_file(path)
        _print({"imported": len(entries), "file": path.name, "entries": [e.to_dict() for e in entries[:100]]})
        return 0
    result = eng.mib_repo.import_directory(Path(args.dir).expanduser().resolve() if args.dir else MIBS_DIR)
    _print(result)
    return 0 if not result.get("errors") else 2


def cmd_snmp_get(args: argparse.Namespace) -> int:
    eng = _engine()
    client = SnmpClient(timeout=args.timeout, settings=eng.settings)
    v3_creds = None
    if args.version == "3":
        v3_creds = {
            "username": args.v3_user or "",
            "security_level": args.v3_level or "authPriv",
            "auth_protocol": args.v3_auth or "SHA",
            "auth_password": args.v3_auth_pass or "",
            "priv_protocol": args.v3_priv or "AES",
            "priv_password": args.v3_priv_pass or "",
        }
    try:
        values = client.get(
            args.target,
            args.oid,
            version=args.version,
            community=args.community or "public",
            port=args.port,
            v3_creds=v3_creds,
        )
    except SnmpError as exc:
        _print({"ok": False, "error": str(exc), "kind": exc.kind})
        return 2
    _print({"ok": True, "values": [v.to_dict() for v in values]})
    return 0


def cmd_snmp_walk(args: argparse.Namespace) -> int:
    eng = _engine()
    client = SnmpClient(timeout=args.timeout, settings=eng.settings)
    v3_creds = None
    if args.version == "3":
        v3_creds = {
            "username": args.v3_user or "",
            "security_level": args.v3_level or "authPriv",
            "auth_protocol": args.v3_auth or "SHA",
            "auth_password": args.v3_auth_pass or "",
            "priv_protocol": args.v3_priv or "AES",
            "priv_password": args.v3_priv_pass or "",
        }
    try:
        values = client.walk(
            args.target,
            args.root,
            version=args.version,
            community=args.community or "public",
            port=args.port,
            max_rows=args.max_rows,
            v3_creds=v3_creds,
        )
    except SnmpError as exc:
        _print({"ok": False, "error": str(exc), "kind": exc.kind})
        return 2
    _print({"ok": True, "count": len(values), "values": [v.to_dict() for v in values]})
    return 0


def cmd_report(args: argparse.Namespace) -> int:
    eng = _engine()
    report = eng.generate_report(args.uid)
    if args.format == "md":
        print(report.get("markdown", json.dumps(report, ensure_ascii=False, indent=2)))
    else:
        _print({k: v for k, v in report.items() if k not in ("markdown", "html")})
    return 0


def cmd_credential_add(args: argparse.Namespace) -> int:
    eng = _engine()
    secret: dict[str, Any] = {}
    if args.community:
        secret["community"] = args.community
    if args.username:
        secret["username"] = args.username
    if args.password:
        secret["password"] = args.password
    if args.auth_password:
        secret["auth_password"] = args.auth_password
    if args.priv_password:
        secret["priv_password"] = args.priv_password
    if not secret:
        _print({"error": "Informe ao menos --community, --password, --auth-password ou --priv-password"})
        return 1
    cred_id = eng.db.save_credential(
        name=args.name,
        kind=args.kind,
        secret_payload=secret,
        vault=eng.vault,
        username=args.username or "",
        auth_protocol=args.auth_protocol or "",
        priv_protocol=args.priv_protocol or "",
        security_level=args.security_level or "",
        notes=args.notes or "",
    )
    _print({"ok": True, "id": cred_id, "name": args.name, "kind": args.kind, "secret_stored_encrypted": True})
    return 0


def cmd_credential_list(_args: argparse.Namespace) -> int:
    eng = _engine()
    items = eng.db.list_credentials()
    _print({"credentials": [c.to_dict() for c in items], "count": len(items)})
    return 0


def cmd_credential_remove(args: argparse.Namespace) -> int:
    eng = _engine()
    ok = eng.db.delete_credential(args.name)
    _print({"deleted": ok, "name": args.name})
    return 0 if ok else 1


def cmd_remote_add(args: argparse.Namespace) -> int:
    eng = _engine()
    target = args.target.strip().lower()
    if not target or "/" in target:
        _print({"error": "Informe um hostname ou IP unico"})
        return 1
    eng.db.add_remote_target(target, note=args.note or "")
    if target not in (eng.settings.authorized_remote_targets or []):
        eng.settings.authorized_remote_targets.append(target)
        eng.settings.save()
    _print({"ok": True, "target": target})
    return 0


def cmd_remote_list(_args: argparse.Namespace) -> int:
    eng = _engine()
    _print({"targets": eng.db.list_remote_targets(), "config_targets": eng.settings.authorized_remote_targets})
    return 0


def cmd_monitor_add(args: argparse.Namespace) -> int:
    eng = _engine()
    if eng.db.get_device(args.uid) is None:
        _print({"error": f"Dispositivo nao encontrado: {args.uid}"})
        return 1
    eng.db.upsert_monitoring(args.uid, interval_seconds=args.interval, enabled=True)
    _print({"ok": True, "device_uid": args.uid, "interval_seconds": args.interval})
    return 0


def cmd_monitor_list(_args: argparse.Namespace) -> int:
    eng = _engine()
    _print({"monitoring": eng.db.list_monitoring()})
    return 0


def cmd_modbus_read(args: argparse.Namespace) -> int:
    try:
        if args.transport == "rtu":
            data = read_modbus_rtu(
                args.target,
                baudrate=args.baudrate,
                parity=args.parity,
                slave=args.slave,
                function=args.function,
                address=args.address,
                quantity=args.quantity,
                timeout=args.timeout,
            )
        else:
            data = read_modbus_tcp(
                args.target,
                port=args.port,
                unit_id=args.slave,
                function=args.function,
                address=args.address,
                quantity=args.quantity,
                timeout=args.timeout,
            )
        _print({"ok": True, **data})
        return 0
    except Exception as exc:
        _print({"ok": False, "error": str(exc)})
        return 2


def cmd_serve(args: argparse.Namespace) -> int:
    from .server import run_server

    run_server(host=args.host, port=args.port)
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m central_equipamentos",
        description="Central Universal de Equipamentos - descoberta, auditoria e gerenciamento local.",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("init", help="Inicializa banco, MIBs, protocolos e interfaces")
    p.set_defaults(func=cmd_init)

    p = sub.add_parser("status", help="Mostra estatisticas e estado da central")
    p.set_defaults(func=cmd_status)

    p = sub.add_parser("interfaces", help="Detecta e lista interfaces locais")
    p.set_defaults(func=cmd_interfaces)

    p = sub.add_parser("discover", help="Executa descoberta por adaptador")
    p.add_argument("--adapter", required=True, choices=["lan", "wifi", "bluetooth", "usb", "serial", "remote"])
    p.add_argument("--cidr", default="")
    p.add_argument("--target", action="append", default=[])
    p.add_argument("--timeout", type=float, default=None)
    p.add_argument("--community", action="append", default=[])
    p.add_argument("--no-snmp", action="store_true")
    p.add_argument("--do-ping", action="store_true")
    p.add_argument("--gatt-address", default="")
    p.set_defaults(func=cmd_discover)

    p = sub.add_parser("audit", help="Audita um alvo unico (IP, hostname ou URL)")
    p.add_argument("--target", required=True)
    p.add_argument("--community", action="append", default=[])
    p.add_argument("--credential", default="")
    p.add_argument("--no-snmp", action="store_true")
    p.add_argument("--monitor", action="store_true")
    p.add_argument("--probe-modbus", action="store_true")
    p.add_argument("--snmp-timeout", type=float, default=None)
    p.add_argument("--v3-user", default="")
    p.add_argument("--v3-level", default="authPriv")
    p.add_argument("--v3-auth", default="SHA")
    p.add_argument("--v3-auth-pass", default="")
    p.add_argument("--v3-priv", default="AES")
    p.add_argument("--v3-priv-pass", default="")
    p.set_defaults(func=cmd_audit)

    p = sub.add_parser("audit-network", help="Descobre e audita rede privada autorizada (/24)")
    p.add_argument("--cidr", required=True)
    p.add_argument("--community", action="append", default=[])
    p.add_argument("--credential", default="")
    p.add_argument("--no-snmp", action="store_true")
    p.add_argument("--monitor", action="store_true")
    p.add_argument("--probe-modbus", action="store_true")
    p.set_defaults(func=cmd_audit_network)

    p = sub.add_parser("inventory", help="Lista dispositivos do inventario")
    p.add_argument("--connection-type", default="")
    p.add_argument("--manufacturer", default="")
    p.add_argument("--q", default="")
    p.add_argument("--limit", type=int, default=500)
    p.add_argument("--json", action="store_true")
    p.set_defaults(func=cmd_inventory)

    p = sub.add_parser("device", help="Detalha um dispositivo do inventario")
    p.add_argument("--uid", required=True)
    p.set_defaults(func=cmd_device)

    p = sub.add_parser("mib-search", help="Pesquisa OIDs/MIBs no repositorio")
    p.add_argument("--q", default="")
    p.add_argument("--manufacturer", default="")
    p.add_argument("--model", default="")
    p.add_argument("--oid", default="")
    p.add_argument("--limit", type=int, default=200)
    p.set_defaults(func=cmd_mib_search)

    p = sub.add_parser("mib-import", help="Importa MIB de arquivo ou diretorio")
    p.add_argument("--file", default="")
    p.add_argument("--dir", default="")
    p.set_defaults(func=cmd_mib_import)

    p = sub.add_parser("snmp-get", help="Consulta OIDs via SNMP")
    p.add_argument("--target", required=True)
    p.add_argument("--oid", action="append", required=True)
    p.add_argument("--version", default="2c", choices=["1", "2c", "3"])
    p.add_argument("--community", default="public")
    p.add_argument("--port", type=int, default=161)
    p.add_argument("--timeout", type=float, default=2.0)
    p.add_argument("--v3-user", default="")
    p.add_argument("--v3-level", default="authPriv")
    p.add_argument("--v3-auth", default="SHA")
    p.add_argument("--v3-auth-pass", default="")
    p.add_argument("--v3-priv", default="AES")
    p.add_argument("--v3-priv-pass", default="")
    p.set_defaults(func=cmd_snmp_get)

    p = sub.add_parser("snmp-walk", help="Percorre subarvore SNMP")
    p.add_argument("--target", required=True)
    p.add_argument("--root", required=True)
    p.add_argument("--version", default="2c", choices=["1", "2c", "3"])
    p.add_argument("--community", default="public")
    p.add_argument("--port", type=int, default=161)
    p.add_argument("--timeout", type=float, default=2.0)
    p.add_argument("--max-rows", type=int, default=200)
    p.add_argument("--v3-user", default="")
    p.add_argument("--v3-level", default="authPriv")
    p.add_argument("--v3-auth", default="SHA")
    p.add_argument("--v3-auth-pass", default="")
    p.add_argument("--v3-priv", default="AES")
    p.add_argument("--v3-priv-pass", default="")
    p.set_defaults(func=cmd_snmp_walk)

    p = sub.add_parser("report", help="Gera relatorio individual ou geral")
    p.add_argument("--uid", default="")
    p.add_argument("--format", default="json", choices=["json", "md"])
    p.set_defaults(func=cmd_report)

    p = sub.add_parser("credential-add", help="Cadastra credencial criptografada no cofre")
    p.add_argument("--name", required=True)
    p.add_argument("--kind", default="snmp_v2c", choices=["snmp_v1", "snmp_v2c", "snmp_v3", "http", "ssh", "mqtt", "modbus"])
    p.add_argument("--username", default="")
    p.add_argument("--password", default="")
    p.add_argument("--community", default="")
    p.add_argument("--auth-protocol", default="")
    p.add_argument("--auth-password", default="")
    p.add_argument("--priv-protocol", default="")
    p.add_argument("--priv-password", default="")
    p.add_argument("--security-level", default="")
    p.add_argument("--notes", default="")
    p.set_defaults(func=cmd_credential_add)

    p = sub.add_parser("credential-list", help="Lista credenciais (sem segredos)")
    p.set_defaults(func=cmd_credential_list)

    p = sub.add_parser("credential-remove", help="Remove credencial")
    p.add_argument("--name", required=True)
    p.set_defaults(func=cmd_credential_remove)

    p = sub.add_parser("remote-add", help="Cadastra alvo remoto autorizado")
    p.add_argument("--target", required=True)
    p.add_argument("--note", default="")
    p.set_defaults(func=cmd_remote_add)

    p = sub.add_parser("remote-list", help="Lista alvos remotos autorizados")
    p.set_defaults(func=cmd_remote_list)

    p = sub.add_parser("monitor-add", help="Agenda monitoramento periodico de um dispositivo")
    p.add_argument("--uid", required=True)
    p.add_argument("--interval", type=int, default=300)
    p.set_defaults(func=cmd_monitor_add)

    p = sub.add_parser("monitor-list", help="Lista monitoramentos")
    p.set_defaults(func=cmd_monitor_list)

    p = sub.add_parser("modbus-read", help="Le registradores/coils Modbus (TCP ou RTU)")
    p.add_argument("--target", required=True)
    p.add_argument("--transport", default="tcp", choices=["tcp", "rtu"])
    p.add_argument("--port", type=int, default=502)
    p.add_argument("--baudrate", type=int, default=9600)
    p.add_argument("--parity", default="N")
    p.add_argument("--slave", type=int, default=1)
    p.add_argument("--function", type=int, default=3, choices=[1, 2, 3, 4])
    p.add_argument("--address", type=int, default=0)
    p.add_argument("--quantity", type=int, default=10)
    p.add_argument("--timeout", type=float, default=2.0)
    p.set_defaults(func=cmd_modbus_read)

    p = sub.add_parser("serve", help="Inicia a API e a interface web")
    p.add_argument("--host", default=None)
    p.add_argument("--port", type=int, default=None)
    p.set_defaults(func=cmd_serve)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    try:
        return int(args.func(args) or 0)
    except KeyboardInterrupt:
        return 130
    except Exception as exc:
        _print({"ok": False, "error": str(exc)})
        return 1


if __name__ == "__main__":
    sys.exit(main())
