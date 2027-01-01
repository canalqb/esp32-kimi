// Orquestrador do Motor de Inteligencia Vocal (Emotional Voice Engine).
// Carrega/salva configuracao vocal por usuario (Google Drive + espelho no banco),
// gerencia provedores (tokens cifrados), prepara a direcao emocional (cache) e
// executa a sintese com segmentacao, adaptadores, fallback e pos-processamento PCM.
// Preserva a identidade vocal atual: por padrao continua Gemini TTS + voz escolhida.

import { db } from '../util.ts';
import {
  cleanClientId,
  ensureDriveStructure,
  getDriveAuth,
  readDriveJsonFile,
  upsertDriveJsonFile,
} from '../drive.ts';
import { decryptUserSecret, encryptUserSecret } from '../secrets.ts';
import { encodePcmToOggOpus } from '../ogg_opus.ts';
import { concatMp3, pcmToMp3, synthesizeSpeechPcm, translateSpeechMp3 } from '../audio.ts';
import {
  ALLOWED_VOICES,
  VOICE_DRIVE_FILENAME,
  VOICE_DRIVE_PATH,
  VOICE_PROVIDER_CATALOG,
  catalogById,
  mergeVoiceConfig,
  normalizeProviderConfig,
  normalizeVoiceConfig,
  sanitizeProviderConfig,
  sanitizeVoiceConfig,
  type DeliveryId,
  type EmotionId,
  type ProviderAdapter,
  type ProviderCategory,
  type VoiceCapabilities,
  type VoiceConfig,
  type VoiceDirection,
  type VoiceEmotionalState,
  type VoiceProviderConfig,
  type VoiceProviderDef,
  type VoiceSegment,
} from './voice_config.ts';
import {
  analyzeVoiceText,
  parseCompactState,
  type AnalyzeResult,
} from './emotional_engine.ts';
import {
  buildStyleInstruction,
  directionSignature,
  resolveCapabilities,
  resolveDelivery,
  type ResolvedDelivery,
} from './voice_director.ts';
import type { FestiveTheme } from '../phone_region.ts';
import { wrapSpeechWithFestiveTheme } from './festive_audio.ts';
import {
  applyGainDb,
  concatPcmWithPauses,
  normalizePcmSafe,
  pitchShiftResample,
  resamplePcm16Mono,
  whisperApprox,
  type PcmPart,
} from './voice_audio_processor.ts';
import { synthesizeWithAdapter, type AdapterResult } from './voice_adapters.ts';
import { generateMusic } from './voice_music_engine.ts';
import { verifyVoiceTicket } from './voice_ticket.ts';

const SYNTH_ADAPTERS: ProviderAdapter[] = ['gemini', 'openai', 'elevenlabs', 'google_cloud'];
const ALL_ADAPTERS: ProviderAdapter[] = ['gemini', 'openai', 'elevenlabs', 'google_cloud', 'music_custom'];
const CATEGORIES: ProviderCategory[] = ['tts_conventional', 'tts_emotional', 'tts_cloning', 'music', 'audio_processing', 'stt'];
const LOCAL_OK_IDS = new Set([
  'kokoro_local',
  'piper_local',
  'qwen3_tts_local',
  'chatterbox_local',
  'cosyvoice_local',
  'xtts_local',
]);

function nowIso() {
  return new Date().toISOString();
}

function cleanProviderId(raw: unknown): string {
  return String(raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
}

function slugify(s: string, max = 24): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max) || 'voz';
}

function maskToken(t: string): string {
  const s = String(t || '').trim();
  if (!s) return '';
  if (s.length <= 8) return '****';
  return `${s.slice(0, 4)}...${s.slice(-4)}`;
}

function defaultProviderMap(): Record<string, VoiceProviderConfig> {
  const out: Record<string, VoiceProviderConfig> = {};
  for (const def of VOICE_PROVIDER_CATALOG) {
    out[def.id] = normalizeProviderConfig(def.id, {
      enabled: def.id === 'gemini',
      priority: def.id === 'gemini' ? 10 : 100,
      endpoint: def.defaultEndpoint,
      model: def.defaultModel,
      voices: def.voices,
      languages: def.languages,
      capabilities: def.capabilities,
      limits_note: def.limitsNote,
      timeout_ms: def.timeoutMs,
    });
  }
  return out;
}

function mergeProviders(stored: Record<string, any>): Record<string, VoiceProviderConfig> {
  const out = defaultProviderMap();
  for (const [rawId, val] of Object.entries(stored || {})) {
    const id = cleanProviderId(rawId);
    if (!id) continue;
    const def = catalogById(id);
    if (!def && !id.startsWith('custom_')) continue;
    if (def && def.adapter === 'none') continue;
    out[id] = normalizeProviderConfig(id, val);
  }
  out.gemini = normalizeProviderConfig('gemini', {
    ...(out.gemini || {}),
    enabled: true,
    endpoint: out.gemini?.endpoint || catalogById('gemini')?.defaultEndpoint || '',
  });
  return out;
}

function customDef(id: string, cfg: VoiceProviderConfig): VoiceProviderDef {
  const caps = resolveCapabilities(null, cfg);
  return {
    id,
    name: cfg.name || id,
    category: cfg.category || 'tts_conventional',
    adapter: cfg.adapter || 'openai',
    needsToken: true,
    freeTier: 'Fornecedor personalizado configurado por voce. O custo/limites dependem do servico escolhido.',
    docsUrl: '',
    tokenLabel: 'Token (opcional)',
    defaultEndpoint: cfg.endpoint || '',
    defaultModel: cfg.model || '',
    models: cfg.model ? [cfg.model] : [],
    voices: cfg.voices || [],
    languages: cfg.languages || ['pt-BR'],
    capabilities: caps,
    limitsNote: cfg.limits_note || '',
    timeoutMs: cfg.timeout_ms || 30000,
    custom: true,
  };
}

function defFor(id: string, cfg?: VoiceProviderConfig | null): VoiceProviderDef | null {
  const cat = catalogById(id);
  if (cat) {
    if (cat.adapter === 'none') return null;
    return cat;
  }
  if (id.startsWith('custom_') && cfg) return customDef(id, cfg);
  return null;
}

export interface LoadedVoiceConfig {
  config: VoiceConfig;
  providers: Record<string, VoiceProviderConfig>;
  drive_connected: boolean;
  account: string;
  atualizado_em: string;
  source: 'drive' | 'db' | 'default';
}

