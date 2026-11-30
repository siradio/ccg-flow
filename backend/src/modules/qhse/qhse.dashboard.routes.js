// Module QHSE — Lot 4. Route du tableau de bord (lecture seule, gatée sur `qhse.dashboard`).
const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModule } = require('../../middleware/permissions');
const service = require('./qhse.dashboard.service');

const router = express.Router();
router.use(requireAuth);

// Filtres (optionnels) du tableau de bord : période (du/au), entité, business unit.
function parseFilters(q) {
  const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  const posInt = (v) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
  return {
    from: isDate(q.date_from) ? String(q.date_from).slice(0, 10) : null,
    to: isDate(q.date_to) ? String(q.date_to).slice(0, 10) : null,
    entityId: posInt(q.entity_id),
    businessUnitId: posInt(q.business_unit_id),
  };
}

router.get('/', requireSubModule('qhse.dashboard'), async (req, res, next) => {
  try { res.json(await service.getDashboard(parseFilters(req.query))); } catch (e) { next(e); }
});

module.exports = router;
