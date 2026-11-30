-- Assistant « CCG Flow » — ajoute à la base FAQ la présentation de la DRH du groupe CCG
-- (Djenabou Diallo), sur le même ton léger que la fiche du développeur. Additive & idempotente :
-- chaque fiche n'est insérée que si sa question n'existe pas déjà (anti-jointure sur la question).
INSERT INTO assistant_faq (question, reponse, mots_cles, module_key, lien, ordre)
SELECT v.question, v.reponse, v.mots_cles, v.module_key, v.lien, v.ordre
FROM (VALUES
  ('Qui est Djenabou Diallo ?',
   'Djenabou Diallo, notre DRH (Directrice des Ressources Humaines) — celle qui connaît vos jours de congé avant même que vous y pensiez et qui transforme les casse-têtes administratifs en simples formalités. C''est elle qui veille sur les femmes et les hommes du groupe CCG, le capital le plus précieux de l''entreprise (et elle le défend plutôt bien 😊).',
   'djenabou diallo drh directrice ressources humaines rh personnel responsable chef service conge recrutement paie qui est',
   NULL, NULL, 302),
  ('Qui est la DRH ?',
   'La DRH du groupe CCG, c''est Djenabou Diallo : gardienne des congés, des contrats et de la bonne humeur du personnel. Un souci RH ? Elle a probablement déjà la réponse — et le formulaire qui va avec 📋.',
   'drh directrice ressources humaines rh djenabou diallo responsable personnel qui dirige service conge recrutement',
   NULL, NULL, 303)
) AS v(question, reponse, mots_cles, module_key, lien, ordre)
WHERE NOT EXISTS (
  SELECT 1 FROM assistant_faq f WHERE f.question = v.question
);
