const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModule } = require('../../middleware/permissions');
const service = require('./kpi.service');

const router = express.Router();
router.use(requireAuth);

router.get('/achats', requireSubModule('kpi.achats'), async (req, res, next) => {
  try { res.json(await service.getAchatsKpi(req.query.business_unit_id || null)); }
  catch (e) { next(e); }
});

router.get('/rh', requireSubModule('kpi.rh'), async (req, res, next) => {
  try {
    const truthy = (v) => v === '1' || v === 'true';
    res.json(await service.getRhKpi({
      inclureInactifs: truthy(req.query.inclureInactifs),
      inclureStagiaires: truthy(req.query.inclureStagiaires),
    }));
  } catch (e) { next(e); }
});

router.get('/stock', requireSubModule('kpi.stock'), async (req, res, next) => {
  try { res.json(await service.getStockKpi()); }
  catch (e) { next(e); }
});

router.get('/qhse', requireSubModule('qhse.dashboard'), async (req, res, next) => {
  try { res.json(await service.getQhseKpi()); }
  catch (e) { next(e); }
});

module.exports = router;
