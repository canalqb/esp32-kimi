"""Configuracao central do Portal Engine.

Le configuracoes locais (leitura/secrets.local.txt e leitura/dados_faltantes.txt)
sem nunca imprimir ou persistir segredos em texto puro.
"""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

PACKAGE_DIR = Path(__file__).resolve().parent
ROOT_DIR = PACKAGE_DIR.parent


def _parse_key_values(path: Path) -> Dict[str, str]:
    out: Dict[str, str] = {}
    try:
        text = path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return out
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith(("#", ";", "[")):
            continue
        if "=" in line:
            key, value = line.split("=", 1)
        elif ":" in line:
            key, value = line.split(":", 1)
        else:
            continue
        key = key.strip().lower()
        value = value.strip().strip('"').strip("'")
        if key and value:
            out[key] = value
    return out


def parse_ini_like(path: Path) -> Dict[str, Dict[str, str]]:
    """Parser tolerante para arquivos INI-like (inclusive com chaves repetidas)."""
    sections: Dict[str, Dict[str, str]] = {}
    current = "_"
    try:
        text = path.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return sections
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith(("#", ";")):
            continue
        if line.startswith("[") and line.endswith("]"):
            current = line[1:-1].strip()
            sections.setdefault(current, {})
            continue
        if "=" in line:
            key, value = line.split("=", 1)
        elif ":" in line:
            key, value = line.split(":", 1)
        else:
            continue
        key = key.strip().lower()
        value = value.strip().strip('"').strip("'")
        if key and value:
            sections.setdefault(current, {})[key] = value
    return sections


def redact(value: Any, keep: int = 2) -> str:
    """Mascara um valor sensivel para logs/auditoria."""
    if value is None:
        return ""
    text = str(value)
    if not text:
        return ""
    if len(text) <= keep * 2:
        return "***"
    return f"{text[:keep]}***{text[-keep:]}"


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on", "sim"}


