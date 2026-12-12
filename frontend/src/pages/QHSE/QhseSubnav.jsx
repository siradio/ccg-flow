import { NavLink } from 'react-router-dom';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';

// Sous-navigation QHSE. Lot 0 = Référentiels du laboratoire. Les sections (Analyses, Échantillonnage,
// Contrôles, Non-conformités, Libération, Expédition, Tableau de bord) s'ajoutent au fil des lots.
// `c` = couleur d'accent par domaine (pastille + teinte des onglets) : pilotage=indigo,
// qualité/labo=vert-sarcelle, non-conformités/réclamations/fournisseurs=ambre/orange, métrologie=cyan,
// audits=violet, hygiène=lime, SST=rouge, GED=bleu, plan d'actions=pourpre, référentiels=ardoise.
const TABS = [
  { to: '/qhse/tableau-de-bord', sub: 'qhse.dashboard', key: 'qhse.nav.dashboard', c: '#6366f1' },
  { to: '/qhse/analyses', sub: 'qhse.labo', key: 'qhse.nav.analyses', c: '#0d9488' },
  { to: '/qhse/production', sub: 'qhse.production', key: 'qhse.nav.production', c: '#0ea5e9' },
  { to: '/qhse/echantillonnage', sub: 'qhse.sampling', key: 'qhse.nav.sampling', c: '#14b8a6' },
  { to: '/qhse/expeditions', sub: 'qhse.expeditions', key: 'qhse.nav.expeditions', c: '#0891b2' },
  { to: '/qhse/non-conformites', sub: 'qhse.nc', key: 'qhse.nav.nc', c: '#f59e0b' },
  { to: '/qhse/liberation', sub: 'qhse.liberation', key: 'qhse.nav.liberation', c: '#22c55e' },
  { to: '/qhse/reclamations', sub: 'qhse.complaints', key: 'qhse.nav.complaints', c: '#f97316' },
  // Onglet « Fournisseurs » : regroupe Évaluation (qhse.supplier_eval) et Réclamations
  // (qhse.supplier_complaints). Visible dès qu'un des deux est accordé ; destination = le 1er accessible.
  { to: '/qhse/fournisseurs', sub: 'qhse.supplier_eval', altSub: 'qhse.supplier_complaints', altTo: '/qhse/fournisseurs/reclamations', key: 'qhse.nav.supplierEval', c: '#d97706' },
  { to: '/qhse/equipements', sub: 'qhse.equipment', key: 'qhse.nav.equipment', c: '#06b6d4' },
  { to: '/qhse/audits', sub: 'qhse.audits', key: 'qhse.nav.audits', c: '#8b5cf6' },
  { to: '/qhse/inspections', sub: 'qhse.hygiene', key: 'qhse.nav.hygiene', c: '#84cc16' },
  { to: '/qhse/sst/risques', sub: 'qhse.sst_risks', key: 'qhse.nav.sstRisks', c: '#ef4444' },
  { to: '/qhse/sst/accidents', sub: 'qhse.sst_accidents', key: 'qhse.nav.sstAccidents', c: '#dc2626' },
  { to: '/qhse/documents', sub: 'qhse.documents', key: 'qhse.nav.documents', c: '#3b82f6' },
  { to: '/qhse/actions', sub: 'qhse.actions', key: 'qhse.nav.actions', c: '#a855f7' },
  { to: '/qhse/referentiels', sub: 'qhse.referentiels', key: 'qhse.nav.referentiels', c: '#64748b' },
  { to: '/qhse/mpem/tableau-de-bord', sub: 'qhse.mpem_dashboard', key: 'qhse.nav.mpemDash', c: '#0e7490' },
  { to: '/qhse/mpem', sub: 'qhse.mpem_ref', key: 'qhse.nav.mpem', c: '#0f766e' },
  { to: '/qhse/mpem/qualif', sub: 'qhse.mpem_qualif', key: 'qhse.nav.mpemQualif', c: '#0d9488' },
  { to: '/qhse/mpem/reception', sub: 'qhse.mpem_reception', key: 'qhse.nav.mpemReception', c: '#0891b2' },
];

// Accès à un onglet : sous-module principal OU, le cas échéant, sous-module alternatif (onglet
// regroupant deux domaines, ex. Fournisseurs = évaluation + réclamations).
const tabVisible = (user, x) => hasSubModuleLevel(user, x.sub) || (x.altSub && hasSubModuleLevel(user, x.altSub));
// Destination effective : le sous-module principal si accessible, sinon l'alternatif.
const tabTarget = (user, x) => (hasSubModuleLevel(user, x.sub) ? x.to : x.altTo || x.to);

export default function QhseSubnav() {
  const { user } = useAuth();
  const { t } = useI18n();
  const tabs = TABS.filter(x => tabVisible(user, x));
  return (
    <nav className="subnav">
      {tabs.map(x => (
        <NavLink
          key={x.to}
          to={tabTarget(user, x)}
          className={({ isActive }) => isActive ? 'active' : undefined}
          style={{ '--tab': x.c }}
        >
          {t(x.key)}
        </NavLink>
      ))}
    </nav>
  );
}

// Première destination QHSE accessible.
export function firstQhseTarget(user) {
  for (const x of TABS) if (tabVisible(user, x)) return tabTarget(user, x);
  return null;
}
