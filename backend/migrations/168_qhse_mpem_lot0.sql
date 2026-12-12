-- Module QHSE — Contrôle & analyse des MP / EM (Lot 0 : référentiels & plans de contrôle)
-- Digitalise le cahier des charges « Contrôle et analyse des matières premières et des
-- emballages et matériaux de conditionnement ».
-- Lot 0 = fondations : articles MP/EM, méthodes, unités, niveaux de criticité, et surtout les
-- SPÉCIFICATIONS / PLANS DE CONTRÔLE versionnés par article, avec des paramètres multi-types
-- (numérique / texte / présence-absence / dénombrement / dimension / cinétique / fonctionnel)
-- tels que révélés par les fiches techniques SOGUIPAL (MP = valeurs à compléter, EM = valeurs
-- d'acceptation déjà fournies : dimension, GSM, humidité ≤ …, couleur attendue, etc.).
-- Les volets A (qualification nouveaux fournisseurs) et B (contrôle à réception) viendront
-- dans des lots ultérieurs et s'appuieront sur ces référentiels.

-- Méthodes d'essai (Réfractométrique, Gravimétrique, Dénombrement, …)
CREATE TABLE IF NOT EXISTS qhse_mpem_methodes (
  id       SERIAL PRIMARY KEY,
  libelle  TEXT NOT NULL,
  actif    BOOLEAN NOT NULL DEFAULT true
);

-- Unités de mesure (g/ml, %, ufc/ml, °B, CP, …)
CREATE TABLE IF NOT EXISTS qhse_mpem_unites (
  id       SERIAL PRIMARY KEY,
  libelle  TEXT NOT NULL,
  actif    BOOLEAN NOT NULL DEFAULT true
);

-- Niveaux de criticité d'une référence : pilote le déclenchement de l'essai industriel
-- (critique = essai obligatoire ; non critique = essai conditionnel décidé par la Qualité).
CREATE TABLE IF NOT EXISTS qhse_mpem_criticite (
  id                 SERIAL PRIMARY KEY,
  code               TEXT NOT NULL UNIQUE,         -- 'critique' | 'non_critique'
  libelle            TEXT NOT NULL,
  essai_obligatoire  BOOLEAN NOT NULL DEFAULT false,
  ordre              INTEGER NOT NULL DEFAULT 0,
  actif              BOOLEAN NOT NULL DEFAULT true
);

-- Articles MP (matières premières) et EM (emballages / matériaux de conditionnement).
-- Référentiel propre au volet contrôle-réception (distinct des produits finis `products`).
CREATE TABLE IF NOT EXISTS qhse_mpem_articles (
  id                    SERIAL PRIMARY KEY,
  code                  TEXT,                        -- code interne
  designation           TEXT NOT NULL,
  categorie             TEXT NOT NULL DEFAULT 'MP',  -- 'MP' | 'EM'
  famille               TEXT,
  reference_commerciale TEXT,
  unite_id              INTEGER REFERENCES qhse_mpem_unites(id) ON DELETE SET NULL,
  criticite_id          INTEGER REFERENCES qhse_mpem_criticite(id) ON DELETE SET NULL,
  actif                 BOOLEAN NOT NULL DEFAULT true,
  created_by            INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mpem_articles_categorie ON qhse_mpem_articles(categorie);

-- Spécification approuvée / plan de contrôle, versionné par article.
CREATE TABLE IF NOT EXISTS qhse_mpem_specs (
  id            SERIAL PRIMARY KEY,
  article_id    INTEGER NOT NULL REFERENCES qhse_mpem_articles(id) ON DELETE CASCADE,
  version       TEXT NOT NULL DEFAULT '01',
  date_effet    DATE,
  statut        TEXT NOT NULL DEFAULT 'actif',        -- 'brouillon' | 'actif' | 'obsolete'
  reference_doc TEXT,                                 -- ex. 'F-EMS-MJ'
  note          TEXT,
  created_by    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mpem_specs_article ON qhse_mpem_specs(article_id);

-- Lignes du plan : un paramètre à contrôler, avec son critère d'acceptation multi-types.
--  - type_resultat 'numerique'      → comparateur eq/le/ge/range + valeur_cible / min / max / tolerance
--  - type_resultat 'texte'          → valeur_texte attendue (ex. couleur « Kaki », « Bonne adhésion »)
--  - type_resultat 'presence_absence'→ comparateur presence|absence (ex. E. coli « Absence/ml »)
--  - type_resultat 'denombrement'   → valeur_max = seuil (ufc/ml)
--  - type_resultat 'dimension'      → valeur_texte = cotes attendues (ex. « 445 × 235 × 200 »)
--  - type_resultat 'cinetique'      → temps/°C (ferment : T(min) à pH 4.75 à 43 °C)
--  - type_resultat 'fonctionnel'    → valeur_texte attendue (ex. « Conforme », inhibition totale)
CREATE TABLE IF NOT EXISTS qhse_mpem_spec_params (
  id             SERIAL PRIMARY KEY,
  spec_id        INTEGER NOT NULL REFERENCES qhse_mpem_specs(id) ON DELETE CASCADE,
  nature         TEXT NOT NULL DEFAULT 'physico_chimique',
                 -- 'organoleptique' | 'physico_chimique' | 'microbiologique'
                 -- | 'essai_fabrication' | 'caracteristiques'
  ordre          INTEGER NOT NULL DEFAULT 0,
  parametre      TEXT NOT NULL,
  unite_id       INTEGER REFERENCES qhse_mpem_unites(id) ON DELETE SET NULL,
  methode_id     INTEGER REFERENCES qhse_mpem_methodes(id) ON DELETE SET NULL,
  type_resultat  TEXT NOT NULL DEFAULT 'numerique',
  comparateur    TEXT,                                -- 'eq'|'le'|'ge'|'range'|'presence'|'absence'|'na'
  valeur_cible   NUMERIC(16,4),
  valeur_min     NUMERIC(16,4),
  valeur_max     NUMERIC(16,4),
  tolerance      NUMERIC(16,4),
  valeur_texte   TEXT,
  obligatoire    BOOLEAN NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS idx_mpem_spec_params_spec ON qhse_mpem_spec_params(spec_id);

-- ── Seeds ────────────────────────────────────────────────────────────────────
-- Criticité
INSERT INTO qhse_mpem_criticite (code, libelle, essai_obligatoire, ordre)
SELECT * FROM (VALUES
  ('critique',     'Critique',     true,  1),
  ('non_critique', 'Non critique', false, 2)
) AS v(code, libelle, essai_obligatoire, ordre)
WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_criticite);

-- Méthodes (issues des fiches techniques SOGUIPAL)
INSERT INTO qhse_mpem_methodes (libelle)
SELECT v FROM (VALUES
  ('Sensorielle'), ('Réfractométrique'), ('Gravimétrique'), ('Dessiccation'),
  ('Titrimétrie'), ('Dénombrement'), ('Détection'), ('Viscosimétrie'),
  ('Millimétrique'), ('Diffusion en puits/gélose')
) AS t(v)
WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_methodes);

-- Unités
INSERT INTO qhse_mpem_unites (libelle)
SELECT v FROM (VALUES
  ('/'), ('%'), ('g/ml'), ('g/cm³'), ('g/l'), ('g'), ('mm'), ('g/m²'),
  ('ufc/ml'), ('Absence/ml'), ('°B'), ('CP'), ('U/L'), ('U/10cm')
) AS t(v)
WHERE NOT EXISTS (SELECT 1 FROM qhse_mpem_unites);
