const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModuleWrite } = require('../../middleware/permissions');
const service = require('./qhse.mpem.dossiers.service');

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
    res.status(201).json(await service.create(req.body || {}, req.user && req.user.id));
  } catch (e) { next(e); }
});

router.put('/:id', requireAuth, requireEdit, async (req, res, next) => {
  try {
    const row = await service.update(req.params.id, req.body || {}, req.user && req.user.id);
    if (!row) return res.status(404).json({ error: 'Introuvable.' });
    res.json(row);
  } catch (e) { next(e); }
});

router.delete('/:id', requireAuth, requireEdit, async (req, res, next) => {
  try {
    await service.remove(req.params.id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
