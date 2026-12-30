// Motor central de imagens do CanalQb (Edge Functions).
// - Configuracao por usuario (device_id + client_id) em CanalQb_AI/config/config_imagens.json
//   no Google Drive do proprio usuario, com tokens cifrados (AES-256-GCM, _shared/secrets.ts).
// - Pesquisa: Wikimedia Commons (publico), Unsplash, Pixabay, Brave Search, SerpAPI.
// - Geracao: Hugging Face, Google Gemini, fal.ai, Replicate, Black Forest Labs e personalizado.
// - Toda imagem obtida e validada (MIME real/assinatura, tamanho, SSRF) e salva em
//   CanalQb_AI/biblioteca/imagens, com metadados (.txt) e registro em esp32.media_files.
import { db, sha256Hex } from './util.ts';
import {
  cleanClientId,
  driveFetch,
  ensureDriveStructure,
  ensureSubfolder,
  getDriveAuth,
  readDriveJsonFile,
  uploadDriveBinaryFile,
  upsertDriveJsonFile,
  upsertDriveTextFile,
} from './drive.ts';
import { decryptUserSecret, encryptUserSecret } from './secrets.ts';

export const IMAGE_DRIVE_FILENAME = 'config_imagens.json';
export const IMAGE_DRIVE_PATH = 'CanalQb_AI/config/config_imagens.json';
export const IMAGE_MARKER_SRC = '\\[\\[canalqb_img:([a-zA-Z0-9_-]{10,})\\]\\]';
export const VIDEO_MARKER_SRC = '\\[\\[canalqb_video:([a-zA-Z0-9_-]{10,})\\]\\]';
export const MAX_IMAGE_BYTES_DEFAULT = 8 * 1024 * 1024;
export const MAX_VIDEO_BYTES_DEFAULT = 25 * 1024 * 1024;
export const IMAGE_MIME_RE = /^image\/(png|jpeg|jpg|webp|gif|bmp)$/i;
export const VIDEO_MIME_RE = /^video\/(mp4|webm|quicktime|ogg|x-msvideo|mpeg)$/i;

export type ImageProviderKind = 'search' | 'generate' | 'edit';

export interface ImageProviderQuota {
  free: boolean;
  needsCard?: boolean;
  freeLimit?: string;
  paidPrice?: string;
  onExhausted?: string;
  mcpUrl?: string;
  mcpFree?: boolean;
  mcpNote?: string;
}

export interface ImageProviderDef {
  id: string;
  name: string;
  kind: ImageProviderKind;
  needsToken: boolean;
  freeTier: string;
  docsUrl: string;
  signupUrl?: string;
  tokenLabel?: string;
  appIdLabel?: string;
  secretLabel?: string;
  defaultModel?: string;
  models?: string[];
  videoDefaultModel?: string;
  videoModels?: string[];
  videoPricing?: string;
  quota?: ImageProviderQuota;
  custom?: boolean;
}

export const IMAGE_CATALOG: ImageProviderDef[] = [
  // ---- Pesquisa de imagens ----
  {
    id: 'wikimedia',
    name: 'Wikimedia Commons',
    kind: 'search',
    needsToken: false,
    freeTier: 'API publica, sem token. Respeite a licenca e a atribuicao de cada arquivo.',
    docsUrl: 'https://commons.wikimedia.org/wiki/Commons:API',
    tokenLabel: '',
    quota: {
      free: true,
      freeLimit: 'Sem cota pratica; API publica sem chave.',
      onExhausted: 'Fallback para o proximo provedor de pesquisa.',
    },
  },
  {
    id: 'unsplash',
    name: 'Unsplash API',
    kind: 'search',
    needsToken: true,
    freeTier: 'Conta demo (nao aprovada) tem limites reduzidos de requisicoes; a busca usa a Access Key (Client-ID). Intervalo minimo de 80 segundos entre usos; exige atribuicao ao autor e ao Unsplash.',
    docsUrl: 'https://unsplash.com/documentation',
    signupUrl: 'https://unsplash.com/developers',
    tokenLabel: 'Access Key',
    appIdLabel: 'Application ID',
    secretLabel: 'Secret key',
    quota: {
      free: true,
      needsCard: false,
      freeLimit: 'Demo: 50 req/h; producao aprovada: 5.000 req/h. Intervalo local de 80 s entre usos.',
      onExhausted: 'HTTP 403/429; fallback para o proximo provedor de pesquisa.',
      mcpNote: 'Sem MCP oficial gratuito; MCPs da comunidade exigem Access Key.',
    },
  },
  {
    id: 'pixabay',
    name: 'Pixabay API',
    kind: 'search',
    needsToken: true,
    freeTier: 'Uso gratuito com limites (ate 100 requisicoes/min conforme documentacao).',
    docsUrl: 'https://pixabay.com/api/docs/',
    signupUrl: 'https://pixabay.com/accounts/register/',
    tokenLabel: 'API Key',
    quota: {
      free: true,
      needsCard: false,
      freeLimit: '100 req/min e 5.000 req/h por chave; cache obrigatorio >= 24 h.',
      onExhausted: 'HTTP 429; fallback para o proximo provedor de pesquisa.',
    },
  },
  {
    id: 'brave',
    name: 'Brave Search API',
    kind: 'search',
    needsToken: true,
    freeTier: 'Creditos gratuitos mensais conforme o plano contratado no painel Brave.',
    docsUrl: 'https://api-dashboard.search.brave.com/documentation',
    signupUrl: 'https://api-dashboard.search.brave.com/',
    tokenLabel: 'Subscription Token',
    quota: {
      free: true,
      needsCard: true,
      freeLimit: 'US$ 5 de creditos gratis/mes (~1.000 buscas a US$ 5/1.000); exige cartao para ativar.',
      onExhausted: 'HTTP 402/429; fallback para o proximo provedor de pesquisa.',
      mcpNote: 'MCP oficial local (@brave/brave-search-mcp-server, stdio) nao e permitido na nuvem.',
    },
  },
  {
    id: 'serpapi',
    name: 'SerpApi (Google Images)',
    kind: 'search',
    needsToken: true,
    freeTier: 'Cota gratuita limitada (plano gratuito divulgado de 250 pesquisas/mes).',
    docsUrl: 'https://serpapi.com/google-images-api',
    signupUrl: 'https://serpapi.com/users/sign_up',
    tokenLabel: 'API Key',
    quota: {
      free: true,
      needsCard: false,
      freeLimit: '250 buscas/mes e 50/hora; somente buscas com sucesso contam.',
      onExhausted: 'HTTP 401/429; fallback para o proximo provedor de pesquisa.',
      mcpUrl: 'https://mcp.serpapi.com',
      mcpFree: true,
      mcpNote: 'MCP oficial hospedado; requer API key.',
    },
  },
  // ---- Geracao de imagens e videos ----
  {
    id: 'cloudflare',
    name: 'Cloudflare Workers AI',
    kind: 'generate',
    needsToken: true,
    freeTier: '10.000 Neurons/dia gratis (reset 00:00 UTC), sem cartao; ~30-40 imagens/dia no flux-1-schnell; excedente falha no plano gratuito.',
    docsUrl: 'https://developers.cloudflare.com/workers-ai/',
    signupUrl: 'https://dash.cloudflare.com/profile/api-tokens',
    tokenLabel: 'API Token',
    appIdLabel: 'Account ID',
    defaultModel: '@cf/black-forest-labs/flux-1-schnell',
    models: [
      '@cf/black-forest-labs/flux-1-schnell',
      '@cf/stabilityai/stable-diffusion-xl-base-1.0',
    ],
    quota: {
      free: true,
      needsCard: false,
      freeLimit: '10.000 Neurons/dia; flux-1-schnell ~250 neurons por imagem 1024x1024/6 steps (~30-40 imagens/dia).',
      paidPrice: 'US$ 0,011 por 1.000 neurons no plano pago.',
      onExhausted: 'Erro de cota diaria; fallback para o proximo modelo/provedor.',
      mcpNote: 'Sem MCP oficial gratuito.',
    },
  },
  {
    id: 'pollinations',
    name: 'Pollinations.ai',
    kind: 'generate',
    needsToken: false,
    freeTier: 'Imagem gratis sem chave (~1 imagem/45 s por IP, 768x768, modelos sana/flux); video e modelos pagos exigem API key sk_ e saldo Pollen (1 Pollen = US$ 1; ha creditos gratis de quest).',
    docsUrl: 'https://github.com/pollinations/pollinations/blob/master/APIDOCS.md',
    signupUrl: 'https://enter.pollinations.ai/keys',
    tokenLabel: 'API Key (opcional; obrigatoria para video/Pollen)',
    defaultModel: 'flux',
    models: ['flux', 'sana', 'zimage'],
    videoDefaultModel: 'alibaba/happywan',
    videoModels: ['alibaba/happywan', 'bytedance/seedance-2.6-flash', 'lightricks/ltx-2.5-fast', 'google/veo-3.1-fast'],
    videoPricing: 'Video exige API key e saldo Pollen (1 Pollen = US$ 1); sem credito retorna 401/402.',
    quota: {
      free: true,
      needsCard: false,
      freeLimit: 'Imagem: gratis sem chave (~1/45 s por IP). Video: somente com API key/Pollen.',
      paidPrice: 'Pollen: 1 Pollen = US$ 1; imagem paga ~US$ 0,002-0,004; video cobrado por segundo.',
      onExhausted: 'HTTP 401/402/429; fallback para o proximo modelo/provedor.',
      mcpUrl: 'https://gen.pollinations.ai/mcp/pollinations',
      mcpFree: true,
      mcpNote: 'Endpoint MCP divulgado pelo projeto; conferir autenticacao e modelos gratuitos.',
    },
  },
  {
    id: 'ai_horde',
    name: 'AI Horde (comunitario gratuito)',
    kind: 'generate',
    needsToken: false,
    freeTier: 'Alternativa comunitaria gratuita em workers voluntarios (sem cobranca por imagem; sujeito a fila e variacao de tempo). Aceita chave anonima ou API key propria gratuita.',
    docsUrl: 'https://aihorde.net/api/',
    signupUrl: 'https://aihorde.net/register',
    tokenLabel: 'API Key (opcional; vazio usa chave anonima 0000000000)',
    defaultModel: 'AlbedoBase XL (SDXL)',
    models: [
      'AlbedoBase XL (SDXL)',
      'Deliberate',
      'Anything Diffusion',
    ],
    quota: {
      free: true,
      needsCard: false,
      freeLimit: 'Gratuito comunitario (workers voluntarios; sujeito a fila; kudos aumentam prioridade).',
      onExhausted: 'Fila cheia ou timeout; fallback para o proximo provedor.',
      mcpNote: 'API REST assincrona oficial (sem MCP oficial).',
    },
  },
  {
    id: 'huggingface',
    name: 'Hugging Face Inference Providers',
    kind: 'generate',
    needsToken: true,
    freeTier: 'Conta gratuita tem US$ 0/mes de creditos; PRO (US$ 9/mes) inclui US$ 2/mes; depois pay-as-you-go. O motor roteia pelo HF Router (hf-inference, fal-ai, replicate, wavespeed) conforme o modelo.',
    docsUrl: 'https://huggingface.co/docs/inference-providers/en/guides/text-to-image',
    signupUrl: 'https://huggingface.co/settings/tokens',
    tokenLabel: 'Access Token (read)',
    defaultModel: 'black-forest-labs/FLUX.1-schnell',
    models: [
      'black-forest-labs/FLUX.1-schnell',
      'black-forest-labs/FLUX.1-dev',
      'stabilityai/stable-diffusion-3-medium-diffusers',
      'stabilityai/stable-diffusion-xl-base-1.0',
    ],
    videoDefaultModel: 'Wan-AI/Wan2.2-TI2V-5B',
    videoModels: ['Wan-AI/Wan2.2-TI2V-5B', 'Lightricks/LTX-2.5'],
    videoPricing: 'Consome creditos HF Inference Providers (US$ 2/mes no PRO; pay-as-you-go depois).',
    quota: {
      free: false,
      needsCard: true,
      freeLimit: 'Conta gratuita: US$ 0/mes; PRO (US$ 9/mes): US$ 2/mes de creditos; depois pay-as-you-go.',
      paidPrice: 'Varia por modelo/provedor roteado.',
      onExhausted: 'HTTP 402/429; fallback para o proximo modelo/provedor.',
      mcpUrl: 'https://huggingface.co/mcp',
      mcpFree: true,
      mcpNote: 'MCP gratuito (Hub/Spaces, OAuth/Bearer); inferencia consome creditos HF.',
    },
  },
  {
    id: 'gemini',
    name: 'Google Gemini API (geracao de imagem)',
    kind: 'generate',
    needsToken: true,
    freeTier: 'Geracao de imagem dedicada nao tem free tier publico na API; exige billing. O AI Studio e apenas teste visual.',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/image-generation',
    signupUrl: 'https://aistudio.google.com/apikey',
    tokenLabel: 'API Key',
    defaultModel: 'gemini-2.5-flash-image',
    models: [
      'gemini-2.5-flash-image',
      'gemini-3.1-flash-image-preview',
      'gemini-3-pro-image-preview',
      'gemini-2.0-flash-preview-image-generation',
    ],
    videoPricing: 'Veo na API Gemini nao tem free tier e exige billing; use fal/Replicate/Pollinations para video.',
    quota: {
      free: false,
      needsCard: true,
      freeLimit: 'Sem free tier publico para geracao de imagem na API; exige billing.',
      paidPrice: '~US$ 0,039/imagem (Flash Image); modelos Pro sao mais caros.',
      onExhausted: 'HTTP 429/403; fallback para o proximo modelo/provedor.',
      mcpNote: 'Sem MCP oficial gratuito do Gemini/Google AI Studio.',
    },
  },
  {
    id: 'fal',
    name: 'fal.ai',
    kind: 'generate',
    needsToken: true,
    freeTier: 'Sem tier gratuito permanente na API; creditos pre-pagos (comprados expiram em 365 dias); concorrencia inicial 2 (ate 40 conforme creditos); ferramentas do navegador sao gratis, API nao.',
    docsUrl: 'https://fal.ai/docs',
    signupUrl: 'https://fal.ai/dashboard/keys',
    tokenLabel: 'API Key',
    defaultModel: 'fal-ai/flux/schnell',
    models: [
      'fal-ai/flux/schnell',
      'blackforestlabs/flux-3/klein/text-to-image',
      'fal-ai/flux-2/klein/9b',
      'blackforestlabs/flux-3.1/fast/text-to-image',
      'fal-ai/flux/dev',
      'fal-ai/stable-diffusion-v35-large',
    ],
    videoDefaultModel: 'fal-ai/veo3.1/lite',
    videoModels: [
      'fal-ai/veo3.1/lite',
      'alibaba/happy-wan/text-to-video',
      'fal-ai/wan-25-preview/text-to-video',
      'lightricks/ltx-2.5/text-to-video/fast',
      'kling/v4/flash/text-to-video',
      'blackforestlabs/flux-3.1/text-to-video',
    ],
    videoPricing: 'Veo 3.1 Lite US$ 0,03/s 720p sem audio (US$ 0,05 com audio); Happy Wan US$ 0,05/s 480p; Wan 2.5 US$ 0,05/s 480p; LTX 2.5 Fast US$ 0,09/s 720p; Kling 4 Flash US$ 0,094/s 720p; FLUX 3.1 US$ 0,12/s 720p.',
    quota: {
      free: false,
      needsCard: true,
      freeLimit: 'Sem tier gratuito permanente na API; creditos pre-pagos (expiram em 365 dias); concorrencia inicial 2.',
      paidPrice: 'FLUX.3 Klein US$ 0,009/img 1K; FLUX 3.1 Fast US$ 0,015/img 1K; video US$ 0,03-0,12/s. Falhas HTTP 500+ nao cobram.',
      onExhausted: 'HTTP 402/429/500; fallback para o proximo modelo/provedor.',
      mcpUrl: 'https://mcp.fal.ai/mcp-relay',
      mcpFree: true,
      mcpNote: 'MCP gratuito (Streamable HTTP + OAuth); execucoes cobram creditos fal (free runs promocionais).',
    },
  },
  {
    id: 'replicate',
    name: 'Replicate',
    kind: 'generate',
    needsToken: true,
    freeTier: 'Pay-as-you-go; sem free tier continuo; a API exige billing/cartao. Testes limitados no playground web.',
    docsUrl: 'https://replicate.com/docs',
    signupUrl: 'https://replicate.com/account/api-tokens',
    tokenLabel: 'API Token',
    defaultModel: 'black-forest-labs/flux-schnell',
    models: [
      'black-forest-labs/flux-schnell',
      'black-forest-labs/flux-dev',
      'black-forest-labs/flux-1.1-pro',
      'black-forest-labs/flux-2-klein-4b',
      'black-forest-labs/flux-2-klein-9b',
      'stability-ai/sdxl',
    ],
    videoDefaultModel: 'wan-video/wan-2.5-t2v',
    videoModels: ['wan-video/wan-2.5-t2v', 'wan-video/wan-2.5-t2v-fast', 'google/veo-3.1-fast'],
    videoPricing: 'Wan 2.5 T2V US$ 0,05/s; Wan 2.5 T2V Fast US$ 0,068/s; Veo 3.1 Fast US$ 0,10/s sem audio (US$ 0,15/s com audio).',
    quota: {
      free: false,
      needsCard: true,
      freeLimit: 'Pay-as-you-go; sem free tier continuo; API exige billing/cartao.',
      paidPrice: 'FLUX schnell ~US$ 0,003/img; FLUX dev ~US$ 0,025; FLUX 1.1 Pro ~US$ 0,04; video US$ 0,05-0,15/s.',
      onExhausted: 'HTTP 402/429; fallback para o proximo modelo/provedor.',
      mcpUrl: 'https://mcp.replicate.com/sse',
      mcpFree: true,
      mcpNote: 'MCP gratuito (SSE; token/OAuth); execucoes pagas.',
    },
  },
  {
    id: 'bfl',
    name: 'Black Forest Labs / FLUX',
    kind: 'generate',
    needsToken: true,
    freeTier: 'Pay-as-you-go (1 credito = US$ 0,01); sem free tier recorrente; FLUX.1 schnell e FLUX.2 klein tem pesos abertos para self-host.',
    docsUrl: 'https://docs.bfl.ai/',
    signupUrl: 'https://api.bfl.ai/',
    tokenLabel: 'API Key (x-key)',
    defaultModel: 'flux-schnell',
    models: [
      'flux-schnell',
      'flux-dev',
      'flux-pro',
      'flux-pro-1.1',
      'flux-pro-1.1-ultra',
      'flux-2-klein-9b',
      'flux-2-pro',
    ],
    videoPricing: 'Video FLUX 3.1 esta disponivel via fal.ai (US$ 0,12/s 720p); a API BFL direta e focada em imagem.',
    quota: {
      free: false,
      needsCard: true,
      freeLimit: 'Pay-as-you-go (1 credito = US$ 0,01); sem free tier recorrente.',
      paidPrice: 'FLUX.3 Klein US$ 0,008-0,014/img; FLUX 3.1 Fast US$ 0,015/img 1K; FLUX 3.1 US$ 0,03/img 1K.',
      onExhausted: 'HTTP 402/429; fallback para o proximo modelo/provedor.',
      mcpUrl: 'https://mcp.bfl.ai',
      mcpFree: true,
      mcpNote: 'MCP gratuito (OAuth); geracoes usam creditos BFL.',
    },
  },
  {
    id: 'custom',
    name: 'Fornecedor personalizado (endpoint proprio)',
    kind: 'generate',
    needsToken: false,
    freeTier: 'Voce informa endpoint, metodo, cabecalhos e payload. O custo depende do servico escolhido.',
    docsUrl: '',
    tokenLabel: 'Token (opcional)',
    quota: {
      free: false,
      freeLimit: 'Depende do servico configurado.',
      onExhausted: 'Fallback para o proximo provedor configurado.',
    },
    custom: true,
  },
];

