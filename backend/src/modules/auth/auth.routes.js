const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const { requireAuth } = require('../../middleware/auth');
const { loginLimiter } = require('../../middleware/rateLimiters');
const usersService = require('../users/users.service');

const router = express.Router();

// Hash factice : on compare TOUJOURS le mot de passe à un hash bcrypt, même quand l'email est
// inconnu, pour que le temps de réponse ne révèle pas l'existence d'un compte (anti-énumération).
const DUMMY_HASH = bcrypt.hashSync('invalid-password-placeholder', 10);

router.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'Email et mot de passe requis.' });
    }
    const user = await usersService.findByEmail(email);
    const passwordOk = bcrypt.compareSync(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !user.actif || !passwordOk) {
      return res.status(401).json({ error: 'Identifiants incorrects ou compte désactivé.' });
    }
    // Un compte issu d'une demande d'accès non encore traitée ne peut pas se connecter.
    if (user.access_status === 'pending') {
      return res.status(403).json({ error: "Votre demande d'accès est en attente de validation par un administrateur." });
    }
    if (user.access_status === 'rejected') {
      return res.status(403).json({ error: "Votre demande d'accès a été refusée. Contactez un administrateur." });
    }
    // Session unique (« dernière connexion gagne ») : on génère une nouvelle session_id, on la
    // stocke, et on l'embarque dans le JWT. Toute session précédente (autre session_id) devient
    // invalide → l'ancien appareil est déconnecté à sa prochaine requête (middleware/auth.js).
    const sid = crypto.randomUUID();
    await usersService.setSessionId(user.id, sid);
    const full = await usersService.loadUserWithRoles(user.id);
    // Journalise la connexion pour les statistiques d'utilisation. Best-effort : une panne du
    // journal ne doit jamais empêcher un utilisateur de se connecter.
    usersService.recordLogin(full.id).catch(() => {});
    // Le token ne porte que l'identité + la session : rôles/modules/BU sont relus en base à chaque
    // requête (voir middleware/auth.js), pour qu'un changement de droits prenne effet immédiatement.
    const token = jwt.sign({ id: full.id, sid }, env.jwtSecret, { expiresIn: '8h' });
    res.json({ token, user: full });
  } catch (e) { next(e); }
});

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const full = await usersService.loadUserWithRoles(req.user.id);
    if (!full) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    // En session d'impersonation, on signale le contexte au client (bandeau « Revenir à mon compte »)
    // et on neutralise l'obligation de changer de mot de passe (elle concerne le vrai titulaire, pas
    // l'administrateur qui l'observe).
    if (req.impersonator) {
      full.impersonated = true;
      full.impersonator = req.impersonator;
      full.must_change_password = false;
    }
    res.json(full);
  } catch (e) { next(e); }
});

// « Se connecter en tant que » (impersonation) : un super_admin, déjà authentifié avec son propre
// compte, obtient un jeton qui l'identifie comme un autre utilisateur (accès complet) sans connaître
// ni contourner son mot de passe, et sans toucher à la session réelle de la cible. Le jeton est
// adossé à la session de l'admin (imp.sid = session_id de l'admin) : il expire dès que l'admin se
// reconnecte ailleurs. Interdit sur un autre super_admin. Journalisé.
router.post('/impersonate/:userId', requireAuth, async (req, res, next) => {
  try {
    if (req.impersonator) {
      return res.status(409).json({ error: 'Vous êtes déjà en session « en tant que ». Revenez à votre compte avant d\'en démarrer une autre.' });
    }
    const isSuper = req.user.roles.some(r => r.role_code === 'super_admin');
    if (!isSuper) return res.status(403).json({ error: 'Action réservée aux super administrateurs.' });

    const targetId = Number(req.params.userId);
    if (!Number.isFinite(targetId)) return res.status(400).json({ error: 'Utilisateur invalide.' });
    if (targetId === req.user.id) return res.status(400).json({ error: 'Vous êtes déjà connecté avec ce compte.' });

    const target = await usersService.loadUserWithRoles(targetId);
    if (!target) return res.status(404).json({ error: 'Utilisateur introuvable.' });
    if (!target.actif) return res.status(400).json({ error: 'Ce compte est désactivé.' });
    if (target.access_status && target.access_status !== 'active') {
      return res.status(400).json({ error: "Ce compte n'est pas encore actif (demande d'accès en attente ou refusée)." });
    }
    if (target.roles.some(r => r.role_code === 'super_admin')) {
      return res.status(403).json({ error: 'Impossible de se connecter en tant qu\'un autre super administrateur.' });
    }

    // On adosse l'impersonation à la session courante de l'admin.
    const admin = await usersService.loadUserWithRoles(req.user.id);
    const adminSid = admin ? admin.session_id : null;

    const token = jwt.sign({ id: target.id, imp: { by: req.user.id, sid: adminSid } }, env.jwtSecret, { expiresIn: '8h' });
    usersService.recordImpersonation(req.user.id, target.id, req.ip, req.headers['user-agent']).catch(() => {});

    const full = await usersService.loadUserWithRoles(target.id);
    full.impersonated = true;
    full.impersonator = { id: req.user.id, nom: req.user.nom, prenom: req.user.prenom, email: req.user.email };
    full.must_change_password = false;
    res.json({ token, user: full });
  } catch (e) { next(e); }
});

// Changement de mot de passe par l'utilisateur lui-même (écran « profil » ou changement imposé à la
// connexion). Vérifie le mot de passe actuel, pose le nouveau et lève l'obligation de changement.
router.post('/change-password', requireAuth, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Mot de passe actuel et nouveau mot de passe requis.' });
    }
    const full = await usersService.changeOwnPassword(req.user.id, { currentPassword, newPassword });
    res.json({ user: full });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

module.exports = router;
