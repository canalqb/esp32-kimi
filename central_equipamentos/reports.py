"""Geracao de relatorios individuais e gerais (Markdown, JSON e HTML)."""

from __future__ import annotations

import html
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .config import REPORTS_DIR, ensure_dirs
from .database import Database
from .models import AuditResult, Device, ServiceInfo, SnmpValue, utc_now


def _safe_name(text: str) -> str:
    keep = [c if c.isalnum() or c in "-_." else "_" for c in str(text or "report")]
    return "".join(keep).strip("_")[:80] or "report"


def _fmt_value(value: Any) -> str:
    if value is None:
        return "-"
    if isinstance(value, (dict, list)):
        return json.dumps(value, ensure_ascii=False)
    return str(value)


def render_device_markdown(
    device: Device,
    audit: AuditResult | None,
    snmp_values: list[SnmpValue],
    services: list[ServiceInfo],
    mib_matches: dict[str, Any] | None = None,
) -> str:
    lines: list[str] = []
    lines.append(f"# Relatorio de Auditoria - {device.name or device.uid}")
    lines.append("")
    lines.append(f"- **Gerado em (UTC):** {utc_now()}")
    lines.append(f"- **UID:** `{device.uid}`")
    lines.append(f"- **Endereco:** `{device.address or device.ip or '-'}`")
    lines.append(f"- **Conexao:** `{device.connection_type}`")
    lines.append(f"- **Status:** `{device.status}` / auditoria `{device.audit_status}`")
    lines.append("")

    lines.append("## 1. Resumo executivo")
    lines.append("")
    lines.append(
        f"Equipamento identificado como **{device.manufacturer or 'fabricante nao identificado'}** "
        f"{device.model or ''} ({device.device_type}). "
        f"Nivel de identificacao: **{device.identification_level}** (confianca {device.confidence}%). "
        f"Suporte SNMP: **{'sim' if device.snmp_supported else ('nao' if device.snmp_supported is False else 'nao verificado')}**"
        f"{(' v' + device.snmp_version) if device.snmp_version else ''}. "
        f"Servicos abertos: {len(services)}. OIDs coletados: {len(snmp_values)}."
    )
    lines.append("")

    lines.append("## 2. Identificacao")
    lines.append("")
    lines.append("| Campo | Valor |")
    lines.append("|---|---|")
    for label, value in (
        ("Nome", device.name),
        ("Hostname", device.hostname),
        ("Fabricante", device.manufacturer),
        ("Modelo", device.model),
        ("Familia", device.family),
        ("Tipo", device.device_type),
        ("Numero de serie", device.serial_number),
        ("Firmware", device.firmware),
        ("MAC", device.mac),
        ("IP", device.ip),
        ("Nivel de identificacao", device.identification_level),
        ("Confianca (%)", device.confidence),
        ("sysDescr", device.sys_descr),
        ("sysObjectID", device.sys_object_id),
        ("sysUpTime", device.sys_uptime),
        ("Localizacao", device.sys_location),
        ("Contato", device.sys_contact),
    ):
        lines.append(f"| {label} | {_fmt_value(value)} |")
    lines.append("")

    if device.evidence:
        lines.append("### Evidencias de identificacao")
        lines.append("")
        for ev in device.evidence:
            lines.append(
                f"- **{ev.get('source', '?')}** (peso {ev.get('weight', 0)}): {ev.get('detail', '')}"
            )
        lines.append("")

    lines.append("## 3. Servicos e protocolos")
    lines.append("")
    lines.append(f"Protocolos detectados: {', '.join(device.protocols) if device.protocols else 'nenhum'}")
    lines.append("")
    if services:
        lines.append("| Porta | Protocolo | Servico | Estado | Produto/Versao | Banner |")
        lines.append("|---:|---|---|---|---|---|")
        for svc in services:
            prod = " ".join(x for x in (svc.product, svc.version) if x)
            lines.append(
                f"| {svc.port} | {svc.protocol} | {svc.name} | {svc.state} | {prod or '-'} | {svc.banner[:80] or '-'} |"
            )
    else:
        lines.append("Nenhum servico de rede detectado.")
    lines.append("")

    lines.append("## 4. SNMP / MIB / OID")
    lines.append("")
    if device.snmp_supported:
        lines.append(f"- **Versao SNMP:** {device.snmp_version or '-'}")
        if mib_matches:
            lines.append(f"- **PEN:** {mib_matches.get('pen') or '-'}")
            lines.append(f"- **MIBs relacionadas:** {', '.join(mib_matches.get('mibs') or []) or '-'}")
            lines.append(f"- **Entradas de MIB proprietarias importadas:** {mib_matches.get('imported_entries', 0)}")
        lines.append(f"- **OIDs consultados:** {len(device.oids_queried)}")
        lines.append("")
        if snmp_values:
            lines.append("| OID | Rotulo | Tipo | Valor | Disponivel | Erro |")
            lines.append("|---|---|---|---|---|---|")
            for item in snmp_values[:300]:
                lines.append(
                    f"| `{item.oid}` | {item.label or '-'} | {item.snmp_type} | "
                    f"{_fmt_value(item.value)[:120]} | {'sim' if item.available else 'nao'} | {item.error or '-'} |"
                )
            if len(snmp_values) > 300:
                lines.append(f"\n_... e mais {len(snmp_values) - 300} OIDs omitidos._")
        else:
            lines.append("Nenhum OID coletado.")
    else:
        lines.append(
            "SNMP nao detectado ou nao autorizado neste equipamento. "
            "Verifique comunidade/credenciais SNMPv3 e conectividade UDP/161."
        )
    lines.append("")

    if device.sensors:
        lines.append("## 5. Sensores")
        lines.append("")
        for name, data in device.sensors.items():
            lines.append(f"- **{name}:** {_fmt_value(data)}")
        lines.append("")

    if device.metrics:
        lines.append("## 6. Metricas coletadas")
        lines.append("")
        lines.append("```json")
        lines.append(json.dumps(device.metrics, ensure_ascii=False, indent=2, default=str)[:8000])
        lines.append("```")
        lines.append("")

    if audit is not None:
        lines.append("## 7. Execucao da auditoria")
        lines.append("")
        lines.append(f"- **Inicio:** {audit.started_at}")
        lines.append(f"- **Fim:** {audit.finished_at}")
        lines.append(f"- **Status:** {audit.status}")
        lines.append("")
        if audit.steps:
            lines.append("| Etapa | Status | Detalhe | Duracao (ms) |")
            lines.append("|---|---|---|---:|")
            for step in audit.steps:
                lines.append(
                    f"| {step.get('step', '')} | {step.get('status', '')} | "
                    f"{str(step.get('detail', ''))[:160]} | {step.get('duration_ms', '')} |"
                )
            lines.append("")
        if audit.errors:
            lines.append("### Erros")
            lines.append("")
            for err in audit.errors:
                lines.append(f"- {err}")
            lines.append("")
        if audit.limitations:
            lines.append("### Limitacoes")
            lines.append("")
            for lim in audit.limitations:
                lines.append(f"- {lim}")
            lines.append("")

    lines.append("## 8. Observacoes e limitacoes gerais")
    lines.append("")
    lines.append("- Dados marcados como indisponiveis/nao suportados nao foram inventados.")
    lines.append("- Operacoes realizadas em modo somente leitura, salvo autorizacao explicita registrada.")
    lines.append("- Identificacao baseada em evidencias; confira sempre a ficha fisica do equipamento.")
    lines.append("")
    return "\n".join(lines)


