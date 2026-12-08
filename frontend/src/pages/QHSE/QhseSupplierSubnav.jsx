import { NavLink } from 'react-router-dom';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';

// Sous-onglets du domaine Fournisseurs (sous l'onglet « Fournisseurs » de la barre QHSE) :
// Évaluation + Réclamations. Chaque onglet n'apparaît que si le sous-module correspondant est accordé ;
// s'il n'y en a qu'un d'accessible, on masque la barre (rien à arbitrer).
const SUP_TABS = [
  { to: '/qhse/fournisseurs', sub: 'qhse.supplier_eval', key: 'qhse.sup.tabEval', end: true },
  { to: '/qhse/fournisseurs/reclamations', sub: 'qhse.supplier_complaints', key: 'qhse.sup.tabComplaints', end: false },
];

export default function QhseSupplierSubnav() {
  const { user } = useAuth();
  const { t } = useI18n();
  const tabs = SUP_TABS.filter(x => hasSubModuleLevel(user, x.sub));
  if (tabs.length < 2) return null;
  return (
    <nav className="subnav" style={{ marginTop: -4, marginBottom: 12 }}>
      {tabs.map(x => (
        <NavLink key={x.to} to={x.to} end={x.end}
          className={({ isActive }) => isActive ? 'active' : undefined} style={{ '--tab': '#d97706' }}>
          {t(x.key)}
        </NavLink>
      ))}
    </nav>
  );
}
