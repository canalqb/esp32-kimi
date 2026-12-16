// model-catalog: lista provedores e modelos ativos com parametros.
import { authDevice, cors, db, json } from '../_shared/util.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const auth = await authDevice(req);
  if ('error' in auth) return json({ ok: false, error: auth.error }, auth.status);

  const { data: providers } = await db.from('ai_providers').select('id, slug, name, base_url, auth_type, is_active').eq('is_active', true);
  const { data: models } = await db
    .from('ai_models')
    .select('id, provider_id, model_id, name, context_window, max_output, capabilities, source, is_free, status')
    .eq('status', 'active')
    .order('model_id');

  return json({
    ok: true,
    providers: providers || [],
    models: models || [],
    total: (models || []).length,
  });
});
