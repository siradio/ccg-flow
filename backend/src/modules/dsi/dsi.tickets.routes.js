const express = require('express');
const multer = require('multer');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModule } = require('../../middleware/permissions');
const { setSafeDownloadHeaders } = require('../../utils/safeDownload');
const { all } = require('../../db');
const repo = require('./dsi.tickets.repository');
const svc = require('./dsi.tickets.service');
const attSvc = require('./dsi.attachments.service');

const router = express.Router();
router.use(requireAuth);
const canView = requireSubModule('dsi.tickets', 'consultation');
const canEdit = requireSubModule('dsi.tickets', 'edition');
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

function parseFilters(q) {
  return {
    q: q.q || null, statut: q.statut || null, open: q.open === 'true', nature: q.nature || null,
    priorityId: q.priority_id || null, categoryId: q.category_id || null,
    technicianId: q.technician_id || null, entityId: q.entity_id || null,
    businessUnitId: q.business_unit_id || null,
    equipmentId: q.equipment_id || null, demandeurId: q.demandeur_id || null,
    page: q.page ? Number(q.page) : 1, pageSize: q.pageSize ? Number(q.pageSize) : 20,
  };
}

router.get('/stats', canView, async (req, res, next) => {
  try { res.json(await repo.stats(parseFilters(req.query))); } catch (e) { next(e); }
});

// Utilisateurs assignables comme technicien (liste légère, gâtée par le module Tickets).
router.get('/users', canView, async (req, res, next) => {
  try {
    res.json(await all(`SELECT u.id, TRIM(CONCAT(u.prenom,' ',u.nom)) AS nom, TRIM(CONCAT(u.prenom,' ',u.nom,' ',COALESCE(e.matricule,''))) AS search FROM users u LEFT JOIN employees e ON e.id=u.employee_id WHERE u.actif = true ORDER BY u.nom, u.prenom`));
  } catch (e) { next(e); }
});

router.get('/', canView, async (req, res, next) => {
  try {
    const data = await repo.list(parseFilters(req.query));
    res.json({ ...data, items: data.items.map(svc.withSla) });
  } catch (e) { next(e); }
});

router.get('/:id', canView, async (req, res, next) => {
  try {
    const t = await repo.getById(Number(req.params.id));
    if (!t) return res.status(404).json({ error: 'Ticket introuvable.' });
    res.json({ ...svc.withSla(t), events: await repo.events(t.id), attachments: await attSvc.list(t.id) });
  } catch (e) { next(e); }
});

// ── Pièces jointes du ticket (requête) ──────────────────────────────────────
// Consultation/téléchargement : niveau « consultation » du sous-module tickets. Ajout/suppression :
// niveau « édition ». Le téléchargement est borné au couple (ticket, pièce jointe) → anti-IDOR.
router.get('/:id/attachments', canView, async (req, res, next) => {
  try { res.json(await attSvc.list(Number(req.params.id))); } catch (e) { next(e); }
});
router.post('/:id/attachments', canEdit, upload.single('file'), async (req, res, next) => {
  try { res.status(201).json(await attSvc.upload(Number(req.params.id), req.file, req.user.id)); } catch (e) { next(e); }
});
router.get('/:id/attachments/:attId', canView, async (req, res, next) => {
  try {
    const a = await attSvc.getForDownload(Number(req.params.attId), Number(req.params.id));
    setSafeDownloadHeaders(res, a.mimetype, a.filename);
    res.send(a.content);
  } catch (e) { next(e); }
});
router.delete('/:id/attachments/:attId', canEdit, async (req, res, next) => {
  try { res.json(await attSvc.remove(Number(req.params.attId), Number(req.params.id), req.user.id)); } catch (e) { next(e); }
});

router.post('/', canEdit, async (req, res, next) => {
  try { res.status(201).json(await svc.create(req.user, req.body || {})); } catch (e) { next(e); }
});
router.put('/:id', canEdit, async (req, res, next) => {
  try { res.json(await svc.update(req.user, Number(req.params.id), req.body || {})); } catch (e) { next(e); }
});
router.post('/:id/assign', canEdit, async (req, res, next) => {
  try { res.json(await svc.assign(req.user, Number(req.params.id), req.body?.technician_id)); } catch (e) { next(e); }
});
router.post('/:id/status', canEdit, async (req, res, next) => {
  try { res.json(await svc.setStatus(req.user, Number(req.params.id), req.body?.statut, req.body?.comment)); } catch (e) { next(e); }
});
router.post('/:id/comment', canEdit, async (req, res, next) => {
  try { res.json(await svc.comment(req.user, Number(req.params.id), req.body?.comment, req.body?.visibilite || 'interne')); } catch (e) { next(e); }
});
// Suppression d'un incident — réservée à la DSI (niveau édition du sous-module tickets).
router.delete('/:id', canEdit, async (req, res, next) => {
  try { res.json(await svc.remove(req.user, Number(req.params.id))); } catch (e) { next(e); }
});

module.exports = router;