export const DEFAULT_IMAGE_SETTINGS = {
  search_enabled: true,
  generate_enabled: false,
  video_enabled: false,
  auto_mode: true,
  max_results: 4,
  max_bytes: MAX_IMAGE_BYTES_DEFAULT,
  timeout_ms: 15000,
};

export interface ImageProviderConfig {
  enabled: boolean;
  priority: number;
  token_enc: string;
  token_hint: string;
  application_id: string;
  secret_enc: string;
  secret_hint: string;
  endpoint: string;
  model: string;
  video_model: string;
  method: string;
  headers: Record<string, string>;
  payload: string;
  timeout_ms: number;
  last_test_status: string;
  updated_at: string;
  use_admin_fallback: boolean;
  token_source?: 'user' | 'admin' | '';
  secret_source?: 'user' | 'admin' | '';
  app_id_source?: 'user' | 'admin' | '';
  admin_inherited?: boolean;
}

export interface ImageConfig {
  settings: typeof DEFAULT_IMAGE_SETTINGS;
  providers: Record<string, ImageProviderConfig>;
  drive_connected?: boolean;
  account?: string;
  atualizado_em?: string;
}

function nowIso() {
  return new Date().toISOString();
}

function maskToken(t: string) {
  const s = String(t || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}...${s.slice(-4)}`;
}

function cleanProviderId(raw: unknown) {
  return String(raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
}

export function catalogById(id: string): ImageProviderDef | undefined {
  return IMAGE_CATALOG.find((p) => p.id === id);
}

function defaultProviderConfig(def: ImageProviderDef): ImageProviderConfig {
  const defaultOn = def.id === 'wikimedia' || def.id === 'pollinations' || def.id === 'ai_horde';
  const genPrio = def.id === 'pollinations' ? 180 : (def.id === 'ai_horde' ? 220 : 100);
  return {
    enabled: defaultOn,
    priority: def.kind === 'search' ? (def.id === 'wikimedia' ? 10 : 100) : genPrio,
    token_enc: '',
    token_hint: '',
    application_id: '',
    secret_enc: '',
    secret_hint: '',
    endpoint: '',
    model: def.defaultModel || '',
    video_model: def.videoDefaultModel || '',
    method: def.kind === 'search' ? 'GET' : 'POST',
    headers: {},
    payload: '',
    timeout_ms: DEFAULT_IMAGE_SETTINGS.timeout_ms,
    last_test_status: '',
    updated_at: '',
    use_admin_fallback: true,
  };
}

function normalizeProviderConfig(id: string, raw: any): ImageProviderConfig {
  const def = catalogById(id);
  const base = def ? defaultProviderConfig(def) : {
    enabled: false,
    priority: 100,
    token_enc: '',
    token_hint: '',
    application_id: '',
    secret_enc: '',
    secret_hint: '',
    endpoint: '',
    model: '',
    video_model: '',
    method: 'POST',
    headers: {},
    payload: '',
    timeout_ms: DEFAULT_IMAGE_SETTINGS.timeout_ms,
    last_test_status: '',
    updated_at: '',
    use_admin_fallback: true,
  };
  const r = raw && typeof raw === 'object' ? raw : {};
  const headers: Record<string, string> = {};
  if (r.headers && typeof r.headers === 'object') {
    for (const [k, v] of Object.entries(r.headers)) {
      const key = String(k || '').trim().slice(0, 80);
      if (key) headers[key] = String(v ?? '').slice(0, 500);
    }
  }
  const tokenEnc = String(r.token_enc || '');
  const secretEnc = String(r.secret_enc || '');
  const appId = String(r.application_id || '').trim().slice(0, 80);
  const endpoint = String(r.endpoint || '').trim().slice(0, 500);
  const payload = String(r.payload || '').slice(0, 4000);
  // Configuracoes antigas de provedores gratuitos (wikimedia/pollinations) foram gravadas com enabled=false
  // e sem updated_at; so respeitamos enabled=false quando houve edicao explicita do usuario.
  const hasExplicitEdit = !!(
    String(r.updated_at || '').trim() ||
    tokenEnc ||
    secretEnc ||
    appId ||
    endpoint ||
    payload ||
    r.use_admin_fallback === false
  );
  const defaultOn = base.enabled;
  const enabled = r.enabled === true ? true : (r.enabled === false ? (defaultOn && !hasExplicitEdit) : defaultOn);
  let priority = Number.isFinite(Number(r.priority)) ? Math.max(1, Math.min(999, Math.round(Number(r.priority)))) : base.priority;
  if (id === 'pollinations' && !hasExplicitEdit && priority === 100) priority = 200;
  return {
    enabled,
    priority,
    token_enc: tokenEnc,
    token_hint: String(r.token_hint || ''),
    application_id: appId,
    secret_enc: secretEnc,
    secret_hint: String(r.secret_hint || ''),
    endpoint,
    model: String(r.model || base.model || '').trim().slice(0, 160),
    video_model: String(r.video_model || base.video_model || '').trim().slice(0, 160),
    method: String(r.method || base.method || 'POST').toUpperCase().slice(0, 8),
    headers,
    payload,
    timeout_ms: Number.isFinite(Number(r.timeout_ms)) ? Math.max(3000, Math.min(60000, Math.round(Number(r.timeout_ms)))) : base.timeout_ms,
    last_test_status: String(r.last_test_status || '').slice(0, 300),
    updated_at: String(r.updated_at || ''),
    use_admin_fallback: r.use_admin_fallback !== false,
    token_source: tokenEnc ? 'user' : '',
    secret_source: secretEnc ? 'user' : '',
    app_id_source: appId ? 'user' : '',
    admin_inherited: false,
  };
}

export function normalizeImageConfig(raw: any): ImageConfig {
  const r = raw && typeof raw === 'object' ? raw : {};
  const s = r.settings && typeof r.settings === 'object' ? r.settings : {};
  const settings = {
    search_enabled: s.search_enabled !== false,
    generate_enabled: s.generate_enabled === true,
    video_enabled: s.video_enabled === true,
    auto_mode: s.auto_mode !== false,
    max_results: Number.isFinite(Number(s.max_results)) ? Math.max(1, Math.min(8, Math.round(Number(s.max_results)))) : DEFAULT_IMAGE_SETTINGS.max_results,
    max_bytes: Number.isFinite(Number(s.max_bytes)) ? Math.max(65536, Math.min(12 * 1024 * 1024, Math.round(Number(s.max_bytes)))) : DEFAULT_IMAGE_SETTINGS.max_bytes,
    timeout_ms: Number.isFinite(Number(s.timeout_ms)) ? Math.max(3000, Math.min(60000, Math.round(Number(s.timeout_ms)))) : DEFAULT_IMAGE_SETTINGS.timeout_ms,
  };
  const providers: Record<string, ImageProviderConfig> = {};
  const rp = r.providers && typeof r.providers === 'object' ? r.providers : {};
  for (const def of IMAGE_CATALOG) {
    if (def.id === 'custom') continue;
    const existing = rp[def.id] || rp[def.id + '_custom'];
    if (existing) {
      providers[def.id] = normalizeProviderConfig(def.id, existing);
    } else {
      providers[def.id] = defaultProviderConfig(def);
    }
  }
  // Fornecedores personalizados (custom_<nome>)
  for (const [id, val] of Object.entries(rp)) {
    if (!id.startsWith('custom_')) continue;
    providers[id] = normalizeProviderConfig(id, val);
  }
  return {
    settings,
    providers,
    drive_connected: r.drive_connected,
    account: r.account,
    atualizado_em: r.atualizado_em,
  };
}

export function sanitizeImageConfig(cfg: ImageConfig) {
  const providers: Record<string, any> = {};
  for (const [id, p] of Object.entries(cfg.providers)) {
    const def = catalogById(id);
    providers[id] = {
      id,
      kind: def?.kind || 'generate',
      has_token: !!p.token_enc,
      token_hint: p.token_hint || '',
      application_id: p.application_id || '',
      has_secret: !!p.secret_enc,
      secret_hint: p.secret_hint || '',
      enabled: p.enabled,
      priority: p.priority,
      endpoint: p.endpoint,
      model: p.model,
      video_model: p.video_model || '',
      method: p.method,
      headers: p.headers,
      payload: p.payload,
      timeout_ms: p.timeout_ms,
      last_test_status: p.last_test_status,
      updated_at: p.updated_at,
      use_admin_fallback: p.use_admin_fallback !== false,
      token_source: p.token_source || '',
      secret_source: p.secret_source || '',
      app_id_source: p.app_id_source || '',
      admin_inherited: p.admin_inherited === true,
    };
  }
  return {
    settings: cfg.settings,
    providers,
    drive_connected: !!cfg.drive_connected,
    account: cfg.account || '',
    atualizado_em: cfg.atualizado_em || '',
  };
}

interface RawImageConfig {
  cfg: ImageConfig | null;
  driveConnected: boolean;
  account: string;
  own: boolean;
}

async function loadImageConfigRaw(deviceId: string, clientId = 'default'): Promise<RawImageConfig> {
  const cid = cleanClientId(clientId);
  let cfg: ImageConfig | null = null;
  let driveConnected = false;
  let account = '';
  try {
    const st = await ensureDriveStructure(deviceId, cid);
    if (st.ok) {
      const drv = await getDriveAuth(deviceId, cid);
      if (drv) {
        driveConnected = true;
        account = st.account || '';
        const raw = await readDriveJsonFile(drv, st.config_folder_id, IMAGE_DRIVE_FILENAME);
        if (raw) cfg = normalizeImageConfig(raw);
      }
    }
  } catch (_) { /* Drive opcional para leitura; cai no banco */ }

  // Recupera e mescla tambem do indice operacional no banco (cid atual + outros cids da mesma conta Google)
  // para nunca perder contas/tokens ja cadastrados ao trocar de navegador, cookie ou CID.
  try {
    const candidateCids: string[] = [cid];
    const accLower = String(account || '').trim().toLowerCase();
    if (accLower) {
      const { data: sameAccConns } = await db
        .from('drive_connections')
        .select('client_id, account_email, updated_at')
        .eq('device_id', deviceId)
        .order('updated_at', { ascending: false })
        .limit(40);
      for (const c of sameAccConns || []) {
        if (String(c.account_email || '').trim().toLowerCase() !== accLower) continue;
        const c2 = cleanClientId(c.client_id);
        if (c2 && !candidateCids.includes(c2)) candidateCids.push(c2);
      }
    }
    const { data } = await db
      .from('image_provider_configs')
      .select('*')
      .eq('user_id', deviceId)
      .in('client_id', candidateCids)
      .order('updated_at', { ascending: false });
    if (data && data.length) {
      const base = cfg || normalizeImageConfig({});
      let mergedAny = false;
      for (const row of data) {
        const pid = String(row.provider || '').trim();
        if (!pid) continue;
        const rowConf = (row.configuration && typeof row.configuration === 'object') ? row.configuration : {};
        const fromDb = normalizeProviderConfig(pid, {
          enabled: row.enabled,
          priority: row.priority,
          token_enc: row.encrypted_token,
          token_hint: row.token_hint,
          endpoint: row.endpoint,
          model: row.model,
          ...rowConf,
          last_test_status: row.last_test_status,
          updated_at: row.updated_at,
        });
        const curP = base.providers[pid];
        if (!curP) {
          base.providers[pid] = fromDb;
          mergedAny = true;
        } else {
          // Preenche credenciais que faltarem no Drive a partir do banco sem apagar o que ja existe
          if (!curP.token_enc && fromDb.token_enc) {
            curP.token_enc = fromDb.token_enc;
            curP.token_hint = fromDb.token_hint;
            curP.enabled = fromDb.enabled;
            mergedAny = true;
          }
          if (!curP.secret_enc && fromDb.secret_enc) {
            curP.secret_enc = fromDb.secret_enc;
            curP.secret_hint = fromDb.secret_hint;
            mergedAny = true;
          }
          if (!curP.application_id && fromDb.application_id) {
            curP.application_id = fromDb.application_id;
            mergedAny = true;
          }
          if (!curP.endpoint && fromDb.endpoint) {
            curP.endpoint = fromDb.endpoint;
            mergedAny = true;
          }
        }
      }
      if (!cfg && mergedAny) cfg = base;
      else if (cfg && mergedAny) cfg = base;
    }
  } catch (_) { /* tabela pode nao existir antes da migracao */ }
  return { cfg, driveConnected, account, own: !!cfg };
}

// Cache curto da configuracao do administrador (fallback de tokens compartilhados).
const adminCfgCache = new Map<string, { at: number; cfg: ImageConfig | null }>();
const ADMIN_CACHE_TTL_MS = 60_000;

export function invalidateImageConfigCache(deviceId: string) {
  for (const k of Array.from(adminCfgCache.keys())) {
    if (k.startsWith(deviceId + '|')) adminCfgCache.delete(k);
  }
}

async function loadAdminImageConfig(deviceId: string, currentCid: string): Promise<ImageConfig | null> {
  const cur = cleanClientId(currentCid);
  const key = `${deviceId}|${cur}`;
  const hit = adminCfgCache.get(key);
  if (hit && Date.now() - hit.at < ADMIN_CACHE_TTL_MS) return hit.cfg;
  let merged: ImageConfig | null = null;
  try {
    const { data: dev } = await db.from('devices').select('admin_email').eq('id', deviceId).maybeSingle();
    const adminEmail = String(dev?.admin_email || '').trim().toLowerCase();
    if (!adminEmail) {
      adminCfgCache.set(key, { at: Date.now(), cfg: null });
      return null;
    }
    const { data: conns } = await db
      .from('drive_connections')
      .select('client_id, account_email, updated_at')
      .eq('device_id', deviceId)
      .order('updated_at', { ascending: false })
      .limit(30);
    const adminCids: string[] = [];
    for (const c of conns || []) {
      if (String(c.account_email || '').trim().toLowerCase() !== adminEmail) continue;
      const cid = cleanClientId(c.client_id);
      if (cid === cur) continue;
      if (!adminCids.includes(cid)) adminCids.push(cid);
      if (adminCids.length >= 5) break;
    }
    let settingsLoaded = false;
    for (const cid of adminCids) {
      const raw = await loadImageConfigRaw(deviceId, cid);
      if (!raw.cfg || !raw.own) continue;
      if (!merged) merged = normalizeImageConfig({});
      if (!settingsLoaded) {
        merged.settings = { ...merged.settings, ...raw.cfg.settings };
        settingsLoaded = true;
      }
      for (const [id, ap] of Object.entries(raw.cfg.providers)) {
        if (!merged.providers[id]) {
          merged.providers[id] = normalizeProviderConfig(id, ap);
          continue;
        }
        const mp = merged.providers[id];
        if (!mp.updated_at && ap.updated_at) {
          mp.enabled = ap.enabled;
          mp.priority = ap.priority;
          mp.model = ap.model;
          mp.video_model = ap.video_model;
          mp.endpoint = ap.endpoint;
          mp.method = ap.method;
          mp.headers = { ...ap.headers };
          mp.payload = ap.payload;
          mp.timeout_ms = ap.timeout_ms;
          mp.last_test_status = ap.last_test_status;
          mp.updated_at = ap.updated_at;
        }
        if (!mp.token_enc && ap.token_enc) {
          mp.token_enc = ap.token_enc;
          mp.token_hint = ap.token_hint;
        }
        if (!mp.secret_enc && ap.secret_enc) {
          mp.secret_enc = ap.secret_enc;
          mp.secret_hint = ap.secret_hint;
        }
        if (!mp.application_id && ap.application_id) {
          mp.application_id = ap.application_id;
        }
      }
    }
  } catch (_) { /* sem fallback admin */ }
  adminCfgCache.set(key, { at: Date.now(), cfg: merged });
  return merged;
}

export async function loadImageConfig(deviceId: string, clientId = 'default'): Promise<ImageConfig> {
  const cid = cleanClientId(clientId);
  const raw = await loadImageConfigRaw(deviceId, cid);
  const out = raw.cfg || normalizeImageConfig({});
  const admin = await loadAdminImageConfig(deviceId, cid);
  if (admin) {
    if (!raw.own) out.settings = { ...out.settings, ...admin.settings };
    for (const [id, ap] of Object.entries(admin.providers)) {
      const up = out.providers[id];
      if (!up) {
        // Fornecedor personalizado do admin: herda a configuracao inteira.
        const copy = normalizeProviderConfig(id, ap);
        copy.token_source = copy.token_enc ? 'admin' : '';
        copy.secret_source = copy.secret_enc ? 'admin' : '';
        copy.app_id_source = copy.application_id ? 'admin' : '';
        copy.admin_inherited = true;
        out.providers[id] = copy;
        continue;
      }
      if (up.use_admin_fallback === false) continue;
      const defaultOn = id === 'wikimedia' || id === 'pollinations';
      const untouched = !up.updated_at && !up.token_enc && !up.secret_enc && !up.application_id && !up.endpoint && (defaultOn || !up.enabled);
      if (untouched) {
        up.enabled = ap.enabled;
        up.priority = ap.priority;
        up.model = ap.model || up.model;
        up.video_model = ap.video_model || up.video_model;
        up.endpoint = ap.endpoint;
        up.method = ap.method;
        up.headers = { ...ap.headers };
        up.payload = ap.payload;
        up.timeout_ms = ap.timeout_ms;
        if (!up.last_test_status) up.last_test_status = ap.last_test_status;
        up.admin_inherited = true;
      }
      if (!up.token_enc && ap.token_enc) {
        up.token_enc = ap.token_enc;
        up.token_hint = ap.token_hint;
        up.token_source = 'admin';
      }
      if (!up.secret_enc && ap.secret_enc) {
        up.secret_enc = ap.secret_enc;
        up.secret_hint = ap.secret_hint;
        up.secret_source = 'admin';
      }
      if (!up.application_id && ap.application_id) {
        up.application_id = ap.application_id;
        up.app_id_source = 'admin';
      }
    }
  }
  out.drive_connected = raw.driveConnected;
  out.account = raw.account;
  return out;
}

// Remove credenciais/config herdadas do admin antes de gravar no Drive/banco do usuario,
// para que a heranca continue viva (rotacao de token do admin propaga para todos).
function stripInheritedForSave(cfg: ImageConfig): ImageConfig {
  const providers: Record<string, ImageProviderConfig> = {};
  for (const [id, p0] of Object.entries(cfg.providers)) {
    const p: ImageProviderConfig = { ...p0, headers: { ...(p0.headers || {}) } };
    const def = catalogById(id);
    if (p.admin_inherited) {
      const base = def ? defaultProviderConfig(def) : normalizeProviderConfig(id, {});
      base.last_test_status = p.last_test_status || '';
      base.use_admin_fallback = p.use_admin_fallback !== false;
      providers[id] = base;
      continue;
    }
    if (p.token_source === 'admin') { p.token_enc = ''; p.token_hint = ''; }
    if (p.secret_source === 'admin') { p.secret_enc = ''; p.secret_hint = ''; }
    if (p.app_id_source === 'admin') { p.application_id = ''; }
    delete p.token_source;
    delete p.secret_source;
    delete p.app_id_source;
    delete p.admin_inherited;
    providers[id] = p;
  }
  return { ...cfg, providers };
}

export async function saveImageConfig(deviceId: string, clientId: string, cfg: ImageConfig) {
  const cid = cleanClientId(clientId);
  const st = await ensureDriveStructure(deviceId, cid);
  if (!st.ok) return { ok: false as const, error: `Google Drive obrigatorio: ${st.error}` };
  const drv = await getDriveAuth(deviceId, cid);
  if (!drv) return { ok: false as const, error: 'Google Drive nao conectado' };
  const persist = stripInheritedForSave(cfg);
  const doc = {
    atualizado_em: nowIso(),
    client_id: cid,
    conta: st.account || '',
    pasta_canalqb_id: st.folder_id,
    settings: persist.settings,
    providers: persist.providers,
  };
  const up = await upsertDriveJsonFile(drv, st.config_folder_id, IMAGE_DRIVE_FILENAME, doc);
  if (!up.ok) return { ok: false as const, error: up.error || 'falha ao salvar no Drive' };

  // Espelha o indice operacional no banco (tokens ja cifrados).
  try {
    const existing = await db
      .from('image_provider_configs')
      .select('provider')
      .eq('user_id', deviceId)
      .eq('client_id', cid);
    const keep = new Set(Object.keys(persist.providers));
    for (const row of existing.data || []) {
      if (!keep.has(row.provider)) {
        await db.from('image_provider_configs').delete()
          .eq('user_id', deviceId).eq('client_id', cid).eq('provider', row.provider);
      }
    }
    for (const [id, p] of Object.entries(persist.providers)) {
      const def = catalogById(id);
      const row = {
        user_id: deviceId,
        client_id: cid,
        provider: id,
        provider_type: def?.kind || 'generate',
        encrypted_token: p.token_enc || '',
        token_hint: p.token_hint || '',
        endpoint: p.endpoint || '',
        model: p.model || '',
        configuration: {
          method: p.method,
          headers: p.headers,
          payload: p.payload,
          timeout_ms: p.timeout_ms,
          application_id: p.application_id || '',
          secret_enc: p.secret_enc || '',
          secret_hint: p.secret_hint || '',
          video_model: p.video_model || '',
          use_admin_fallback: p.use_admin_fallback !== false,
        },
        enabled: !!p.enabled,
        priority: p.priority || 100,
        last_test_status: p.last_test_status || '',
        updated_at: nowIso(),
      };
      await db.from('image_provider_configs').upsert(row, { onConflict: 'user_id,client_id,provider' });
    }
  } catch (_) { /* indice no banco e opcional; Drive e a fonte principal */ }

  invalidateImageConfigCache(deviceId);
  cfg.atualizado_em = doc.atualizado_em;
  cfg.drive_connected = true;
  cfg.account = st.account || '';
  return { ok: true as const, file_id: up.id, path: IMAGE_DRIVE_PATH };
}

export async function saveProviderConfig(
  deviceId: string,
  clientId: string,
  input: Record<string, any>,
) {
  let id = cleanProviderId(input.provider);
  if (!id) return { ok: false as const, error: 'fornecedor obrigatorio' };
  if (id === 'custom') {
    const slug = slugify(String(input.name || input.model || 'endpoint'), 24);
    id = `custom_${slug}`;
  }
  const def = catalogById(id);
  if (!def && !id.startsWith('custom_')) {
    return { ok: false as const, error: 'fornecedor desconhecido' };
  }
  const cfg = await loadImageConfig(deviceId, clientId);
  const prev = cfg.providers[id] || (def ? defaultProviderConfig(def) : normalizeProviderConfig(id, {}));
  const next: ImageProviderConfig = { ...prev, headers: { ...(prev.headers || {}) } };
  next.admin_inherited = false;

  if (typeof input.enabled === 'boolean') next.enabled = input.enabled;
  if (input.priority !== undefined && Number.isFinite(Number(input.priority))) {
    next.priority = Math.max(1, Math.min(999, Math.round(Number(input.priority))));
  }
  if (input.application_id !== undefined || input.app_id !== undefined) {
    const appId = String(input.application_id ?? input.app_id ?? '').trim().slice(0, 80);
    next.application_id = appId;
    next.app_id_source = appId ? 'user' : '';
  }
  if (input.endpoint !== undefined) next.endpoint = String(input.endpoint || '').trim().slice(0, 500);
  if (input.model !== undefined) next.model = String(input.model || '').trim().slice(0, 160);
  if (input.video_model !== undefined) next.video_model = String(input.video_model || '').trim().slice(0, 160);
  if (input.method !== undefined) next.method = String(input.method || 'POST').toUpperCase().slice(0, 8);
  if (input.payload !== undefined) next.payload = String(input.payload || '').slice(0, 4000);
  if (input.timeout_ms !== undefined && Number.isFinite(Number(input.timeout_ms))) {
    next.timeout_ms = Math.max(3000, Math.min(60000, Math.round(Number(input.timeout_ms))));
  }
  if (input.headers && typeof input.headers === 'object') {
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(input.headers)) {
      const key = String(k || '').trim().slice(0, 80);
      if (key) headers[key] = String(v ?? '').slice(0, 500);
    }
    next.headers = headers;
  }
  if (input.use_admin_fallback !== undefined) next.use_admin_fallback = input.use_admin_fallback !== false;
  const token = String(input.access_key ?? input.token ?? input.api_key ?? '').trim();
  if (token) {
    if (token.length < 6) return { ok: false as const, error: 'token muito curto' };
    try {
      next.token_enc = await encryptUserSecret(token);
      next.token_hint = maskToken(token);
      next.token_source = 'user';
      next.use_admin_fallback = true;
    } catch (_) {
      return { ok: false as const, error: 'falha ao criptografar token no servidor' };
    }
  }
  if (input.clear_token === true) {
    next.token_enc = '';
    next.token_hint = '';
    next.token_source = '';
    next.use_admin_fallback = false;
  }
  const secret = String(input.secret_key ?? input.secret ?? input.secret_access_key ?? '').trim();
  if (secret) {
    if (secret.length < 6) return { ok: false as const, error: 'secret key muito curta' };
    try {
      next.secret_enc = await encryptUserSecret(secret);
      next.secret_hint = maskToken(secret);
      next.secret_source = 'user';
    } catch (_) {
      return { ok: false as const, error: 'falha ao criptografar secret key no servidor' };
    }
  }
  if (input.clear_secret === true) {
    next.secret_enc = '';
    next.secret_hint = '';
    next.secret_source = '';
  }
  next.updated_at = nowIso();
  cfg.providers[id] = next;
  // Ativar geracao automaticamente ao salvar um token de geracao? Nao: o usuario controla o toggle.
  const saved = await saveImageConfig(deviceId, clientId, cfg);
  if (!saved.ok) return saved;
  return { ok: true as const, provider: id, config: sanitizeImageConfig(cfg), drive_file: saved.path };
}

export async function deleteProviderConfig(deviceId: string, clientId: string, provider: string) {
  const id = cleanProviderId(provider);
  if (!id) return { ok: false as const, error: 'fornecedor obrigatorio' };
  const cfg = await loadImageConfig(deviceId, clientId);
  if (!cfg.providers[id]) return { ok: false as const, error: 'fornecedor nao configurado' };
  const def = catalogById(id);
  if (def && id !== 'custom') {
    const base = defaultProviderConfig(def);
    base.use_admin_fallback = false;
    base.updated_at = nowIso();
    cfg.providers[id] = base;
  } else {
    delete cfg.providers[id];
  }
  const saved = await saveImageConfig(deviceId, clientId, cfg);
  if (!saved.ok) return saved;
  return { ok: true as const, config: sanitizeImageConfig(cfg), drive_file: saved.path };
}

export async function updateImageSettings(deviceId: string, clientId: string, patch: Record<string, any>) {
  const cfg = await loadImageConfig(deviceId, clientId);
  const s: any = { ...cfg.settings };
  for (const k of ['search_enabled', 'generate_enabled', 'video_enabled', 'auto_mode']) {
    if (typeof patch[k] === 'boolean') s[k] = patch[k];
  }
  for (const k of ['max_results', 'max_bytes', 'timeout_ms']) {
    if (patch[k] !== undefined && Number.isFinite(Number(patch[k]))) s[k] = Number(patch[k]);
  }
  cfg.settings = normalizeImageConfig({ settings: s }).settings;
  const saved = await saveImageConfig(deviceId, clientId, cfg);
  if (!saved.ok) return saved;
  return { ok: true as const, config: sanitizeImageConfig(cfg), drive_file: saved.path };
}

export async function decryptProviderToken(p: ImageProviderConfig): Promise<string> {
  if (!p.token_enc) return '';
  try {
    return await decryptUserSecret(p.token_enc);
  } catch (_) {
    return '';
  }
}

export async function decryptProviderSecret(p: ImageProviderConfig): Promise<string> {
  if (!p.secret_enc) return '';
  try {
    return await decryptUserSecret(p.secret_enc);
  } catch (_) {
    return '';
  }
}

// ---------------------------------------------------------------------------
// Validacao de imagem e protecao SSRF
// ---------------------------------------------------------------------------
export function sniffImageMime(b: Uint8Array): string {
  if (!b || !b.length) return '';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b.length >= 2 && b[0] === 0x42 && b[1] === 0x4d) return 'image/bmp';
  return '';
}

export function normalizeImageMime(mime: string): string {
  const m = String(mime || '').toLowerCase().split(';')[0].trim();
  if (m === 'image/jpg') return 'image/jpeg';
  return IMAGE_MIME_RE.test(m) ? m : '';
}

export function imageExtension(mime: string): string {
  const m = normalizeImageMime(mime) || 'image/jpeg';
  if (m === 'image/png') return 'png';
  if (m === 'image/webp') return 'webp';
  if (m === 'image/gif') return 'gif';
  if (m === 'image/bmp') return 'bmp';
  return 'jpg';
}

export function sniffVideoMime(b: Uint8Array): string {
  if (!b || b.length < 12) return '';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm';
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    const brand = String.fromCharCode(b[8], b[9], b[10], b[11]);
    return brand === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  }
  if (b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53) return 'video/ogg';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x41 && b[9] === 0x56 && b[10] === 0x49 && b[11] === 0x20) return 'video/x-msvideo';
  if (b[0] === 0x00 && b[1] === 0x00 && b[2] === 0x01 && (b[3] === 0xba || b[3] === 0xb3)) return 'video/mpeg';
  return '';
}

export function normalizeVideoMime(mime: string): string {
  const m = String(mime || '').toLowerCase().split(';')[0].trim();
  return VIDEO_MIME_RE.test(m) ? m : '';
}

export function videoExtension(mime: string): string {
  const m = normalizeVideoMime(mime) || 'video/mp4';
  if (m === 'video/webm') return 'webm';
  if (m === 'video/quicktime') return 'mov';
  if (m === 'video/ogg') return 'ogv';
  if (m === 'video/x-msvideo') return 'avi';
  if (m === 'video/mpeg') return 'mpg';
  return 'mp4';
}

function isPrivateHost(hostRaw: string): boolean {
  const host = String(hostRaw || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host === '::1' || host === '0:0:0:0:0:0:0:1') return true;
  if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (m) {
    const a = Number(m[1]), b = Number(m[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  return false;
}

export function validateRemoteUrl(raw: string): { ok: true; url: URL } | { ok: false; error: string } {
  let u: URL;
  try {
    u = new URL(String(raw || '').trim());
  } catch (_) {
    return { ok: false, error: 'URL invalida' };
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, error: 'protocolo nao permitido' };
  if (u.protocol !== 'https:') return { ok: false, error: 'somente HTTPS e permitido' };
  if (isPrivateHost(u.hostname)) return { ok: false, error: 'host interno bloqueado' };
  return { ok: true, url: u };
}

export async function safeFetchImage(
  rawUrl: string,
  maxBytes = MAX_IMAGE_BYTES_DEFAULT,
  timeoutMs = 20000,
): Promise<{ ok: true; bytes: Uint8Array; mime: string; finalUrl: string } | { ok: false; error: string }> {
  let current = String(rawUrl || '').trim();
  for (let hop = 0; hop < 4; hop++) {
    const v = validateRemoteUrl(current);
    if (!v.ok) return { ok: false, error: v.error };
    let r: Response;
    try {
      r = await fetch(v.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'CanalQbImageEngine/1.0 (https://esp32.canalqb.com.br)',
          'Accept': 'image/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      return { ok: false, error: `falha ao baixar imagem: ${e instanceof Error ? e.message : String(e)}` };
    }
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location') || '';
      if (!loc) return { ok: false, error: `redirecionamento sem destino (HTTP ${r.status})` };
      try {
        current = new URL(loc, v.url).toString();
      } catch (_) {
        return { ok: false, error: 'redirecionamento invalido' };
      }
      continue;
    }
    if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
    const clen = Number(r.headers.get('content-length') || 0);
    if (clen > maxBytes) return { ok: false, error: `imagem muito grande (${Math.round(clen / 1024)} KB)` };
    let buf: Uint8Array;
    try {
      const ab = await r.arrayBuffer();
      buf = new Uint8Array(ab);
    } catch (e) {
      return { ok: false, error: `falha ao ler imagem: ${e instanceof Error ? e.message : String(e)}` };
    }
    if (!buf.length) return { ok: false, error: 'imagem vazia' };
    if (buf.length > maxBytes) return { ok: false, error: 'imagem muito grande' };
    const sniffed = sniffImageMime(buf);
    if (!sniffed) return { ok: false, error: 'arquivo nao e uma imagem valida (PNG/JPG/WEBP/GIF)' };
    return { ok: true, bytes: buf, mime: sniffed, finalUrl: v.url.toString() };
  }
  return { ok: false, error: 'redirecionamentos demais' };
}

export async function safeFetchVideo(
  rawUrl: string,
  maxBytes = MAX_VIDEO_BYTES_DEFAULT,
  timeoutMs = 45000,
): Promise<{ ok: true; bytes: Uint8Array; mime: string; finalUrl: string } | { ok: false; error: string }> {
  let current = String(rawUrl || '').trim();
  for (let hop = 0; hop < 4; hop++) {
    const v = validateRemoteUrl(current);
    if (!v.ok) return { ok: false, error: v.error };
    let r: Response;
    try {
      r = await fetch(v.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: {
          'User-Agent': 'CanalQbImageEngine/1.0 (https://esp32.canalqb.com.br)',
          'Accept': 'video/*,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      return { ok: false, error: `falha ao baixar video: ${e instanceof Error ? e.message : String(e)}` };
    }
    if (r.status >= 300 && r.status < 400) {
      const loc = r.headers.get('location') || '';
      if (!loc) return { ok: false, error: `redirecionamento sem destino (HTTP ${r.status})` };
      try {
        current = new URL(loc, v.url).toString();
      } catch (_) {
        return { ok: false, error: 'redirecionamento invalido' };
      }
      continue;
    }
    if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
    const clen = Number(r.headers.get('content-length') || 0);
    if (clen > maxBytes) return { ok: false, error: `video muito grande (${Math.round(clen / 1024)} KB)` };
    let buf: Uint8Array;
    try {
      const ab = await r.arrayBuffer();
      buf = new Uint8Array(ab);
    } catch (e) {
      return { ok: false, error: `falha ao ler video: ${e instanceof Error ? e.message : String(e)}` };
    }
    if (!buf.length) return { ok: false, error: 'video vazio' };
    if (buf.length > maxBytes) return { ok: false, error: 'video muito grande' };
    const sniffed = sniffVideoMime(buf);
    if (!sniffed) return { ok: false, error: 'arquivo nao e um video valido (MP4/WEBM/MOV/OGG/AVI)' };
    return { ok: true, bytes: buf, mime: sniffed, finalUrl: v.url.toString() };
  }
  return { ok: false, error: 'redirecionamentos demais' };
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x4000) {
    bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x4000)));
  }
  return btoa(bin);
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = String(b64 || '').replace(/^data:[^,]+,/, '').replace(/\s+/g, '');
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function slugify(s: string, max = 36) {
  return String(s || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, max) || 'imagem';
}

function stampCompact() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}_${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

export interface SavedImage {
  fileId: string;
  filename: string;
  folderId: string;
  path: string;
  mime: string;
  size: number;
}

export async function saveImageToDrive(
  deviceId: string,
  clientId: string,
  opts: {
    bytes: Uint8Array;
    mime: string;
    provider: string;
    title?: string;
    sourceUrl?: string;
    pageUrl?: string;
    author?: string;
    license?: string;
    generationModel?: string;
    conversationId?: string;
    messageId?: string;
    mediaType?: 'image' | 'video';
  },
): Promise<{ ok: true; saved: SavedImage } | { ok: false; error: string }> {
  const cid = cleanClientId(clientId);
  const st = await ensureDriveStructure(deviceId, cid);
  if (!st.ok) return { ok: false, error: `Google Drive obrigatorio: ${st.error}` };
  const drv = await getDriveAuth(deviceId, cid);
  if (!drv) return { ok: false, error: 'Google Drive nao conectado' };
  const mediaType = opts.mediaType === 'video' ? 'video' : 'image';
  const dirName = mediaType === 'video' ? 'videos' : 'imagens';
  const libId = await ensureSubfolder(drv, st.folder_id, 'biblioteca');
  if (!libId) return { ok: false, error: 'pasta CanalQb_AI/biblioteca indisponivel' };
  const imgDir = await ensureSubfolder(drv, libId, dirName);
  if (!imgDir) return { ok: false, error: `pasta CanalQb_AI/biblioteca/${dirName} indisponivel` };

  const mime = mediaType === 'video'
    ? (normalizeVideoMime(opts.mime) || 'video/mp4')
    : (normalizeImageMime(opts.mime) || 'image/jpeg');
  const ext = mediaType === 'video' ? videoExtension(mime) : imageExtension(mime);
  const base = `${stampCompact()}_${slugify(opts.provider, 18)}_${slugify(opts.title || (mediaType === 'video' ? 'video' : 'imagem'), 32)}`;
  const filename = `${base}.${ext}`;
  const up = await uploadDriveBinaryFile(drv, imgDir, filename, opts.bytes, mime);
  if (!up.ok || !up.id) return { ok: false, error: up.error || `falha ao salvar ${mediaType === 'video' ? 'video' : 'imagem'} no Drive` };

  const meta = [
    `${mediaType === 'video' ? 'Video' : 'Imagem'}: ${opts.title || filename}`,
    `Fornecedor: ${opts.provider || ''}`,
    opts.generationModel ? `Modelo: ${opts.generationModel}` : '',
    opts.author ? `Autor: ${opts.author}` : '',
    opts.license ? `Licenca: ${opts.license}` : '',
    opts.sourceUrl ? `URL original: ${opts.sourceUrl}` : '',
    opts.pageUrl ? `Pagina: ${opts.pageUrl}` : '',
    `MIME: ${mime}`,
    `Tamanho: ${opts.bytes.length} bytes`,
    `Salvo em: ${nowIso()}`,
  ].filter(Boolean).join('\n');
  try {
    await upsertDriveTextFile(drv, imgDir, `${base}.txt`, meta, 'text/plain');
  } catch (_) { /* metadados sao opcionais */ }

  const path = `CanalQb_AI/biblioteca/${dirName}/${filename}`;
  try {
    await db.from('media_files').insert({
      user_id: deviceId,
      client_id: cid,
      conversation_id: String(opts.conversationId || '').slice(0, 120),
      message_id: String(opts.messageId || '').slice(0, 120),
      media_type: mediaType,
      mime_type: mime,
      original_filename: filename,
      storage_path: path,
      drive_file_id: up.id,
      source_url: String(opts.sourceUrl || '').slice(0, 1000),
      source_provider: String(opts.provider || '').slice(0, 80),
      license: String(opts.license || '').slice(0, 200),
      attribution: String(opts.author || '').slice(0, 300),
      generation_provider: opts.generationModel ? String(opts.provider || '').slice(0, 80) : '',
      generation_model: String(opts.generationModel || '').slice(0, 160),
      file_size: opts.bytes.length,
      status: 'ready',
    });
  } catch (_) { /* tabela opcional antes da migracao */ }

  return {
    ok: true,
    saved: { fileId: up.id, filename, folderId: imgDir, path, mime, size: opts.bytes.length },
  };
}

export async function loadDriveImageBytes(
  deviceId: string,
  clientId: string,
  fileId: string,
): Promise<{ ok: true; bytes: Uint8Array; mime: string } | { ok: false; error: string }> {
  const cid = cleanClientId(clientId);
  const drv = await getDriveAuth(deviceId, cid);
  if (!drv) return { ok: false, error: 'Google Drive nao conectado' };
  try {
    const metaRes = await driveFetch(drv,
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size,trashed`,
      { headers: {} },
    );
    if (!metaRes.ok) return { ok: false, error: `HTTP ${metaRes.status}` };
    const meta = await metaRes.json().catch(() => null);
    if (!meta || meta.trashed) return { ok: false, error: 'arquivo indisponivel' };
    const size = Number(meta.size || 0);
    if (size > MAX_IMAGE_BYTES_DEFAULT) return { ok: false, error: 'imagem muito grande' };
    const binRes = await driveFetch(drv,
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
      { headers: {} },
    );
    if (!binRes.ok) return { ok: false, error: `HTTP ${binRes.status}` };
    const bytes = new Uint8Array(await binRes.arrayBuffer());
    const mime = sniffImageMime(bytes);
    if (!mime) return { ok: false, error: 'arquivo nao e uma imagem valida' };
    return { ok: true, bytes, mime };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export function extractImageMarkers(text: string): string[] {
  const ids: string[] = [];
  const re = new RegExp(IMAGE_MARKER_SRC, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(text || '')))) {
    if (m[1] && !ids.includes(m[1])) ids.push(m[1]);
  }
  return ids;
}

