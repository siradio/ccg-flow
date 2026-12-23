-- Volet B — points de « Contrôle et analyse » (OK/NOK) libres, par fiche de lot.
-- Chaque ligne = un paramètre saisi librement par l'agent QHSE, avec un verdict
-- OK / NOK et une observation. Alimente le calcul de conformité du lot.
CREATE TABLE IF NOT EXISTS qhse_mpem_reception_lot_analyses (
  id          SERIAL PRIMARY KEY,
  lot_id      INTEGER NOT NULL REFERENCES qhse_mpem_reception_lots(id) ON DELETE CASCADE,
  ordre       INTEGER NOT NULL DEFAULT 0,
  parametre   TEXT NOT NULL,
  resultat    TEXT,
  observation TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mpem_lot_analyses_lot ON qhse_mpem_reception_lot_analyses(lot_id);
