// Module QHSE — Volet SST (SST-03). Routes accidents / incidents. Lecture gatée sur
// `qhse.sst_accidents` ; saisie (en-tête, actions) ≥ ajout ; clôture ≥ édition.
const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModule, requireSubModuleWrite } = require('../../middleware/permissions');
const service = require('./qhse.sst_accidents.service');

const router = express.Router();
const SUB = 'qhse.sst_accidents';
const { create: requireCreate, edit: requireEdit } = requireSubModuleWrite(SUB);
const requireRead = requireSubModule(SUB);

router.use(requireAuth);

router.get('/', requireRead, async (req, res, next) => {
  try { res.json(await service.listAccidents()); } catch (e) { next(e); }
});
router.get('/:id', requireRead, async (req, res, next) => {
  try {
    const a = await service.getAccidentDetail(Number(req.params.id));
    if (!a) return res.status(404).json({ error: 'Introuvable.' });
    res.json(a);
  } catch (e) { next(e); }
});
router.post('/', requireCreate, async (req, res, next) => {
  try { res.status(201).json(await service.createAccident(req.user, req.body || {})); } catch (e) { next(e); }
});
router.put('/:id', requireCreate, async (req, res, next) => {
  try { res.json(await service.updateAccident(req.user, Number(req.params.id), req.body || {})); } catch (e) { next(e); }
});
router.put('/:id/actions', requireCreate, async (req, res, next) => {
  try { res.json(await service.saveActions(req.user, Number(req.params.id), (req.body && req.body.actions) || [])); } catch (e) { next(e); }
});
router.post('/:id/close', requireEdit, async (req, res, next) => {
  try { res.json(await service.closeAccident(req.user, Number(req.params.id))); } catch (e) { next(e); }
});
// Génère le rapport (PDF CQ-ER 001) et l'envoie par e-mail aux responsables renseignés sur la fiche.
router.post('/:id/report', requireCreate, async (req, res, next) => {
  try { res.json(await service.sendAccidentReport(req.user, Number(req.params.id))); } catch (e) { next(e); }
});
router.delete('/:id', requireEdit, async (req, res, next) => {
  try { res.json(await service.deleteAccident(req.user, Number(req.params.id))); } catch (e) { next(e); }
});

// Fiche de déclaration pré-remplie (PDF, format officiel CQ-ER 001) à transmettre / imprimer.
router.get('/:id/pdf', requireRead, async (req, res, next) => {
  try {
    const a = await service.getAccidentDetail(Number(req.params.id));
    if (!a) return res.status(404).json({ error: 'Introuvable.' });
    const { generateAccidentDeclarationPdf } = require('./qhse.pdf');
    const branding = require('../referentials/entity-branding.service');
    let logoBuffer = null;
    if (a.entity_id) { try { logoBuffer = (await branding.getEntityImages(a.entity_id)).logo || null; } catch { /* logo CCG par défaut */ } }
    const buf = await generateAccidentDeclarationPdf({ a, logoBuffer });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="fiche-declaration-${a.numero || a.id}.pdf"`);
    res.send(buf);
  } catch (e) { next(e); }
});

// Heures travaillées (saisie mensuelle par BU) + indicateurs TF / TG.
router.get('/hours/:annee', requireRead, async (req, res, next) => {
  try { res.json(await service.listHours(req.params.annee)); } catch (e) { next(e); }
});
router.put('/hours/:annee', requireCreate, async (req, res, next) => {
  try { res.json(await service.saveHours(req.user, req.params.annee, (req.body && req.body.rows) || [])); } catch (e) { next(e); }
});
router.get('/indicators/:annee', requireRead, async (req, res, next) => {
  try { res.json(await service.indicators(req.params.annee)); } catch (e) { next(e); }
});

module.exports = router;
