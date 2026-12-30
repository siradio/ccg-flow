import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend,
  PieChart, Pie, Cell, BarChart,
} from 'recharts';
import client from '../../api/client';
import QhseSubnav from './QhseSubnav';
import { useI18n } from '../../i18n/I18nContext';

// Couleurs de statut (cohérentes avec les badges de conformité QHSE).
const CONF_COLORS = { conforme: '#15803d', non_conforme: '#b91c1c', en_attente: '#b45309', sans_spec: '#94a3b8' };
const DEC_COLORS = { libere: '#15803d', bloque: '#b91c1c', rebut: '#7f1d1d', derogation: '#b45309' };
const NIVEAU_COLORS = { faible: '#15803d', modere: '#2563eb', eleve: '#b45309', critique: '#b91c1c' };
const PRIMARY = 'var(--color-primary, #2563eb)';

// Taux de conformité = conformes / (conformes + non conformes) ; « en attente / sans spec » exclus.
function tauxConformite(map) {
  const ok = map.conforme || 0, ko = map.non_conforme || 0;
  if (ok + ko === 0) return null;
  return Math.round((ok / (ok + ko)) * 100);
}
const toPie = (map, labeler) => Object.entries(map || {}).map(([k, v]) => ({ key: k, name: labeler(k), value: v }));

function Tile({ label, value, hint, tone }) {
  const color = tone === 'bad' ? '#b91c1c' : tone === 'warn' ? '#b45309' : tone === 'good' ? '#15803d' : 'var(--color-text)';
  return (
    <div className="card" style={{ flex: '1 1 150px', minWidth: 140 }}>
      <div className="muted" style={{ fontSize: 12, textTransform: 'uppercase', letterSpacing: '.03em' }}>{label}</div>
      <div style={{ fontSize: 28, fontWeight: 700, color }}>{value}</div>
      {hint && <div className="muted" style={{ fontSize: 12 }}>{hint}</div>}
    </div>
  );
}

function ChartCard({ title, children, flex = '1 1 360px', height = 240 }) {
  return (
    <div className="card" style={{ flex, minWidth: 300 }}>
      <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>{title}</div>
      <ResponsiveContainer width="100%" height={height}>{children}</ResponsiveContainer>
    </div>
  );
}

function Donut({ data, colors, labeler }) {
  if (!data.length) return <EmptyChart />;
  return (
    <PieChart>
      <Pie data={data} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
        {data.map(d => <Cell key={d.key} fill={(colors && colors[d.key]) || PRIMARY} />)}
      </Pie>
      <Tooltip formatter={(v, n) => [v, labeler ? labeler(n) : n]} />
      <Legend />
    </PieChart>
  );
}
function EmptyChart() {
  const { t } = useI18n();
  return <div className="muted" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>{t('qhse.dash.rien')}</div>;
}

