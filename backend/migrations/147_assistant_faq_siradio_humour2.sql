-- Assistant « CCG Flow » — ajuste la blague de la fiche « Qui est Siradio ? » : il parle un
-- langage à peine compréhensible pour les humains (le code). UPDATE ciblé par question, idempotent.
UPDATE assistant_faq
   SET reponse = 'Siradio Diallo, le développeur principal de CCG Flow — autrement dit quelqu''un qui parle couramment un langage à peine compréhensible pour le commun des mortels (du code, beaucoup de code). C''est lui qui a imaginé l''application pour le groupe CCG et qui la fait grandir (oui, moi y compris 🤖). Pour le saluer : https://www.linkedin.com/in/ss-diallo/',
       updated_at = now()
 WHERE question = 'Qui est Siradio ?';
