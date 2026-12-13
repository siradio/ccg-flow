-- Module QHSE — Contrôle MP/EM : seed des 3 PLANS DE CONTRÔLE EMBALLAGE issus de la
-- fiche de paillasse « EMBALLAGE — Contrôle visuel et analyse physico-technique »
-- (réf. ENR-CQ05, version 01 du 29/07/2026).
--
-- Chaque famille = 1 article EM + 1 spécification active (qhse_mpem_specs) + ses lignes
-- de paramètres (qhse_mpem_spec_params). Les paramètres sont repris « tels quels » depuis
-- la fiche : type numérique, comparateur 'na' (pas de seuil) → le volet réception affiche
-- « à vérifier » tant que la Qualité n'a pas renseigné unités et valeurs d'acceptation.
-- Idempotent : rien n'est recréé si l'article de la famille existe déjà (code logique).

DO $$
DECLARE
  a_id  INTEGER;
  s_id  INTEGER;
BEGIN
  -- ── A. EMBALLAGE SECONDAIRE — CARTON ────────────────────────────────────────
  IF NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'EM-CARTON') THEN
    INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
    VALUES ('EM-CARTON', 'Emballage secondaire — Carton', 'EM', 'Carton', true)
    RETURNING id INTO a_id;

    INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
    VALUES (a_id, '01', DATE '2026-07-29', 'actif', 'ENR-CQ05',
      'Plan de contrôle EMBALLAGE — Carton (fiche de paillasse ENR-CQ05 v01 du 29/07/2026). '
      || 'Libellés, unités et valeurs d''acceptation à confirmer par la Qualité.')
    RETURNING id INTO s_id;

    INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, type_resultat, comparateur, obligatoire)
    SELECT s_id, 'physico_chimique', ord, param, 'numerique', 'na', true
    FROM unnest(ARRAY[
      'DMS','Poids','GSM','Densité','Épaisseur','DSG','RMPG','T','Pe','Dp %','Humidité'
    ]) WITH ORDINALITY AS t(param, ord);
  END IF;

  -- ── B. EMBALLAGE PRIMAIRE/SECONDAIRE — BOBINE FILM SOUPLE ────────────────────
  --     (Best Milk, Best Tomato et Best Yaourt)
  IF NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'EM-FILM') THEN
    INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
    VALUES ('EM-FILM', 'Emballage primaire/secondaire — Bobine film souple (Best Milk, Best Tomato, Best Yaourt)', 'EM', 'Film souple', true)
    RETURNING id INTO a_id;

    INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
    VALUES (a_id, '01', DATE '2026-07-29', 'actif', 'ENR-CQ05',
      'Plan de contrôle EMBALLAGE — Bobine film souple (fiche de paillasse ENR-CQ05 v01 du 29/07/2026). '
      || 'Libellés, unités et valeurs d''acceptation à confirmer par la Qualité.')
    RETURNING id INTO s_id;

    INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, type_resultat, comparateur, obligatoire)
    SELECT s_id, 'physico_chimique', ord, param, 'numerique', 'na', true
    FROM unnest(ARRAY[
      'T. Spot','GSM','TO','Densité','Épaisseur','GSM AL','DSG','D.E. Spot','MEAL'
    ]) WITH ORDINALITY AS t(param, ord);
  END IF;

  -- ── C. EMBALLAGE PRIMAIRE — POTS/SEAUX/COUVERCLE/OPERCULE ────────────────────
  IF NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'EM-POTS') THEN
    INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
    VALUES ('EM-POTS', 'Emballage primaire — Pots / Seaux / Couvercle / Opercule', 'EM', 'Pots & opercules', true)
    RETURNING id INTO a_id;

    INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
    VALUES (a_id, '01', DATE '2026-07-29', 'actif', 'ENR-CQ05',
      'Plan de contrôle EMBALLAGE — Pots/Seaux/Couvercle/Opercule (fiche de paillasse ENR-CQ05 v01 du 29/07/2026). '
      || 'Libellés, unités et valeurs d''acceptation à confirmer par la Qualité.')
    RETURNING id INTO s_id;

    INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, type_resultat, comparateur, obligatoire)
    SELECT s_id, 'physico_chimique', ord, param, 'numerique', 'na', true
    FROM unnest(ARRAY[
      'DSG','H','DSI','DSE','DI','P','RMPG','T. ET','T. EP','DMS'
    ]) WITH ORDINALITY AS t(param, ord);
  END IF;
END $$;
