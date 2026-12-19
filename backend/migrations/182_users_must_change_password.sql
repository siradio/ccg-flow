-- Obliger un utilisateur à changer son mot de passe à la prochaine connexion.
-- Posé par un administrateur (individuellement ou en masse). Tant que le drapeau est vrai, la
-- connexion reste possible mais l'application impose un écran de changement de mot de passe avant
-- tout accès ; le changement effectif remet le drapeau à faux.
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT false;
