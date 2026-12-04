const express = require('express');
const { all } = require('../../db');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModule, visibleBusinessUnitIds } = require('../../middleware/permissions');

// Tableau de bord Commerce : objectif vs réalisé du mois, par commercial, avec classement.
// Réalisé = somme des versements VALIDÉS du mois. Les indicateurs dérivés (taux, projection,
// objectif/jour, moyenne/jour, statut) sont calculés ici — jamais stockés.
const router = express.Router();

// Seuils de statut (configurables ultérieurement via commerce_settings).
function statut(taux) {
  if (taux == null) return 'Sans objectif';
  if (taux >= 100) return 'Objectif dépassé';
  if (taux >= 80) return 'Objectif atteint';
  if (taux >= 50) return 'À surveiller';
  return 'En retard';
}

router.get('/', requireAuth, requireSubModule('commerce.tableau_bord'), async (req, res, next) => {
  try {
    const mois = /^\d{4}-\d{2}$/.test(req.query.mois || '') ? req.query.mois : null;
    if (!mois) return res.status(400).json({ error: 'Mois invalide (AAAA-MM).' });
    const [year, month] = mois.split('-').map(Number);
    const periode = `${mois}-01`;
    const joursMois = new Date(year, month, 0).getDate();
    const monthEnd = `${mois}-${String(joursMois).padStart(2, '0')}`;

    // Jours écoulés : mois en cours → jour du jour ; mois passé → tous ; mois futur → 0.
    const now = new Date();
    const curY = now.getFullYear();
    const curM = now.getMonth() + 1;
    let joursEcoules = joursMois;
    if (year === curY && month === curM) joursEcoules = now.getDate();
    else if (year > curY || (year === curY && month > curM)) joursEcoules = 0;

    const where = ["c.statut = 'actif'"];
    const params = [periode, monthEnd];
    const visible = visibleBusinessUnitIds(req.user);
    if (visible) { params.push(visible); where.push(`c.business_unit_id = ANY($${params.length})`); }
    // business_unit_id accepte un id ou une liste séparée par des virgules (ex. groupe « Divers »).
    const buFilter = String(req.query.business_unit_id || '').split(',').map(s => Number(s)).filter(Boolean);
    if (buFilter.length) { params.push(buFilter); where.push(`c.business_unit_id = ANY($${params.length})`); }
    if (req.query.commercial_id) { params.push(Number(req.query.commercial_id)); where.push(`c.id = $${params.length}`); }

    const rows = await all(`
      SELECT c.id, c.code, c.business_unit_id, bu.nom AS business_unit_nom,
             COALESCE(e.nom, c.nom) AS nom, COALESCE(e.prenom, c.prenom) AS prenom,
             COALESCE(o.obj, 0) AS objectif, COALESCE(r.rea, 0) AS realise
        FROM commerciaux c
        LEFT JOIN employees e       ON e.id = c.employee_id
        LEFT JOIN business_units bu ON bu.id = c.business_unit_id
        LEFT JOIN (SELECT commercial_id, SUM(objectif_montant) AS obj FROM commercial_objectifs
                    WHERE periode = $1 AND product_id IS NULL AND actif GROUP BY commercial_id) o ON o.commercial_id = c.id
        LEFT JOIN (SELECT commercial_id, SUM(total_amount) AS rea FROM commercial_payments
                    WHERE status = 'valide' AND payment_date >= $1 AND payment_date <= $2 GROUP BY commercial_id) r ON r.commercial_id = c.id
       WHERE ${where.join(' AND ')}`, params);

    const lignes = rows.map(x => {
      const objectif = Number(x.objectif);
      const realise = Number(x.realise);
      const taux = objectif > 0 ? (realise / objectif) * 100 : null;
      const objJour = objectif > 0 ? objectif / joursMois : 0;
      const moyJour = joursEcoules > 0 ? realise / joursEcoules : 0;
      const projection = moyJour * joursMois;
      return {
        commercial_id: x.id, code: x.code, nom: x.nom, prenom: x.prenom,
        business_unit_id: x.business_unit_id, business_unit_nom: x.business_unit_nom,
        objectif, realise, ecart: realise - objectif,
        taux: taux == null ? null : Math.round(taux * 10) / 10,
        objectif_jour: Math.round(objJour), moyenne_jour: Math.round(moyJour),
        projection: Math.round(projection), statut: statut(taux),
      };
    });
    // Classement par réalisé décroissant (rang seulement pour ceux qui ont un objectif ou du réalisé).
    lignes.sort((a, b) => b.realise - a.realise);
    lignes.forEach((l, i) => { l.rang = l.realise > 0 || l.objectif > 0 ? i + 1 : null; });

    const objectifTotal = lignes.reduce((s, l) => s + l.objectif, 0);
    const realiseTotal = lignes.reduce((s, l) => s + l.realise, 0);
    const projectionTotal = lignes.reduce((s, l) => s + l.projection, 0);
    res.json({
      mois, joursMois, joursEcoules,
      kpi: {
        objectif_total: objectifTotal,
        realise_total: realiseTotal,
        ecart: realiseTotal - objectifTotal,
        taux: objectifTotal > 0 ? Math.round((realiseTotal / objectifTotal) * 1000) / 10 : null,
        projection_total: projectionTotal,
        reste: Math.max(0, objectifTotal - realiseTotal),
        commerciaux_actifs: lignes.length,
      },
      lignes,
    });
  } catch (e) { next(e); }
});

