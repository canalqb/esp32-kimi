-- Controle de uso e cota por dispositivo para o Google Maps Platform (P25 / #119)
CREATE TABLE IF NOT EXISTS esp32.maps_usage (
  id BIGSERIAL PRIMARY KEY,
  device_id UUID REFERENCES esp32.devices(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  query_preview TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'ok',
  api_calls INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_maps_usage_device_time
  ON esp32.maps_usage (device_id, created_at DESC);

ALTER TABLE esp32.maps_usage ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'esp32' AND tablename = 'maps_usage' AND policyname = 'maps_usage_service_role'
  ) THEN
    CREATE POLICY maps_usage_service_role ON esp32.maps_usage
      FOR ALL USING (auth.role() = 'service_role') WITH CHECK (auth.role() = 'service_role');
  END IF;
END $$;
