-- Module QHSE — « Nature du résultat » (result_flag) : nouvelles valeurs métier (qualitatif,
-- quantitatif, semi-quantitatif) en plus des natures existantes conservées pour la microbiologie
-- (non détecté / < LD / < LQ). L'ancien « numerique » devient « quantitatif » (même sémantique :
-- comparaison numérique aux seuils). On garde « numerique » dans la contrainte par sécurité
-- (aucun chemin de code ne l'insère plus, mais on ne casse rien). Additive / idempotente.
ALTER TABLE qhse_results DROP CONSTRAINT IF EXISTS qhse_results_result_flag_check;
UPDATE qhse_results SET result_flag = 'quantitatif' WHERE result_flag = 'numerique';
ALTER TABLE qhse_results ALTER COLUMN result_flag SET DEFAULT 'quantitatif';
ALTER TABLE qhse_results ADD CONSTRAINT qhse_results_result_flag_check
  CHECK (result_flag IN (
    'qualitatif', 'quantitatif', 'semi_quantitatif',
    'non_detecte', 'inf_ld', 'inf_lq', 'invalide', 'en_attente',
    'numerique'
  ));
