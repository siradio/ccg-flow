// Miroir léger du catalogue backend (backend/src/config/modules.js) — seule la structure (quelles
// clés de sous-module existent sous quel module) est nécessaire côté frontend, pour dériver la
// visibilité des liens de navigation (voir hasModuleAccess dans AuthContext.jsx). Le catalogue
// complet avec labels est chargé depuis GET /users/sub-module-catalog pour l'écran
// Admin > Utilisateurs uniquement (réservé au super_admin côté API).
//
// Un module absent d'ici, ou présent avec un tableau vide, est lui-même l'unité accordable (sa
// clé sert directement de sub_module_key) — même règle que côté backend.
export const MODULE_SUB_KEYS = {
  stock: [
    'stock.tableau_bord', 'stock.releve_jour', 'stock.saisie', 'stock.consultation',
    'stock.inventaires', 'stock.transferts', 'stock.valorisation', 'stock.referentiels', 'stock.import',
  ],
  logistique: [
    'logistique.parc', 'logistique.missions', 'logistique.checklists',
    'logistique.maintenance', 'logistique.accidents', 'logistique.suivi',
  ],
  production: ['production.releve', 'production.suivi'],
  commerce: [
    'commerce.tableau_bord', 'commerce.versements', 'commerce.objectifs',
    'commerce.commerciaux', 'commerce.commissions', 'commerce.rapports', 'commerce.parametres',
  ],
  kpi: ['kpi.global', 'kpi.achats', 'kpi.rh', 'kpi.stock'],
  comptabilite: ['comptabilite.achats', 'comptabilite.bdc'],
  dsi: [
    'dsi.support', 'dsi.dashboard', 'dsi.parc', 'dsi.affectations', 'dsi.maintenance', 'dsi.tickets',
    'dsi.activites', 'dsi.projets', 'dsi.risques', 'dsi.rapports', 'dsi.referentiels', 'dsi.licences',
  ],
  // Module QHSE — s'étoffe au fil des lots (Lot 0 : référentiels ; Lot 1 : analyses labo ;
  // Lot 2 : contrôles production + échantillonnage ; Lot 3 : non-conformités + libération ;
  // Lot 4 : contrôle expéditions + tableau de bord).
  qhse: ['qhse.labo', 'qhse.production', 'qhse.sampling', 'qhse.nc', 'qhse.liberation', 'qhse.expeditions', 'qhse.dashboard', 'qhse.complaints', 'qhse.supplier_eval', 'qhse.equipment', 'qhse.audits', 'qhse.hygiene', 'qhse.sst_risks', 'qhse.sst_accidents', 'qhse.documents', 'qhse.actions', 'qhse.referentiels'],
  rapports_hebdo: ['rapports_hebdo.saisie', 'rapports_hebdo.synthese', 'rapports_hebdo.dashboard'],
  referentiels: [
    'referentiels.entities', 'referentiels.sites', 'referentiels.warehouses', 'referentiels.machines',
    'referentiels.products', 'referentiels.product_categories', 'referentiels.business_units', 'referentiels.suppliers',
    'referentiels.prix',
  ],
};
