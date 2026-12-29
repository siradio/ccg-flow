import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import client from '../../api/client';
import SearchableSelect from '../../components/SearchableSelect.jsx';
import Pagination from '../../components/Pagination.jsx';
import QhseSubnav from './QhseSubnav';
import { useI18n } from '../../i18n/I18nContext';
import { ConfBadge } from './qhseConformite';

const PAGE_SIZE = 15; // nombre de LOTS par page (la liste est groupée par n° de lot)
const EMPTY = { date_controle: '', product_id: '', format_id: '', conditioning_line_id: '', business_unit_id: '', entity_id: '', numero_lot: '', equipe: '', responsable: '' };
const EMPTY_FILTERS = { from: '', to: '', product_id: '', line_id: '', equipe: '', entity_id: '', bu_id: '', conformite: '', statut: '', lot: '' };

// Priorité de « gravité » pour la conformité agrégée d'un lot : la pire l'emporte.
const CONF_RANK = { non_conforme: 3, en_attente: 2, conforme: 1, sans_spec: 0 };
const d10 = v => (v ? String(v).slice(0, 10) : ''); // ISO → AAAA-MM-JJ
const uniq = arr => [...new Set(arr.filter(Boolean))];

// Contrôles de production (CQ-PR003) : liste GROUPÉE PAR N° DE LOT (une ligne par lot, dépliable
// pour voir chaque saisie) + filtres. La création d'une session de contrôle en ligne reste ici ;
// les relevés horaires se saisissent dans l'écran détail.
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
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [expanded, setExpanded] = useState(() => new Set());
  const [page, setPage] = useState(1);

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
  const setFilter = (k, v) => { setFilters(p => ({ ...p, [k]: v })); setPage(1); };
  const resetFilters = () => { setFilters(EMPTY_FILTERS); setPage(1); };
  const toggle = (key) => setExpanded(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });

  async function create(e) {
    e.preventDefault(); setErr('');
    try { await client.post('/qhse/production', f); setF(EMPTY); setOpen(false); load(); }
    catch (e2) { setErr(e2.response?.data?.error || t('rh.saveError')); }
  }

  // ── Filtrage (client) ────────────────────────────────────────────────────────────────────────
  const filtered = controls.filter(c => {
    const dc = d10(c.date_controle);
    if (filters.from && (!dc || dc < filters.from)) return false;
    if (filters.to && (!dc || dc > filters.to)) return false;
    if (filters.product_id && String(c.product_id) !== String(filters.product_id)) return false;
    if (filters.line_id && String(c.conditioning_line_id) !== String(filters.line_id)) return false;
    if (filters.equipe && c.equipe !== filters.equipe) return false;
    if (filters.entity_id && String(c.entity_id) !== String(filters.entity_id)) return false;
    if (filters.bu_id && String(c.business_unit_id) !== String(filters.bu_id)) return false;
    if (filters.conformite && (c.conformite || '') !== filters.conformite) return false;
    if (filters.statut && c.statut !== filters.statut) return false;
    if (filters.lot && !String(c.numero_lot || '').toLowerCase().includes(filters.lot.toLowerCase())) return false;
    return true;
  });

  // ── Regroupement par n° de lot + produit ─────────────────────────────────────────────────────
  // Un même n° de lot peut être réutilisé sur des produits différents : on les garde distincts.
  const map = new Map();
  for (const c of filtered) {
    const lot = (c.numero_lot || '').trim();
    const key = `${lot || '__nolot__'}|p${c.product_id ?? '?'}`;
    if (!map.has(key)) map.set(key, { key, lot, items: [] });
    map.get(key).items.push(c);
  }
  const groups = [...map.values()].map(g => {
    const prods = uniq(g.items.map(c => c.product_nom));
    const dates = g.items.map(c => d10(c.date_controle)).filter(Boolean).sort();
    let worst = null;
    for (const c of g.items) if (c.conformite && (worst == null || CONF_RANK[c.conformite] > CONF_RANK[worst])) worst = c.conformite;
    const nbClot = g.items.filter(c => c.statut === 'cloture').length;
    return {
      ...g,
      produit: prods[0] || '—',
      produitPlus: prods.length > 1 ? ` (+${prods.length - 1})` : '',
      dateMin: dates[0] || '', dateMax: dates[dates.length - 1] || '',
      lignes: uniq(g.items.map(c => c.ligne_libelle)),
      equipes: uniq(g.items.map(c => c.equipe)),
      entites: uniq(g.items.map(c => c.entite_code)),
      nb: g.items.length, nbClot, conformite: worst,
      sortKey: dates[dates.length - 1] || '',
    };
  }).sort((a, b) => (b.sortKey).localeCompare(a.sortKey));

  const pagedGroups = groups.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const periode = g => (g.dateMin && g.dateMax ? (g.dateMin === g.dateMax ? g.dateMin : `${g.dateMin} → ${g.dateMax}`) : '—');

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

      {/* ── Filtres ──────────────────────────────────────────────────────────────────────────── */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="field" style={{ flex: '1 1 130px' }}>{t('qhse.dash.du')}
            <input type="date" value={filters.from} onChange={e => setFilter('from', e.target.value)} /></label>
          <label className="field" style={{ flex: '1 1 130px' }}>{t('qhse.dash.au')}
            <input type="date" value={filters.to} onChange={e => setFilter('to', e.target.value)} /></label>
          <label className="field" style={{ flex: '2 1 220px' }}>{t('qhse.ana.product')}
            <SearchableSelect value={filters.product_id} onChange={v => setFilter('product_id', v ?? '')} options={products}
              getLabel={p => p.designation} getSearch={p => `${p.designation} ${p.code || ''}`} placeholder={t('qhse.prod.tous')} /></label>
          <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.prod.ligne')}
            <select value={filters.line_id} onChange={e => setFilter('line_id', e.target.value)}>
              <option value="">{t('qhse.prod.toutes')}</option>{lines.map(x => <option key={x.id} value={x.id}>{x.libelle}</option>)}
            </select></label>
          <label className="field" style={{ flex: '1 1 120px' }}>{t('qhse.prod.equipe')}
            <select value={filters.equipe} onChange={e => setFilter('equipe', e.target.value)}>
              <option value="">{t('qhse.prod.toutes')}</option>
              <option value="matin">{t('qhse.prod.matin')}</option>
              <option value="soir">{t('qhse.prod.soir')}</option>
            </select></label>
          <label className="field" style={{ flex: '1 1 120px' }}>{t('qhse.prod.entite')}
            <select value={filters.entity_id} onChange={e => setFilter('entity_id', e.target.value)}>
              <option value="">{t('qhse.prod.toutes')}</option>{entities.map(x => <option key={x.id} value={x.id}>{x.code}</option>)}
            </select></label>
          <label className="field" style={{ flex: '1 1 150px' }}>BU
            <select value={filters.bu_id} onChange={e => setFilter('bu_id', e.target.value)}>
              <option value="">{t('qhse.prod.toutes')}</option>{bus.map(x => <option key={x.id} value={x.id}>{x.nom}</option>)}
            </select></label>
          <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.prod.conf')}
            <select value={filters.conformite} onChange={e => setFilter('conformite', e.target.value)}>
              <option value="">{t('qhse.prod.toutes')}</option>
              <option value="conforme">{t('qhse.conf.conforme')}</option>
              <option value="non_conforme">{t('qhse.conf.non_conforme')}</option>
              <option value="en_attente">{t('qhse.conf.en_attente')}</option>
              <option value="sans_spec">{t('qhse.conf.sans_spec')}</option>
            </select></label>
          <label className="field" style={{ flex: '1 1 140px' }}>{t('qhse.prod.statut')}
            <select value={filters.statut} onChange={e => setFilter('statut', e.target.value)}>
              <option value="">{t('qhse.prod.tous')}</option>
              <option value="brouillon">{t('qhse.status.brouillon')}</option>
              <option value="cloture">{t('qhse.status.cloture')}</option>
            </select></label>
          <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.prod.lot')}
            <input value={filters.lot} onChange={e => setFilter('lot', e.target.value)} placeholder={t('qhse.prod.rechercheLot')} /></label>
          <button type="button" className="btn btn-secondary" onClick={resetFilters}>{t('qhse.prod.reinit')}</button>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr>
            <th style={{ width: 28 }}></th>
            <th>{t('qhse.prod.lot')}</th><th>{t('qhse.ana.product')}</th><th>{t('qhse.prod.periode')}</th><th>{t('qhse.prod.ligne')}</th>
            <th>{t('qhse.prod.equipe')}</th><th>{t('qhse.prod.entite')}</th><th>{t('qhse.prod.nbControles')}</th>
            <th>{t('qhse.prod.conf')}</th><th>{t('qhse.prod.statut')}</th>
          </tr></thead>
          <tbody>
            {pagedGroups.map(g => {
              const isOpen = expanded.has(g.key);
              return [
                <tr key={g.key} style={{ cursor: 'pointer', background: isOpen ? 'var(--color-hover)' : undefined }} onClick={() => toggle(g.key)}>
                  <td style={{ textAlign: 'center', color: 'var(--color-text-muted)' }}>{isOpen ? '▾' : '▸'}</td>
                  <td style={{ fontWeight: 600 }}>{g.lot || <em style={{ color: 'var(--color-text-muted)', fontWeight: 400 }}>{t('qhse.prod.sansLot')}</em>}</td>
                  <td>{g.produit}{g.produitPlus}</td>
                  <td>{periode(g)}</td>
                  <td>{g.lignes.join(', ') || '—'}</td>
                  <td>{g.equipes.map(e => t('qhse.prod.' + e)).join(', ') || '—'}</td>
                  <td>{g.entites.join(', ') || '—'}</td>
                  <td>{g.nb}</td>
                  <td><ConfBadge value={g.conformite} t={t} /></td>
                  <td>{g.nbClot === g.nb ? t('qhse.status.cloture') : `${g.nbClot}/${g.nb} ${t('qhse.prod.clotures')}`}</td>
                </tr>,
                ...(isOpen ? g.items.map(c => (
                  <tr key={g.key + '-' + c.id} style={{ background: 'var(--color-bg-subtle, rgba(0,0,0,0.015))' }}>
                    <td></td>
                    <td style={{ color: 'var(--color-text-muted)', fontSize: 12.5, paddingLeft: 18 }}>{c.numero}</td>
                    <td>{c.product_nom || '—'}{c.format_libelle ? ` · ${c.format_libelle}` : ''}</td>
                    <td>{d10(c.date_controle) || '—'}</td>
                    <td>{c.ligne_libelle || '—'}</td>
                    <td>{c.equipe ? t('qhse.prod.' + c.equipe) : '—'}</td>
                    <td>{c.entite_code || '—'}</td>
                    <td><Link to={`/qhse/production/${c.id}`}>{t('qhse.ana.open')}</Link></td>
                    <td><ConfBadge value={c.conformite} t={t} /></td>
                    <td>{t('qhse.status.' + c.statut)}</td>
                  </tr>
                )) : []),
              ];
            })}
            {controls.length === 0 && <tr><td colSpan={10} className="empty-row">{t('qhse.prod.none')}</td></tr>}
            {controls.length > 0 && groups.length === 0 && <tr><td colSpan={10} className="empty-row">{t('qhse.prod.noneFilter')}</td></tr>}
          </tbody>
        </table>
      </div>
      <Pagination page={page} total={groups.length} pageSize={PAGE_SIZE} onPage={setPage} />
    </div>
  );
}
