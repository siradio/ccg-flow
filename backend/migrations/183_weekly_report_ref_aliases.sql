-- Alias de réconciliation des libellés « fichier » (Rapport hebdo BU) vers le référentiel produit.
-- Quand un agent remplace, dans une ligne de référence, le libellé venu du fichier par un produit
-- du référentiel et demande à « garder ce choix », on mémorise ici le mapping (par BU) afin que la
-- réconciliation future (création d'un rapport + revérification) relie automatiquement ce libellé.
-- Clé = libellé normalisé (même normalisation que weekly.refmatch.norm) + Business Unit.
CREATE TABLE IF NOT EXISTS weekly_report_ref_aliases (
  id                SERIAL PRIMARY KEY,
  business_unit_id  INTEGER NOT NULL REFERENCES business_units(id) ON DELETE CASCADE,
  label_norm        TEXT    NOT NULL,
  label_source      TEXT,                 -- libellé fichier d'origine (lisible, pour l'écran d'admin/debug)
  product_id        INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_by        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (business_unit_id, label_norm)
);

CREATE INDEX IF NOT EXISTS idx_wrra_bu ON weekly_report_ref_aliases(business_unit_id);