export function extractVideoMarkers(text: string): string[] {
  const ids: string[] = [];
  const re = new RegExp(VIDEO_MARKER_SRC, 'g');
  let m: RegExpExecArray | null;
  while ((m = re.exec(String(text || '')))) {
    if (m[1] && !ids.includes(m[1])) ids.push(m[1]);
  }
  return ids;
}

export function stripImageMarkers(text: string): string {
  return String(text || '')
    .replace(new RegExp(IMAGE_MARKER_SRC, 'g'), '')
    .replace(new RegExp(VIDEO_MARKER_SRC, 'g'), '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ---------------------------------------------------------------------------
// Provedores de pesquisa
// ---------------------------------------------------------------------------
interface ImageCandidate {
  url: string;
  pageUrl?: string;
  title?: string;
  author?: string;
  license?: string;
  width?: number;
  height?: number;
}

function stripHtml(s: unknown): string {
  return String(s || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJson(url: string, headers: Record<string, string>, timeoutMs: number) {
  const r = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await r.text();
  let j: any = null;
  try { j = JSON.parse(text); } catch (_) { j = null; }
  if (!r.ok) {
    const detail = j?.error?.message || j?.error || j?.message || text.slice(0, 160);
    throw new Error(`HTTP ${r.status}${detail ? ' - ' + String(detail).slice(0, 160) : ''}`);
  }
  if (!j) throw new Error('resposta nao e JSON');
  return j;
}

const BIRD_HINT_RE = /\b(papagaio|arara|periquito|calopsita|p[aá]ssaro|ave|coruja|[aá]guia|falcao|falcao|tucano|beija-flor|pinguim|pato|galinha|ganso|cisne|flamingo|pelicano|pombo|can[aá]rio|sabi[aá]|rouxinol|pica-pau|urubu|gavi[aã]o|corvo|pardal|andorinha|bem-te-vi|jo[aã]o-de-barro)\b/i;
const ANIMAL_HINT_RE = /\b(cachorro|c[aã]o|gato|le[aã]o|tigre|elefante|girafa|zebra|macaco|peixe|tartaruga|cobra|urso|lobo|raposa|coelho|cavalo|vaca|porco|ovelha|cabra|panda|golfinho|baleia|tubar[aã]o|inseto|borboleta|abelha|aranha|jacar[eé]|jacare|hipop[oó]tamo|rinoceronte|camelo|anta|capivara|on[cç]a)\b/i;

function wikimediaSearchTerm(query: string): string {
  const q = String(query || '').trim();
  if (BIRD_HINT_RE.test(q)) return `${q} ave`;
  if (ANIMAL_HINT_RE.test(q)) return `${q} animal`;
  return q;
}

async function searchWikimedia(query: string, limit: number, timeoutMs: number): Promise<ImageCandidate[]> {
  const n = Math.max(1, Math.min(8, limit + 2));
  const run = async (term: string) => {
    const url = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&generator=search' +
      `&gsrnamespace=6&gsrlimit=${n}&gsrsearch=${encodeURIComponent('filetype:bitmap ' + term)}` +
      '&prop=imageinfo&iiprop=url|mime|size|extmetadata&iiurlwidth=1280';
    const j = await fetchJson(url, { 'User-Agent': 'CanalQbImageEngine/1.0 (https://esp32.canalqb.com.br)' }, timeoutMs);
    return j?.query?.pages && typeof j.query.pages === 'object' ? Object.values(j.query.pages) : [];
  };
  const hinted = wikimediaSearchTerm(query);
  let pages = await run(hinted);
  if (!pages.length && hinted !== query) pages = await run(query);
  const out: ImageCandidate[] = [];
  for (const page of pages as any[]) {
    const info = Array.isArray(page?.imageinfo) ? page.imageinfo[0] : null;
    if (!info) continue;
    const mime = String(info.mime || '').toLowerCase();
    if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) continue;
    const u = String(info.thumburl || info.url || '');
    if (!u) continue;
    const em = info.extmetadata || {};
    out.push({
      url: u,
      pageUrl: String(info.descriptionurl || ''),
      title: stripHtml(em.ObjectName?.value || page.title || query).replace(/^File:/i, ''),
      author: stripHtml(em.Artist?.value || ''),
      license: stripHtml(em.LicenseShortName?.value || em.License?.value || 'Wikimedia Commons'),
      width: Number(info.thumbwidth || info.width || 0) || undefined,
      height: Number(info.thumbheight || info.height || 0) || undefined,
    });
  }
  return out;
}

// Intervalo minimo entre chamadas a Unsplash (protecao contra abusos).
export const UNSPLASH_MIN_INTERVAL_MS = 80_000;
let unsplashMemLastAt = 0;

async function claimUnsplashSlot(token: string): Promise<void> {
  const now = Date.now();
  const key = 'unsplash:' + (await sha256Hex(String(token || 'anonymous'))).slice(0, 32);
  const nowIso = new Date(now).toISOString();
  const cutoffIso = new Date(now - UNSPLASH_MIN_INTERVAL_MS).toISOString();
  const blocked = (lastMs: number) => {
    const waitMs = Math.max(0, UNSPLASH_MIN_INTERVAL_MS - (now - lastMs));
    if (waitMs > 0) {
      const secs = Math.max(1, Math.ceil(waitMs / 1000));
      throw new Error(`intervalo minimo de 80s entre usos da Unsplash; aguarde ${secs}s`);
    }
  };
  try {
    // Reserva atomica: so atualiza se o ultimo uso tiver mais de 80s.
    const upd = await db
      .from('provider_rate_limits')
      .update({ last_used_at: nowIso, updated_at: nowIso })
      .eq('key', key)
      .lte('last_used_at', cutoffIso)
      .select('last_used_at');
    if (upd.error) throw upd.error;
    if (Array.isArray(upd.data) && upd.data.length) {
      unsplashMemLastAt = now;
      return;
    }
    // Primeiro uso: tenta inserir a linha de controle.
    const ins = await db
      .from('provider_rate_limits')
      .insert({ key, provider: 'unsplash', last_used_at: nowIso, updated_at: nowIso })
      .select('last_used_at');
    if (!ins.error && Array.isArray(ins.data) && ins.data.length) {
      unsplashMemLastAt = now;
      return;
    }
    // Linha existente: verifica o ultimo uso e, se ja passou de 80s, reserva de novo.
    const cur = await db.from('provider_rate_limits').select('last_used_at').eq('key', key).maybeSingle();
    if (cur.error) throw cur.error;
    if (cur.data?.last_used_at) blocked(new Date(cur.data.last_used_at).getTime());
    const upd2 = await db
      .from('provider_rate_limits')
      .update({ last_used_at: nowIso, updated_at: nowIso })
      .eq('key', key)
      .lte('last_used_at', cutoffIso)
      .select('last_used_at');
    if (upd2.error) throw upd2.error;
    if (Array.isArray(upd2.data) && upd2.data.length) {
      unsplashMemLastAt = now;
      return;
    }
    throw new Error('intervalo minimo de 80s entre usos da Unsplash; aguarde alguns segundos');
  } catch (e) {
    if (e instanceof Error && /intervalo minimo/.test(e.message)) throw e;
    // Se o banco estiver indisponivel, mantem a protecao em memoria do worker.
    if (unsplashMemLastAt) blocked(unsplashMemLastAt);
    unsplashMemLastAt = now;
  }
}

async function searchUnsplash(query: string, token: string, limit: number, timeoutMs: number): Promise<ImageCandidate[]> {
  await claimUnsplashSlot(token);
  const url = `https://api.unsplash.com/search/photos?query=${encodeURIComponent(query)}&per_page=${Math.max(1, Math.min(8, limit))}&content_filter=high`;
  let j: any;
  try {
    j = await fetchJson(url, { Authorization: `Client-ID ${token}`, 'Accept-Version': 'v1' }, timeoutMs);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/HTTP 40[13]/.test(msg)) {
      throw new Error(`Access Key da Unsplash recusada ou limite demo atingido: ${msg}`);
    }
    throw e;
  }
  const out: ImageCandidate[] = [];
  for (const it of j?.results || []) {
    const u = String(it?.urls?.regular || it?.urls?.full || it?.urls?.small || '');
    if (!u) continue;
    out.push({
      url: u,
      pageUrl: String(it?.links?.html || ''),
      title: String(it?.alt_description || it?.description || query).slice(0, 160),
      author: String(it?.user?.name || ''),
      license: 'Unsplash License (atribuicao recomendada)',
      width: Number(it?.width || 0) || undefined,
      height: Number(it?.height || 0) || undefined,
    });
  }
  return out;
}

async function searchPixabay(query: string, token: string, limit: number, timeoutMs: number): Promise<ImageCandidate[]> {
  const url = `https://pixabay.com/api/?key=${encodeURIComponent(token)}&q=${encodeURIComponent(query)}&image_type=photo&per_page=${Math.max(3, Math.min(8, limit))}&safesearch=true`;
  const j = await fetchJson(url, {}, timeoutMs);
  const out: ImageCandidate[] = [];
  for (const it of j?.hits || []) {
    const u = String(it?.largeImageURL || it?.webformatURL || '');
    if (!u) continue;
    out.push({
      url: u,
      pageUrl: String(it?.pageURL || ''),
      title: String(it?.tags || query).slice(0, 160),
      author: String(it?.user || ''),
      license: 'Pixabay Content License',
      width: Number(it?.imageWidth || 0) || undefined,
      height: Number(it?.imageHeight || 0) || undefined,
    });
  }
  return out;
}

async function searchBrave(query: string, token: string, limit: number, timeoutMs: number): Promise<ImageCandidate[]> {
  const url = `https://api.search.brave.com/res/v1/images/search?q=${encodeURIComponent(query)}&count=${Math.max(1, Math.min(8, limit))}&safesearch=strict`;
  const j = await fetchJson(url, { 'X-Subscription-Token': token }, timeoutMs);
  const out: ImageCandidate[] = [];
  for (const it of j?.results || []) {
    const u = String(it?.properties?.url || it?.thumbnail?.src || '');
    if (!u) continue;
    out.push({
      url: u,
      pageUrl: String(it?.url || ''),
      title: String(it?.title || query).slice(0, 160),
      author: String(it?.source || it?.meta_url?.hostname || ''),
      license: 'Conforme o site de origem',
    });
  }
  return out;
}

async function searchSerpApi(query: string, token: string, limit: number, timeoutMs: number): Promise<ImageCandidate[]> {
  const url = `https://serpapi.com/search.json?engine=google_images&q=${encodeURIComponent(query)}&num=${Math.max(1, Math.min(8, limit))}&safe=active&api_key=${encodeURIComponent(token)}`;
  const j = await fetchJson(url, {}, timeoutMs);
  const out: ImageCandidate[] = [];
  for (const it of j?.images_results || []) {
    const u = String(it?.original || it?.thumbnail || '');
    if (!u) continue;
    out.push({
      url: u,
      pageUrl: String(it?.link || ''),
      title: String(it?.title || query).slice(0, 160),
      author: String(it?.source || ''),
      license: 'Conforme o site de origem',
      width: Number(it?.original_width || 0) || undefined,
      height: Number(it?.original_height || 0) || undefined,
    });
  }
  return out;
}

async function searchWithProvider(
  id: string,
  token: string,
  p: ImageProviderConfig,
  query: string,
  limit: number,
  timeoutMs: number,
): Promise<ImageCandidate[]> {
  const to = Math.max(5000, Math.min(30000, p.timeout_ms || timeoutMs || 15000));
  if (id === 'wikimedia') return await searchWikimedia(query, limit, to);
  if (id === 'unsplash') return await searchUnsplash(query, token, limit, to);
  if (id === 'pixabay') return await searchPixabay(query, token, limit, to);
  if (id === 'brave') return await searchBrave(query, token, limit, to);
  if (id === 'serpapi') return await searchSerpApi(query, token, limit, to);
  throw new Error('fornecedor de pesquisa nao suportado');
}

// ---------------------------------------------------------------------------
// Provedores de geracao
// ---------------------------------------------------------------------------
interface GenRaw {
  bytes?: Uint8Array;
  url?: string;
  mime?: string;
  model?: string;
}

function flattenUrls(v: any): string[] {
  const out: string[] = [];
  const walk = (x: any) => {
    if (!x) return;
    if (typeof x === 'string') {
      if (/^https?:\/\//i.test(x)) out.push(x);
      return;
    }
    if (Array.isArray(x)) { for (const i of x) walk(i); return; }
    if (typeof x === 'object') {
      for (const k of ['url', 'image', 'image_url', 'sample', 'output', 'video', 'video_url', 'videoUrl', 'file', 'files']) {
        if (x[k]) walk(x[k]);
      }
    }
  };
  walk(v);
  return out;
}

function findB64Deep(v: any): string {
  let found = '';
  const walk = (x: any, depth: number) => {
    if (found || !x || depth > 5) return;
    if (typeof x === 'string') {
      if (x.length > 200 && /^[A-Za-z0-9+/=\s]+$/.test(x.slice(0, 200))) found = x;
      return;
    }
    if (Array.isArray(x)) { for (const i of x) walk(i, depth + 1); return; }
    if (typeof x === 'object') {
      for (const k of ['b64_json', 'base64', 'image_base64', 'imageBase64', 'video_base64', 'videoBase64', 'data']) {
        if (typeof x[k] === 'string' && x[k].length > 200) { found = x[k]; return; }
      }
      for (const val of Object.values(x)) walk(val, depth + 1);
    }
  };
  walk(v, 0);
  return found;
}

interface HfProviderRoute {
  provider: string;
  providerId: string;
  status: string;
  task: string;
}

const hfMappingCache = new Map<string, { at: number; routes: HfProviderRoute[] }>();
const HF_MAPPING_TTL_MS = 10 * 60 * 1000;
const HF_PROVIDER_PREF = ['hf-inference', 'fal-ai', 'replicate', 'wavespeed'];
const HF_FALLBACK_ROUTES: Record<string, HfProviderRoute[]> = {
  'black-forest-labs/FLUX.1-schnell': [
    { provider: 'fal-ai', providerId: 'fal-ai/flux/schnell', status: 'live', task: 'text-to-image' },
    { provider: 'replicate', providerId: 'black-forest-labs/flux-schnell', status: 'live', task: 'text-to-image' },
  ],
  'black-forest-labs/FLUX.1-dev': [
    { provider: 'fal-ai', providerId: 'fal-ai/flux/dev', status: 'live', task: 'text-to-image' },
    { provider: 'replicate', providerId: 'black-forest-labs/flux-dev', status: 'live', task: 'text-to-image' },
  ],
  'stabilityai/stable-diffusion-3-medium-diffusers': [
    { provider: 'hf-inference', providerId: 'stabilityai/stable-diffusion-3-medium-diffusers', status: 'live', task: 'text-to-image' },
  ],
};

function hfNormalizeRoutes(payload: any): HfProviderRoute[] {
  const raw = payload?.inferenceProviderMapping;
  const entries: [string, any][] = Array.isArray(raw)
    ? raw.map((x: any) => [String(x?.provider || ''), x] as [string, any])
    : (raw && typeof raw === 'object' ? Object.entries(raw) : []);
  const out: HfProviderRoute[] = [];
  for (const [provider, m] of entries) {
    const p = String(provider || m?.provider || '').trim().toLowerCase();
    const providerId = String(m?.providerId || m?.provider_id || '').trim();
    const status = String(m?.status || '').trim().toLowerCase();
    const task = String(m?.task || '').trim().toLowerCase();
    if (!p || !providerId) continue;
    if (status && status !== 'live') continue;
    if (task && task !== 'text-to-image') continue;
    out.push({ provider: p, providerId, status, task });
  }
  out.sort((a, b) => {
    const ia = HF_PROVIDER_PREF.indexOf(a.provider);
    const ib = HF_PROVIDER_PREF.indexOf(b.provider);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return out;
}

async function hfProviderRoutes(model: string, token: string): Promise<HfProviderRoute[]> {
  const hit = hfMappingCache.get(model);
  if (hit && Date.now() - hit.at < HF_MAPPING_TTL_MS) return hit.routes;
  const url = `https://huggingface.co/api/models/${model.split('/').map(encodeURIComponent).join('/')}?expand[]=inferenceProviderMapping`;
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token && token.startsWith('hf_')) headers.Authorization = `Bearer ${token}`;
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (r.ok) {
      const j = await r.json().catch(() => null);
      const routes = hfNormalizeRoutes(j);
      if (routes.length) {
        hfMappingCache.set(model, { at: Date.now(), routes });
        return routes;
      }
    }
  } catch (_) { /* usa fallback local */ }
  return HF_FALLBACK_ROUTES[model] || [];
}

async function hfReadImageResponse(r: Response, model: string, providerLabel: string): Promise<GenRaw> {
  const ct = (r.headers.get('content-type') || '').toLowerCase();
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(`Hugging Face HTTP ${r.status}${t ? ' - ' + t.slice(0, 200) : ''}`);
  }
  if (ct.startsWith('image/')) {
    const bytes = new Uint8Array(await r.arrayBuffer());
    return { bytes, mime: sniffImageMime(bytes) || normalizeImageMime(ct.split(';')[0]) || 'image/png', model };
  }
  const j = await r.json().catch(() => null);
  const b64 = findB64Deep(j);
  if (b64) {
    const bytes = base64ToBytes(b64);
    return { bytes, mime: sniffImageMime(bytes) || 'image/jpeg', model };
  }
  const urls = flattenUrls(j);
  if (urls.length) return { url: urls[0], model };
  const err = j?.error || j?.detail || j?.message || '';
  throw new Error(`Hugging Face (${providerLabel}) nao retornou imagem${err ? ': ' + String(typeof err === 'string' ? err : JSON.stringify(err)).slice(0, 200) : ''}`);
}

async function hfCallInference(model: string, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const url = `https://router.huggingface.co/hf-inference/models/${model}`;
  const r = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'image/png,image/jpeg,image/webp,*/*',
    },
    body: JSON.stringify({ inputs: prompt, parameters: { width: 1024, height: 1024 } }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  return await hfReadImageResponse(r, model, 'hf-inference');
}

async function hfCallFalRouter(providerId: string, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const url = `https://router.huggingface.co/fal-ai/${providerId}?_subdomain=queue`;
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const r = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt, image_size: 'landscape_16_9', num_images: 1 }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = j?.detail || j?.error || '';
    throw new Error(`Hugging Face fal-ai HTTP ${r.status}${detail ? ' - ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 200) : ''}`);
  }
  let result: any = j;
  const responseUrl = String(j?.response_url || '');
  if (responseUrl) {
    let modelPath = '';
    try { modelPath = new URL(responseUrl).pathname; } catch (_) { modelPath = ''; }
    if (modelPath) {
      const base = 'https://router.huggingface.co/fal-ai';
      const statusUrl = `${base}${modelPath}/status?_subdomain=queue`;
      const resultUrl = `${base}${modelPath}?_subdomain=queue`;
      let status = String(j?.status || '').toUpperCase();
      for (let i = 0; i < 30 && status !== 'COMPLETED'; i++) {
        await new Promise((res) => setTimeout(res, 1000));
        const sr = await fetch(statusUrl, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
        const sj = await sr.json().catch(() => null);
        if (!sr.ok) throw new Error(`Hugging Face fal-ai HTTP ${sr.status} - status`);
        status = String(sj?.status || '').toUpperCase();
        if (status === 'FAILED' || status === 'ERROR') {
          throw new Error('Hugging Face fal-ai: ' + String(sj?.error || status).slice(0, 200));
        }
      }
      if (status !== 'COMPLETED') throw new Error('Hugging Face fal-ai: tempo esgotado aguardando a imagem');
      const rr = await fetch(resultUrl, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
      result = await rr.json().catch(() => null);
      if (!rr.ok) throw new Error(`Hugging Face fal-ai HTTP ${rr.status} - resultado`);
    }
  }
  const u = result?.images?.[0]?.url || result?.image?.url || result?.data?.images?.[0]?.url || flattenUrls(result)[0] || '';
  if (!u) throw new Error('Hugging Face fal-ai nao retornou URL da imagem');
  return { url: String(u), model: providerId };
}

async function hfCallReplicateRouter(providerId: string, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const url = `https://router.huggingface.co/replicate/v1/models/${providerId}/predictions`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Prefer: 'wait',
  };
  const r = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ input: { prompt, num_outputs: 1, aspect_ratio: '16:9' } }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = j?.detail || j?.error || '';
    throw new Error(`Hugging Face replicate HTTP ${r.status}${detail ? ' - ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 200) : ''}`);
  }
  let urls = flattenUrls(j?.output);
  if (!urls.length && j?.urls?.get) {
    let pollUrl = String(j.urls.get);
    try {
      const u = new URL(pollUrl);
      if (u.host === 'api.replicate.com') pollUrl = 'https://router.huggingface.co/replicate' + u.pathname + u.search;
    } catch (_) { /* usa a URL como veio */ }
    for (let i = 0; i < 30; i++) {
      await new Promise((res) => setTimeout(res, 1000));
      const pr = await fetch(pollUrl, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
      const pj = await pr.json().catch(() => null);
      if (!pr.ok) throw new Error(`Hugging Face replicate HTTP ${pr.status} - poll`);
      if (pj?.status === 'succeeded') { urls = flattenUrls(pj.output); break; }
      if (pj?.status === 'failed' || pj?.status === 'canceled') {
        throw new Error('Hugging Face replicate: ' + String(pj?.error || pj?.status).slice(0, 200));
      }
    }
  }
  if (!urls.length) throw new Error('Hugging Face replicate nao retornou imagem');
  return { url: urls[0], model: providerId };
}

