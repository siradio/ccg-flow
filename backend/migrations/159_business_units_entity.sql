-- Rattache chaque Business Unit à une ENTITÉ (société : CCG, SOGUIPAL, PBIC). Jusqu'ici BU et entité
-- étaient deux dimensions indépendantes ; on introduit un rattachement 1→1 (une BU = une entité) qui
-- sert : (1) à filtrer en cascade le tableau de bord QHSE (choisir une entité ne montre que ses BU),
-- (2) à calculer les indicateurs de sinistralité TF/TG par entité (heures travaillées = Σ des heures
-- des BU de l'entité). Additive & idempotente.
--
-- État actuel : seule l'entité SOGUIPAL exploite des Business Units (CCG et PBIC n'en ont pas) → on
-- rattache toutes les BU existantes à SOGUIPAL. Les futures BU d'une autre entité se règlent dans le
-- référentiel Business Unit.
ALTER TABLE business_units ADD COLUMN IF NOT EXISTS entity_id INTEGER REFERENCES entities(id) ON DELETE SET NULL;

UPDATE business_units
   SET entity_id = (SELECT id FROM entities WHERE code = 'SOGUIPAL')
 WHERE entity_id IS NULL;

CREATE INDEX IF NOT EXISTS idx_business_units_entity ON business_units(entity_id);
