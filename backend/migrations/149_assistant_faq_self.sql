-- Assistant « CCG Flow » — ajoute la présentation (humoristique) de l'assistant lui-même, pour
-- répondre aux « qui es-tu ? » / « c'est quoi cet assistant ? ». Additive & idempotente : chaque
-- fiche n'est insérée que si sa question n'existe pas déjà (anti-jointure sur la question).
INSERT INTO assistant_faq (question, reponse, mots_cles, module_key, lien, ordre)
SELECT v.question, v.reponse, v.mots_cles, v.module_key, v.lien, v.ordre
FROM (VALUES
  ('Qui es-tu ?',
   'Moi ? Je suis votre assistant CCG Flow : un compagnon 100 % maison, sans intelligence artificielle ni baguette magique — juste beaucoup de règles bien rangées et une solide connaissance de l''application. Je ne dors jamais, je ne prends pas de café ☕ (contrairement à mon créateur) et je ne connais qu''un seul sujet… mais je le maîtrise par cœur : CCG Flow. Une question sur l''appli ? Je suis tout(e) à vous 🤖.',
   'assistant compagnon robot bot chatbot flo qui es tu toi te presenter presentation aide aidant intelligence artificielle ia ccg flow',
   NULL, NULL, 304),
  ('Qui est l''assistant CCG Flow ?',
   'Votre assistant CCG Flow est un guide intégré à l''application, 100 % à base de règles (aucune IA, promis). Sa mission : vous orienter dans les modules et répondre à vos questions sur CCG Flow — ni plus, ni moins. En dehors de l''appli, il est aussi perdu qu''un bon de commande sans fournisseur 😄.',
   'assistant ccg flow qui est compagnon guide outil aide robot bot flo presentation role mission',
   NULL, NULL, 305)
) AS v(question, reponse, mots_cles, module_key, lien, ordre)
WHERE NOT EXISTS (
  SELECT 1 FROM assistant_faq f WHERE f.question = v.question
);
