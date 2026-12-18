-- Rapport hebdomadaire BU : certaines BU travaillent le dimanche. On ajoute l'option
-- « semaine lundi → dimanche » (7 jours) par rapport. Par défaut : lundi → samedi (6 jours).
ALTER TABLE weekly_reports ADD COLUMN IF NOT EXISTS inclut_dimanche BOOLEAN NOT NULL DEFAULT false;
