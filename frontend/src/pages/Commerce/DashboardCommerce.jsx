import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer, LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend,
} from 'recharts';
import client from '../../api/client';
import CommerceSubnav from './CommerceSubnav';
import { ExportButtons } from '../../utils/exportData';
import { useI18n } from '../../i18n/I18nContext';

const money = (n) => (Number(n) || 0).toLocaleString('fr-FR') + ' GNF';
const short = (n) => {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1e9) return (v / 1e9).toFixed(1).replace('.0', '') + ' Md';
  if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(0) + ' M';
  if (Math.abs(v) >= 1e3) return (v / 1e3).toFixed(0) + ' k';
  return String(v);
};
const pct = (n) => (n == null ? '—' : n.toLocaleString('fr-FR') + ' %');
const curMonth = () => new Date().toISOString().slice(0, 7);
const MOIS_COURT = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];
const ymd = (d) => d.toISOString().slice(0, 10);
// Plage par défaut selon la granularité : ~12 semaines / 12 mois / 8 trimestres jusqu'à aujourd'hui.
function defRange(g) {
  const au = new Date(); const du = new Date(au);
  if (g === 'semaine') du.setDate(du.getDate() - 7 * 12);
  else if (g === 'trimestre') du.setMonth(du.getMonth() - 24);
  else du.setMonth(du.getMonth() - 11);
  return { du: ymd(du), au: ymd(au) };
}
const STATUT_COLOR = {
  'Objectif dépassé': '#128a54', 'Objectif atteint': '#2554e0',
  'À surveiller': '#b45309', 'En retard': '#dc2626', 'Sans objectif': '#6b7280',
};

