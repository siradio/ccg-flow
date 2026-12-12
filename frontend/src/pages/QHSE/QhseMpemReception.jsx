import { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import SearchableSelect from '../../components/SearchableSelect.jsx';
import Pagination from '../../components/Pagination.jsx';
import QhseSubnav from './QhseSubnav';
import { REC_STATUTS } from './mpemConstants';

const PAGE_SIZE = 20;
const REC_LBL = Object.fromEntries(REC_STATUTS.map(([v, l]) => [v, l]));
const EMPTY = {
  business_unit_id: '', supplier_id: '', numero_commande: '', date_commande: '',
  date_reception: '', documents_recus: '', observations: '',
};

export default function QhseMpemReception() {
  const { user } = useAuth();
  const nav = useNavigate();
  const canAdd = hasSubModuleLevel(user, 'qhse.mpem_reception', 'ajout');
  const [list, setList] = useState([]);
  const [bus, setBus] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [fStatut, setFStatut] = useState('');
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [err, setErr] = useState('');

  const load = () => client.get('/qhse/mpem/receptions').then(r => setList(r.data)).catch(() => {});
  useEffect(() => {
    load();
    client.get('/business-units').then(r => setBus(r.data)).catch(() => {});
    client.get('/suppliers').then(r => setSuppliers(r.data)).catch(() => {});
  }, []);
  useEffect(() => { setPage(1); }, [fStatut]);

  const filtered = useMemo(() => (fStatut ? list.filter(d => d.statut === fStatut) : list), [list, fStatut]);
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const submit = async (e) => {
    e.preventDefault(); setErr('');
    try {
      const r = await client.post('/qhse/mpem/receptions', form);
      nav(`/qhse/mpem/reception/${r.data.id}`);
    } catch (e2) { setErr(e2.response?.data?.error || 'Création impossible.'); }
  };

  if (!hasSubModuleLevel(user, 'qhse.mpem_reception')) return <Navigate to="/" replace />;

  return (
    <div>
      <QhseSubnav />
      <div className="form-inline" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 className="page-title" style={{ margin: 0 }}>Contrôle à réception — fournisseurs réguliers (Volet B)</h1>
        {canAdd && <button className="btn btn-primary" onClick={() => { setForm(EMPTY); setShowForm(s => !s); }}>
          {showForm ? 'Fermer' : '+ Nouvelle réception'}</button>}
      </div>

      {showForm && canAdd && (
        <form className="card" style={{ padding: 14, margin: '12px 0' }} onSubmit={submit}>
          {err && <div className="alert alert-error" style={{ marginBottom: 10 }}>{err}</div>}
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            <div><label className="form-label">Business Unit</label>
              <select className="form-control" value={form.business_unit_id} onChange={e => setForm(f => ({ ...f, business_unit_id: e.target.value }))}>
                <option value="">—</option>{bus.map(b => <option key={b.id} value={b.id}>{b.nom}</option>)}
              </select></div>
            <div><label className="form-label">Fournisseur</label>
              <SearchableSelect value={form.supplier_id} onChange={id => setForm(f => ({ ...f, supplier_id: id || '' }))}
                options={suppliers} getLabel={o => o.nom} getSearch={o => o.nom} placeholder="Choisir…" /></div>
            <div><label className="form-label">N° de commande</label>
              <input className="form-control" value={form.numero_commande} onChange={e => setForm(f => ({ ...f, numero_commande: e.target.value }))} /></div>
            <div><label className="form-label">Date de commande</label>
              <input type="date" className="form-control" value={form.date_commande} onChange={e => setForm(f => ({ ...f, date_commande: e.target.value }))} /></div>
            <div><label className="form-label">Date de réception</label>
              <input type="date" className="form-control" value={form.date_reception} onChange={e => setForm(f => ({ ...f, date_reception: e.target.value }))} /></div>
            <div><label className="form-label">Documents reçus</label>
              <input className="form-control" value={form.documents_recus} onChange={e => setForm(f => ({ ...f, documents_recus: e.target.value }))} placeholder="BL, certificat d'analyse…" /></div>
            <div style={{ gridColumn: '1 / -1' }}><label className="form-label">Observations</label>
              <textarea className="form-control" rows={2} value={form.observations} onChange={e => setForm(f => ({ ...f, observations: e.target.value }))} /></div>
          </div>
          <div style={{ marginTop: 10 }}><button type="submit" className="btn btn-primary">Créer la réception</button></div>
        </form>
      )}

      <div className="form-inline" style={{ gap: 8, margin: '12px 0' }}>
        <label className="form-label" style={{ margin: 0 }}>Statut :</label>
        <select className="form-control" style={{ width: 200 }} value={fStatut} onChange={e => setFStatut(e.target.value)}>
          <option value="">Tous</option>
          {REC_STATUTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>N°</th><th>Réception</th><th>Fournisseur</th><th>N° commande</th><th>BU</th><th>Lots</th><th>Statut</th></tr></thead>
          <tbody>
            {paged.map(d => (
              <tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/qhse/mpem/reception/${d.id}`)}>
                <td>{d.numero}</td>
                <td>{(d.date_reception || '').slice(0, 10)}</td>
                <td>{d.supplier_nom || '—'}</td>
                <td>{d.numero_commande || '—'}</td>
                <td>{d.bu_nom || '—'}</td>
                <td>{d.nb_lots}</td>
                <td>{REC_LBL[d.statut] || d.statut}</td>
              </tr>
            ))}
            {!paged.length && <tr><td colSpan={7} className="muted" style={{ textAlign: 'center' }}>Aucune réception</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} total={filtered.length} pageSize={PAGE_SIZE} onPage={setPage} />
    </div>
  );
}
