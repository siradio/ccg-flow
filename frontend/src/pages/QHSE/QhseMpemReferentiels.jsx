import { useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import ReferentialPage from '../Referentials/ReferentialPage';
import QhseSubnav from './QhseSubnav';
import MpemSpecEditor from './MpemSpecEditor';

// Module QHSE — Contrôle & analyse des MP/EM (Lot 0 : référentiels).
// Réutilise la page CRUD générique (ReferentialPage) sur /api/qhse/mpem/*.
// Catalogues : articles MP/EM, méthodes d'essai, unités, niveaux de criticité.
// Les plans de contrôle (paramètres par article) et les volets A/B arrivent aux lots suivants.
const boolActif = { key: 'actif', label: 'Actif', type: 'checkbox', default: true };

export default function QhseMpemReferentiels() {
  const { user } = useAuth();
  const canAdd = hasSubModuleLevel(user, 'qhse.mpem_ref', 'ajout');
  const canEdit = hasSubModuleLevel(user, 'qhse.mpem_ref', 'edition');
  const [tab, setTab] = useState('articles');
  const [unites, setUnites] = useState([]);
  const [criticite, setCriticite] = useState([]);

  // Catalogues chargés une fois : servent de fkSelect pour les articles.
  useEffect(() => {
    client.get('/qhse/mpem/unites').then(r => setUnites(r.data.map(x => ({ id: x.id, nom: x.libelle })))).catch(() => {});
    client.get('/qhse/mpem/criticite').then(r => setCriticite(r.data.map(x => ({ id: x.id, nom: x.libelle })))).catch(() => {});
  }, []);

  const lists = useMemo(() => ({ unites, criticite }), [unites, criticite]);

  const TABS = useMemo(() => ({
    articles: {
      title: 'Articles MP / EM', endpoint: '/qhse/mpem/articles',
      fields: [
        { key: 'designation', label: 'Désignation', required: true },
        { key: 'code', label: 'Code interne' },
        { key: 'categorie', label: 'Catégorie', type: 'select', options: ['MP', 'EM'], optionLabels: { MP: 'Matière première', EM: 'Emballage / conditionnement' }, default: 'MP' },
        { key: 'famille', label: 'Famille' },
        { key: 'reference_commerciale', label: 'Référence commerciale' },
        { key: 'unite_id', label: 'Unité', type: 'fkSelect', listKey: 'unites' },
        { key: 'criticite_id', label: 'Criticité', type: 'fkSelect', listKey: 'criticite' },
        boolActif,
      ],
    },
    methodes: {
      title: "Méthodes d'essai", endpoint: '/qhse/mpem/methodes',
      fields: [{ key: 'libelle', label: 'Libellé', required: true }, boolActif],
    },
    unites: {
      title: 'Unités de mesure', endpoint: '/qhse/mpem/unites',
      fields: [{ key: 'libelle', label: 'Libellé', required: true }, boolActif],
    },
    criticite: {
      title: 'Niveaux de criticité', endpoint: '/qhse/mpem/criticite',
      fields: [
        { key: 'code', label: 'Code', required: true },
        { key: 'libelle', label: 'Libellé', required: true },
        { key: 'essai_obligatoire', label: 'Essai industriel obligatoire', type: 'checkbox' },
        { key: 'ordre', label: 'Ordre', type: 'number' },
        boolActif,
      ],
    },
  }), []);

  if (!hasSubModuleLevel(user, 'qhse.mpem_ref')) return <Navigate to="/" replace />;

  const current = TABS[tab];
  const TAB_ORDER = [
    ['articles', 'Articles MP/EM'], ['plans', 'Plans de contrôle'],
    ['methodes', "Méthodes d'essai"], ['unites', 'Unités'], ['criticite', 'Criticité'],
  ];

  return (
    <div>
      <QhseSubnav />
      <h1 className="page-title">Contrôle MP/EM — Référentiels &amp; plans de contrôle</h1>
      <p className="muted" style={{ marginTop: -6, marginBottom: 14 }}>
        Fondations du module (Lot 0). Les plans de contrôle détaillés par article et les circuits de
        qualification (volet A) et de contrôle à réception (volet B) seront ajoutés aux prochains lots.
      </p>
      <div className="form-inline" style={{ marginBottom: 14, gap: 8 }}>
        {TAB_ORDER.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)}
            className={`btn btn-sm ${tab === k ? 'btn-primary' : 'btn-secondary'}`}>{label}</button>
        ))}
      </div>
      {tab === 'plans' ? (
        <MpemSpecEditor canAdd={canAdd} canEdit={canEdit} />
      ) : (
        <ReferentialPage
          key={tab}
          title={current.title}
          endpoint={current.endpoint}
          fields={current.fields}
          lists={lists}
          canAdd={canAdd}
          canEdit={canEdit}
        />
      )}
    </div>
  );
}
