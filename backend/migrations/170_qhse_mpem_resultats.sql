-- Module QHSE — Contrôle MP/EM — Volet A tranche 2 : résultats d'analyses.
-- À la réception, on « charge le plan de contrôle » (spécification active de l'article) dans le
-- dossier : une ligne de résultat par paramètre, avec le critère d'acceptation figé (snapshot)
-- pour que la conformité reste calculable et historisée même si la spécification évolue ensuite.

ALTER TABLE qhse_mpem_dossiers
  ADD COLUMN IF NOT EXISTS spec_id INTEGER REFERENCES qhse_mpem_specs(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS qhse_mpem_dossier_resultats (
  id                     SERIAL PRIMARY KEY,
  dossier_id             INTEGER NOT NULL REFERENCES qhse_mpem_dossiers(id) ON DELETE CASCADE,
  spec_param_id          INTEGER REFERENCES qhse_mpem_spec_params(id) ON DELETE SET NULL,
  ordre                  INTEGER NOT NULL DEFAULT 0,
  -- Snapshot du paramètre et de son critère d'acceptation (au moment du chargement du plan)
  nature                 TEXT,
  parametre              TEXT,
  unite                  TEXT,
  methode                TEXT,
  type_resultat          TEXT,
  comparateur            TEXT,
  valeur_cible           NUMERIC(16,4),
  valeur_min             NUMERIC(16,4),
  valeur_max             NUMERIC(16,4),
  tolerance              NUMERIC(16,4),
  valeur_texte_attendue  TEXT,
  obligatoire            BOOLEAN NOT NULL DEFAULT true,
  -- Mesure saisie par le laborantin / contrôleur
  resultat_valeur        NUMERIC(16,4),
  resultat_texte         TEXT,
  conformite             TEXT,          -- conforme | non_conforme | a_verifier | non_realise
  analyste               TEXT,
  date_resultat          DATE,
  observation            TEXT
);
CREATE INDEX IF NOT EXISTS idx_mpem_resultats_dossier ON qhse_mpem_dossier_resultats(dossier_id);
