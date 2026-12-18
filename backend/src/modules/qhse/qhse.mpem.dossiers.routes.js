const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModuleWrite } = require('../../middleware/permissions');
const service = require('./qhse.mpem.dossiers.service');
const notify = require('./qhse.mpem.notify');
const { generateFicheQualificationPdf } = require('./qhse.mpem.fiche.pdf');
const { generateRapportLaboPdf } = require('./qhse.mpem.rapport.labo.pdf');
const { generateRapportIndustrielPdf } = require('./qhse.mpem.rapport.industriel.pdf');

// Volet A — dossiers de qualification. Lecture ouverte à tout authentifié ;
// écriture par niveau sur le sous-module 'qhse.mpem_qualif'.
const router = express.Router();
const { create: requireCreate, edit: requireEdit } = requireSubModuleWrite('qhse.mpem_qualif');

router.get('/', requireAuth, async (req, res, next) => {
  try {
    res.json(await service.list({ statut: req.query.statut, business_unit_id: req.query.business_unit_id }));
  } catch (e) { next(e); }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const row = await service.get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Introuvable.' });
    res.json(row);
  } catch (e) { next(e); }
});

router.post('/', requireAuth, requireCreate, async (req, res, next) => {
  try {
    const actorId = req.user && req.user.id;
    const row = await service.create(req.body || {}, actorId);
    res.status(201).json(row);
    // Alerte « nouvelle demande de qualification » (best-effort, non bloquant).
    service.get(row.id).then((d) => notify.dossierCree(d, actorId)).catch(() => {});
  } catch (e) { next(e); }
});

router.put('/:id', requireAuth, requireEdit, async (req, res, next) => {
  try {
    const actorId = req.user && req.user.id;
    const row = await service.update(req.params.id, req.body || {}, actorId);
    if (!row) return res.status(404).json({ error: 'Introuvable.' });
    res.json(row);
    // Alerte « décision de qualification » quand une décision finale est posée (best-effort).
    if (req.body && req.body.decision_finale) {
      service.get(req.params.id).then((d) => notify.decisionQualification(d, actorId)).catch(() => {});
    }
  } catch (e) { next(e); }
});

router.delete('/:id', requireAuth, requireEdit, async (req, res, next) => {
  try {
    await service.remove(req.params.id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Analyses : charger le plan, lire/enregistrer les résultats, valider.
router.get('/:id/resultats', requireAuth, async (req, res, next) => {
  try { res.json(await service.listResultats(req.params.id)); } catch (e) { next(e); }
});

router.post('/:id/generate-plan', requireAuth, requireEdit, async (req, res, next) => {
  try {
    if (!req.body || !req.body.spec_id) return res.status(400).json({ error: 'spec_id requis.' });
    res.json(await service.generatePlan(req.params.id, req.body.spec_id));
  } catch (e) { next(e); }
});

router.put('/:id/resultats', requireAuth, requireEdit, async (req, res, next) => {
  try { res.json(await service.saveResultats(req.params.id, req.body && req.body.rows)); } catch (e) { next(e); }
});

router.post('/:id/valider-analyses', requireAuth, requireEdit, async (req, res, next) => {
  try {
    const actorId = req.user && req.user.id;
    const r = await service.validerAnalyses(req.params.id);
    if (!r) return res.status(404).json({ error: 'Introuvable.' });
    res.json(r);
    // Alerte « analyses non conformes » si le verdict global est non conforme (best-effort).
    if (r.verdict === 'non_conforme') {
      service.get(req.params.id).then((d) => notify.analysesNonConformes(d, actorId)).catch(() => {});
    }
  } catch (e) { next(e); }
});

// Fiche de qualification PDF.
router.get('/:id/fiche.pdf', requireAuth, async (req, res, next) => {
  try {
    const dossier = await service.get(req.params.id);
    if (!dossier) return res.status(404).json({ error: 'Introuvable.' });
    const resultats = await service.listResultats(req.params.id);
    const buf = await generateFicheQualificationPdf({ dossier, resultats });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="fiche-qualification-${dossier.numero || req.params.id}.pdf"`);
    res.send(buf);
  } catch (e) { next(e); }
});

// Rapport de test labo (échantillon préalable) — à transmettre au fournisseur. Disponible
// uniquement lorsque la conclusion du test labo est « Conforme ».
router.get('/:id/rapport-labo.pdf', requireAuth, async (req, res, next) => {
  try {
    const dossier = await service.get(req.params.id);
    if (!dossier) return res.status(404).json({ error: 'Introuvable.' });
    if (dossier.conclusion !== 'conforme') {
      return res.status(409).json({ error: 'Rapport préalable disponible uniquement lorsque la conclusion du test labo est Conforme.' });
    }
    const resultats = await service.listResultats(req.params.id);
    const buf = await generateRapportLaboPdf({ dossier, resultats });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="rapport-test-labo-${dossier.numero || req.params.id}.pdf"`);
    res.send(buf);
  } catch (e) { next(e); }
});

// Rapport de test industriel (conformité globale) — phase 2. Disponible une fois l'essai
// industriel réalisé.
router.get('/:id/rapport-industriel.pdf', requireAuth, async (req, res, next) => {
  try {
    const dossier = await service.get(req.params.id);
    if (!dossier) return res.status(404).json({ error: 'Introuvable.' });
    if (dossier.essai_statut !== 'realise') {
      return res.status(409).json({ error: 'Rapport de conformité globale disponible une fois l\'essai industriel réalisé.' });
    }
    const resultats = await service.listResultats(req.params.id);
    const buf = await generateRapportIndustrielPdf({ dossier, resultats });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="rapport-test-industriel-${dossier.numero || req.params.id}.pdf"`);
    res.send(buf);
  } catch (e) { next(e); }
});

module.exports = router;
