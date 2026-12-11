import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import client from '../../api/client';
import SearchableSelect from '../../components/SearchableSelect.jsx';
import Pagination from '../../components/Pagination.jsx';
import QhseSubnav from './QhseSubnav';
import { useI18n } from '../../i18n/I18nContext';
import { ConfBadge } from './qhseConformite';

const PAGE_SIZE = 20;
const EMPTY = { product_id: '', business_unit_id: '', entity_id: '', numero_lot: '', nature: '', dp: '', de: '', motif: '' };
const EMPTY_FILTERS = { bu: '', format: '', nature: '', verdict: '', from: '', to: '' };

// Date JJ/MM/AAAA robuste aux horodatages ISO.
const fdate = v => {
  if (!v) return '—';
  const iso = String(v).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : String(v);
};

// Liste des échantillons de laboratoire + création. Un échantillon porte ensuite une ou plusieurs
// analyses (écran détail). Lot 1 — démarrage physico-chimique.
export default function QhseAnalyses() {
  const { t } = useI18n();
  const [samples, setSamples] = useState([]);
  const [products, setProducts] = useState([]);
  const [bus, setBus] = useState([]);
  const [entities, setEntities] = useState([]);
  const [open, setOpen] = useState(false);
  const [onlyFinished, setOnlyFinished] = useState(true); // défaut : ne proposer que les produits finis
  const [f, setF] = useState(EMPTY);
  const [err, setErr] = useState('');
  const [flt, setFlt] = useState(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const setFilter = (k, v) => setFlt(p => ({ ...p, [k]: v }));
  useEffect(() => { setPage(1); }, [flt]);

  // Valeurs distinctes présentes dans les échantillons, pour les listes déroulantes de filtre.
  const formatOptions = [...new Set(samples.map(s => s.format_libelle).filter(Boolean))].sort();
  const natureOptions = [...new Set(samples.map(s => s.nature).filter(Boolean))].sort();

  const filtered = samples.filter(s => {
    if (flt.bu && String(s.business_unit_id) !== String(flt.bu)) return false;
    if (flt.format && s.format_libelle !== flt.format) return false;
    if (flt.nature && s.nature !== flt.nature) return false;
    if (flt.verdict && s.verdict !== flt.verdict) return false;
    const da = s.derniere_analyse ? String(s.derniere_analyse).slice(0, 10) : '';
    if (flt.from && (!da || da < flt.from)) return false;
    if (flt.to && (!da || da > flt.to)) return false;
    return true;
  });
  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  async function remove(s) {
    if (!window.confirm(t('qhse.ana.deleteConfirm'))) return;
    try { await client.delete(`/qhse/analyses/samples/${s.id}`); load(); }
    catch (e) { window.alert(e.response?.data?.error || t('rh.saveError')); }
  }

  // Liste proposée dans le sélecteur Produit : produits finis uniquement par défaut (type_article),
  // ou tous les produits. Le champ reste recherchable (filtrage à la frappe via SearchableSelect).
  const productOptions = onlyFinished ? products.filter(p => p.type_article === 'produit_fini') : products;
  // Format du produit sélectionné (propriété du référentiel produit), affiché automatiquement.
  const selectedProduct = products.find(p => String(p.id) === String(f.product_id));
  // Changement de filtre : si le produit sélectionné sort de la liste proposée, on l'efface.
  function switchFinished(v) {
    setOnlyFinished(v);
    const pool = v ? products.filter(p => p.type_article === 'produit_fini') : products;
    if (f.product_id && !pool.some(p => String(p.id) === String(f.product_id))) set('product_id', '');
  }

  const load = () => client.get('/qhse/analyses/samples').then(r => setSamples(r.data)).catch(() => {});
  useEffect(() => {
    load();
    client.get('/products').then(r => setProducts(r.data)).catch(() => {});
    client.get('/business-units').then(r => setBus(r.data)).catch(() => {});
    client.get('/entities').then(r => setEntities(r.data || [])).catch(() => {});
  }, []);
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));

  async function create(e) {
    e.preventDefault(); setErr('');
    try { await client.post('/qhse/analyses/samples', f); setF(EMPTY); setOpen(false); load(); }
    catch (e2) { setErr(e2.response?.data?.error || t('rh.saveError')); }
  }

  return (
    <div>
      <QhseSubnav />
      <h1 className="page-title">{t('qhse.ana.title')}</h1>
      <button className="btn btn-primary" style={{ marginBottom: 12 }} onClick={() => setOpen(o => !o)}>{t('qhse.ana.newSample')}</button>

      {open && (
        <div className="card" style={{ maxWidth: 700, marginBottom: 14 }}>
          {err && <div className="alert alert-danger">{err}</div>}
          <form onSubmit={create} className="form-grid" style={{ maxWidth: 'none' }}>
            <label className="field">{t('qhse.ana.product')} *
              <div style={{ display: 'flex', gap: 16, margin: '2px 0 6px', fontSize: 13, fontWeight: 400 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input type="radio" name="prodScope" checked={onlyFinished} onChange={() => switchFinished(true)} />
                  {t('qhse.ana.onlyFinished')}
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                  <input type="radio" name="prodScope" checked={!onlyFinished} onChange={() => switchFinished(false)} />
                  {t('qhse.ana.allProducts')}
                </label>
              </div>
              <SearchableSelect value={f.product_id} onChange={v => set('product_id', v ?? '')} options={productOptions}
                getLabel={p => p.designation} getSearch={p => `${p.designation} ${p.code || ''}`} placeholder={t('qhse.ana.product')} />
            </label>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <label className="field" style={{ flex: '1 1 160px' }}>{t('qhse.ana.format')}
                <input value={selectedProduct?.format || ''} readOnly placeholder="—"
                  title={t('qhse.ana.formatAuto')}
                  style={{ background: 'var(--color-hover)', color: 'var(--color-text-muted)' }} /></label>
              <label className="field" style={{ flex: '1 1 160px' }}>BU
                <select value={f.business_unit_id} onChange={e => set('business_unit_id', e.target.value)}>
                  <option value="">—</option>{bus.map(x => <option key={x.id} value={x.id}>{x.nom}</option>)}
                </select></label>
              <label className="field" style={{ flex: '1 1 130px' }}>{t('qhse.dash.entite')}
                <select value={f.entity_id} onChange={e => set('entity_id', e.target.value)}>
                  <option value="">—</option>{entities.map(x => <option key={x.id} value={x.id}>{x.code}</option>)}
                </select></label>
              <label className="field" style={{ flex: '1 1 140px' }}>{t('qhse.ana.lot')}
                <input value={f.numero_lot} onChange={e => set('numero_lot', e.target.value)} /></label>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <label className="field" style={{ flex: '1 1 180px' }}>{t('qhse.ana.nature')}
                <input value={f.nature} onChange={e => set('nature', e.target.value)} /></label>
              <label className="field" style={{ flex: '1 1 120px' }}>DP
                <input type="date" value={f.dp} onChange={e => set('dp', e.target.value)} /></label>
              <label className="field" style={{ flex: '1 1 120px' }}>DE
                <input type="date" value={f.de} onChange={e => set('de', e.target.value)} /></label>
            </div>
            <label className="field">{t('qhse.ana.motif')}
              <input value={f.motif} onChange={e => set('motif', e.target.value)} /></label>
            <div><button type="submit" className="btn btn-primary" disabled={!f.product_id}>{t('qhse.ana.createSample')}</button></div>
          </form>
        </div>
      )}

      <div className="card" style={{ marginBottom: 12, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
        <label className="field" style={{ margin: 0 }}>BU
          <select value={flt.bu} onChange={e => setFilter('bu', e.target.value)}>
            <option value="">{t('qhse.ana.all')}</option>{bus.map(x => <option key={x.id} value={x.id}>{x.nom}</option>)}
          </select></label>
        <label className="field" style={{ margin: 0 }}>{t('qhse.ana.format')}
          <select value={flt.format} onChange={e => setFilter('format', e.target.value)}>
            <option value="">{t('qhse.ana.all')}</option>{formatOptions.map(x => <option key={x} value={x}>{x}</option>)}
          </select></label>
        <label className="field" style={{ margin: 0 }}>{t('qhse.ana.nature')}
          <select value={flt.nature} onChange={e => setFilter('nature', e.target.value)}>
            <option value="">{t('qhse.ana.all')}</option>{natureOptions.map(x => <option key={x} value={x}>{x}</option>)}
          </select></label>
        <label className="field" style={{ margin: 0 }}>{t('qhse.ana.conf')}
          <select value={flt.verdict} onChange={e => setFilter('verdict', e.target.value)}>
            <option value="">{t('qhse.ana.all')}</option>
            <option value="conforme">{t('qhse.conf.conforme')}</option>
            <option value="non_conforme">{t('qhse.conf.non_conforme')}</option>
            <option value="en_attente">{t('qhse.conf.en_attente')}</option>
          </select></label>
        <label className="field" style={{ margin: 0 }}>{t('qhse.ana.dateAnalyse')} ≥
          <input type="date" value={flt.from} onChange={e => setFilter('from', e.target.value)} /></label>
        <label className="field" style={{ margin: 0 }}>{t('qhse.ana.dateAnalyse')} ≤
          <input type="date" value={flt.to} onChange={e => setFilter('to', e.target.value)} /></label>
        <button className="btn btn-secondary btn-sm" onClick={() => setFlt(EMPTY_FILTERS)}>{t('qhse.ana.resetFilters')}</button>
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr><th>N°</th><th>{t('qhse.ana.product')}</th><th>{t('qhse.dash.entite')}</th><th>{t('qhse.ana.lot')}</th><th>{t('qhse.ana.dateAnalyse')}</th><th>{t('qhse.ana.conf')}</th><th>{t('qhse.ana.analyses')}</th><th></th></tr></thead>
          <tbody>
            {paged.map(s => (
              <tr key={s.id}>
                <td>{s.numero}</td>
                <td>{s.product_nom || s.nature || '—'}{s.format_libelle ? ` · ${s.format_libelle}` : ''}</td>
                <td>{s.entite_code || '—'}</td>
                <td>{s.numero_lot || '—'}</td>
                <td>{fdate(s.derniere_analyse)}</td>
                <td>{s.nb_analyses > 0 ? <ConfBadge value={s.verdict} t={t} /> : '—'}</td>
                <td>{s.nb_analyses}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <Link to={`/qhse/analyses/echantillon/${s.id}`}>{t('qhse.ana.open')}</Link>
                  {' · '}
                  <a style={{ cursor: 'pointer', color: 'var(--status-red-fg)' }} onClick={() => remove(s)}>{t('qhse.ana.delete')}</a>
                </td>
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={8} className="empty-row">{t('qhse.ana.none')}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} total={filtered.length} pageSize={PAGE_SIZE} onPage={setPage} />
    </div>
  );
}
