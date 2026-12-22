// Criptografia em repouso para chaves de provedores cadastradas pelo usuario.
// Formato: enc:v1:<iv_base64>:<ciphertext_base64> (AES-256-GCM).
// Chave: USER_KEYS_KEY (recomendado) ou, como fallback, SUPABASE_SERVICE_ROLE_KEY
// com separacao de dominio. Valores legados sem prefixo sao tratados como texto puro.

const PREFIX = 'enc:v1:';
const enc = new TextEncoder();
const dec = new TextDecoder();

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function getKey(): Promise<CryptoKey> {
  const material = Deno.env.get('USER_KEYS_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!material) throw new Error('USER_KEYS_KEY nao configurada');
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(`canalqb:user-model-keys:v1:${material}`));
  return await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export function isEncryptedSecret(stored: unknown): boolean {
  return String(stored || '').startsWith(PREFIX);
}

export async function encryptUserSecret(plain: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await getKey(), enc.encode(plain));
  return `${PREFIX}${toB64(iv)}:${toB64(new Uint8Array(ct))}`;
}

export async function decryptUserSecret(stored: unknown): Promise<string> {
  const s = String(stored || '');
  if (!s) return '';
  if (!s.startsWith(PREFIX)) return s; // legado em texto puro
  const parts = s.slice(PREFIX.length).split(':');
  if (parts.length !== 2) return '';
  try {
    const iv = fromB64(parts[0]);
    const ct = fromB64(parts[1]);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await getKey(), ct);
    return dec.decode(pt);
  } catch (_) {
    return '';
  }
}