async function hfCallWavespeedRouter(providerId: string, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const url = `https://router.huggingface.co/wavespeed/api/v3/${providerId}`;
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const r = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ prompt }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = j?.detail || j?.error || j?.message || '';
    throw new Error(`Hugging Face wavespeed HTTP ${r.status}${detail ? ' - ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 200) : ''}`);
  }
  let data: any = j?.data || j;
  const getUrl = String(data?.urls?.get || '');
  if (getUrl) {
    let pollUrl = getUrl;
    try {
      const u = new URL(getUrl);
      pollUrl = 'https://router.huggingface.co/wavespeed' + u.pathname;
    } catch (_) { /* usa a URL como veio */ }
    for (let i = 0; i < 30; i++) {
      const st = String(data?.status || '').toLowerCase();
      if (st === 'completed') break;
      if (st === 'failed' || st === 'error') {
        throw new Error('Hugging Face wavespeed: ' + String(data?.error || st).slice(0, 200));
      }
      await new Promise((res) => setTimeout(res, 1000));
      const pr = await fetch(pollUrl, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15000) });
      const pj = await pr.json().catch(() => null);
      if (!pr.ok) throw new Error(`Hugging Face wavespeed HTTP ${pr.status} - poll`);
      data = pj?.data || pj;
    }
  }
  const st = String(data?.status || '').toLowerCase();
  if (st && st !== 'completed') throw new Error('Hugging Face wavespeed: tempo esgotado aguardando a imagem');
  const u = data?.outputs?.[0] || data?.outputs?.images?.[0] || flattenUrls(data)[0] || '';
  if (!u) throw new Error('Hugging Face wavespeed nao retornou imagem');
  return { url: String(u), model: providerId };
}

