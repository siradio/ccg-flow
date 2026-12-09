-- QHSE — Volet SST : enrichissement de la fiche accident/incident/exposition au format officiel
-- CQ-ER 001 (FICHE DE DÉCLARATION D'ACCIDENT / INCIDENT / EXPOSITION), en complément des champs
-- existants (type, lieu, description, jours perdus, enquête, causes, actions, TF/TG).
-- ⚠️ Cette fiche contient des DONNÉES PERSONNELLES et de santé (identité, matricule, blessures,
-- exposition). L'accès reste restreint au sous-module `qhse.sst_accidents`. Migration additive.

-- En-tête
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS date_emission DATE;

-- 1. Identification de la personne concernée
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS personne_nom TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS personne_fonction TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS personne_matricule TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS personne_sexe TEXT;      -- 'M' | 'F'
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS heure_evenement TEXT;

-- 2. Type d'événement (classification de la fiche, distincte de type_evenement qui sert au TF/TG)
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS nature_evenement TEXT;   -- accident_travail | incident_sans_blessure | exposition_produit | presqu_accident | autre
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS nature_autre TEXT;

-- 3. Description de l'événement (les circonstances détaillées restent dans `description`)
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS tache_en_cours TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS equipement_implique TEXT;

-- 4. Conséquences immédiates
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS blessure BOOLEAN;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS partie_corps TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS type_lesion TEXT;        -- Brûlure/Coupure/Projection/Irritation/Autre
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS exposition_chimique BOOLEAN;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS produit_expose TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS dommage_materiel BOOLEAN;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS dommage_description TEXT;

-- 5. Premiers secours et actions immédiates (la durée du repos = jours_perdus existant)
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS mesures_immediates TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS premiers_soins_par TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS transfert_medical BOOLEAN;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS transfert_lieu TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS repos_guerison BOOLEAN;

-- 6. Analyse et causes probables (en complément de `enquete`/`causes`)
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS cause_directe TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS cause_racine TEXT;

-- 7. Validation (noms + dates ; signatures physiques sur le PDF)
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS declarant_nom TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS declarant_date DATE;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS chef_service_nom TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS chef_service_date DATE;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS responsable_hse_nom TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS responsable_hse_date DATE;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS direction_rh_nom TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS direction_rh_date DATE;
