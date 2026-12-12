const express = require('express');
const { simpleCrudRouter } = require('../referentials/crud.factory');

// Module QHSE — Contrôle & analyse des MP/EM. Agrégateur des référentiels (Lot 0) :
// méthodes, unités, criticité, articles MP/EM, et les spécifications / plans de contrôle.
// Monté sur /api/qhse/mpem. Sous-module de permission : 'qhse.mpem_ref'.
const SUB = 'qhse.mpem_ref';
const router = express.Router();

router.use('/methodes', simpleCrudRouter({
  table: 'qhse_mpem_methodes', columns: ['libelle', 'actif'], orderBy: 'libelle', subModuleKey: SUB,
}));

router.use('/unites', simpleCrudRouter({
  table: 'qhse_mpem_unites', columns: ['libelle', 'actif'], orderBy: 'libelle', subModuleKey: SUB,
}));

router.use('/criticite', simpleCrudRouter({
  table: 'qhse_mpem_criticite',
  columns: ['code', 'libelle', 'essai_obligatoire', 'ordre', 'actif'],
  orderBy: 'ordre, libelle', subModuleKey: SUB,
}));

router.use('/articles', simpleCrudRouter({
  table: 'qhse_mpem_articles',
  columns: ['code', 'designation', 'categorie', 'famille', 'reference_commerciale', 'unite_id', 'criticite_id', 'actif'],
  orderBy: 'designation', subModuleKey: SUB,
}));

router.use('/specs', require('./qhse.mpem.specs.routes'));
router.use('/dossiers', require('./qhse.mpem.dossiers.routes'));
router.use('/receptions', require('./qhse.mpem.receptions.routes'));
router.use('/dashboard', require('./qhse.mpem.dashboard.routes'));

module.exports = router;
