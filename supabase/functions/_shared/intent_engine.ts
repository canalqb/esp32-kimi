// Universal Intent Understanding Engine (UIUE) — Camada compartilhada entre Chat Web (ai-router) e WhatsApp (whatsapp-webhook).
// Interpreta linguagem natural, sinonimos, erros ortograficos, contexto anterior e tarefas compostas
// sem exigir comandos literais entre chaves {} nem nomes tecnicos de ferramentas.

export interface CapabilityDef {
  capability_id: string;
  name: string;
  category:
    | 'content'
    | 'voice_audio'
    | 'internet_research'
    | 'mcp_integrations'
    | 'tickets_support'
    | 'network_hardware'
    | 'development'
    | 'data_files'
    | 'communication'
    | 'orchestration';
  description: string;
  intents: string[];
  synonyms: string[];
  examples: string[];
  parameters: string[];
  agent: string;
  tools: string[];
  mcp?: string;
  provider?: string;
  permissions: 'read' | 'execute' | 'external_action' | 'configure';
  preconditions: string[];
  validation: string;
  fallback: string;
  enabled: boolean;
}

export interface IntentContextMemory {
  last_intent?: string;
  last_capability?: string;
  last_agent?: string;
  last_tools?: string[];
  last_files?: string[];
  last_recipient?: string;
  last_topic?: string;
  last_error?: string;
}

export interface PlannedStep {
  id: number;
  action: string;
  capability_id: string;
  description: string;
  depends_on: number[];
  requires_permission: boolean;
}

export interface IntentInterpretation {
  raw_input: string;
  normalized_input: string;
  primary_intent: string;
  primary_capability: CapabilityDef | null;
  objective: string;
  confidence: number; // 0..100
  confidence_action: 'execute' | 'verify_context' | 'clarify_ambiguous' | 'ask_clarification';
  parameters: Record<string, any>;
  is_composite: boolean;
  resolved_from_context: boolean;
  steps: PlannedStep[];
  requires_external_permission: boolean;
  matched_capabilities: Array<{ capability_id: string; score: number; matched_terms: string[] }>;
  notes: string[];
}