export async function loadVoiceConfig(deviceId: string, clientId = 'default'): Promise<LoadedVoiceConfig> {
  const cid = cleanClientId(clientId);
  let config: VoiceConfig | null = null;
  let providers: Record<string, VoiceProviderConfig> | null = null;
  let driveConnected = false;
  let account = '';
  let atualizado = '';
  let source: 'drive' | 'db' | 'default' = 'default';

  try {
    const st = await ensureDriveStructure(deviceId, cid);
    if (st.ok) {
      const drv = await getDriveAuth(deviceId, cid);
      if (drv) {
        driveConnected = true;
        account = st.account || '';
        const raw = await readDriveJsonFile(drv, st.config_folder_id, VOICE_DRIVE_FILENAME);
        if (raw && typeof raw === 'object') {
          config = normalizeVoiceConfig(raw.settings && typeof raw.settings === 'object' ? raw.settings : raw);
          providers = mergeProviders(raw.providers && typeof raw.providers === 'object' ? raw.providers : {});
          atualizado = String(raw.atualizado_em || '');
          source = 'drive';
        }
      }
    }
  } catch (_) { /* Drive opcional na leitura; cai no banco */ }

  if (!config) {
    try {
      const { data: srow } = await db
        .from('voice_settings')
        .select('*')
        .eq('user_id', deviceId)
        .eq('client_id', cid)
        .maybeSingle();
      if (srow?.settings) {
        config = normalizeVoiceConfig(srow.settings);
        atualizado = String(srow.updated_at || '');
        source = 'db';
      }
    } catch (_) { /* tabela pode nao existir antes da migracao */ }
    try {
      const { data: prows } = await db
        .from('voice_provider_configs')
        .select('*')
        .eq('user_id', deviceId)
        .eq('client_id', cid);
      if (prows && prows.length) {
        const rawProv: Record<string, any> = {};
        for (const row of prows) {
          rawProv[row.provider] = {
            enabled: row.enabled,
            priority: row.priority,
            endpoint: row.endpoint,
            model: row.model,
            token_enc: row.encrypted_token,
            token_hint: row.token_hint,
            category: row.category,
            adapter: row.adapter,
            ...(row.configuration && typeof row.configuration === 'object' ? row.configuration : {}),
            last_test_status: row.last_test_status,
            updated_at: row.updated_at,
          };
        }
        providers = mergeProviders(rawProv);
      }
    } catch (_) { /* tabela pode nao existir antes da migracao */ }
  }

  if (!config) config = normalizeVoiceConfig({});
  if (!providers) providers = defaultProviderMap();
  return { config, providers, drive_connected: driveConnected, account, atualizado_em: atualizado, source };
}

export async function saveVoiceConfig(
  deviceId: string,
  clientId: string,
  config: VoiceConfig,
  providers: Record<string, VoiceProviderConfig>,
): Promise<{ ok: true; file_id: string; path: string; atualizado_em: string } | { ok: false; error: string }> {
  const cid = cleanClientId(clientId);
  const now = nowIso();
  const cfg = normalizeVoiceConfig({ ...config, updated_at: now });
  const provOut: Record<string, VoiceProviderConfig> = {};
  for (const [rawId, p] of Object.entries(providers || {})) {
    const id = cleanProviderId(rawId);
    if (!id) continue;
    const def = catalogById(id);
    if (!def && !id.startsWith('custom_')) continue;
    if (def && def.adapter === 'none') continue;
    provOut[id] = normalizeProviderConfig(id, { ...p, updated_at: p.updated_at || now });
  }
  if (provOut.gemini) provOut.gemini.enabled = true;

  const st = await ensureDriveStructure(deviceId, cid);
  if (!st.ok) return { ok: false, error: `Google Drive obrigatorio: ${st.error}` };
  const drv = await getDriveAuth(deviceId, cid);
  if (!drv) return { ok: false, error: 'Google Drive nao conectado' };

  const doc = {
    atualizado_em: now,
    client_id: cid,
    conta: st.account || '',
    pasta_canalqb_id: st.folder_id,
    settings: cfg,
    providers: provOut,
  };
  const up = await upsertDriveJsonFile(drv, st.config_folder_id, VOICE_DRIVE_FILENAME, doc);
  if (!up.ok) return { ok: false, error: up.error || 'falha ao salvar no Drive' };

  // Espelho operacional no banco (best-effort; tokens ja cifrados).
  try {
    await db.from('voice_settings').upsert(
      { user_id: deviceId, client_id: cid, settings: cfg, updated_at: now },
      { onConflict: 'user_id,client_id' },
    );
    const keep = new Set<string>();
    for (const [id, p] of Object.entries(provOut)) {
      const def = catalogById(id);
      const isDefault = !!def && !p.token_enc && !p.enabled && !p.last_test_status && !id.startsWith('custom_');
      if (isDefault) continue;
      keep.add(id);
      await db.from('voice_provider_configs').upsert(
        {
          user_id: deviceId,
          client_id: cid,
          provider: id,
          category: p.category || def?.category || 'tts_conventional',
          adapter: p.adapter || def?.adapter || 'none',
          encrypted_token: p.token_enc || '',
          token_hint: p.token_hint || '',
          endpoint: p.endpoint || '',
          model: p.model || '',
          configuration: {
            name: p.name,
            voice: p.voice,
            voices: p.voices,
            languages: p.languages,
            capabilities: p.capabilities,
            limits_note: p.limits_note,
            timeout_ms: p.timeout_ms,
            clone_consent: !!p.clone_consent,
          },
          enabled: !!p.enabled,
          priority: p.priority || 100,
          last_test_status: p.last_test_status || '',
          updated_at: now,
        },
        { onConflict: 'user_id,client_id,provider' },
      );
    }
    const existing = await db
      .from('voice_provider_configs')
      .select('provider')
      .eq('user_id', deviceId)
      .eq('client_id', cid);
    for (const row of existing.data || []) {
      if (!keep.has(row.provider)) {
        await db
          .from('voice_provider_configs')
          .delete()
          .eq('user_id', deviceId)
          .eq('client_id', cid)
          .eq('provider', row.provider);
      }
    }
  } catch (_) { /* espelho no banco e opcional; Drive e a fonte principal */ }

  return { ok: true, file_id: up.id, path: VOICE_DRIVE_PATH, atualizado_em: now };
}

export async function updateVoiceSettings(deviceId: string, clientId: string, patch: Record<string, any>) {
  const loaded = await loadVoiceConfig(deviceId, clientId);
  let next = mergeVoiceConfig(loaded.config, patch);
  // Se apenas o perfil mudou, aplica os parametros do perfil.
  const keys = Object.keys(patch || {}).filter((k) => k !== 'profile' && k !== 'apply_profile');
  if (patch?.profile && keys.length === 0) {
    const prof = (await import('./voice_config.ts')).profileSettings(String(patch.profile), loaded.config.custom_profiles);
    if (prof) next = mergeVoiceConfig({ ...loaded.config, ...prof }, { ...patch, ...prof });
  }
  const saved = await saveVoiceConfig(deviceId, clientId, next, loaded.providers);
  if (!saved.ok) return { ok: false as const, error: saved.error };
  return {
    ok: true as const,
    config: sanitizeVoiceConfig(next, loaded.providers, {
      drive_connected: true,
      account: loaded.account,
      atualizado_em: saved.atualizado_em,
    }),
    drive_file: saved.path,
  };
}

function endpointAllowed(raw: string, allowLocal: boolean): boolean {
  if (!raw) return true;
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:') return true;
    if (allowLocal && u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) return true;
    return false;
  } catch (_) {
    return false;
  }
}

function parseList(v: unknown, max = 80): string[] | undefined {
  if (v === undefined || v === null) return undefined;
  const arr = Array.isArray(v) ? v : String(v).split(/[,\n;]+/);
  return arr.map((x) => String(x || '').trim()).filter(Boolean).slice(0, max);
}

