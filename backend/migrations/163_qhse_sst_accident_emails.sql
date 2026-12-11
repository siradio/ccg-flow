-- QHSE / SST — e-mails des responsables sur la fiche d'accident (CQ-ER 001), pour l'envoi du rapport
-- automatique aux responsables concernés. Colonnes additives, nullables.
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS declarant_email      TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS chef_service_email   TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS responsable_hse_email TEXT;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS direction_rh_email   TEXT;

-- Traçabilité de l'envoi du rapport (horodatage + destinataires du dernier envoi).
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS rapport_envoye_at    TIMESTAMPTZ;
ALTER TABLE qhse_sst_accidents ADD COLUMN IF NOT EXISTS rapport_destinataires TEXT;
