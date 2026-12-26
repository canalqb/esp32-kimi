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
export const MAX_IMAGE_BYTES_DEFAULT = 8 * 1024 * 1024;
export const IMAGE_MIME_RE = /^image\/(png|jpeg|jpg|webp|gif|bmp)$/i;

export type ImageProviderKind = 'search' | 'generate' | 'edit';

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
  },
  // ---- Geracao de imagens ----
  {
    id: 'huggingface',
    name: 'Hugging Face Inference Providers',
    kind: 'generate',
    needsToken: true,
    freeTier: 'Creditos gratuitos nao garantidos; usuarios gratuitos podem nao ter creditos mensais. Verifique o custo no painel.',
    docsUrl: 'https://huggingface.co/docs/inference-providers/en/guides/text-to-image',
    signupUrl: 'https://huggingface.co/settings/tokens',
    tokenLabel: 'Access Token (read)',
    defaultModel: 'black-forest-labs/FLUX.1-schnell',
    models: [
      'black-forest-labs/FLUX.1-schnell',
      'black-forest-labs/FLUX.1-dev',
      'stabilityai/stable-diffusion-xl-base-1.0',
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini API (geracao de imagem)',
    kind: 'generate',
    needsToken: true,
    freeTier: 'Verifique a modalidade gratuita e os precos oficiais; nao presumir que a geracao de imagem e gratuita.',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/image-generation',
    signupUrl: 'https://aistudio.google.com/apikey',
    tokenLabel: 'API Key',
    defaultModel: 'gemini-2.5-flash-image',
    models: ['gemini-2.5-flash-image', 'gemini-2.0-flash-preview-image-generation'],
  },
  {
    id: 'fal',
    name: 'fal.ai',
    kind: 'generate',
    needsToken: true,
    freeTier: 'Conforme creditos da conta; pode exigir saldo/cobranca por execucao.',
    docsUrl: 'https://fal.ai/docs',
    signupUrl: 'https://fal.ai/dashboard/keys',
    tokenLabel: 'API Key',
    defaultModel: 'fal-ai/flux/schnell',
    models: ['fal-ai/flux/schnell', 'fal-ai/flux/dev', 'fal-ai/stable-diffusion-v3-medium'],
  },
  {
    id: 'replicate',
    name: 'Replicate',
    kind: 'generate',
    needsToken: true,
    freeTier: 'Conforme modelo e cobranca da conta; verifique o custo por execucao antes de usar.',
    docsUrl: 'https://replicate.com/docs',
    signupUrl: 'https://replicate.com/account/api-tokens',
    tokenLabel: 'API Token',
    defaultModel: 'black-forest-labs/flux-schnell',
    models: ['black-forest-labs/flux-schnell', 'black-forest-labs/flux-dev', 'stability-ai/sdxl'],
  },
  {
    id: 'bfl',
    name: 'Black Forest Labs / FLUX',
    kind: 'generate',
    needsToken: true,
    freeTier: 'Conforme creditos do fornecedor; verifique o custo no painel BFL.',
    docsUrl: 'https://docs.bfl.ai/',
    signupUrl: 'https://api.bfl.ai/',
    tokenLabel: 'API Key (x-key)',
    defaultModel: 'flux-schnell',
    models: ['flux-schnell', 'flux-dev', 'flux-pro'],
  },
  {
    id: 'custom',
    name: 'Fornecedor personalizado (endpoint proprio)',
    kind: 'generate',
    needsToken: false,
    freeTier: 'Voce informa endpoint, metodo, cabecalhos e payload. O custo depende do servico escolhido.',
    docsUrl: '',
    tokenLabel: 'Token (opcional)',
    custom: true,
  },
];

