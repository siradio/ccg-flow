import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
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
  const [bus, setBus] = useState([]);
  const [bu, setBu] = useState('');
  const [data, setData] = useState(null);

  useEffect(() => { client.get('/business-units').then(r => setBus(r.data)).catch(() => {}); }, []);
  useEffect(() => {
    client.get('/qhse/mpem/dashboard', { params: bu ? { business_unit_id: bu } : {} })
      .then(r => setData(r.data)).catch(() => setData(null));
  }, [bu]);

  if (!hasSubModuleLevel(user, 'qhse.mpem_dashboard')) return <Navigate to="/" replace />;

  const d = data?.dossiers || {}; const l = data?.lots || {};
  const taux = data?.taux_conformite;

  return (
    <div>
      <QhseSubnav />
      <div className="form-inline" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 className="page-title" style={{ margin: 0 }}>Tableau de bord — Contrôle MP/EM</h1>
        <div className="form-inline" style={{ gap: 8 }}>
          <label className="form-label" style={{ margin: 0 }}>BU :</label>
          <select className="form-control" style={{ width: 180 }} value={bu} onChange={e => setBu(e.target.value)}>
            <option value="">Toutes</option>
            {bus.map(b => <option key={b.id} value={b.id}>{b.nom}</option>)}
          </select>
        </div>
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
