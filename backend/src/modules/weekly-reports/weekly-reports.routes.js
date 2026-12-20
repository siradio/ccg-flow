const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const {
  requireSubModule, hasSubModuleLevel, isSuperAdmin,
  canWriteBusinessUnit, visibleBusinessUnitIds,
} = require('../../middleware/permissions');
const { all, one } = require('../../db');
const { GABARITS } = require('./weekly.gabarits');
const svc = require('./weekly.service');
const { computeKpis, synthese } = require('./weekly.synthese');
const { generateReportPdf, generateSynthesePdf, generateProgressionPdf } = require('./weekly.pdf');

const isDate = (v) => /^\d{4}-\d{2}-\d{2}/.test(String(v || ''));

// Module « Rapport hebdomadaire BU ». Deux sous-modules :
//   - rapports_hebdo.saisie   : saisie par la BU (cloisonnée : ne voit/édite que ses BU accordées).
//   - rapports_hebdo.synthese : vision transverse (toutes BU + synthèse groupe) — Direction/Admin.
const router = express.Router();
router.use(requireAuth);

const SAISIE = 'rapports_hebdo.saisie';
const SYNTHESE = 'rapports_hebdo.synthese';
const DASHBOARD = 'rapports_hebdo.dashboard';

// L'utilisateur a-t-il la vision transverse (toutes BU) ?
const canSeeAll = (user) => isSuperAdmin(user) || hasSubModuleLevel(user, SYNTHESE, 'consultation');
// Accès (consultation) au module, par l'un ou l'autre sous-module.
const requireAny = (req, res, next) => {
  if (canSeeAll(req.user) || hasSubModuleLevel(req.user, SAISIE, 'consultation')) return next();
  return res.status(403).json({ error: 'Accès refusé au module Rapport hebdomadaire.' });
};

// Un rapport est-il visible par l'utilisateur ? (transverse → tout ; sinon → ses BU)
function reportVisible(user, buId) {
  if (canSeeAll(user)) return true;
  const visible = visibleBusinessUnitIds(user);
  return visible === null || visible.includes(Number(buId));
}

// Charge l'en-tête et vérifie la visibilité ; pose req.report.
async function loadReport(req, res, next) {
  try {
    const header = await svc.getReportHeader(Number(req.params.id));
    if (!header) return res.status(404).json({ error: 'Rapport introuvable.' });
    if (!reportVisible(req.user, header.business_unit_id)) return res.status(403).json({ error: 'Accès refusé à ce rapport.' });
    req.report = header;
    next();
  } catch (e) { next(e); }
}

// Droit d'écriture sur le rapport : niveau édition sur la saisie ET droit sur la BU.
function canEditReport(req, res, next) {
  const r = req.report;
  if (r.statut === 'valide' && !isSuperAdmin(req.user)) {
    return res.status(409).json({ error: 'Rapport validé — non modifiable.' });
  }
  if (!hasSubModuleLevel(req.user, SAISIE, 'edition') && !isSuperAdmin(req.user)) {
    return res.status(403).json({ error: 'Niveau « édition » requis sur la saisie.' });
  }
  if (!canWriteBusinessUnit(req.user, r.business_unit_id)) {
    return res.status(403).json({ error: 'Vous ne pouvez pas saisir pour cette Business Unit.' });
  }
  next();
}

// --- Catalogue des gabarits (pour les formulaires front) ---------------------
router.get('/gabarits', requireAny, (req, res) => {
  res.json(GABARITS);
});

// --- Synthèse groupe d'une semaine (cloisonnée comme la liste) ---------------
// Déclarée AVANT /:id pour ne pas être capturée par le paramètre d'id.
function synthScope(user) { return canSeeAll(user) ? null : visibleBusinessUnitIds(user); }

router.get('/synthese', requireAny, async (req, res, next) => {
  try {
    if (!isDate(req.query.semaine_du)) return res.status(400).json({ error: 'semaine_du requis (AAAA-MM-JJ).' });
    res.json(await synthese({ semaineDu: req.query.semaine_du.slice(0, 10), visibleBU: synthScope(req.user) }));
  } catch (e) { next(e); }
});