export const DEFAULT_IMAGE_SETTINGS = {
  search_enabled: true,
  generate_enabled: false,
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
  method: string;
  headers: Record<string, string>;
  payload: string;
  timeout_ms: number;
  last_test_status: string;
  updated_at: string;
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
  return {
    enabled: def.id === 'wikimedia',
    priority: def.kind === 'search' ? (def.id === 'wikimedia' ? 10 : 100) : 100,
    token_enc: '',
    token_hint: '',
    application_id: '',
    secret_enc: '',
    secret_hint: '',
    endpoint: '',
    model: def.defaultModel || '',
    method: def.kind === 'search' ? 'GET' : 'POST',
    headers: {},
    payload: '',
    timeout_ms: DEFAULT_IMAGE_SETTINGS.timeout_ms,
    last_test_status: '',
    updated_at: '',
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
    method: 'POST',
    headers: {},
    payload: '',
    timeout_ms: DEFAULT_IMAGE_SETTINGS.timeout_ms,
    last_test_status: '',
    updated_at: '',
  };
  const r = raw && typeof raw === 'object' ? raw : {};
  const headers: Record<string, string> = {};
  if (r.headers && typeof r.headers === 'object') {
    for (const [k, v] of Object.entries(r.headers)) {
      const key = String(k || '').trim().slice(0, 80);
      if (key) headers[key] = String(v ?? '').slice(0, 500);
    }
  }
  return {
    enabled: r.enabled === true,
    priority: Number.isFinite(Number(r.priority)) ? Math.max(1, Math.min(999, Math.round(Number(r.priority)))) : base.priority,
    token_enc: String(r.token_enc || ''),
    token_hint: String(r.token_hint || ''),
    application_id: String(r.application_id || '').trim().slice(0, 80),
    secret_enc: String(r.secret_enc || ''),
    secret_hint: String(r.secret_hint || ''),
    endpoint: String(r.endpoint || '').trim().slice(0, 500),
    model: String(r.model || base.model || '').trim().slice(0, 160),
    method: String(r.method || base.method || 'POST').toUpperCase().slice(0, 8),
    headers,
    payload: String(r.payload || '').slice(0, 4000),
    timeout_ms: Number.isFinite(Number(r.timeout_ms)) ? Math.max(3000, Math.min(60000, Math.round(Number(r.timeout_ms)))) : base.timeout_ms,
    last_test_status: String(r.last_test_status || '').slice(0, 300),
    updated_at: String(r.updated_at || ''),
  };
}