function Kpi({ label, value, accent }) {
  return (
    <div className="card" style={{ flex: '1 1 150px', minWidth: 150 }}>
      <div style={{ fontSize: 12, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '.03em' }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4, color: accent, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
    </div>
  );
}

export default function DashboardCommerce() {
  const { t } = useI18n();
  const [mois, setMois] = useState(curMonth());
  const [bus, setBus] = useState([]);
  const [buId, setBuId] = useState('');
  const [data, setData] = useState(null);
  const [evolution, setEvolution] = useState([]);
  const [error, setError] = useState('');
  // Variation des ventes (versements validés) : granularité + plage de dates.
  const [gran, setGran] = useState('mois');
  const [range, setRange] = useState(() => defRange('mois'));
  const [variation, setVariation] = useState([]);
  const changeGran = (g) => { setGran(g); setRange(defRange(g)); };

  useEffect(() => { client.get('/business-units/mine').then(r => setBus(r.data)).catch(() => {}); }, []);

  const annee = mois.slice(0, 4);

  useEffect(() => {
    setError('');
    const p = new URLSearchParams({ mois });
    if (buId) p.append('business_unit_id', buId);
    client.get('/commerce/dashboard?' + p.toString()).then(r => setData(r.data)).catch(e => setError(e.response?.data?.error || t('com.dash.error')));
  }, [mois, buId]);

  useEffect(() => {
    const p = new URLSearchParams({ annee });
    if (buId) p.append('business_unit_id', buId);
    client.get('/commerce/dashboard/evolution?' + p.toString()).then(r => setEvolution(r.data.mois || [])).catch(() => setEvolution([]));
  }, [annee, buId]);

  useEffect(() => {
    const p = new URLSearchParams({ granularite: gran, du: range.du, au: range.au });
    if (buId) p.append('business_unit_id', buId);
    client.get('/commerce/dashboard/variation?' + p.toString()).then(r => setVariation(r.data.points || [])).catch(() => setVariation([]));
  }, [gran, range.du, range.au, buId]);

  const k = data?.kpi;
  const evoData = useMemo(() => evolution.map(m => ({
    label: MOIS_COURT[Number(m.mois.slice(5, 7)) - 1],
    Objectif: m.objectif_total, Réalisé: m.realise_total,
  })), [evolution]);

  // Libellé lisible d'un bucket selon la granularité (clés serveur : IYYY-"W"IW / YYYY-MM / YYYY-"Q"Q).
  const varLabel = (key) => {
    if (gran === 'semaine') { const [y, w] = key.split('-W'); return `S${w} ${y}`; }
    if (gran === 'trimestre') { const [y, q] = key.split('-Q'); return `T${q} ${y}`; }
    const [y, m] = key.split('-'); return `${MOIS_COURT[Number(m) - 1]} ${y}`;
  };
  const varData = useMemo(() => variation.map(pt => ({ label: varLabel(pt.key), Ventes: pt.total })), [variation, gran]);
  const varExportCols = [
    { key: 'periode', label: t('com.var.periode') },
    { key: 'ventes', label: t('com.serie.ventes'), type: 'number' },
  ];
  const varExportRows = useMemo(() => variation.map(pt => ({ periode: varLabel(pt.key), ventes: pt.total })), [variation, gran]);

  const exportCols = [
    { key: 'rang', label: 'Rang', type: 'number' }, { key: 'code', label: 'Code' }, { key: 'nom', label: 'Commercial' },
    { key: 'business_unit_nom', label: 'BU' }, { key: 'objectif', label: 'Objectif', type: 'number' },
    { key: 'realise', label: 'Réalisé', type: 'number' }, { key: 'taux', label: '%', type: 'number' },
    { key: 'ecart', label: 'Écart', type: 'number' }, { key: 'moyenne_jour', label: 'Moy/jour', type: 'number' },
    { key: 'projection', label: 'Projection', type: 'number' }, { key: 'statut', label: 'Statut' },
  ];
  const exportRows = useMemo(() => (data?.lignes || []).map(l => ({ ...l, nom: `${l.prenom || ''} ${l.nom || ''}`.trim() })), [data]);

  return (
    <div>
      <CommerceSubnav />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <h1 className="page-title" style={{ margin: 0 }}>{t('com.dash.title')}</h1>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="month" value={mois} onChange={e => setMois(e.target.value)} />
          <select value={buId} onChange={e => setBuId(e.target.value)}>
            <option value="">{t('com.dash.allBu')}</option>
            {bus.map(b => <option key={b.id} value={String(b.id)}>{b.nom}</option>)}
          </select>
        </div>
      </div>
      {error && <div className="alert alert-danger">{error}</div>}

      {k && (
        <>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '14px 0' }}>
            <Kpi label={t('com.dash.objectifTotal')} value={money(k.objectif_total)} />
            <Kpi label={t('com.dash.realise')} value={money(k.realise_total)} accent="#128a54" />
            <Kpi label={t('com.dash.ecart')} value={money(k.ecart)} accent={k.ecart < 0 ? '#dc2626' : '#128a54'} />
            <Kpi label={t('com.dash.tauxRealisation')} value={pct(k.taux)} />
            <Kpi label={t('com.dash.projection')} value={money(k.projection_total)} />
            <Kpi label={t('com.dash.reste')} value={money(k.reste)} />
            <Kpi label={t('com.dash.commerciauxActifs')} value={k.commerciaux_actifs} />
          </div>

          <div className="card" style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 15 }}>{t('com.dash.evoTitle', { annee })}</h2>
              <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{t('com.dash.daysElapsed', { ecoules: data.joursEcoules, total: data.joursMois })}</span>
            </div>
            <div style={{ width: '100%', height: 300, marginTop: 10 }}>
              <ResponsiveContainer>
                <LineChart data={evoData} margin={{ top: 6, right: 16, left: 6, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis tickFormatter={short} width={64} tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(v) => money(v)} />
                  <Legend />
                  <Line type="monotone" dataKey="Réalisé" name={t('com.serie.realise')} stroke="#128a54" strokeWidth={2.5} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="Objectif" name={t('com.serie.objectif')} stroke="#2554e0" strokeWidth={2} strokeDasharray="5 4" dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card" style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: 15 }}>{t('com.var.title')}</h2>
                <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{t('com.var.subtitle')}</span>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <select value={gran} onChange={e => changeGran(e.target.value)}>
                  <option value="semaine">{t('com.var.semaine')}</option>
                  <option value="mois">{t('com.var.mois')}</option>
                  <option value="trimestre">{t('com.var.trimestre')}</option>
                </select>
                <label style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{t('com.var.from')}</label>
                <input type="date" value={range.du} onChange={e => setRange(r => ({ ...r, du: e.target.value }))} />
                <label style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{t('com.var.to')}</label>
                <input type="date" value={range.au} onChange={e => setRange(r => ({ ...r, au: e.target.value }))} />
                <ExportButtons filename={`variation_ventes_${gran}_${range.du}_${range.au}`} columns={varExportCols} rows={varExportRows} />
              </div>
            </div>
            <div style={{ width: '100%', height: 300, marginTop: 10 }}>
              <ResponsiveContainer>
                <LineChart data={varData} margin={{ top: 6, right: 16, left: 6, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis tickFormatter={short} width={64} tick={{ fontSize: 12 }} />
                  <Tooltip formatter={(v) => money(v)} />
                  <Legend />
                  <Line type="monotone" dataKey="Ventes" name={t('com.serie.ventes')} stroke="#2554e0" strokeWidth={2.5} dot={{ r: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h2 style={{ margin: 0, fontSize: 15 }}>{t('com.dash.perfTitle', { mois: MOIS_COURT[Number(mois.slice(5, 7)) - 1], annee })}</h2>
            <ExportButtons filename={`dashboard_commerce_${mois}`} columns={exportCols} rows={exportRows} />
          </div>
          <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>{t('com.dash.thRang')}</th><th>{t('com.dash.thCommercial')}</th><th>{t('com.dash.thBu')}</th>
                  <th style={{ textAlign: 'right' }}>{t('com.dash.thObjectif')}</th><th style={{ textAlign: 'right' }}>{t('com.dash.thRealise')}</th>
                  <th style={{ textAlign: 'right' }}>{t('com.dash.thTaux')}</th><th style={{ textAlign: 'right' }}>{t('com.dash.thEcart')}</th>
                  <th style={{ textAlign: 'right' }}>{t('com.dash.thMoyJour')}</th><th style={{ textAlign: 'right' }}>{t('com.dash.thProjection')}</th><th>{t('com.dash.thStatut')}</th>
                </tr>
              </thead>
              <tbody>
                {data.lignes.map(l => (
                  <tr key={l.commercial_id}>
                    <td>{l.rang || '—'}</td>
                    <td><Link to={`/commerce/commerciaux/${l.commercial_id}`}>{l.code} — {l.prenom || ''} {l.nom || ''}</Link></td>
                    <td>{l.business_unit_nom || '—'}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{money(l.objectif)}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>{money(l.realise)}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{pct(l.taux)}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: l.ecart < 0 ? '#dc2626' : '#128a54' }}>{money(l.ecart)}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{money(l.moyenne_jour)}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{money(l.projection)}</td>
                    <td><span className="badge" style={{ background: STATUT_COLOR[l.statut], color: '#fff' }}>{t('com.perfStatut.' + l.statut)}</span></td>
                  </tr>
                ))}
                {data.lignes.length === 0 && <tr><td colSpan={10} style={{ textAlign: 'center', color: 'var(--color-text-muted)', padding: 20 }}>{t('com.dash.empty')}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
