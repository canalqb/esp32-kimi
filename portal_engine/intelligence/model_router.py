"""Roteador de modelos (local/cloud) compativel com OpenAI Chat Completions.

Ordem automatica: Ollama local (se respondendo) -> Gemini -> OpenRouter ->
TokenRouter -> DeepInfra -> DeepSeek -> NVIDIA NIM -> Ollama Cloud.
Em PORTAL_ENGINE_MODEL=heuristic nenhuma chamada externa e feita.
"""
from __future__ import annotations

import json
import os
import re
import threading
import time
from typing import Any, Dict, List, Optional

import requests

from ..config import Config

AUTO_ORDER = ["ollama_local", "gemini", "openrouter", "tokenrouter", "deepinfra", "deepseek", "nvidia_nim", "ollama_cloud"]


def extract_json(text: str) -> Optional[Any]:
    if not text:
        return None
    raw = text.strip()
    raw = re.sub(r"^```(?:json)?\s*", "", raw, flags=re.IGNORECASE)
    raw = re.sub(r"\s*```$", "", raw)
    try:
        return json.loads(raw)
    except ValueError:
        pass
    for opener, closer in (("{", "}"), ("[", "]")):
        start = raw.find(opener)
        end = raw.rfind(closer)
        if start >= 0 and end > start:
            try:
                return json.loads(raw[start:end + 1])
            except ValueError:
                continue
    return None


class ModelRouter:
    def __init__(self, config: Config):
        self.config = config
        self._providers_cache: Optional[List[Dict[str, Any]]] = None
        self._local_ok: Optional[bool] = None
        self._local_checked_at = 0.0
        self._lock = threading.Lock()
        self.last_used: str = ""
        self.last_error: str = ""

    @property
    def heuristic_only(self) -> bool:
        return (self.config.model_mode or "").strip().lower() in {"heuristic", "off", "none", "disabled"}

    def providers(self) -> List[Dict[str, Any]]:
        if self._providers_cache is None:
            self._providers_cache = self.config.providers()
        return [dict(p) for p in self._providers_cache]

    def _local_available(self) -> bool:
        now = time.time()
        if self._local_ok is not None and now - self._local_checked_at < 30:
            return self._local_ok
        base = "http://localhost:11434/v1"
        for p in self.providers():
            if p["id"] == "ollama_local" and p.get("base_url"):
                base = p["base_url"]
                break
        try:
            resp = requests.get(base.rstrip("/") + "/models", timeout=1.0)
            self._local_ok = resp.status_code < 500
        except Exception:
            self._local_ok = False
        self._local_checked_at = now
        return bool(self._local_ok)

    def _candidate_order(self) -> List[Dict[str, Any]]:
        providers = {p["id"]: p for p in self.providers()}
        explicit = (self.config.model_provider or "").strip().lower()
        if explicit:
            return [providers[explicit]] if explicit in providers else []
        order: List[Dict[str, Any]] = []
        for pid in AUTO_ORDER:
            if pid not in providers:
                continue
            p = providers[pid]
            if pid == "ollama_local":
                if self._local_available():
                    order.append(p)
                continue
            if p.get("has_key"):
                order.append(p)
        return order

    def _call_provider(self, provider: Dict[str, Any], messages: List[Dict[str, str]], max_tokens: int, json_mode: bool, timeout: int) -> Optional[Dict[str, Any]]:
        pid = provider["id"]
        base_url = (provider.get("base_url") or "").rstrip("/")
        if not base_url:
            return None
        key = None if pid == "ollama_local" else self.config.provider_key(pid)
        if pid != "ollama_local" and not key:
            return None
        model = self.config.model_name or provider.get("default_model") or "gpt-4o-mini"
        headers = {"Content-Type": "application/json"}
        if key:
            headers["Authorization"] = f"Bearer {key}"
        payload: Dict[str, Any] = {
            "model": model,
            "messages": messages,
            "temperature": 0.2,
            "max_tokens": max_tokens,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        url = base_url + "/chat/completions"
        for attempt in range(2):
            try:
                resp = requests.post(url, headers=headers, json=payload, timeout=timeout)
                if resp.status_code == 400 and json_mode and attempt == 0:
                    payload.pop("response_format", None)
                    continue
                if resp.status_code >= 400:
                    self.last_error = f"{pid}: HTTP {resp.status_code}"
                    return None
                data = resp.json()
                choices = data.get("choices") or []
                if not choices:
                    self.last_error = f"{pid}: resposta sem choices"
                    return None
                content = ((choices[0].get("message") or {}).get("content") or "").strip()
                if not content:
                    return None
                self.last_used = f"{pid}:{model}"
                return {"ok": True, "text": content, "provider": pid, "model": model, "usage": data.get("usage") or {}}
            except Exception as exc:
                self.last_error = f"{pid}: {type(exc).__name__}"
                return None
        return None

    def complete(
        self,
        messages: List[Dict[str, str]],
        *,
        max_tokens: int = 1400,
        json_mode: bool = True,
        timeout: int = 45,
    ) -> Optional[Dict[str, Any]]:
        if self.heuristic_only:
            return None
        with self._lock:
            for provider in self._candidate_order():
                result = self._call_provider(provider, messages, max_tokens, json_mode, timeout)
                if result:
                    return result
        return None

    def complete_json(
        self,
        system: str,
        user: str,
        *,
        max_tokens: int = 1400,
        timeout: int = 45,
    ) -> Optional[Dict[str, Any]]:
        result = self.complete(
            [{"role": "system", "content": system}, {"role": "user", "content": user}],
            max_tokens=max_tokens,
            json_mode=True,
            timeout=timeout,
        )
        if not result:
            return None
        parsed = extract_json(result.get("text", ""))
        if isinstance(parsed, dict):
            parsed["_meta"] = {"provider": result.get("provider"), "model": result.get("model")}
            return parsed
        return None

    def status(self) -> Dict[str, Any]:
        providers = self.providers()
        order = [] if self.heuristic_only else [p["id"] for p in self._candidate_order()]
        return {
            "mode": self.config.model_mode,
            "heuristic_only": self.heuristic_only,
            "order": order,
            "last_used": self.last_used,
            "last_error": self.last_error,
            "providers": [
                {"id": p["id"], "name": p["name"], "has_key": p["has_key"], "local": p["local"], "default_model": p.get("default_model")}
                for p in providers
            ],
        }
