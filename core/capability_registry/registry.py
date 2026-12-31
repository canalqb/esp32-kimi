"""Catalogo universal e dinamico de capacidades (10 categorias obrigatorias)."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass
class Capability:
    capability_id: str
    name: str
    category: str
    description: str
    intents: list[str]
    synonyms: list[str]
    examples: list[str]
    parameters: list[str]
    agent: str
    tools: list[str]
    mcp: str = ""
    provider: str = ""
    permissions: str = "execute"  # read | execute | external_action | configure
    preconditions: list[str] = field(default_factory=list)
    validation: str = ""
    fallback: str = ""
    enabled: bool = True

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


DEFAULT_CAPABILITIES: list[Capability] = [
    Capability(
        capability_id="create_content",
        name="Producao de Conteudo e Documentos",
        category="content",
        description="Cria posts, artigos, documentos, PDFs, HTML, Markdown e relatorios.",
        intents=["create_post", "create_article", "generate_pdf", "generate_report"],
        synonyms=[
            "crie um post", "criar post", "faca um post", "escreva um artigo", "produza um artigo",
            "monte uma postagem", "crie uma publicacao", "conteudo para o blog", "relatorio em pdf",
            "gerar pdf", "gerar documento", "crie relatorio", "escreva um post", "fazer post",
        ],
        examples=["Crie um post sobre ESP32", "Monte uma postagem para o blog", "Gere um relatorio em PDF"],
        parameters=["topic", "format", "audience"],
        agent="content_agent",
        tools=["doc-job", "ai-router"],
        permissions="execute",
        validation="Validar conteudo gerado e integridade do arquivo",
        fallback="Entregar resposta estruturada em Markdown",
    ),
    Capability(
        capability_id="speak_tts",
        name="Falar / Gerar Audio (TTS)",
        category="voice_audio",
        description="Converte texto em fala ou gera arquivo de audio via Inteligencia Vocal.",
        intents=["speak_text", "read_aloud", "generate_audio"],
        synonyms=[
            "fale isso", "fale comigo", "fale esse texto", "leia esse texto", "leia para mim",
            "narre", "gere um audio", "gerar audio", "transforme em voz", "transforme em audio",
            "jogue isso em audio", "converta em audio", "audio disso",
        ],
        examples=["Fale isso para mim", "Leia esse texto", "Gere um audio"],
        parameters=["text", "voice_profile", "format"],
        agent="communication_agent",
        tools=["tts", "voice-config"],
        provider="gemini_tts",
        permissions="execute",
        validation="Verificar arquivo de audio gerado > 0 bytes",
        fallback="Alternar para TTS local (Kokoro/Piper/SAPI5)",
    ),
    Capability(
        capability_id="transcribe_audio",
        name="Transcrever Audio (STT)",
        category="voice_audio",
        description="Converte fala ou arquivo de audio em texto.",
        intents=["transcribe_audio", "speech_to_text"],
        synonyms=["transcreva esse audio", "transcrever audio", "texto do audio", "o que diz nesse audio"],
        examples=["Transcreva esse audio"],
        parameters=["audio_ref"],
        agent="communication_agent",
        tools=["stt", "whatsapp-webhook"],
        permissions="read",
        validation="Confirmar texto transcrito nao vazio",
        fallback="Informar falha e solicitar reenvio",
    ),
    Capability(
        capability_id="send_whatsapp",
        name="Enviar Mensagem, Audio ou Documento no WhatsApp",
        category="communication",
        description="Envia texto, audio ou arquivo pelo WhatsApp Business Cloud API.",
        intents=["send_whatsapp", "send_audio_whatsapp", "send_document_whatsapp"],
        synonyms=[
            "mande um audio pelo whatsapp", "envie pelo whatsapp", "encaminhe pelo whatsapp",
            "mande pelo whatsapp", "envie esse audio", "mandar no zap", "enviar para ele",
            "envie para ele", "enviar no whatsapp",
        ],
        examples=["Mande um audio pelo WhatsApp", "Envie o relatorio pelo WhatsApp"],
        parameters=["recipient", "content_or_media"],
        agent="communication_agent",
        tools=["whatsapp-webhook", "whatsapp-config"],
        permissions="external_action",
        preconditions=["destinatario autorizado"],
        validation="Confirmar message_id da WhatsApp Cloud API",
        fallback="Disponibilizar arquivo no canal atual e reportar erro",
    ),
    Capability(
        capability_id="web_research",
        name="Pesquisa na Internet e Acesso a Sites",
        category="internet_research",
        description="Pesquisa informacoes na internet ou acessa uma URL.",
        intents=["web_search", "fetch_url"],
        synonyms=[
            "entre na internet", "pesquise na internet", "pesquisar na web", "procure online",
            "acesse esse site", "entre nesse site", "consulte online", "buscar na web",
        ],
        examples=["Entre na internet e pesquise", "Procure online sobre MQTT"],
        parameters=["query", "url"],
        agent="research_agent",
        tools=["web_search", "fetch_url"],
        permissions="read",
        validation="Validar fontes retornadas",
        fallback="Informar indisponibilidade da fonte",
    ),
    Capability(
        capability_id="consult_portals",
        name="Consulta de Portais Corporativos",
        category="internet_research",
        description="Consulta, verifica e extrai dados de portais cadastrados (Portal de Chamados, Webmail Corporativo, Nextcloud).",
        intents=["consult_portal", "list_portals", "extract_portal_data"],
        synonyms=[
            "verifique as informacoes nos portais", "consultar portais", "consulte esse portal",
            "acesse o portal", "extraia dados do portal", "investigue no portal", "pesquise nos portais",
        ],
        examples=["Verifique as informacoes nos portais", "Consulte esse portal"],
        parameters=["portal_name", "query"],
        agent="research_agent",
        tools=["portal-credentials", "portal-engine"],
        permissions="read",
        validation="Confirmar HTTP 200 e dados reais",
        fallback="Registrar log de erro de portal",
    ),
    Capability(
        capability_id="use_mcp",
        name="Descoberta e Execucao de Ferramentas MCP",
        category="mcp_integrations",
        description="Localiza, abre, conecta, inicializa e executa servidores e ferramentas MCP.",
        intents=["discover_mcp", "connect_mcp", "run_mcp_tool"],
        synonyms=[
            "conecte-se ao mcp", "abrir mcp", "abra o mcp", "procure uma ferramenta mcp",
            "localize mcp", "inicialize mcp", "execute essa ferramenta", "notebooklm", "base44",
        ],
        examples=["Conecte-se ao MCP disponivel", "Abra o MCP", "Execute essa ferramenta"],
        parameters=["server_name", "tool_name", "arguments"],
        agent="integrations_agent",
        tools=["mcp"],
        mcp="dynamic",
        permissions="execute",
        validation="Confirmar retorno real da ferramenta MCP",
        fallback="Listar MCPs ativos ou informar desconexao",
    ),
    Capability(
        capability_id="manage_tickets",
        name="Chamados e Suporte Tecnico",
        category="tickets_support",
        description="Consulta, lista, abre, atualiza e gera relatorios analiticos de chamados.",
        intents=["list_tickets", "check_ticket", "open_ticket", "update_ticket"],
        synonyms=[
            "veja se existem chamados novos", "consultar chamados", "verifique meus chamados",
            "liste os chamados", "atualize o chamado", "responda o chamado", "chamados que chegaram hoje",
            "quantos chamados", "abrir chamado", "meus chamados",
        ],
        examples=["Veja se existem chamados novos", "Consulte os chamados que chegaram hoje"],
        parameters=["serial", "part_code", "unit_code", "ticket_id"],
        agent="support_agent",
        tools=["list_tickets", "ticket_monitor", "drive-sessions"],
        permissions="read",
        validation="Cruzar dados reais sem inventar status",
        fallback="Informar ausencia de dados no periodo",
    ),
    Capability(
        capability_id="audit_equipment",
        name="Descoberta e Auditoria de Equipamentos e Redes",
        category="network_hardware",
        description="Descobre, examina, audita e identifica equipamentos via LAN, Wi-Fi, Bluetooth, USB, Serial e SNMP.",
        intents=["network_discovery", "bluetooth_discovery", "snmp_audit"],
        synonyms=[
            "descubra quais equipamentos estao na rede", "analisar equipamento", "examine o equipamento",
            "audite a rede", "identifique os dispositivos", "descubra dispositivos", "dispositivos bluetooth",
            "auditoria snmp", "equipamentos na rede",
        ],
        examples=["Descubra quais equipamentos estao na rede", "Audite os dispositivos Bluetooth"],
        parameters=["target", "interface", "protocol"],
        agent="audit_agent",
        tools=["central_equipamentos", "bluetooth", "snmp_wifi_ble"],
        permissions="read",
        validation="Validar coleta real sem fabricar OIDs",
        fallback="Indicar uso do agente local",
    ),
    Capability(
        capability_id="dev_projects",
        name="Desenvolvimento e Manutencao de Codigo",
        category="development",
        description="Cria, programa, implementa, testa, corrige e documenta projetos e codigos.",
        intents=["implement_code", "fix_bug", "test_code", "document_code"],
        synonyms=[
            "crie o codigo", "programe", "implemente", "corrija o erro", "corrija o bug",
            "editar codigo", "testar projeto", "documentar codigo",
        ],
        examples=["Implemente essa funcao", "Corrija o bug no script"],
        parameters=["project_name", "file_path", "change_request"],
        agent="dev_agent",
        tools=["drive-sessions", "projIde"],
        permissions="execute",
        validation="Executar testes unitarios e verificar sintaxe",
        fallback="Apresentar diff para revisao",
    ),
    Capability(
        capability_id="data_and_files",
        name="Dados, Arquivos e Biblioteca",
        category="data_files",
        description="Consulta bases, pesquisa arquivos, importa, exporta e organiza informacoes.",
        intents=["search_files", "read_file", "export_data"],
        synonyms=["pesquise arquivos", "leia o arquivo", "arquivo anterior", "abrir biblioteca", "exportar csv"],
        examples=["Leia o arquivo anterior", "Pesquise na biblioteca"],
        parameters=["file_name", "query"],
        agent="data_agent",
        tools=["drive-sessions", "knowledge-agent"],
        permissions="read",
        validation="Confirmar leitura real do arquivo",
        fallback="Solicitar envio do arquivo",
    ),
    Capability(
        capability_id="orchestrate_continue",
        name="Continuidade e Orquestracao",
        category="orchestration",
        description="Repete, continua, altera, melhora, refaz ou valida a execucao anterior.",
        intents=["continue_task", "repeat_task", "modify_task", "verify_task"],
        synonyms=[
            "repita", "continue", "altere isso", "melhore isso", "refaca", "faca novamente",
            "consulte novamente", "faca diferente", "verifique se funcionou", "agora faca um video",
        ],
        examples=["Consulte novamente", "Verifique se funcionou", "Refaca diferente"],
        parameters=["reference"],
        agent="coordinator",
        tools=["ai-router"],
        permissions="execute",
        validation="Validar retomada sem duplicar acoes externas",
        fallback="Perguntar qual acao retomar",
    ),
]


class CapabilityRegistry:
    """Registro central e dinamico de capacidades, ferramentas, MCPs e provedores."""

    def __init__(self) -> None:
        self._caps: dict[str, Capability] = {c.capability_id: c for c in DEFAULT_CAPABILITIES}
        self._mcp_tools: list[dict[str, Any]] = []
        self._tool_availability: dict[str, bool] = {}

    def register(self, cap: Capability) -> None:
        self._caps[cap.capability_id] = cap

    def get(self, capability_id: str) -> Capability | None:
        return self._caps.get(capability_id)

    def list_all(self, *, only_enabled: bool = False) -> list[Capability]:
        vals = list(self._caps.values())
        return [c for c in vals if c.enabled] if only_enabled else vals

    def register_mcp_tool(self, server_id: str, tool_name: str, description: str, *, connected: bool = True) -> None:
        self._mcp_tools.append(
            {"server_id": server_id, "name": tool_name, "description": description, "connected": connected}
        )

    def list_mcp_tools(self) -> list[dict[str, Any]]:
        return list(self._mcp_tools)

    def set_tool_available(self, tool_name: str, available: bool) -> None:
        self._tool_availability[tool_name] = available

    def is_tool_available(self, tool_name: str) -> bool:
        return self._tool_availability.get(tool_name, True)

    def add_synonym(self, capability_id: str, expression: str) -> bool:
        cap = self._caps.get(capability_id)
        if not cap:
            return False
        expr = expression.strip()
        if expr and expr not in cap.synonyms:
            cap.synonyms.append(expr)
            return True
        return False
