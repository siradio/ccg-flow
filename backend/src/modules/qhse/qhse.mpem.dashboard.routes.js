const express = require('express');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModule } = require('../../middleware/permissions');
const service = require('./qhse.mpem.dashboard.service');

// Tableau de bord MP/EM — lecture réservée aux porteurs du sous-module 'qhse.mpem_dashboard'.
const router = express.Router();

router.get('/', requireAuth, requireSubModule('qhse.mpem_dashboard'), async (req, res, next) => {
  try { res.json(await service.stats({ business_unit_id: req.query.business_unit_id })); } catch (e) { next(e); }
});

module.exports = router;