export async function saveProviderConfig(deviceId: string, clientId: string, input: Record<string, any>) {
  let id = cleanProviderId(input.provider);
  if (!id) return { ok: false as const, error: 'provedor obrigatorio' };
  if (id === 'custom') {
    const slug = slugify(String(input.name || input.model || input.adapter || 'endpoint'), 24);
    id = `custom_${slug}`;
  }
  let def = catalogById(id);
  const loaded = await loadVoiceConfig(deviceId, clientId);
  const prev = loaded.providers[id];
  if (!def && !id.startsWith('custom_')) return { ok: false as const, error: 'provedor desconhecido' };
  if (def && def.adapter === 'none') return { ok: false as const, error: 'este provedor e apenas informativo e nao sintetiza voz' };
  if (id === 'gemini') {
    // Gemini usa a chave do servidor; nao precisa de token do usuario.
    input = { ...input, token: '', api_key: '', clear_token: true };
  }

  const adapterRaw = String(input.adapter || prev?.adapter || def?.adapter || '').trim().toLowerCase() as ProviderAdapter;
  if (!ALL_ADAPTERS.includes(adapterRaw)) {
    return { ok: false as const, error: 'adaptador invalido (use gemini, openai, elevenlabs, google_cloud ou music_custom)' };
  }
  const categoryRaw = String(input.category || prev?.category || def?.category || (adapterRaw === 'music_custom' ? 'music' : 'tts_conventional')).trim() as ProviderCategory;
  if (!CATEGORIES.includes(categoryRaw)) return { ok: false as const, error: 'categoria invalida' };

  const base = prev || normalizeProviderConfig(id, {
    adapter: adapterRaw,
    category: categoryRaw,
    endpoint: def?.defaultEndpoint || '',
    model: def?.defaultModel || '',
    voices: def?.voices || [],
    languages: def?.languages || ['pt-BR'],
    capabilities: def?.capabilities || {},
    limits_note: def?.limitsNote || '',
    timeout_ms: def?.timeoutMs || 30000,
  });
  const next: VoiceProviderConfig = { ...base, adapter: adapterRaw, category: categoryRaw };

  if (typeof input.enabled === 'boolean') next.enabled = input.enabled;
  if (input.priority !== undefined && Number.isFinite(Number(input.priority))) {
    next.priority = Math.max(1, Math.min(999, Math.round(Number(input.priority))));
  }
  if (input.name !== undefined) next.name = String(input.name || '').trim().slice(0, 100) || next.name;
  if (input.endpoint !== undefined) {
    const ep = String(input.endpoint || '').trim().slice(0, 500);
    if (!endpointAllowed(ep, LOCAL_OK_IDS.has(id))) {
      return { ok: false as const, error: 'endpoint deve usar https:// (http:// local permitido apenas para Kokoro/XTTS em 127.0.0.1 ou localhost)' };
    }
    next.endpoint = ep;
  }
  if (input.model !== undefined) next.model = String(input.model || '').trim().slice(0, 160);
  if (input.voice !== undefined) next.voice = String(input.voice || '').trim().slice(0, 120);
  const voices = parseList(input.voices, 80);
  if (voices !== undefined) next.voices = voices;
  const langs = parseList(input.languages, 20);
  if (langs !== undefined) next.languages = langs;
  if (input.limits_note !== undefined) next.limits_note = String(input.limits_note || '').slice(0, 300);
  if (input.timeout_ms !== undefined && Number.isFinite(Number(input.timeout_ms))) {
    next.timeout_ms = Math.max(3000, Math.min(120000, Math.round(Number(input.timeout_ms))));
  }
  if (input.capabilities && typeof input.capabilities === 'object') {
    const c = input.capabilities;
    const caps: Partial<VoiceCapabilities> = { ...(next.capabilities || {}) };
    for (const k of ['streaming', 'ssml', 'emotions', 'speed', 'pitch', 'whisper', 'singing', 'cloning', 'music'] as const) {
      if (typeof c[k] === 'boolean') caps[k] = c[k];
    }
    if (Array.isArray(c.formats)) caps.formats = c.formats.map((f: any) => String(f || '').trim()).filter(Boolean).slice(0, 8);
    next.capabilities = caps;
  }

  // Clonagem: exige consentimento expresso do dono da voz.
  if (categoryRaw === 'tts_cloning' || input.clone_consent === true) {
    const consent = input.clone_consent === true ? true : !!base.clone_consent;
    if (categoryRaw === 'tts_cloning' && !consent) {
      return { ok: false as const, error: 'Clonagem de voz exige autorizacao expressa (clone_consent=true) do dono da voz' };
    }
    next.clone_consent = consent;
  }

  const token = String(input.token ?? input.api_key ?? '').trim();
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
  next.updated_at = nowIso();

  loaded.providers[id] = normalizeProviderConfig(id, next);
  const saved = await saveVoiceConfig(deviceId, clientId, loaded.config, loaded.providers);
  if (!saved.ok) return { ok: false as const, error: saved.error };
  return {
    ok: true as const,
    provider: id,
    config: sanitizeVoiceConfig(loaded.config, loaded.providers, {
      drive_connected: true,
      account: loaded.account,
      atualizado_em: saved.atualizado_em,
    }),
    drive_file: saved.path,
  };
}

export async function deleteProviderConfig(deviceId: string, clientId: string, provider: string) {
  const id = cleanProviderId(provider);
  if (!id) return { ok: false as const, error: 'provedor obrigatorio' };
  if (id === 'gemini') return { ok: false as const, error: 'Gemini e a voz padrao e nao pode ser removido' };
  const loaded = await loadVoiceConfig(deviceId, clientId);
  if (!loaded.providers[id]) return { ok: false as const, error: 'provedor nao configurado' };
  const def = catalogById(id);
  if (def) {
    loaded.providers[id] = normalizeProviderConfig(id, {
      enabled: false,
      endpoint: def.defaultEndpoint,
      model: def.defaultModel,
      voices: def.voices,
      languages: def.languages,
      capabilities: def.capabilities,
      limits_note: def.limitsNote,
      timeout_ms: def.timeoutMs,
    });
  } else {
    delete loaded.providers[id];
  }
  const saved = await saveVoiceConfig(deviceId, clientId, loaded.config, loaded.providers);
  if (!saved.ok) return { ok: false as const, error: saved.error };
  return {
    ok: true as const,
    config: sanitizeVoiceConfig(loaded.config, loaded.providers, {
      drive_connected: true,
      account: loaded.account,
      atualizado_em: saved.atualizado_em,
    }),
    drive_file: saved.path,
  };
}

export function pickMusicProvider(providers: Record<string, VoiceProviderConfig>): { def: VoiceProviderDef; cfg: VoiceProviderConfig } | null {
  let best: { def: VoiceProviderDef; cfg: VoiceProviderConfig } | null = null;
  for (const def of VOICE_PROVIDER_CATALOG) {
    if (def.adapter !== 'music_custom') continue;
    const cfg = providers[def.id];
    if (cfg?.enabled && cfg.adapter === 'music_custom') {
      if (!best || (cfg.priority || 100) < (best.cfg.priority || 100)) best = { def, cfg };
    }
  }
  for (const [id, cfg] of Object.entries(providers)) {
    if (!id.startsWith('custom_') || !cfg.enabled || cfg.adapter !== 'music_custom') continue;
    const def = customDef(id, cfg);
    if (!best || (cfg.priority || 100) < (best.cfg.priority || 100)) best = { def, cfg };
  }
  return best;
}

