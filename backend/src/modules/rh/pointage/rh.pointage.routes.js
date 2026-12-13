// Module RH — Pointage / Heures (Lot 0 : rapprochement badge ↔ employé).
// Réservé au RH (rôle `rh`) et aux super_admin, comme les paramètres RH.
const express = require('express');
const multer = require('multer');
const { all, one, run, withTransaction } = require('../../../db');
const { requireAuth } = require('../../../middleware/auth');
const { isSuperAdmin } = require('../../../middleware/permissions');
const { httpError } = require('../../../utils/httpError');
const { parse } = require('./rh.pointage.parse');
const { computeRetenues, DEFAULTS } = require('./rh.pointage.calc');
const { renderPdf, renderLetterhead, simpleTable, BRAND_NAVY } = require('../../../utils/pdf');

const fmtH = (min) => {
  if (min == null) return '—';
  const h = Math.floor(min / 60);
  return `${h}h${String(min % 60).padStart(2, '0')}`;
};

const router = express.Router();
router.use(requireAuth);
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

// Paramètres de calcul (ligne unique id=1). Renvoie les défauts si absent.
async function loadParams() {
  const row = await one('SELECT * FROM rh_pointage_params WHERE id = 1');
  return row || { ...DEFAULTS };
}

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

  // Le rattachement est facultatif : le statut reflète seulement la complétude du pointage
  // (ok / incomplet). Le lien à un employé n'est qu'un enrichissement.
  let rapproches = 0, nonRapproches = 0, incomplets = 0;
  const lignes = records.map(r => {
    const emp = byBadge.get(String(r.badge_pointeuse)) || null;
    const statut = r.statut === 'incomplet' ? 'incomplet' : 'ok';
    if (emp) rapproches++; else nonRapproches++;
    if (statut === 'incomplet') incomplets++;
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
    const calcParams = await loadParams();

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
        const retenues = computeRetenues(l, calcParams);
        await tx.run(
          `INSERT INTO rh_pointages
             (import_id, badge_pointeuse, nom_pointeuse, departement_pointeuse, employee_id, date_jour, check_in, check_out,
              attended_min, worked_min, break_min, late_min, early_min, heures_retenues_min, statut, source_ligne)
           VALUES ($1,$2,$3,$16,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)
           ON CONFLICT (badge_pointeuse, date_jour) DO UPDATE SET
             import_id = EXCLUDED.import_id,
             nom_pointeuse = EXCLUDED.nom_pointeuse,
             departement_pointeuse = EXCLUDED.departement_pointeuse,
             employee_id = EXCLUDED.employee_id,
             check_in = EXCLUDED.check_in,
             check_out = EXCLUDED.check_out,
             attended_min = EXCLUDED.attended_min,
             worked_min = EXCLUDED.worked_min,
             break_min = EXCLUDED.break_min,
             late_min = EXCLUDED.late_min,
             early_min = EXCLUDED.early_min,
             heures_retenues_min = EXCLUDED.heures_retenues_min,
             statut = CASE WHEN rh_pointages.statut = 'corrige' THEN 'corrige' ELSE EXCLUDED.statut END,
             source_ligne = EXCLUDED.source_ligne,
             updated_at = now()
           WHERE rh_pointages.statut <> 'corrige'
              OR rh_pointages.check_out IS NULL`,
          [imp.id, l.badge_pointeuse, l.nom_pointeuse, l.employee ? l.employee.id : null, l.date_jour,
           l.check_in, l.check_out, l.attended_min, l.worked_min, l.break_min, l.late_min, l.early_min,
           retenues, l.statut, src, l.departement]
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
      `SELECT i.id, i.fichier, i.nb_lignes, i.nb_rapproches, i.nb_non_rapproches, i.nb_incomplets, i.created_at,
              to_char(i.periode_debut, 'YYYY-MM-DD') AS periode_debut,
              to_char(i.periode_fin, 'YYYY-MM-DD')   AS periode_fin,
              u.prenom AS auteur_prenom, u.nom AS auteur_nom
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
    const { date_from, date_to, employee_id, statut, lien } = req.query;
    if (date_from) { params.push(date_from); cond.push(`p.date_jour >= $${params.length}`); }
    if (date_to) { params.push(date_to); cond.push(`p.date_jour <= $${params.length}`); }
    if (employee_id) { params.push(Number(employee_id)); cond.push(`p.employee_id = $${params.length}`); }
    if (statut) { params.push(statut); cond.push(`p.statut = $${params.length}`); }
    if (lien === 'non_rattache') cond.push('p.employee_id IS NULL');
    if (lien === 'rattache') cond.push('p.employee_id IS NOT NULL');
    const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
    const rows = await all(
      `SELECT p.id, p.badge_pointeuse, p.nom_pointeuse, p.employee_id,
              COALESCE(e.departement, p.departement_pointeuse) AS departement,
              to_char(p.date_jour, 'YYYY-MM-DD') AS date_jour,
              p.check_in, p.check_out, p.worked_min, p.attended_min, p.break_min,
              p.late_min, p.early_min, p.heures_retenues_min, p.heures_manuelles,
              p.statut, p.observation,
              e.matricule, e.nom, e.prenom
         FROM rh_pointages p
         LEFT JOIN employees e ON e.id = p.employee_id
         ${where}
        ORDER BY p.date_jour DESC, COALESCE(e.nom, p.nom_pointeuse), p.badge_pointeuse
        LIMIT 2000`,
      params
    );
    res.json(rows);
  } catch (e) { next(e); }
});

// ── Paramètres de calcul ──────────────────────────────────────────────────────
router.get('/params', guard, async (req, res, next) => {
  try { res.json(await loadParams()); } catch (e) { next(e); }
});

router.put('/params', guard, async (req, res, next) => {
  try {
    const b = req.body || {};
    const num = (v, d) => {
      if (v === '' || v == null) return d;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0) throw httpError(400, 'Valeurs : entiers positifs attendus.');
      return n;
    };
    const cur = await loadParams();
    const next_ = {
      pause_min: num(b.pause_min, cur.pause_min),
      duree_poste_min: num(b.duree_poste_min, cur.duree_poste_min),
      tolerance_retard_min: num(b.tolerance_retard_min, cur.tolerance_retard_min),
      arrondi_min: num(b.arrondi_min, cur.arrondi_min),
    };
    const row = await one(
      `INSERT INTO rh_pointage_params (id, pause_min, duree_poste_min, tolerance_retard_min, arrondi_min, updated_by, updated_at)
       VALUES (1,$1,$2,$3,$4,$5,now())
       ON CONFLICT (id) DO UPDATE SET
         pause_min=EXCLUDED.pause_min, duree_poste_min=EXCLUDED.duree_poste_min,
         tolerance_retard_min=EXCLUDED.tolerance_retard_min, arrondi_min=EXCLUDED.arrondi_min,
         updated_by=EXCLUDED.updated_by, updated_at=now()
       RETURNING *`,
      [next_.pause_min, next_.duree_poste_min, next_.tolerance_retard_min, next_.arrondi_min, req.user.id]
    );
    res.json(row);
  } catch (e) { next(e); }
});

// Recalcule les heures retenues d'une période avec les paramètres courants.
// Ne touche pas aux pointages incomplets (amplitude non calculable).
router.post('/recalcul', guard, async (req, res, next) => {
  try {
    const { date_from, date_to } = req.body || {};
    const p = await loadParams();
    const cond = [];
    const params = [];
    if (date_from) { params.push(date_from); cond.push(`date_jour >= $${params.length}`); }
    if (date_to) { params.push(date_to); cond.push(`date_jour <= $${params.length}`); }
    const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
    // Ne pas écraser les heures saisies manuellement par le RH.
    const rows = await all(`SELECT id, check_in, check_out FROM rh_pointages ${where ? where + ' AND' : 'WHERE'} heures_manuelles = false`, params);
    let maj = 0;
    for (const r of rows) {
      const v = computeRetenues(r, p);
      if (v == null) continue;
      await run('UPDATE rh_pointages SET heures_retenues_min=$1, updated_at=now() WHERE id=$2', [v, r.id]);
      maj++;
    }
    res.json({ recalcules: maj, total: rows.length });
  } catch (e) { next(e); }
});

// Édition d'un pointage par le RH : heures d'entrée/sortie, minutes du fichier (retard, départ
// anticipé, travaillé, pause) et, en option, les heures retenues en saisie manuelle.
// Trace l'auteur ; passe le statut à 'corrige' (ou 'incomplet' si une heure reste manquante).
router.put('/:id/correction', guard, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) throw httpError(400, 'Pointage invalide.');
    const row = await one('SELECT * FROM rh_pointages WHERE id = $1', [id]);
    if (!row) throw httpError(404, 'Pointage introuvable.');
    const b = req.body || {};

    const clean = (t) => {
      const v = (t ?? '').toString().trim();
      if (!v) return null;
      if (!/^\d{1,2}:\d{2}(:\d{2})?$/.test(v)) throw httpError(400, 'Heure invalide (format HH:MM).');
      return v.length === 5 ? `${v}:00` : v;
    };
    // Minutes : undefined = inchangé ; '' = remis à vide (null) ; sinon entier >= 0.
    const minField = (key) => {
      if (b[key] === undefined) return row[key];
      const v = (b[key] ?? '').toString().trim();
      if (v === '') return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0) throw httpError(400, 'Minutes : entier positif attendu.');
      return n;
    };

    const check_in = b.check_in !== undefined ? clean(b.check_in) : row.check_in;
    const check_out = b.check_out !== undefined ? clean(b.check_out) : row.check_out;
    const late_min = minField('late_min');
    const early_min = minField('early_min');
    const worked_min = minField('worked_min');
    const break_min = minField('break_min');
    const observation = (b.observation ?? row.observation ?? '').toString().trim() || null;

    // Heures retenues : saisie manuelle si fournie (non vide), sinon recalcul auto depuis l'amplitude.
    const p = await loadParams();
    let heures_manuelles = false;
    let retenues;
    const manuelRaw = (b.heures_retenues_min ?? '').toString().trim();
    if (b.heures_retenues_min !== undefined && manuelRaw !== '') {
      const n = Number(manuelRaw);
      if (!Number.isInteger(n) || n < 0) throw httpError(400, 'Heures retenues : minutes entières positives attendues.');
      retenues = n; heures_manuelles = true;
    } else {
      retenues = computeRetenues({ check_in, check_out }, p);
    }

    const statut = (check_in && check_out) ? 'corrige' : 'incomplet';
    const updated = await one(
      `UPDATE rh_pointages
          SET check_in=$1, check_out=$2, late_min=$3, early_min=$4, worked_min=$5, break_min=$6,
              observation=$7, heures_retenues_min=$8, heures_manuelles=$9,
              statut=$10, corrige_par=$11, corrige_at=now(), updated_at=now()
        WHERE id=$12
      RETURNING *`,
      [check_in, check_out, late_min, early_min, worked_min, break_min,
       observation, retenues, heures_manuelles, statut, req.user.id, id]
    );
    res.json(updated);
  } catch (e) { next(e); }
});

// ── Restitution : récap mensuel par employé ───────────────────────────────────

// Agrège les pointages par agent sur une période. Rattachement facultatif : les agents reliés
// à une fiche employé sont regroupés par employé, les autres par badge (nom lu dans le fichier).
async function recapData({ date_from, date_to, entity_id }) {
  const cond = [];
  const params = [];
  if (date_from) { params.push(date_from); cond.push(`p.date_jour >= $${params.length}`); }
  if (date_to) { params.push(date_to); cond.push(`p.date_jour <= $${params.length}`); }
  if (entity_id) { params.push(Number(entity_id)); cond.push(`e.entity_id = $${params.length}`); }
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const lignes = await all(
    `SELECT COALESCE(e.id::text, 'b' || p.badge_pointeuse)            AS cle,
            MAX(e.id)                                                  AS employee_id,
            e.matricule, e.nom, e.prenom,
            COALESCE(e.departement, MAX(p.departement_pointeuse))      AS departement,
            MAX(p.nom_pointeuse)                                       AS nom_pointeuse,
            MIN(p.badge_pointeuse)                                     AS badge,
            COUNT(*) FILTER (WHERE COALESCE(p.heures_retenues_min,0) > 0) AS jours,
            COALESCE(SUM(p.heures_retenues_min), 0)                    AS total_retenues_min,
            COALESCE(SUM(p.worked_min), 0)                             AS total_worked_min,
            COALESCE(SUM(p.late_min), 0)                               AS total_retard_min,
            COUNT(*) FILTER (WHERE p.statut = 'incomplet')             AS incomplets,
            COUNT(*) FILTER (WHERE p.statut = 'corrige')               AS corriges
       FROM rh_pointages p
       LEFT JOIN employees e ON e.id = p.employee_id
       ${where}
      GROUP BY COALESCE(e.id::text, 'b' || p.badge_pointeuse), e.matricule, e.nom, e.prenom, e.departement
      ORDER BY COALESCE(e.nom, MAX(p.nom_pointeuse))`,
    params
  );
  const non_rapproches = lignes.filter(l => !l.employee_id).reduce((a, l) => a + Number(l.jours || 0), 0);
  return { lignes, non_rapproches };
}

router.get('/recap', guard, async (req, res, next) => {
  try {
    const { date_from, date_to, entity_id } = req.query;
    res.json(await recapData({ date_from, date_to, entity_id }));
  } catch (e) { next(e); }
});

// Export PDF du récap (français, en-tête CCG).
router.get('/recap/pdf', guard, async (req, res, next) => {
  try {
    const { date_from, date_to, entity_id } = req.query;
    const { lignes, non_rapproches } = await recapData({ date_from, date_to, entity_id });
    const periode = `${date_from || '…'} au ${date_to || '…'}`;
    const totalRet = lignes.reduce((a, l) => a + Number(l.total_retenues_min || 0), 0);

    const buf = await renderPdf((doc) => {
      renderLetterhead(doc, 'Récapitulatif des heures', null);
      doc.fontSize(13).font('Helvetica-Bold').fillColor(BRAND_NAVY).text('Récapitulatif des heures travaillées');
      doc.fontSize(10).font('Helvetica').fillColor('black');
      doc.text(`Période : ${periode}`);
      doc.text(`Agents : ${lignes.length}     Total retenu : ${fmtH(totalRet)}`);
      if (non_rapproches > 0) doc.fillColor('#6b7280').text(`${non_rapproches} jour(s) d'un agent non rattaché à une fiche employé (repris par nom du fichier).`).fillColor('black');
      doc.moveDown(0.8);
      simpleTable(doc, [
        { key: 'emp', label: 'Agent', width: 165 },
        { key: 'dept', label: 'Département', width: 80 },
        { key: 'jours', label: 'Jours', width: 45, align: 'right' },
        { key: 'ret', label: 'Heures retenues', width: 90, align: 'right' },
        { key: 'inc', label: 'Incompl.', width: 55, align: 'right' },
        { key: 'cor', label: 'Corrigés', width: 55, align: 'right' },
      ], lignes.map(l => ({
        emp: l.employee_id
          ? `${l.nom} ${l.prenom}${l.matricule ? ` (${l.matricule})` : ''}`
          : `${l.nom_pointeuse || 'Badge ' + l.badge} (badge ${l.badge})`,
        dept: l.departement || '—',
        jours: l.jours,
        ret: fmtH(Number(l.total_retenues_min)),
        inc: l.incomplets,
        cor: l.corriges,
      })));
    }, { footerNote: 'Récapitulatif des heures — généré automatiquement' });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="recap-heures-${(date_from || '').replace(/-/g, '')}-${(date_to || '').replace(/-/g, '')}.pdf"`);
    res.send(buf);
  } catch (e) { next(e); }
});

module.exports = router;
