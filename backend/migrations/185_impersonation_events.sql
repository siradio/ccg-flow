-- Journal des sessions "Se connecter en tant que" (impersonation par un super_admin).
-- Trace qui a impersone qui, quand, et depuis quelle adresse. Additif, aucune donnee existante touchee.
CREATE TABLE IF NOT EXISTS impersonation_events (
  id            SERIAL PRIMARY KEY,
  admin_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  ip            TEXT,
  user_agent    TEXT
);
CREATE INDEX IF NOT EXISTS idx_imp_admin  ON impersonation_events(admin_user_id);
CREATE INDEX IF NOT EXISTS idx_imp_target ON impersonation_events(target_user_id);
