"""Executor com retry, fallback, validacao de retorno e controle de permissoes."""

from __future__ import annotations

from typing import Any, Callable

from ..capability_registry.registry import CapabilityRegistry


class ExecutionEngine:
    """Executa planos do TaskPlanner com validacao, retry e bloqueio de acoes nao autorizadas."""

    def __init__(self, registry: CapabilityRegistry, *, max_retries: int = 2) -> None:
        self.registry = registry
        self.max_retries = max_retries
        self._handlers: dict[str, Callable[[dict[str, Any]], dict[str, Any]]] = {}
        self._executed_external_keys: set[str] = set()

    def register_handler(self, capability_id: str, fn: Callable[[dict[str, Any]], dict[str, Any]]) -> None:
        self._handlers[capability_id] = fn

    def execute_plan(
        self,
        plan: dict[str, Any],
        *,
        parameters: dict[str, Any] | None = None,
        authorized_external: bool = False,
        idempotency_key: str = "",
    ) -> dict[str, Any]:
        params = dict(parameters or {})
        results: list[dict[str, Any]] = []
        completed_ids: set[int] = set()

        for step in plan.get("steps") or []:
            cid = step["capability_id"]
            if step.get("requires_permission") and not authorized_external:
                results.append(
                    {
                        "step_id": step["id"],
                        "capability_id": cid,
                        "status": "permission_required",
                        "error": f"Autorizacao explicita necessaria antes de executar acao externa '{cid}'.",
                    }
                )
                return {"ok": False, "status": "permission_required", "results": results}

            if step.get("requires_permission") and idempotency_key:
                ext_key = f"{idempotency_key}:{cid}"
                if ext_key in self._executed_external_keys:
                    results.append({"step_id": step["id"], "capability_id": cid, "status": "skipped_duplicate"})
                    continue

            # Verificar disponibilidade das ferramentas
            tools = step.get("tools") or []
            if tools and not any(self.registry.is_tool_available(t) for t in tools):
                results.append(
                    {
                        "step_id": step["id"],
                        "capability_id": cid,
                        "status": "unavailable",
                        "error": f"Nenhuma ferramenta disponivel para '{cid}' ({', '.join(tools)}).",
                    }
                )
                return {"ok": False, "status": "tool_unavailable", "results": results}

            handler = self._handlers.get(cid)
            if handler is None:
                results.append(
                    {
                        "step_id": step["id"],
                        "capability_id": cid,
                        "status": "no_handler",
                        "error": f"Integracao nao conectada para '{cid}' (nenhum resultado simulado).",
                    }
                )
                return {"ok": False, "status": "no_handler", "results": results}

            last_err = ""
            ok_step = False
            for attempt in range(1, self.max_retries + 2):
                try:
                    out = handler({"step": step, "parameters": params, "previous": results})
                    if not isinstance(out, dict) or not out.get("ok"):
                        last_err = str((out or {}).get("error") or "resposta incompleta da ferramenta")
                        continue
                    results.append({"step_id": step["id"], "capability_id": cid, "status": "ok", "output": out, "attempts": attempt})
                    completed_ids.add(step["id"])
                    if step.get("requires_permission") and idempotency_key:
                        self._executed_external_keys.add(f"{idempotency_key}:{cid}")
                    ok_step = True
                    break
                except Exception as exc:
                    last_err = str(exc)

            if not ok_step:
                results.append({"step_id": step["id"], "capability_id": cid, "status": "failed", "error": last_err})
                return {"ok": False, "status": "failed", "results": results, "completed_steps": sorted(completed_ids)}

        return {"ok": True, "status": "completed", "results": results, "completed_steps": sorted(completed_ids)}
