-- M06: Memoria persistente estruturada entre sessoes (Chat Web + WhatsApp), isolada por owner_email.
CREATE TABLE IF NOT EXISTS esp32.agent_memory (
  id BIGSERIAL PRIMARY KEY,
  device_id UUID REFERENCES esp32.devices(id) ON DELETE CASCADE,
  owner_email TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'fact', -- preference | fact | project | equipment | procedure
  mem_key TEXT NOT NULL,
  mem_value TEXT NOT NULL,
  source_channel TEXT NOT NULL DEFAULT 'chat', -- chat | whatsapp | system
  confidence SMALLINT NOT NULL DEFAULT 90,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (owner_email, category, mem_key)
);

CREATE INDEX IF NOT EXISTS idx_agent_memory_owner_updated
  ON esp32.agent_memory (owner_email, updated_at DESC);

ALTER TABLE esp32.agent_memory ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'esp32' AND tablename = 'agent_memory' AND policyname = 'agent_memory_service_role'
  ) THEN
    CREATE POLICY agent_memory_service_role ON esp32.agent_memory
      FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
  END IF;
END $$;