export const CAPABILITY_CATALOG: CapabilityDef[] = [
  {
    capability_id: 'create_content',
    name: 'Producao de Conteudo e Documentos',
    category: 'content',
    description: 'Cria posts, artigos, relatorios, PDFs, HTML, Markdown e documentos estruturados.',
    intents: ['create_post', 'create_article', 'generate_pdf', 'generate_document', 'generate_report'],
    synonyms: [
      'crie um post', 'criar post', 'faca um post', 'fazer post', 'crie uma publicacao', 'monte uma postagem',
      'escreva um artigo', 'produza um artigo', 'conteudo para o blog', 'gerar pdf', 'criar relatorio',
      'relatorio em pdf', 'gerar documento', 'criar markdown', 'criar html', 'escrever texto', 'redigir',
    ],
    examples: ['Crie um post sobre ESP32', 'Gere um relatorio em PDF', 'Monte uma postagem para o blog'],
    parameters: ['topic', 'format', 'audience'],
    agent: 'content_agent',
    tools: ['doc-job', 'ai-router'],
    permissions: 'execute',
    preconditions: [],
    validation: 'Verificar conteudo gerado e integridade do arquivo quando exportado',
    fallback: 'Gerar resposta estruturada em Markdown direto na conversa',
    enabled: true,
  },
  {
    capability_id: 'speak_tts',
    name: 'Falar / Sintetizar Voz (TTS)',
    category: 'voice_audio',
    description: 'Converte texto em fala ou gera arquivo de audio usando Inteligencia Vocal.',
    intents: ['speak_text', 'read_aloud', 'generate_audio'],
    synonyms: [
      'fale isso', 'fale comigo', 'fale esse texto', 'leia esse texto', 'leia para mim', 'narre',
      'gere um audio', 'gerar audio', 'transforme em audio', 'transforme em voz', 'jogue isso em audio',
      'mande em voz', 'converta para audio', 'audio disso', 'sintetizar voz',
    ],
    examples: ['Fale isso para mim', 'Gere um audio desse resumo', 'Leia esse texto'],
    parameters: ['text', 'voice_profile', 'format'],
    agent: 'communication_agent',
    tools: ['tts', 'voice-config'],
    provider: 'gemini_tts_or_local_tts',
    permissions: 'execute',
    preconditions: ['texto disponivel na mensagem ou no contexto'],
    validation: 'Confirmar arquivo de audio gerado com tamanho > 0',
    fallback: 'Alternar provedor TTS (Gemini -> Kokoro/Piper -> SAPI5)',
    enabled: true,
  },
  {
    capability_id: 'transcribe_audio',
    name: 'Transcrever Audio (STT)',
    category: 'voice_audio',
    description: 'Converte audio ou mensagem de voz em texto.',
    intents: ['transcribe_audio', 'speech_to_text'],
    synonyms: ['transcreva esse audio', 'transcrever audio', 'o que diz nesse audio', 'texto do audio', 'ouvir audio'],
    examples: ['Transcreva esse audio'],
    parameters: ['audio_ref'],
    agent: 'communication_agent',
    tools: ['stt', 'whatsapp-webhook'],
    permissions: 'read',
    preconditions: ['audio anexado ou no contexto'],
    validation: 'Verificar texto transcrito nao vazio',
    fallback: 'Informar indisponibilidade de transcricao e solicitar reenvio',
    enabled: true,
  },
  {
    capability_id: 'send_whatsapp_audio',
    name: 'Enviar Audio ou Mensagem pelo WhatsApp',
    category: 'communication',
    description: 'Envia mensagem de texto, audio ou documento via WhatsApp Business Cloud API.',
    intents: ['send_whatsapp', 'send_audio_whatsapp', 'send_document_whatsapp'],
    synonyms: [
      'mande um audio pelo whatsapp', 'envie pelo whatsapp', 'encaminhe pelo whatsapp', 'mandar no zap',
      'enviar no whatsapp', 'envie esse audio', 'mande no whatsapp', 'enviar para ele', 'mandar mensagem',
    ],
    examples: ['Mande um audio pelo WhatsApp', 'Envie o PDF pelo WhatsApp'],
    parameters: ['recipient', 'content_or_media'],
    agent: 'communication_agent',
    tools: ['whatsapp-webhook', 'whatsapp-config'],
    permissions: 'external_action',
    preconditions: ['destinatario autorizado e conexao WhatsApp ativa'],
    validation: 'Confirmar message_id retornado pela WhatsApp Cloud API',
    fallback: 'Disponibilizar o arquivo/texto no canal atual e informar erro de envio',
    enabled: true,
  },
  {
    capability_id: 'web_research',
    name: 'Pesquisa na Internet e Acesso a URLs',
    category: 'internet_research',
    description: 'Pesquisa informacoes online na web ou acessa uma URL especifica.',
    intents: ['web_search', 'fetch_url'],
    synonyms: [
      'entre na internet', 'pesquise na internet', 'pesquisar na web', 'procure online', 'buscar na web',
      'acesse esse site', 'entre nesse site', 'abra o link', 'verifique na internet', 'google',
    ],
    examples: ['Entre na internet e pesquise sobre ESP32-S3', 'Acesse https://exemplo.com'],
    parameters: ['query', 'url'],
    agent: 'research_agent',
    tools: ['web_search', 'fetch_url'],
    permissions: 'read',
    preconditions: [],
    validation: 'Validar fontes retornadas e nao inventar conteudo inacessivel',
    fallback: 'Informar indisponibilidade da fonte externa',
    enabled: true,
  },
  {
    capability_id: 'consult_portals',
    name: 'Consulta e Automacao de Portais Corporativos',
    category: 'internet_research',
    description: 'Acessa portais cadastrados (Portal de Chamados, Webmail, Nextcloud, etc.) com sessao persistente.',
    intents: ['consult_portal', 'list_portals', 'extract_portal_data'],
    synonyms: [
      'verifique as informacoes nos portais', 'consultar portais', 'consulte esse portal', 'acesse o portal',
      'meus portais', 'portal de chamados', 'webmail', 'extraia dados do portal',
    ],
    examples: ['Verifique as informacoes nos portais', 'Consulte o portal corporativo'],
    parameters: ['portal_name', 'action'],
    agent: 'research_agent',
    tools: ['portal-credentials', 'portal-engine'],
    permissions: 'read',
    preconditions: ['portal cadastrado e credenciais validas'],
    validation: 'Confirmar HTTP 200 e dados reais extraidos sem alucinacao',
    fallback: 'Registrar erro no log de portais e solicitar OTP/reCAPTCHA se exigido',
    enabled: true,
  },
  {
    capability_id: 'use_mcp',
    name: 'Descoberta e Execucao de Ferramentas MCP',
    category: 'mcp_integrations',
    description: 'Localiza, conecta, inicializa e executa servidores e ferramentas MCP (ex.: Base44, NotebookLM).',
    intents: ['discover_mcp', 'connect_mcp', 'run_mcp_tool'],
    synonyms: [
      'conecte-se ao mcp', 'abrir mcp', 'abra o mcp', 'procure uma ferramenta mcp', 'execute essa ferramenta',
      'listar mcps', 'usar mcp', 'notebooklm', 'base44', 'criar video no notebooklm',
    ],
    examples: ['Conecte-se ao MCP disponivel', 'Crie um video no NotebookLM'],
    parameters: ['server_name', 'tool_name', 'arguments'],
    agent: 'integrations_agent',
    tools: ['mcp'],
    mcp: 'dynamic',
    permissions: 'execute',
    preconditions: ['servidor MCP conectado e ferramenta habilitada'],
    validation: 'Conferir resposta real da ferramenta MCP',
    fallback: 'Listar MCPs disponiveis ou solicitar autorizacao OAuth do servidor',
    enabled: true,
  },
  {
    capability_id: 'manage_tickets',
    name: 'Chamados e Suporte Tecnico',
    category: 'tickets_support',
    description: 'Consulta, lista, abre, atualiza e gera relatorios analiticos de chamados (Zebra, Xerox, Lexmark).',
    intents: ['list_tickets', 'check_ticket', 'open_ticket', 'update_ticket', 'ticket_analytics'],
    synonyms: [
      'veja se existem chamados novos', 'consultar chamados', 'meus chamados', 'verifique meus chamados',
      'abrir chamado', 'status do chamado', 'quantos chamados', 'fale sobre o chamado', 'atualizar chamado',
      'impressora zebra', 'impressora xerox', 'impressora lexmark', 'chamados que chegaram hoje',
    ],
    examples: ['Veja se existem chamados novos', 'Quantos chamados temos da peca P1058930-052?'],
    parameters: ['serial', 'part_code', 'unit_code', 'ticket_id'],
    agent: 'support_agent',
    tools: ['ticket_monitor', 'drive-sessions', 'portal-credentials'],
    permissions: 'read',
    preconditions: ['Google Drive ou portal corporativo conectado'],
    validation: 'Cruzar dados reais de ticket_monitors + Drive + portal sem inventar status',
    fallback: 'Informar claramente se nao houver chamados localizados no periodo',
    enabled: true,
  },
  {
    capability_id: 'audit_equipment',
    name: 'Descoberta e Auditoria de Redes e Equipamentos',
    category: 'network_hardware',
    description: 'Descobre e audita dispositivos via LAN, Wi-Fi, Bluetooth/BLE, USB, Serial e SNMP/MIB.',
    intents: ['network_discovery', 'bluetooth_discovery', 'snmp_audit', 'inspect_device'],
    synonyms: [
      'descubra quais equipamentos estao na rede', 'analisar equipamento', 'auditar rede', 'escanear wifi',
      'dispositivos bluetooth', 'auditoria snmp', 'verificar portas', 'equipamentos conectados', 'dlna', 'upnp',
    ],
    examples: ['Descubra quais equipamentos estao na rede', 'Audite dispositivos Bluetooth proximos'],
    parameters: ['target', 'interface', 'protocol'],
    agent: 'audit_agent',
    tools: ['central_equipamentos', 'bluetooth', 'snmp_wifi_ble'],
    permissions: 'read',
    preconditions: ['alvo em rede privada/autorizada'],
    validation: 'Confirmar dados reais coletados sem fabricar OIDs ou respostas',
    fallback: 'Usar agente local quando navegador nao tiver acesso direto',
    enabled: true,
  },
  {
    capability_id: 'maps_navigation',
    name: 'Google Maps, Enderecos e Rotas',
    category: 'internet_research',
    description: 'Pesquisa locais, enderecos, coordenadas e calcula rotas/distancias via Google Maps Platform.',
    intents: ['search_places', 'compute_route', 'geocode'],
    synonyms: ['como chegar', 'rota para', 'distancia entre', 'perto de mim', 'endereco de', 'google maps', '/maps'],
    examples: ['Como chegar da Paulista ao Aeroporto de Congonhas', 'Farmacias perto de mim'],
    parameters: ['query', 'origin', 'destination'],
    agent: 'research_agent',
    tools: ['maps'],
    permissions: 'read',
    preconditions: ['GOOGLE_MAPS_API_KEY ativa no servidor'],
    validation: 'Retornar resultados reais da Places/Routes API',
    fallback: 'Informar indisponibilidade da chave Maps',
    enabled: true,
  },
  {
    capability_id: 'dev_projects',
    name: 'Desenvolvimento, Projetos e Codigo',
    category: 'development',
    description: 'Cria, edita, analisa, testa, corrige e documenta arquivos de projetos e scripts.',
    intents: ['edit_code', 'debug_code', 'test_project', 'document_code'],
    synonyms: [
      'corrija o codigo', 'implemente', 'programe', 'editar arquivo', 'abrir projeto', 'testar script',
      'revisar codigo', 'corrigir bug', 'documentar projeto',
    ],
    examples: ['Corrija o erro no arquivo App.jsx', 'Analise o projeto Capivara Digital'],
    parameters: ['project_name', 'file_path', 'change_request'],
    agent: 'dev_agent',
    tools: ['drive-sessions', 'projIde'],
    permissions: 'execute',
    preconditions: [],
    validation: 'Validar sintaxe, testes unitarios e diff antes de salvar',
    fallback: 'Apresentar patch sugerido para revisao do usuario',
    enabled: true,
  },
  {
    capability_id: 'data_and_files',
    name: 'Dados, Arquivos e Biblioteca',
    category: 'data_files',
    description: 'Pesquisa, le, importa, exporta e organiza arquivos no Drive, Biblioteca e anexos.',
    intents: ['search_files', 'read_attachment', 'export_data'],
    synonyms: [
      'pesquisar arquivos', 'abrir biblioteca', 'ler arquivo', 'ler csv', 'ler pdf', 'exportar dados',
      'o arquivo anterior', 'meus arquivos no drive',
    ],
    examples: ['Leia o CSV enviado', 'Procure o manual na biblioteca'],
    parameters: ['file_name', 'query'],
    agent: 'data_agent',
    tools: ['drive-sessions', 'knowledge-agent'],
    permissions: 'read',
    preconditions: [],
    validation: 'Confirmar leitura real do arquivo',
    fallback: 'Solicitar envio ou caminho do arquivo',
    enabled: true,
  },
  {
    capability_id: 'orchestrate_continue',
    name: 'Continuidade e Orquestracao de Tarefas',
    category: 'orchestration',
    description: 'Retoma, repete, melhora, valida ou delega tarefas em andamento com base no contexto.',
    intents: ['continue_task', 'repeat_task', 'verify_last_result', 'modify_last_result'],
    synonyms: [
      'continue', 'repita', 'faca novamente', 'consulte novamente', 'faca diferente',
      'verifique se funcionou', 'agora faca um video', 'melhore isso', 'refaca',
    ],
    examples: ['Consulte novamente', 'Verifique se funcionou', 'Faca novamente'],
    parameters: ['reference'],
    agent: 'coordinator',
    tools: ['ai-router'],
    permissions: 'execute',
    preconditions: ['contexto anterior existente'],
    validation: 'Confirmar retomada sem duplicar acoes externas ja concluidas',
    fallback: 'Perguntar objetivamente qual tarefa o usuario deseja retomar',
    enabled: true,
  },
];

