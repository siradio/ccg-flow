-- Module RH — Pointage / Heures travaillées (Lot 0 : fondations).
-- Importe l'export d'une pointeuse (badgeuse) et comptabilise les heures travaillées,
-- en lien avec le référentiel employé. Ce lot pose le rapprochement badge↔employé et le
-- stockage ; l'import, le calcul et la restitution arrivent aux lots suivants.

-- 1) Lien pointeuse ↔ employé : l'identifiant « Person ID » de la machine, posé une fois
--    par agent. Unique quand renseigné (un badge = un employé), NULL autorisé.
ALTER TABLE employees ADD COLUMN IF NOT EXISTS badge_pointeuse TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_employees_badge_pointeuse
  ON employees(badge_pointeuse) WHERE badge_pointeuse IS NOT NULL;

-- 2) Trace de chaque import (un fichier = une opération, ré-importable).
CREATE TABLE IF NOT EXISTS rh_pointage_imports (
  id              SERIAL PRIMARY KEY,
  fichier         TEXT,
  periode_debut   DATE,
  periode_fin     DATE,
  nb_lignes       INTEGER NOT NULL DEFAULT 0,
  nb_rapproches   INTEGER NOT NULL DEFAULT 0,
  nb_non_rapproches INTEGER NOT NULL DEFAULT 0,
  nb_incomplets   INTEGER NOT NULL DEFAULT 0,
  created_by      INTEGER REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3) Pointages : une ligne par agent et par jour. La clé naturelle vient de la machine
--    (badge + jour) → ré-importer la même période MET À JOUR au lieu de dupliquer.
--    employee_id est résolu via employees.badge_pointeuse (NULL tant que non rapproché).
CREATE TABLE IF NOT EXISTS rh_pointages (
  id                  SERIAL PRIMARY KEY,
  import_id           INTEGER REFERENCES rh_pointage_imports(id) ON DELETE SET NULL,
  badge_pointeuse     TEXT NOT NULL,          -- Person ID brut du fichier
  nom_pointeuse       TEXT,                   -- Name brut du fichier (aide au rapprochement)
  employee_id         INTEGER REFERENCES employees(id) ON DELETE SET NULL,
  date_jour           DATE NOT NULL,
  check_in            TIME,
  check_out           TIME,
  attended_min        INTEGER,                -- brut pointeuse (check-out − check-in)
  worked_min          INTEGER,                -- brut pointeuse (plafonné au poste)
  break_min           INTEGER,
  late_min            INTEGER,
  early_min           INTEGER,
  heures_retenues_min INTEGER,                -- valeur de paie (recalculée, ajustable) — lots suivants
  statut              TEXT NOT NULL DEFAULT 'ok'
                        CHECK (statut IN ('ok', 'incomplet', 'non_rapproche', 'corrige')),
  source_ligne        JSONB,                  -- ligne brute (audit)
  observation         TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_rh_pointages_badge_jour ON rh_pointages(badge_pointeuse, date_jour);
CREATE INDEX IF NOT EXISTS idx_rh_pointages_employee ON rh_pointages(employee_id);
CREATE INDEX IF NOT EXISTS idx_rh_pointages_date ON rh_pointages(date_jour);
CREATE INDEX IF NOT EXISTS idx_rh_pointages_statut ON rh_pointages(statut);
