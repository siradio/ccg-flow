-- QHSE — Entité sur l'échantillon de laboratoire.
-- L'entité (société : CCG, PBIC, SOGUIPAL) se saisit sur l'échantillon (qhse_samples) puis est
-- héritée par chacune de ses analyses (qhse_analyses.entity_id, ajouté en migration 152) à la
-- création, pour que le tableau de bord QHSE filtre les analyses par entité.
ALTER TABLE qhse_samples ADD COLUMN IF NOT EXISTS entity_id INTEGER REFERENCES entities(id);
CREATE INDEX IF NOT EXISTS idx_qhse_samples_entity ON qhse_samples (entity_id);
