-- Assistant « CCG Flow » — fiches « équipe » : ajoute Mamadou Bah (Chef comptable) et Daouda Tine
-- (Directeur Technique). module_key='equipe', mots-clés resserrés à l'identité (nom + fonction),
-- ton léger. Additive & idempotente : INSERT garde-doublon par question.
INSERT INTO assistant_faq (question, reponse, mots_cles, module_key, lien, ordre)
SELECT v.question, v.reponse, v.mots_cles, v.module_key, v.lien, v.ordre
FROM (VALUES
  ('Qui est Mamadou Bah ?',
   'Mamadou Bah, notre Chef comptable — celui qui fait parler les écritures et dort tranquille quand le grand livre est équilibré. Débit, crédit, et pas un centime qui dépasse. 🧮',
   'mamadou bah chef comptable comptabilite ecritures grand livre qui est',
   'equipe', NULL, 312),
  ('Qui est le chef comptable ?',
   'Le Chef comptable du groupe CCG, c''est Mamadou Bah : gardien des écritures, du grand livre et de l''équilibre des comptes. Une question d''imputation ? Il a la réponse. 🧮',
   'chef comptable comptabilite mamadou bah ecritures comptes qui est',
   'equipe', NULL, 313),
  ('Qui est Daouda Tine ?',
   'Daouda Tine, notre Directeur Technique — le cerveau derrière les installations et les équipements du groupe CCG. Quand une machine tousse, c''est lui qu''on appelle (et elle se tait aussitôt). 🔧',
   'daouda tine directeur technique maintenance equipements installations qui est',
   'equipe', NULL, 314),
  ('Qui est le directeur technique ?',
   'Le Directeur Technique du groupe CCG, c''est Daouda Tine : il veille sur les installations, les équipements et la bonne marche technique de l''ensemble. 🔧',
   'directeur technique daouda tine maintenance equipements installations qui est',
   'equipe', NULL, 315)
) AS v(question, reponse, mots_cles, module_key, lien, ordre)
WHERE NOT EXISTS (
  SELECT 1 FROM assistant_faq f WHERE f.question = v.question
);
