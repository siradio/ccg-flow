// Module RH — Pointage / Heures (Lot 0 : rapprochement badge ↔ employé).
// Réservé au RH (rôle `rh`) et aux super_admin, comme les paramètres RH.
const express = require('express');
const { all, one, run } = require('../../../db');
const { requireAuth } = require('../../../middleware/auth');
const { isSuperAdmin } = require('../../../middleware/permissions');
const { httpError } = require('../../../utils/httpError');

const router = express.Router();
router.use(requireAuth);

function canManagePointage(user) {
  return isSuperAdmin(user) || (user.roles || []).some(r => r.role_code === 'rh');
}
function guard(req, res, next) {
  if (!canManagePointage(req.user)) return res.status(403).json({ error: 'Accès réservé au RH.' });
  next();
}

// Liste des employés avec leur badge pointeuse, pour l'écran de rapprochement.
// Inclut les badges déjà vus dans les imports mais non encore rattachés (aide à la saisie).
router.get('/employes', guard, async (req, res, next) => {
  try {
    const employes = await all(
      `SELECT e.id, e.matricule, e.nom, e.prenom, e.departement, e.statut, e.badge_pointeuse,
              ent.nom AS entite
         FROM employees e
         LEFT JOIN entities ent ON ent.id = e.entity_id
        WHERE e.statut <> 'sorti'
        ORDER BY e.nom, e.prenom`
    );
    // Badges présents dans les pointages mais rattachés à aucun employé.
    const orphelins = await all(
      `SELECT p.badge_pointeuse, MAX(p.nom_pointeuse) AS nom, COUNT(*) AS nb
         FROM rh_pointages p
        WHERE p.employee_id IS NULL
        GROUP BY p.badge_pointeuse
        ORDER BY p.badge_pointeuse`
    );
    res.json({ employes, orphelins });
  } catch (e) { next(e); }
});

// Rattache (ou détache) un badge à un employé. Badge unique : un badge = un employé.
// Rattacher met aussi à jour les pointages déjà importés pour ce badge.
router.put('/employes/:id/badge', guard, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw httpError(400, 'Employé invalide.');
    let badge = (req.body?.badge_pointeuse ?? '').toString().trim();
    if (badge === '') badge = null;

    const emp = await one('SELECT id FROM employees WHERE id = $1', [id]);
    if (!emp) throw httpError(404, 'Employé introuvable.');

    if (badge) {
      const pris = await one(
        'SELECT id, nom, prenom FROM employees WHERE badge_pointeuse = $1 AND id <> $2',
        [badge, id]
      );
      if (pris) throw httpError(409, `Badge déjà attribué à ${pris.prenom || ''} ${pris.nom || ''}`.trim());
    }

    await run('UPDATE employees SET badge_pointeuse = $1 WHERE id = $2', [badge, id]);

    // Synchronise les pointages existants : rattache au nouvel employé, détache l'ancien lien.
    if (badge) {
      await run(
        `UPDATE rh_pointages
            SET employee_id = $1,
                statut = CASE WHEN statut = 'non_rapproche' THEN 'ok' ELSE statut END,
                updated_at = now()
          WHERE badge_pointeuse = $2`,
        [id, badge]
      );
    } else {
      await run(
        `UPDATE rh_pointages
            SET employee_id = NULL, statut = 'non_rapproche', updated_at = now()
          WHERE employee_id = $1`,
        [id]
      );
    }

    const updated = await one(
      'SELECT id, matricule, nom, prenom, badge_pointeuse FROM employees WHERE id = $1',
      [id]
    );
    res.json(updated);
  } catch (e) { next(e); }
});

module.exports = router;