export function normalizeImageConfig(raw: any): ImageConfig {
  const r = raw && typeof raw === 'object' ? raw : {};
  const s = r.settings && typeof r.settings === 'object' ? r.settings : {};
  const settings = {
    search_enabled: s.search_enabled !== false,
    generate_enabled: s.generate_enabled === true,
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
      method: p.method,
      headers: p.headers,
      payload: p.payload,
      timeout_ms: p.timeout_ms,
      last_test_status: p.last_test_status,
      updated_at: p.updated_at,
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

export async function loadImageConfig(deviceId: string, clientId = 'default'): Promise<ImageConfig> {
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

  if (!cfg) {
    // Fallback: indice operacional no banco (tokens cifrados)
    try {
      const { data } = await db
        .from('image_provider_configs')
        .select('*')
        .eq('user_id', deviceId)
        .eq('client_id', cid);
      if (data && data.length) {
        const providers: Record<string, any> = {};
        for (const row of data) {
          providers[row.provider] = {
            enabled: row.enabled,
            priority: row.priority,
            token_enc: row.encrypted_token,
            token_hint: row.token_hint,
            endpoint: row.endpoint,
            model: row.model,
            ...(row.configuration && typeof row.configuration === 'object' ? row.configuration : {}),
            last_test_status: row.last_test_status,
            updated_at: row.updated_at,
          };
        }
        cfg = normalizeImageConfig({ providers });
      }
    } catch (_) { /* tabela pode nao existir antes da migracao */ }
  }
  const out = cfg || normalizeImageConfig({});
  out.drive_connected = driveConnected;
  out.account = account;
  return out;
}

export async function saveImageConfig(deviceId: string, clientId: string, cfg: ImageConfig) {
  const cid = cleanClientId(clientId);
  const st = await ensureDriveStructure(deviceId, cid);
  if (!st.ok) return { ok: false as const, error: `Google Drive obrigatorio: ${st.error}` };
  const drv = await getDriveAuth(deviceId, cid);
  if (!drv) return { ok: false as const, error: 'Google Drive nao conectado' };
  const doc = {
    atualizado_em: nowIso(),
    client_id: cid,
    conta: st.account || '',
    pasta_canalqb_id: st.folder_id,
    settings: cfg.settings,
    providers: cfg.providers,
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
    const keep = new Set(Object.keys(cfg.providers));
    for (const row of existing.data || []) {
      if (!keep.has(row.provider)) {
        await db.from('image_provider_configs').delete()
          .eq('user_id', deviceId).eq('client_id', cid).eq('provider', row.provider);
      }
    }
    for (const [id, p] of Object.entries(cfg.providers)) {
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
        },
        enabled: !!p.enabled,
        priority: p.priority || 100,
        last_test_status: p.last_test_status || '',
        updated_at: nowIso(),
      };
      await db.from('image_provider_configs').upsert(row, { onConflict: 'user_id,client_id,provider' });
    }
  } catch (_) { /* indice no banco e opcional; Drive e a fonte principal */ }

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
  const next: ImageProviderConfig = { ...prev };

  if (typeof input.enabled === 'boolean') next.enabled = input.enabled;
  if (input.priority !== undefined && Number.isFinite(Number(input.priority))) {
    next.priority = Math.max(1, Math.min(999, Math.round(Number(input.priority))));
  }
  if (input.application_id !== undefined || input.app_id !== undefined) {
    next.application_id = String(input.application_id ?? input.app_id ?? '').trim().slice(0, 80);
  }
  if (input.endpoint !== undefined) next.endpoint = String(input.endpoint || '').trim().slice(0, 500);
  if (input.model !== undefined) next.model = String(input.model || '').trim().slice(0, 160);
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
  const token = String(input.access_key ?? input.token ?? input.api_key ?? '').trim();
  if (token) {
    if (token.length < 6) return { ok: false as const, error: 'token muito curto' };
    try {
      next.token_enc = await encryptUserSecret(token);
      next.token_hint = maskToken(token);
    } catch (_) {
      return { ok: false as const, error: 'falha ao criptografar token no servidor' };
    }
  }
  if (input.clear_token === true) {
    next.token_enc = '';
    next.token_hint = '';
  }
  const secret = String(input.secret_key ?? input.secret ?? input.secret_access_key ?? '').trim();
  if (secret) {
    if (secret.length < 6) return { ok: false as const, error: 'secret key muito curta' };
    try {
      next.secret_enc = await encryptUserSecret(secret);
      next.secret_hint = maskToken(secret);
    } catch (_) {
      return { ok: false as const, error: 'falha ao criptografar secret key no servidor' };
    }
  }
  if (input.clear_secret === true) {
    next.secret_enc = '';
    next.secret_hint = '';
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
  if (def && id !== 'custom') cfg.providers[id] = defaultProviderConfig(def);
  else delete cfg.providers[id];
  const saved = await saveImageConfig(deviceId, clientId, cfg);
  if (!saved.ok) return saved;
  return { ok: true as const, config: sanitizeImageConfig(cfg), drive_file: saved.path };
}

export async function updateImageSettings(deviceId: string, clientId: string, patch: Record<string, any>) {
  const cfg = await loadImageConfig(deviceId, clientId);
  const s: any = { ...cfg.settings };
  for (const k of ['search_enabled', 'generate_enabled', 'auto_mode']) {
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
  },
): Promise<{ ok: true; saved: SavedImage } | { ok: false; error: string }> {
  const cid = cleanClientId(clientId);
  const st = await ensureDriveStructure(deviceId, cid);
  if (!st.ok) return { ok: false, error: `Google Drive obrigatorio: ${st.error}` };
  const drv = await getDriveAuth(deviceId, cid);
  if (!drv) return { ok: false, error: 'Google Drive nao conectado' };
  const libId = await ensureSubfolder(drv, st.folder_id, 'biblioteca');
  if (!libId) return { ok: false, error: 'pasta CanalQb_AI/biblioteca indisponivel' };
  const imgDir = await ensureSubfolder(drv, libId, 'imagens');
  if (!imgDir) return { ok: false, error: 'pasta CanalQb_AI/biblioteca/imagens indisponivel' };

  const mime = normalizeImageMime(opts.mime) || 'image/jpeg';
  const ext = imageExtension(mime);
  const base = `${stampCompact()}_${slugify(opts.provider, 18)}_${slugify(opts.title || 'imagem', 32)}`;
  const filename = `${base}.${ext}`;
  const up = await uploadDriveBinaryFile(drv, imgDir, filename, opts.bytes, mime);
  if (!up.ok || !up.id) return { ok: false, error: up.error || 'falha ao salvar imagem no Drive' };

  const meta = [
    `Imagem: ${opts.title || filename}`,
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

  const path = `CanalQb_AI/biblioteca/imagens/${filename}`;
  try {
    await db.from('media_files').insert({
      user_id: deviceId,
      client_id: cid,
      conversation_id: String(opts.conversationId || '').slice(0, 120),
      message_id: String(opts.messageId || '').slice(0, 120),
      media_type: 'image',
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

export function stripImageMarkers(text: string): string {
  return String(text || '').replace(new RegExp(IMAGE_MARKER_SRC, 'g'), '').replace(/\n{3,}/g, '\n\n').trim();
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
      for (const k of ['url', 'image', 'image_url', 'sample', 'output']) {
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
      for (const k of ['b64_json', 'base64', 'image_base64', 'imageBase64', 'data']) {
        if (typeof x[k] === 'string' && x[k].length > 200) { found = x[k]; return; }
      }
      for (const val of Object.values(x)) walk(val, depth + 1);
    }
  };
  walk(v, 0);
  return found;
}

async function genHuggingFace(p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const model = p.model || 'black-forest-labs/FLUX.1-schnell';
  const url = p.endpoint || `https://router.huggingface.co/hf-inference/models/${model}`;
  const v = validateRemoteUrl(url);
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
  const ct = (r.headers.get('content-type') || '').toLowerCase();
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(`Hugging Face HTTP ${r.status}${t ? ' - ' + t.slice(0, 160) : ''}`);
  }
  if (ct.startsWith('image/')) {
    return { bytes: new Uint8Array(await r.arrayBuffer()), mime: ct.split(';')[0], model };
  }
  const j = await r.json().catch(() => null);
  throw new Error('Hugging Face nao retornou imagem' + (j?.error ? ': ' + String(j.error).slice(0, 160) : ''));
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

async function genWithProvider(id: string, p: ImageProviderConfig, token: string, prompt: string, timeoutMs: number): Promise<GenRaw> {
  const to = Math.max(45000, Math.min(60000, p.timeout_ms || timeoutMs || 45000));
  if (id === 'huggingface') return await genHuggingFace(p, token, prompt, to);
  if (id === 'gemini') return await genGemini(p, token, prompt, to);
  if (id === 'fal') return await genFal(p, token, prompt, to);
  if (id === 'replicate') return await genReplicate(p, token, prompt, to);
  if (id === 'bfl') return await genBfl(p, token, prompt, to);
  if (id === 'custom' || id.startsWith('custom_')) return await genCustom(p, token, prompt, to);
  throw new Error('fornecedor de geracao nao suportado');
}

// ---------------------------------------------------------------------------
// Deteccao de intencao (pesquisa x geracao)
// ---------------------------------------------------------------------------
export interface ImageIntent {
  mode: 'search' | 'generate';
  query: string;
  explicit: boolean;
}

const GEN_VERB_RE = /\b(crie|criar|cria|gere|gerar|gera|desenhe|desenhar|desenha|produza|produzir|produz|renderize|renderizar|pinte|pintar|ilustre|ilustrar|fa[cç]a|fazer|monte|montar|invente|inventar|imagine|imaginar)\b/i;
const SEARCH_VERB_RE = /\b(pesquise|pesquisar|pesquisa|procure|procurar|procura|encontre|encontrar|encontra|busque|buscar|busca|mostre|mostrar|mostra|ache|achar|traga|trazer|baixe|baixar|selecione|selecionar|quero\s+ver|me\s+(?:mostre|d[eê]|traga|envie|mande))\b/i;
const IMAGE_NOUN_RE = /\b(imagem|imagens|foto|fotos|fotografia|figura|figuras|ilustra[cç][aã]o|ilustra[cç][oõ]es|desenho|desenhos|arte|banner|logo|logotipo|avatar|wallpaper|papel\s+de\s+parede|quadro|pintura|retrato|sticker|figurinha)\b/i;
const NON_IMAGE_OBJECT_RE = /\b(crie|criar|gere|gerar|escreva|escrever|fa[cç]a|fazer|monte|montar)\s+(?:uma?\s+|o\s+|a\s+|os\s+|as\s+)?(legenda|legendas|texto|textos|descri[cç][aã]o|descri[cç][oõ]es|an[aá]lise|an[aá]lises|resumo|resumos|t[ií]tulo|t[ií]tulos|prompt|prompts|post|posts|artigo|artigos|roteiro|roteiros|c[oó]digo|c[oó]digos|script|scripts|planilha|tabela|documento|documentos|relat[oó]rio|relat[oó]rios|lista|listas|hist[oó]ria|hist[oó]rias|poema|poemas|m[uú]sica|m[uú]sicas)\b/i;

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

export function detectImageIntent(text: string): ImageIntent | null {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 600) return null;
  if (/^(como|o que|qual|quais|por que|porque|quando|onde|quem|explique|explique-me|descreva|descreve|analise|analisa|resuma|resume|traduza|traduz)\b/i.test(t)) return null;
  if (NON_IMAGE_OBJECT_RE.test(t) && !/\b(imagem|foto|desenho|figura)\s+(gerada|criada|nova)\b/i.test(t)) return null;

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
  mode: 'search' | 'generate';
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
): Promise<ImageRunResult> {
  const cfg = cfgArg || await loadImageConfig(deviceId, clientId);
  if (!cfg.settings.generate_enabled) {
    return {
      ok: false,
      mode: 'generate',
      error: 'geracao_desativada',
      message: 'A geracao de imagens por IA esta desativada. Abra Configuracoes > Imagens, Pesquisa e Geracao, ative a geracao e configure um fornecedor com o seu proprio token.',
    };
  }
  const order = Object.entries(cfg.providers)
    .filter(([id, p]) => p.enabled && (id === 'custom' || id.startsWith('custom_') || catalogById(id)?.kind === 'generate'))
    .sort((a, b) => (a[1].priority || 100) - (b[1].priority || 100));
  if (!order.length) {
    return {
      ok: false,
      mode: 'generate',
      error: 'sem_gerador',
      message: 'Nenhum gerador de imagens configurado. Abra Configuracoes > Imagens, Pesquisa e Geracao, escolha um fornecedor (Hugging Face, Google Gemini, fal.ai, Replicate, Black Forest Labs ou personalizado) e informe o seu token.',
    };
  }
  const pr = String(prompt || '').trim().slice(0, 800);
  if (!pr) return { ok: false, mode: 'generate', error: 'prompt_vazio', message: 'Informe o que voce quer gerar.' };
  const errors: string[] = [];
  for (const [id, p] of order) {
    const def = catalogById(id);
    const token = await decryptProviderToken(p);
    if (def?.needsToken && !token) {
      errors.push(`${id}: token nao configurado`);
      continue;
    }
    try {
      const raw = await genWithProvider(id, p, token, pr, cfg.settings.timeout_ms);
      let bytes: Uint8Array;
      let mime = '';
      let sourceUrl = '';
      if (raw.bytes && raw.bytes.length) {
        bytes = raw.bytes;
        mime = sniffImageMime(bytes) || normalizeImageMime(raw.mime || '') || '';
        if (!mime) throw new Error('arquivo gerado nao e uma imagem valida');
      } else if (raw.url) {
        const dl = await safeFetchImage(raw.url, cfg.settings.max_bytes, Math.max(20000, cfg.settings.timeout_ms));
        if (!dl.ok) throw new Error(dl.error);
        bytes = dl.bytes;
        mime = dl.mime;
        sourceUrl = dl.finalUrl;
      } else {
        throw new Error('fornecedor nao retornou imagem');
      }
      if (bytes.length > cfg.settings.max_bytes) throw new Error('imagem gerada muito grande');
      const model = raw.model || p.model || def?.defaultModel || '';
      const saved = await saveImageToDrive(deviceId, clientId, {
        bytes,
        mime,
        provider: id,
        title: pr.slice(0, 60),
        sourceUrl,
        generationModel: model,
        license: 'Gerada por IA',
      });
      if (!saved.ok) throw new Error(saved.error);
      return {
        ok: true,
        mode: 'generate',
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
      errors.push(`${id}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return {
    ok: false,
    mode: 'generate',
    error: 'falha_geracao',
    message: 'Nao consegui gerar a imagem agora.' + (errors.length ? ` (${errors.slice(0, 3).join('; ')})` : ''),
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

export function imageCaption(r: ImageRunResult): string {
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
  // Com imagem anexada, deixa o modelo multimodal analisar (nao troca por busca).
  if (opts?.hasImage && intent.mode === 'search') return null;
  const cfg = await loadImageConfig(deviceId, clientId);
  if (cfg.settings.auto_mode === false && !intent.explicit) return null;
  const res = intent.mode === 'generate'
    ? await generateImage(deviceId, clientId, intent.query || prompt, cfg)
    : await searchImages(deviceId, clientId, intent.query || prompt, cfg);
  if (!res.ok) {
    const msg = res.message || 'Nao foi possivel obter a imagem agora.';
    return { ...res, handled: true, reply: msg, caption: msg };
  }
  const reply = res.mode === 'generate' ? formatGenerateReply(res) : formatSearchReply(res);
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
    if (id === 'huggingface') {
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
