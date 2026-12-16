// Sincronizacao do catalogo NVIDIA NIM (modelos com endpoint gratuito/disponivel na conta).
import { db } from './util.ts';

const NVIDIA_BASE = 'https://integrate.api.nvidia.com/v1';

export async function runNvidiaSync(trigger = 'manual') {
  const apiKey = Deno.env.get('NVIDIA_API_KEY');
  if (!apiKey) return { ok: false, error: 'NVIDIA_API_KEY ausente nos secrets' };

  const { data: prov } = await db.from('ai_providers').select('id').eq('slug', 'nvidia_nim').maybeSingle();
  if (!prov) return { ok: false, error: 'provedor nvidia_nim nao cadastrado' };

  const { data: hist } = await db
    .from('model_sync_history')
    .insert({ provider_id: prov.id, status: 'running', details: { trigger } })
    .select('id')
    .single();

  try {
    const resp = await fetch(`${NVIDIA_BASE}/models`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(20000),
    });
    if (!resp.ok) throw new Error(`NVIDIA HTTP ${resp.status}`);
    const payload = await resp.json();
    const list: any[] = Array.isArray(payload.data) ? payload.data : [];
    const now = new Date().toISOString();

    const { data: existing } = await db
      .from('ai_models')
      .select('id, model_id, status')
      .eq('provider_id', prov.id)
      .eq('source', 'nvidia_sync');
    const existingMap = new Map<string, any>((existing || []).map((e: any) => [e.model_id, e]));

    const seen = new Set<string>();
    const toAdd: any[] = [];
    for (const m of list) {
      const id = String(m.id || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      if (!existingMap.has(id)) {
        toAdd.push({
          provider_id: prov.id,
          model_id: id,
          name: id,
          source: 'nvidia_sync',
          is_free: true,
          status: 'active',
          capabilities: { owned_by: m.owned_by ?? null },
          first_seen_at: now,
          last_seen_at: now,
        });
      }
    }

    let added = 0;
    if (toAdd.length) {
      const { error } = await db.from('ai_models').insert(toAdd);
      if (error) throw new Error(error.message);
      added = toAdd.length;
    }

    let changed = 0;
    if (seen.size) {
      // marca como ativos os que continuam no catalogo (reativa removidos que voltaram)
      const { data: before } = await db
        .from('ai_models')
        .select('model_id, status')
        .eq('provider_id', prov.id)
        .eq('source', 'nvidia_sync')
        .in('model_id', Array.from(seen));
      for (const b of before || []) if (b.status !== 'active') changed++;
      const { error } = await db
        .from('ai_models')
        .update({ status: 'active', removed_at: null, last_seen_at: now })
        .eq('provider_id', prov.id)
        .eq('source', 'nvidia_sync')
        .in('model_id', Array.from(seen));
      if (error) throw new Error(error.message);
    }

    const removedIds: string[] = [];
    for (const [modelId, e] of existingMap) {
      if (!seen.has(modelId) && e.status !== 'removed') removedIds.push(modelId);
    }
    let removed = 0;
    if (removedIds.length) {
      const { error } = await db
        .from('ai_models')
        .update({ status: 'removed', removed_at: now })
        .eq('provider_id', prov.id)
        .eq('source', 'nvidia_sync')
        .in('model_id', removedIds);
      if (error) throw new Error(error.message);
      removed = removedIds.length;
      changed += removed;
    }

    if (hist?.id) {
      await db
        .from('model_sync_history')
        .update({
          status: 'success',
          finished_at: new Date().toISOString(),
          models_added: added,
          models_removed: removed,
          models_changed: changed,
          details: { trigger, total: seen.size, removed_models: removedIds },
        })
        .eq('id', hist.id);
    }
    return { ok: true, total: seen.size, added, removed, changed };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (hist?.id) {
      await db
        .from('model_sync_history')
        .update({ status: 'error', finished_at: new Date().toISOString(), error_message: msg })
        .eq('id', hist.id);
    }
    return { ok: false, error: msg };
  }
}

/** Executa a sincronizacao somente se a ultima bem-sucedida tiver mais de `maxAgeHours`. */
export async function maybeSyncNvidia(maxAgeHours = 12) {
  const { data: last } = await db
    .from('model_sync_history')
    .select('finished_at')
    .eq('status', 'success')
    .order('finished_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const stale = !last?.finished_at || Date.now() - new Date(last.finished_at).getTime() > maxAgeHours * 3600 * 1000;
  if (!stale) return { ran: false, last_sync: last!.finished_at };
  const res = await runNvidiaSync('auto_12h');
  return { ran: true, ...res };
}