def markdown_to_html(markdown_text: str) -> str:
    """Conversao HTML simples e segura (escapa conteudo)."""
    lines = markdown_text.splitlines()
    out: list[str] = []
    in_code = False
    for line in lines:
        if line.strip().startswith("```"):
            in_code = not in_code
            out.append("<pre><code>" if in_code else "</code></pre>")
            continue
        if in_code:
            out.append(html.escape(line))
            continue
        if line.startswith("# "):
            out.append(f"<h1>{html.escape(line[2:])}</h1>")
        elif line.startswith("## "):
            out.append(f"<h2>{html.escape(line[3:])}</h2>")
        elif line.startswith("### "):
            out.append(f"<h3>{html.escape(line[4:])}</h3>")
        elif line.startswith("- "):
            out.append(f"<li>{html.escape(line[2:])}</li>")
        elif line.startswith("|"):
            out.append(f"<pre>{html.escape(line)}</pre>")
        elif line.strip():
            out.append(f"<p>{html.escape(line)}</p>")
    body = "\n".join(out)
    return (
        "<!doctype html><html lang='pt-BR'><head><meta charset='utf-8'>"
        "<title>Relatorio - Central de Equipamentos</title>"
        "<style>body{font-family:system-ui,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;line-height:1.5}"
        "pre{background:#f4f6f8;padding:8px;overflow:auto}table{border-collapse:collapse}"
        "h1,h2,h3{color:#123}</style></head><body>" + body + "</body></html>"
    )


