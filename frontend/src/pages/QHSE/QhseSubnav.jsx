import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import GroupedSubnav from '../../components/GroupedSubnav';

// Sous-navigation QHSE à DEUX niveaux : 7 familles (niveau 1, couleur = domaine), chacune regroupant
// ses onglets (niveau 2). Objectif : séparer clairement Produit fini / MP & Emballages / SST, qui
// étaient noyés dans une rangée unique d'une vingtaine d'onglets. Chaque onglet = un sous-module.
const GROUPS = [
  { key: 'pilotage', labelKey: 'qhse.grp.pilotage', color: '#6366f1', items: [
    { to: '/qhse/tableau-de-bord', sub: 'qhse.dashboard', key: 'qhse.nav.dashboard', end: true },
  ] },
  { key: 'pf', labelKey: 'qhse.grp.pf', color: '#0f766e', items: [
    { to: '/qhse/analyses', sub: 'qhse.labo', key: 'qhse.nav.analyses' },
    { to: '/qhse/production', sub: 'qhse.production', key: 'qhse.nav.production' },
    { to: '/qhse/echantillonnage', sub: 'qhse.sampling', key: 'qhse.nav.sampling' },
    { to: '/qhse/liberation', sub: 'qhse.liberation', key: 'qhse.nav.liberation' },
    { to: '/qhse/expeditions', sub: 'qhse.expeditions', key: 'qhse.nav.expeditions' },
  ] },
  { key: 'mpem', labelKey: 'qhse.grp.mpem', color: '#3b6d11', items: [
    { to: '/qhse/mpem/tableau-de-bord', sub: 'qhse.mpem_dashboard', key: 'qhse.nav.mpemDash' },
    { to: '/qhse/mpem', sub: 'qhse.mpem_ref', key: 'qhse.nav.mpem', end: true },
    { to: '/qhse/mpem/qualif', sub: 'qhse.mpem_qualif', key: 'qhse.nav.mpemQualif' },
    { to: '/qhse/mpem/reception', sub: 'qhse.mpem_reception', key: 'qhse.nav.mpemReception' },
  ] },
  { key: 'nc', labelKey: 'qhse.grp.nc', color: '#854f0b', items: [
    { to: '/qhse/non-conformites', sub: 'qhse.nc', key: 'qhse.nav.nc' },
    { to: '/qhse/reclamations', sub: 'qhse.complaints', key: 'qhse.nav.complaints' },
    // Onglet « Fournisseurs » : regroupe Évaluation + Réclamations ; destination = le 1er accessible.
    { to: '/qhse/fournisseurs', sub: 'qhse.supplier_eval', altSub: 'qhse.supplier_complaints', altTo: '/qhse/fournisseurs/reclamations', key: 'qhse.nav.supplierEval' },
  ] },
  { key: 'metro', labelKey: 'qhse.grp.metro', color: '#185fa5', items: [
    { to: '/qhse/equipements', sub: 'qhse.equipment', key: 'qhse.nav.equipment' },
    { to: '/qhse/audits', sub: 'qhse.audits', key: 'qhse.nav.audits' },
    { to: '/qhse/inspections', sub: 'qhse.hygiene', key: 'qhse.nav.hygiene' },
  ] },
  { key: 'sst', labelKey: 'qhse.grp.sst', color: '#b91c1c', items: [
    { to: '/qhse/sst/risques', sub: 'qhse.sst_risks', key: 'qhse.nav.sstRisks' },
    { to: '/qhse/sst/accidents', sub: 'qhse.sst_accidents', key: 'qhse.nav.sstAccidents' },
  ] },
  { key: 'transverse', labelKey: 'qhse.grp.transverse', color: '#64748b', items: [
    { to: '/qhse/documents', sub: 'qhse.documents', key: 'qhse.nav.documents' },
    { to: '/qhse/actions', sub: 'qhse.actions', key: 'qhse.nav.actions' },
    { to: '/qhse/referentiels', sub: 'qhse.referentiels', key: 'qhse.nav.referentiels' },
  ] },
];

// Accès à un onglet : sous-module principal OU, le cas échéant, sous-module alternatif (ex. Fournisseurs).
const tabVisible = (user, x) => hasSubModuleLevel(user, x.sub) || (x.altSub && hasSubModuleLevel(user, x.altSub));
// Destination effective : le sous-module principal si accessible, sinon l'alternatif.
const tabTarget = (user, x) => (hasSubModuleLevel(user, x.sub) ? x.to : x.altTo || x.to);

export default function QhseSubnav() {
  const { user } = useAuth();
  const { t } = useI18n();
  const groups = GROUPS.map(g => ({
    key: g.key,
    label: t(g.labelKey),
    color: g.color,
    items: g.items
      .filter(i => tabVisible(user, i))
      .map(i => ({ to: tabTarget(user, i), label: t(i.key), end: i.end })),
  }));
  return <GroupedSubnav groups={groups} />;
}

// Première destination QHSE accessible (pour la redirection par défaut).
export function firstQhseTarget(user) {
  for (const g of GROUPS) for (const i of g.items) if (tabVisible(user, i)) return tabTarget(user, i);
  return null;
}
