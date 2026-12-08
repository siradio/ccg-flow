-- Module QHSE — Volet Qualité : RÉCLAMATIONS FOURNISSEUR (matière première / emballage). Symétrique
-- des réclamations clients (migration 132), mais orientée fournisseur : lien vers le référentiel
-- `suppliers` (et son e-mail de contact) au lieu d'un nom de client libre. Enregistrement →
-- investigation → réponse du fournisseur → suivi (actions correctives/préventives) → clôture (verrou).
-- Lien facultatif vers une non-conformité (CAPA). Envoi possible de la réclamation au fournisseur par
-- e-mail : on en trace le destinataire, la date et l'auteur. Migration additive & idempotente.
CREATE TABLE IF NOT EXISTS qhse_supplier_complaints (
  id                  SERIAL PRIMARY KEY,
  numero              TEXT,
  date_reclamation    DATE,
  supplier_id         INTEGER REFERENCES suppliers(id),
  categorie           TEXT,                                   -- matiere_premiere / emballage / autre
  canal               TEXT,                                   -- e-mail / téléphone / courrier / visite…
  type_reclamation    TEXT,                                   -- non-conformité / retard / quantité / documentaire…
  severity_id         INTEGER REFERENCES qhse_nc_severities(id),
  business_unit_id    INTEGER REFERENCES business_units(id),
  entity_id           INTEGER REFERENCES entities(id),
  product_id          INTEGER REFERENCES products(id),        -- MP / emballage concerné (facultatif)
  numero_lot          TEXT,
  quantite_concernee  TEXT,
  description         TEXT,
  investigation       TEXT,
  reponse_fournisseur TEXT,
  nc_id               INTEGER REFERENCES qhse_nonconformities(id),
  statut              TEXT NOT NULL DEFAULT 'ouverte' CHECK (statut IN ('ouverte', 'investigation', 'reponse', 'cloturee')),
  -- Traçabilité de l'envoi au fournisseur (aucun envoi automatique : déclenché manuellement).
  email_to            TEXT,
  email_envoye_at     TIMESTAMPTZ,
  email_envoye_par    INTEGER REFERENCES users(id),
  created_by          INTEGER REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_by           INTEGER REFERENCES users(id),
  closed_at           TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_qhse_sup_complaints_statut ON qhse_supplier_complaints (statut, date_reclamation DESC);
CREATE INDEX IF NOT EXISTS idx_qhse_sup_complaints_supplier ON qhse_supplier_complaints (supplier_id);

-- Actions de traitement (correctives / préventives) rattachées à la réclamation fournisseur.
CREATE TABLE IF NOT EXISTS qhse_supplier_complaint_actions (
  id               SERIAL PRIMARY KEY,
  complaint_id     INTEGER NOT NULL REFERENCES qhse_supplier_complaints(id) ON DELETE CASCADE,
  type_action      TEXT,                                      -- corrective / preventive
  description      TEXT,
  responsable      TEXT,
  echeance         DATE,
  statut           TEXT NOT NULL DEFAULT 'a_faire' CHECK (statut IN ('a_faire', 'en_cours', 'faite')),
  date_realisation DATE,
  ordre            INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_qhse_sup_complaint_actions_c ON qhse_supplier_complaint_actions (complaint_id);
