-- Module RH — Pointage / Heures (Lot 4 : rapprochement facultatif + édition étendue).

-- Le rattachement badge→employé devient facultatif : le statut ne reflète plus le rattachement
-- mais seulement la complétude du pointage. On repasse les anciens 'non_rapproche' en
-- 'incomplet' (si une heure manque) ou 'ok'.
UPDATE rh_pointages
   SET statut = CASE WHEN check_in IS NULL OR check_out IS NULL THEN 'incomplet' ELSE 'ok' END
 WHERE statut = 'non_rapproche';

-- Marque les heures retenues saisies manuellement par le RH : le recalcul de période ne les
-- écrase pas.
ALTER TABLE rh_pointages ADD COLUMN IF NOT EXISTS heures_manuelles BOOLEAN NOT NULL DEFAULT false;
