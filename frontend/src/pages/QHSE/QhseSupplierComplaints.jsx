import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import client from '../../api/client';
import SearchableSelect from '../../components/SearchableSelect.jsx';
import Pagination from '../../components/Pagination.jsx';
import QhseSubnav from './QhseSubnav';
import QhseSupplierSubnav from './QhseSupplierSubnav';
import { useI18n } from '../../i18n/I18nContext';

const PAGE_SIZE = 20;
const CATEGORIES = ['matiere_premiere', 'emballage', 'autre'];
const EMPTY = {
  date_reclamation: '', supplier_id: '', categorie: 'matiere_premiere', canal: '', type_reclamation: '',
  severity_id: '', business_unit_id: '', entity_id: '', product_id: '', numero_lot: '', quantite_concernee: '', description: '',
};

// Réclamations fournisseur (matière première / emballage) : liste + ouverture d'une fiche.
// Investigation, réponse du fournisseur, actions, envoi par e-mail et clôture dans l'écran détail.
export default function QhseSupplierComplaints() {
  const { t } = useI18n();
  const [list, setList] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [severities, setSeverities] = useState([]);
  const [products, setProducts] = useState([]);
  const [bus, setBus] = useState([]);
  const [entities, setEntities] = useState([]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [err, setErr] = useState('');
  const [page, setPage] = useState(1);
  const paged = list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const load = () => client.get('/qhse/supplier-complaints').then(r => setList(r.data)).catch(() => {});
  useEffect(() => {
    load();
    client.get('/suppliers').then(r => setSuppliers(r.data)).catch(() => {});
    client.get('/qhse/referentials/nc-severities').then(r => setSeverities(r.data)).catch(() => {});
    client.get('/products').then(r => setProducts(r.data)).catch(() => {});
    client.get('/business-units').then(r => setBus(r.data)).catch(() => {});
    client.get('/entities').then(r => setEntities(r.data || [])).catch(() => {});
  }, []);
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));

  async function create(e) {
    e.preventDefault(); setErr('');
    try { await client.post('/qhse/supplier-complaints', f); setF(EMPTY); setOpen(false); load(); }
    catch (e2) { setErr(e2.response?.data?.error || t('rh.saveError')); }
  }

  return (
    <div>
      <QhseSubnav />
      <QhseSupplierSubnav />
      <h1 className="page-title">{t('qhse.scmp.title')}</h1>
      <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={() => setOpen(o => !o)}>{t('qhse.scmp.new')}</button>

      {open && (
        <div className="card" style={{ maxWidth: 780, marginBottom: 14 }}>
          {err && <div className="alert alert-danger">{err}</div>}
          <form onSubmit={create} className="form-grid" style={{ maxWidth: 'none' }}>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <label className="field" style={{ flex: '2 1 240px' }}>{t('qhse.scmp.supplier')} *
                <SearchableSelect value={f.supplier_id} onChange={v => set('supplier_id', v ?? '')} options={suppliers}
                  getLabel={s => s.nom} getSearch={s => `${s.nom} ${s.contact_email || ''}`} placeholder={t('qhse.scmp.supplier')} /></label>
              <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.cmp.date')}
                <input type="date" value={f.date_reclamation} onChange={e => set('date_reclamation', e.target.value)} /></label>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <label className="field" style={{ flex: '1 1 170px' }}>{t('qhse.scmp.categorie')}
                <select value={f.categorie} onChange={e => set('categorie', e.target.value)}>
                  {CATEGORIES.map(x => <option key={x} value={x}>{t('qhse.scmpcat.' + x)}</option>)}
                </select></label>
              <label className="field" style={{ flex: '1 1 180px' }}>{t('qhse.cmp.type')}
                <input value={f.type_reclamation} onChange={e => set('type_reclamation', e.target.value)} placeholder={t('qhse.scmp.typeHint')} /></label>
              <label className="field" style={{ flex: '1 1 140px' }}>{t('qhse.nc.gravite')}
                <select value={f.severity_id} onChange={e => set('severity_id', e.target.value)}>
                  <option value="">—</option>{severities.map(x => <option key={x.id} value={x.id}>{x.libelle}</option>)}
                </select></label>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <label className="field" style={{ flex: '1 1 140px' }}>BU
                <select value={f.business_unit_id} onChange={e => set('business_unit_id', e.target.value)}>
                  <option value="">—</option>{bus.map(x => <option key={x.id} value={x.id}>{x.nom}</option>)}
                </select></label>
              <label className="field" style={{ flex: '1 1 130px' }}>{t('qhse.dash.entite')}
                <select value={f.entity_id} onChange={e => set('entity_id', e.target.value)}>
                  <option value="">—</option>{entities.map(x => <option key={x.id} value={x.id}>{x.code}</option>)}
                </select></label>
              <label className="field" style={{ flex: '1 1 140px' }}>{t('qhse.cmp.canal')}
                <input value={f.canal} onChange={e => set('canal', e.target.value)} placeholder={t('qhse.cmp.canalHint')} /></label>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <label className="field" style={{ flex: '2 1 260px' }}>{t('qhse.scmp.product')}
                <SearchableSelect value={f.product_id} onChange={v => set('product_id', v ?? '')} options={products}
                  getLabel={p => p.designation} getSearch={p => `${p.designation} ${p.code || ''}`} placeholder={t('qhse.scmp.product')} /></label>
              <label className="field" style={{ flex: '1 1 130px' }}>{t('qhse.ana.lot')}
                <input value={f.numero_lot} onChange={e => set('numero_lot', e.target.value)} /></label>
              <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.cmp.quantite')}
                <input value={f.quantite_concernee} onChange={e => set('quantite_concernee', e.target.value)} /></label>
            </div>
            <label className="field">{t('qhse.cmp.description')} *
              <textarea rows={2} value={f.description} onChange={e => set('description', e.target.value)} /></label>
            <div><button type="submit" className="btn btn-primary" disabled={!f.supplier_id || !f.description}>{t('qhse.scmp.create')}</button></div>
          </form>
        </div>
      )}

      <div className="table-wrap">
        <table>
          <thead><tr>
            <th>N°</th><th>{t('qhse.cmp.date')}</th><th>{t('qhse.scmp.supplier')}</th><th>{t('qhse.scmp.categorie')}</th>
            <th>{t('qhse.scmp.product')}</th><th>{t('qhse.nc.gravite')}</th><th>{t('qhse.scmp.email')}</th><th>{t('qhse.ana.statut')}</th><th></th>
          </tr></thead>
          <tbody>
            {paged.map(c => (
              <tr key={c.id}>
                <td>{c.numero}</td>
                <td>{c.date_reclamation || '—'}</td>
                <td>{c.supplier_nom || '—'}</td>
                <td>{t('qhse.scmpcat.' + (c.categorie || 'autre'))}</td>
                <td>{c.product_nom || '—'}{c.numero_lot ? ` · ${c.numero_lot}` : ''}</td>
                <td>{c.severity_libelle || '—'}</td>
                <td>{c.email_envoye_at ? '✓' : '—'}</td>
                <td>{t('qhse.cmpstatut.' + c.statut)}</td>
                <td><Link to={`/qhse/fournisseurs/reclamations/${c.id}`}>{t('qhse.ana.open')}</Link></td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={9} className="empty-row">{t('qhse.scmp.none')}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} total={list.length} pageSize={PAGE_SIZE} onPage={setPage} />
    </div>
  );
}
