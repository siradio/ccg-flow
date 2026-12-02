-- Module QHSE — conclusion du bulletin d'analyse (retour métier : bloc de conclusion en bas du
-- certificat). Texte libre ; à la validation, une conclusion par défaut est calculée depuis la
-- conformité globale si le laboratoire n'en a pas saisi. Additive, sans valeur imposée.
ALTER TABLE qhse_analyses ADD COLUMN IF NOT EXISTS conclusion TEXT;