export function resolveProviderForRun(
  config: VoiceConfig,
  providers: Record<string, VoiceProviderConfig>,
): { def: VoiceProviderDef; cfg: VoiceProviderConfig } {
  const gdef = catalogById('gemini')!;
  const gcfg = providers.gemini || defaultProviderMap().gemini;
  if (config.provider_mode === 'manual') {
    const want = cleanProviderId(config.provider);
    const candidates: Array<{ def: VoiceProviderDef; cfg: VoiceProviderConfig }> = [];
    for (const def of VOICE_PROVIDER_CATALOG) {
      if (!SYNTH_ADAPTERS.includes(def.adapter)) continue;
      const cfg = providers[def.id];
      if (cfg && cfg.enabled) candidates.push({ def, cfg });
    }
    for (const [id, cfg] of Object.entries(providers)) {
      if (!id.startsWith('custom_') || !cfg.enabled) continue;
      if (!SYNTH_ADAPTERS.includes(cfg.adapter as ProviderAdapter)) continue;
      candidates.push({ def: customDef(id, cfg), cfg });
    }
    const exact = candidates.find((c) => c.def.id === want);
    if (exact) return exact;
    candidates.sort((a, b) => (a.cfg.priority || 100) - (b.cfg.priority || 100));
    if (candidates.length) return candidates[0];
  }
  return { def: gdef, cfg: gcfg };
}

export async function testVoiceProvider(
  deviceId: string,
  clientId: string,
  providerId: string,
  geminiKey: string,
) {
  const loaded = await loadVoiceConfig(deviceId, clientId);
  let id = cleanProviderId(providerId);
  if (!id) id = loaded.config.provider_mode === 'manual' ? cleanProviderId(loaded.config.provider) : 'gemini';
  if (!id) id = 'gemini';
  const cfg = loaded.providers[id];
  const def = defFor(id, cfg);
  if (!def || !cfg) return { ok: false as const, error: 'provedor desconhecido' };
  if (def.adapter === 'none') return { ok: false as const, error: 'este provedor e apenas informativo e nao sintetiza voz' };

  const isMusic = def.adapter === 'music_custom';
  const testText = isMusic
    ? 'Parabens para voce, nesta data querida, muita felicidade, muitos anos de vida!'
    : 'Ola! Esta e uma demonstracao da minha voz com o motor de inteligencia vocal.';
  const testCfg = normalizeVoiceConfig({
    ...loaded.config,
    enabled: true,
    provider_mode: 'manual',
    provider: id,
    voice: (ALLOWED_VOICES as readonly string[]).includes(loaded.config.voice) ? loaded.config.voice : 'Aoede',
  });
  const analysis = analyzeVoiceText({ text: testText, config: testCfg, voice: testCfg.voice });
  let ok = false;
  let err = '';
  let model = cfg.model || def.defaultModel;
  try {
    if (isMusic) {
      let token = '';
      if (cfg.token_enc) {
        try { token = await decryptUserSecret(cfg.token_enc); } catch (_) { /* token invalido */ }
      }
      const mr = await generateMusic({
        text: testText,
        direction: { ...analysis.direction, delivery: 'singing' },
        config: testCfg,
        provider: def,
        cfg: { ...cfg, enabled: true },
        token,
        format: 'mp3',
      });
      ok = mr.ok;
      err = mr.error || '';
      model = mr.model || model;
    } else {
      const caps = resolveCapabilities(def, cfg);
      const resolved = resolveDelivery(analysis.direction, testCfg, caps);
      const style = buildStyleInstruction(analysis.direction, testCfg, caps, resolved);
      let token = '';
      if (def.adapter === 'gemini') token = geminiKey;
      else if (cfg.token_enc) {
        try { token = await decryptUserSecret(cfg.token_enc); } catch (_) { /* token invalido */ }
      }
      if (def.adapter !== 'gemini' && def.needsToken && !token) {
        ok = false;
        err = 'token nao configurado para este provedor';
      } else {
        const r = await synthesizeWithAdapter({
          provider: def,
          cfg: { ...cfg, enabled: true },
          token,
          text: analysis.cleanedText,
          voice: testCfg.voice,
          direction: analysis.direction,
          config: testCfg,
          caps,
          resolved,
          styleInstruction: style,
          format: 'mp3',
          geminiKey,
        });
        ok = !!(r.ok && (r.pcm?.length || r.rawAudio?.length));
        err = r.error || (ok ? '' : 'provedor nao retornou audio');
        model = r.model || model;
      }
    }
  } catch (e) {
    err = (e instanceof Error ? e.message : String(e)).slice(0, 240);
  }
  const status = ok ? `ok ${nowIso()}` : `erro: ${err.slice(0, 200)}`;
  loaded.providers[id] = { ...cfg, last_test_status: status, updated_at: nowIso() };
  try {
    await saveVoiceConfig(deviceId, clientId, loaded.config, loaded.providers);
  } catch (_) { /* teste vale mesmo se nao conseguir salvar o status */ }
  return ok
    ? { ok: true as const, provider: id, model, message: `Teste de voz concluido com sucesso (${def.name}, ${model}).` }
    : { ok: false as const, provider: id, model, error: err || 'falha no teste de voz' };
}

// ---------------------------------------------------------------------------
// Execucao: preparar direcao (para cache) e sintetizar
// ---------------------------------------------------------------------------

export interface VoiceRunInput {
  text: string;
  voice?: string;
  format?: 'mp3' | 'ogg';
  voice_config?: any;
  state?: any;
  context?: string;
  voice_ticket?: string;
  deviceId?: string;
  clientId?: string;
  geminiKey?: string;
  kbps?: number;
}

export interface PreparedVoiceRun {
  config: VoiceConfig;
  providers: Record<string, VoiceProviderConfig>;
  analysis: AnalyzeResult;
  providerDef: VoiceProviderDef;
  providerCfg: VoiceProviderConfig;
  musicProvider?: { def: VoiceProviderDef; cfg: VoiceProviderConfig };
  voice: string;
  signature: string;
  loadedFrom: 'ticket' | 'device' | 'client' | 'default';
  driveConnected: boolean;
  deviceId?: string;
}

/** Carrega todas as chaves Gemini ativas (env + chaves cadastradas pelo usuario/admin no painel). */
export async function loadDeviceGeminiKeys(deviceId: string | undefined, envKey = ''): Promise<string[]> {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (k: string) => {
    const clean = String(k || '').trim();
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  };
  if (envKey) push(envKey);
  if (!deviceId) return out;
  try {
    const { data: prov } = await db
      .from('ai_providers')
      .select('id')
      .eq('slug', 'gemini')
      .eq('is_active', true)
      .maybeSingle();
    if (!prov?.id) return out;
    const { data: creds } = await db
      .from('user_model_credentials')
      .select('encrypted_key, client_id, created_at')
      .eq('user_id', deviceId)
      .eq('provider_id', prov.id)
      .eq('is_active', true)
      .order('created_at', { ascending: true });
    const sorted = [...(creds || [])].sort((a: any, b: any) => {
      const ca = a.client_id === 'default' ? 0 : 1;
      const cb = b.client_id === 'default' ? 0 : 1;
      if (ca !== cb) return ca - cb;
      return (Date.parse(a.created_at || '') || 0) - (Date.parse(b.created_at || '') || 0);
    });
    for (const c of sorted) {
      if (!c?.encrypted_key) continue;
      try {
        const plain = await decryptUserSecret(String(c.encrypted_key));
        if (plain) push(plain);
      } catch (_) { /* ignora chave corrompida */ }
    }
  } catch (_) { /* banco opcional */ }
  return out;
}

