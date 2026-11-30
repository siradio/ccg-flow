-- Assistant « CCG Flow » — fiches « équipe » (présentations de personnes & de l'assistant).
--   1) On range toutes les fiches de présentation existantes dans la catégorie module_key='equipe'
--      et on resserre leurs mots-clés à l'IDENTITÉ (nom + fonction), en retirant les mots métier
--      génériques (congé, RH, finances…) qui faisaient remonter une présentation en appoint sur une
--      question de module. Le moteur n'affiche désormais une fiche 'equipe' que si c'est la
--      meilleure réponse (voir assistant.service.js).
--   2) On ajoute de nouveaux membres de la direction.
-- Idempotent : UPDATE ciblés par question + INSERT garde-doublon par question.

-- 1) Catégorisation + resserrage des mots-clés des fiches existantes ----------------------------
UPDATE assistant_faq SET module_key = 'equipe',
       mots_cles = 'siradio diallo developpeur concepteur createur auteur qui est'
 WHERE question = 'Qui est Siradio ?';

UPDATE assistant_faq SET module_key = 'equipe',
       mots_cles = 'qui concu developpe developpee cree creer fait realise construit auteur concepteur developpeur siradio diallo'
 WHERE question = 'Qui a conçu et développé CCG Flow ?';

UPDATE assistant_faq SET module_key = 'equipe',
       mots_cles = 'djenabou diallo drh directrice ressources humaines qui est'
 WHERE question = 'Qui est Djenabou Diallo ?';

UPDATE assistant_faq SET module_key = 'equipe',
       mots_cles = 'drh directrice ressources humaines djenabou diallo qui dirige'
 WHERE question = 'Qui est la DRH ?';

UPDATE assistant_faq SET module_key = 'equipe',
       mots_cles = 'assistant compagnon robot bot chatbot flo qui es tu toi presenter presentation'
 WHERE question = 'Qui es-tu ?';

UPDATE assistant_faq SET module_key = 'equipe',
       mots_cles = 'assistant compagnon robot bot chatbot flo qui est presentation role mission'
 WHERE question = 'Qui est l''assistant CCG Flow ?';

-- 2) Nouveaux membres de la direction ------------------------------------------------------------
INSERT INTO assistant_faq (question, reponse, mots_cles, module_key, lien, ordre)
SELECT v.question, v.reponse, v.mots_cles, v.module_key, v.lien, v.ordre
FROM (VALUES
  ('Qui est Boubacar Baldé ?',
   'Boubacar Baldé, notre DAF (Directeur Administratif et Financier) — le gardien des finances du groupe CCG. S''il existe un franc qui traîne quelque part, il sait exactement où il est… et où il devrait être. Rigueur, chiffres et équilibre : son terrain de jeu. 💰',
   'boubacar balde daf directeur administratif financier finances qui est',
   'equipe', NULL, 306),
  ('Qui est le DAF ?',
   'Le DAF (Directeur Administratif et Financier) du groupe CCG, c''est Boubacar Baldé : celui qui veille sur les comptes, les budgets et chaque franc dépensé. Une question de chiffres ? Il a déjà la réponse (et le tableau qui va avec). 💰',
   'daf directeur administratif financier boubacar balde finances comptes budget qui est',
   'equipe', NULL, 307),
  ('Qui est Iliassou Baldé ?',
   'Iliassou Baldé, notre Directrice du suivi des indicateurs de performance — celle qui transforme les chiffres en indicateurs et les indicateurs en décisions. Si ça se mesure, elle le suit ; si ça dérape, elle le repère avant tout le monde. 📊',
   'iliassou balde directrice suivi indicateurs performance kpi pilotage qui est',
   'equipe', NULL, 308),
  ('Qui suit les indicateurs de performance ?',
   'Le suivi des indicateurs de performance du groupe CCG est piloté par Iliassou Baldé, notre Directrice du suivi des indicateurs de performance. Objectifs, mesures et tendances : rien ne lui échappe. 📊',
   'indicateurs performance suivi kpi pilotage iliassou balde directrice qui',
   'equipe', NULL, 309),
  ('Qui est Moustapha Diop ?',
   'Moustapha Diop, notre DGA (Directeur Général Adjoint) — le bras droit de la direction, toujours là où les décisions se prennent. Vision d''ensemble le matin, détails qui comptent l''après-midi. 🧭',
   'moustapha diop dga directeur general adjoint direction qui est',
   'equipe', NULL, 310),
  ('Qui est le DGA ?',
   'Le DGA (Directeur Général Adjoint) du groupe CCG, c''est Moustapha Diop : il seconde la direction générale et garde le cap sur les grandes orientations. 🧭',
   'dga directeur general adjoint moustapha diop direction qui est',
   'equipe', NULL, 311)
) AS v(question, reponse, mots_cles, module_key, lien, ordre)
WHERE NOT EXISTS (
  SELECT 1 FROM assistant_faq f WHERE f.question = v.question
);
