-- =============================================================================
-- Module « Rapport hebdomadaire BU » — Lot 0 : modèle de données.
--
-- 1 rapport = (business_unit, semaine) ; gabarit = 'production' | 'negoce' | 'immobilier'
-- (défini en code, weekly.gabarits.js). Les valeurs saisies/pré-remplies/calculées
-- sont des LIGNES (weekly_report_lines), repérées par (section_key, line_key) pour les
-- listes figées, ou par ordre pour les sections répétables (produits, lots, alertes…).
--
-- Cloisonnement : la visibilité par BU s'appuie sur user_business_unit_access
-- (migration 006) / req.user.businessUnits, comme le module Stock du Jour.
-- =============================================================================

CREATE TABLE IF NOT EXISTS weekly_reports (
  id               SERIAL PRIMARY KEY,
  business_unit_id INTEGER NOT NULL REFERENCES business_units(id) ON DELETE CASCADE,
  gabarit          TEXT NOT NULL CHECK (gabarit IN ('production', 'negoce', 'immobilier')),
  semaine_du       DATE NOT NULL,                       -- lundi
  semaine_au       DATE NOT NULL,                       -- samedi
  jours_travailles INTEGER NOT NULL DEFAULT 6 CHECK (jours_travailles BETWEEN 1 AND 7),
  directeur        TEXT,
  statut           TEXT NOT NULL DEFAULT 'brouillon'
                     CHECK (statut IN ('brouillon', 'soumis', 'valide')),
  commentaire      TEXT,
  soumis_par       INTEGER REFERENCES users(id),
  soumis_le        TIMESTAMPTZ,
  valide_par       INTEGER REFERENCES users(id),
  valide_le        TIMESTAMPTZ,
  created_by       INTEGER REFERENCES users(id),
  updated_by       INTEGER REFERENCES users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (business_unit_id, semaine_du)
);

CREATE INDEX IF NOT EXISTS idx_weekly_reports_bu      ON weekly_reports(business_unit_id);
CREATE INDEX IF NOT EXISTS idx_weekly_reports_semaine ON weekly_reports(semaine_du);
CREATE INDEX IF NOT EXISTS idx_weekly_reports_statut  ON weekly_reports(statut);

-- Une ligne par (section, indicateur ou ligne libre). `data` JSONB = colonnes de la ligne
-- telles que définies par le gabarit (valeur/objectif/commentaire pour les listes figées,
-- ou colonnes propres pour les sections répétables).
CREATE TABLE IF NOT EXISTS weekly_report_lines (
  id          SERIAL PRIMARY KEY,
  report_id   INTEGER NOT NULL REFERENCES weekly_reports(id) ON DELETE CASCADE,
  section_key TEXT NOT NULL,
  line_key    TEXT,                                     -- clé stable (listes figées) ; NULL = ligne libre
  ordre       INTEGER NOT NULL DEFAULT 0,
  libelle     TEXT,
  data        JSONB NOT NULL DEFAULT '{}'::jsonb,
  source      TEXT NOT NULL DEFAULT 'manuel',           -- manuel | auto:production | auto:stock | auto:ventes | auto:carburant
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_weekly_report_lines_report  ON weekly_report_lines(report_id);
CREATE INDEX IF NOT EXISTS idx_weekly_report_lines_section ON weekly_report_lines(report_id, section_key);
-- Unicité des lignes figées au sein d'un rapport (une seule « gasoil_groupes » par rapport) ;
-- les lignes libres (line_key NULL) ne sont pas contraintes.
CREATE UNIQUE INDEX IF NOT EXISTS uq_weekly_report_lines_fixed
  ON weekly_report_lines(report_id, section_key, line_key)
  WHERE line_key IS NOT NULL;