export interface VoiceRunResult {
  ok: boolean;
  error?: string;
  bytes?: Uint8Array;
  mime?: string;
  voice: string;
  provider: string;
  model: string;
  applied: string;
  approximate: boolean;
  note: string;
  singing_mode: string;
  direction: VoiceDirection;
  state: VoiceEmotionalState;
  segments: Array<Record<string, any>>;
  signature: string;
  enabled: boolean;
}

export async function prepareVoiceRun(
  input: VoiceRunInput,
): Promise<{ ok: true; run: PreparedVoiceRun } | { ok: false; error: string }> {
  const text = String(input.text || '').trim();
  if (!text) return { ok: false, error: 'text e obrigatorio' };

  let baseConfig: VoiceConfig | null = null;
  let providers: Record<string, VoiceProviderConfig> | null = null;
  let loadedFrom: PreparedVoiceRun['loadedFrom'] = 'default';
  let driveConnected = false;
  let resolvedDeviceId = input.deviceId || '';

  if (input.voice_ticket) {
    const payload = await verifyVoiceTicket(input.voice_ticket);
    if (payload) {
      resolvedDeviceId = payload.d || resolvedDeviceId;
      const loaded = await loadVoiceConfig(payload.d, payload.c);
      baseConfig = loaded.config;
      providers = loaded.providers;
      loadedFrom = 'ticket';
      driveConnected = loaded.drive_connected;
    }
  }
  if (!baseConfig && input.deviceId) {
    const loaded = await loadVoiceConfig(input.deviceId, input.clientId || 'default');
    baseConfig = loaded.config;
    providers = loaded.providers;
    loadedFrom = 'device';
    driveConnected = loaded.drive_connected;
  }
  if (!baseConfig) {
    baseConfig = normalizeVoiceConfig({});
    providers = defaultProviderMap();
  }
  if (!providers) providers = defaultProviderMap();
  if (!providers.gemini) providers.gemini = defaultProviderMap().gemini;
  providers.gemini.enabled = true;

  let config = baseConfig;
  if (input.voice_config && typeof input.voice_config === 'object') {
    config = mergeVoiceConfig(baseConfig, input.voice_config);
  }

  const reqVoice = String(input.voice || '').trim();
  const voice = (ALLOWED_VOICES as readonly string[]).includes(reqVoice)
    ? reqVoice
    : (ALLOWED_VOICES as readonly string[]).includes(config.voice)
      ? config.voice
      : 'Aoede';

  let state: Partial<VoiceEmotionalState> | null = null;
  if (typeof input.state === 'string') state = parseCompactState(input.state);
  else if (input.state && typeof input.state === 'object') state = input.state as Partial<VoiceEmotionalState>;

  const analysis = analyzeVoiceText({ text, config, state, context: input.context, voice });
  if (!analysis.cleanedText) return { ok: false, error: 'texto vazio para sintese' };

  let providerDef = catalogById('gemini')!;
  let providerCfg = providers.gemini;
  let musicProvider: { def: VoiceProviderDef; cfg: VoiceProviderConfig } | undefined;

  if (config.enabled) {
    if (analysis.direction.delivery === 'singing') {
      const mp = pickMusicProvider(providers);
      if (mp) musicProvider = mp;
    }
    const res = resolveProviderForRun(config, providers);
    providerDef = res.def;
    providerCfg = res.cfg;
  } else {
    const neutralSeg: VoiceSegment = {
      index: 0,
      text: analysis.cleanedText,
      direction: {
        ...analysis.direction,
        emotion: 'neutral',
        delivery: 'natural',
        emotion_intensity: 0,
        speed: config.speed,
        pitch: config.pitch,
        volume: config.volume,
        pauses: [],
        effects: { breathing: false, laugh: false, crying: false, whisper: false, shout: false, singing: false },
        music_generation: false,
      },
      pause_after_ms: 0,
    };
    analysis.segments = [neutralSeg];
    analysis.direction = neutralSeg.direction;
    analysis.state = {
      ...analysis.state,
      current_emotion: 'neutral',
      current_delivery: 'natural',
      emotion_intensity: 0,
      active_effects: [],
    };
  }

  const signature = config.enabled ? directionSignature(analysis.direction, config) : 'off';
  return {
    ok: true,
    run: {
      config,
      providers,
      analysis,
      providerDef,
      providerCfg,
      musicProvider,
      voice,
      signature,
      loadedFrom,
      driveConnected,
      deviceId: resolvedDeviceId || undefined,
    },
  };
}

interface SegmentSynthResult {
  ok: boolean;
  pcm?: Uint8Array;
  rate?: number;
  rawAudio?: Uint8Array;
  rawMime?: string;
  provider: string;
  model: string;
  applied: string;
  approximate: boolean;
  note: string;
  error?: string;
  usedFallback?: boolean;
}

function isLocalLoopbackEndpoint(ep: string): boolean {
  return /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(\/|$)/i.test(String(ep || '').trim());
}

/** Monta a cadeia de provedores de sintese: provedor primario primeiro e depois
 *  todos os demais provedores habilitados ordenados por prioridade (para fallback
 *  automatico quando houver erro de cota/indisponibilidade). */
function buildSynthCandidates(
  run: PreparedVoiceRun,
  hasGeminiKeys: boolean,
): Array<{ def: VoiceProviderDef; cfg: VoiceProviderConfig }> {
  const out: Array<{ def: VoiceProviderDef; cfg: VoiceProviderConfig }> = [];
  const seen = new Set<string>();
  const add = (def: VoiceProviderDef, cfg: VoiceProviderConfig) => {
    if (!def || !cfg || seen.has(def.id)) return;
    if (!SYNTH_ADAPTERS.includes((cfg.adapter || def.adapter) as ProviderAdapter)) return;
    if (def.adapter !== 'gemini' && isLocalLoopbackEndpoint(cfg.endpoint || def.defaultEndpoint)) return;
    seen.add(def.id);
    out.push({ def, cfg });
  };

  add(run.providerDef, run.providerCfg);

  const extras: Array<{ def: VoiceProviderDef; cfg: VoiceProviderConfig }> = [];
  for (const def of VOICE_PROVIDER_CATALOG) {
    if (!SYNTH_ADAPTERS.includes(def.adapter)) continue;
    const cfg = run.providers[def.id];
    if (!cfg || !cfg.enabled || seen.has(def.id)) continue;
    if (def.adapter === 'gemini' && !hasGeminiKeys) continue;
    if (def.adapter !== 'gemini' && def.needsToken && !cfg.token_enc) continue;
    if (def.adapter !== 'gemini' && isLocalLoopbackEndpoint(cfg.endpoint || def.defaultEndpoint)) continue;
    extras.push({ def, cfg });
  }
  for (const [id, cfg] of Object.entries(run.providers || {})) {
    if (!id.startsWith('custom_') || !cfg?.enabled || seen.has(id)) continue;
    if (!SYNTH_ADAPTERS.includes((cfg.adapter || '') as ProviderAdapter)) continue;
    if (isLocalLoopbackEndpoint(cfg.endpoint)) continue;
    extras.push({ def: customDef(id, cfg), cfg });
  }
  extras.sort((a, b) => (a.cfg.priority || 100) - (b.cfg.priority || 100));
  for (const item of extras) add(item.def, item.cfg);
  return out;
}

