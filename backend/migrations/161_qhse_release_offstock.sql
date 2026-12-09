-- QHSE — Libération des lots pour un lot ANALYSÉ absent du module Stock.
-- Le laboratoire analyse parfois des lots qui ne sont pas (ou pas encore) présents dans stock_lots.
-- On permet alors d'enregistrer la décision de libération en conservant l'identité du lot
-- (produit + n° de lot) directement sur la décision, sans lot de stock rattaché.
ALTER TABLE qhse_lot_releases ADD COLUMN IF NOT EXISTS product_id INTEGER REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE qhse_lot_releases ADD COLUMN IF NOT EXISTS numero_lot TEXT;
ALTER TABLE qhse_lot_releases ADD COLUMN IF NOT EXISTS sample_id INTEGER REFERENCES qhse_samples(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_qhse_lot_releases_sample ON qhse_lot_releases(sample_id);
