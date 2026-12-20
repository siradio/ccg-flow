// Catalogue des modules/sous-modules auxquels un utilisateur peut se voir accorder l'accès
// (couche indépendante des rôles métier du workflow Achat — voir SPEC.md §2.3). Source de vérité
// unique : le frontend ne redéclare jamais cette liste (voir AuthContext.jsx/Users.jsx).
//
// Règle : un module avec `subModules` vide EST lui-même l'unité accordable (sa `key` sert
// directement de `sub_module_key`) ; un module avec des sous-modules n'est JAMAIS directement
// accordable, seuls ses sous-modules le sont. Ajouter un futur module (Logistique, QHSE,
// Commercial, Immobilisations, Production...) = ajouter une entrée ici + câbler ses routes sur
// requireSubModule(...) dans permissions.js — aucun autre changement structurel nécessaire.
const MODULES = [
  { key: 'achats', label: "Demandes d'achat", subModules: [] },
  // Cockpit (vue exécutive DG) — agrège stock, production, logistique, achats. Clé 'direction'
  // conservée (compat. des octrois existants) ; seul le libellé affiché devient « Cockpit ».
  { key: 'direction', label: 'Cockpit', subModules: [] },
  {
    key: 'stock', label: 'Stock',
    subModules: [
      // Nouveau module Stock (refonte — grand livre de mouvements). Voir feature/refonte-module-stock.
      { key: 'stock.tableau_bord', label: 'Tableau de bord Stock' },
      { key: 'stock.releve_jour', label: 'Relevé du jour (produits finis)' },
      { key: 'stock.saisie', label: 'Saisie des mouvements' },
      { key: 'stock.consultation', label: 'Consultation & stock actuel' },
      { key: 'stock.inventaires', label: 'Inventaires' },
      { key: 'stock.transferts', label: 'Transferts' },
      { key: 'stock.valorisation', label: 'Valorisation' },
      { key: 'stock.referentiels', label: 'Référentiels Stock' },
      { key: 'stock.import', label: 'Import des mouvements' },
    ],
  },
  {
    key: 'kpi', label: 'KPI',
    subModules: [
      { key: 'kpi.global', label: 'Vue globale (tous domaines)' },
      { key: 'kpi.achats', label: 'KPI Achats' },
      { key: 'kpi.rh', label: 'KPI RH' },
      { key: 'kpi.stock', label: 'KPI Stock' },
    ],
  },
  // Deviendra sous-modulé (Personnel / Congés & absences / Évaluation) quand ces écrans existeront
  // réellement — pas avant, pour ne pas exposer dans l'admin des cases à cocher menant à du vide.
  {
    key: 'logistique', label: 'Logistique',
    subModules: [
      { key: 'logistique.parc', label: 'Parc (véhicules)' },
      { key: 'logistique.missions', label: 'Missions' },
      { key: 'logistique.checklists', label: 'Checklists chauffeurs' },
      { key: 'logistique.maintenance', label: 'Pannes, garages & réparations' },
      { key: 'logistique.carburant', label: 'Carburant (pleins, conso, fraude)' },
      { key: 'logistique.accidents', label: 'Accidents' },
      { key: 'logistique.suivi', label: 'Cartographie / suivi GPS' },
      { key: 'logistique.depenses', label: 'Autorisations de dépense' },
    ],
  },
  // Module Production — démarre avec le relevé de production journalière ; s'enrichira (planification,
  // ordres de fabrication, rendement, OEE…) au fur et à mesure de l'expression du besoin.
  {
    key: 'production', label: 'Production',
    subModules: [
      { key: 'production.releve', label: 'Relevé de production journalière' },
      { key: 'production.suivi', label: 'Suivi de production' },
    ],
  },
  { key: 'rh', label: 'RH (Employés)', subModules: [] },
  // Module Commerce — démarre avec les versements commerciaux (remplace 2 fichiers Excel) ;
  // s'enrichira (clients, commandes, ventes, tarifs…). Réutilise BU/produits/employés existants.
  {
    key: 'commerce', label: 'Commerce',
    subModules: [
      { key: 'commerce.tableau_bord', label: 'Tableau de bord commercial' },
      { key: 'commerce.versements', label: 'Versements commerciaux' },
      { key: 'commerce.commandes', label: 'Bons de commande' },
      { key: 'commerce.objectifs', label: 'Objectifs commerciaux' },
      { key: 'commerce.commerciaux', label: 'Commerciaux' },
      { key: 'commerce.commissions', label: 'Commissions' },
      { key: 'commerce.rapports', label: 'Rapports commerciaux' },
      { key: 'commerce.parametres', label: 'Paramètres Commerce' },
    ],
  },
  // Module Comptabilité — fondation du futur logiciel comptable intégré. Démarre par le TRAITEMENT
  // comptable des documents métier (V1 : bons de commande issus des Achats). Niveaux : consultation
  // = voir la file de travail ; edition = prendre en charge + marquer traité.
  {
    key: 'comptabilite', label: 'Comptabilité',
    subModules: [
      { key: 'comptabilite.achats', label: 'Traitement — Achats (BDC fournisseur)' },
      { key: 'comptabilite.bdc', label: 'Traitement — Bons de commande (commercial)' },
    ],
  },
  // Module DSI — pilotage du Département des Systèmes d'Information : parc (ITAM), affectations,
  // maintenance, tickets/SLA (ITSM), activités, projets, risques, dashboard et reporting Direction.
  // Réutilise entités/sites/BU/employés, pièces jointes, notifications, audit et UI existants.
  {
    key: 'dsi', label: 'DSI',
    subModules: [
      { key: 'dsi.support', label: 'Espace salarié (signaler un incident, mon matériel)' },
      { key: 'dsi.dashboard', label: 'Tableau de bord DSI' },
      { key: 'dsi.parc', label: 'Parc informatique' },
      { key: 'dsi.affectations', label: 'Affectations' },
      { key: 'dsi.maintenance', label: 'Maintenance' },
      { key: 'dsi.tickets', label: 'Tickets & incidents' },
      { key: 'dsi.activites', label: 'Activités DSI' },
      { key: 'dsi.projets', label: 'Projets IT' },
      { key: 'dsi.risques', label: 'Risques IT' },
      { key: 'dsi.rapports', label: 'Rapports DSI' },
      { key: 'dsi.referentiels', label: 'Référentiels DSI' },
      { key: 'dsi.licences', label: 'Gestion des licences' },
    ],
  },
  // Module QHSE — Qualité, Hygiène, Sécurité, Environnement + laboratoire (LIMS). Démarre par le
  // socle Lot 0 (référentiels labo) ; les sous-modules (analyses, échantillonnage, contrôles,
  // non-conformités, libération, expédition, dashboard) s'ajoutent au fil des lots — on ne déclare
  // ici que ceux qui ont réellement un écran, pour ne pas exposer de cases vides dans l'admin.
  {
    key: 'qhse', label: 'QHSE',
    subModules: [
      { key: 'qhse.labo', label: 'Analyses de laboratoire' },
      { key: 'qhse.production', label: 'Contrôles de production' },
      { key: 'qhse.sampling', label: 'Échantillonnage en ligne' },
      { key: 'qhse.nc', label: 'Non-conformités / CAPA' },
      { key: 'qhse.liberation', label: 'Libération des lots' },
      { key: 'qhse.expeditions', label: 'Contrôle des expéditions' },
      { key: 'qhse.dashboard', label: 'Tableau de bord QHSE' },
      { key: 'qhse.complaints', label: 'Réclamations clients' },
      { key: 'qhse.supplier_eval', label: 'Évaluation des fournisseurs' },
      { key: 'qhse.supplier_complaints', label: 'Réclamations fournisseur' },
      { key: 'qhse.equipment', label: 'Équipements de mesure (métrologie)' },
      { key: 'qhse.audits', label: 'Audits' },
      { key: 'qhse.hygiene', label: 'Hygiène — inspections' },
      { key: 'qhse.sst_risks', label: 'SST — risques professionnels' },
      { key: 'qhse.sst_accidents', label: 'SST — accidents / incidents' },
      { key: 'qhse.documents', label: 'Maîtrise documentaire (GED)' },
      { key: 'qhse.actions', label: "Plan d'actions QHSE (registre transverse)" },
      { key: 'qhse.referentiels', label: 'Référentiels QHSE (analyses, paramètres, milieux, germes)' },
      { key: 'qhse.mpem_ref', label: 'Contrôle MP/EM — référentiels & plans de contrôle' },
      { key: 'qhse.mpem_qualif', label: 'Contrôle MP/EM — qualification fournisseurs (volet A)' },
      { key: 'qhse.mpem_reception', label: 'Contrôle MP/EM — contrôle à réception (volet B)' },
      { key: 'qhse.mpem_dashboard', label: 'Contrôle MP/EM — tableau de bord' },
    ],
  },
  {
    key: 'rapports_hebdo', label: 'Rapport hebdomadaire BU',
    subModules: [
      { key: 'rapports_hebdo.saisie', label: 'Saisie du rapport (par BU)' },
      { key: 'rapports_hebdo.synthese', label: 'Synthèse groupe & vision transverse (Direction)' },
      { key: 'rapports_hebdo.dashboard', label: 'Dashboard de pilotage (indicateurs transverses)' },
    ],
  },
  { key: 'liens', label: 'Liens utiles', subModules: [] },
  {
    key: 'referentiels', label: 'Référentiels',
    subModules: [
      { key: 'referentiels.entities', label: 'Entités' },
      { key: 'referentiels.sites', label: 'Sites' },
      { key: 'referentiels.warehouses', label: 'Entrepôts' },
      { key: 'referentiels.machines', label: 'Machines' },
      { key: 'referentiels.products', label: 'Produits' },
      { key: 'referentiels.product_categories', label: 'Catégories de produits' },
      { key: 'referentiels.business_units', label: 'Business Units' },
      { key: 'referentiels.suppliers', label: 'Fournisseurs' },
      { key: 'referentiels.prix', label: 'Historique des prix' },
    ],
  },
];

// Liste à plat de toutes les clés réellement accordables (feuilles de l'arbre ci-dessus), pour
// validation côté API (voir users.routes.js).
function flattenSubModuleKeys(modules) {
  return modules.flatMap(m => (m.subModules.length ? m.subModules.map(sm => sm.key) : [m.key]));
}

const SUB_MODULE_KEYS = flattenSubModuleKeys(MODULES);

module.exports = { MODULES, SUB_MODULE_KEYS, flattenSubModuleKeys };