async function synthSegment(
  run: PreparedVoiceRun,
  seg: VoiceSegment,
  opts: { format: 'mp3' | 'ogg'; geminiKey: string; geminiKeys?: string[]; needPcm: boolean },
): Promise<SegmentSynthResult> {
  const { config, voice } = run;
  const geminiKeys = Array.isArray(opts.geminiKeys) && opts.geminiKeys.length
    ? opts.geminiKeys
    : (opts.geminiKey ? [opts.geminiKey] : []);
  const geminiKey = geminiKeys[0] || opts.geminiKey || '';
  const direction = seg.direction;
  const candidates = buildSynthCandidates(run, geminiKeys.length > 0);

  let def = run.providerDef;
  let cfg = run.providerCfg;
  let caps = resolveCapabilities(def, cfg);
  let resolved = resolveDelivery(direction, config, caps);
  let usedFallback = false;
  let r: AdapterResult | null = null;
  const providerErrors = new Map<string, string>();

  for (let idx = 0; idx < candidates.length; idx++) {
    const cand = candidates[idx];
    const cdef = cand.def;
    const ccfg = cand.cfg;
    const ccaps = resolveCapabilities(cdef, ccfg);
    const cresolved = resolveDelivery(direction, config, ccaps);
    let cr: AdapterResult;

    if (cdef.adapter === 'gemini') {
      if (!geminiKeys.length) {
        cr = { ok: false, error: 'GEMINI_API_KEY nao configurada', provider: 'gemini', model: ccfg.model || cdef.defaultModel };
      } else {
        cr = await synthesizeWithAdapter({
          provider: cdef,
          cfg: ccfg,
          token: geminiKey,
          text: seg.text,
          voice,
          direction,
          config,
          caps: ccaps,
          resolved: cresolved,
          styleInstruction: '',
          format: opts.format,
          geminiKey,
          geminiKeys,
        });
      }
    } else {
      let token = '';
      if (ccfg.token_enc) {
        try { token = await decryptUserSecret(ccfg.token_enc); } catch (_) { /* token invalido */ }
      }
      if (cdef.needsToken && !token) {
        cr = { ok: false, error: `token do provedor ${cdef.name} nao configurado`, provider: cdef.id, model: ccfg.model || cdef.defaultModel };
      } else {
        const style = buildStyleInstruction(direction, config, ccaps, cresolved);
        cr = await synthesizeWithAdapter({
          provider: cdef,
          cfg: ccfg,
          token,
          text: seg.text,
          voice,
          direction,
          config,
          caps: ccaps,
          resolved: cresolved,
          styleInstruction: style,
          format: opts.format,
          geminiKey,
          geminiKeys,
        });
      }
    }

    const usable = !!(cr.ok && (cr.pcm?.length || (cr.rawAudio?.length && (!opts.needPcm || cr.rawMime === 'audio/mpeg'))));
    if (usable) {
      r = cr;
      def = cdef;
      cfg = ccfg;
      caps = ccaps;
      resolved = cresolved;
      usedFallback = idx > 0;
      break;
    }
    const errMsg = cr.error || (cr.rawAudio ? 'provedor retornou audio bruto sem suporte a segmentacao' : 'falha no provedor');
    providerErrors.set(cdef.id, errMsg);
    if (idx === 0) r = cr;
  }

  if (!r || !r.ok || (!r.pcm?.length && !r.rawAudio)) {
    const errSummary = Array.from(providerErrors.values()).slice(0, 3).join('; ') || r?.error || 'falha ao sintetizar segmento';
    return {
      ok: false,
      error: errSummary.slice(0, 320),
      provider: def.id,
      model: cfg.model || def.defaultModel,
      applied: resolved.applied,
      approximate: resolved.approximate,
      note: resolved.note,
      usedFallback,
    };
  }

  let pcm = r.pcm;
  let rate = r.rate || 24000;
  if (pcm && pcm.length) {
    pcm = resamplePcm16Mono(pcm, rate, 24000);
    rate = 24000;
    const delivery = resolved.delivery;
    const isWhisper = delivery === 'whisper' || delivery === 'dramatic_whisper' || delivery === 'secret';
    let gainDb = 0;
    if (resolved.applied === 'processing') {
      if (isWhisper) {
        pcm = whisperApprox(pcm, rate);
      } else {
        gainDb = 20 * Math.log10(Math.max(0.15, Math.min(1, direction.volume / 100)));
      }
      if (!caps.pitch && Math.abs(config.pitch) >= 0.5) {
        pcm = pitchShiftResample(pcm, config.pitch);
      }
    } else if (!usedFallback) {
      // Provedor recebeu a direcao via tags/SSML/parametros; aplica apenas
      // ajustes suaves de seguranca e tom/volume quando nao ha controle nativo.
      if (isWhisper) gainDb = -4;
      else if (delivery === 'shout') gainDb = 2;
      if (config.volume < 100) gainDb += 20 * Math.log10(Math.max(0.2, config.volume / 100));
      if (!caps.pitch && Math.abs(config.pitch) >= 0.5) pcm = pitchShiftResample(pcm, config.pitch);
    }
    if (gainDb && Math.abs(gainDb) >= 0.3) pcm = applyGainDb(pcm, gainDb);
  }

  return {
    ok: true,
    pcm,
    rate,
    rawAudio: r.rawAudio,
    rawMime: r.rawMime,
    provider: r.provider || def.id,
    model: r.model || cfg.model || def.defaultModel,
    applied: resolved.applied,
    approximate: resolved.approximate,
    note: resolved.note,
    usedFallback,
  };
}

