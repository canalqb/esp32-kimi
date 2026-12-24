-- Define Gemini 2.5 Flash (e Flash Lite) como modelos ativos do provedor Gemini
-- e desativa os modelos ativos de DeepSeek/TokenRouter cujas chaves estao invalidas (HTTP 401).
-- Aplicar com: python ferramentas/sb_admin.py --file supabase/migrations/0018_gemini_default_model.sql

insert into esp32.ai_models
  (provider_id, model_id, name, context_window, max_output, capabilities, source, is_free, status)
select p.id, v.model_id, v.name, v.ctx, v.maxout, '["tool_use"]'::jsonb, 'manual', true, 'active'
from esp32.ai_providers p
cross join (values
  ('gemini-2.5-flash', 'Gemini 2.5 Flash', 1048576, 8192),
  ('gemini-flash-lite-latest', 'Gemini Flash Lite Latest', 1048576, 8192)
) as v(model_id, name, ctx, maxout)
where p.slug = 'gemini'
on conflict (provider_id, model_id) do update
  set name = excluded.name,
      status = 'active',
      is_free = excluded.is_free,
      updated_at = now();

update esp32.ai_models m
   set status = 'deprecated',
       updated_at = now()
  from esp32.ai_providers p
 where m.provider_id = p.id
   and p.slug in ('deepseek', 'tokenrouter')
   and m.status = 'active';
