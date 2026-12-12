// Module RH — Pointage / Heures (Lot 0 : rapprochement badge ↔ employé).
// Réservé au RH (rôle `rh`) et aux super_admin, comme les paramètres RH.
const express = require('express');
const multer = require('multer');
const { all, one, run, withTransaction } = require('../../../db');
const { requireAuth } = require('../../../middleware/auth');
const { isSuperAdmin } = require('../../../middleware/permissions');
const { httpError } = require('../../../utils/httpError');
const { parse } = require('./rh.pointage.parse');

const router = express.Router();
router.use(requireAuth);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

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

// ── Import des pointages ──────────────────────────────────────────────────────

// Lit le fichier et renvoie un aperçu enrichi SANS rien enregistrer : rapproche chaque
// badge à un employé, calcule le statut et les compteurs, remonte les badges inconnus.
async function buildApercu(records, meta) {
  // Carte badge → employé (via employees.badge_pointeuse).
  const emps = await all(
    `SELECT id, matricule, nom, prenom, badge_pointeuse
       FROM employees WHERE badge_pointeuse IS NOT NULL`
  );
  const byBadge = new Map(emps.map(e => [String(e.badge_pointeuse), e]));

  let rapproches = 0, nonRapproches = 0, incomplets = 0;
  const lignes = records.map(r => {
    const emp = byBadge.get(String(r.badge_pointeuse)) || null;
    let statut = 'ok';
    if (!emp) { statut = 'non_rapproche'; nonRapproches++; }
    else if (r.statut === 'incomplet') { statut = 'incomplet'; incomplets++; rapproches++; }
    else { rapproches++; }
    return { ...r, statut, employee: emp };
  });

  // Badges du fichier qui ne correspondent à aucun employé.
  const inconnus = [];
  const seen = new Set();
  for (const b of meta.badges) {
    if (!byBadge.has(String(b.badge)) && !seen.has(b.badge)) {
      seen.add(b.badge);
      inconnus.push(b);
    }
  }

  return {
    meta: { ...meta, nb_rapproches: rapproches, nb_non_rapproches: nonRapproches, nb_incomplets: incomplets },
    inconnus,
    lignes,
  };
}

// Aperçu : upload du fichier → nettoyage + rapprochement, rien n'est enregistré.
router.post('/imports/preview', guard, upload.single('fichier'), async (req, res, next) => {
  try {
    if (!req.file) throw httpError(400, 'Fichier manquant.');
    const { records, meta, errors } = parse(req.file.buffer.toString('utf8'));
    if (errors.length) throw httpError(400, errors[0]);
    if (!records.length) throw httpError(400, 'Aucun pointage exploitable dans le fichier.');
    const apercu = await buildApercu(records, meta);
    res.json({ fichier: req.file.originalname, ...apercu });
  } catch (e) { next(e); }
});

// Validation : enregistre les pointages (ré-import idempotent sur badge+jour).
// Ne réécrit PAS un pointage déjà corrigé par le RH (statut 'corrige').
router.post('/imports/commit', guard, upload.single('fichier'), async (req, res, next) => {
  try {
    if (!req.file) throw httpError(400, 'Fichier manquant.');
    const { records, meta, errors } = parse(req.file.buffer.toString('utf8'));
    if (errors.length) throw httpError(400, errors[0]);
    if (!records.length) throw httpError(400, 'Aucun pointage exploitable dans le fichier.');
    const apercu = await buildApercu(records, meta);

    const result = await withTransaction(async (tx) => {
      const imp = await tx.one(
        `INSERT INTO rh_pointage_imports
           (fichier, periode_debut, periode_fin, nb_lignes, nb_rapproches, nb_non_rapproches, nb_incomplets, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [req.file.originalname, meta.periode_debut, meta.periode_fin, apercu.meta.nb_lignes,
         apercu.meta.nb_rapproches, apercu.meta.nb_non_rapproches, apercu.meta.nb_incomplets, req.user.id]
      );
      let inserts = 0;
      for (const l of apercu.lignes) {
        const src = JSON.stringify({ raw: l.source_ligne });
        await tx.run(
          `INSERT INTO rh_pointages
             (import_id, badge_pointeuse, nom_pointeuse, employee_id, date_jour, check_in, check_out,
              attended_min, worked_min, break_min, late_min, early_min, statut, source_ligne)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb)
           ON CONFLICT (badge_pointeuse, date_jour) DO UPDATE SET
             import_id = EXCLUDED.import_id,
             nom_pointeuse = EXCLUDED.nom_pointeuse,
             employee_id = EXCLUDED.employee_id,
             check_in = EXCLUDED.check_in,
             check_out = EXCLUDED.check_out,
             attended_min = EXCLUDED.attended_min,
             worked_min = EXCLUDED.worked_min,
             break_min = EXCLUDED.break_min,
             late_min = EXCLUDED.late_min,
             early_min = EXCLUDED.early_min,
             statut = CASE WHEN rh_pointages.statut = 'corrige' THEN 'corrige' ELSE EXCLUDED.statut END,
             source_ligne = EXCLUDED.source_ligne,
             updated_at = now()
           WHERE rh_pointages.statut <> 'corrige'
              OR rh_pointages.check_out IS NULL`,
          [imp.id, l.badge_pointeuse, l.nom_pointeuse, l.employee ? l.employee.id : null, l.date_jour,
           l.check_in, l.check_out, l.attended_min, l.worked_min, l.break_min, l.late_min, l.early_min,
           l.statut, src]
        );
        inserts++;
      }
      return { import_id: imp.id, enregistres: inserts };
    });

    res.json({ ...result, meta: apercu.meta });
  } catch (e) { next(e); }
});

// Historique des imports.
router.get('/imports', guard, async (req, res, next) => {
  try {
    const rows = await all(
      `SELECT i.*, u.nom AS auteur_nom
         FROM rh_pointage_imports i
         LEFT JOIN users u ON u.id = i.created_by
        ORDER BY i.created_at DESC
        LIMIT 100`
    );
    res.json(rows);
  } catch (e) { next(e); }
});

// Consultation des pointages (filtres : période, employé, statut).
router.get('/', guard, async (req, res, next) => {
  try {
    const cond = [];
    const params = [];
    const { date_from, date_to, employee_id, statut } = req.query;
    if (date_from) { params.push(date_from); cond.push(`p.date_jour >= $${params.length}`); }
    if (date_to) { params.push(date_to); cond.push(`p.date_jour <= $${params.length}`); }
    if (employee_id) { params.push(Number(employee_id)); cond.push(`p.employee_id = $${params.length}`); }
    if (statut) { params.push(statut); cond.push(`p.statut = $${params.length}`); }
    const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
    const rows = await all(
      `SELECT p.id, p.badge_pointeuse, p.nom_pointeuse, p.employee_id, p.date_jour,
              p.check_in, p.check_out, p.worked_min, p.attended_min, p.break_min,
              p.heures_retenues_min, p.statut, p.observation,
              e.matricule, e.nom, e.prenom
         FROM rh_pointages p
         LEFT JOIN employees e ON e.id = p.employee_id
         ${where}
        ORDER BY p.date_jour DESC, e.nom, p.badge_pointeuse
        LIMIT 2000`,
      params
    );
    res.json(rows);
  } catch (e) { next(e); }
});

module.exports = router;