async function genHuggingFace(p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const model = p.model || 'black-forest-labs/FLUX.1-schnell';
  if (p.endpoint) {
    // Endpoint personalizado: mantem o formato legado {inputs, parameters}.
    const v = validateRemoteUrl(p.endpoint);
    if (!v.ok) throw new Error(v.error);
    const r = await fetch(v.url.toString(), {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'image/png,image/jpeg,image/webp,*/*',
      },
      body: JSON.stringify({ inputs: prompt, parameters: { width: 1024, height: 1024 } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return await hfReadImageResponse(r, model, 'endpoint');
  }
  const routes = await hfProviderRoutes(model, token);
  if (!routes.length) {
    // Ultimo recurso: hf-inference direto (modelos descontinuados podem responder HTTP 410).
    return await hfCallInference(model, token, prompt, timeoutMs);
  }
  let lastErr = '';
  for (const route of routes) {
    try {
      if (route.provider === 'hf-inference') return await hfCallInference(route.providerId || model, token, prompt, timeoutMs);
      if (route.provider === 'fal-ai') return await hfCallFalRouter(route.providerId, token, prompt, timeoutMs);
      if (route.provider === 'replicate') return await hfCallReplicateRouter(route.providerId, token, prompt, timeoutMs);
      if (route.provider === 'wavespeed') return await hfCallWavespeedRouter(route.providerId, token, prompt, timeoutMs);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      lastErr = msg;
      if (isAuthError(msg)) throw e;
      // Modelo nao suportado/descontinuado naquele provedor (404/410/422): tenta o proximo roteamento.
    }
  }
  throw new Error(lastErr || 'Hugging Face nao retornou imagem');
}

async function genGemini(p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const model = p.model || 'gemini-2.5-flash-image';
  const url = p.endpoint || `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const v = validateRemoteUrl(url);
  if (!v.ok) throw new Error(v.error);
  const r = await fetch(v.url.toString(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': token },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    throw new Error(`Gemini HTTP ${r.status}${j?.error?.message ? ' - ' + String(j.error.message).slice(0, 160) : ''}`);
  }
  const parts = j?.candidates?.[0]?.content?.parts || [];
  for (const part of parts) {
    const inline = part?.inlineData || part?.inline_data;
    if (inline?.data) {
      return {
        bytes: base64ToBytes(String(inline.data)),
        mime: String(inline.mimeType || inline.mime_type || 'image/png'),
        model,
      };
    }
  }
  const txt = parts.map((x: any) => x?.text || '').filter(Boolean).join(' ').slice(0, 200);
  throw new Error('Gemini nao retornou imagem' + (txt ? ': ' + txt : ''));
}

async function genFal(p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const model = p.model || 'fal-ai/flux/schnell';
  const url = p.endpoint || `https://fal.run/${model}`;
  const v = validateRemoteUrl(url);
  if (!v.ok) throw new Error(v.error);
  const r = await fetch(v.url.toString(), {
    method: 'POST',
    headers: { Authorization: `Key ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, image_size: 'landscape_16_9', num_images: 1, enable_safety_checker: true }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = j?.detail || j?.error || '';
    throw new Error(`fal.ai HTTP ${r.status}${detail ? ' - ' + String(detail).slice(0, 160) : ''}`);
  }
  const u = j?.images?.[0]?.url || j?.data?.images?.[0]?.url || j?.image?.url || '';
  if (!u) throw new Error('fal.ai nao retornou URL da imagem');
  return { url: String(u), model };
}

async function genReplicate(p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const model = p.model || 'black-forest-labs/flux-schnell';
  const url = p.endpoint || `https://api.replicate.com/v1/models/${model}/predictions`;
  const v = validateRemoteUrl(url);
  if (!v.ok) throw new Error(v.error);
  const r = await fetch(v.url.toString(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'wait' },
    body: JSON.stringify({ input: { prompt, num_outputs: 1, aspect_ratio: '16:9' } }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  let j = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = j?.detail || j?.error || '';
    throw new Error(`Replicate HTTP ${r.status}${detail ? ' - ' + String(detail).slice(0, 160) : ''}`);
  }
  let urls = flattenUrls(j?.output);
  if (!urls.length && j?.urls?.get) {
    for (let i = 0; i < 20; i++) {
      await new Promise((res) => setTimeout(res, 1200));
      const pr = await fetch(String(j.urls.get), {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15000),
      });
      const pj = await pr.json().catch(() => null);
      if (pj?.status === 'succeeded') { urls = flattenUrls(pj.output); break; }
      if (pj?.status === 'failed' || pj?.status === 'canceled') throw new Error('Replicate: ' + String(pj?.error || pj?.status).slice(0, 160));
    }
  }
  if (!urls.length) throw new Error('Replicate nao retornou imagem');
  return { url: urls[0], model };
}

async function genBfl(p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const model = p.model || 'flux-schnell';
  const url = p.endpoint || `https://api.bfl.ai/v1/${model}`;
  const v = validateRemoteUrl(url);
  if (!v.ok) throw new Error(v.error);
  const r = await fetch(v.url.toString(), {
    method: 'POST',
    headers: { 'x-key': token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, width: 1024, height: 1024 }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = j?.detail || j?.error || '';
    throw new Error(`BFL HTTP ${r.status}${detail ? ' - ' + String(detail).slice(0, 160) : ''}`);
  }
  const pollUrl = String(j?.polling_url || (j?.id ? `https://api.bfl.ai/v1/get_result?id=${encodeURIComponent(j.id)}` : ''));
  if (!pollUrl) throw new Error('BFL nao retornou polling_url');
  for (let i = 0; i < 20; i++) {
    await new Promise((res) => setTimeout(res, 1200));
    const pr = await fetch(pollUrl, { headers: { 'x-key': token }, signal: AbortSignal.timeout(15000) });
    const pj = await pr.json().catch(() => null);
    const st = String(pj?.status || '').toLowerCase();
    if (st === 'ready') {
      const u = pj?.result?.sample || pj?.result?.image || '';
      if (u) return { url: String(u), model };
      throw new Error('BFL pronto sem URL de imagem');
    }
    if (st === 'error' || st === 'failed' || st === 'content_moderated') {
      throw new Error('BFL: ' + String(pj?.result?.error || st).slice(0, 160));
    }
  }
  throw new Error('BFL: tempo esgotado aguardando a imagem');
}

async function genCustom(p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  if (!p.endpoint) throw new Error('endpoint personalizado nao configurado');
  const v = validateRemoteUrl(p.endpoint);
  if (!v.ok) throw new Error(v.error);
  const method = (p.method || 'POST').toUpperCase();
  const headers: Record<string, string> = { ...(p.headers || {}) };
  const hasAuth = Object.keys(headers).some((k) => k.toLowerCase() === 'authorization');
  if (token && !hasAuth) headers['Authorization'] = `Bearer ${token}`;
  let url = v.url.toString();
  let body: string | undefined;
  if (method === 'GET' || method === 'HEAD') {
    url += (url.includes('?') ? '&' : '?') + 'prompt=' + encodeURIComponent(prompt);
  } else {
    const tpl = p.payload || '{"prompt":"{{prompt}}"}';
    body = tpl.replace(/\{\{prompt\}\}/g, JSON.stringify(prompt).slice(1, -1));
    if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/json';
  }
  const r = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(timeoutMs) });
  const ct = (r.headers.get('content-type') || '').toLowerCase();
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(`HTTP ${r.status}${t ? ' - ' + t.slice(0, 160) : ''}`);
  }
  if (ct.startsWith('image/')) {
    return { bytes: new Uint8Array(await r.arrayBuffer()), mime: ct.split(';')[0], model: p.model || 'custom' };
  }
  const text = await r.text();
  let j: any = null;
  try { j = JSON.parse(text); } catch (_) { j = null; }
  if (!j) throw new Error('resposta personalizada nao e imagem nem JSON');
  const b64 = findB64Deep(j);
  if (b64) return { bytes: base64ToBytes(b64), model: p.model || 'custom' };
  const urls = flattenUrls(j);
  if (urls.length) return { url: urls[0], model: p.model || 'custom' };
  throw new Error('nao foi possivel extrair imagem da resposta personalizada');
}

export interface ImageGenOptions {
  width?: number;
  height?: number;
  aspectRatio?: string;
  negativePrompt?: string;
  providerPolicy?: 'free_only' | 'free_preferred' | 'user_selected';
  allowPaid?: boolean;
  bypassEnabledCheck?: boolean;
  saveTitle?: string;
  timeoutMs?: number;
}

export interface ThumbnailPromptItem {
  key: string;
  aspectRatio: string;
  width: number;
  height: number;
  uso: string;
  prompt: string;
  negativePrompt: string;
}

/** Converte aspectRatio (ex.: 16:9, 9:16, 1:1, 4:5, 1.91:1, 2:3) em dimensoes
 *  multiplas de 64 (max 1024) compativeis com Cloudflare, Pollinations e AI Horde. */
export function resolveDimsFromAspect(aspectRatio?: string, width?: number, height?: number): { width: number; height: number } {
  if (width && height && width >= 256 && height >= 256) {
    const clamp64 = (n: number) => Math.max(256, Math.min(1024, Math.round(n / 64) * 64));
    return { width: clamp64(width), height: clamp64(height) };
  }
  const ar = String(aspectRatio || '').trim().toLowerCase();
  if (ar === '16:9' || ar === '16x9') return { width: 1024, height: 576 };
  if (ar === '9:16' || ar === '9x16') return { width: 576, height: 1024 };
  if (ar === '4:5' || ar === '4x5') return { width: 768, height: 960 };
  if (ar === '1.91:1' || ar === '191x1' || ar === '1.91x1') return { width: 1024, height: 576 };
  if (ar === '2:3' || ar === '2x3') return { width: 640, height: 960 };
  return { width: 1024, height: 1024 };
}

/** Extrai todos os prompts de imagem de um JSON de thumbnails (Master Rules 9.6)
 *  para geracao automatica logo apos criar o post. */
export function extractThumbnailPrompts(jsonText: string): ThumbnailPromptItem[] {
  let obj: any = null;
  try {
    obj = JSON.parse(String(jsonText || '').trim());
  } catch (_) {
    return [];
  }
  if (!obj || typeof obj !== 'object') return [];
  const root = (obj.canalqb_thumbnails && typeof obj.canalqb_thumbnails === 'object')
    ? obj.canalqb_thumbnails
    : obj;
  const preferredOrder = ['formato_16x9', 'formato_1x1', 'formato_9x16', 'formato_4x5', 'formato_191x1', 'formato_2x3'];
  const keys = [
    ...preferredOrder.filter((k) => root[k] && typeof root[k] === 'object'),
    ...Object.keys(root).filter((k) => !preferredOrder.includes(k) && root[k] && typeof root[k] === 'object' && root[k].prompt),
  ];
  const out: ThumbnailPromptItem[] = [];
  for (const k of keys) {
    const item = root[k];
    const prompt = String(item?.prompt || '').trim();
    if (!prompt || prompt.length < 8) continue;
    const ar = String(item?.aspectRatio || item?.aspect_ratio || k.replace(/^formato_/i, '').replace('x', ':')).trim();
    const dims = resolveDimsFromAspect(ar);
    out.push({
      key: k,
      aspectRatio: ar || '1:1',
      width: dims.width,
      height: dims.height,
      uso: String(item?.uso || k).trim().slice(0, 80),
      prompt: prompt.slice(0, 800),
      negativePrompt: String(item?.negativePrompt || item?.negative_prompt || '').trim().slice(0, 400),
    });
  }
  return out;
}

async function genCloudflare(
  p: ImageProviderConfig,
  token: string,
  prompt: string,
  timeoutMs: number,
  opts?: ImageGenOptions,
): Promise<GenRaw> {
  const accountId = String(p.application_id || '').trim();
  if (!accountId) throw new Error('Cloudflare Account ID nao configurado');
  const model = p.model || '@cf/black-forest-labs/flux-1-schnell';
  const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`;
  const v = validateRemoteUrl(url);
  if (!v.ok) throw new Error(v.error);
  const dims = resolveDimsFromAspect(opts?.aspectRatio, opts?.width, opts?.height);
  const body: Record<string, any> = { prompt };
  if (model.includes('flux-1-schnell')) {
    body.steps = 4;
  } else {
    body.width = dims.width;
    body.height = dims.height;
    if (opts?.negativePrompt) body.negative_prompt = opts.negativePrompt;
  }
  const r = await fetch(v.url.toString(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.success) {
    const detail = j?.errors?.[0]?.message || j?.error || j?.messages?.[0]?.message || '';
    throw new Error(`Cloudflare HTTP ${r.status}${detail ? ' - ' + String(detail).slice(0, 160) : ''}`);
  }
  const img = typeof j?.result === 'string' ? j.result : (j?.result?.image || '');
  if (!img) throw new Error('Cloudflare nao retornou imagem');
  const bytes = base64ToBytes(String(img));
  return { bytes, mime: sniffImageMime(bytes) || 'image/jpeg', model };
}

async function genPollinations(
  p: ImageProviderConfig,
  token: string,
  prompt: string,
  timeoutMs: number,
  opts?: ImageGenOptions,
): Promise<GenRaw> {
  const model = p.model || 'flux';
  const dims = resolveDimsFromAspect(opts?.aspectRatio, opts?.width, opts?.height);
  const query = `model=${encodeURIComponent(model)}&width=${dims.width}&height=${dims.height}&nologo=true`;
  const modern = { url: `https://gen.pollinations.ai/image/${encodeURIComponent(prompt)}?${query}`, auth: true };
  const legacy = { url: `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${query}`, auth: false };
  // Sem token, a rota gratuita image.pollinations.ai responde sem 401; com token, tenta gen primeiro.
  const attempts: { url: string; auth: boolean }[] = token ? [modern, legacy] : [legacy, modern];
  let lastErr = '';
  for (const a of attempts) {
    const v = validateRemoteUrl(a.url);
    if (!v.ok) { lastErr = v.error; continue; }
    try {
      const headers: Record<string, string> = { Accept: 'image/png,image/jpeg,image/webp,*/*' };
      if (a.auth && token) headers.Authorization = `Bearer ${token}`;
      const r = await fetch(v.url.toString(), { method: 'GET', headers, signal: AbortSignal.timeout(timeoutMs) });
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (r.ok && ct.startsWith('image/')) {
        const bytes = new Uint8Array(await r.arrayBuffer());
        const mime = sniffImageMime(bytes) || normalizeImageMime(ct.split(';')[0]) || '';
        if (mime) return { bytes, mime, model };
        lastErr = 'Pollinations retornou dados que nao sao imagem';
        continue;
      }
      const t = await r.text().catch(() => '');
      lastErr = `Pollinations HTTP ${r.status}${t ? ' - ' + t.slice(0, 160) : ''}`;
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(lastErr || 'Pollinations nao retornou imagem');
}

async function genAiHorde(
  p: ImageProviderConfig,
  token: string,
  prompt: string,
  timeoutMs: number,
  opts?: ImageGenOptions,
): Promise<GenRaw> {
  const apiKey = token || '0000000000';
  const model = p.model || 'AlbedoBase XL (SDXL)';
  // Chave anonima do AI Horde tem limite pratico de 512x512 sem kudos extras; chave propria aceita ate 1024.
  const rawDims = resolveDimsFromAspect(opts?.aspectRatio, opts?.width, opts?.height);
  const maxSide = token ? 1024 : 512;
  const scale = Math.min(1, maxSide / Math.max(rawDims.width, rawDims.height));
  const clamp64 = (n: number) => Math.max(256, Math.min(maxSide, Math.round((n * scale) / 64) * 64));
  const width = clamp64(rawDims.width);
  const height = clamp64(rawDims.height);
  const fullPrompt = opts?.negativePrompt ? `${prompt} ### ${opts.negativePrompt}` : prompt;
  const hdrs = {
    'Content-Type': 'application/json',
    apikey: apiKey,
    'Client-Agent': 'CanalQb-ESP32:1.0',
  };
  const submitTimeout = Math.max(3000, Math.min(15000, timeoutMs));
  const pollTimeout = Math.max(3000, Math.min(10000, timeoutMs));
  const statusTimeout = Math.max(3000, Math.min(12000, timeoutMs));
  const submit = await fetch('https://aihorde.net/api/v2/generate/async', {
    method: 'POST',
    headers: hdrs,
    body: JSON.stringify({
      prompt: fullPrompt,
      params: { width, height, steps: 20, n: 1 },
      nsfw: false,
      censor_nsfw: true,
      r2: true,
      models: [model],
    }),
    signal: AbortSignal.timeout(submitTimeout),
  });
  const sj = await submit.json().catch(() => null);
  if (!submit.ok || !sj?.id) {
    throw new Error(`AI Horde HTTP ${submit.status}${sj?.message ? ' - ' + String(sj.message).slice(0, 160) : ''}`);
  }
  const jobId = String(sj.id);
  const deadline = Date.now() + Math.min(45000, Math.max(5000, timeoutMs));
  while (Date.now() < deadline) {
    await new Promise((res) => setTimeout(res, 2500));
    const chk = await fetch(`https://aihorde.net/api/v2/generate/check/${encodeURIComponent(jobId)}`, {
      headers: { 'Client-Agent': 'CanalQb-ESP32:1.0' },
      signal: AbortSignal.timeout(pollTimeout),
    });
    const cj = await chk.json().catch(() => null);
    if (cj?.faulted) throw new Error('AI Horde falhou na fila');
    if (cj?.done) break;
  }
  const st = await fetch(`https://aihorde.net/api/v2/generate/status/${encodeURIComponent(jobId)}`, {
    headers: { 'Client-Agent': 'CanalQb-ESP32:1.0' },
    signal: AbortSignal.timeout(statusTimeout),
  });
  const stj = await st.json().catch(() => null);
  const gen0 = stj?.generations?.[0];
  const img = String(gen0?.img || '').trim();
  if (!img) throw new Error('AI Horde nao retornou imagem dentro do tempo limite');
  if (/^https?:\/\//i.test(img)) return { url: img, model: String(gen0?.model || model) };
  const bytes = base64ToBytes(img);
  return { bytes, mime: sniffImageMime(bytes) || 'image/webp', model: String(gen0?.model || model) };
}

async function genWithProvider(
  id: string,
  p: ImageProviderConfig,
  token: string,
  prompt: string,
  timeoutMs: number,
  opts?: ImageGenOptions,
): Promise<GenRaw> {
  const to = opts?.timeoutMs
    ? Math.max(5000, Math.min(60000, Math.round(opts.timeoutMs)))
    : Math.max(45000, Math.min(60000, p.timeout_ms || timeoutMs || 45000));
  if (id === 'cloudflare') return await genCloudflare(p, token, prompt, to, opts);
  if (id === 'pollinations') return await genPollinations(p, token, prompt, to, opts);
  if (id === 'ai_horde') return await genAiHorde(p, token, prompt, to, opts);
  if (id === 'huggingface') return await genHuggingFace(p, token, prompt, to);
  if (id === 'gemini') return await genGemini(p, token, prompt, to);
  if (id === 'fal') return await genFal(p, token, prompt, to);
  if (id === 'replicate') return await genReplicate(p, token, prompt, to);
  if (id === 'bfl') return await genBfl(p, token, prompt, to);
  if (id === 'custom' || id.startsWith('custom_')) return await genCustom(p, token, prompt, to);
  throw new Error('fornecedor de geracao nao suportado');
}

// ---- Geradores de video (todos pagos/sujeitos a saldo no provedor) ----
async function genFalVideo(p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const model = p.video_model || 'fal-ai/veo3.1/lite';
  const url = `https://fal.run/${model}`;
  const v = validateRemoteUrl(url);
  if (!v.ok) throw new Error(v.error);
  const r = await fetch(v.url.toString(), {
    method: 'POST',
    headers: { Authorization: `Key ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = j?.detail || j?.error || '';
    throw new Error(`fal.ai HTTP ${r.status}${detail ? ' - ' + String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 160) : ''}`);
  }
  const u = j?.video?.url || j?.video_url || j?.videoUrl || j?.data?.video?.url || flattenUrls(j)[0] || '';
  if (u) return { url: String(u), model };
  const b64 = findB64Deep(j);
  if (b64) {
    const bytes = base64ToBytes(b64);
    return { bytes, mime: sniffVideoMime(bytes) || 'video/mp4', model };
  }
  throw new Error('fal.ai nao retornou URL do video');
}

async function pollReplicatePrediction(token: string, getUrl: string, timeoutMs: number): Promise<any> {
  const deadline = Date.now() + Math.max(30000, timeoutMs);
  while (Date.now() < deadline) {
    await new Promise((res) => setTimeout(res, 2000));
    const pr = await fetch(getUrl, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    });
    const pj = await pr.json().catch(() => null);
    if (pj?.status === 'succeeded') return pj;
    if (pj?.status === 'failed' || pj?.status === 'canceled') {
      throw new Error('Replicate: ' + String(pj?.error || pj?.status).slice(0, 160));
    }
  }
  throw new Error('Replicate: tempo esgotado aguardando o video');
}

async function genReplicateVideo(p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const model = p.video_model || 'wan-video/wan-2.5-t2v';
  const url = `https://api.replicate.com/v1/models/${model}/predictions`;
  const v = validateRemoteUrl(url);
  if (!v.ok) throw new Error(v.error);
  const r = await fetch(v.url.toString(), {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'wait' },
    body: JSON.stringify({ input: { prompt } }),
    signal: AbortSignal.timeout(Math.max(30000, Math.min(60000, timeoutMs))),
  });
  let j = await r.json().catch(() => null);
  if (!r.ok) {
    const detail = j?.detail || j?.error || '';
    throw new Error(`Replicate HTTP ${r.status}${detail ? ' - ' + String(detail).slice(0, 160) : ''}`);
  }
  let urls = flattenUrls(j?.output);
  if (!urls.length && j?.urls?.get) {
    const pj = await pollReplicatePrediction(token, String(j.urls.get), timeoutMs);
    urls = flattenUrls(pj?.output);
  }
  if (!urls.length) throw new Error('Replicate nao retornou video');
  return { url: urls[0], model };
}

async function genHuggingFaceVideo(p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const model = p.video_model || 'Wan-AI/Wan2.2-TI2V-5B';
  const urls = [
    `https://router.huggingface.co/hf-inference/models/${model}`,
    `https://api-inference.huggingface.co/models/${model}`,
  ];
  let lastErr = '';
  for (const rawUrl of urls) {
    const v = validateRemoteUrl(rawUrl);
    if (!v.ok) { lastErr = v.error; continue; }
    try {
      const r = await fetch(v.url.toString(), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'video/mp4,video/*,application/json',
        },
        body: JSON.stringify({ inputs: prompt }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const ct = (r.headers.get('content-type') || '').toLowerCase();
      if (!r.ok) {
        const t = await r.text().catch(() => '');
        lastErr = `Hugging Face HTTP ${r.status}${t ? ' - ' + t.slice(0, 160) : ''}`;
        if (r.status === 404 || r.status === 410) continue;
        break;
      }
      if (ct.startsWith('video/')) {
        const bytes = new Uint8Array(await r.arrayBuffer());
        return { bytes, mime: sniffVideoMime(bytes) || normalizeVideoMime(ct.split(';')[0]) || 'video/mp4', model };
      }
      const j = await r.json().catch(() => null);
      const b64 = findB64Deep(j);
      if (b64) {
        const bytes = base64ToBytes(b64);
        return { bytes, mime: sniffVideoMime(bytes) || 'video/mp4', model };
      }
      const u = flattenUrls(j)[0] || '';
      if (u) return { url: u, model };
      lastErr = 'Hugging Face nao retornou video' + (j?.error ? ': ' + String(j.error).slice(0, 160) : '');
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(lastErr || 'Hugging Face nao retornou video');
}

async function genPollinationsVideo(p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  if (!token) throw new Error('Pollinations video exige API key (Pollen)');
  const model = p.video_model || 'alibaba/happywan';
  const url = `https://gen.pollinations.ai/video/${encodeURIComponent(prompt)}?model=${encodeURIComponent(model)}`;
  const v = validateRemoteUrl(url);
  if (!v.ok) throw new Error(v.error);
  const r = await fetch(v.url.toString(), {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, Accept: 'video/mp4,video/*,application/json' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const ct = (r.headers.get('content-type') || '').toLowerCase();
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(`Pollinations video HTTP ${r.status}${t ? ' - ' + t.slice(0, 160) : ''}`);
  }
  if (ct.startsWith('video/')) {
    const bytes = new Uint8Array(await r.arrayBuffer());
    return { bytes, mime: sniffVideoMime(bytes) || normalizeVideoMime(ct.split(';')[0]) || 'video/mp4', model };
  }
  const j = await r.json().catch(() => null);
  const b64 = findB64Deep(j);
  if (b64) {
    const bytes = base64ToBytes(b64);
    return { bytes, mime: sniffVideoMime(bytes) || 'video/mp4', model };
  }
  const u = flattenUrls(j)[0] || '';
  if (u) return { url: u, model };
  throw new Error('Pollinations nao retornou video');
}

async function genCustomVideo(p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  if (!p.endpoint) throw new Error('endpoint personalizado nao configurado');
  const v = validateRemoteUrl(p.endpoint);
  if (!v.ok) throw new Error(v.error);
  const method = (p.method || 'POST').toUpperCase();
  const headers: Record<string, string> = { ...(p.headers || {}) };
  const hasAuth = Object.keys(headers).some((k) => k.toLowerCase() === 'authorization');
  if (token && !hasAuth) headers['Authorization'] = `Bearer ${token}`;
  let url = v.url.toString();
  let body: string | undefined;
  if (method === 'GET' || method === 'HEAD') {
    url += (url.includes('?') ? '&' : '?') + 'prompt=' + encodeURIComponent(prompt);
  } else {
    const tpl = p.payload || '{"prompt":"{{prompt}}"}';
    body = tpl.replace(/\{\{prompt\}\}/g, JSON.stringify(prompt).slice(1, -1));
    if (!Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')) headers['Content-Type'] = 'application/json';
  }
  const r = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(timeoutMs) });
  const ct = (r.headers.get('content-type') || '').toLowerCase();
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(`HTTP ${r.status}${t ? ' - ' + t.slice(0, 160) : ''}`);
  }
  if (ct.startsWith('video/')) {
    const bytes = new Uint8Array(await r.arrayBuffer());
    return { bytes, mime: sniffVideoMime(bytes) || normalizeVideoMime(ct.split(';')[0]) || 'video/mp4', model: p.video_model || p.model || 'custom' };
  }
  const text = await r.text();
  let j: any = null;
  try { j = JSON.parse(text); } catch (_) { j = null; }
  if (!j) throw new Error('resposta personalizada nao e video nem JSON');
  const b64 = findB64Deep(j);
  if (b64) {
    const bytes = base64ToBytes(b64);
    return { bytes, mime: sniffVideoMime(bytes) || 'video/mp4', model: p.video_model || p.model || 'custom' };
  }
  const urls = flattenUrls(j);
  if (urls.length) return { url: urls[0], model: p.video_model || p.model || 'custom' };
  throw new Error('nao foi possivel extrair video da resposta personalizada');
}

async function genVideoWithProvider(id: string, p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const to = Math.max(90000, Math.min(120000, timeoutMs || 90000));
  if (id === 'fal') return await genFalVideo(p, token, prompt, to);
  if (id === 'replicate') return await genReplicateVideo(p, token, prompt, to);
  if (id === 'huggingface') return await genHuggingFaceVideo(p, token, prompt, to);
  if (id === 'pollinations') return await genPollinationsVideo(p, token, prompt, to);
  if (id === 'custom' || id.startsWith('custom_')) return await genCustomVideo(p, token, prompt, to);
  throw new Error('fornecedor nao suporta geracao de video');
}

function modelCandidates(p: ImageProviderConfig, def: ImageProviderDef | undefined, kind: 'image' | 'video'): string[] {
  const out: string[] = [];
  const add = (m: unknown) => {
    const v = String(m || '').trim();
    if (v && !out.includes(v)) out.push(v);
  };
  if (kind === 'video') {
    add(p.video_model);
    add(def?.videoDefaultModel);
    for (const m of def?.videoModels || []) add(m);
  } else {
    add(p.model);
    add(def?.defaultModel);
    for (const m of def?.models || []) add(m);
  }
  return out.slice(0, 4);
}

function isAuthError(msg: string): boolean {
  return /\bHTTP\s*(401|402|403)\b|unauthori[sz]ed|invalid\s+(?:api[\s_-]?)?(?:key|token)|incorrect api key|access key recusada|forbidden|authentication|exhausted balance|user is locked|insufficient[\s_-]*(?:balance|credits|funds|quota)|payment required|exceeded your (?:current )?quota|quota exceeded|resource[\s_-]*exhausted|check your plan and billing/i.test(String(msg || ''));
}

// ---------------------------------------------------------------------------
// Deteccao de intencao (pesquisa x geracao)
// ---------------------------------------------------------------------------
export interface ImageIntent {
  mode: 'search' | 'generate' | 'video';
  query: string;
  explicit: boolean;
}

const GEN_VERB_RE = /\b(crie|criar|cria|gere|gerar|gera|desenhe|desenhar|desenha|produza|produzir|produz|renderize|renderizar|pinte|pintar|ilustre|ilustrar|fa[cç]a|fazer|monte|montar|invente|inventar|imagine|imaginar)\b/i;
const SEARCH_VERB_RE = /\b(pesquise|pesquisar|pesquisa|procure|procurar|procura|encontre|encontrar|encontra|busque|buscar|busca|mostre|mostrar|mostra|ache|achar|traga|trazer|baixe|baixar|selecione|selecionar|quero\s+ver|me\s+(?:mostre|d[eê]|traga|envie|mande))\b/i;
const IMAGE_NOUN_RE = /\b(imagem|imagens|foto|fotos|fotografia|figura|figuras|ilustra[cç][aã]o|ilustra[cç][oõ]es|desenho|desenhos|arte|banner|logo|logotipo|avatar|wallpaper|papel\s+de\s+parede|quadro|pintura|retrato|sticker|figurinha)\b/i;
const NON_IMAGE_OBJECT_RE = /\b(crie|criar|gere|gerar|escreva|escrever|fa[cç]a|fazer|monte|montar)\s+(?:uma?\s+|o\s+|a\s+|os\s+|as\s+)?(legenda|legendas|texto|textos|descri[cç][aã]o|descri[cç][oõ]es|an[aá]lise|an[aá]lises|resumo|resumos|t[ií]tulo|t[ií]tulos|prompt|prompts|post|posts|artigo|artigos|roteiro|roteiros|c[oó]digo|c[oó]digos|script|scripts|planilha|tabela|documento|documentos|relat[oó]rio|relat[oó]rios|lista|listas|hist[oó]ria|hist[oó]rias|poema|poemas|m[uú]sica|m[uú]sicas)\b/i;
const VIDEO_NOUN_RE = /\b(v[ií]deo|v[ií]deos|clipe|clipes|anima[cç][aã]o|anima[cç][oõ]es|filme|filmes|curta(?:-metragem)?)\b(?!\s*(?:game|games|jogo|jogos))/i;
const VIDEO_GEN_VERB_RE = /\b(crie|criar|cria|gere|gerar|gera|produza|produzir|produz|fa[cç]a|fazer|monte|montar|anime|animar|anima|desenhe|desenhar|renderize|renderizar|grave|gravar)\b/i;

function extractSearchQuery(t: string): string {
  let q = String(t || '').trim();
  q = q.replace(/^(?:por favor[, ]*|pode\s+|poderia\s+)?(?:me\s+)?(?:pesquise|pesquisar|procure|procurar|encontre|encontrar|busque|buscar|mostre|mostrar|ache|achar|traga|trazer|baixe|baixar|selecione|selecionar|quero\s+ver)\s*/i, '');
  q = q.replace(/^(?:uma?|o|a|os|as|alguma|algum|algumas|alguns)\s+/i, '');
  q = q.replace(/^(?:imagem|imagens|foto|fotos|fotografia|figura|figuras|ilustra[cç][aã]o|ilustra[cç][oõ]es|desenho|desenhos|arte|quadro|retrato|pintura|sticker|figurinha)\s*(?:de|do|da|dos|das|sobre|com)?\s*/i, '');
  q = q.replace(/^(?:um|uma|o|a|os|as)\s+/i, '');
  q = q.replace(/[?.!]+$/g, '').trim();
  return q.slice(0, 180);
}

function extractGenQuery(t: string): string {
  let q = String(t || '').trim();
  q = q.replace(/^(?:por favor[, ]*|pode\s+|poderia\s+)?(?:crie|criar|gere|gerar|desenhe|desenhar|produza|produzir|renderize|renderizar|pinte|pintar|ilustre|ilustrar|fa[cç]a|fazer|monte|montar|invente|inventar|imagine|imaginar)\s*/i, '');
  q = q.replace(/^(?:uma?|o|a)\s+/i, '');
  q = q.replace(/^(?:imagem|imagens|foto|fotos|fotografia|figura|figuras|ilustra[cç][aã]o|ilustra[cç][oõ]es|desenho|desenhos|arte|quadro|retrato|pintura|sticker|figurinha)\s*(?:de|do|da|dos|das|sobre|com)?\s*/i, '');
  q = q.replace(/^(?:um|uma|o|a|os|as)\s+/i, '');
  q = q.replace(/[?.!]+$/g, '').trim();
  return q.slice(0, 500);
}

function extractVideoQuery(t: string): string {
  let q = String(t || '').trim();
  q = q.replace(/^(?:por favor[, ]*|pode\s+|poderia\s+)?(?:me\s+)?(?:crie|criar|cria|gere|gerar|gera|produza|produzir|produz|desenhe|desenhar|renderize|renderizar|fa[cç]a|fazer|monte|montar|anime|animar|anima|grave|gravar)\s*/i, '');
  q = q.replace(/^(?:uma?|o|a|os|as|algum|alguma)\s+/i, '');
  q = q.replace(/^(?:v[ií]deo|v[ií]deos|clipe|clipes|anima[cç][aã]o|anima[cç][oõ]es|filme|filmes|curta(?:-metragem)?)\s*(?:curto|curta|r[aá]pido|r[aá]pida)?\s*(?:de|do|da|dos|das|sobre|com|mostrando|em)?\s*/i, '');
  q = q.replace(/^(?:um|uma|o|a|os|as)\s+/i, '');
  q = q.replace(/\s+em\s+v[ií]deo\s*$/i, '');
  q = q.replace(/[?.!]+$/g, '').trim();
  return q.slice(0, 500);
}

export function detectImageIntent(text: string): ImageIntent | null {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 600) return null;
  if (/^(como|o que|qual|quais|por que|porque|quando|onde|quem|explique|explique-me|descreva|descreve|analise|analisa|resuma|resume|traduza|traduz)\b/i.test(t)) return null;
  if (NON_IMAGE_OBJECT_RE.test(t) && !/\b(imagem|foto|desenho|figura)\s+(gerada|criada|nova)\b/i.test(t)) return null;

  // Video antes de imagem: "crie um video de..." nao deve virar geracao de imagem.
  const vidM = VIDEO_NOUN_RE.exec(t);
  const imgM = IMAGE_NOUN_RE.exec(t);
  const videoFirst = !!vidM && (!imgM || vidM.index < imgM.index);
  const hasVideoVerb = VIDEO_GEN_VERB_RE.test(t);
  const videoStrong = /\b(anime|animar)\s+(?:essa|esta|a|o|uma|um|meu|minha)\s+(?:foto|imagem|figura|desenho)\b/i.test(t);
  if ((videoFirst && hasVideoVerb) || videoStrong) {
    return { mode: 'video', query: extractVideoQuery(t) || t, explicit: true };
  }

  const hasNoun = IMAGE_NOUN_RE.test(t);
  const hasGenVerb = GEN_VERB_RE.test(t);
  const hasSearchVerb = SEARCH_VERB_RE.test(t);
  const genStrongVerb = /\b(desenhe|desenhar|desenha|gere|gerar|gera|produza|produzir|produz|renderize|renderizar|pinte|pintar|ilustre|ilustrar)\b/i.test(t);

  if (hasGenVerb && (hasNoun || genStrongVerb)) {
    return { mode: 'generate', query: extractGenQuery(t) || t, explicit: true };
  }
  if (hasSearchVerb && hasNoun) {
    return { mode: 'search', query: extractSearchQuery(t) || t, explicit: true };
  }
  // Pedido ambiguo curto: "imagem de papagaio", "foto de um papagaio" -> pesquisa
  const bare = /\b(imagem|foto|fotografia|figura|desenho|ilustra[cç][aã]o|pintura|retrato|sticker|figurinha)\s+(?:de|do|da|dos|das|um|uma)\b/i.test(t);
  if (bare && t.length <= 160) {
    return { mode: 'search', query: extractSearchQuery(t) || t, explicit: false };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Execucao: pesquisa e geracao
// ---------------------------------------------------------------------------
export interface ImageRunResult {
  ok: boolean;
  mode: 'search' | 'generate' | 'video';
  mediaType?: 'image' | 'video';
  error?: string;
  message?: string;
  fileId?: string;
  mime?: string;
  bytes?: Uint8Array;
  provider?: string;
  providerName?: string;
  model?: string;
  title?: string;
  author?: string;
  license?: string;
  sourceUrl?: string;
  pageUrl?: string;
  query?: string;
  reply?: string;
  caption?: string;
}

export async function searchImages(
  deviceId: string,
  clientId: string,
  query: string,
  cfgArg?: ImageConfig,
): Promise<ImageRunResult> {
  const cfg = cfgArg || await loadImageConfig(deviceId, clientId);
  if (!cfg.settings.search_enabled) {
    return {
      ok: false,
      mode: 'search',
      error: 'pesquisa_desativada',
      message: 'A pesquisa de imagens esta desativada. Ative em Configuracoes > Imagens, Pesquisa e Geracao.',
    };
  }
  const order = Object.entries(cfg.providers)
    .filter(([id, p]) => p.enabled && catalogById(id)?.kind === 'search')
    .sort((a, b) => (a[1].priority || 100) - (b[1].priority || 100));
  if (!order.length) {
    return {
      ok: false,
      mode: 'search',
      error: 'sem_fornecedor_pesquisa',
      message: 'Nenhum fornecedor de pesquisa de imagens esta habilitado. Abra Configuracoes > Imagens, Pesquisa e Geracao e ative um fornecedor (Wikimedia Commons e gratuito e nao exige token).',
    };
  }
  const q = String(query || '').trim().slice(0, 180);
  if (!q) return { ok: false, mode: 'search', error: 'consulta_vazia', message: 'Informe o que voce quer pesquisar.' };
  const errors: string[] = [];
  for (const [id, p] of order) {
    const def = catalogById(id);
    const token = def?.needsToken ? await decryptProviderToken(p) : '';
    if (def?.needsToken && !token) {
      errors.push(`${id}: token nao configurado`);
      continue;
    }
    try {
      const cands = await searchWithProvider(id, token, p, q, cfg.settings.max_results, cfg.settings.timeout_ms);
      for (const cand of cands.slice(0, 4)) {
        const dl = await safeFetchImage(cand.url, cfg.settings.max_bytes, Math.max(15000, cfg.settings.timeout_ms));
        if (!dl.ok) {
          errors.push(`${id}: ${dl.error}`);
          continue;
        }
        const saved = await saveImageToDrive(deviceId, clientId, {
          bytes: dl.bytes,
          mime: dl.mime,
          provider: id,
          title: cand.title || q,
          sourceUrl: dl.finalUrl,
          pageUrl: cand.pageUrl,
          author: cand.author,
          license: cand.license,
        });
        if (!saved.ok) {
          errors.push(`${id}: ${saved.error}`);
          continue;
        }
        return {
          ok: true,
          mode: 'search',
          fileId: saved.saved.fileId,
          mime: saved.saved.mime,
          bytes: dl.bytes,
          provider: id,
          providerName: def?.name || id,
          title: cand.title || q,
          author: cand.author || '',
          license: cand.license || '',
          sourceUrl: dl.finalUrl,
          pageUrl: cand.pageUrl || '',
          query: q,
        };
      }
      if (!cands.length) errors.push(`${id}: nenhum resultado`);
    } catch (e) {
      errors.push(`${id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return {
    ok: false,
    mode: 'search',
    error: 'falha_pesquisa',
    message: 'Nao consegui encontrar uma imagem valida agora.' + (errors.length ? ` (${errors.slice(0, 3).join('; ')})` : ''),
    query: q,
  };
}

export async function generateImage(
  deviceId: string,
  clientId: string,
  prompt: string,
  cfgArg?: ImageConfig,
  genOpts?: ImageGenOptions,
): Promise<ImageRunResult> {
  const cfg = cfgArg || await loadImageConfig(deviceId, clientId);
  if (!cfg.settings.generate_enabled && !genOpts?.bypassEnabledCheck) {
    return {
      ok: false,
      mode: 'generate',
      mediaType: 'image',
      error: 'geracao_desativada',
      message: 'A geracao de imagens por IA esta desativada. Abra Configuracoes > Imagens, Pesquisa e Geracao, ative a geracao e configure um fornecedor (Cloudflare Workers AI, Pollinations e AI Horde tem imagem gratis; os demais usam o seu proprio token ou o token do admin compartilhado).',
    };
  }
  const freeOnly = genOpts?.providerPolicy === 'free_only' || genOpts?.allowPaid === false;
  const freePreferred = genOpts?.providerPolicy === 'free_preferred';
  let order = Object.entries(cfg.providers)
    .filter(([id, p]) => {
      if (!p.enabled) return false;
      const def = catalogById(id);
      if (!(id === 'custom' || id.startsWith('custom_') || def?.kind === 'generate')) return false;
      if (freeOnly && def?.quota?.free !== true) return false;
      return true;
    })
    .sort((a, b) => {
      if (freePreferred) {
        const fa = catalogById(a[0])?.quota?.free ? 0 : 1;
        const fb = catalogById(b[0])?.quota?.free ? 0 : 1;
        if (fa !== fb) return fa - fb;
      }
      return (a[1].priority || 100) - (b[1].priority || 100);
    });
  if (!order.length && freeOnly) {
    // Fallback seguro em FREE_ONLY: garante Pollinations e AI Horde gratuitos mesmo se desabilitados no perfil.
    const polDef = catalogById('pollinations')!;
    const hordeDef = catalogById('ai_horde')!;
    order = [
      ['pollinations', defaultProviderConfig(polDef)],
      ['ai_horde', defaultProviderConfig(hordeDef)],
    ];
  }
  if (!order.length) {
    return {
      ok: false,
      mode: 'generate',
      mediaType: 'image',
      error: 'sem_gerador',
      message: 'Nenhum gerador de imagens configurado. Abra Configuracoes > Imagens, Pesquisa e Geracao, escolha um fornecedor (Cloudflare Workers AI, Pollinations, AI Horde, Hugging Face, Google Gemini, fal.ai, Replicate, Black Forest Labs ou personalizado) e informe o token ou use o token do admin.',
    };
  }
  const pr = String(prompt || '').trim().slice(0, 800);
  if (!pr) return { ok: false, mode: 'generate', mediaType: 'image', error: 'prompt_vazio', message: 'Informe o que voce quer gerar.' };
  const providerErrors = new Map<string, string>();
  for (const [id, p] of order) {
    const def = catalogById(id);
    const token = await decryptProviderToken(p);
    if (def?.needsToken && !token) {
      providerErrors.set(id, `${id}: token nao configurado`);
      continue;
    }
    const isCustom = id === 'custom' || id.startsWith('custom_');
    const candidates = isCustom ? [p.model || 'custom'] : modelCandidates(p, def, 'image');
    if (!candidates.length) candidates.push('');
    for (const cand of candidates) {
      const pc = cand && cand !== p.model ? { ...p, model: cand } : p;
      try {
        const raw = await genWithProvider(id, pc, token, pr, cfg.settings.timeout_ms, genOpts);
        let bytes: Uint8Array;
        let mime = '';
        let sourceUrl = '';
        if (raw.bytes && raw.bytes.length) {
          bytes = raw.bytes;
          mime = sniffImageMime(bytes) || normalizeImageMime(raw.mime || '') || '';
          if (!mime) throw new Error('arquivo gerado nao e uma imagem valida');
        } else if (raw.url) {
          const dlTimeout = genOpts?.timeoutMs
            ? Math.max(5000, Math.min(20000, Math.round(genOpts.timeoutMs)))
            : Math.max(20000, cfg.settings.timeout_ms);
          const dl = await safeFetchImage(raw.url, cfg.settings.max_bytes, dlTimeout);
          if (!dl.ok) throw new Error(dl.error);
          bytes = dl.bytes;
          mime = dl.mime;
          sourceUrl = dl.finalUrl;
        } else {
          throw new Error('fornecedor nao retornou imagem');
        }
        if (bytes.length > cfg.settings.max_bytes) throw new Error('imagem gerada muito grande');
        const model = raw.model || pc.model || def?.defaultModel || '';
        const saved = await saveImageToDrive(deviceId, clientId, {
          bytes,
          mime,
          provider: id,
          title: (genOpts?.saveTitle || pr).slice(0, 60),
          sourceUrl,
          generationModel: model,
          license: 'Gerada por IA',
          mediaType: 'image',
        });
        if (!saved.ok) throw new Error(saved.error);
        return {
          ok: true,
          mode: 'generate',
          mediaType: 'image',
          fileId: saved.saved.fileId,
          mime: saved.saved.mime,
          bytes,
          provider: id,
          providerName: def?.name || id,
          model,
          sourceUrl,
          query: pr,
        };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        providerErrors.set(id, `${id}: ${msg}`);
        // Erro de autenticacao/saldo/cota do provedor: nao adianta tentar outro modelo do mesmo provedor.
        if (isAuthError(msg)) break;
      }
    }
  }
  const summary = Array.from(providerErrors.values()).slice(0, 4);
  return {
    ok: false,
    mode: 'generate',
    mediaType: 'image',
    error: 'falha_geracao',
    message: 'Nao consegui gerar a imagem agora.' + (summary.length ? ` (${summary.join('; ')})` : ''),
    query: pr,
  };
}

export function formatSearchReply(r: ImageRunResult): string {
  const lines: string[] = [];
  if (r.fileId) lines.push(`[[canalqb_img:${r.fileId}]]`);
  lines.push(`**Imagem encontrada**${r.title ? ' — ' + r.title : ''}`);
  lines.push(`**Fonte:** ${r.providerName || r.provider || 'internet'}${r.author ? ' · ' + r.author : ''}`);
  if (r.license) lines.push(`**Licenca:** ${r.license}`);
  if (r.pageUrl) lines.push(`**Pagina original:** ${r.pageUrl}`);
  else if (r.sourceUrl) lines.push(`**Link original:** ${r.sourceUrl}`);
  return lines.join('\n');
}

export function formatGenerateReply(r: ImageRunResult): string {
  const lines: string[] = [];
  if (r.fileId) lines.push(`[[canalqb_img:${r.fileId}]]`);
  lines.push(`**Imagem gerada** — ${r.providerName || r.provider || 'IA'}${r.model ? ' (' + r.model + ')' : ''}`);
  return lines.join('\n');
}

export function formatVideoReply(r: ImageRunResult): string {
  const lines: string[] = [];
  if (r.fileId) lines.push(`[[canalqb_video:${r.fileId}]]`);
  lines.push(`**Video gerado** — ${r.providerName || r.provider || 'IA'}${r.model ? ' (' + r.model + ')' : ''}`);
  lines.push('_Video por IA pode consumir creditos no provedor; nao ha API de video gratuita permanente._');
  if (r.sourceUrl) lines.push(`**Link original:** ${r.sourceUrl}`);
  return lines.join('\n');
}

export async function generateVideo(
  deviceId: string,
  clientId: string,
  prompt: string,
  cfgArg?: ImageConfig,
): Promise<ImageRunResult> {
  const cfg = cfgArg || await loadImageConfig(deviceId, clientId);
  if (!cfg.settings.video_enabled) {
    return {
      ok: false,
      mode: 'video',
      mediaType: 'video',
      error: 'video_desativado',
      message: 'A geracao de video por IA esta desativada (e paga na maioria dos provedores). Abra Configuracoes > Imagens, Pesquisa e Geracao, ative a geracao de video e configure um provedor com token/saldo (fal.ai, Replicate, Hugging Face, Pollinations com API key ou personalizado).',
    };
  }
  const order = Object.entries(cfg.providers)
    .filter(([id, p]) => {
      if (!p.enabled) return false;
      if (id === 'custom' || id.startsWith('custom_')) return !!p.endpoint;
      const def = catalogById(id);
      return !!def && def.kind === 'generate' && !!(def.videoModels?.length || def.videoDefaultModel);
    })
    .sort((a, b) => (a[1].priority || 100) - (b[1].priority || 100));
  if (!order.length) {
    return {
      ok: false,
      mode: 'video',
      mediaType: 'video',
      error: 'sem_gerador_video',
      message: 'Nenhum gerador de video configurado. Ative um provedor com suporte a video (fal.ai, Replicate, Hugging Face, Pollinations com API key ou personalizado) em Configuracoes > Imagens, Pesquisa e Geracao.',
    };
  }
  const pr = String(prompt || '').trim().slice(0, 800);
  if (!pr) return { ok: false, mode: 'video', mediaType: 'video', error: 'prompt_vazio', message: 'Informe o que voce quer gerar no video.' };
  const videoTimeout = Math.max(90000, Math.min(120000, Number(cfg.settings.timeout_ms) || 90000));
  const maxVideoBytes = Math.max(Number(cfg.settings.max_bytes) || MAX_VIDEO_BYTES_DEFAULT, MAX_VIDEO_BYTES_DEFAULT);
  const providerErrors = new Map<string, string>();
  for (const [id, p] of order) {
    const def = catalogById(id);
    const token = await decryptProviderToken(p);
    if (def?.needsToken && !token) {
      providerErrors.set(id, `${id}: token nao configurado`);
      continue;
    }
    const isCustom = id === 'custom' || id.startsWith('custom_');
    const candidates = isCustom ? [p.video_model || p.model || 'custom'] : modelCandidates(p, def, 'video');
    if (!candidates.length) candidates.push('');
    for (const cand of candidates) {
      const pc = cand ? { ...p, video_model: cand, model: isCustom ? (p.model || 'custom') : cand } : p;
      try {
        const raw = await genVideoWithProvider(id, pc, token, pr, videoTimeout);
        let bytes: Uint8Array;
        let mime = '';
        let sourceUrl = '';
        if (raw.bytes && raw.bytes.length) {
          bytes = raw.bytes;
          mime = sniffVideoMime(bytes) || normalizeVideoMime(raw.mime || '') || '';
          if (!mime) throw new Error('arquivo gerado nao e um video valido');
        } else if (raw.url) {
          const dl = await safeFetchVideo(raw.url, maxVideoBytes, Math.max(45000, videoTimeout));
          if (!dl.ok) throw new Error(dl.error);
          bytes = dl.bytes;
          mime = dl.mime;
          sourceUrl = dl.finalUrl;
        } else {
          throw new Error('fornecedor nao retornou video');
        }
        if (bytes.length > maxVideoBytes) throw new Error('video gerado muito grande');
        const model = raw.model || cand || p.video_model || def?.videoDefaultModel || '';
        const saved = await saveImageToDrive(deviceId, clientId, {
          bytes,
          mime,
          provider: id,
          title: pr.slice(0, 60),
          sourceUrl,
          generationModel: model,
          license: 'Gerado por IA',
          mediaType: 'video',
        });
        if (!saved.ok) throw new Error(saved.error);
        return {
          ok: true,
          mode: 'video',
          mediaType: 'video',
          fileId: saved.saved.fileId,
          mime: saved.saved.mime,
          bytes,
          provider: id,
          providerName: def?.name || id,
          model,
          sourceUrl,
          query: pr,
        };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        providerErrors.set(id, `${id}: ${msg}`);
        if (isAuthError(msg)) break;
      }
    }
  }
  const summary = Array.from(providerErrors.values()).slice(0, 4);
  return {
    ok: false,
    mode: 'video',
    mediaType: 'video',
    error: 'falha_geracao_video',
    message: 'Nao consegui gerar o video agora.' + (summary.length ? ` (${summary.join('; ')})` : ''),
    query: pr,
  };
}

export function imageCaption(r: ImageRunResult): string {
  if (r.mode === 'video') {
    return `Video gerado por ${r.providerName || r.provider || 'IA'}${r.model ? ' (' + r.model + ')' : ''}`;
  }
  if (r.mode === 'generate') {
    return `Imagem gerada por ${r.providerName || r.provider || 'IA'}${r.model ? ' (' + r.model + ')' : ''}`;
  }
  const parts = [r.title || 'Imagem encontrada', r.providerName || r.provider || '', r.author || '', r.license || ''];
  return parts.filter(Boolean).join(' · ').slice(0, 900);
}

export async function runImageIntent(
  deviceId: string,
  clientId: string,
  prompt: string,
  opts?: { hasImage?: boolean },
): Promise<(ImageRunResult & { handled: true; reply: string; caption: string }) | null> {
  const intent = detectImageIntent(prompt);
  if (!intent) return null;
  // Com imagem anexada, deixa o modelo multimodal analisar (nao troca por busca/video).
  if (opts?.hasImage && intent.mode !== 'generate') return null;
  const cfg = await loadImageConfig(deviceId, clientId);
  if (cfg.settings.auto_mode === false && !intent.explicit) return null;
  const res = intent.mode === 'video'
    ? await generateVideo(deviceId, clientId, intent.query || prompt, cfg)
    : intent.mode === 'generate'
      ? await generateImage(deviceId, clientId, intent.query || prompt, cfg)
      : await searchImages(deviceId, clientId, intent.query || prompt, cfg);
  if (!res.ok) {
    const msg = res.message || 'Nao foi possivel obter a imagem agora.';
    return { ...res, handled: true, reply: msg, caption: msg };
  }
  const reply = res.mode === 'video' ? formatVideoReply(res) : res.mode === 'generate' ? formatGenerateReply(res) : formatSearchReply(res);
  return { ...res, handled: true, reply, caption: imageCaption(res) };
}

// ---------------------------------------------------------------------------
// Teste de conexao de fornecedor
// ---------------------------------------------------------------------------
export async function testImageProvider(deviceId: string, clientId: string, provider: string) {
  const id = cleanProviderId(provider);
  const cfg = await loadImageConfig(deviceId, clientId);
  const p = cfg.providers[id];
  if (!p) return { ok: false, error: 'fornecedor nao configurado' };
  const def = catalogById(id);
  const token = await decryptProviderToken(p);
  if (def?.needsToken && !token) {
    return { ok: false, error: id === 'unsplash' ? 'Access Key nao configurada' : 'token nao configurado' };
  }
  let status = '';
  try {
    if (def?.kind === 'search') {
      const cands = await searchWithProvider(id, token, p, 'parrot', 1, 15000);
      status = cands.length ? `Conexao OK (${cands.length} resultado(s))` : 'Conectado, mas sem resultados para o teste';
      p.last_test_status = status;
      await saveImageConfig(deviceId, clientId, cfg);
      return { ok: true, status, message: status, provider: id };
    }
    if (id === 'cloudflare') {
      let aiOk = false;
      if (p.application_id) {
        try {
          const aj = await fetchJson(
            `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(p.application_id)}/ai/models/search?per_page=1`,
            { Authorization: `Bearer ${token}` },
            12000,
          );
          aiOk = aj?.success === true;
        } catch (_) { /* token pode ser restrito a Workers AI; tenta verify abaixo */ }
      }
      if (aiOk) {
        status = 'Token valido · Account ID configurado · Workers AI acessivel';
      } else {
        const j = await fetchJson('https://api.cloudflare.com/client/v4/user/tokens/verify', { Authorization: `Bearer ${token}` }, 12000);
        status = j?.success
          ? `Token valido${p.application_id ? ' · Account ID configurado' : ' · Account ID ausente (necessario para gerar)'}`
          : 'Token invalido';
      }
    } else if (id === 'pollinations') {
      if (token) {
        const j = await fetchJson('https://gen.pollinations.ai/account/balance', { Authorization: `Bearer ${token}` }, 12000);
        const bal = j?.balance ?? j?.pollen ?? j?.credits;
        status = `Token valido${bal !== undefined ? ' (saldo: ' + String(bal) + ' Pollen)' : ''}`;
      } else {
        status = 'Imagem gratuita sem chave disponivel; video exige API key (Pollen).';
      }
    } else if (id === 'ai_horde') {
      const models = await fetchJson('https://aihorde.net/api/v2/status/models?type=image', { 'Client-Agent': 'CanalQb-ESP32:1.0' }, 12000);
      const count = Array.isArray(models) ? models.length : 0;
      status = `AI Horde online (${count} modelo(s) ativos; ${token ? 'com API key propria' : 'modo anonimo gratuito'})`;
    } else if (id === 'huggingface') {
      const j = await fetchJson('https://huggingface.co/api/whoami-v2', { Authorization: `Bearer ${token}` }, 12000);
      status = `Token valido${j?.name ? ' (' + String(j.name).slice(0, 60) + ')' : ''}`;
    } else if (id === 'gemini') {
      const j = await fetchJson('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { 'x-goog-api-key': token }, 12000);
      status = j?.models ? 'Token valido' : 'Resposta inesperada';
    } else if (id === 'replicate') {
      const j = await fetchJson('https://api.replicate.com/v1/account', { Authorization: `Bearer ${token}` }, 12000);
      status = j?.username ? `Token valido (${String(j.username).slice(0, 40)})` : 'Token valido';
    } else if (id === 'fal') {
      status = 'Token salvo. O teste real sera feito na primeira geracao (pode consumir creditos).';
    } else if (id === 'bfl') {
      status = 'Token salvo. O teste real sera feito na primeira geracao (pode consumir creditos).';
    } else if (id === 'custom' || id.startsWith('custom_')) {
      if (!p.endpoint) throw new Error('endpoint nao configurado');
      const v = validateRemoteUrl(p.endpoint);
      if (!v.ok) throw new Error(v.error);
      status = 'Configuracao valida. O teste real sera feito na primeira geracao.';
    } else {
      status = 'Token salvo.';
    }
    p.last_test_status = status;
    await saveImageConfig(deviceId, clientId, cfg);
    return { ok: true, status, message: status, provider: id };
  } catch (e) {
    let err = e instanceof Error ? e.message : String(e);
    if (id === 'unsplash' && /HTTP 40[13]/.test(err)) {
      err = `Access Key recusada pela Unsplash (conta demo tem limites e exige Access Key valida): ${err}`;
    }
    p.last_test_status = `Erro: ${err.slice(0, 200)}`;
    await saveImageConfig(deviceId, clientId, cfg).catch(() => {});
    return { ok: false, error: err, provider: id };
  }
}
