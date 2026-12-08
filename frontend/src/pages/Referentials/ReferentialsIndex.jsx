import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import ReferentialPage from './ReferentialPage';
import ReferentialsSubnav from './ReferentialsSubnav';
import { useI18n } from '../../i18n/I18nContext';

// Code de la catégorie produit sélectionnée dans le formulaire (via la liste chargée). Sert aux
// `showIf` des champs produit : le « Type d'article » a été retiré (redondant avec la Catégorie),
// la visibilité conditionnelle s'appuie donc directement sur la catégorie choisie.
const selectedCategoryCode = (form, lists) =>
  (lists.categories || []).find(c => String(c.id) === String(form.category_id))?.code;

// Exporté séparément pour être réutilisé tel quel par l'ajout rapide de fournisseur depuis une
// demande d'achat (DetailPage.jsx) — même structure, mêmes champs, entity_ids inclus, que le
// référentiel complet (la case de l'entité de la demande en cours est simplement pré-cochée).
export const SUPPLIER_FIELDS = [
  { key: 'nom', labelKey: 'refx.f.nom', required: true },
  { key: 'code', labelKey: 'refx.f.code', readOnly: true, placeholderKey: 'refx.f.codeAuto' },
  { key: 'origine', labelKey: 'refx.f.origine', type: 'select', options: ['Import', 'Local'], optionNs: 'refx.origine' },
  { key: 'pays', labelKey: 'refx.f.pays' },
  { key: 'categorie', labelKey: 'refx.f.categorie' },
  { key: 'produits_offres', labelKey: 'refx.f.produits_offres' },
  { key: 'contact_nom', labelKey: 'refx.f.contact_nom' },
  { key: 'contact_email', labelKey: 'refx.f.contact_email' },
  { key: 'contact_tel', labelKey: 'refx.f.contact_tel' },
  { key: 'adresse', labelKey: 'refx.f.adresse' },
  { key: 'mode_paiement', labelKey: 'refx.f.mode_paiement' },
  { key: 'conditions_paiement', labelKey: 'refx.f.conditions_paiement' },
  { key: 'a_contrat', labelKey: 'refx.f.a_contrat', type: 'checkbox' },
  { key: 'date_engagement', labelKey: 'refx.f.date_engagement', type: 'date' },
  { key: 'devises', labelKey: 'refx.f.devises', type: 'multiCheck', options: ['GNF', 'USD', 'EUR', 'XOF'], optionNs: 'cur', default: ['GNF', 'USD', 'EUR', 'XOF'] },
  { key: 'actif', labelKey: 'refx.f.actif', type: 'checkbox', default: true },
  { key: 'commentaires', labelKey: 'refx.f.commentaires', type: 'textarea' },
  { key: 'entity_ids', labelKey: 'refx.f.entity_ids', type: 'multiEntity', defaultAll: true },
];

