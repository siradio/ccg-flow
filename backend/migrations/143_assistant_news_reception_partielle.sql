-- Assistant « CCG Flow » — annonce la réception partielle des bons de commande & le suivi des charges
-- (module Achats). Épinglée en tête des nouveautés, visible par tout utilisateur connecté. À la
-- connexion, la pastille de non-lu du widget signale l'annonce.
-- Migration additive & idempotente : insérée une seule fois (garde sur le titre), même si la table
-- assistant_news contient déjà des annonces (contrairement au seed de 121 qui n'amorce que si vide).
INSERT INTO assistant_news (titre, contenu, type, module_key, lien, epingle)
SELECT 'Nouveau : réception partielle & suivi des charges (Achats)',
       'Les bons de commande peuvent désormais être réceptionnés partiellement : enregistrez les quantités réellement reçues ligne par ligne (avec motif), sans modifier le bon de commande. L''application calcule automatiquement le montant à facturer et l''écart. Une réception incomplète peut être soldée pour figer le montant. Les responsables achats disposent en plus d''un écran « Suivi des charges » (engagements en cours vs charges réceptionnées, export Excel et impression PDF). Ouvrez le menu Achats pour en profiter.',
       'nouveau', 'achats', '/purchase-requests', true
WHERE NOT EXISTS (
  SELECT 1 FROM assistant_news
  WHERE titre = 'Nouveau : réception partielle & suivi des charges (Achats)'
);
