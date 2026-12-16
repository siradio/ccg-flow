-- Module QHSE — Contrôle MP/EM : plans de contrôle MATIÈRES PREMIÈRES (MP)
-- Issus des fiches « Spécifications appliquées pour valider un nouveau fournisseur »
-- Mayonnaise (BEST MAYO), Sauce tomate (nouvelle référence) et Yaourt.
-- Fidèle aux fiches : paramètres / unités / méthodes repris tels quels, groupés par
-- nature. PAS de seuils chiffrés -> comparateur 'na' (numérique) ou verdict manuel
-- (organoleptique/essai), sauf E. coli = 'absence'. Valeurs d'acceptation à saisir
-- par la Qualité. Idempotent (guard par code article).

-- Compléments de référentiel (méthodes/unités absentes du seed 168) :
INSERT INTO qhse_mpem_methodes (libelle)
SELECT v FROM (VALUES ('Potentiométrie'),('Dosage')) t(v)
WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_methodes m WHERE m.libelle = t.v);
INSERT INTO qhse_mpem_unites (libelle)
SELECT v FROM (VALUES ('ufc/g'),('Absence/g')) t(v)
WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_unites u WHERE u.libelle = t.v);

-- Stabilisant jaune d'œuf (Mayonnaise)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-MAYO-STABILISANT-JAUNE-OEUF','Stabilisant jaune d''œuf','MP','Mayonnaise',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-MAYO-STABILISANT-JAUNE-OEUF')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur BEST MAYO (mayonnaise)','Plan de contrôle MP — Stabilisant jaune d''œuf (Mayonnaise). Source : Spéc. fournisseur BEST MAYO (mayonnaise). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',3,'Humidité','/','Dessiccation','numerique','na'),
  ('physico_chimique',4,'Densité relative','g/ml','Gravimétrique','numerique','na'),
  ('physico_chimique',5,'Viscosité fonctionnelle','CP','Viscosimétrie','numerique','na'),
  ('physico_chimique',6,'pH',NULL,'Potentiométrie','numerique','na'),
  ('microbiologique',7,'Flore Mésophile Totale','ufc/g','Dénombrement','denombrement','na'),
  ('microbiologique',8,'Levures et Moisissures','ufc/g','Dénombrement','denombrement','na'),
  ('microbiologique',9,'Coliformes totaux','ufc/g','Dénombrement','denombrement','na'),
  ('microbiologique',10,'Enterobacteriacea','ufc/g','Dénombrement','denombrement','na'),
  ('microbiologique',11,'E. coli β-D-glucuronidase +','Absence/g','Détection','presence_absence','absence'),
  ('essai_fabrication',12,'Aspect','/','Sensorielle','texte',NULL),
  ('essai_fabrication',13,'Gout','/','Sensorielle','texte',NULL),
  ('essai_fabrication',14,'Couleur','/','Sensorielle','texte',NULL),
  ('essai_fabrication',15,'Concentration','%','Dosage','numerique','na'),
  ('essai_fabrication',16,'Matières sèches','%','Dessiccation','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Sucre (Mayonnaise)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-MAYO-SUCRE','Sucre','MP','Mayonnaise',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-MAYO-SUCRE')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur BEST MAYO (mayonnaise)','Plan de contrôle MP — Sucre (Mayonnaise). Source : Spéc. fournisseur BEST MAYO (mayonnaise). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',3,'Humidité','%','Réfractométrique','numerique','na'),
  ('physico_chimique',4,'Densité relative','g/ml','Gravimétrique','numerique','na'),
  ('physico_chimique',5,'Indice de réfraction',NULL,'Dessiccation','numerique','na'),
  ('physico_chimique',6,'Granulométrie raffiné O.5 — O.7 mm','%',NULL,'numerique','na'),
  ('microbiologique',7,'Flore Mésophile Totale','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',8,'Levures et Moisissures','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',9,'Coliformes totaux','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',10,'Enterobacteriacea','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',11,'E. coli β-D-glucuronidase +','Absence/ml','Détection','presence_absence','absence'),
  ('essai_fabrication',12,'Aspect','/','Sensorielle','texte',NULL),
  ('essai_fabrication',13,'Gout','/','Sensorielle','texte',NULL),
  ('essai_fabrication',14,'Concentration','%','Dosage','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Sorbate de potassium (Mayonnaise)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-MAYO-SORBATE-POTASSIUM','Sorbate de potassium','MP','Mayonnaise',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-MAYO-SORBATE-POTASSIUM')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur BEST MAYO (mayonnaise)','Plan de contrôle MP — Sorbate de potassium (Mayonnaise). Source : Spéc. fournisseur BEST MAYO (mayonnaise). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('physico_chimique',1,'Humidité','%','Dessiccation','numerique','na'),
  ('physico_chimique',2,'Solubilité (10%)','%','Gravimétrique','numerique','na'),
  ('microbiologique',3,'Inhibition Levures Moisissures',NULL,'Diffusion en puits/gélose','fonctionnel',NULL),
  ('microbiologique',4,'Inhibition Flore Totale',NULL,'Diffusion en puits/gélose','fonctionnel',NULL)
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Acide citrique (Mayonnaise)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-MAYO-ACIDE-CITRIQUE','Acide citrique','MP','Mayonnaise',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-MAYO-ACIDE-CITRIQUE')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur BEST MAYO (mayonnaise)','Plan de contrôle MP — Acide citrique (Mayonnaise). Source : Spéc. fournisseur BEST MAYO (mayonnaise). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('physico_chimique',1,'Humidité','%','Dessiccation','numerique','na'),
  ('physico_chimique',2,'Solubilité (50%)','%','Gravimétrique','numerique','na'),
  ('physico_chimique',3,'pH (2.0%)',NULL,'Potentiométrie','numerique','na'),
  ('essai_fabrication',4,'Gout',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',5,'Aspect',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',6,'Odeur',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',7,'Concentration','%','Dosage','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Huile végétale soja/tournesol (Mayonnaise)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-MAYO-HUILE-VEGETALE','Huile végétale soja/tournesol','MP','Mayonnaise',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-MAYO-HUILE-VEGETALE')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur BEST MAYO (mayonnaise)','Plan de contrôle MP — Huile végétale soja/tournesol (Mayonnaise). Source : Spéc. fournisseur BEST MAYO (mayonnaise). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',3,'Indice de réfraction','/','Réfractométrique','numerique','na'),
  ('physico_chimique',4,'Densité relative','g/ml','Gravimétrique','numerique','na'),
  ('physico_chimique',5,'Perte en eau et matière volatile','%','Dessiccation','numerique','na'),
  ('microbiologique',6,'Flore Mésophile Totale','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',7,'Levures et Moisissures','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',8,'Coliformes totaux','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',9,'Enterobacteriacea','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',10,'E. coli β-D-glucuronidase +','Absence/ml','Détection','presence_absence','absence'),
  ('essai_fabrication',11,'Aspect','/','Sensorielle','texte',NULL),
  ('essai_fabrication',12,'Gout','/','Sensorielle','texte',NULL),
  ('essai_fabrication',13,'Couleur','/','Sensorielle','texte',NULL),
  ('essai_fabrication',14,'Concentration',NULL,'Dosage','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Vinaigre (Mayonnaise)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-MAYO-VINAIGRE','Vinaigre','MP','Mayonnaise',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-MAYO-VINAIGRE')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur BEST MAYO (mayonnaise)','Plan de contrôle MP — Vinaigre (Mayonnaise). Source : Spéc. fournisseur BEST MAYO (mayonnaise). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',3,'pH','/','Potentiométrie','numerique','na'),
  ('physico_chimique',4,'Densité relative','g/ml','Gravimétrique','numerique','na'),
  ('physico_chimique',5,'Perte en eau et matière volatile','%','Dessiccation','numerique','na'),
  ('physico_chimique',6,'Acidité en acide citrique','%','Potentiométrie','numerique','na'),
  ('essai_fabrication',7,'Gout',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',8,'Aspect',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',9,'Odeur',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',10,'Concentration','%','Dosage','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Arômes mix mayo (Mayonnaise)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-MAYO-AROMES-MIX','Arômes mix mayo','MP','Mayonnaise',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-MAYO-AROMES-MIX')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur BEST MAYO (mayonnaise)','Plan de contrôle MP — Arômes mix mayo (Mayonnaise). Source : Spéc. fournisseur BEST MAYO (mayonnaise). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Saveur','/','Sensorielle','texte',NULL),
  ('organoleptique',3,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',4,'Indice de réfraction','/','Réfractométrique','numerique','na'),
  ('physico_chimique',5,'Densité relative','g/ml','Gravimétrique','numerique','na'),
  ('physico_chimique',6,'Perte en eau et matière volatile','%','Dessiccation','numerique','na'),
  ('microbiologique',7,'Flore Mésophile Totale','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',8,'Levures et Moisissures','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',9,'Coliformes totaux','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',10,'Enterobacteriacea','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',11,'E. coli β-D-glucuronidase +','Absence/ml','Détection','presence_absence','absence'),
  ('essai_fabrication',12,'Aspect','/','Sensorielle','texte',NULL),
  ('essai_fabrication',13,'Saveur','/','Sensorielle','texte',NULL),
  ('essai_fabrication',14,'Gout','/','Sensorielle','texte',NULL),
  ('essai_fabrication',15,'Couleur','/','Sensorielle','texte',NULL),
  ('essai_fabrication',16,'Concentration','%','Dosage','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Antioxydant EDTA (Mayonnaise)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-MAYO-ANTIOXYDANT-EDTA','Antioxydant EDTA','MP','Mayonnaise',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-MAYO-ANTIOXYDANT-EDTA')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur BEST MAYO (mayonnaise)','Plan de contrôle MP — Antioxydant EDTA (Mayonnaise). Source : Spéc. fournisseur BEST MAYO (mayonnaise). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',3,'Humidité','%','Dessiccation','numerique','na'),
  ('physico_chimique',4,'Solubilité (50%)','%','Gravimétrique','numerique','na'),
  ('physico_chimique',5,'pH (2.0%)',NULL,'Potentiométrie','numerique','na'),
  ('essai_fabrication',6,'Gout',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',7,'Aspect',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',8,'Odeur',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',9,'Concentration','%','Dosage','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Colorant Altratene (Mayonnaise)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-MAYO-COLORANT-ALTRATENE','Colorant Altratene','MP','Mayonnaise',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-MAYO-COLORANT-ALTRATENE')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur BEST MAYO (mayonnaise)','Plan de contrôle MP — Colorant Altratene (Mayonnaise). Source : Spéc. fournisseur BEST MAYO (mayonnaise). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('essai_fabrication',3,'Gout',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',4,'Aspect',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',5,'Odeur',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',6,'Concentration','%','Dosage','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Triple concentré de tomate (Sauce tomate)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-TOMATE-TRIPLE-CONCENTRE','Triple concentré de tomate','MP','Sauce tomate',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-TOMATE-TRIPLE-CONCENTRE')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur TOMATE (nouvelle référence)','Plan de contrôle MP — Triple concentré de tomate (Sauce tomate). Source : Spéc. fournisseur TOMATE (nouvelle référence). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('organoleptique',3,'Gout',NULL,'Sensorielle','texte',NULL),
  ('physico_chimique',4,'Matières sèches','%','Dessiccation','numerique','na'),
  ('physico_chimique',5,'Brix','°B','Gravimétrique','numerique','na'),
  ('physico_chimique',6,'Indice de réfraction',NULL,'Viscosimétrie','numerique','na'),
  ('physico_chimique',7,'pH',NULL,'Potentiométrie','numerique','na'),
  ('physico_chimique',8,'Acidité','g/l',NULL,'numerique','na'),
  ('physico_chimique',9,'Viscosité','CP',NULL,'numerique','na'),
  ('microbiologique',10,'Flore Mésophile Totale','ufc/g','Dénombrement','denombrement','na'),
  ('microbiologique',11,'Levures et Moisissures','ufc/g','Dénombrement','denombrement','na'),
  ('microbiologique',12,'Coliformes totaux','ufc/g','Dénombrement','denombrement','na'),
  ('microbiologique',13,'Enterobacteriacea','ufc/g','Dénombrement','denombrement','na'),
  ('microbiologique',14,'E. coli β-D-glucuronidase +','Absence/g','Détection','presence_absence','absence'),
  ('essai_fabrication',15,'Aspect','/','Sensorielle','texte',NULL),
  ('essai_fabrication',16,'Gout','/','Sensorielle','texte',NULL),
  ('essai_fabrication',17,'Couleur','/','Sensorielle','texte',NULL),
  ('essai_fabrication',18,'Concentration','%','Dosage','numerique','na'),
  ('essai_fabrication',19,'Brix',NULL,NULL,'numerique','na'),
  ('essai_fabrication',20,'Matières sèches','%','Dessiccation','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Sucre (Sauce tomate)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-TOMATE-SUCRE','Sucre','MP','Sauce tomate',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-TOMATE-SUCRE')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur TOMATE (nouvelle référence)','Plan de contrôle MP — Sucre (Sauce tomate). Source : Spéc. fournisseur TOMATE (nouvelle référence). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',3,'Humidité','%','Réfractométrique','numerique','na'),
  ('physico_chimique',4,'Densité relative','g/ml','Gravimétrique','numerique','na'),
  ('physico_chimique',5,'Indice de réfraction',NULL,'Dessiccation','numerique','na'),
  ('physico_chimique',6,'Granulométrie raffiné O.5 — O.7 mm','%',NULL,'numerique','na'),
  ('microbiologique',7,'Flore Mésophile Totale','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',8,'Levures et Moisissures','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',9,'Coliformes totaux','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',10,'Enterobacteriacea','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',11,'E. coli β-D-glucuronidase +','Absence/ml','Détection','presence_absence','absence'),
  ('essai_fabrication',12,'Aspect','/','Sensorielle','texte',NULL),
  ('essai_fabrication',13,'Gout','/','Sensorielle','texte',NULL),
  ('essai_fabrication',14,'Concentration','%','Dosage','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Sorbate de potassium (Sauce tomate)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-TOMATE-SORBATE-POTASSIUM','Sorbate de potassium','MP','Sauce tomate',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-TOMATE-SORBATE-POTASSIUM')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur TOMATE (nouvelle référence)','Plan de contrôle MP — Sorbate de potassium (Sauce tomate). Source : Spéc. fournisseur TOMATE (nouvelle référence). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('physico_chimique',1,'Humidité','%','Dessiccation','numerique','na'),
  ('physico_chimique',2,'Solubilité (10%)','%','Gravimétrique','numerique','na'),
  ('microbiologique',3,'Inhibition Levures Moisissures',NULL,'Diffusion en puits/gélose','fonctionnel',NULL),
  ('microbiologique',4,'Inhibition Flore Totale',NULL,'Diffusion en puits/gélose','fonctionnel',NULL)
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Acide citrique (Sauce tomate)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-TOMATE-ACIDE-CITRIQUE','Acide citrique','MP','Sauce tomate',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-TOMATE-ACIDE-CITRIQUE')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur TOMATE (nouvelle référence)','Plan de contrôle MP — Acide citrique (Sauce tomate). Source : Spéc. fournisseur TOMATE (nouvelle référence). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('physico_chimique',1,'Humidité','%','Dessiccation','numerique','na'),
  ('physico_chimique',2,'Solubilité (50%)','%','Gravimétrique','numerique','na'),
  ('physico_chimique',3,'pH (2.0%)',NULL,'Potentiométrie','numerique','na'),
  ('essai_fabrication',4,'Gout',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',5,'Aspect',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',6,'Odeur',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',7,'Concentration','%','Dosage','numerique','na'),
  ('essai_fabrication',8,'pH',NULL,NULL,'numerique','na'),
  ('essai_fabrication',9,'Acidité','g/l',NULL,'numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Colorant caramel (Sauce tomate)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-TOMATE-COLORANT-CARAMEL','Colorant caramel','MP','Sauce tomate',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-TOMATE-COLORANT-CARAMEL')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur TOMATE (nouvelle référence)','Plan de contrôle MP — Colorant caramel (Sauce tomate). Source : Spéc. fournisseur TOMATE (nouvelle référence). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',3,'Brix','°B',NULL,'numerique','na'),
  ('physico_chimique',4,'Indice de réfraction','/','Réfractométrique','numerique','na'),
  ('physico_chimique',5,'Densité relative','g/ml','Gravimétrique','numerique','na'),
  ('physico_chimique',6,'Perte en eau et matière volatile','%','Dessiccation','numerique','na'),
  ('microbiologique',7,'Flore Mésophile Totale','ufc/ml','Dénombrement','denombrement','na'),
  ('essai_fabrication',8,'Aspect','/','Sensorielle','texte',NULL),
  ('essai_fabrication',9,'Gout','/','Sensorielle','texte',NULL),
  ('essai_fabrication',10,'Couleur','/','Sensorielle','texte',NULL),
  ('essai_fabrication',11,'Concentration',NULL,'Dosage','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Rouge Allura (Sauce tomate)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-TOMATE-ROUGE-ALLURA','Rouge Allura','MP','Sauce tomate',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-TOMATE-ROUGE-ALLURA')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur TOMATE (nouvelle référence)','Plan de contrôle MP — Rouge Allura (Sauce tomate). Source : Spéc. fournisseur TOMATE (nouvelle référence). Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',3,'Humidité','/','Potentiométrie','numerique','na'),
  ('physico_chimique',4,'Densité relative','g/ml','Gravimétrique','numerique','na'),
  ('essai_fabrication',5,'Gout',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',6,'Couleur',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',7,'Odeur',NULL,'Sensorielle','texte',NULL),
  ('essai_fabrication',8,'Concentration','%','Dosage','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Arômes (Yaourt)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-YAOURT-AROMES','Arômes','MP','Yaourt',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-YAOURT-AROMES')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur YAOURT','Plan de contrôle MP — Arômes (Yaourt). Source : Spéc. fournisseur YAOURT. Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Saveur','/','Sensorielle','texte',NULL),
  ('organoleptique',3,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',4,'Indice de réfraction','/','Réfractométrique','numerique','na'),
  ('physico_chimique',5,'Densité relative','g/ml','Gravimétrique','numerique','na'),
  ('physico_chimique',6,'Perte en eau et matière volatile','%','Dessiccation','numerique','na'),
  ('microbiologique',7,'Flore Mésophile Totale','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',8,'Levures et Moisissures','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',9,'Coliformes totaux','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',10,'Enterobacteriacea','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',11,'E. coli β-D-glucuronidase +','Absence/ml','Détection','presence_absence','absence'),
  ('essai_fabrication',12,'Aspect','/','Sensorielle','texte',NULL),
  ('essai_fabrication',13,'Saveur','/','Sensorielle','texte',NULL),
  ('essai_fabrication',14,'Gout','/','Sensorielle','texte',NULL),
  ('essai_fabrication',15,'Couleur','/','Sensorielle','texte',NULL)
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Lait en poudre (Yaourt)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-YAOURT-LAIT-POUDRE','Lait en poudre','MP','Yaourt',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-YAOURT-LAIT-POUDRE')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur YAOURT','Plan de contrôle MP — Lait en poudre (Yaourt). Source : Spéc. fournisseur YAOURT. Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Gout','/','Sensorielle','texte',NULL),
  ('organoleptique',3,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',4,'Humidité','%','Réfractométrique','numerique','na'),
  ('physico_chimique',5,'Densité relative','g/ml','Gravimétrique','numerique','na'),
  ('physico_chimique',6,'pH',NULL,'Dessiccation','numerique','na'),
  ('physico_chimique',7,'Acidité titrable','g/l','Titrimétrie','numerique','na'),
  ('physico_chimique',8,'Matières grasses','%',NULL,'numerique','na'),
  ('physico_chimique',9,'Protéines','%',NULL,'numerique','na'),
  ('microbiologique',10,'Flore Mésophile Totale','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',11,'Levures et Moisissures','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',12,'Coliformes totaux','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',13,'Enterobacteriacea','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',14,'E. coli β-D-glucuronidase +','Absence/ml','Détection','presence_absence','absence'),
  ('essai_fabrication',15,'Aspect','/','Sensorielle','texte',NULL),
  ('essai_fabrication',16,'Saveur','/','Sensorielle','texte',NULL),
  ('essai_fabrication',17,'Gout','/','Sensorielle','texte',NULL),
  ('essai_fabrication',18,'Couleur','/','Sensorielle','texte',NULL),
  ('essai_fabrication',19,'Matières seches','%','Dessiccation','numerique','na'),
  ('essai_fabrication',20,'Brix','°B','Réfractométrique','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Amidon/épaississant (Yaourt)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-YAOURT-AMIDON-EPAISSISSANT','Amidon/épaississant','MP','Yaourt',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-YAOURT-AMIDON-EPAISSISSANT')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur YAOURT','Plan de contrôle MP — Amidon/épaississant (Yaourt). Source : Spéc. fournisseur YAOURT. Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',3,'Humidité','%','Réfractométrique','numerique','na'),
  ('physico_chimique',4,'Densité relative','g/ml','Gravimétrique','numerique','na'),
  ('physico_chimique',5,'pH',NULL,'Dessiccation','numerique','na'),
  ('physico_chimique',6,'Viscosité à 5 %','CP','Viscosimétrie','numerique','na'),
  ('microbiologique',7,'Flore Mésophile Totale','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',8,'Levures et Moisissures','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',9,'Coliformes totaux','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',10,'Enterobacteriacea','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',11,'E. coli β-D-glucuronidase +','Absence/ml','Détection','presence_absence','absence'),
  ('essai_fabrication',12,'Aspect','/','Sensorielle','texte',NULL),
  ('essai_fabrication',13,'Viscosité debut','CP','Viscosimétrie','numerique','na'),
  ('essai_fabrication',14,'Viscosité fin','CP','Viscosimétrie','numerique','na'),
  ('essai_fabrication',15,'Gout','/','Sensorielle','texte',NULL),
  ('essai_fabrication',16,'Couleur','/','Sensorielle','texte',NULL)
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Sucre (Yaourt)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-YAOURT-SUCRE','Sucre','MP','Yaourt',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-YAOURT-SUCRE')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur YAOURT','Plan de contrôle MP — Sucre (Yaourt). Source : Spéc. fournisseur YAOURT. Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('physico_chimique',3,'Humidité','%','Réfractométrique','numerique','na'),
  ('physico_chimique',4,'Densité relative','g/ml','Gravimétrique','numerique','na'),
  ('physico_chimique',5,'Indice de réfraction',NULL,'Dessiccation','numerique','na'),
  ('physico_chimique',6,'Granulométrie raffiné O.5 — O.7 mm','%',NULL,'numerique','na'),
  ('microbiologique',7,'Flore Mésophile Totale','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',8,'Levures et Moisissures','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',9,'Coliformes totaux','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',10,'Enterobacteriacea','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',11,'E. coli β-D-glucuronidase +','Absence/ml','Détection','presence_absence','absence'),
  ('essai_fabrication',12,'Aspect','/','Sensorielle','texte',NULL),
  ('essai_fabrication',13,'Gout','/','Sensorielle','texte',NULL),
  ('essai_fabrication',14,'Concentration','%','Dosage','numerique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Ferment lactique (Yaourt)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-YAOURT-FERMENT-LACTIQUE','Ferment lactique','MP','Yaourt',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-YAOURT-FERMENT-LACTIQUE')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur YAOURT','Plan de contrôle MP — Ferment lactique (Yaourt). Source : Spéc. fournisseur YAOURT. Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('organoleptique',1,'Aspect','/','Sensorielle','texte',NULL),
  ('organoleptique',2,'Couleur','/','Sensorielle','texte',NULL),
  ('microbiologique',3,'Flore Mésophile Totale','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',4,'Levures et Moisissures','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',5,'Coliformes totaux','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',6,'Enterobacteriacea','ufc/ml','Dénombrement','denombrement','na'),
  ('microbiologique',7,'E. coli β-D-glucuronidase +','Absence/ml','Détection','presence_absence','absence'),
  ('essai_fabrication',8,'pH après 4h d''inoculation (43°C)',NULL,NULL,'numerique','na'),
  ('essai_fabrication',9,'T(min) à pH 4.75 (43°C)',NULL,NULL,'cinetique','na'),
  ('essai_fabrication',10,'T(min) à pH 4.50 (43°C)',NULL,NULL,'cinetique','na')
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

-- Sorbate de potassium (Yaourt)
WITH a AS (
  INSERT INTO qhse_mpem_articles (code, designation, categorie, famille, actif)
  SELECT 'MP-YAOURT-SORBATE-POTASSIUM','Sorbate de potassium','MP','Yaourt',true
  WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_articles WHERE code = 'MP-YAOURT-SORBATE-POTASSIUM')
  RETURNING id
), s AS (
  INSERT INTO qhse_mpem_specs (article_id, version, date_effet, statut, reference_doc, note)
  SELECT a.id,'01',DATE '2026-12-16','actif','Spéc. fournisseur YAOURT','Plan de contrôle MP — Sorbate de potassium (Yaourt). Source : Spéc. fournisseur YAOURT. Unités/méthodes reprises des fiches ; valeurs d''acceptation (seuils) à saisir par la Qualité.' FROM a
  RETURNING id
)
INSERT INTO qhse_mpem_spec_params (spec_id, nature, ordre, parametre, unite_id, methode_id, type_resultat, comparateur, obligatoire)
SELECT s.id, v.nature, v.ordre, v.parametre,
       (SELECT id FROM qhse_mpem_unites   WHERE libelle = v.unite   LIMIT 1),
       (SELECT id FROM qhse_mpem_methodes WHERE libelle = v.methode LIMIT 1),
       v.type_resultat, v.comparateur, true
FROM s, (VALUES
  ('physico_chimique',1,'Humidité','%','Dessiccation','numerique','na'),
  ('physico_chimique',2,'Solubilité (10%)','%','Gravimétrique','numerique','na'),
  ('microbiologique',3,'Inhibition Levures Moisissures',NULL,'Diffusion en puits/gélose','fonctionnel',NULL),
  ('microbiologique',4,'Inhibition Flore Totale',NULL,'Diffusion en puits/gélose','fonctionnel',NULL)
) AS v(nature,ordre,parametre,unite,methode,type_resultat,comparateur);