// Les libellés (`labelKey`, `titleKey`) et options (`optionNs`) sont des CLÉS i18n ; ReferentialPage
// les traduit (repli sur le libellé brut si absent). Les valeurs stockées (codes, slugs) ne changent pas.
const CONFIGS = {
  entities: {
    titleKey: 'refx.title.entities', endpoint: '/entities', subModuleKey: 'referentiels.entities',
    fields: [
      { key: 'code', labelKey: 'refx.f.code', type: 'select', options: ['CCG', 'SOGUIPAL', 'PBIC'], required: true },
      { key: 'nom', labelKey: 'refx.f.nom', required: true },
    ],
  },
  sites: {
    titleKey: 'refx.title.sites', endpoint: '/sites', subModuleKey: 'referentiels.sites',
    filters: ['entity_id'],
    fields: [
      { key: 'entity_id', labelKey: 'refx.f.entity_id', type: 'entitySelect', required: true },
      { key: 'nom', labelKey: 'refx.f.nom', required: true },
      { key: 'ville', labelKey: 'refx.f.ville' },
      { key: 'adresse', labelKey: 'refx.f.adresse' },
    ],
  },
  warehouses: {
    titleKey: 'refx.title.warehouses', endpoint: '/warehouses', subModuleKey: 'referentiels.warehouses',
    filters: ['site_id'],
    fields: [
      { key: 'site_id', labelKey: 'refx.f.site_id', type: 'siteSelect', required: true },
      { key: 'nom', labelKey: 'refx.f.nom', required: true },
      { key: 'code', labelKey: 'refx.f.code' },
    ],
  },
  machines: {
    titleKey: 'refx.title.machines', endpoint: '/machines', subModuleKey: 'referentiels.machines',
    filters: ['site_id', 'categorie', 'actif'],
    fields: [
      { key: 'site_id', labelKey: 'refx.f.site_id', type: 'siteSelect', required: true },
      { key: 'nom', labelKey: 'refx.f.nom', required: true },
      { key: 'code', labelKey: 'refx.f.code' },
      { key: 'categorie', labelKey: 'refx.f.categorie' },
      { key: 'calendrier_travail', labelKey: 'refx.f.calendrier_travail' },
      { key: 'capacite', labelKey: 'refx.f.capacite', type: 'number' },
      { key: 'cadence', labelKey: 'refx.f.cadence', type: 'number' },
      { key: 'temps_preparation_min', labelKey: 'refx.f.temps_preparation_min', type: 'number' },
      { key: 'temps_nettoyage_min', labelKey: 'refx.f.temps_nettoyage_min', type: 'number' },
      { key: 'cout_horaire', labelKey: 'refx.f.cout_horaire', type: 'number' },
      { key: 'date_fabrication', labelKey: 'refx.f.date_fabrication', type: 'date' },
      { key: 'date_acquisition', labelKey: 'refx.f.date_acquisition', type: 'date' },
      { key: 'actif', labelKey: 'refx.f.actif', type: 'checkbox', default: true },
      { key: 'description', labelKey: 'refx.f.description', type: 'textarea' },
      { key: 'photo', labelKey: 'refx.f.photo', type: 'photo' },
    ],
  },
  productCategories: {
    titleKey: 'refx.title.productCategories', endpoint: '/product-categories', subModuleKey: 'referentiels.product_categories',
    fields: [
      { key: 'code', labelKey: 'refx.f.code', required: true },
      { key: 'nom', labelKey: 'refx.f.nom', required: true },
    ],
  },
  businessUnits: {
    titleKey: 'refx.title.businessUnits', endpoint: '/business-units', subModuleKey: 'referentiels.business_units',
    filters: ['entity_id'],
    fields: [
      { key: 'code', labelKey: 'refx.f.code', required: true },
      { key: 'nom', labelKey: 'refx.f.nom', required: true },
      // Entité (société) de rattachement de la BU (migration 159) — pilote la cascade du filtre QHSE.
      { key: 'entity_id', labelKey: 'refx.f.entity_id', type: 'entitySelect', required: true },
      // Unité des bons de commande commerciaux. Laisser vide = BU non commandable (migration 157).
      { key: 'unite_commande', labelKey: 'refx.f.unite_commande', type: 'select', options: ['casier', 'carton', 'palette', 'sac'], optionNs: 'refx.unite_commande' },
    ],
  },
  products: {
    titleKey: 'refx.title.products', endpoint: '/products', subModuleKey: 'referentiels.products',
    // Import Excel : met à jour les produits existants dont le `code` correspond (plutôt que créer
    // des doublons) — permet de compléter en masse le conditionnement depuis un export rempli.
    importUpsertKey: 'code',
    // Un seul référentiel gère produits finis, matières premières et consommables : la distinction
    // se fait par la « Catégorie » (le champ « Type d'article », redondant, a été retiré ; le type
    // technique est dérivé de la catégorie côté serveur). Les champs propres aux matières premières
    // n'apparaissent que si la catégorie choisie est « matière première » (showIf).
    filters: ['category_id', 'business_unit_id', 'entity_ids'],
    // Champs regroupés par section (propriété `group`) pour faciliter la saisie : Identification,
    // Classement, Conditionnement & poids, Matière première, Coûts & valorisation, Seuils & gestion,
    // Disponibilité. L'ordre des champs suit l'ordre d'affichage souhaité à l'intérieur de chaque bloc.
    fields: [
      { key: 'code', group: 'refx.grp.identification', labelKey: 'refx.f.code', required: true },
      { key: 'designation', group: 'refx.grp.identification', labelKey: 'refx.f.designation', required: true },
      // Format commercial pré-rempli depuis la fin de la désignation (ex. « 200 G », « 125ml*25 »),
      // modifiable. casing:'none' pour ne pas altérer « 5L » / « 125ml*25 ». Laisser vide = auto au serveur.
      { key: 'format', group: 'refx.grp.identification', labelKey: 'refx.f.format', casing: 'none', placeholderKey: 'refx.f.formatHint' },
      { key: 'code_barres', group: 'refx.grp.identification', labelKey: 'refx.f.code_barres' },
      { key: 'category_id', group: 'refx.grp.classement', labelKey: 'refx.f.category_id', type: 'fkSelect', listKey: 'categories', required: true },
      { key: 'sous_categorie', group: 'refx.grp.classement', labelKey: 'refx.f.sous_categorie' },
      { key: 'marque', group: 'refx.grp.classement', labelKey: 'refx.f.marque' },
      { key: 'business_unit_id', group: 'refx.grp.classement', labelKey: 'refx.f.business_unit_id', type: 'fkSelect', listKey: 'businessUnits', required: true },
      { key: 'unite', group: 'refx.grp.conditionnement', labelKey: 'refx.f.unite', required: true },
      { key: 'unite_vente', group: 'refx.grp.conditionnement', labelKey: 'refx.f.unite_vente', required: true },
      // Conditionnement & poids (module Production — harmonisation en tonnes). Poids par colis (g) =
      // Poids unitaire × Quantité × (kg→1000, sinon 1). Affiché pour tout ce qui n'est pas une
      // matière première (la catégorie en décide).
      { key: 'pds_format', group: 'refx.grp.conditionnement', labelKey: 'refx.f.pds_format', type: 'number', required: true, showIf: (f, l) => selectedCategoryCode(f, l) !== 'matiere_premiere' },
      { key: 'pds_unites_par_colis', group: 'refx.grp.conditionnement', labelKey: 'refx.f.pds_unites_par_colis', type: 'number', required: true, showIf: (f, l) => selectedCategoryCode(f, l) !== 'matiere_premiere' },
      { key: 'pds_unite', group: 'refx.grp.conditionnement', labelKey: 'refx.f.pds_unite', type: 'select', options: ['g', 'ml', 'kg'], required: true, showIf: (f, l) => selectedCategoryCode(f, l) !== 'matiere_premiere' },
      { key: 'poids_unitaire_g', group: 'refx.grp.conditionnement', labelKey: 'refx.f.poids_unitaire_g', type: 'computed', suffix: ' g', required: true,
        compute: (f) => { const fmt = Number(f.pds_format); const u = Number(f.pds_unites_par_colis); if (!fmt || !u) return null; return fmt * u * (f.pds_unite === 'kg' ? 1000 : 1); },
        showIf: (f, l) => selectedCategoryCode(f, l) !== 'matiere_premiere' },
      // Champs spécifiques matières premières (production / consommation) : visibles si la catégorie
      // choisie est « matière première ».
      { key: 'unite_conso', group: 'refx.grp.matiere', labelKey: 'refx.f.unite_conso', showIf: (f, l) => selectedCategoryCode(f, l) === 'matiere_premiere' },
      { key: 'coef_conversion', group: 'refx.grp.matiere', labelKey: 'refx.f.coef_conversion', type: 'number', showIf: (f, l) => selectedCategoryCode(f, l) === 'matiere_premiere' },
      { key: 'fournisseur_principal_id', group: 'refx.grp.matiere', labelKey: 'refx.f.fournisseur_principal_id', type: 'fkSelect', listKey: 'suppliers', showIf: (f, l) => selectedCategoryCode(f, l) === 'matiere_premiere' },
      // Coûts & valorisation.
      { key: 'cout_standard', group: 'refx.grp.valorisation', labelKey: 'refx.f.cout_standard', type: 'number', required: true },
      { key: 'prix_vente_ht', group: 'refx.grp.valorisation', labelKey: 'refx.f.prix_vente_ht', type: 'number' },
      { key: 'methode_valorisation', group: 'refx.grp.valorisation', labelKey: 'refx.f.methode_valorisation', type: 'select', options: ['cmp', 'cout_standard', 'dernier_achat'], optionNs: 'refx.valo', default: 'cmp' },
      // Seuils & gestion.
      { key: 'seuil_alerte_stock', group: 'refx.grp.stocks', labelKey: 'refx.f.seuil_alerte_stock', type: 'number' },
      { key: 'stock_securite', group: 'refx.grp.stocks', labelKey: 'refx.f.stock_securite', type: 'number' },
      { key: 'seuil_max', group: 'refx.grp.stocks', labelKey: 'refx.f.seuil_max', type: 'number' },
      { key: 'delai_reappro_jours', group: 'refx.grp.stocks', labelKey: 'refx.f.delai_reappro_jours', type: 'number' },
      { key: 'gere_par_lot', group: 'refx.grp.stocks', labelKey: 'refx.f.gere_par_lot', type: 'checkbox' },
      { key: 'gere_peremption', group: 'refx.grp.stocks', labelKey: 'refx.f.gere_peremption', type: 'checkbox' },
      { key: 'duree_conservation_jours', group: 'refx.grp.stocks', labelKey: 'refx.f.duree_conservation_jours', type: 'number', required: true, showIf: { field: 'gere_peremption', equals: true } },
      { key: 'entity_ids', group: 'refx.grp.disponibilite', labelKey: 'refx.f.entity_ids', type: 'multiEntity' },
    ],
  },
  suppliers: {
    titleKey: 'refx.title.suppliers', endpoint: '/suppliers', subModuleKey: 'referentiels.suppliers',
    filters: ['origine', 'categorie', 'actif', 'entity_ids'],
    fields: SUPPLIER_FIELDS,
  },
};

