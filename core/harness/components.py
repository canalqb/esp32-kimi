"""Os 8 componentes modulares editaveis do Harness2 (google-research/harness2)."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class HarnessSpec:
    """Representa os 8 componentes editaveis ao redor de um modelo de linguagem fixo."""

    name: str = "base"
    system_prompt: str = "Responda de forma objetiva, verificada e orientada a execucao."
    guardrails: list[str] = field(
        default_factory=lambda: [
            "Nunca invente dados, status, OIDs ou execucoes externas.",
            "Exija autorizacao explicita antes de acoes externas ou alteracoes de configuracao.",
            "Sempre valide o retorno real das ferramentas antes de concluir.",
        ]
    )
    memory: list[str] = field(default_factory=list)
    tool_guidance: list[str] = field(default_factory=list)
    skills: list[str] = field(default_factory=list)
    scripts: list[str] = field(default_factory=list)
    subagents: list[str] = field(default_factory=list)
    plugins: list[str] = field(default_factory=list)

    def clone(self, new_name: str = "") -> "HarnessSpec":
        return HarnessSpec(
            name=new_name or self.name,
            system_prompt=self.system_prompt,
            guardrails=list(self.guardrails),
            memory=list(self.memory),
            tool_guidance=list(self.tool_guidance),
            skills=list(self.skills),
            scripts=list(self.scripts),
            subagents=list(self.subagents),
            plugins=list(self.plugins),
        )

    def render_compact_prompt(self, *, max_chars: int = 2400) -> str:
        """Renderiza apenas os componentes preenchidos para evitar bloat de contexto."""
        blocks = [f"[Harness: {self.name}]", self.system_prompt]
        for title, items in (
            ("Guardrails", self.guardrails),
            ("Tool Guidance", self.tool_guidance),
            ("Skills", self.skills),
            ("Memory", self.memory),
            ("Subagents", self.subagents),
            ("Plugins", self.plugins),
        ):
            if items:
                blocks.append(f"{title}: " + " | ".join(items[:6]))
        return "\n".join(blocks)[:max_chars]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


# Editores de Dominio (Domain Editors) alinhados as capacidades do CanalQb
DOMAIN_EDITORS: dict[str, dict[str, list[str]]] = {
    "tickets_support": {
        "skills": ["validar_serie_impressora", "relatorio_analitico_operacional"],
        "tool_guidance": [
            "Cruzar ticket_monitors + Google Drive + portal antes de responder.",
            "Para perguntas quantitativas, entregar resumo executivo, tendencia mensal, geografia e tempo de solucao.",
        ],
    },
    "network_hardware": {
        "skills": ["auditoria_defensiva_rede", "snmp_mib_oid", "bluetooth_gatt_spp"],
        "tool_guidance": [
            "Executar descoberta somente leitura por padrao; nunca fabricar OIDs de fabricantes.",
            "Exigir fluxo de 11 etapas + rollback antes de qualquer escrita em Bluetooth/SNMP.",
        ],
    },
    "internet_research": {
        "skills": ["busca_web_sem_chave_ssrf_safe", "extracao_fontes_reais"],
        "tool_guidance": ["Usar busca web ao vivo (SearXNG/DuckDuckGo) e citar apenas dados verificados."],
    },
    "mcp_integrations": {
        "skills": ["intent_recovery_mcp", "oauth_seguro_https"],
        "tool_guidance": ["Usar apenas ferramentas MCP habilitadas; respeitar aprovacao obrigatoria."],
    },
    "development": {
        "skills": ["plan_test_implement_verify", "diff_minimo_seguro"],
        "tool_guidance": ["Executar testes unitarios e security-check antes de declarar concluido."],
    },
    "communication": {
        "skills": ["execucao_direta_sem_narracao", "voz_contextual_18_perfis"],
        "tool_guidance": ["Entregar o resultado diretamente sem anunciar previamente o que vai fazer."],
    },
}

# Editores Invariantes (Invariant Editors) aplicaveis a qualquer dominio
INVARIANT_GUARDRAILS: list[str] = [
    "Verificar pre-condicoes e parametros obrigatorios antes de chamar ferramentas.",
    "Em caso de falha de ferramenta, acionar fallback documentado e preservar resultados ja obtidos.",
]
