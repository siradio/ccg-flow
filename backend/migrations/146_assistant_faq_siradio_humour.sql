-- Assistant « CCG Flow » — donne un ton un peu plus léger aux réponses sur le concepteur de
-- l'application (les fiches ont été créées en migration 145). On met à jour UNIQUEMENT le texte de
-- la réponse (les mots-clés de recherche restent inchangés). Idempotent : un simple UPDATE ciblé par
-- question, rejouable sans effet de bord même en prod.
UPDATE assistant_faq
   SET reponse = 'Siradio Diallo, le développeur principal de CCG Flow — autrement dit la personne qui parle couramment le humain ET le PostgreSQL. C''est lui qui a imaginé l''application pour le groupe CCG et qui la fait grandir (oui, moi y compris 🤖). Pour le saluer : https://www.linkedin.com/in/ss-diallo/',
       updated_at = now()
 WHERE question = 'Qui est Siradio ?';

UPDATE assistant_faq
   SET reponse = 'CCG Flow est né des mains (et de quelques cafés ☕) de Siradio Diallo, son développeur principal pour le groupe CCG. Une idée de fonctionnalité, un bug à dénoncer ou juste envie de dire bonjour ? C''est par ici : https://www.linkedin.com/in/ss-diallo/',
       updated_at = now()
 WHERE question = 'Qui a conçu et développé CCG Flow ?';
