const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModuleWrite } = require('../../middleware/permissions');
const service = require('./qhse.mpem.receptions.service');
const notify = require('./qhse.mpem.notify');
const { generateLotFichePdf, generateReceptionRapportPdf } = require('./qhse.mpem.reception.pdf');

// Volet B — réceptions & contrôle par lot. Lecture ouverte à tout authentifié ;
// écriture par niveau sur le sous-module 'qhse.mpem_reception'.
const router = express.Router();
const { create: requireCreate, edit: requireEdit } = requireSubModuleWrite('qhse.mpem_reception');

// Vérification de qualification (pour l'alerte à la saisie d'un lot).
router.get('/qualification', requireAuth, async (req, res, next) => {
  try { res.json(await service.qualification(req.query.supplier_id, req.query.article_id)); } catch (e) { next(e); }
});

router.get('/', requireAuth, async (req, res, next) => {
  try { res.json(await service.list({ statut: req.query.statut, business_unit_id: req.query.business_unit_id })); } catch (e) { next(e); }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const row = await service.get(req.params.id);
    if (!row) return res.status(404).json({ error: 'Introuvable.' });
    res.json(row);
  } catch (e) { next(e); }
});

// Rapport global de la réception (tous les lots) en PDF.
router.get('/:id/rapport.pdf', requireAuth, async (req, res, next) => {
  try {
    const rec = await service.get(req.params.id);
    if (!rec) return res.status(404).json({ error: 'Introuvable.' });
    const buf = await generateReceptionRapportPdf({ rec });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="rapport-reception-${rec.numero || req.params.id}.pdf"`);
    res.send(buf);
  } catch (e) { next(e); }
});

// Fiche de contrôle d'un lot en PDF.
router.get('/:id/lots/:lotId/fiche.pdf', requireAuth, async (req, res, next) => {
  try {
    const rec = await service.get(req.params.id);
    if (!rec) return res.status(404).json({ error: 'Introuvable.' });
    const lot = (rec.lots || []).find((l) => String(l.id) === String(req.params.lotId));
    if (!lot) return res.status(404).json({ error: 'Lot introuvable.' });
    const buf = await generateLotFichePdf({ rec, lot });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="fiche-lot-${lot.numero_lot_fournisseur || lot.id}.pdf"`);
    res.send(buf);
  } catch (e) { next(e); }
});

router.post('/', requireAuth, requireCreate, async (req, res, next) => {
  try { res.status(201).json(await service.create(req.body || {}, req.user && req.user.id)); } catch (e) { next(e); }
});

router.put('/:id', requireAuth, requireEdit, async (req, res, next) => {
  try {
    const row = await service.update(req.params.id, req.body || {});
    if (!row) return res.status(404).json({ error: 'Introuvable.' });
    res.json(row);
  } catch (e) { next(e); }
});

router.delete('/:id', requireAuth, requireEdit, async (req, res, next) => {
  try { await service.remove(req.params.id); res.json({ ok: true }); } catch (e) { next(e); }
});

// Lots (fiches de contrôle)
router.post('/:id/lots', requireAuth, requireEdit, async (req, res, next) => {
  try {
    const actorId = req.user && req.user.id;
    const lot = await service.addLot(req.params.id, req.body || {});
    res.status(201).json(lot);
    // Alerte « référence non qualifiée » si la réf. du lot n'est pas qualifiée pour ce fournisseur.
    (async () => {
      const rec = await service.get(req.params.id);
      if (!rec) return;
      const q = await service.qualification(rec.supplier_id, lot.article_id);
      if (!q.qualifie) {
        const full = (rec.lots || []).find((x) => x.id === lot.id) || lot;
        await notify.lotNonQualifie(rec, full, actorId);
      }
    })().catch(() => {});
  } catch (e) { next(e); }
});

router.put('/lots/:lotId', requireAuth, requireEdit, async (req, res, next) => {
  try {
    const actorId = req.user && req.user.id;
    const row = await service.updateLot(req.params.lotId, req.body || {}, actorId);
    if (!row) return res.status(404).json({ error: 'Introuvable.' });
    res.json(row);
    // Alerte « lot bloqué / rejeté » sur décision défavorable (best-effort).
    if (row.decision === 'bloque' || row.decision === 'rejete') {
      (async () => {
        const rec = await service.get(row.reception_id);
        if (!rec) return;
        const full = (rec.lots || []).find((x) => x.id === row.id) || row;
        await notify.lotDecision(rec, full, actorId);
      })().catch(() => {});
    }
  } catch (e) {
    if (e.status) return res.status(e.status).json({ error: e.message });
    next(e);
  }
});

router.delete('/lots/:lotId', requireAuth, requireEdit, async (req, res, next) => {
  try { await service.removeLot(req.params.lotId); res.json({ ok: true }); } catch (e) { next(e); }
});

module.exports = router;