router.get('/synthese.pdf', requireAny, async (req, res, next) => {
  try {
    if (!isDate(req.query.semaine_du)) return res.status(400).json({ error: 'semaine_du requis (AAAA-MM-JJ).' });
    const data = await synthese({ semaineDu: req.query.semaine_du.slice(0, 10), visibleBU: synthScope(req.user) });
    const pdf = await generateSynthesePdf(data);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="synthese-groupe-${data.semaine_du}.pdf"`);
    res.send(pdf);
  } catch (e) { next(e); }
});

// --- Progression (séries multi-semaines par BU + groupe) ---------------------
// Déclarée AVANT /:id. Cloisonnée : vision transverse → toutes BU ; sinon → BU autorisées.
router.get('/progression', requireAny, async (req, res, next) => {
  try {
    const { progression } = require('./weekly.progression');
    let businessUnitId = req.query.business_unit_id ? Number(req.query.business_unit_id) : null;
    if (businessUnitId && !reportVisible(req.user, businessUnitId)) {
      return res.status(403).json({ error: 'Accès refusé à cette Business Unit.' });
    }
    const weeks = Math.min(Math.max(Number(req.query.weeks) || 8, 2), 26);
    res.json(await progression({ visibleBU: synthScope(req.user), businessUnitId, weeks }));
  } catch (e) { next(e); }
});

router.get('/progression.pdf', requireAny, async (req, res, next) => {
  try {
    const { progression } = require('./weekly.progression');
    let businessUnitId = req.query.business_unit_id ? Number(req.query.business_unit_id) : null;
    if (businessUnitId && !reportVisible(req.user, businessUnitId)) {
      return res.status(403).json({ error: 'Accès refusé à cette Business Unit.' });
    }
    const weeks = Math.min(Math.max(Number(req.query.weeks) || 8, 2), 26);
    const data = await progression({ visibleBU: synthScope(req.user), businessUnitId, weeks });
    const bu = businessUnitId ? data.bus.find((b) => b.bu_id === businessUnitId) : null;
    const points = bu ? bu.points : data.groupe;
    const volLabel = bu ? (points.find((p) => p.volume_label)?.volume_label || 'Volume') : 'Volume';
    const pdf = await generateProgressionPdf(points, { title: bu ? bu.bu_nom : 'Groupe — toutes les BU', isBu: !!bu, volLabel });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="progression-${bu ? bu.bu_code : 'groupe'}.pdf"`);
    res.send(pdf);
  } catch (e) { next(e); }
});

// --- DASHBOARD DE PILOTAGE (sous-module dédié, transverse) -------------------
// Agrège en un appel : semaine courante (synthèse groupe + lignes par BU),
// tendance multi-semaines (CA/objectif/trésorerie/alertes), classement des BU,
// panneau d'alertes et taux de complétion (BU ayant saisi cette semaine).
router.get('/dashboard', requireSubModule(DASHBOARD), async (req, res, next) => {
  try {
    const { progression } = require('./weekly.progression');
    // Scope : pilotage = transverse (toutes BU). (Le sous-module est déjà requis.)
    const scope = canSeeAll(req.user) || hasSubModuleLevel(req.user, DASHBOARD) ? null : visibleBusinessUnitIds(req.user);
    const weeks = Math.min(Math.max(Number(req.query.weeks) || 8, 2), 26);

    const whWk = scope !== null ? 'WHERE business_unit_id = ANY($1)' : '';
    const P = scope !== null ? [scope] : [];
    // ::text → pg renvoie 'AAAA-MM-JJ' (sinon il parse le type `date` en objet Date JS,
    // et String(Date).slice(0,10) donnerait "Mon Dec 14" → 22007 sur la requête de complétion).
    const lastWk = await one(`SELECT MAX(semaine_du)::text AS d FROM weekly_reports ${whWk}`, P);

    let semaine_du = null, semaine_au = null, totals = {}, bus = [], completion = null;
    if (lastWk?.d) {
      semaine_du = String(lastWk.d).slice(0, 10);
      const s = await synthese({ semaineDu: semaine_du, visibleBU: scope });
      semaine_au = s.semaine_au; totals = s.totals; bus = s.rows;
      // Complétion : BU contributrices (au moins un rapport déjà saisi un jour) vs rapports de la semaine.
      const whWk2 = scope !== null ? 'AND business_unit_id = ANY($2)' : '';
      const expected = await one(
        `SELECT COUNT(DISTINCT business_unit_id)::int AS n FROM weekly_reports WHERE 1=1 ${scope !== null ? 'AND business_unit_id = ANY($1)' : ''}`,
        scope !== null ? [scope] : []);
      const wk = await one(
        `SELECT COUNT(*)::int AS saisis,
                (COUNT(*) FILTER (WHERE statut = 'soumis'))::int AS soumis,
                (COUNT(*) FILTER (WHERE statut = 'valide'))::int AS valides,
                (COUNT(*) FILTER (WHERE statut = 'brouillon'))::int AS brouillons
           FROM weekly_reports WHERE semaine_du = $1 ${whWk2}`,
        scope !== null ? [semaine_du, scope] : [semaine_du]);
      completion = { attendu: expected.n, saisis: wk.saisis, soumis: wk.soumis, valides: wk.valides, brouillons: wk.brouillons };
    }

    const prog = await progression({ visibleBU: scope, businessUnitId: null, weeks });

    res.json({ semaine_du, semaine_au, totals, bus, completion, groupe: prog.groupe, buSeries: prog.bus });
  } catch (e) { next(e); }
});

