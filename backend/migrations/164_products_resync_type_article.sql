-- Re-synchronise products.type_article à partir de la catégorie, pour TOUS les produits.
-- `type_article` est normalement dérivé de la catégorie (voir typeFromCategory dans products.routes),
-- mais un import de masse a pu laisser des produits désynchronisés — p. ex. des produits finis
-- (BEST Tomato 50g/200g, BEST MILK Sachet 20g) absents du filtre « Produits finis » de la saisie
-- d'échantillon QHSE. Logique identique au code : code catégorie produit_fini / matiere_premiere /
-- consommable → même type ; tout le reste → 'autre'. Idempotent (ne touche que les lignes à corriger).
UPDATE products p
   SET type_article = COALESCE((
         SELECT CASE pc.code
                  WHEN 'produit_fini'     THEN 'produit_fini'
                  WHEN 'matiere_premiere' THEN 'matiere_premiere'
                  WHEN 'consommable'      THEN 'consommable'
                  ELSE 'autre'
                END
           FROM product_categories pc WHERE pc.id = p.category_id), 'autre')
 WHERE p.type_article IS DISTINCT FROM COALESCE((
         SELECT CASE pc.code
                  WHEN 'produit_fini'     THEN 'produit_fini'
                  WHEN 'matiere_premiere' THEN 'matiere_premiere'
                  WHEN 'consommable'      THEN 'consommable'
                  ELSE 'autre'
                END
           FROM product_categories pc WHERE pc.id = p.category_id), 'autre');
