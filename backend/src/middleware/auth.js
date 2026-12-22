const jwt = require('jsonwebtoken');
const env = require('../config/env');
const usersService = require('../modules/users/users.service');

// Le token ne sert qu'à authentifier l'identité (id) ; les droits (rôles, sous-modules, BU) sont
// relus en base à chaque requête, pour qu'un octroi/retrait d'accès par un super_admin prenne
// effet immédiatement, sans attendre que l'utilisateur concerné se reconnecte.
async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentification requise.' });
  try {
    const payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });

    // Jeton d'impersonation (« Se connecter en tant que ») : il porte l'identité de la CIBLE (payload.id)
    // et un bloc `imp` identifiant l'administrateur et la session d'origine. On vérifie que
    // l'administrateur est toujours un super_admin actif et que sa propre session est encore la plus
    // récente (la vie de l'impersonation est adossée à la session de l'admin) ; on NE vérifie PAS la
    // session de la cible, pour ne pas perturber ni dépendre de sa connexion réelle sur son appareil.
    if (payload.imp && payload.imp.by) {
      const admin = await usersService.loadUserWithRoles(payload.imp.by);
      if (!admin || !admin.actif) {
        return res.status(401).json({ error: 'Compte administrateur introuvable ou désactivé.' });
      }
      if (admin.session_id && payload.imp.sid !== admin.session_id) {
        return res.status(401).json({ error: 'Votre session a été reprise sur un autre appareil. Vous avez été déconnecté.', code: 'session_replaced' });
      }
      const adminIsSuper = admin.roles.some(r => r.role_code === 'super_admin');
      if (!adminIsSuper) {
        return res.status(403).json({ error: 'Impersonation réservée aux super administrateurs.' });
      }
      const target = await usersService.loadUserWithRoles(payload.id);
      if (!target || !target.actif) {
        return res.status(401).json({ error: 'Compte cible introuvable ou désactivé.' });
      }
      // Garde-fou : on n'impersonne jamais un autre super_admin (décision de conception).
      if (target.id !== admin.id && target.roles.some(r => r.role_code === 'super_admin')) {
        return res.status(403).json({ error: 'Impossible de se connecter en tant qu\'un autre super administrateur.' });
      }
      req.user = {
        id: target.id, nom: target.nom, prenom: target.prenom, email: target.email,
        employee_id: target.employee_id,
        roles: target.roles.map(r => ({ entity_id: r.entity_id, entity_code: r.entity_code, role_code: r.role_code })),
        subModules: target.subModules,
        businessUnits: target.businessUnits,
      };
      req.impersonator = { id: admin.id, nom: admin.nom, prenom: admin.prenom, email: admin.email };
      return next();
    }

    const full = await usersService.loadUserWithRoles(payload.id);
    if (!full || !full.actif) {
      return res.status(401).json({ error: 'Compte introuvable ou désactivé.' });
    }
    // Session unique (« dernière connexion gagne ») : si une session_id est enregistrée pour ce
    // compte et que le jeton en porte une différente (ou aucune), c'est qu'une connexion plus
    // récente l'a invalidé sur un autre appareil. On refuse avec un code exploité côté client.
    if (full.session_id && payload.sid !== full.session_id) {
      return res.status(401).json({ error: 'Votre compte a été utilisé sur un autre appareil. Vous avez été déconnecté.', code: 'session_replaced' });
    }
    req.user = {
      id: full.id,
      nom: full.nom,
      prenom: full.prenom,
      email: full.email,
      employee_id: full.employee_id, // lien vers la fiche employé (module RH) — peut être null
      roles: full.roles.map(r => ({ entity_id: r.entity_id, entity_code: r.entity_code, role_code: r.role_code })),
      subModules: full.subModules,
      businessUnits: full.businessUnits,
    };
    next();
  } catch (e) {
    if (e.name === 'JsonWebTokenError' || e.name === 'TokenExpiredError') {
      return res.status(401).json({ error: 'Session invalide ou expirée.' });
    }
    next(e);
  }
}

module.exports = { requireAuth, JWT_SECRET: env.jwtSecret };
