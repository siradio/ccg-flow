-- 157 — Bons de commande commerciaux : ouverture à TOUTES les Business Units.
-- Jusqu'ici seuls deux formulaires existaient (Yaourt = casiers / Divers = cartons). On rend
-- chaque BU « commandable » en lui attribuant sa propre unité de commande, et on unifie la saisie :
-- un bon peut désormais mélanger des produits de plusieurs BU, chacun dans l'unité de sa BU.

-- 1) Unité de commande par BU (NULL = BU non commandable ⇒ absente du catalogue des bons).
ALTER TABLE business_units ADD COLUMN IF NOT EXISTS unite_commande TEXT;

-- Amorçage depuis le mapping historique (migration 096) : Yaourt en casiers, le reste en cartons.
UPDATE business_units SET unite_commande = 'casier'
  WHERE code = 'bu_yaourt' AND unite_commande IS NULL;
UPDATE business_units SET unite_commande = 'carton'
  WHERE code IN ('bu_lait', 'bu_tomate', 'bu_mayo_margarine', 'bu_divers') AND unite_commande IS NULL;

-- 2) Un bon unifié multi-BU porte le type « standard ». Les anciens bons (yaourt/divers) restent lisibles.
ALTER TABLE commandes_commerciales DROP CONSTRAINT IF EXISTS commandes_commerciales_type_formulaire_check;
ALTER TABLE commandes_commerciales ADD CONSTRAINT commandes_commerciales_type_formulaire_check
  CHECK (type_formulaire IN ('yaourt', 'divers', 'standard'));

-- 3) Les lignes peuvent désormais porter d'autres unités (extensible : palette / sac à venir).
ALTER TABLE commande_lignes DROP CONSTRAINT IF EXISTS commande_lignes_unite_check;
ALTER TABLE commande_lignes ADD CONSTRAINT commande_lignes_unite_check
  CHECK (unite IN ('casier', 'carton', 'palette', 'sac'));
