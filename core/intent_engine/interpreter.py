"""Universal Intent Understanding Engine (UIUE) — interpretacao semantica, contexto e confianca."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from typing import Any

from ..capability_registry.registry import Capability, CapabilityRegistry


def normalize_text(text: str) -> str:
    s = unicodedata.normalize("NFD", str(text or "").lower())
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = re.sub(r"[{}[\]()]", " ", s)
    s = re.sub(r"[^\w\s./:@-]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def _levenshtein(a: str, b: str) -> int:
    if a == b:
        return 0
    m, n = len(a), len(b)
    prev = list(range(n + 1))
    for i in range(1, m + 1):
        curr = [i]
        for j in range(1, n + 1):
            cost = 0 if a[i - 1] == b[j - 1] else 1
            curr.append(min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost))
        prev = curr
    return prev[n]


def token_similarity(a: str, b: str) -> float:
    if not a or not b:
        return 0.0
    if a == b:
        return 1.0
    if len(a) >= 4 and len(b) >= 4 and (a.startswith(b[:4]) or b.startswith(a[:4])):
        return 0.78
    if abs(len(a) - len(b)) <= 2 and min(len(a), len(b)) >= 4:
        d = _levenshtein(a, b)
        if d == 1:
            return 0.88
        if d == 2 and max(len(a), len(b)) >= 6:
            return 0.70
    return 0.0


@dataclass
class ContextMemory:
    last_intent: str = ""
    last_capability: str = ""
    last_agent: str = ""
    last_tools: list[str] = field(default_factory=list)
    last_files: list[str] = field(default_factory=list)
    last_topic: str = ""
    last_recipient: str = ""
    last_error: str = ""


class UniversalIntentInterpreter:
    """Interpreta intencoes, extrai parametros, resolve contexto e atribui confianca."""

    def __init__(self, registry: CapabilityRegistry) -> None:
        self.registry = registry

    @staticmethod
    def extract_parameters(raw: str) -> dict[str, Any]:
        params: dict[str, Any] = {}
        m_url = re.search(r"https?://[^\s)]+", raw, re.I)
        if m_url:
            params["url"] = m_url.group(0)
        m_ser = re.search(r"\b(99[A-Z0-9]{10}|Y[A-Z0-9]{8}|7020[A-Z0-9]{9}|4620[A-Z0-9]{9}|X[XZ][A-Z0-9]{12})\b", raw, re.I)
        if m_ser:
            params["serial"] = m_ser.group(1).upper()
        m_part = re.search(r"\bP\d{7}-\d{3}\b", raw, re.I)
        if m_part:
            params["part_code"] = m_part.group(0).upper()
        m_fmt = re.search(r"\b(pdf|docx|xlsx|csv|html|markdown|md|mp3|ogg)\b", raw, re.I)
        if m_fmt:
            params["format"] = m_fmt.group(1).lower()
        return params

    def _score_capability(self, norm: str, tokens: list[str], cap: Capability) -> tuple[int, list[str]]:
        best = 0
        matched: list[str] = []
        for syn_raw in cap.synonyms:
            syn = normalize_text(syn_raw)
            if not syn:
                continue
            if syn in norm:
                sc = min(98, 76 + len(syn.split()) * 7)
                if sc > best:
                    best = sc
                matched.append(syn_raw)
                continue
            syn_toks = [t for t in syn.split() if len(t) >= 3]
            if not syn_toks:
                continue
            hits = 0.0
            for st in syn_toks:
                sim = max((token_similarity(it, st) for it in tokens), default=0.0)
                if sim >= 0.70:
                    hits += sim
            ratio = hits / len(syn_toks)
            if ratio >= 0.68:
                sc = int(round(ratio * 88))
                if sc > best:
                    best = sc
                if sc >= 62:
                    matched.append(syn_raw)
        return min(100, best), list(dict.fromkeys(matched))[:4]

    def interpret(self, raw_input: str, *, context: ContextMemory | None = None) -> dict[str, Any]:
        norm = normalize_text(raw_input)
        tokens = [t for t in norm.split() if len(t) >= 2]
        params = self.extract_parameters(raw_input)
        ctx = context or ContextMemory()
        notes: list[str] = []

        scored: list[tuple[Capability, int, list[str]]] = []
        for cap in self.registry.list_all(only_enabled=True):
            sc, m = self._score_capability(norm, tokens, cap)
            if sc >= 45:
                scored.append((cap, sc, m))

        # Desambiguacao fina (Secao 6)
        has_transcribe = bool(re.search(r"\b(transcrev|texto do audio)\b", norm))
        if has_transcribe:
            scored = [(c, min(s, 40) if c.capability_id == "speak_tts" else s, m) for c, s, m in scored]

        if params.get("serial") or params.get("part_code"):
            tk = self.registry.get("manage_tickets")
            if tk:
                scored = [(c, s, m) for c, s, m in scored if c.capability_id != "manage_tickets"]
                scored.append((tk, 95, ["serial/part_code"]))

        # Resolucao contextual (Secao 4)
        resolved_ctx = False
        refers_prev = bool(
            re.search(
                r"\b(isso|aquilo|anterior|novamente|de novo|refaca|continue|repita|para ele|para ela|esse texto|esse conteudo|funcionou|diferente)\b",
                norm,
            )
        )
        if refers_prev and ctx.last_capability:
            resolved_ctx = True
            if ctx.last_topic and "topic" not in params:
                params["topic"] = ctx.last_topic
            if ctx.last_recipient and "recipient" not in params and re.search(r"\b(para ele|para ela|envie|mande)\b", norm):
                params["recipient"] = ctx.last_recipient
            if not scored:
                prev_cap = self.registry.get(ctx.last_capability)
                if prev_cap:
                    scored.append((prev_cap, 84, ["context:last_capability"]))
                    notes.append(f"Resolvido pelo contexto anterior: {prev_cap.capability_id}")

        # Intent Recovery via MCPs conectados (Secao 9)
        if (not scored or max(s for _, s, _ in scored) < 60) and self.registry.list_mcp_tools():
            for tool in self.registry.list_mcp_tools():
                hay = normalize_text(f"{tool['server_id']} {tool['name']} {tool.get('description','')}")
                overlap = [t for t in tokens if len(t) >= 4 and t in hay]
                if overlap:
                    if not tool.get("connected", True):
                        notes.append(f"MCP '{tool['server_id']}' compativel, mas desconectado.")
                        continue
                    mcp_cap = self.registry.get("use_mcp")
                    if mcp_cap:
                        scored.append((mcp_cap, min(92, 72 + len(overlap) * 10), [f"mcp:{tool['server_id']}/{tool['name']}"]))
                        params["recovered_mcp_tool"] = f"{tool['server_id']}/{tool['name']}"
                        notes.append(f"Intent Recovery encontrou ferramenta MCP: {tool['server_id']}/{tool['name']}")
                        break

        scored.sort(key=lambda x: x[1], reverse=True)

        primary = scored[0] if scored else None
        confidence = primary[1] if primary else 0
        if confidence >= 90:
            action = "execute"
        elif confidence >= 70:
            action = "verify_context"
        elif confidence >= 40:
            action = "clarify_ambiguous"
        else:
            action = "ask_clarification"

        return {
            "raw_input": raw_input,
            "normalized_input": norm,
            "primary_intent": primary[0].intents[0] if primary else "unknown",
            "primary_capability": primary[0].capability_id if primary else None,
            "agent": primary[0].agent if primary else "coordinator",
            "objective": primary[0].name if primary else "Esclarecimento necessario",
            "confidence": confidence,
            "confidence_action": action,
            "parameters": params,
            "resolved_from_context": resolved_ctx,
            "matched_capabilities": [
                {"capability_id": c.capability_id, "score": s, "matched_terms": m, "permissions": c.permissions}
                for c, s, m in scored[:5]
            ],
            "notes": notes,
        }
