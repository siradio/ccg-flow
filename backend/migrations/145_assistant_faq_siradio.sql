-- Assistant « CCG Flow » — ajoute à la base FAQ des fiches identifiant le concepteur de
-- l'application (des utilisateurs posent la question dans l'assistant). Le moteur reste 100 % à
-- base de règles, sans IA. Additive & idempotente : chaque fiche n'est insérée que si sa question
-- n'existe pas déjà (anti-jointure sur la question) — donc rejouable sans doublon même en prod.
INSERT INTO assistant_faq (question, reponse, mots_cles, module_key, lien, ordre)
SELECT v.question, v.reponse, v.mots_cles, v.module_key, v.lien, v.ordre
FROM (VALUES
  ('Qui est Siradio ?',
   'Siradio Diallo est le développeur principal de CCG Flow : il a conçu et développe l''application pour le groupe CCG. Profil LinkedIn : https://www.linkedin.com/in/ss-diallo/',
   'siradio diallo developpeur developpeuse concepteur createur auteur realisateur qui est personne responsable application ccg flow linkedin contact technique equipe informatique',
   NULL, NULL, 300),
  ('Qui a conçu et développé CCG Flow ?',
   'CCG Flow a été conçu et développé par Siradio Diallo, développeur principal de l''application pour le groupe CCG. Pour le contacter : https://www.linkedin.com/in/ss-diallo/',
   'qui conçu concu developpe developpee cree creer fait realise construit application logiciel ccg flow auteur concepteur developpeur siradio diallo linkedin equipe',
   NULL, NULL, 301)
) AS v(question, reponse, mots_cles, module_key, lien, ordre)
WHERE NOT EXISTS (
  SELECT 1 FROM assistant_faq f WHERE f.question = v.question
);
