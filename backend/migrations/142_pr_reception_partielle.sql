-- Module Demandes d'achat — réception partielle (Lot 0 : fondations).
-- Besoin métier : on ne reçoit pas toujours la totalité du bon de commande (ex. 4 bidons commandés,
-- 1 seul reçu — non conforme, rupture fournisseur…). Il faut tracer les réceptions successives SANS
-- modifier le bon de commande d'origine, calculer le montant réellement à facturer (service achat /
-- facturation), et pouvoir SOLDER une réception restée incomplète (ex. rupture définitive).
-- Additif et idempotent : rien ne change dans le workflow existant tant que les lots suivants ne
-- branchent pas l'interface.

-- 1) Référentiel paramétrable des motifs d'écart de réception (invoqué quand reçu < commandé).
CREATE TABLE IF NOT EXISTS pr_reception_motifs (
  id          SERIAL PRIMARY KEY,
  libelle     TEXT NOT NULL,
  ordre       INTEGER NOT NULL DEFAULT 0,
  actif       BOOLEAN NOT NULL DEFAULT true,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Seed des motifs par défaut, uniquement si la table est vide (idempotent : pas de doublon si la
-- migration était rejouée, et respecte les motifs déjà personnalisés par l'admin).
INSERT INTO pr_reception_motifs (libelle, ordre)
SELECT v.libelle, v.ordre FROM (VALUES
  ('Non conforme', 1),
  ('Rupture de stock fournisseur', 2),
  ('Retard de livraison', 3),
  ('Livraison partielle fournisseur', 4),
  ('Annulation partielle', 5),
  ('Autre', 99)
) AS v(libelle, ordre)
WHERE NOT EXISTS (SELECT 1 FROM pr_reception_motifs);

-- 2) En-tête d'une réception = une livraison constatée. Plusieurs par demande d'achat (registre).
CREATE TABLE IF NOT EXISTS purchase_receptions (
  id                  SERIAL PRIMARY KEY,
  purchase_request_id INTEGER NOT NULL REFERENCES purchase_requests(id) ON DELETE CASCADE,
  date_reception      DATE NOT NULL DEFAULT CURRENT_DATE,
  commentaire         TEXT,
  created_by          INTEGER REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pr_receptions_pr ON purchase_receptions(purchase_request_id);
CREATE INDEX IF NOT EXISTS idx_pr_receptions_date ON purchase_receptions(date_reception);

-- 3) Lignes d'une réception : quantité réellement reçue par ligne de la demande + motif d'écart
--    (si reçu < attendu). motif_fige = instantané du libellé pour que l'historique reste lisible
--    même si le motif est renommé ou désactivé plus tard.
CREATE TABLE IF NOT EXISTS purchase_reception_lines (
  id                       SERIAL PRIMARY KEY,
  reception_id             INTEGER NOT NULL REFERENCES purchase_receptions(id) ON DELETE CASCADE,
  purchase_request_line_id INTEGER NOT NULL REFERENCES purchase_request_lines(id) ON DELETE CASCADE,
  quantite_recue           NUMERIC(14, 2) NOT NULL DEFAULT 0,
  motif_id                 INTEGER REFERENCES pr_reception_motifs(id) ON DELETE SET NULL,
  motif_fige               TEXT,
  commentaire              TEXT
);
CREATE INDEX IF NOT EXISTS idx_pr_reception_lines_rec ON purchase_reception_lines(reception_id);
CREATE INDEX IF NOT EXISTS idx_pr_reception_lines_line ON purchase_reception_lines(purchase_request_line_id);

-- 4) Statut de réception porté par la demande (dérivé, recalculé après chaque réception / clôture) :
--    'non_receptionnee' | 'partielle' | 'complete' | 'soldee'. Le booléen receptionnee existant
--    (migration 076) reste synchronisé (true dès 'complete' ou 'soldee') pour les KPI qui s'en servent.
ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS reception_statut TEXT NOT NULL DEFAULT 'non_receptionnee'
  CHECK (reception_statut IN ('non_receptionnee', 'partielle', 'complete', 'soldee'));
ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS reception_soldee_at TIMESTAMPTZ;
ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS reception_soldee_by INTEGER REFERENCES users(id);
ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS reception_solde_motif TEXT;
