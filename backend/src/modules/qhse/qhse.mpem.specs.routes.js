const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModuleWrite } = require('../../middleware/permissions');
const service = require('./qhse.mpem.specs.service');

// Spécifications / plans de contrôle MP-EM. Lecture ouverte à tout authentifié ;
// écriture par niveau sur le sous-module 'qhse.mpem_ref'.
const router = express.Router();
const { create: requireCreate, edit: requireEdit } = requireSubModuleWrite('qhse.mpem_ref');

// Liste par article : /specs?article_id=123
router.get('/', requireAuth, async (req, res, next) => {
  try {
    if (!req.query.article_id) return res.json([]);
    res.json(await service.listByArticle(req.query.article_id));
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
    res.status(201).json(await service.create(req.body || {}));
  } catch (e) { next(e); }
});

router.put('/:id', requireAuth, requireEdit, async (req, res, next) => {
  try {
    const row = await service.update(req.params.id, req.body || {});
    if (!row) return res.status(404).json({ error: 'Introuvable.' });
    res.json(row);
  } catch (e) { next(e); }
});

// Remplace l'ensemble des paramètres de la spécification.
router.put('/:id/params', requireAuth, requireEdit, async (req, res, next) => {
  try {
    res.json(await service.saveParams(req.params.id, req.body && req.body.params));
  } catch (e) { next(e); }
});

router.delete('/:id', requireAuth, requireEdit, async (req, res, next) => {
  try {
    await service.remove(req.params.id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
