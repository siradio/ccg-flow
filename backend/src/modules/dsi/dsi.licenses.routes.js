// Module DSI — Gestion des licences. Monté sous /api/dsi/licenses.
// Lecture = niveau consultation du sous-module dsi.licences ; écriture = ajout/edition.
const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModule, requireSubModuleWrite } = require('../../middleware/permissions');
const { simpleCrudRouter } = require('../referentials/crud.factory');
const service = require('./dsi.licenses.service');
const alerts = require('./dsi-licence-alerts');
const { generateLicenseReportPdf } = require('./dsi.licenses.report');

const router = express.Router();
const SUB = 'dsi.licences';
const { create: requireCreate, edit: requireEdit } = requireSubModuleWrite(SUB);

router.use(requireAuth);
router.use(requireSubModule(SUB)); // consultation minimum sur tout le module

// Référentiel des types de licence (porte le prix annuel) — CRUD générique.
router.use('/types', simpleCrudRouter({
  table: 'dsi_license_types',
  columns: ['nom', 'editeur', 'prix_unitaire_annuel', 'devise', 'actif'],
  orderBy: 'nom', subModuleKey: SUB,
}));

// Configuration de l'alerte d'expiration (déclarée avant /:id).
router.get('/alert-config', async (req, res, next) => {
  try { res.json(await alerts.getConfig()); } catch (e) { next(e); }
});
router.put('/alert-config', requireEdit, async (req, res, next) => {
  try { res.json(await alerts.setConfig(req.body || {})); } catch (e) { next(e); }
});
router.post('/alert-config/send-now', requireEdit, async (req, res, next) => {
  try {
    const { emails, jours } = await alerts.getConfig();
    const to = (req.body && req.body.emails) ? String(req.body.emails).split(/[,;\s]+/).map(s => s.trim()).filter(Boolean) : emails;
    if (!to.length) return res.status(400).json({ error: 'Aucun destinataire configuré.' });
    res.json(await alerts.sendDigestTo(to, jours));
  } catch (e) { next(e); }
});

router.get('/stats', async (req, res, next) => {
  try { res.json(await service.getStats(req.query)); } catch (e) { next(e); }
});

// Taux de change € → FG (configurable).
router.get('/settings', async (req, res, next) => {
  try { res.json({ eur_gnf_rate: await service.getFxRate() }); } catch (e) { next(e); }
});
router.put('/settings', requireEdit, async (req, res, next) => {
  try { res.json({ eur_gnf_rate: await service.setFxRate(req.body && req.body.eur_gnf_rate) }); } catch (e) { next(e); }
});

// Rapport PDF (KPI + graphiques + prochaines expirations).
router.get('/report.pdf', async (req, res, next) => {
  try {
    const pdf = await generateLicenseReportPdf(await service.getReportData());
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="rapport-licences.pdf"');
    res.send(pdf);
  } catch (e) { next(e); }
});

router.post('/import', requireEdit, async (req, res, next) => {
  try { res.json(await service.importRows(req.body && req.body.rows, req.user.id)); } catch (e) { next(e); }
});

router.get('/', async (req, res, next) => {
  try { res.json(await service.listLicenses(req.query)); } catch (e) { next(e); }
});

router.post('/', requireCreate, async (req, res, next) => {
  try { res.status(201).json(await service.createLicense(req.body || {}, req.user.id)); } catch (e) { next(e); }
});

router.put('/:id', requireEdit, async (req, res, next) => {
  try { res.json(await service.updateLicense(req.params.id, req.body || {}, req.user.id)); } catch (e) { next(e); }
});

router.delete('/:id', requireEdit, async (req, res, next) => {
  try { res.json(await service.deleteLicense(req.params.id)); } catch (e) { next(e); }
});

module.exports = router;