@dataclass
class Config:
    root_dir: Path = ROOT_DIR
    data_dir: Path = PACKAGE_DIR / "data"
    vault_dir: Path = PACKAGE_DIR / "vault"
    model_mode: str = "auto"
    model_provider: Optional[str] = None
    model_name: Optional[str] = None
    drive_folder: str = "CanalQb_PortalEngine"
    drive_scope: str = "https://www.googleapis.com/auth/drive.file"
    headless: bool = True
    max_pages: int = 25
    max_depth: int = 2
    request_timeout: int = 30
    ocr_enabled: bool = False
    _secrets_cache: Optional[Dict[str, Dict[str, str]]] = field(default=None, repr=False)
    _flat_cache: Optional[Dict[str, str]] = field(default=None, repr=False)

    @classmethod
    def from_env(
        cls,
        data_dir: Optional[str | Path] = None,
        vault_dir: Optional[str | Path] = None,
        model_mode: Optional[str] = None,
        root_dir: Optional[str | Path] = None,
    ) -> "Config":
        root = Path(root_dir) if root_dir else ROOT_DIR
        data = Path(data_dir) if data_dir else Path(os.environ.get("PORTAL_ENGINE_DATA_DIR") or (root / "portal_engine" / "data"))
        vault = Path(vault_dir) if vault_dir else Path(os.environ.get("PORTAL_ENGINE_VAULT_DIR") or (root / "portal_engine" / "vault"))
        mode = model_mode or os.environ.get("PORTAL_ENGINE_MODEL") or "auto"
        return cls(
            root_dir=root,
            data_dir=data,
            vault_dir=vault,
            model_mode=mode.strip().lower(),
            model_provider=(os.environ.get("PORTAL_ENGINE_PROVIDER") or "").strip() or None,
            model_name=(os.environ.get("PORTAL_ENGINE_MODEL_NAME") or "").strip() or None,
            drive_folder=os.environ.get("PORTAL_ENGINE_DRIVE_FOLDER") or "CanalQb_PortalEngine",
            drive_scope=os.environ.get("PORTAL_ENGINE_DRIVE_SCOPE") or "https://www.googleapis.com/auth/drive.file",
            headless=_env_bool("PORTAL_ENGINE_HEADLESS", True),
            max_pages=int(os.environ.get("PORTAL_ENGINE_MAX_PAGES") or 25),
            max_depth=int(os.environ.get("PORTAL_ENGINE_MAX_DEPTH") or 2),
            request_timeout=int(os.environ.get("PORTAL_ENGINE_TIMEOUT") or 30),
            ocr_enabled=_env_bool("PORTAL_ENGINE_OCR", False),
        )

    # -- caminhos ---------------------------------------------------------
    @property
    def db_path(self) -> Path:
        return self.data_dir / "portal_engine.sqlite3"

    @property
    def knowledge_dir(self) -> Path:
        return self.data_dir / "knowledge" / "CanalQb_PortalEngine"

    @property
    def portals_knowledge_dir(self) -> Path:
        return self.knowledge_dir / "portals"

    @property
    def global_knowledge_dir(self) -> Path:
        return self.knowledge_dir / "global_knowledge"

    @property
    def screenshots_dir(self) -> Path:
        return self.data_dir / "screenshots"

    @property
    def downloads_dir(self) -> Path:
        return self.data_dir / "downloads"

    @property
    def logs_dir(self) -> Path:
        return self.data_dir / "execution_logs"

    @property
    def streams_dir(self) -> Path:
        return self.data_dir / "streams"

    @property
    def secrets_file(self) -> Path:
        return self.root_dir / "leitura" / "secrets.local.txt"

    @property
    def flat_secrets_file(self) -> Path:
        return self.root_dir / "leitura" / "dados_faltantes.txt"

    @property
    def providers_file(self) -> Path:
        return self.root_dir / "config" / "providers.json"

    def ensure_dirs(self) -> None:
        for path in (
            self.data_dir,
            self.vault_dir,
            self.knowledge_dir,
            self.portals_knowledge_dir,
            self.global_knowledge_dir,
            self.screenshots_dir,
            self.downloads_dir,
            self.logs_dir,
            self.streams_dir,
        ):
            path.mkdir(parents=True, exist_ok=True)

    # -- segredos locais (somente leitura, nunca logados) -----------------
    def local_secrets(self) -> Dict[str, Dict[str, str]]:
        if self._secrets_cache is None:
            self._secrets_cache = parse_ini_like(self.secrets_file)
        return self._secrets_cache

    def flat_secrets(self) -> Dict[str, str]:
        if self._flat_cache is None:
            self._flat_cache = _parse_key_values(self.flat_secrets_file)
        return self._flat_cache

    def _find_section_value(self, section_hints: List[str], keys: List[str]) -> Optional[str]:
        sections = self.local_secrets()
        for section_name, values in sections.items():
            low = section_name.lower()
            if any(h in low for h in section_hints):
                for key in keys:
                    value = values.get(key)
                    if value:
                        return value
        flat = self.flat_secrets()
        for key in keys:
            value = flat.get(key)
            if value:
                return value
        return None

    def provider_key(self, provider_id: str) -> Optional[str]:
        env_map = {
            "nvidia_nim": "NVIDIA_API_KEY",
            "ollama_cloud": "OLLAMA_CLOUD_KEY",
            "gemini": "GEMINI_API_KEY",
            "openrouter": "OPENROUTER_API_KEY",
            "tokenrouter": "TOKENROUTER_API_KEY",
            "deepinfra": "DEEPINFRA_API_KEY",
            "deepseek": "DEEPSEEK_API_KEY",
            "kimi": "KIMI_API_KEY",
        }
        env_name = env_map.get(provider_id)
        if env_name and os.environ.get(env_name):
            return os.environ[env_name]
        section_map = {
            "nvidia_nim": (["nvidia"], ["api_nvidia", "api_key", "nvidia_api_key"]),
            "ollama_cloud": (["ollama cloud"], ["api_key", "ollama_cloud"]),
            "gemini": (["google ai studio", "gemini"], ["api_key", "google_api_key", "gemini_api_key"]),
            "openrouter": (["openrouter"], ["api_key", "openrouter"]),
            "tokenrouter": (["tokenrouter"], ["api_key", "tokenrouter"]),
            "deepinfra": (["deepinfra"], ["api_key", "deepinfra"]),
            "deepseek": (["deepseek"], ["api_key", "deepseek"]),
            "kimi": (["kimi"], ["api_key", "kimi"]),
        }
        hints = section_map.get(provider_id)
        if not hints:
            return None
        return self._find_section_value(hints[0], hints[1])

    def provider_base_url(self, provider_id: str) -> Optional[str]:
        section_map = {
            "nvidia_nim": ["nvidia"],
            "ollama_cloud": ["ollama cloud"],
            "gemini": ["google ai studio", "gemini"],
            "openrouter": ["openrouter"],
            "tokenrouter": ["tokenrouter"],
            "deepinfra": ["deepinfra"],
            "deepseek": ["deepseek"],
            "kimi": ["kimi"],
        }
        hints = section_map.get(provider_id)
        if hints:
            value = self._find_section_value(hints, ["base_url", "url"])
            if value:
                return value
        return None

    def providers(self) -> List[Dict[str, Any]]:
        """Lista provedores configurados (sem expor chaves)."""
        defaults = [
            {"id": "ollama_local", "name": "Ollama Local", "base_url": "http://localhost:11434/v1", "key_env": None, "default_model": "llama3.1"},
            {"id": "gemini", "name": "Google AI Studio (Gemini)", "base_url": "https://generativelanguage.googleapis.com/v1beta/openai", "key_env": "GEMINI_API_KEY", "default_model": "gemini-2.0-flash"},
            {"id": "openrouter", "name": "OpenRouter", "base_url": "https://openrouter.ai/api/v1", "key_env": "OPENROUTER_API_KEY", "default_model": "google/gemini-2.0-flash-001"},
            {"id": "tokenrouter", "name": "TokenRouter", "base_url": "https://api.tokenrouter.com/v1", "key_env": "TOKENROUTER_API_KEY", "default_model": "gpt-4o-mini"},
            {"id": "deepinfra", "name": "DeepInfra", "base_url": "https://api.deepinfra.com/v1/openai", "key_env": "DEEPINFRA_API_KEY", "default_model": "meta-llama/Meta-Llama-3.1-70B-Instruct"},
            {"id": "deepseek", "name": "DeepSeek", "base_url": "https://api.deepseek.com/v1", "key_env": "DEEPSEEK_API_KEY", "default_model": "deepseek-chat"},
            {"id": "nvidia_nim", "name": "NVIDIA NIM", "base_url": "https://integrate.api.nvidia.com/v1", "key_env": "NVIDIA_API_KEY", "default_model": "meta/llama-3.3-70b-instruct"},
            {"id": "ollama_cloud", "name": "Ollama Cloud", "base_url": "https://ollama.com/v1", "key_env": "OLLAMA_CLOUD_KEY", "default_model": "gpt-oss:120b"},
        ]
        by_id = {p["id"]: dict(p) for p in defaults}
        try:
            data = json.loads(self.providers_file.read_text(encoding="utf-8"))
            for item in data.get("providers", []):
                pid = item.get("id")
                if not pid:
                    continue
                base = by_id.get(pid, {"id": pid, "name": item.get("name", pid), "default_model": "gpt-4o-mini"})
                base["name"] = item.get("name", base.get("name", pid))
                base["base_url"] = item.get("base_url", base.get("base_url"))
                base["key_env"] = item.get("key_env", base.get("key_env"))
                by_id[pid] = base
        except (OSError, ValueError):
            pass
        ordered = [by_id.pop(pid) for pid in ("ollama_local", "gemini", "openrouter", "tokenrouter", "deepinfra", "deepseek", "nvidia_nim", "ollama_cloud") if pid in by_id]
        ordered.extend(by_id.values())
        out: List[Dict[str, Any]] = []
        for provider in ordered:
            pid = provider["id"]
            base_url = self.provider_base_url(pid) or provider.get("base_url")
            key = self.provider_key(pid)
            out.append({
                "id": pid,
                "name": provider.get("name", pid),
                "base_url": base_url,
                "default_model": provider.get("default_model", "gpt-4o-mini"),
                "has_key": bool(key) or pid == "ollama_local",
                "local": pid == "ollama_local",
            })
        return out

    def google_oauth_client(self) -> Dict[str, Any]:
        """Descobre client OAuth do Google (Drive) sem expor o secret."""
        client_id = os.environ.get("GOOGLE_CLIENT_ID") or ""
        client_secret = os.environ.get("GOOGLE_CLIENT_SECRET") or ""
        account = ""
        sections = self.local_secrets()
        for section_name, values in sections.items():
            low = section_name.lower()
            if "google oauth" in low or "drive" in low:
                client_id = client_id or values.get("client_id", "")
                client_secret = client_secret or values.get("client_secret", "")
                account = account or values.get("conta_google", "")
        if client_id and client_secret:
            return {"client_id": client_id, "client_secret": client_secret, "account_email": account, "source": "config"}
        leitura = self.root_dir / "leitura"
        if leitura.is_dir():
            for path in sorted(leitura.glob("client_secret*.json")):
                try:
                    data = json.loads(path.read_text(encoding="utf-8"))
                except (OSError, ValueError):
                    continue
                block = data.get("installed") or data.get("web") or {}
                cid = block.get("client_id") or ""
                csec = block.get("client_secret") or ""
                if cid and csec:
                    return {"client_id": cid, "client_secret": csec, "account_email": account, "source": "client_secret_json"}
        return {"client_id": client_id, "client_secret": client_secret, "account_email": account, "source": ""}

    def public_summary(self) -> Dict[str, Any]:
        oauth = self.google_oauth_client()
        return {
            "data_dir": str(self.data_dir),
            "vault_dir": str(self.vault_dir),
            "db_path": str(self.db_path),
            "knowledge_dir": str(self.knowledge_dir),
            "model_mode": self.model_mode,
            "providers": self.providers(),
            "drive_folder": self.drive_folder,
            "drive_scope": self.drive_scope,
            "google_oauth_configured": bool(oauth.get("client_id") and oauth.get("client_secret")),
            "google_oauth_account": oauth.get("account_email") or "",
            "headless": self.headless,
        }
