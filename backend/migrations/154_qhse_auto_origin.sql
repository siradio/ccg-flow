-- Module QHSE — origine (auto / manuel) des non-conformités et des libérations de lot.
-- Support de l'automatisme « analyse validée → décision du lot » :
--   • toutes les analyses de l'échantillon conformes  → libération auto du lot de stock,
--   • au moins une non conforme                        → non-conformité auto.
-- La colonne `origine` distingue les entrées générées de la saisie manuelle (badge « Auto »),
-- garantit l'absence de doublon (une seule entrée auto par lot) et interdit d'écraser une
-- décision manuelle. Les ajouts et corrections manuels restent possibles. Additif / idempotent.

ALTER TABLE qhse_nonconformities ADD COLUMN IF NOT EXISTS origine TEXT NOT NULL DEFAULT 'manuel';
ALTER TABLE qhse_lot_releases    ADD COLUMN IF NOT EXISTS origine TEXT NOT NULL DEFAULT 'manuel';

CREATE INDEX IF NOT EXISTS idx_qhse_nc_sample_origine ON qhse_nonconformities (sample_id, origine);
