-- Module Demandes d'achat — notion de PRIORITÉ + DATE DE BESOIN.
-- Besoin métier : le service achat est submergé ; il faut traiter les demandes les plus urgentes
-- d'abord. On introduit un niveau de priorité (déclaré par le demandeur, ajustable par les achats /
-- le contrôle de gestion, avec trace) et une date de besoin facultative (échéance souhaitée) qui
-- sert à repérer les demandes en retard. Additif et idempotent : aucun impact sur le workflow
-- existant, les demandes déjà en base prennent la priorité par défaut 'normale'.

-- Niveau de priorité EFFECTIF (celui qui sert au tri et à la file d'attente achats).
ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS priorite TEXT NOT NULL DEFAULT 'normale'
  CHECK (priorite IN ('basse', 'normale', 'haute', 'critique'));

-- Priorité PROPOSÉE par le demandeur à la création (trace conservée même après reclassement).
ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS priorite_demandee TEXT
  CHECK (priorite_demandee IN ('basse', 'normale', 'haute', 'critique'));

-- Traçabilité du reclassement par les achats / le contrôle de gestion (qui + quand). NULL = jamais ajustée.
ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS priorite_ajustee_par INTEGER REFERENCES users(id);
ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS priorite_ajustee_at TIMESTAMPTZ;

-- Date de besoin (échéance souhaitée de disponibilité) — facultative. Sert à repérer les retards.
ALTER TABLE purchase_requests ADD COLUMN IF NOT EXISTS date_besoin DATE;

-- Index pour le tri par priorité et le repérage des échéances.
CREATE INDEX IF NOT EXISTS idx_pr_priorite ON purchase_requests(priorite);
CREATE INDEX IF NOT EXISTS idx_pr_date_besoin ON purchase_requests(date_besoin);