const NAV = [
  ['entities', 'refx.nav.entities'], ['sites', 'refx.nav.sites'], ['warehouses', 'refx.nav.warehouses'], ['machines', 'refx.nav.machines'],
  ['products', 'refx.nav.products'], ['productCategories', 'refx.nav.productCategories'],
  ['businessUnits', 'refx.nav.businessUnits'], ['suppliers', 'refx.nav.suppliers'],
];

// Réutilisé par ReferentialsSubnav.jsx (partagé avec Employees/ListPage.jsx) pour construire la
// barre d'onglets sans dupliquer la liste des référentiels et leur sous-module. Le 2e élément est
// une CLÉ i18n de libellé d'onglet.
export const REFERENTIAL_NAV = NAV.map(([key, labelKey]) => [key, labelKey, CONFIGS[key].subModuleKey]);

export default function ReferentialsIndex() {
  const { type } = useParams();
  const { user } = useAuth();
  const { t } = useI18n();
  const [entities, setEntities] = useState([]);
  const [sites, setSites] = useState([]);
  const [categories, setCategories] = useState([]);
  const [businessUnits, setBusinessUnits] = useState([]);
  const [suppliers, setSuppliers] = useState([]);

  useEffect(() => {
    client.get('/entities').then(res => setEntities(res.data));
    client.get('/sites').then(res => setSites(res.data));
    client.get('/product-categories').then(res => setCategories(res.data));
    client.get('/business-units').then(res => setBusinessUnits(res.data));
    client.get('/suppliers').then(res => setSuppliers(res.data)).catch(() => {});
  }, []);

  const allowedNav = NAV.filter(([key]) => hasSubModuleLevel(user, CONFIGS[key].subModuleKey));
  const showEmployeesTab = hasSubModuleLevel(user, 'rh');

  if (allowedNav.length === 0 && !showEmployeesTab) return <p>{t('refx.noneGranted')}</p>;

  const config = CONFIGS[type];
  const canAccessCurrent = config && hasSubModuleLevel(user, config.subModuleKey);
  if (!canAccessCurrent) {
    return <Navigate to={allowedNav.length > 0 ? `/referentials/${allowedNav[0][0]}` : '/employees'} replace />;
  }

  // Injecte les optionLabels traduits pour les selects porteurs d'un `optionNs` (les libellés de
  // champ sont traduits par ReferentialPage via `labelKey`).
  const tFields = config.fields.map(f => (f.optionNs && f.options
    ? { ...f, optionLabels: Object.fromEntries(f.options.map(o => [o, t(`${f.optionNs}.${o}`)])) }
    : f));

  return (
    <div>
      <ReferentialsSubnav />
      <ReferentialPage
        key={type} title={t(config.titleKey)} endpoint={config.endpoint} fields={tFields}
        filters={config.filters || []}
        entities={entities} sites={sites} lists={{ categories, businessUnits, suppliers }}
        canAdd={hasSubModuleLevel(user, config.subModuleKey, 'ajout')}
        canEdit={hasSubModuleLevel(user, config.subModuleKey, 'edition')}
        importUpsertKey={config.importUpsertKey || null}
      />
    </div>
  );
}
