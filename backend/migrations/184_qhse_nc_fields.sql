-- Volet NC & Reclamation : parametres de suivi supplementaires demandes par la QHSE
-- (alignement sur le tableau Excel de suivi des non-conformites). Tous en texte libre,
-- sauf le cout (montant, en GNF). Additif, aucune donnee existante touchee.
-- departement, zone (atelier), ligne (production), famille_produit, processus,
-- type_nc (emballage/process/hygiene...), criticite (distincte de la gravite),
-- cout, client_concerne, fournisseur_concerne, commentaires.
ALTER TABLE qhse_nonconformities
  ADD COLUMN IF NOT EXISTS departement          TEXT,
  ADD COLUMN IF NOT EXISTS zone                 TEXT,
  ADD COLUMN IF NOT EXISTS ligne                TEXT,
  ADD COLUMN IF NOT EXISTS famille_produit      TEXT,
  ADD COLUMN IF NOT EXISTS processus            TEXT,
  ADD COLUMN IF NOT EXISTS type_nc              TEXT,
  ADD COLUMN IF NOT EXISTS criticite            TEXT,
  ADD COLUMN IF NOT EXISTS cout                 NUMERIC(14,2),
  ADD COLUMN IF NOT EXISTS client_concerne      TEXT,
  ADD COLUMN IF NOT EXISTS fournisseur_concerne TEXT,
  ADD COLUMN IF NOT EXISTS commentaires         TEXT;