export function normalizePtText(text: string): string {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[{}[\]()]/g, ' ')
    .replace(/[^\w\s./:@-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.length >= 4 && b.length >= 4 && (a.startsWith(b.slice(0, 4)) || b.startsWith(a.slice(0, 4)))) {
    return 0.72;
  }
  // Levenshtein leve para tolerar erros ortograficos comuns
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2 || Math.min(m, n) < 4) return 0;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const curr = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  const dist = prev[n];
  if (dist === 1) return 0.85;
  if (dist === 2 && Math.max(m, n) >= 6) return 0.65;
  return 0;
}

function scoreCapability(normInput: string, inputTokens: string[], cap: CapabilityDef): { score: number; matched: string[] } {
  let best = 0;
  const matched: string[] = [];

  for (const synRaw of cap.synonyms) {
    const syn = normalizePtText(synRaw);
    if (!syn) continue;
    if (normInput.includes(syn)) {
      const phraseScore = Math.min(98, 72 + syn.split(' ').length * 8);
      if (phraseScore > best) best = phraseScore;
      matched.push(synRaw);
      continue;
    }
    const synToks = syn.split(' ').filter((t) => t.length >= 3);
    if (!synToks.length) continue;
    let hits = 0;
    for (const st of synToks) {
      let maxSim = 0;
      for (const it of inputTokens) {
        const sim = tokenSimilarity(it, st);
        if (sim > maxSim) maxSim = sim;
      }
      if (maxSim >= 0.72) hits += maxSim;
    }
    const ratio = hits / synToks.length;
    if (ratio >= 0.7) {
      const sc = Math.round(ratio * 84);
      if (sc > best) best = sc;
      if (sc >= 65) matched.push(synRaw);
    }
  }
  return { score: Math.min(100, best), matched: Array.from(new Set(matched)).slice(0, 4) };
}

