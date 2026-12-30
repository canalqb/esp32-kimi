"""Planejador de tarefas compostas com dependencias e controle de permissao."""

from __future__ import annotations

from typing import Any

from ..capability_registry.registry import CapabilityRegistry

PIPELINE_ORDER = [
    "web_research",
    "consult_portals",
    "manage_tickets",
    "audit_equipment",
    "data_and_files",
    "use_mcp",
    "dev_projects",
    "create_content",
    "transcribe_audio",
    "speak_tts",
    "send_whatsapp",
    "orchestrate_continue",
]


class TaskPlanner:
    """Divide solicitacoes compostas em etapas ordenadas com dependencias."""

    def __init__(self, registry: CapabilityRegistry) -> None:
        self.registry = registry

    def build_plan(self, interpretation: dict[str, Any]) -> dict[str, Any]:
        matched = [m for m in (interpretation.get("matched_capabilities") or []) if m["score"] >= 65]
        matched.sort(
            key=lambda m: PIPELINE_ORDER.index(m["capability_id"])
            if m["capability_id"] in PIPELINE_ORDER
            else 999
        )

        steps: list[dict[str, Any]] = []
        seen: set[str] = set()
        for item in matched:
            cid = item["capability_id"]
            if cid in seen:
                continue
            seen.add(cid)
            cap = self.registry.get(cid)
            if not cap:
                continue
            step_id = len(steps) + 1
            steps.append(
                {
                    "id": step_id,
                    "action": cap.intents[0] if cap.intents else cid,
                    "capability_id": cid,
                    "agent": cap.agent,
                    "tools": cap.tools,
                    "description": cap.description,
                    "depends_on": [step_id - 1] if step_id > 1 else [],
                    "requires_permission": cap.permissions in ("external_action", "configure"),
                }
            )

        task_name = "_".join(s["capability_id"] for s in steps) if steps else "clarify"
        return {
            "task": task_name,
            "is_composite": len(steps) > 1,
            "steps": steps,
            "execution": {
                "dependency_aware": True,
                "validate_each_step": True,
                "retry_on_failure": True,
                "require_permission_for_external_actions": True,
            },
        }