// Évolution mensuelle (12 mois d'une année) : objectif total vs réalisé total — pour la courbe CA.
router.get('/evolution', requireAuth, requireSubModule('commerce.tableau_bord'), async (req, res, next) => {
  try {
    const now = new Date();
    const annee = /^\d{4}$/.test(req.query.annee || '') ? Number(req.query.annee) : now.getFullYear();
    const start = `${annee}-01-01`;
    const end = `${annee}-12-31`;

    const buParams = [];
    const buFilter = String(req.query.business_unit_id || '').split(',').map(s => Number(s)).filter(Boolean);
    const visible = visibleBusinessUnitIds(req.user);
    // Construit un filtre BU commun (visibilité + sélection) appliqué aux deux agrégats.
    const buClause = (col, base) => {
      const parts = [];
      let p = [...base];
      if (visible) { p.push(visible); parts.push(`${col} = ANY($${p.length})`); }
      if (buFilter.length) { p.push(buFilter); parts.push(`${col} = ANY($${p.length})`); }
      return { clause: parts.length ? ' AND ' + parts.join(' AND ') : '', params: p };
    };

    const oq = buClause('business_unit_id', [start, end]);
    const obj = await all(
      `SELECT TO_CHAR(periode, 'YYYY-MM') AS mois, SUM(objectif_montant) AS total
         FROM commercial_objectifs
        WHERE periode >= $1 AND periode <= $2 AND product_id IS NULL AND actif${oq.clause}
        GROUP BY 1`, oq.params);

    const rq = buClause('business_unit_id', [start, end]);
    const rea = await all(
      `SELECT TO_CHAR(payment_date, 'YYYY-MM') AS mois, SUM(total_amount) AS total
         FROM commercial_payments
        WHERE status = 'valide' AND payment_date >= $1 AND payment_date <= $2${rq.clause}
        GROUP BY 1`, rq.params);

    const objMap = Object.fromEntries(obj.map(r => [r.mois, Number(r.total)]));
    const reaMap = Object.fromEntries(rea.map(r => [r.mois, Number(r.total)]));
    const mois = [];
    for (let m = 1; m <= 12; m++) {
      const key = `${annee}-${String(m).padStart(2, '0')}`;
      mois.push({ mois: key, objectif_total: objMap[key] || 0, realise_total: reaMap[key] || 0 });
    }
    res.json({ annee, mois });
  } catch (e) { next(e); }
});

// Variation des ventes (versements validés) par granularité, sur une plage de dates, filtrable par
// BU. Buckets continus via generate_series (les périodes sans vente valent 0). Sert la courbe
// « Variation des ventes » du dashboard et son export Excel. La mesure = commercial_payments validés
// (cohérent avec « réalisé »). Pas d'objectif ici : les objectifs n'existent qu'au mois.
const GRAN = {
  semaine:   { unit: 'week',    step: '1 week',    key: 'IYYY-"W"IW' },
  mois:      { unit: 'month',   step: '1 month',   key: 'YYYY-MM' },
  trimestre: { unit: 'quarter', step: '3 months',  key: 'YYYY"-Q"Q' },
};
router.get('/variation', requireAuth, requireSubModule('commerce.tableau_bord'), async (req, res, next) => {
  try {
    const g = GRAN[req.query.granularite] || GRAN.mois;
    const dateOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
    const today = new Date().toISOString().slice(0, 10);
    const au = dateOk(req.query.au) ? req.query.au : today;
    // Défaut : ~1 an avant `au` si `du` absent/invalide.
    let du = dateOk(req.query.du) ? req.query.du : null;
    if (!du) { const d = new Date(au); d.setFullYear(d.getFullYear() - 1); du = d.toISOString().slice(0, 10); }
    if (du > au) { const tmp = du; du = au; au = tmp; }

    const params = [g.unit, g.step, du, au];
    const buFilter = String(req.query.business_unit_id || '').split(',').map(s => Number(s)).filter(Boolean);
    const visible = visibleBusinessUnitIds(req.user);
    const parts = [];
    if (visible) { params.push(visible); parts.push(`business_unit_id = ANY($${params.length})`); }
    if (buFilter.length) { params.push(buFilter); parts.push(`business_unit_id = ANY($${params.length})`); }
    const buClause = parts.length ? ' AND ' + parts.join(' AND ') : '';

    const points = await all(`
      SELECT to_char(gs.bucket, '${g.key}') AS key, COALESCE(p.total, 0) AS total
        FROM generate_series(date_trunc($1, $3::date), date_trunc($1, $4::date), $2::interval) AS gs(bucket)
        LEFT JOIN (
          SELECT date_trunc($1, payment_date) AS bucket, SUM(total_amount) AS total
            FROM commercial_payments
           WHERE status = 'valide' AND payment_date >= $3::date AND payment_date <= $4::date${buClause}
           GROUP BY 1
        ) p ON p.bucket = gs.bucket
       ORDER BY gs.bucket`, params);

    res.json({
      granularite: req.query.granularite && GRAN[req.query.granularite] ? req.query.granularite : 'mois',
      du, au,
      points: points.map(r => ({ key: r.key, total: Number(r.total) })),
    });
  } catch (e) { next(e); }
});

module.exports = router;