export default function QhseDashboard() {
  const { t } = useI18n();
  const [d, setD] = useState(null);
  const [entities, setEntities] = useState([]);
  const [bus, setBus] = useState([]);
  const [filters, setFilters] = useState({ from: '', to: '', entityId: '', businessUnitId: '' });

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
    client.get('/qhse/dashboard', { params: p }).then(r => setD(r.data)).catch(() => {});
  }, [filters]);

  const setF = (k, v) => setFilters(f => ({ ...f, [k]: v }));
  const resetF = () => setFilters({ from: '', to: '', entityId: '', businessUnitId: '' });

  // Cascade entité → BU : choisir une entité ne propose que ses BU (business_units.entity_id).
  // Changer d'entité réinitialise la BU sélectionnée si elle ne relève plus de cette entité.
  const shownBus = filters.entityId ? bus.filter(b => String(b.entity_id) === String(filters.entityId)) : bus;
  const onEntityChange = (v) => setFilters(f => {
    const keepBu = !v || bus.some(b => String(b.id) === String(f.businessUnitId) && String(b.entity_id) === String(v));
    return { ...f, entityId: v, businessUnitId: keepBu ? f.businessUnitId : '' };
  });

  if (!d) return <div><QhseSubnav /><p style={{ padding: 16 }}>{t('common.loading') || '…'}</p></div>;

  const tAna = tauxConformite(d.analyses.parConformite);
  const tProd = tauxConformite(d.production.parConformiteLots || d.production.parConformite);
  const tExp = tauxConformite(d.expeditions.parConformite);
  const confData = toPie(d.analyses.parConformite, k => t('qhse.conf.' + k));
  const lotsData = toPie(d.lots, k => (t('qhse.dec.' + k).startsWith('qhse.') ? k : t('qhse.dec.' + k)));
  // Taux de libération des lots = part des lots « libérés » parmi tous les lots ayant reçu une
  // décision qualité (libéré / bloqué / rebut / dérogation). Calculé sur les DÉCISIONS de libération
  // (d.liberation, même population que l'écran « Libération des lots » : lots de stock ET hors stock).
  const lotsDecides = (d.liberation && d.liberation.total) || 0;
  const lotsLiberes = (d.liberation && d.liberation.liberes) || 0;
  const tLib = lotsDecides ? Math.round((lotsLiberes / lotsDecides) * 100) : null;
  const graviteData = (d.nc.parGravite || []).map(x => ({ name: x.k, value: x.n }));
  const niveauData = toPie(d.sstRisks?.parNiveau, k => t('qhse.sstniv.' + k));
  const accTypeData = toPie(d.sstAccidents?.parType, k => t('qhse.ssttype.' + k));
  const tHyg = tauxConformite(d.hygiene?.parConformite || {});
  const hygTypeData = (d.hygiene?.parType || []).map(x => ({ name: x.type, conformes: x.conformes, non_conformes: x.non_conformes }));

  return (
    <div>
      <QhseSubnav />
      <h1 className="page-title">{t('qhse.dash.title')}</h1>

      {/* Filtres : période / entité / BU */}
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

      {/* KPIs */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <Tile label={t('qhse.dash.lotsAnalyses')} value={d.analyses.lots ?? d.analyses.total}
          hint={tAna == null ? t('qhse.dash.noVerdict') : `${tAna}% ${t('qhse.dash.conformes')}`}
          tone={tAna == null ? null : tAna >= 90 ? 'good' : tAna >= 70 ? 'warn' : 'bad'} />
        <Tile label={t('qhse.dash.production')} value={d.production.lots ?? d.production.total}
          hint={tProd == null ? '—' : `${tProd}% ${t('qhse.dash.conformes')}`} tone={tProd == null ? null : tProd >= 90 ? 'good' : 'warn'} />
        <Tile label={t('qhse.dash.expeditions')} value={d.expeditions.total}
          hint={tExp == null ? '—' : `${tExp}% ${t('qhse.dash.conformes')}`} tone={tExp == null ? null : tExp >= 90 ? 'good' : 'warn'} />
        <Tile label={t('qhse.dash.tauxLiberation')} value={tLib == null ? '—' : `${tLib}%`}
          hint={tLib == null ? t('qhse.dash.noLots') : `${lotsLiberes}/${lotsDecides} ${t('qhse.dash.liberes')}`}
          tone={tLib == null ? null : tLib >= 90 ? 'good' : tLib >= 70 ? 'warn' : 'bad'} />
        <Tile label={t('qhse.dash.ncOuvertes')} value={d.nc.ouvertes} hint={`${d.nc.total} ${t('qhse.dash.total')}`} tone={d.nc.ouvertes > 0 ? 'warn' : 'good'} />
        <Tile label={t('qhse.dash.capaRetard')} value={d.capaRetard.length} tone={d.capaRetard.length > 0 ? 'bad' : 'good'} />
      </div>

      {/* KPIs — nouveaux modules */}
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
        <Tile label={t('qhse.dash.reclamations')} value={d.complaints?.ouvertes ?? 0} hint={`${d.complaints?.total ?? 0} ${t('qhse.dash.total')}`} tone={(d.complaints?.ouvertes ?? 0) > 0 ? 'warn' : 'good'} />
        <Tile label={t('qhse.dash.auditsPlanifies')} value={d.audits?.planifies ?? 0} hint={`${d.audits?.total ?? 0} ${t('qhse.dash.total')}`} />
        <Tile label={t('qhse.dash.metroAVerifier')} value={d.metrologie?.aVerifier ?? 0} hint={`${d.metrologie?.total ?? 0} ${t('qhse.dash.enService')}`} tone={(d.metrologie?.aVerifier ?? 0) > 0 ? 'bad' : 'good'} />
        <Tile label={t('qhse.dash.sstRisques')} value={d.sstRisks?.eleveCritique ?? 0} hint={t('qhse.dash.eleveCritique')} tone={(d.sstRisks?.eleveCritique ?? 0) > 0 ? 'warn' : 'good'} />
        <Tile label={t('qhse.dash.accidents')} value={d.sstAccidents?.total ?? 0} hint={`${d.sstAccidents?.avecArret ?? 0} ${t('qhse.dash.avecArret')}`} tone={(d.sstAccidents?.avecArret ?? 0) > 0 ? 'bad' : null} />
        <Tile label={t('qhse.dash.actionsRetard')} value={d.actions?.enRetard ?? 0} hint={`${d.actions?.ouvertes ?? 0} ${t('qhse.dash.ouvertes')}`} tone={(d.actions?.enRetard ?? 0) > 0 ? 'bad' : 'good'} />
        <Tile label={t('qhse.dash.docsAReviser')} value={d.documents?.aReviser ?? 0} hint={`${d.documents?.total ?? 0} ${t('qhse.dash.total')}`} tone={(d.documents?.aReviser ?? 0) > 0 ? 'warn' : 'good'} />
        <Tile label={t('qhse.dash.tf')} value={d.sstIndicateurs?.tf ?? '—'} hint={`TF ${d.sstIndicateurs?.annee ?? ''}`} tone={(d.sstIndicateurs?.tf ?? 0) > 20 ? 'bad' : null} />
        <Tile label={t('qhse.dash.tg')} value={d.sstIndicateurs?.tg ?? '—'} hint={`TG ${d.sstIndicateurs?.annee ?? ''}`} tone={(d.sstIndicateurs?.tg ?? 0) > 1 ? 'bad' : null} />
      </div>

      {/* Contrôle MP/EM (matières premières & emballages) — résumé, comme le produit fini */}
      {d.mpem && (() => {
        const m = d.mpem; const tConfM = m.taux_conformite;
        return (
          <>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 4, marginBottom: 8, gap: 12, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0 }}>{t('qhse.dash.mpemTitre')}</h3>
              <Link to="/qhse/mpem/tableau-de-bord" style={{ fontSize: 12.5, fontWeight: 600, textDecoration: 'none', color: '#0e7490' }}>{t('qhse.dash.mpemOpen')}</Link>
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
              <Tile label={t('qhse.dash.mpemDossiersEnCours')} value={m.dossiers?.en_cours ?? 0} tone={(m.dossiers?.en_cours ?? 0) > 0 ? 'warn' : null} />
              <Tile label={t('qhse.dash.mpemQualifies')} value={m.dossiers?.qualifies ?? 0} tone="good" />
              <Tile label={t('qhse.dash.mpemReceptions')} value={m.receptions?.total ?? 0} />
              <Tile label={t('qhse.dash.mpemLotsLiberes')} value={m.lots?.liberes ?? 0} tone="good" />
              <Tile label={t('qhse.dash.mpemLotsBloques')} value={(m.lots?.bloques ?? 0) + (m.lots?.rejetes ?? 0)} tone={((m.lots?.bloques ?? 0) + (m.lots?.rejetes ?? 0)) > 0 ? 'bad' : 'good'} />
              <Tile label={t('qhse.dash.mpemTauxConf')} value={tConfM == null ? '—' : `${tConfM}%`}
                tone={tConfM == null ? null : tConfM >= 90 ? 'good' : tConfM >= 70 ? 'warn' : 'bad'} />
            </div>
          </>
        );
      })()}

      {/* Hygiène (inspections) */}
      <h3 style={{ marginTop: 4, marginBottom: 8 }}>{t('qhse.dash.hygiene')}</h3>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <Tile label={t('qhse.dash.hyInspections')} value={d.hygiene?.total ?? 0}
          hint={tHyg == null ? t('qhse.dash.noVerdict') : `${tHyg}% ${t('qhse.dash.hyConformes')}`}
          tone={tHyg == null ? null : tHyg >= 90 ? 'good' : tHyg >= 70 ? 'warn' : 'bad'} />
        <Tile label={t('qhse.dash.nonConformes')} value={d.hygiene?.parConformite?.non_conforme ?? 0}
          tone={(d.hygiene?.parConformite?.non_conforme ?? 0) > 0 ? 'bad' : 'good'} />
        <Tile label={t('qhse.dash.hyBrouillons')} value={d.hygiene?.brouillons ?? 0}
          tone={(d.hygiene?.brouillons ?? 0) > 0 ? 'warn' : null} />
      </div>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
        <ChartCard title={t('qhse.dash.hyParType')} flex="2 1 520px" height={260}>
          {hygTypeData.length
            ? <BarChart data={hygTypeData} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="conformes" name={t('qhse.conf.conforme')} stackId="h" fill="#15803d" barSize={16} radius={[0, 0, 0, 0]} />
                <Bar dataKey="non_conformes" name={t('qhse.conf.non_conforme')} stackId="h" fill="#b91c1c" barSize={16} radius={[0, 4, 4, 0]} />
              </BarChart>
            : <EmptyChart />}
        </ChartCard>
        <div className="card" style={{ flex: '1 1 360px', minWidth: 300 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>{t('qhse.dash.hyNonConformes')}</div>
          <div className="table-wrap"><table><thead><tr>
            <th>{t('qhse.dash.hyDate')}</th><th>{t('qhse.dash.hyType')}</th><th>{t('qhse.dash.hyZone')}</th><th>{t('qhse.dash.entite')}</th>
          </tr></thead><tbody>
            {(d.hygiene?.nonConformes || []).map(i => (
              <tr key={i.id}>
                <td><Link to={`/qhse/inspections/${i.id}`}>{i.date_inspection || '—'}</Link></td>
                <td>{i.type_libelle || '—'}</td><td>{i.zone || '—'}</td><td>{i.entite || '—'}</td>
              </tr>
            ))}
            {(d.hygiene?.nonConformes || []).length === 0 && <tr><td colSpan={4} className="empty-row">{t('qhse.dash.rien')}</td></tr>}
          </tbody></table></div>
        </div>
      </div>

      {/* Graphiques */}
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 16 }}>
        <ChartCard title={t('qhse.dash.tendance')} flex="2 1 520px" height={260}>
          <ComposedChart data={d.tendance} margin={{ top: 6, right: 12, left: -16, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="mois" tick={{ fontSize: 12 }} />
            <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
            <Tooltip />
            <Legend />
            <Bar dataKey="analyses" name={t('qhse.dash.analyses')} fill={PRIMARY} radius={[4, 4, 0, 0]} barSize={18} />
            <Bar dataKey="analyses_nc" name={t('qhse.dash.nonConformes')} fill="#b91c1c" radius={[4, 4, 0, 0]} barSize={18} />
            <Line dataKey="nc" name={t('qhse.dash.ncOuvertes')} stroke="#b45309" strokeWidth={2} dot={{ r: 3 }} />
            <Line dataKey="inspections" name={t('qhse.dash.hyInspections')} stroke="#0ea5e9" strokeWidth={2} dot={{ r: 3 }} />
          </ComposedChart>
        </ChartCard>

        <ChartCard title={t('qhse.dash.confAnalyses')} flex="1 1 300px" height={260}>
          <Donut data={confData} colors={CONF_COLORS} labeler={n => n} />
        </ChartCard>
      </div>

      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
        <ChartCard title={t('qhse.dash.ncGravite')}>
          {graviteData.length
            ? <BarChart data={graviteData} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="value" name={t('qhse.dash.ncOuvertes')} fill="#b45309" radius={[0, 4, 4, 0]} barSize={20} />
              </BarChart>
            : <EmptyChart />}
        </ChartCard>

        <ChartCard title={t('qhse.dash.lots')}>
          <Donut data={lotsData} colors={DEC_COLORS} labeler={n => n} />
        </ChartCard>
      </div>

      {/* Graphiques — SST */}
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
        <ChartCard title={t('qhse.dash.sstParNiveau')}>
          <Donut data={niveauData} colors={NIVEAU_COLORS} labeler={n => n} />
        </ChartCard>
        <ChartCard title={t('qhse.dash.accParType')}>
          {accTypeData.length
            ? <BarChart data={accTypeData} layout="vertical" margin={{ left: 20, right: 20 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
                <YAxis type="category" dataKey="name" width={150} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="value" name={t('qhse.dash.accidents')} fill="#b91c1c" radius={[0, 4, 4, 0]} barSize={18} />
              </BarChart>
            : <EmptyChart />}
        </ChartCard>
      </div>

      {/* Listes de suivi */}
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 380px' }}>
          <h3>{t('qhse.dash.ncOuvertes')}</h3>
          <div className="table-wrap"><table><thead><tr>
            <th>N°</th><th>{t('qhse.nc.date')}</th><th>{t('qhse.nc.gravite')}</th><th>{t('qhse.ana.statut')}</th>
          </tr></thead><tbody>
            {d.ncOuvertes.map(n => (
              <tr key={n.id}>
                <td><Link to={`/qhse/non-conformites/${n.id}`}>{n.numero}</Link></td>
                <td>{n.date_detection || '—'}</td><td>{n.severity_libelle || '—'}</td><td>{t('qhse.ncstatut.' + n.statut)}</td>
              </tr>
            ))}
            {d.ncOuvertes.length === 0 && <tr><td colSpan={4} className="empty-row">{t('qhse.dash.rien')}</td></tr>}
          </tbody></table></div>
        </div>

        <div style={{ flex: '1 1 380px' }}>
          <h3>{t('qhse.dash.capaRetard')}</h3>
          <div className="table-wrap"><table><thead><tr>
            <th>NC</th><th>{t('qhse.nc.action')}</th><th>{t('qhse.nc.responsable')}</th><th>{t('qhse.nc.echeance')}</th>
          </tr></thead><tbody>
            {d.capaRetard.map(a => (
              <tr key={a.id}>
                <td><Link to={`/qhse/non-conformites/${a.nc_id}`}>{a.nc_numero}</Link></td>
                <td>{a.description || '—'}</td><td>{a.responsable || '—'}</td>
                <td style={{ color: '#b91c1c' }}>{a.echeance}</td>
              </tr>
            ))}
            {d.capaRetard.length === 0 && <tr><td colSpan={4} className="empty-row">{t('qhse.dash.rien')}</td></tr>}
          </tbody></table></div>
        </div>
      </div>

      {/* Listes de suivi — nouveaux modules */}
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', marginTop: 18 }}>
        <div style={{ flex: '1 1 380px' }}>
          <h3>{t('qhse.dash.actionsRetard')}</h3>
          <div className="table-wrap"><table><thead><tr>
            <th>N°</th><th>{t('qhse.act.origine')}</th><th>{t('qhse.nc.responsable')}</th><th>{t('qhse.nc.echeance')}</th>
          </tr></thead><tbody>
            {(d.actionsRetard || []).map(a => (
              <tr key={a.id}>
                <td><Link to="/qhse/actions">{a.numero}</Link></td>
                <td>{t('qhse.actorig.' + a.origine)}</td><td>{a.responsable || '—'}</td>
                <td style={{ color: '#b91c1c' }}>{a.echeance}</td>
              </tr>
            ))}
            {(d.actionsRetard || []).length === 0 && <tr><td colSpan={4} className="empty-row">{t('qhse.dash.rien')}</td></tr>}
          </tbody></table></div>
        </div>

        <div style={{ flex: '1 1 380px' }}>
          <h3>{t('qhse.dash.metroAVerifier')}</h3>
          <div className="table-wrap"><table><thead><tr>
            <th>{t('qhse.eq.code')}</th><th>{t('qhse.eq.libelle')}</th><th>{t('qhse.eq.prochaine')}</th>
          </tr></thead><tbody>
            {(d.equipementsAVerifier || []).map(e => (
              <tr key={e.id}>
                <td><Link to="/qhse/equipements">{e.code || '—'}</Link></td>
                <td>{e.libelle || '—'}</td><td style={{ color: '#b91c1c' }}>{e.prochaine_verif}</td>
              </tr>
            ))}
            {(d.equipementsAVerifier || []).length === 0 && <tr><td colSpan={3} className="empty-row">{t('qhse.dash.rien')}</td></tr>}
          </tbody></table></div>
        </div>

        <div style={{ flex: '1 1 380px' }}>
          <h3>{t('qhse.dash.docsAReviser')}</h3>
          <div className="table-wrap"><table><thead><tr>
            <th>{t('qhse.doc.reference')}</th><th>{t('qhse.doc.titre')}</th><th>{t('qhse.doc.version')}</th><th>{t('qhse.doc.dateRevision')}</th>
          </tr></thead><tbody>
            {(d.documentsAReviser || []).map(doc => (
              <tr key={doc.id}>
                <td><Link to="/qhse/documents">{doc.reference || '—'}</Link></td>
                <td>{doc.titre}</td><td>{doc.version}</td><td style={{ color: '#b45309' }}>{doc.date_revision}</td>
              </tr>
            ))}
            {(d.documentsAReviser || []).length === 0 && <tr><td colSpan={4} className="empty-row">{t('qhse.dash.rien')}</td></tr>}
          </tbody></table></div>
        </div>
      </div>
    </div>
  );
}