// --- Liste (cloisonnée) ------------------------------------------------------
router.get('/', requireAny, async (req, res, next) => {
  try {
    const visibleBU = canSeeAll(req.user) ? null : visibleBusinessUnitIds(req.user);
    res.json(await svc.listReports({
      visibleBU,
      businessUnitId: req.query.business_unit_id ? Number(req.query.business_unit_id) : null,
      semaineDu: req.query.semaine_du || null,
      statut: req.query.statut || null,
    }));
  } catch (e) { next(e); }
});

// --- Détail complet ----------------------------------------------------------
router.get('/:id', requireAny, loadReport, async (req, res, next) => {
  try {
    res.json(await svc.getReport(req.report.id));
  } catch (e) { next(e); }
});

// --- PDF du rapport d'une BU -------------------------------------------------
router.get('/:id/rapport.pdf', requireAny, loadReport, async (req, res, next) => {
  try {
    const full = await svc.getReport(req.report.id);
    const pdf = await generateReportPdf(full, computeKpis(full));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="rapport-${full.bu_code}-${full.semaine_du}.pdf"`);
    res.send(pdf);
  } catch (e) { next(e); }
});

// --- Création ----------------------------------------------------------------
router.post('/', requireSubModule(SAISIE, 'ajout'), async (req, res, next) => {
  try {
    const buId = Number(req.body.business_unit_id);
    if (!buId) return res.status(400).json({ error: 'business_unit_id requis.' });
    if (!canWriteBusinessUnit(req.user, buId)) return res.status(403).json({ error: 'Vous ne pouvez pas saisir pour cette Business Unit.' });
    const id = await svc.createReport({
      business_unit_id: buId,
      gabarit: req.body.gabarit,
      semaine_du: req.body.semaine_du,
      jours_travailles: req.body.jours_travailles,
      directeur: req.body.directeur,
      inclut_dimanche: req.body.inclut_dimanche,
      userId: req.user.id,
    });
    res.status(201).json(await svc.getReport(id));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

// --- En-tête -----------------------------------------------------------------
router.patch('/:id', requireAny, loadReport, canEditReport, async (req, res, next) => {
  try {
    await svc.updateHeader(req.report.id, { ...req.body, userId: req.user.id });
    res.json(await svc.getReport(req.report.id));
  } catch (e) { next(e); }
});

// --- Valeurs d'une ligne figée ----------------------------------------------
router.put('/:id/lines/fixed', requireAny, loadReport, canEditReport, async (req, res, next) => {
  try {
    const { section_key, line_key, data } = req.body;
    if (!section_key || !line_key) return res.status(400).json({ error: 'section_key et line_key requis.' });
    await svc.saveFixedLine(req.report.id, { section_key, line_key, data, userId: req.user.id });
    res.json(await svc.getReport(req.report.id));
  } catch (e) { next(e); }
});

// --- Lignes libres (sections répétables) -------------------------------------
router.post('/:id/rows', requireAny, loadReport, canEditReport, async (req, res, next) => {
  try {
    const { section_key, libelle, data } = req.body;
    if (!section_key) return res.status(400).json({ error: 'section_key requis.' });
    await svc.addRow(req.report.id, { section_key, libelle, data, userId: req.user.id });
    res.json(await svc.getReport(req.report.id));
  } catch (e) { next(e); }
});

router.put('/:id/rows/:lineId', requireAny, loadReport, canEditReport, async (req, res, next) => {
  try {
    await svc.updateRow(req.report.id, Number(req.params.lineId), { ...req.body, userId: req.user.id });
    res.json(await svc.getReport(req.report.id));
  } catch (e) { next(e); }
});

router.delete('/:id/rows/:lineId', requireAny, loadReport, canEditReport, async (req, res, next) => {
  try {
    await svc.deleteRow(req.report.id, Number(req.params.lineId), req.user.id);
    res.json(await svc.getReport(req.report.id));
  } catch (e) { next(e); }
});

// --- Transitions de statut ---------------------------------------------------
router.post('/:id/submit', requireAny, loadReport, canEditReport, async (req, res, next) => {
  try { await svc.submit(req.report.id, req.user.id); res.json(await svc.getReport(req.report.id)); }
  catch (e) { next(e); }
});
router.post('/:id/reopen', requireAny, loadReport, canEditReport, async (req, res, next) => {
  try { await svc.reopen(req.report.id, req.user.id); res.json(await svc.getReport(req.report.id)); }
  catch (e) { next(e); }
});
// Validation = acte de la Direction (vision transverse).
router.post('/:id/validate', requireSubModule(SYNTHESE, 'edition'), loadReport, async (req, res, next) => {
  try { await svc.validate(req.report.id, req.user.id); res.json(await svc.getReport(req.report.id)); }
  catch (e) { next(e); }
});

// --- Pré-remplissage depuis les données existantes (Production, Stock) -------
router.post('/:id/prefill', requireAny, loadReport, canEditReport, async (req, res, next) => {
  try {
    const summary = await svc.prefill(req.report.id, req.user.id);
    res.json({ summary, report: await svc.getReport(req.report.id) });
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

// --- Chargement des lignes de référence « comme dans Excel » (rapport existant) ---
router.post('/:id/seed-references', requireAny, loadReport, canEditReport, async (req, res, next) => {
  try {
    res.json(await svc.seedReferences(req.report.id, req.user.id));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

// Produits du référentiel de la BU du rapport (pour le sélecteur de remplacement de référence).
router.get('/:id/products', requireAny, loadReport, async (req, res, next) => {
  try {
    res.json(await svc.listBuProducts(req.report.id));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

// Lie manuellement une ligne de référence à un produit du référentiel (+ mémorisation optionnelle).
router.post('/:id/rows/:lineId/link-product', requireAny, loadReport, canEditReport, async (req, res, next) => {
  try {
    const productId = Number(req.body.product_id);
    if (!productId) return res.status(400).json({ error: 'product_id requis.' });
    const report = await svc.linkRowProduct(req.report.id, Number(req.params.lineId), {
      productId, remember: !!req.body.remember, userId: req.user.id,
    });
    res.json(report);
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

// (Ré)applique la réconciliation au référentiel produit sur les lignes de référence existantes.
router.post('/:id/reconcile-references', requireAny, loadReport, canEditReport, async (req, res, next) => {
  try {
    res.json(await svc.reconcileReferences(req.report.id, req.user.id));
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

// --- Suppression (auteur BU tant que brouillon, ou super_admin) --------------
router.delete('/:id', requireAny, loadReport, async (req, res, next) => {
  try {
    if (!isSuperAdmin(req.user)) {
      if (req.report.statut !== 'brouillon') return res.status(409).json({ error: 'Seuls les brouillons sont supprimables.' });
      if (!hasSubModuleLevel(req.user, SAISIE, 'edition') || !canWriteBusinessUnit(req.user, req.report.business_unit_id)) {
        return res.status(403).json({ error: 'Suppression non autorisée.' });
      }
    }
    await svc.deleteReport(req.report.id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