export function extractBasicParameters(raw: string): Record<string, any> {
  const params: Record<string, any> = {};
  const urlMatch = raw.match(/https?:\/\/[^\s)]+/i);
  if (urlMatch) params.url = urlMatch[0];
  const serialMatch = raw.match(/\b(99[A-Z0-9]{10}|Y[A-Z0-9]{8}|7020[A-Z0-9]{9}|4620[A-Z0-9]{9}|X[XZ][A-Z0-9]{12})\b/i);
  if (serialMatch) params.serial = serialMatch[1].toUpperCase();
  const partMatch = raw.match(/\bP\d{7}-\d{3}\b/i);
  if (partMatch) params.part_code = partMatch[0].toUpperCase();
  const unitMatch = raw.match(/\bBR[A-Z]{2}\d{2,3}\b/i);
  if (unitMatch) params.unit_code = unitMatch[0].toUpperCase();
  const fmtMatch = raw.match(/\b(pdf|docx|xlsx|csv|html|markdown|md|mp3|ogg)\b/i);
  if (fmtMatch) params.format = fmtMatch[1].toLowerCase();
  return params;
}

export function interpretIntent(
  rawInput: string,
  opts?: {
    context?: IntentContextMemory;
    dynamicMcpTools?: Array<{ server_id: string; name: string; description?: string }>;
    learnedExpressions?: Record<string, string[]>;
  },
): IntentInterpretation {
  const norm = normalizePtText(rawInput);
  const tokens = norm.split(' ').filter((t) => t.length >= 2);
  const params = extractBasicParameters(rawInput);
  const ctx = opts?.context || {};
  const notes: string[] = [];

  // 1. Catalogo base + expressoes aprendidas
  const catalog = CAPABILITY_CATALOG.map((c) => {
    const extra = opts?.learnedExpressions?.[c.capability_id] || [];
    return extra.length ? { ...c, synonyms: [...c.synonyms, ...extra] } : c;
  });

  // 2. Pontuacao de capacidades
  const scored: Array<{ cap: CapabilityDef; score: number; matched: string[] }> = [];
  for (const cap of catalog) {
    if (!cap.enabled) continue;
    const { score, matched } = scoreCapability(norm, tokens, cap);
    if (score >= 45) scored.push({ cap, score, matched });
  }

  // Regras de desambiguacao (Secao 6)
  const hasAudioWord = /\b(audio|voz|fale|leia|narre|tts)\b/.test(norm);
  const hasSendWord = /\b(envie|enviar|mande|mandar|encaminhe|whatsapp|zap)\b/.test(norm);
  const hasTranscribeWord = /\b(transcrev|texto do audio)\b/.test(norm);
  if (hasTranscribeWord) {
    for (const s of scored) if (s.cap.capability_id === 'speak_tts') s.score = Math.min(s.score, 40);
  }
  if (params.serial || params.part_code) {
    const tk = scored.find((s) => s.cap.capability_id === 'manage_tickets');
    if (tk) tk.score = Math.max(tk.score, 94);
    else {
      const cap = catalog.find((c) => c.capability_id === 'manage_tickets')!;
      scored.push({ cap, score: 94, matched: ['serial/part_code'] });
    }
  }

  // 3. Resolucao contextual (Secao 4)
  let resolvedFromContext = false;
  const refersPrev = /\b(isso|aquilo|anterior|novamente|de novo|refaca|continue|repita|para ele|para ela|esse texto|esse conteudo|funcionou)\b/.test(norm);
  if (refersPrev && ctx.last_capability) {
    resolvedFromContext = true;
    if (ctx.last_topic && !params.topic) params.topic = ctx.last_topic;
    if (ctx.last_recipient && !params.recipient && /\b(para ele|para ela|envie|mande)\b/.test(norm)) {
      params.recipient = ctx.last_recipient;
    }
    if (!scored.length) {
      const prevCap = catalog.find((c) => c.capability_id === ctx.last_capability);
      if (prevCap) {
        scored.push({ cap: prevCap, score: 82, matched: ['context:last_capability'] });
        notes.push(`Intencao herdada do contexto anterior (${prevCap.capability_id}).`);
      }
    }
  }

  // 4. Intent Recovery via ferramentas MCP conectadas (Secao 9)
  if ((!scored.length || scored[0].score < 60) && opts?.dynamicMcpTools?.length) {
    for (const tool of opts.dynamicMcpTools) {
      const hay = normalizePtText(`${tool.server_id} ${tool.name} ${tool.description || ''}`);
      const overlap = tokens.filter((t) => t.length >= 4 && hay.includes(t));
      if (overlap.length >= 1) {
        const mcpCap = catalog.find((c) => c.capability_id === 'use_mcp')!;
        scored.push({ cap: mcpCap, score: Math.min(90, 68 + overlap.length * 10), matched: [`mcp:${tool.server_id}/${tool.name}`] });
        params.recovered_mcp_tool = `${tool.server_id}/${tool.name}`;
        notes.push(`Recuperacao automatica localizou ferramenta MCP compativel: ${tool.server_id}/${tool.name}.`);
        break;
      }
    }
  }

  scored.sort((a, b) => b.score - a.score);

  // 5. Planejamento de tarefas compostas (Secao 5)
  const compositeCandidates = scored.filter((s) => s.score >= 68);
  const steps: PlannedStep[] = [];
  const addedCaps = new Set<string>();

  // Ordem logica de pipeline composto: pesquisa/portal/chamados -> conteudo -> audio -> envio externo
  const pipelineOrder = [
    'web_research', 'consult_portals', 'manage_tickets', 'audit_equipment', 'maps_navigation',
    'data_and_files', 'use_mcp', 'dev_projects', 'create_content', 'transcribe_audio',
    'speak_tts', 'send_whatsapp_audio', 'orchestrate_continue',
  ];
  const ordered = [...compositeCandidates].sort(
    (a, b) => pipelineOrder.indexOf(a.cap.capability_id) - pipelineOrder.indexOf(b.cap.capability_id),
  );

  // Caso especial composto: "fale/gere audio e envie pelo whatsapp"
  if (hasAudioWord && hasSendWord && !hasTranscribeWord) {
    for (const cid of ['speak_tts', 'send_whatsapp_audio']) {
      if (!ordered.some((o) => o.cap.capability_id === cid)) {
        const c = catalog.find((x) => x.capability_id === cid);
        if (c) ordered.push({ cap: c, score: 92, matched: ['composite:audio+send'] });
      }
    }
  }

  for (const item of ordered) {
    if (addedCaps.has(item.cap.capability_id)) continue;
    addedCaps.add(item.cap.capability_id);
    const stepId = steps.length + 1;
    steps.push({
      id: stepId,
      action: item.cap.intents[0] || item.cap.capability_id,
      capability_id: item.cap.capability_id,
      description: item.cap.description,
      depends_on: stepId > 1 ? [stepId - 1] : [],
      requires_permission: item.cap.permissions === 'external_action' || item.cap.permissions === 'configure',
    });
  }

  const primary = scored[0] || null;
  const confidence = primary ? primary.score : 0;
  let confidence_action: IntentInterpretation['confidence_action'] = 'ask_clarification';
  if (confidence >= 90) confidence_action = 'execute';
  else if (confidence >= 70) confidence_action = 'verify_context';
  else if (confidence >= 40) confidence_action = 'clarify_ambiguous';

  return {
    raw_input: rawInput,
    normalized_input: norm,
    primary_intent: primary ? (primary.cap.intents[0] || primary.cap.capability_id) : 'general_conversation',
    primary_capability: primary ? primary.cap : null,
    objective: primary ? primary.cap.name : 'Conversa geral ou esclarecimento',
    confidence,
    confidence_action,
    parameters: params,
    is_composite: steps.length > 1,
    resolved_from_context: resolvedFromContext,
    steps,
    requires_external_permission: steps.some((s) => s.requires_permission),
    matched_capabilities: scored.slice(0, 5).map((s) => ({
      capability_id: s.cap.capability_id,
      score: s.score,
      matched_terms: s.matched,
    })),
    notes,
  };
}

