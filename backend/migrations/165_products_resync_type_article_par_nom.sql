-- Correctif de la migration 164. En prod, les catégories ont été recréées avec des codes qui ne
-- correspondent pas aux constantes attendues (produit_fini / matiere_premiere / consommable) ; la
-- dérivation par CODE a donc basculé TOUS les produits finis/MP en 'autre' (catalogue Bon de commande
-- et liste « Produits finis » QHSE vidés). On re-dérive ici par CODE *ou*, à défaut, par NOM normalisé
-- (minuscules + accents retirés), ce qui reflète l'intention métier visible dans le référentiel.
-- Idempotent : ne touche que les lignes à corriger. Même logique que typeFromCategory (products.routes).
UPDATE products p
   SET type_article = d.t
  FROM product_categories pc
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN pc.code = 'produit_fini'                                                         THEN 'produit_fini'
      WHEN pc.code = 'matiere_premiere'                                                     THEN 'matiere_premiere'
      WHEN pc.code = 'consommable'                                                          THEN 'consommable'
      WHEN translate(lower(btrim(pc.nom)), 'àâäéèêëîïôöûüç', 'aaaeeeeiioouuc') = 'produit fini'     THEN 'produit_fini'
      WHEN translate(lower(btrim(pc.nom)), 'àâäéèêëîïôöûüç', 'aaaeeeeiioouuc') = 'matiere premiere' THEN 'matiere_premiere'
      WHEN translate(lower(btrim(pc.nom)), 'àâäéèêëîïôöûüç', 'aaaeeeeiioouuc') = 'consommable'       THEN 'consommable'
      ELSE 'autre'
    END AS t
  ) d
 WHERE p.category_id = pc.id
   AND p.type_article IS DISTINCT FROM d.t;
