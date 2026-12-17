-- Module QHSE — Contrôle MP/EM — Volet A (Qualification) : évolutions demandées (CCG Flow).
--  1) Réception de l'échantillon : date de production, date d'expiration, référence produit.
--  2) Conclusion (Conforme / Non-conforme) + commentaire, en remplacement du bloc « essai
--     industriel » dans la fiche / le rapport de test labo (phase 1). Type d'échantillon
--     (petite quantité → test labo ; grande quantité → test industriel).
--  3) Référentiel « Formats » (contrôles de production) : ajout du format « 170 g vanille ».
--  4) Paramètre « Encombrement » ajouté aux 3 plans de contrôle emballage (facultatif, seuil
--     d'acceptation à renseigner par la Qualité).
-- Toutes les opérations sont idempotentes (IF NOT EXISTS / ON CONFLICT / NOT EXISTS).

-- ── 1) + 2) Colonnes du dossier Volet A ──────────────────────────────────────────────────
ALTER TABLE qhse_mpem_dossiers
  ADD COLUMN IF NOT EXISTS date_production        DATE,
  ADD COLUMN IF NOT EXISTS date_expiration        DATE,
  ADD COLUMN IF NOT EXISTS reference_produit      TEXT,
  ADD COLUMN IF NOT EXISTS type_echantillon       TEXT,   -- 'petite' (test labo) | 'grande' (test industriel)
  ADD COLUMN IF NOT EXISTS conclusion             TEXT,   -- 'conforme' | 'non_conforme' (verdict du test labo)
  ADD COLUMN IF NOT EXISTS conclusion_commentaire TEXT;

-- ── 3) Format « 170 g vanille » (référentiel qhse_formats) ────────────────────────────────
INSERT INTO qhse_formats (code, libelle, ordre)
  VALUES ('vanille_170g', '170 g vanille', 7)
  ON CONFLICT (code) DO NOTHING;

-- ── 4) Paramètre « Encombrement » sur les plans de contrôle emballage ─────────────────────
-- Facultatif (n'entre pas dans le verdict global tant qu'aucun seuil n'est posé) ; nature
-- « caractéristiques dimensionnelles ». La Qualité renseignera unité et valeur d'acceptation.
DO $$
DECLARE
  s_id INTEGER;
  c    TEXT;
BEGIN
  FOREACH c IN ARRAY ARRAY['EM-CARTON','EM-FILM','EM-POTS'] LOOP
    SELECT sp.id INTO s_id
      FROM qhse_mpem_specs sp
      JOIN qhse_mpem_articles a ON a.id = sp.article_id
     WHERE a.code = c AND sp.statut = 'actif'
     ORDER BY sp.id DESC LIMIT 1;
    IF s_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM qhse_mpem_spec_params
       WHERE spec_id = s_id AND lower(parametre) = 'encombrement'
    ) THEN
      INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, type_resultat, comparateur, obligatoire)
      VALUES (s_id, 'caracteristiques', 99, 'Encombrement', 'numerique', 'na', false);
    END IF;
  END LOOP;
END $$;