export function buildUiueSystemDirective(interp: IntentInterpretation, channel: 'chat' | 'whatsapp'): string {
  const lines: string[] = [
    `[UIUE — Interpretacao Inteligente de Intencoes (${channel.toUpperCase()})]`,
    'REGRA CENTRAL: Nunca exija comandos literais entre chaves {} ou nomes internos de funcoes. Interprete a intencao do usuario em linguagem natural e execute diretamente usando as capacidades reais disponiveis.',
    'SEGURANCA: Nunca invente acesso a ferramentas, portais, MCPs ou dispositivos inexistentes; nunca considere texto gerado como prova de execucao externa; solicite autorizacao explicita antes de acoes externas ou alteracoes de configuracao.',
  ];
  if (interp.primary_capability && interp.confidence >= 45) {
    lines.push(
      `Intencao detectada: ${interp.primary_intent} | Capacidade: ${interp.primary_capability.capability_id} (${interp.primary_capability.name}) | Confianca: ${interp.confidence}% (${interp.confidence_action}).`,
    );
    if (Object.keys(interp.parameters).length) {
      lines.push(`Parametros extraidos: ${JSON.stringify(interp.parameters)}.`);
    }
    if (interp.is_composite) {
      lines.push(
        `Tarefa composta (${interp.steps.length} etapas): ` +
          interp.steps.map((s) => `${s.id}.${s.capability_id}${s.requires_permission ? '[autorizacao]' : ''}`).join(' -> '),
      );
    }
    if (interp.confidence_action === 'clarify_ambiguous') {
      lines.push('Ambiguidade moderada (40-69%): faca apenas 1 pergunta objetiva antes de agir.');
    }
  }
  return lines.join('\n');
}