export async function synthesizePreparedVoiceRun(
  run: PreparedVoiceRun,
  opts: { format: 'mp3' | 'ogg'; geminiKey: string; geminiKeys?: string[]; kbps?: number; festiveTheme?: FestiveTheme },
): Promise<VoiceRunResult> {
  const { config, analysis, voice } = run;
  const format = opts.format === 'ogg' ? 'ogg' : 'mp3';
  const kbps = opts.kbps || (format === 'mp3' ? 64 : 24);
  const mime = format === 'ogg' ? 'audio/ogg' : 'audio/mpeg';
  const baseResult = (): VoiceRunResult => ({
    ok: true,
    voice,
    provider: run.providerDef.id,
    model: run.providerCfg.model || run.providerDef.defaultModel,
    applied: 'native',
    approximate: false,
    note: '',
    singing_mode: '',
    direction: analysis.direction,
    state: analysis.state,
    segments: [],
    signature: run.signature,
    enabled: config.enabled,
  });

  // Motor de canto/musica separado: usa provedor musical quando configurado.
  if (config.enabled && analysis.direction.delivery === 'singing' && run.musicProvider) {
    const mdef = run.musicProvider.def;
    const mcfg = run.musicProvider.cfg;
    let mtoken = '';
    if (mcfg.token_enc) {
      try { mtoken = await decryptUserSecret(mcfg.token_enc); } catch (_) { /* token invalido */ }
    }
    const mr = await generateMusic({
      text: analysis.cleanedText,
      direction: analysis.direction,
      config,
      provider: mdef,
      cfg: mcfg,
      token: mtoken,
      format,
    });
    if (mr.ok && (mr.pcm?.length || mr.rawAudio?.length)) {
      if (mr.rawAudio && mr.rawMime) {
        const out = baseResult();
        out.bytes = mr.rawAudio;
        out.mime = mr.rawMime;
        out.provider = mr.provider || mdef.id;
        out.model = mr.model || mcfg.model;
        out.applied = 'native';
        out.singing_mode = 'music_provider';
        out.note = 'Canto/geracao musical pelo provedor configurado.';
        out.segments = [{ index: 0, text: analysis.cleanedText, emotion: analysis.direction.emotion, delivery: 'singing', applied: 'native', approximate: false, note: out.note, pause_after_ms: 0 }];
        return out;
      }
      if (mr.pcm?.length) {
        const pcm = resamplePcm16Mono(mr.pcm, mr.rate || 24000, 24000);
        const bytes = format === 'ogg'
          ? await encodePcmToOggOpus(pcm, 24000, { bitrate: 24000 })
          : pcmToMp3(pcm, 24000, kbps);
        const out = baseResult();
        out.bytes = bytes;
        out.mime = mime;
        out.provider = mr.provider || mdef.id;
        out.model = mr.model || mcfg.model;
        out.applied = 'native';
        out.singing_mode = 'music_provider';
        out.note = 'Canto/geracao musical pelo provedor configurado.';
        out.segments = [{ index: 0, text: analysis.cleanedText, emotion: analysis.direction.emotion, delivery: 'singing', applied: 'native', approximate: false, note: out.note, pause_after_ms: 0 }];
        return out;
      }
    }
    // Provedor musical falhou: segue para TTS com estilo cantado aproximado (se suportado).
    const musicErr = mr.error || 'falha no provedor musical';
    const ttsRes = await synthesizeTtsSegments(run, opts, musicErr);
    return ttsRes;
  }

  return await synthesizeTtsSegments(run, opts, '');
}

async function synthesizeTtsSegments(
  run: PreparedVoiceRun,
  opts: { format: 'mp3' | 'ogg'; geminiKey: string; geminiKeys?: string[]; kbps?: number; festiveTheme?: FestiveTheme },
  musicError: string,
): Promise<VoiceRunResult> {
  const { config, analysis, voice } = run;
  const format = opts.format === 'ogg' ? 'ogg' : 'mp3';
  const kbps = opts.kbps || (format === 'mp3' ? 64 : 24);
  const mime = format === 'ogg' ? 'audio/ogg' : 'audio/mpeg';
  const segments = analysis.segments;
  const needPcm = segments.length > 1 || !config.enabled || !!opts.festiveTheme;
  const results: SegmentSynthResult[] = new Array(segments.length);
  let nextIdx = 0;
  const worker = async () => {
    while (true) {
      const idx = nextIdx++;
      if (idx >= segments.length) return;
      try {
        results[idx] = await synthSegment(run, segments[idx], {
          format,
          geminiKey: opts.geminiKey,
          geminiKeys: opts.geminiKeys,
          needPcm,
        });
      } catch (e) {
        results[idx] = {
          ok: false,
          error: (e instanceof Error ? e.message : String(e)).slice(0, 240) || 'falha ao sintetizar segmento',
          provider: run.providerDef.id,
          model: run.providerCfg.model || run.providerDef.defaultModel,
          applied: 'fallback',
          approximate: false,
          note: '',
        };
      }
    }
  };
  // Concorrencia limitada (2) para reduzir pico de CPU/memoria no worker.
  await Promise.all(Array.from({ length: Math.min(2, Math.max(1, segments.length)) }, () => worker()));

  const failed = results.find((r) => !r || !r.ok);
  if (failed) {
    const primaryErr = failed?.error || 'falha ao sintetizar audio';
    // Fallback gratuito automatico (Google Tradutor MP3) quando o gerador principal
    // e os provedores configurados falham ou estouram cota (desativavel com =0).
    if (Deno.env.get('TTS_ALLOW_TRANSLATE_FALLBACK') !== '0') {
      const fb = await translateSpeechMp3(analysis.cleanedText, config.language || 'pt-BR');
      if (fb.ok && fb.bytes?.length) {
        const note = 'Gerador principal indisponivel/sem cota; audio gerado por fallback gratuito (Google Tradutor).';
        return {
          ok: true,
          bytes: fb.bytes,
          mime: 'audio/mpeg',
          voice,
          provider: 'translate',
          model: 'google-translate-tts',
          applied: 'fallback',
          approximate: true,
          note,
          singing_mode: '',
          direction: analysis.direction,
          state: analysis.state,
          segments: [{
            index: 0,
            text: analysis.cleanedText,
            emotion: analysis.direction.emotion,
            delivery: analysis.direction.delivery,
            applied: 'fallback',
            approximate: true,
            note,
            pause_after_ms: 0,
            provider: 'translate',
            model: 'google-translate-tts',
            fallback: true,
          }],
          signature: run.signature,
          enabled: config.enabled,
        };
      }
      const fbErr = fb.error ? `; fallback gratuito: ${fb.error}` : '';
      return {
        ok: false,
        error: `${primaryErr}${fbErr}`.slice(0, 320),
        voice,
        provider: failed?.provider || run.providerDef.id,
        model: failed?.model || run.providerCfg.model || run.providerDef.defaultModel,
        applied: failed?.applied || 'fallback',
        approximate: !!failed?.approximate,
        note: failed?.note || '',
        singing_mode: '',
        direction: analysis.direction,
        state: analysis.state,
        segments: [],
        signature: run.signature,
        enabled: config.enabled,
      };
    }
    return {
      ok: false,
      error: primaryErr,
      voice,
      provider: failed?.provider || run.providerDef.id,
      model: failed?.model || run.providerCfg.model || run.providerDef.defaultModel,
      applied: failed?.applied || 'fallback',
      approximate: !!failed?.approximate,
      note: failed?.note || '',
      singing_mode: '',
      direction: analysis.direction,
      state: analysis.state,
      segments: [],
      signature: run.signature,
      enabled: config.enabled,
    };
  }

  // Caso simples: 1 segmento e o provedor devolveu audio bruto no formato final.
  if (segments.length === 1 && results[0].rawAudio && !results[0].pcm) {
    const r = results[0];
    const out: VoiceRunResult = {
      ok: true,
      bytes: r.rawAudio,
      mime: r.rawMime || mime,
      voice,
      provider: r.provider,
      model: r.model,
      applied: r.applied,
      approximate: r.approximate,
      note: r.note,
      singing_mode: r.applied === 'prompt' && segments[0].direction.delivery === 'singing' ? 'prompt' : '',
      direction: analysis.direction,
      state: analysis.state,
      segments: [describeSegment(segments[0], r)],
      signature: run.signature,
      enabled: config.enabled,
    };
    return out;
  }

  // Multiplos segmentos todos em MP3 bruto (ex.: provedor de fallback sem PCM).
  if (segments.length > 1 && results.every((r) => !r.pcm?.length && r.rawAudio?.length && r.rawMime === 'audio/mpeg')) {
    const mergedMp3 = concatMp3(results.map((r) => r.rawAudio!));
    if (mergedMp3.length) {
      const r0 = results[0];
      return {
        ok: true,
        bytes: mergedMp3,
        mime: 'audio/mpeg',
        voice,
        provider: r0.provider,
        model: r0.model,
        applied: r0.applied,
        approximate: results.some((r) => r.approximate),
        note: r0.note || 'Fallback aplicado para manter a resposta.',
        singing_mode: '',
        direction: analysis.direction,
        state: analysis.state,
        segments: segments.map((s, i) => describeSegment(s, results[i])),
        signature: run.signature,
        enabled: config.enabled,
      };
    }
  }

  const parts: PcmPart[] = [];
  for (let i = 0; i < segments.length; i++) {
    const r = results[i];
    if (!r.pcm?.length) {
      return {
        ok: false,
        error: 'provedor nao retornou PCM para concatenacao',
        voice,
        provider: r.provider,
        model: r.model,
        applied: r.applied,
        approximate: r.approximate,
        note: r.note,
        singing_mode: '',
        direction: analysis.direction,
        state: analysis.state,
        segments: [],
        signature: run.signature,
        enabled: config.enabled,
      };
    }
    parts.push({
      pcm: r.pcm,
      rate: r.rate || 24000,
      pauseAfterMs: i < segments.length - 1 ? segments[i].pause_after_ms : 0,
      fadeMs: 12,
    });
  }
  const merged = concatPcmWithPauses(parts);
  if (!merged.pcm.length) {
    return {
      ok: false,
      error: 'audio concatenado vazio',
      voice,
      provider: results[0].provider,
      model: results[0].model,
      applied: results[0].applied,
      approximate: results[0].approximate,
      note: results[0].note,
      singing_mode: '',
      direction: analysis.direction,
      state: analysis.state,
      segments: [],
      signature: run.signature,
      enabled: config.enabled,
    };
  }
  // Normalizacao segura com soft-limiter (Fase 6 do plano TTS): uniformiza o volume sem clipar.
  const normPcm = normalizePcmSafe(merged.pcm, 0.88, 9);
  const finalPcm = opts.festiveTheme
    ? wrapSpeechWithFestiveTheme(normPcm, merged.rate || 24000, opts.festiveTheme)
    : normPcm;
  let bytes: Uint8Array;
  try {
    bytes = format === 'ogg'
      ? await encodePcmToOggOpus(finalPcm, merged.rate || 24000, { bitrate: 24000 })
      : pcmToMp3(finalPcm, merged.rate || 24000, kbps);
  } catch (e) {
    return {
      ok: false,
      error: `falha ao codificar audio: ${(e instanceof Error ? e.message : String(e)).slice(0, 200)}`,
      voice,
      provider: results[0].provider,
      model: results[0].model,
      applied: results[0].applied,
      approximate: results[0].approximate,
      note: results[0].note,
      singing_mode: '',
      direction: analysis.direction,
      state: analysis.state,
      segments: [],
      signature: run.signature,
      enabled: config.enabled,
    };
  }
  if (!bytes.length) {
    return {
      ok: false,
      error: 'falha ao codificar audio (saida vazia)',
      voice,
      provider: results[0].provider,
      model: results[0].model,
      applied: results[0].applied,
      approximate: results[0].approximate,
      note: results[0].note,
      singing_mode: '',
      direction: analysis.direction,
      state: analysis.state,
      segments: [],
      signature: run.signature,
      enabled: config.enabled,
    };
  }

  // Direcao dominante: usa o segmento mais "emocional"/longo.
  let domIdx = 0;
  let domScore = -1;
  for (let i = 0; i < segments.length; i++) {
    const d = segments[i].direction;
    const score = (d.emotion === 'neutral' ? 0.5 : 1) * (1 + d.emotion_intensity / 100) * Math.max(1, segments[i].text.length);
    if (score > domScore) { domScore = score; domIdx = i; }
  }
  const domRes = results[domIdx];
  const domDir = segments[domIdx].direction;
  const anyPromptSinging = segments.some((s, i) => s.direction.delivery === 'singing' && results[i].applied === 'prompt');
  const anyApprox = results.some((r) => r.approximate);
  const anyFallback = results.some((r) => r.usedFallback);
  let note = domRes.note || '';
  if (anyPromptSinging) {
    note = 'Estilo cantado aproximado via instrucao no TTS (nao e canto profissional).' + (musicError ? ` Provedor musical falhou: ${musicError}` : '');
  } else if (anyFallback) {
    note = note ? `${note} Fallback aplicado para manter a resposta.` : 'Fallback aplicado para manter a resposta.';
  }
  if (musicError && !anyPromptSinging) {
    note = `${note ? note + ' ' : ''}Provedor musical falhou: ${musicError}`;
  }

  return {
    ok: true,
    bytes,
    mime,
    voice,
    provider: domRes.provider,
    model: domRes.model,
    applied: domRes.applied,
    approximate: anyApprox,
    note,
    singing_mode: anyPromptSinging ? 'prompt' : '',
    direction: {
      ...analysis.direction,
      emotion: domDir.emotion,
      delivery: domDir.delivery,
      emotion_intensity: domDir.emotion_intensity,
      speed: domDir.speed,
      pitch: domDir.pitch,
      volume: domDir.volume,
      applied: domRes.applied,
      fallback_from: domDir.fallback_from,
    },
    state: analysis.state,
    segments: segments.map((s, i) => describeSegment(s, results[i])),
    signature: run.signature,
    enabled: config.enabled,
  };
}

