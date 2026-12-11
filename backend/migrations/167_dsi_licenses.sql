-- Module DSI — Gestion des licences logicielles (ex. Microsoft 365).
-- Digitalise le suivi Excel des licences : qui détient quelle licence, date d'expiration, statut,
-- entité (déduite du domaine e-mail), et coût via un référentiel « Types de licence » (prix annuel
-- en GNF). Alerte d'expiration paramétrable (réutilise le pattern app_settings des échéances).
-- Gaté par le sous-module dsi.licences (accordé aux gestionnaires de licences = « rôle dédié »).

-- Référentiel des TYPES de licence (porte le prix unitaire annuel → sert aux calculs de coût).
CREATE TABLE IF NOT EXISTS dsi_license_types (
  id                   SERIAL PRIMARY KEY,
  nom                  TEXT NOT NULL UNIQUE,
  editeur              TEXT,
  prix_unitaire_annuel NUMERIC(14,2),            -- prix par licence et par an, en GNF
  devise               TEXT NOT NULL DEFAULT 'GNF',
  actif                BOOLEAN NOT NULL DEFAULT true,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Attributions de licence (une ligne par utilisateur×licence). Clé fonctionnelle = UPN (e-mail).
CREATE TABLE IF NOT EXISTS dsi_licenses (
  id                SERIAL PRIMARY KEY,
  display_name      TEXT,
  upn               TEXT NOT NULL UNIQUE,         -- User Principal Name (e-mail) — clé d'upsert import
  prenom            TEXT,
  nom               TEXT,
  license_type_id   INTEGER REFERENCES dsi_license_types(id) ON DELETE SET NULL,
  date_expiration   DATE,
  statut            TEXT NOT NULL DEFAULT 'actif'
                      CHECK (statut IN ('actif', 'desactive', 'suspendu', 'resilie')),
  entity_id         INTEGER REFERENCES entities(id) ON DELETE SET NULL,
  observations      TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by        INTEGER REFERENCES users(id),
  updated_by        INTEGER REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_dsi_licenses_type   ON dsi_licenses (license_type_id);
CREATE INDEX IF NOT EXISTS idx_dsi_licenses_entity ON dsi_licenses (entity_id);
CREATE INDEX IF NOT EXISTS idx_dsi_licenses_exp    ON dsi_licenses (date_expiration);
CREATE INDEX IF NOT EXISTS idx_dsi_licenses_statut ON dsi_licenses (statut);

-- Type de licence connu du fichier source (prix à renseigner par le gestionnaire).
INSERT INTO dsi_license_types (nom, editeur, prix_unitaire_annuel, devise)
VALUES ('Microsoft 365 Business Standard', 'Microsoft', NULL, 'GNF')
ON CONFLICT (nom) DO NOTHING;

-- Réglages par défaut de l'alerte d'expiration (ne pas écraser une config déjà posée).
INSERT INTO app_settings (key, value) VALUES
  ('dsi_licence_alert_actif', 'true'),
  ('dsi_licence_alert_jours', '30')
ON CONFLICT (key) DO NOTHING;
