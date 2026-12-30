"""Validacao de escopo, autorizacao e limites de seguranca.

Garante que a Central:
- opere por padrao apenas em loopback e redes privadas autorizadas;
- acesse alvos publicos/remotos somente se previamente cadastrados;
- limite varreduras a redes privadas de ate /24 (max_scan_hosts);
- bloqueie escrita/SET sem confirmacao explicita.
"""

from __future__ import annotations

import ipaddress
import socket
from typing import Any
from urllib.parse import urlparse

from .config import Settings, get_settings
from .database import Database


def is_private_or_loopback(ip: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip)
    except ValueError:
        return False
    return bool(addr.is_private or addr.is_loopback or addr.is_link_local)


def _extract_host(target: str) -> str:
    text = (target or "").strip()
    if not text:
        return ""
    if "://" in text:
        parsed = urlparse(text)
        return (parsed.hostname or "").strip()
    if "/" in text and not text.startswith("/"):
        # possivel host:porta/caminho
        text = text.split("/", 1)[0]
    if text.startswith("[") and "]" in text:
        return text[1 : text.index("]")]
    if text.count(":") == 1 and "." in text:
        return text.split(":", 1)[0]
    return text


def _authorized_remote_list(settings: Settings, db: Database | None = None) -> set[str]:
    allowed = {str(t).strip().lower() for t in (settings.authorized_remote_targets or []) if str(t).strip()}
    if db is not None:
        try:
            for row in db.list_remote_targets():
                t = str(row.get("target") or "").strip().lower()
                if t:
                    allowed.add(t)
        except Exception:
            pass
    return allowed


def validate_target(
    target: str,
    settings: Settings | None = None,
    db: Database | None = None,
    allow_private: bool = True,
) -> dict[str, Any]:
    """Valida se um alvo unico pode ser acessado pela Central."""
    cfg = settings or get_settings()
    host = _extract_host(target)
    result: dict[str, Any] = {
        "allowed": False,
        "reason": "",
        "target": target,
        "host": host,
        "ip": "",
        "is_private": False,
        "authorized_remote": False,
    }
    if not host:
        result["reason"] = "Alvo vazio ou invalido"
        return result
    authorized_remotes = _authorized_remote_list(cfg, db)
    host_low = host.lower()

    # Tenta interpretar como IP literal
    try:
        addr = ipaddress.ip_address(host)
        result["ip"] = str(addr)
        private = bool(addr.is_private or addr.is_loopback or addr.is_link_local)
        result["is_private"] = private
        if private:
            if not allow_private:
                result["reason"] = "Alvos privados desabilitados neste contexto"
                return result
            allowed_nets = [ipaddress.ip_network(n, strict=False) for n in cfg.allowed_private_networks]
            if any(addr in net for net in allowed_nets):
                result["allowed"] = True
                result["reason"] = "Alvo em rede privada/loopback autorizada"
                return result
            result["reason"] = "IP privado fora das redes autorizadas"
            return result
        # IP publico: somente se cadastrado explicitamente
        if str(addr).lower() in authorized_remotes or host_low in authorized_remotes:
            result["allowed"] = True
            result["authorized_remote"] = True
            result["reason"] = "IP publico cadastrado como alvo remoto autorizado"
            return result
        result["reason"] = (
            "IP publico nao autorizado. Cadastre o alvo em authorized_remote_targets "
            "antes de consultar."
        )
        return result
    except ValueError:
        pass

    # Hostname
    if host_low in authorized_remotes:
        try:
            resolved = socket.gethostbyname(host)
            result["ip"] = resolved
            result["is_private"] = is_private_or_loopback(resolved)
        except Exception:
            pass
        result["allowed"] = True
        result["authorized_remote"] = True
        result["reason"] = "Hostname cadastrado como alvo remoto autorizado"
        return result

    # Hostname local (localhost) ou resolvido para IP privado
    if host_low in ("localhost", "localhost.localdomain"):
        result["allowed"] = True
        result["ip"] = "127.0.0.1"
        result["is_private"] = True
        result["reason"] = "Hostname local"
        return result
    try:
        resolved = socket.gethostbyname(host)
        result["ip"] = resolved
        if is_private_or_loopback(resolved):
            result["is_private"] = True
            result["allowed"] = True
            result["reason"] = "Hostname resolvido para rede privada/loopback"
            return result
        if resolved.lower() in authorized_remotes:
            result["allowed"] = True
            result["authorized_remote"] = True
            result["reason"] = "Hostname resolve para IP remoto autorizado"
            return result
        result["reason"] = (
            "Hostname resolve para IP publico nao autorizado. Cadastre o alvo "
            "explicitamente antes de consultar."
        )
        return result
    except Exception:
        result["reason"] = (
            "Hostname nao resolvido e nao cadastrado como alvo remoto autorizado"
        )
        return result


def validate_scan_range(
    cidr: str,
    settings: Settings | None = None,
    max_hosts: int | None = None,
) -> dict[str, Any]:
    """Valida faixa de varredura LAN (somente redes privadas, limite de hosts)."""
    cfg = settings or get_settings()
    limit = int(max_hosts or cfg.max_scan_hosts)
    result: dict[str, Any] = {
        "allowed": False,
        "reason": "",
        "network": "",
        "hosts": [],
        "truncated": False,
    }
    raw = (cidr or "").strip()
    if not raw:
        result["reason"] = "Faixa vazia"
        return result
    try:
        net = ipaddress.ip_network(raw, strict=False)
    except ValueError as exc:
        result["reason"] = f"Faixa invalida: {exc}"
        return result
    if net.version != 4:
        result["reason"] = "Somente IPv4 e suportado para varredura de faixa"
        return result
    allowed_nets = [ipaddress.ip_network(n, strict=False) for n in cfg.allowed_private_networks]
    if not any(net.subnet_of(a) for a in allowed_nets if a.version == net.version):
        result["reason"] = (
            "Varredura permitida somente em redes privadas autorizadas "
            f"({', '.join(cfg.allowed_private_networks)}). Faixas publicas sao bloqueadas."
        )
        return result
    if net.prefixlen < 24:
        result["reason"] = (
            "Faixa muito ampla (prefixo menor que /24). Use no maximo /24 ou liste alvos especificos."
        )
        return result
    hosts = [str(h) for h in net.hosts()]
    if not hosts and net.num_addresses == 1:
        hosts = [str(net.network_address)]
    if len(hosts) > limit:
        hosts = hosts[:limit]
        result["truncated"] = True
    result["allowed"] = True
    result["network"] = str(net)
    result["hosts"] = hosts
    result["reason"] = "Faixa privada autorizada"
    return result


def validate_port(port: int, settings: Settings | None = None) -> bool:
    cfg = settings or get_settings()
    try:
        p = int(port)
    except Exception:
        return False
    if not (1 <= p <= 65535):
        return False
    if cfg.allowed_local_ports and p not in cfg.allowed_local_ports:
        return True  # lista e informativa; nao restringe portas de destino
    return True


def require_write_authorization(
    settings: Settings | None,
    confirm: bool = False,
    authorization: str = "",
) -> tuple[bool, str]:
    """Verifica autorizacao explicita para operacoes de escrita/SET."""
    cfg = settings or get_settings()
    if cfg.read_only or not cfg.allow_set:
        return False, "Modo somente leitura ativo (read_only=true ou allow_set=false)"
    if not confirm:
        return False, "Confirmacao explicita (confirm=true) obrigatoria para escrita"
    if not str(authorization or "").strip():
        return False, "Campo authorization (justificativa/autorizacao) obrigatorio para escrita"
    return True, "Escrita autorizada"
