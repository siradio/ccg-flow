-- Module QHSE — ajoute l'ENTITÉ (société : CCG, SOGUIPAL, PBIC…) sur les enregistrements QHSE, pour
-- permettre un filtrage du tableau de bord par entité (en plus de la BU et de la période).
-- Additive & idempotente : colonne nullable + index, sur chaque table « en-tête » de saisie QHSE.
-- Les saisies existantes restent à entity_id = NULL tant que les formulaires ne la renseignent pas
-- (déploiement progressif : le filtre « toutes entités » les montre toujours).
DO $$
DECLARE
  t TEXT;
  tables TEXT[] := ARRAY[
    'qhse_analyses', 'qhse_production_controls', 'qhse_shipment_controls', 'qhse_nonconformities',
    'qhse_complaints', 'qhse_audits', 'qhse_equipment', 'qhse_inspections', 'qhse_sst_risks',
    'qhse_sst_accidents', 'qhse_documents', 'qhse_actions', 'qhse_supplier_evaluations', 'qhse_samplings'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    -- La table doit exister (toutes créées par des migrations antérieures ; garde de sécurité).
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = t) THEN
      EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS entity_id INTEGER REFERENCES entities(id)', t);
      EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_entity ON %I (entity_id)', t, t);
    END IF;
  END LOOP;
END $$;
