-- Module QHSE — Contrôle MP/EM — Volet A : qualification des nouveaux fournisseurs /
-- nouvelles références (cahier des charges §5). Dossier unique couvrant tout le cycle :
-- demande (Achats) → réception échantillon → analyses → essai industriel → décision finale.
-- Les résultats d'analyses détaillés (liés aux paramètres du plan) viendront dans une
-- tranche ultérieure ; ici on pose le dossier, la réception et les statuts/décision.

CREATE TABLE IF NOT EXISTS qhse_mpem_dossiers (
  id                      SERIAL PRIMARY KEY,
  numero                  TEXT,                        -- 'QF-00001' (généré à la création)
  -- Demande (service Achats)
  business_unit_id        INTEGER REFERENCES business_units(id) ON DELETE SET NULL,
  supplier_id             INTEGER REFERENCES suppliers(id) ON DELETE SET NULL,
  fabricant_reel          TEXT,
  pays_origine            TEXT,
  categorie               TEXT NOT NULL DEFAULT 'MP',  -- 'MP' | 'EM'
  article_id              INTEGER REFERENCES qhse_mpem_articles(id) ON DELETE SET NULL,
  designation             TEXT,                        -- référence proposée / désignation
  code_article            TEXT,
  motif                   TEXT,                        -- nouveau_fournisseur | nouvelle_reference | changement_* | remplacement
  date_demande            DATE DEFAULT CURRENT_DATE,
  observations            TEXT,
  criticite_id            INTEGER REFERENCES qhse_mpem_criticite(id) ON DELETE SET NULL,
  -- Réception et identification de l'échantillon
  date_reception          DATE,
  recu_par                TEXT,
  quantite_recue          NUMERIC(16,4),
  unite_echantillon       TEXT,
  numero_lot_echantillon  TEXT,
  etat_echantillon        TEXT,
  code_echantillon        TEXT,
  -- Essai industriel (déclenché selon criticité)
  essai_requis            BOOLEAN,
  essai_statut            TEXT,                         -- demande | planifie | realise
  essai_conclusion        TEXT,                         -- favorable | defavorable | a_reprendre
  essai_note              TEXT,
  -- Décision finale (Responsable Qualité)
  decision_finale         TEXT,                         -- accepte | accepte_reserve | refuse | complement
  decision_par            INTEGER REFERENCES users(id) ON DELETE SET NULL,
  decision_at             TIMESTAMPTZ,
  decision_note           TEXT,
  -- Suivi
  statut                  TEXT NOT NULL DEFAULT 'brouillon',
  -- brouillon | en_attente_reception | echantillon_recu | en_cours_analyse |
  -- en_attente_complement | conforme_labo | essai_demande | essai_planifie |
  -- essai_realise | en_attente_decision | qualifie | qualifie_reserve | refuse | cloture
  created_by              INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_mpem_dossiers_statut ON qhse_mpem_dossiers(statut);
CREATE INDEX IF NOT EXISTS idx_mpem_dossiers_bu ON qhse_mpem_dossiers(business_unit_id);
CREATE INDEX IF NOT EXISTS idx_mpem_dossiers_supplier ON qhse_mpem_dossiers(supplier_id);
