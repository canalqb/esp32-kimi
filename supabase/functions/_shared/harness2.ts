// Harness2 Cloud Micro-Harness (absorcao de google-research/harness2 para Chat Web + WhatsApp).
// Em vez de inflar o prompt com todas as regras estaticas, monta dinamicamente apenas
// os componentes de dominio + guardrails invariantes relevantes para a intencao detectada pelo UIUE.

import type { IntentInterpretation } from './intent_engine.ts';

interface DomainHarness {
  skills: string[];
  toolGuidance: string[];
  guardrails: string[];
}

const DOMAIN_HARNESSES: Record<string, DomainHarness> = {
  tickets_support: {
    skills: ['validacao_serie_impressora', 'analise_operacional_completa'],
    toolGuidance: [
      'Cruzar ticket_monitors + Drive + portal antes de informar status.',
      'Em consultas quantitativas, entregar visao geral, tendencia mensal, geografia e tempo de solucao.',
    ],
    guardrails: ['Nunca inventar protocolo, peca, visita tecnica ou status de chamado.'],
  },
  network_hardware: {
    skills: ['auditoria_defensiva', 'snmp_mib_oid', 'bluetooth_gatt_spp'],
    toolGuidance: [
      'Operar somente leitura por padrao; nao fabricar OIDs nem enviar comandos AT aleatorios.',
      'Escrita em equipamento exige confirmacao explicita e releitura de verificacao.',
    ],
    guardrails: ['Respeitar isolamento da rede domestica (somente admin) e redes privadas autorizadas.'],
  },
  internet_research: {
    skills: ['busca_web_ssrf_safe', 'verificacao_fontes'],
    toolGuidance: ['Priorizar resultados reais da busca web sem chave e distinguir fatos de lacunas.'],
    guardrails: ['Nunca fabricar URLs ou conteudo de paginas inacessiveis.'],
  },
  mcp_integrations: {
    skills: ['intent_recovery_mcp', 'execucao_ferramenta_habilitada'],
    toolGuidance: ['Usar somente ferramentas MCP ativas e respeitar aprovacao obrigatoria.'],
    guardrails: ['Nunca fingir que uma ferramenta MCP foi executada sem retorno real.'],
  },
  communication: {
    skills: ['entrega_direta_sem_narracao', 'voz_contextual'],
    toolGuidance: ['Entregar diretamente o conteudo solicitado sem anunciar que vai executar.'],
    guardrails: ['Solicitar confirmacao antes de disparos externos para novos destinatarios.'],
  },
  development: {
    skills: ['plan_test_implement_verify', 'seguranca_sem_segredos'],
    toolGuidance: ['Validar sintaxe, testes unitarios e impacto antes de concluir alteracoes de codigo.'],
    guardrails: ['Nunca inserir chaves, tokens ou senhas em codigo-fonte.'],
  },
};

export function composeTaskHarnessDirective(interp: IntentInterpretation): string {
  const category = interp.primary_capability?.category || '';
  const dom = DOMAIN_HARNESSES[category];
  if (!dom) return '';
  return [
    `[Harness2 — Micro-Harness Dinamico (${category})]`,
    `Skills ativas: ${dom.skills.join(', ')}`,
    `Guia de ferramentas: ${dom.toolGuidance.join(' ')}`,
    `Guardrails invariantes: ${dom.guardrails.join(' ')}`,
  ].join('\n');
}
