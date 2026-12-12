-- Module QHSE — Contrôle MP/EM — Volet B : commandes et livraisons des fournisseurs réguliers
-- déjà qualifiés (cahier §6). Une réception (livraison) peut contenir plusieurs articles et lots :
-- le système crée une FICHE DE CONTRÔLE DISTINCTE PAR LOT, sans fusionner les résultats.
-- Le statut du lot physique est distinct du statut de la réception (exigé §8.2).

CREATE TABLE IF NOT EXISTS qhse_mpem_receptions (
  id                SERIAL PRIMARY KEY,
  numero            TEXT,                          -- 'REC-00001'
  business_unit_id  INTEGER REFERENCES business_units(id) ON DELETE SET NULL,
  supplier_id       INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
  numero_commande   TEXT,
  date_commande     DATE,
  date_reception    DATE,
  documents_recus   TEXT,
  etat_reception    TEXT,
  observations      TEXT,
  statut            TEXT NOT NULL DEFAULT 'enregistree',  -- enregistree | en_controle | cloturee
  created_by        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mpem_receptions_statut ON qhse_mpem_receptions(statut);
CREATE INDEX IF NOT EXISTS idx_mpem_receptions_supplier ON qhse_mpem_receptions(supplier_id);

CREATE TABLE IF NOT EXISTS qhse_mpem_reception_lots (
  id                     SERIAL PRIMARY KEY,
  reception_id           INTEGER NOT NULL REFERENCES qhse_mpem_receptions(id) ON DELETE CASCADE,
  article_id             INTEGER REFERENCES qhse_mpem_articles(id) ON DELETE SET NULL,
  numero_lot_fournisseur TEXT,
  date_fabrication       DATE,
  date_peremption        DATE,
  quantite_commandee     NUMERIC(16,4),
  quantite_recue         NUMERIC(16,4),
  unite                  TEXT,
  -- Contrôle systématique à réception (§6.3) : vérifications applicables
  chk_concordance        BOOLEAN,   -- concordance commande / BL / article / quantité
  chk_identification     BOOLEAN,   -- identification produit & lot, dates
  chk_integrite          BOOLEAN,   -- intégrité des conditionnements
  chk_proprete           BOOLEAN,   -- propreté, absence de souillures / nuisibles / corps étrangers
  chk_documents          BOOLEAN,   -- présence & validité des documents exigés
  chk_transport          BOOLEAN,   -- conditions de transport pertinentes
  controle_observation   TEXT,
  conformite             TEXT,      -- conforme | non_conforme | a_verifier
  -- Décision sur le lot (§6.4)
  decision               TEXT,      -- libere | bloque | rejete | derogation
  decision_par           INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decision_at            TIMESTAMPTZ,
  decision_note          TEXT,
  statut_lot             TEXT NOT NULL DEFAULT 'reception_enregistree',
  -- reception_enregistree | en_attente_controle | controle_en_cours | bloque | libere | rejete | derogation
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mpem_reception_lots_reception ON qhse_mpem_reception_lots(reception_id);