def generate_device_report(
    device: Device,
    audit: AuditResult | None,
    snmp_values: list[SnmpValue],
    services: list[ServiceInfo],
    mib_matches: dict[str, Any] | None = None,
    output_dir: Path | None = None,
) -> dict[str, Any]:
    ensure_dirs()
    target_dir = Path(output_dir) if output_dir else REPORTS_DIR
    target_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    base = f"device_{_safe_name(device.uid)}_{stamp}"
    md_path = target_dir / f"{base}.md"
    json_path = target_dir / f"{base}.json"
    markdown_text = render_device_markdown(device, audit, snmp_values, services, mib_matches)
    md_path.write_text(markdown_text, encoding="utf-8")
    payload = {
        "generated_at": utc_now(),
        "device": device.to_dict(),
        "audit": audit.to_dict() if audit else None,
        "services": [s.to_dict() for s in services],
        "snmp_data": [v.to_dict() for v in snmp_values],
        "mib_matches": mib_matches or {},
    }
    json_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2, default=str), encoding="utf-8")
    return {
        "markdown_path": str(md_path),
        "json_path": str(json_path),
        "filename_md": md_path.name,
        "filename_json": json_path.name,
        "markdown": markdown_text,
        "html": markdown_to_html(markdown_text),
        "summary": (
            f"{device.name or device.uid}: {device.manufacturer or 'fabricante desconhecido'} "
            f"{device.model or ''} ({device.identification_level}, {device.confidence}%)"
        ),
    }


def generate_general_report(db: Database, output_dir: Path | None = None) -> dict[str, Any]:
    ensure_dirs()
    target_dir = Path(output_dir) if output_dir else REPORTS_DIR
    target_dir.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    base = f"inventory_{stamp}"
    stats = db.get_stats()
    devices = db.list_devices(limit=1000)
    audits = db.list_audits(limit=50)
    lines: list[str] = []
    lines.append("# Relatorio Geral - Central Universal de Equipamentos")
    lines.append("")
    lines.append(f"- **Gerado em (UTC):** {utc_now()}")
    lines.append(f"- **Dispositivos no inventario:** {stats.get('devices', 0)}")
    lines.append(f"- **Interfaces cadastradas:** {stats.get('interfaces', 0)}")
    lines.append(f"- **Entradas MIB/OID:** {stats.get('mib_entries', 0)}")
    lines.append(f"- **Auditorias registradas:** {stats.get('audits', 0)}")
    lines.append(f"- **Dispositivos com SNMP:** {stats.get('snmp_supported_devices', 0)}")
    lines.append("")
    lines.append("## Distribuicao por conexao")
    lines.append("")
    for key, val in (stats.get("by_connection") or {}).items():
        lines.append(f"- {key}: {val}")
    lines.append("")
    lines.append("## Inventario")
    lines.append("")
    lines.append("| UID | Nome | Fabricante | Modelo | Tipo | Conexao | Endereco | SNMP | Identificacao | Conf. | Status |")
    lines.append("|---|---|---|---|---|---|---|---|---|---:|---|")
    for d in devices:
        snmp_txt = f"sim v{d.snmp_version}" if d.snmp_supported else ("nao" if d.snmp_supported is False else "-")
        lines.append(
            f"| `{d.uid}` | {d.name} | {d.manufacturer or '-'} | {d.model or '-'} | {d.device_type} | "
            f"{d.connection_type} | {d.address or d.ip or '-'} | {snmp_txt} | {d.identification_level} | "
            f"{d.confidence}% | {d.status} |"
        )
    lines.append("")
    lines.append("## Auditorias recentes")
    lines.append("")
    if audits:
        for a in audits:
            lines.append(f"- #{a.id} `{a.target}` ({a.device_uid}) - {a.status} - {a.started_at} - {a.summary}")
    else:
        lines.append("Nenhuma auditoria registrada.")
    lines.append("")
    markdown_text = "\n".join(lines)
    md_path = target_dir / f"{base}.md"
    json_path = target_dir / f"{base}.json"
    md_path.write_text(markdown_text, encoding="utf-8")
    json_path.write_text(
        json.dumps(
            {
                "generated_at": utc_now(),
                "stats": stats,
                "devices": [d.to_dict() for d in devices],
                "audits": [a.to_dict() for a in audits],
            },
            ensure_ascii=False,
            indent=2,
            default=str,
        ),
        encoding="utf-8",
    )
    return {
        "markdown_path": str(md_path),
        "json_path": str(json_path),
        "filename_md": md_path.name,
        "filename_json": json_path.name,
        "markdown": markdown_text,
        "html": markdown_to_html(markdown_text),
        "summary": f"Inventario geral: {len(devices)} dispositivos, {stats.get('audits', 0)} auditorias",
    }


def list_reports(output_dir: Path | None = None) -> list[dict[str, Any]]:
    target_dir = Path(output_dir) if output_dir else REPORTS_DIR
    if not target_dir.is_dir():
        return []
    out: list[dict[str, Any]] = []
    for path in sorted(target_dir.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
        if path.is_file() and path.suffix.lower() in (".md", ".json", ".html"):
            stat = path.stat()
            out.append(
                {
                    "filename": path.name,
                    "size": stat.st_size,
                    "modified_at": datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat(),
                }
            )
    return out
