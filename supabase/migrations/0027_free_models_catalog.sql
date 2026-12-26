-- Catalogo de modelos gratuitos dos provedores configurados no dispositivo:
-- TokenRouter (chaves ativas no painel), OpenRouter (:free) e Gemini (free tier).
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0027_free_models_catalog.sql

insert into esp32.ai_models
  (provider_id, model_id, name, context_window, max_output, capabilities, source, is_free, status)
select p.id, v.model_id, v.name, v.ctx, v.maxout, v.cap::jsonb, 'manual', true, 'active'
from esp32.ai_providers p
cross join (values
  ('deepseek/deepseek-v4.1-flash-1214-free', 'DeepSeek V4.1 Flash 1214 Free (TokenRouter)', 131072, 8192, '["tool_use"]'),
  ('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', 'NVIDIA Nemotron 3 Nano Omni 30B (TokenRouter Free)', 256000, 8192, '["tool_use","image_in"]')
) as v(model_id, name, ctx, maxout, cap)
where p.slug = 'tokenrouter'
on conflict (provider_id, model_id) do update
  set name = excluded.name,
      context_window = excluded.context_window,
      max_output = excluded.max_output,
      capabilities = excluded.capabilities,
      is_free = true,
      status = 'active',
      removed_at = null,
      last_seen_at = now(),
      updated_at = now();

insert into esp32.ai_models
  (provider_id, model_id, name, context_window, max_output, capabilities, source, is_free, status)
select p.id, v.model_id, v.name, v.ctx, v.maxout, v.cap::jsonb, 'manual', true, 'active'
from esp32.ai_providers p
cross join (values
  ('prime-intellect/intellect-4:free', 'Prime Intellect INTELLECT-4 (OpenRouter Free)', 1048576, 8192, '["tool_use"]'),
  ('recursive/flint-v1.1:free', 'Recursive Flint 1.1 (OpenRouter Free)', 262144, 8192, '["tool_use"]'),
  ('scaledown/toolcall:free', 'ScaleDown Toolcall (OpenRouter Free)', 1000000, 8192, '["tool_use"]'),
  ('liquid/lfm-3-1.7b:free', 'LiquidAI LFM3 1.7B (OpenRouter Free)', 262144, 8192, '["tool_use"]'),
  ('particle-ai/particle-1:free', 'Particle AI Particle-1 (OpenRouter Free)', 1048576, 8192, '["tool_use","image_in"]'),
  ('nvidia/nemotron-3.5-super-vl:free', 'NVIDIA Nemotron 3.5 Super VL (OpenRouter Free)', 1000000, 8192, '["tool_use","image_in"]'),
  ('z-ai/glm-5.3:free', 'Z.ai GLM 5.3 (OpenRouter Free)', 1048576, 8192, '["tool_use"]'),
  ('nvidia/nemotron-3.5-lightning:free', 'NVIDIA Nemotron 3.5 Lightning (OpenRouter Free)', 1000000, 8192, '["tool_use"]'),
  ('nvidia/nemotron-3-ultra-550b-a55b:free', 'NVIDIA Nemotron 3 Ultra 550B (OpenRouter Free)', 1000000, 8192, '["tool_use"]'),
  ('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', 'NVIDIA Nemotron 3 Nano Omni 30B (OpenRouter Free)', 256000, 8192, '["tool_use","image_in"]'),
  ('google/gemma-4-26b-a4b-it:free', 'Google Gemma 4 26B A4B (OpenRouter Free)', 262144, 8192, '["tool_use","image_in"]'),
  ('google/gemma-4-31b-it:free', 'Google Gemma 4 31B (OpenRouter Free)', 262144, 8192, '["tool_use","image_in"]'),
  ('openrouter/free', 'OpenRouter Free Models Router', 200000, 8192, '["tool_use","image_in"]')
) as v(model_id, name, ctx, maxout, cap)
where p.slug = 'openrouter'
on conflict (provider_id, model_id) do update
  set name = excluded.name,
      context_window = excluded.context_window,
      max_output = excluded.max_output,
      capabilities = excluded.capabilities,
      is_free = true,
      status = 'active',
      removed_at = null,
      last_seen_at = now(),
      updated_at = now();

insert into esp32.ai_models
  (provider_id, model_id, name, context_window, max_output, capabilities, source, is_free, status)
select p.id, v.model_id, v.name, v.ctx, v.maxout, v.cap::jsonb, 'manual', true, 'active'
from esp32.ai_providers p
cross join (values
  ('gemini-2.5-flash-lite', 'Gemini 2.5 Flash-Lite', 1048576, 8192, '["tool_use"]'),
  ('gemini-flash-latest', 'Gemini Flash Latest', 1048576, 8192, '["tool_use"]'),
  ('gemma-4-26b-a4b-it', 'Gemma 4 26B A4B IT', 262144, 8192, '["tool_use","image_in"]'),
  ('gemma-4-31b-it', 'Gemma 4 31B IT', 262144, 8192, '["tool_use","image_in"]')
) as v(model_id, name, ctx, maxout, cap)
where p.slug = 'gemini'
on conflict (provider_id, model_id) do update
  set name = excluded.name,
      context_window = excluded.context_window,
      max_output = excluded.max_output,
      capabilities = excluded.capabilities,
      is_free = true,
      status = 'active',
      removed_at = null,
      last_seen_at = now(),
      updated_at = now();
