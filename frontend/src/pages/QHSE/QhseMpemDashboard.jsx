import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';
import QhseSubnav from './QhseSubnav';
import { StatutBadge, LotStatutBadge } from './mpemConstants';

function Tile({ label, value, color }) {
  return (
    <div className="card" style={{ padding: '12px 16px', minWidth: 140, flex: '1 1 140px' }}>
      <div style={{ fontSize: 26, fontWeight: 700, color: color || '#0f172a' }}>{value}</div>
      <div className="muted" style={{ fontSize: 13 }}>{label}</div>
    </div>
  );
}

export default function QhseMpemDashboard() {
  const { user } = useAuth();
  const { t } = useI18n();
  const [entities, setEntities] = useState([]);
  const [bus, setBus] = useState([]);
  const [filters, setFilters] = useState({ from: '', to: '', entityId: '', businessUnitId: '' });
  const [data, setData] = useState(null);

  useEffect(() => {
    client.get('/entities').then(r => setEntities(r.data || [])).catch(() => {});
    client.get('/business-units/mine').then(r => setBus(r.data || [])).catch(() => {});
  }, []);
  useEffect(() => {
    const p = {};
    if (filters.from) p.date_from = filters.from;
    if (filters.to) p.date_to = filters.to;
    if (filters.entityId) p.entity_id = filters.entityId;
    if (filters.businessUnitId) p.business_unit_id = filters.businessUnitId;
    client.get('/qhse/mpem/dashboard', { params: p }).then(r => setData(r.data)).catch(() => setData(null));
  }, [filters]);

  const setF = (k, v) => setFilters(f => ({ ...f, [k]: v }));
  const resetF = () => setFilters({ from: '', to: '', entityId: '', businessUnitId: '' });

  // Cascade entité → BU (mêmes règles que le tableau de bord QHSE).
  const shownBus = filters.entityId ? bus.filter(b => String(b.entity_id) === String(filters.entityId)) : bus;
  const onEntityChange = (v) => setFilters(f => {
    const keepBu = !v || bus.some(b => String(b.id) === String(f.businessUnitId) && String(b.entity_id) === String(v));
    return { ...f, entityId: v, businessUnitId: keepBu ? f.businessUnitId : '' };
  });

  if (!hasSubModuleLevel(user, 'qhse.mpem_dashboard')) return <Navigate to="/" replace />;

  const d = data?.dossiers || {}; const l = data?.lots || {};
  const taux = data?.taux_conformite;

  return (
    <div>
      <QhseSubnav />
      <h1 className="page-title">Tableau de bord — Contrôle MP/EM</h1>

      {/* Filtres : période / entité / BU — identiques au tableau de bord QHSE */}
      <div className="card" style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 16 }}>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
          <span className="muted">{t('qhse.dash.du')}</span>
          <input type="date" value={filters.from} max={filters.to || undefined} onChange={e => setF('from', e.target.value)} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
          <span className="muted">{t('qhse.dash.au')}</span>
          <input type="date" value={filters.to} min={filters.from || undefined} onChange={e => setF('to', e.target.value)} />
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
          <span className="muted">{t('qhse.dash.entite')}</span>
          <select value={filters.entityId} onChange={e => onEntityChange(e.target.value)}>
            <option value="">{t('qhse.dash.toutes')}</option>
            {entities.map(e => <option key={e.id} value={e.id}>{e.code}</option>)}
          </select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', fontSize: 12 }}>
          <span className="muted">{t('qhse.dash.bu')}</span>
          <select value={filters.businessUnitId} onChange={e => setF('businessUnitId', e.target.value)}>
            <option value="">{t('qhse.dash.tous')}</option>
            {shownBus.map(b => <option key={b.id} value={b.id}>{b.nom}</option>)}
          </select>
        </label>
        {(filters.from || filters.to || filters.entityId || filters.businessUnitId) && (
          <button type="button" className="btn btn-secondary" onClick={resetF}>{t('qhse.dash.reinit')}</button>
        )}
      </div>

      {!data ? <p className="muted" style={{ marginTop: 16 }}>Chargement…</p> : (
        <>
          <h3 style={{ color: '#0d9488', marginTop: 18 }}>Qualification (Volet A)</h3>
          <div className="form-inline" style={{ gap: 12, flexWrap: 'wrap' }}>
            <Tile label="Dossiers (total)" value={d.total ?? 0} />
            <Tile label="En cours" value={d.en_cours ?? 0} color="#2563eb" />
            <Tile label="Qualifiés" value={d.qualifies ?? 0} color="#16a34a" />
            <Tile label="Refusés" value={d.refuses ?? 0} color="#dc2626" />
            <Tile label="Essais en attente" value={d.essais_en_attente ?? 0} color="#7c3aed" />
          </div>

          <h3 style={{ color: '#0891b2', marginTop: 22 }}>Réception (Volet B)</h3>
          <div className="form-inline" style={{ gap: 12, flexWrap: 'wrap' }}>
            <Tile label="Réceptions" value={data.receptions?.total ?? 0} />
            <Tile label="Lots (total)" value={l.total ?? 0} />
            <Tile label="Libérés" value={l.liberes ?? 0} color="#16a34a" />
            <Tile label="Bloqués" value={l.bloques ?? 0} color="#d97706" />
            <Tile label="Rejetés" value={l.rejetes ?? 0} color="#dc2626" />
            <Tile label="Dérogations" value={l.derogations ?? 0} color="#65a30d" />
            <Tile label="Taux de conformité" value={taux == null ? 'Non calculable' : `${taux} %`} color="#0d9488" />
          </div>

          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))', gap: 16, marginTop: 22 }}>
            <div className="card" style={{ padding: 14 }}>
              <h3 style={{ marginTop: 0 }}>Dossiers par statut</h3>
              {!data.dossiersParStatut?.length ? <p className="muted">Aucun dossier.</p> : (
                <table className="table table-sm"><tbody>
                  {data.dossiersParStatut.map(x => (
                    <tr key={x.statut}><td><StatutBadge statut={x.statut} /></td><td style={{ textAlign: 'right', fontWeight: 600 }}>{x.n}</td></tr>
                  ))}
                </tbody></table>
              )}
            </div>
            <div className="card" style={{ padding: 14 }}>
              <h3 style={{ marginTop: 0 }}>Lots par statut</h3>
              {!data.lotsParStatut?.length ? <p className="muted">Aucun lot.</p> : (
                <table className="table table-sm"><tbody>
                  {data.lotsParStatut.map(x => (
                    <tr key={x.statut}><td><LotStatutBadge statut={x.statut} /></td><td style={{ textAlign: 'right', fontWeight: 600 }}>{x.n}</td></tr>
                  ))}
                </tbody></table>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
