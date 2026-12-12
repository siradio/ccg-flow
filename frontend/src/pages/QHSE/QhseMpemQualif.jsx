import { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import SearchableSelect from '../../components/SearchableSelect.jsx';
import Pagination from '../../components/Pagination.jsx';
import QhseSubnav from './QhseSubnav';
import { STATUTS, MOTIFS, StatutBadge } from './mpemConstants';

const PAGE_SIZE = 20;
const EMPTY = {
  business_unit_id: '', supplier_id: '', fabricant_reel: '', pays_origine: '',
  categorie: 'MP', designation: '', code_article: '', motif: 'nouveau_fournisseur',
  criticite_id: '', observations: '',
};

export default function QhseMpemQualif() {
  const { user } = useAuth();
  const nav = useNavigate();
  const canAdd = hasSubModuleLevel(user, 'qhse.mpem_qualif', 'ajout');
  const [list, setList] = useState([]);
  const [bus, setBus] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [criticite, setCriticite] = useState([]);
  const [fStatut, setFStatut] = useState('');
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [err, setErr] = useState('');

  const load = () => client.get('/qhse/mpem/dossiers').then(r => setList(r.data)).catch(() => {});
  useEffect(() => {
    load();
    client.get('/business-units').then(r => setBus(r.data)).catch(() => {});
    client.get('/suppliers').then(r => setSuppliers(r.data)).catch(() => {});
    client.get('/qhse/mpem/criticite').then(r => setCriticite(r.data)).catch(() => {});
  }, []);
  useEffect(() => { setPage(1); }, [fStatut]);

  const filtered = useMemo(
    () => (fStatut ? list.filter(d => d.statut === fStatut) : list),
    [list, fStatut]
  );
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const submit = async (e) => {
    e.preventDefault(); setErr('');
    try {
      const r = await client.post('/qhse/mpem/dossiers', { ...form, statut: 'brouillon' });
      nav(`/qhse/mpem/qualif/${r.data.id}`);
    } catch (e2) { setErr(e2.response?.data?.error || 'Création impossible.'); }
  };

  if (!hasSubModuleLevel(user, 'qhse.mpem_qualif')) return <Navigate to="/" replace />;

  return (
    <div>
      <QhseSubnav />
      <div className="form-inline" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h1 className="page-title" style={{ margin: 0 }}>Qualification fournisseurs / références (Volet A)</h1>
        {canAdd && <button className="btn btn-primary" onClick={() => { setForm(EMPTY); setShowForm(s => !s); }}>
          {showForm ? 'Fermer' : '+ Nouveau dossier'}</button>}
      </div>

      {showForm && canAdd && (
        <form className="card" style={{ padding: 14, margin: '12px 0' }} onSubmit={submit}>
          {err && <div className="alert alert-error" style={{ marginBottom: 10 }}>{err}</div>}
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            <div><label className="form-label">Business Unit</label>
              <select className="form-control" value={form.business_unit_id}
                onChange={e => setForm(f => ({ ...f, business_unit_id: e.target.value }))}>
                <option value="">—</option>
                {bus.map(b => <option key={b.id} value={b.id}>{b.nom}</option>)}
              </select></div>
            <div><label className="form-label">Fournisseur</label>
              <SearchableSelect value={form.supplier_id} onChange={id => setForm(f => ({ ...f, supplier_id: id || '' }))}
                options={suppliers} getLabel={o => o.nom} getSearch={o => o.nom} placeholder="Choisir…" /></div>
            <div><label className="form-label">Fabricant réel (si différent)</label>
              <input className="form-control" value={form.fabricant_reel}
                onChange={e => setForm(f => ({ ...f, fabricant_reel: e.target.value }))} /></div>
            <div><label className="form-label">Catégorie</label>
              <select className="form-control" value={form.categorie}
                onChange={e => setForm(f => ({ ...f, categorie: e.target.value }))}>
                <option value="MP">Matière première</option>
                <option value="EM">Emballage / conditionnement</option>
              </select></div>
            <div><label className="form-label">Désignation / référence proposée *</label>
              <input className="form-control" required value={form.designation}
                onChange={e => setForm(f => ({ ...f, designation: e.target.value }))} /></div>
            <div><label className="form-label">Code article</label>
              <input className="form-control" value={form.code_article}
                onChange={e => setForm(f => ({ ...f, code_article: e.target.value }))} /></div>
            <div><label className="form-label">Motif</label>
              <select className="form-control" value={form.motif}
                onChange={e => setForm(f => ({ ...f, motif: e.target.value }))}>
                {MOTIFS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></div>
            <div><label className="form-label">Criticité</label>
              <select className="form-control" value={form.criticite_id}
                onChange={e => setForm(f => ({ ...f, criticite_id: e.target.value }))}>
                <option value="">—</option>
                {criticite.map(c => <option key={c.id} value={c.id}>{c.libelle}</option>)}
              </select></div>
            <div style={{ gridColumn: '1 / -1' }}><label className="form-label">Observations</label>
              <textarea className="form-control" rows={2} value={form.observations}
                onChange={e => setForm(f => ({ ...f, observations: e.target.value }))} /></div>
          </div>
          <div style={{ marginTop: 10 }}><button type="submit" className="btn btn-primary">Créer le dossier</button></div>
        </form>
      )}

      <div className="form-inline" style={{ gap: 8, margin: '12px 0' }}>
        <label className="form-label" style={{ margin: 0 }}>Statut :</label>
        <select className="form-control" style={{ width: 240 }} value={fStatut} onChange={e => setFStatut(e.target.value)}>
          <option value="">Tous</option>
          {STATUTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>

      <div className="table-wrap">
        <table className="table">
          <thead><tr>
            <th>N°</th><th>Demande</th><th>Fournisseur</th><th>Cat.</th><th>Désignation</th><th>BU</th><th>Statut</th>
          </tr></thead>
          <tbody>
            {paged.map(d => (
              <tr key={d.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/qhse/mpem/qualif/${d.id}`)}>
                <td>{d.numero}</td>
                <td>{(d.date_demande || '').slice(0, 10)}</td>
                <td>{d.supplier_nom || '—'}</td>
                <td>{d.categorie}</td>
                <td>{d.designation || '—'}</td>
                <td>{d.bu_nom || '—'}</td>
                <td><StatutBadge statut={d.statut} /></td>
              </tr>
            ))}
            {!paged.length && <tr><td colSpan={7} className="muted" style={{ textAlign: 'center' }}>Aucun dossier</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} total={filtered.length} pageSize={PAGE_SIZE} onPage={setPage} />
    </div>
  );
}
