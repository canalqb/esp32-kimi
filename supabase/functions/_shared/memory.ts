// M06: Memoria persistente estruturada entre sessoes (Chat Web + WhatsApp).
// Isolada por owner_email, bloqueia armazenamento de segredos/senhas/tokens e
// permite espelhamento opcional em CanalQb_AI/config/memory.json no Google Drive.

import { db } from './util.ts';

export type MemoryCategory = 'preference' | 'fact' | 'project' | 'equipment' | 'procedure';

export interface MemoryItem {
  id?: number;
  owner_email: string;
  category: MemoryCategory;
  mem_key: string;
  mem_value: string;
  source_channel: 'chat' | 'whatsapp' | 'system';
  confidence: number;
  updated_at?: string;
}

const SECRET_RE = /(sbp_[a-z0-9]{10,}|github_pat_[a-z0-9_]{10,}|aiza[0-9a-z\-_]{20,}|sk-[a-z0-9\-_]{16,}|bearer\s+[a-z0-9._\-]{16,}|senha\s*[:=]\s*\S+)/i;

export function containsSensitiveSecret(text: string): boolean {
  return SECRET_RE.test(String(text || ''));
}

export async function loadUserMemories(ownerEmail: string, limit = 15): Promise<MemoryItem[]> {
  const email = String(ownerEmail || '').trim().toLowerCase();
  if (!email) return [];
  try {
    const { data } = await db
      .from('agent_memory')
      .select('*')
      .eq('owner_email', email)
      .order('updated_at', { ascending: false })
      .limit(Math.min(50, Math.max(1, limit)));
    return Array.isArray(data) ? (data as MemoryItem[]) : [];
  } catch (_) {
    return [];
  }
}

export async function saveUserMemory(
  deviceId: string | null,
  item: Omit<MemoryItem, 'id' | 'updated_at'>,
): Promise<{ ok: boolean; error?: string }> {
  const email = String(item.owner_email || '').trim().toLowerCase();
  const key = String(item.mem_key || '').trim().slice(0, 100);
  const val = String(item.mem_value || '').trim().slice(0, 600);
  if (!email || !key || !val) return { ok: false, error: 'owner_email, mem_key e mem_value obrigatorios' };
  if (containsSensitiveSecret(key) || containsSensitiveSecret(val)) {
    return { ok: false, error: 'Conteudo sensivel (senha/token) bloqueado na memoria persistente.' };
  }
  try {
    const { error } = await db.from('agent_memory').upsert(
      {
        device_id: deviceId || null,
        owner_email: email,
        category: item.category || 'fact',
        mem_key: key,
        mem_value: val,
        source_channel: item.source_channel || 'chat',
        confidence: Math.min(100, Math.max(1, Number(item.confidence || 90))),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'owner_email,category,mem_key' },
    );
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function deleteUserMemory(ownerEmail: string, memKey: string): Promise<boolean> {
  const email = String(ownerEmail || '').trim().toLowerCase();
  if (!email || !memKey) return false;
  try {
    await db.from('agent_memory').delete().eq('owner_email', email).eq('mem_key', memKey);
    return true;
  } catch (_) {
    return false;
  }
}

export function formatMemoriesPrompt(items: MemoryItem[]): string {
  if (!items.length) return '';
  const lines = ['[Memoria persistente do usuario (uso interno, nao repetir literalmente)]'];
  for (const m of items.slice(0, 12)) {
    lines.push(`- [${m.category}] ${m.mem_key}: ${m.mem_value}`);
  }
  return lines.join('\n');
}
