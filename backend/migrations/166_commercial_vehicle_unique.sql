-- Affectation véhicule ↔ commercial : un véhicule ne peut être affecté qu'à UN SEUL commercial.
-- 1) Dédoublonnage de l'existant : si un véhicule est déjà sur plusieurs commerciaux, on le garde
--    sur le plus ancien (plus petit id) et on retire le lien des autres.
WITH ranked AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY vehicle_id ORDER BY id) AS rn
    FROM commerciaux
   WHERE vehicle_id IS NOT NULL
)
UPDATE commerciaux c SET vehicle_id = NULL
  FROM ranked r
 WHERE c.id = r.id AND r.rn > 1;

-- 2) Contrainte d'unicité (partielle : plusieurs commerciaux peuvent avoir « aucun véhicule »).
CREATE UNIQUE INDEX IF NOT EXISTS ux_commerciaux_vehicle_id
  ON commerciaux (vehicle_id) WHERE vehicle_id IS NOT NULL;
