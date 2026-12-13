-- Module RH — Pointage / Heures : conserver le département (business unit) lu dans le fichier
-- de pointeuse, pour l'afficher même quand l'agent n'est pas rattaché à une fiche employé.
ALTER TABLE rh_pointages ADD COLUMN IF NOT EXISTS departement_pointeuse TEXT;