function describeSegment(seg: VoiceSegment, r: SegmentSynthResult): Record<string, any> {
  return {
    index: seg.index,
    text: seg.text,
    emotion: seg.direction.emotion,
    delivery: seg.direction.delivery,
    emotion_intensity: seg.direction.emotion_intensity,
    speed: seg.direction.speed,
    pitch: seg.direction.pitch,
    volume: seg.direction.volume,
    pause_after_ms: seg.pause_after_ms,
    provider: r.provider,
    model: r.model,
    applied: r.applied,
    approximate: r.approximate,
    note: r.note,
    fallback: !!r.usedFallback,
  };
}

export async function runVoiceEngine(input: VoiceRunInput): Promise<VoiceRunResult> {
  const geminiKey = input.geminiKey || '';
  const format = input.format === 'ogg' ? 'ogg' : 'mp3';
  const prep = await prepareVoiceRun({ ...input, geminiKey });
  if (!prep.ok) {
    return {
      ok: false,
      error: prep.error,
      voice: String(input.voice || 'Aoede'),
      provider: 'gemini',
      model: 'gemini',
      applied: 'fallback',
      approximate: false,
      note: '',
      singing_mode: '',
      direction: {
        text: '', emotion: 'neutral', emotion_intensity: 0, delivery: 'natural', voice: String(input.voice || 'Aoede'),
        speed: 1, pitch: 0, volume: 100, pauses: [], effects: { breathing: false, laugh: false, crying: false, whisper: false, shout: false, singing: false }, music_generation: false,
      },
      state: {
        current_emotion: 'neutral', previous_emotion: 'neutral', emotion_intensity: 0, current_delivery: 'natural',
        conversation_context: 'conversation', voice_personality: 'natural', transition_duration: 180, active_effects: [], updated_at: nowIso(),
      },
      segments: [],
      signature: '',
      enabled: true,
    };
  }
  return await synthesizePreparedVoiceRun(prep.run, { format, geminiKey, kbps: input.kbps });
}

export {
  sanitizeProviderConfig,
  sanitizeVoiceConfig,
  normalizeVoiceConfig,
  normalizeProviderConfig,
  VOICE_DRIVE_PATH,
  VOICE_DRIVE_FILENAME,
};
