// M07: Cofre de credenciais pessoais cifradas (AES-256-GCM) no Google Drive do usuario.
// Salvo em CanalQb_AI/config/personal_credentials.json — cada conta Google possui
// seu proprio arquivo isolado; segredos nunca saem descriptografados para o navegador.

import { ensureSubfolder, readDriveJsonFile, upsertDriveJsonFile } from './drive.ts';

export const PERSONAL_VAULT_FILENAME = 'personal_credentials.json';
const VAULT_PREFIX = 'enc:pv1:';

export interface PersonalCredentialEntry {
  id: string;
  label: string;
  service_url?: string;
  kind: 'portal' | 'api' | 'ssh' | 'snmp' | 'generic';
  username?: string;
  secret_enc: string;
  updated_at: string;
}

export interface PersonalVaultFile {
  schema_version: 1;
  owner_email: string;
  updated_at: string;
  entries: Record<string, PersonalCredentialEntry>;
}

const te = new TextEncoder();
const td = new TextDecoder();

async function deriveOwnerKey(ownerEmail: string): Promise<CryptoKey> {
  const master = (
    Deno.env.get('PORTAL_CREDENTIALS_KEY') ||
    Deno.env.get('USER_KEYS_KEY') ||
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
    ''
  ).trim();
  if (!master) throw new Error('Chave mestra de cifragem nao configurada no servidor');
  const material = await crypto.subtle.digest('SHA-256', te.encode(`canalqb:personal-vault:v1:${ownerEmail.toLowerCase()}:${master}`));
  return await crypto.subtle.importKey('raw', material, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function sealPersonalSecret(ownerEmail: string, plaintext: string): Promise<string> {
  const key = await deriveOwnerKey(ownerEmail);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, te.encode(plaintext)));
  const combined = new Uint8Array(iv.length + ct.length);
  combined.set(iv, 0);
  combined.set(ct, iv.length);
  let bin = '';
  for (let i = 0; i < combined.length; i++) bin += String.fromCharCode(combined[i]);
  return VAULT_PREFIX + btoa(bin);
}

export async function unsealPersonalSecret(ownerEmail: string, sealed: string): Promise<string> {
  if (!sealed.startsWith(VAULT_PREFIX)) throw new Error('Formato de segredo pessoal invalido');
  const bin = atob(sealed.slice(VAULT_PREFIX.length));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const iv = bytes.slice(0, 12);
  const ct = bytes.slice(12);
  const key = await deriveOwnerKey(ownerEmail);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
  return td.decode(pt);
}

export async function loadPersonalVault(
  accessToken: string,
  rootFolderId: string,
  ownerEmail: string,
): Promise<{ configFolderId: string; vault: PersonalVaultFile }> {
  const configFolderId = await ensureSubfolder(accessToken, rootFolderId, 'config');
  const raw = await readDriveJsonFile(accessToken, configFolderId, PERSONAL_VAULT_FILENAME);
  const vault: PersonalVaultFile = raw && typeof raw === 'object' && raw.entries
    ? (raw as PersonalVaultFile)
    : { schema_version: 1, owner_email: ownerEmail.toLowerCase(), updated_at: new Date().toISOString(), entries: {} };
  return { configFolderId, vault };
}

export async function upsertPersonalCredential(
  accessToken: string,
  rootFolderId: string,
  ownerEmail: string,
  input: { id: string; label: string; kind?: PersonalCredentialEntry['kind']; service_url?: string; username?: string; secret: string },
): Promise<PersonalVaultFile> {
  const { configFolderId, vault } = await loadPersonalVault(accessToken, rootFolderId, ownerEmail);
  const id = input.id.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '_').slice(0, 64);
  if (!id) throw new Error('Identificador de credencial invalido');
  vault.entries[id] = {
    id,
    label: input.label.trim().slice(0, 120) || id,
    kind: input.kind || 'generic',
    service_url: (input.service_url || '').trim().slice(0, 300),
    username: (input.username || '').trim().slice(0, 160),
    secret_enc: await sealPersonalSecret(ownerEmail, input.secret),
    updated_at: new Date().toISOString(),
  };
  vault.updated_at = new Date().toISOString();
  await upsertDriveJsonFile(accessToken, configFolderId, PERSONAL_VAULT_FILENAME, vault);
  return vault;
}

export function maskPersonalVault(vault: PersonalVaultFile): Array<Omit<PersonalCredentialEntry, 'secret_enc'> & { has_secret: boolean }> {
  return Object.values(vault.entries || {}).map((e) => ({
    id: e.id,
    label: e.label,
    kind: e.kind,
    service_url: e.service_url,
    username: e.username,
    updated_at: e.updated_at,
    has_secret: !!e.secret_enc,
  }));
}
