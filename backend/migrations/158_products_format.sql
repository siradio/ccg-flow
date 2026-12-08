-- 158 — « Format » comme propriété du produit (référentiel), pré-rempli depuis la désignation.
-- Jusqu'ici le format venait d'un référentiel séparé (qhse_formats) via une liste déroulante peu
-- intuitive. On en fait un simple champ texte du produit (ex. « 200 G », « 125ml*25 »), affiché
-- automatiquement dans les analyses QHSE dès qu'un produit est choisi. qhse_formats reste en place
-- (réclamations, NC, contrôles production, résolution des spécifications) ; aucune suppression.

ALTER TABLE products ADD COLUMN IF NOT EXISTS format TEXT;

-- Amorçage : extrait la partie « taille » en fin de désignation — un nombre + une unité, avec un
-- éventuel multiplicateur (« *25 »). Ex. : « BEST MAYO 5L » → « 5L », « ... BANANE 125ml*25 » →
-- « 125ml*25 », « Best Mayo 200 G » → « 200 G ». Modifiable ensuite au référentiel produit.
UPDATE products
   SET format = NULLIF(TRIM(substring(designation FROM '(\d+(?:[.,]\d+)?\s*[A-Za-z]+(?:\s*[*xX]\s*\d+)?)\s*$')), '')
 WHERE format IS NULL AND designation IS NOT NULL;
