// Module QHSE — Lot 1. Saisie des analyses de laboratoire. Lecture gâtée sur le sous-module
// `qhse.labo` ; saisie ≥ ajout ; validation ≥ edition (séparation saisie / validation).
const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModule, requireSubModuleWrite } = require('../../middleware/permissions');
const service = require('./qhse.analyses.service');
const branding = require('../referentials/entity-branding.service');
const { generateAnalysisBulletinPdf, generateSampleCertificatePdf } = require('./qhse.pdf');

// Logo de l'entité du document (configuré dans Admin → Documents) — p. ex. le logo SOGUIPAL sur les
// documents SOGUIPAL ; retombe sur le logo CCG par défaut si l'entité n'en a pas ou en cas d'erreur.
async function entityLogo(entityId) {
  if (!entityId) return null;
  try { return (await branding.getEntityImages(entityId)).logo || null; } catch { return null; }
}

const router = express.Router();
const SUB = 'qhse.labo';
const { create: requireCreate, edit: requireEdit } = requireSubModuleWrite(SUB);
const requireRead = requireSubModule(SUB);

router.use(requireAuth);

// --- Échantillons ---
router.get('/samples', requireRead, async (req, res, next) => {
  try { res.json(await service.listSamples()); } catch (e) { next(e); }
});
router.get('/samples/:id', requireRead, async (req, res, next) => {
  try {
    const s = await service.getSampleDetail(Number(req.params.id));
    if (!s) return res.status(404).json({ error: 'Introuvable.' });
    res.json(s);
  } catch (e) { next(e); }
});
router.post('/samples', requireCreate, async (req, res, next) => {
  try { res.status(201).json(await service.createSample(req.user, req.body || {})); } catch (e) { next(e); }
});
router.delete('/samples/:id', requireEdit, async (req, res, next) => {
  try { res.json(await service.deleteSample(req.user, Number(req.params.id))); } catch (e) { next(e); }
});
// Certificat d'analyse consolidé : toutes les analyses VALIDÉES de l'échantillon en un seul PDF.
router.get('/samples/:id/certificate', requireRead, async (req, res, next) => {
  try {
    const data = await service.getSampleCertificate(Number(req.params.id));
    if (!data) return res.status(404).json({ error: 'Échantillon introuvable.' });
    if (data.empty) return res.status(400).json({ error: 'Aucune analyse validée pour cet échantillon.' });
    const buf = await generateSampleCertificatePdf({ ...data, logoBuffer: await entityLogo(data.sample.entity_id) });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="certificat-${data.sample.numero || req.params.id}.pdf"`);
    res.send(buf);
  } catch (e) { next(e); }
});

// --- Analyses ---
router.get('/analyses/:id', requireRead, async (req, res, next) => {
  try {
    const a = await service.getAnalysisDetail(Number(req.params.id));
    if (!a) return res.status(404).json({ error: 'Introuvable.' });
    res.json(a);
  } catch (e) { next(e); }
});
router.post('/analyses', requireCreate, async (req, res, next) => {
  try { res.status(201).json(await service.createAnalysis(req.user, req.body || {})); } catch (e) { next(e); }
});
router.put('/analyses/:id/results', requireCreate, async (req, res, next) => {
  try { res.json(await service.saveResults(req.user, Number(req.params.id), req.body || {})); }
  catch (e) { next(e); }
});
router.post('/analyses/:id/validate', requireEdit, async (req, res, next) => {
  try { res.json(await service.validateAnalysis(req.user, Number(req.params.id))); } catch (e) { next(e); }
});
// Réouverture (dé-validation) pour correction — même habilitation que la validation (niveau édition).
router.post('/analyses/:id/reopen', requireEdit, async (req, res, next) => {
  try { res.json(await service.reopenAnalysis(req.user, Number(req.params.id))); } catch (e) { next(e); }
});
// Sections opératoires microbiologie (suspension mère, milieux, incubation).
router.get('/analyses/:id/micro', requireRead, async (req, res, next) => {
  try { res.json(await service.getMicroOps(Number(req.params.id))); } catch (e) { next(e); }
});
router.put('/analyses/:id/micro', requireCreate, async (req, res, next) => {
  try { res.json(await service.saveMicroOps(req.user, Number(req.params.id), req.body || {})); } catch (e) { next(e); }
});

router.get('/analyses/:id/pdf', requireRead, async (req, res, next) => {
  try {
    const data = await service.getAnalysisForPdf(Number(req.params.id));
    if (!data) return res.status(404).json({ error: 'Introuvable.' });
    const buf = await generateAnalysisBulletinPdf({ ...data, logoBuffer: await entityLogo(data.analysis.entity_id || data.sample.entity_id) });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="bulletin-${data.analysis.id}.pdf"`);
    res.send(buf);
  } catch (e) { next(e); }
});

module.exports = router;
