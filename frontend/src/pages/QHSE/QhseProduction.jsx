import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import client from '../../api/client';
import SearchableSelect from '../../components/SearchableSelect.jsx';
import Pagination from '../../components/Pagination.jsx';
import QhseSubnav from './QhseSubnav';
import { useI18n } from '../../i18n/I18nContext';
import { ConfBadge } from './qhseConformite';

const PAGE_SIZE = 20;
const EMPTY = { date_controle: '', product_id: '', format_id: '', conditioning_line_id: '', business_unit_id: '', entity_id: '', numero_lot: '', equipe: '', responsable: '' };

// Contrôles de production (CQ-PR003) : liste + création d'une session de contrôle en ligne. Les
// relevés horaires se saisissent dans l'écran détail.
export default function QhseProduction() {
  const { t } = useI18n();
  const [controls, setControls] = useState([]);
  const [products, setProducts] = useState([]);
  const [formats, setFormats] = useState([]);
  const [lines, setLines] = useState([]);
  const [bus, setBus] = useState([]);
  const [entities, setEntities] = useState([]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState(EMPTY);
  const [err, setErr] = useState('');
  const [page, setPage] = useState(1);
  const paged = controls.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const load = () => client.get('/qhse/production').then(r => setControls(r.data)).catch(() => {});
  useEffect(() => {
    load();
    client.get('/products').then(r => setProducts(r.data)).catch(() => {});
    client.get('/qhse/referentials/formats').then(r => setFormats(r.data)).catch(() => {});
    client.get('/qhse/referentials/conditioning-lines').then(r => setLines(r.data)).catch(() => {});
    client.get('/business-units').then(r => setBus(r.data)).catch(() => {});
    client.get('/entities').then(r => setEntities(r.data || [])).catch(() => {});
  }, []);
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));

  async function create(e) {
    e.preventDefault(); setErr('');
    try { await client.post('/qhse/production', f); setF(EMPTY); setOpen(false); load(); }
    catch (e2) { setErr(e2.response?.data?.error || t('rh.saveError')); }
  }

  return (
    <div>
      <QhseSubnav />
      <h1 className="page-title">{t('qhse.prod.title')}</h1>
      <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={() => setOpen(o => !o)}>{t('qhse.prod.new')}</button>

      {open && (
        <div className="card" style={{ maxWidth: 740, marginBottom: 14 }}>
          {err && <div className="alert alert-danger">{err}</div>}
          <form onSubmit={create} className="form-grid" style={{ maxWidth: 'none' }}>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.prod.date')}
                <input type="date" value={f.date_controle} onChange={e => set('date_controle', e.target.value)} /></label>
              <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.prod.equipe')}
                <select value={f.equipe} onChange={e => set('equipe', e.target.value)}>
                  <option value="">—</option>
                  <option value="matin">{t('qhse.prod.matin')}</option>
                  <option value="soir">{t('qhse.prod.soir')}</option>
                </select></label>
              <label className="field" style={{ flex: '1 1 150px' }}>BU
                <select value={f.business_unit_id} onChange={e => set('business_unit_id', e.target.value)}>
                  <option value="">—</option>{bus.map(x => <option key={x.id} value={x.id}>{x.nom}</option>)}
                </select></label>
              <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.dash.entite')}
                <select value={f.entity_id} onChange={e => set('entity_id', e.target.value)}>
                  <option value="">—</option>{entities.map(x => <option key={x.id} value={x.id}>{x.code}</option>)}
                </select></label>
            </div>
            <label className="field">{t('qhse.ana.product')} *
              <SearchableSelect value={f.product_id} onChange={v => set('product_id', v ?? '')} options={products}
                getLabel={p => p.designation} getSearch={p => `${p.designation} ${p.code || ''}`} placeholder={t('qhse.ana.product')} />
            </label>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.ana.format')}
                <select value={f.format_id} onChange={e => set('format_id', e.target.value)}>
                  <option value="">—</option>{formats.map(x => <option key={x.id} value={x.id}>{x.libelle}</option>)}
                </select></label>
              <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.prod.ligne')}
                <select value={f.conditioning_line_id} onChange={e => set('conditioning_line_id', e.target.value)}>
                  <option value="">—</option>{lines.map(x => <option key={x.id} value={x.id}>{x.libelle}</option>)}
                </select></label>
              <label className="field" style={{ flex: '1 1 140px' }}>{t('qhse.ana.lot')}
                <input value={f.numero_lot} onChange={e => set('numero_lot', e.target.value)} /></label>
            </div>
            <label className="field">{t('qhse.prod.responsable')}
              <input value={f.responsable} onChange={e => set('responsable', e.target.value)} /></label>
            <div><button type="submit" className="btn btn-primary" disabled={!f.product_id}>{t('qhse.prod.create')}</button></div>
          </form>
        </div>
      )}

      <div className="table-wrap">
        <table>
          <thead><tr>
            <th>N°</th><th>{t('qhse.prod.date')}</th><th>{t('qhse.ana.product')}</th><th>{t('qhse.prod.ligne')}</th>
            <th>{t('qhse.prod.equipe')}</th><th>{t('qhse.dash.entite')}</th><th>{t('qhse.ana.conf')}</th><th>{t('qhse.ana.statut')}</th><th></th>
          </tr></thead>
          <tbody>
            {paged.map(c => (
              <tr key={c.id}>
                <td>{c.numero}</td>
                <td>{c.date_controle || '—'}</td>
                <td>{c.product_nom || '—'}{c.format_libelle ? ` · ${c.format_libelle}` : ''}</td>
                <td>{c.ligne_libelle || '—'}</td>
                <td>{c.equipe ? t('qhse.prod.' + c.equipe) : '—'}</td>
                <td>{c.entite_code || '—'}</td>
                <td><ConfBadge value={c.conformite} t={t} /></td>
                <td>{t('qhse.status.' + c.statut)}</td>
                <td><Link to={`/qhse/production/${c.id}`}>{t('qhse.ana.open')}</Link></td>
              </tr>
            ))}
            {controls.length === 0 && <tr><td colSpan={9} className="empty-row">{t('qhse.prod.none')}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} total={controls.length} pageSize={PAGE_SIZE} onPage={setPage} />
    </div>
  );
}
