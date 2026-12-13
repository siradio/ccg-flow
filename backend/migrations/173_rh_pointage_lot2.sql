-- Module RH — Pointage / Heures (Lot 2 : calcul des heures retenues + corrections).

-- 1) Paramètres de calcul des « heures retenues » (valeur de paie). Un seul jeu global.
CREATE TABLE IF NOT EXISTS rh_pointage_params (
  id                    INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  pause_min             INTEGER NOT NULL DEFAULT 60,   -- pause déduite du temps de présence
  duree_poste_min       INTEGER NOT NULL DEFAULT 480,  -- plafond quotidien (0 = pas de plafond)
  tolerance_retard_min  INTEGER NOT NULL DEFAULT 0,    -- marge avant de compter un retard
  arrondi_min           INTEGER NOT NULL DEFAULT 0,    -- arrondi au plus proche (0 = pas d'arrondi)
  updated_by            INTEGER REFERENCES users(id),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO rh_pointage_params (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 2) Traçabilité de la correction d'un pointage incomplet par le RH.
ALTER TABLE rh_pointages ADD COLUMN IF NOT EXISTS corrige_par INTEGER REFERENCES users(id);
ALTER TABLE rh_pointages ADD COLUMN IF NOT EXISTS corrige_at  TIMESTAMPTZ;
