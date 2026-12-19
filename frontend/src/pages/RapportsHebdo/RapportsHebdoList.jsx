import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ResponsiveContainer, ComposedChart, BarChart, Bar, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend, ReferenceLine,
  PieChart, Pie, Cell,
} from 'recharts';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel, isSuperAdmin, canWriteBusinessUnit } from '../../auth/AuthContext';

// Module « Rapport hebdomadaire BU » — liste cloisonnée + création.
// Chaque BU ne voit que ses rapports (cloisonnement serveur) ; la Direction (sous-module
// rapports_hebdo.synthese) voit toutes les BU.
const SAISIE = 'rapports_hebdo.saisie';
const SYNTHESE = 'rapports_hebdo.synthese';
const DASHBOARD = 'rapports_hebdo.dashboard';

const STATUTS = {
  brouillon: { label: 'Brouillon', bg: 'rgba(107,114,128,0.15)', fg: '#6b7280' },
  soumis:    { label: 'Soumis',    bg: 'rgba(37,99,235,0.15)',   fg: '#2563eb' },
  valide:    { label: 'Validé',    bg: 'rgba(22,163,74,0.15)',   fg: '#16a34a' },
};
const d10 = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—');
const gnf = (v) => (v === null || v === undefined ? '—' : Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 0 }));
const mondayOf = (dateStr) => {
  const d = dateStr ? new Date(dateStr) : new Date();
  const dow = d.getDay(); const diff = (dow === 0 ? -6 : 1 - dow);
  d.setDate(d.getDate() + diff); return d.toISOString().slice(0, 10);
};

function Badge({ statut }) {
  const s = STATUTS[statut] || STATUTS.brouillon;
  return <span style={{ background: s.bg, color: s.fg, fontWeight: 600, fontSize: 12, padding: '3px 10px', borderRadius: 20 }}>{s.label}</span>;
}

export default function RapportsHebdoList() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canCreate = hasSubModuleLevel(user, SAISIE, 'ajout');
  const seeAll = isSuperAdmin(user) || hasSubModuleLevel(user, SYNTHESE);
  const canDash = isSuperAdmin(user) || hasSubModuleLevel(user, DASHBOARD);
  // Accès à la liste des rapports (saisie ou synthèse). Un rôle « pilotage » seul ne l'a pas.
  const canList = seeAll || hasSubModuleLevel(user, SAISIE);

  const [bus, setBus] = useState([]);
  const [gabarits, setGabarits] = useState({});
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fStatut, setFStatut] = useState('');
  const [fBu, setFBu] = useState('');
  const [msg, setMsg] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [view, setView] = useState(canDash && !canList ? 'dashboard' : 'list'); // 'dashboard' | 'list' | 'progression' | 'synthese'
  const [synthWeek, setSynthWeek] = useState(mondayOf());
  const [synth, setSynth] = useState(null);
  const [synthLoading, setSynthLoading] = useState(false);
  const [progBu, setProgBu] = useState('');       // '' = toutes les BU (groupe) si vision transverse
  const [progWeeks, setProgWeeks] = useState(8);
  const [prog, setProg] = useState(null);
  const [progLoading, setProgLoading] = useState(false);
  const [dashWeeks, setDashWeeks] = useState(8);
  const [dash, setDash] = useState(null);
  const [dashLoading, setDashLoading] = useState(false);

  const load = () => {
    if (!canList) { setLoading(false); return; } // rôle « pilotage » seul : pas d'accès liste
    setLoading(true);
    const params = {};
    if (fStatut) params.statut = fStatut;
    if (fBu) params.business_unit_id = fBu;
    client.get('/weekly-reports', { params })
      .then((r) => setRows(r.data))
      .catch(() => setMsg({ type: 'error', text: 'Chargement impossible.' }))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    client.get('/business-units').then((r) => setBus(r.data)).catch(() => {});
    client.get('/weekly-reports/gabarits').then((r) => setGabarits(r.data)).catch(() => {});
  }, []);
  useEffect(load, [fStatut, fBu]);

  const loadSynthese = () => {
    setSynthLoading(true);
    client.get('/weekly-reports/synthese', { params: { semaine_du: mondayOf(synthWeek) } })
      .then((r) => setSynth(r.data))
      .catch((e) => setMsg({ type: 'error', text: e.response?.data?.error || 'Synthèse indisponible.' }))
      .finally(() => setSynthLoading(false));
  };
  useEffect(() => { if (view === 'synthese') loadSynthese(); }, [view, synthWeek]);

  const loadProgression = () => {
    setProgLoading(true);
    const params = { weeks: progWeeks };
    if (progBu) params.business_unit_id = progBu;
    client.get('/weekly-reports/progression', { params })
      .then((r) => setProg(r.data))
      .catch((e) => setMsg({ type: 'error', text: e.response?.data?.error || 'Progression indisponible.' }))
      .finally(() => setProgLoading(false));
  };
  useEffect(() => { if (view === 'progression') loadProgression(); }, [view, progBu, progWeeks]);

  const loadDashboard = () => {
    setDashLoading(true);
    client.get('/weekly-reports/dashboard', { params: { weeks: dashWeeks } })
      .then((r) => setDash(r.data))
      .catch((e) => setMsg({ type: 'error', text: e.response?.data?.error || 'Dashboard indisponible.' }))
      .finally(() => setDashLoading(false));
  };
  useEffect(() => { if (view === 'dashboard') loadDashboard(); }, [view, dashWeeks]);

  // BU accessibles pour le sélecteur de progression (transverse → toutes ; sinon → BU accordées).
  const progBus = useMemo(
    () => (seeAll ? bus : bus.filter((b) => canWriteBusinessUnit(user, b.id))),
    [bus, user, seeAll]);
  // Pour une BU non-transverse, on fixe par défaut sa première BU.
  useEffect(() => {
    if (!seeAll && !progBu && progBus.length) setProgBu(String(progBus[0].id));
  }, [seeAll, progBus]); // eslint-disable-line

  const openSynthesePdf = () => {
    client.get('/weekly-reports/synthese.pdf', { params: { semaine_du: mondayOf(synthWeek) }, responseType: 'blob' })
      .then((r) => { const url = URL.createObjectURL(r.data); window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60000); })
      .catch(() => setMsg({ type: 'error', text: 'PDF de synthèse impossible.' }));
  };

  // BU que l'utilisateur peut saisir (pour le formulaire de création).
  const writableBus = useMemo(
    () => bus.filter((b) => canWriteBusinessUnit(user, b.id)),
    [bus, user]);

  return (
    <div style={{ padding: '8px 4px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>Rapport hebdomadaire des BU</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--color-text-muted,#6b7280)', fontSize: 13.5 }}>
            {seeAll ? 'Vision transverse — toutes les Business Units.' : 'Vos Business Units.'} Semaine lundi → samedi.
          </p>
        </div>
        {canCreate && writableBus.length > 0 && (
          <button type="button" onClick={() => setShowNew(true)}
            style={{ border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: 14, padding: '10px 18px', borderRadius: 10, background: 'var(--color-primary,#4f46e5)', color: '#fff' }}>
            + Nouveau rapport
          </button>
        )}
      </div>

      <div style={{ display: 'inline-flex', gap: 4, background: 'rgba(128,128,128,0.12)', borderRadius: 12, padding: 4, marginBottom: 14 }}>
        {[...(canDash ? [['dashboard', '📊 Pilotage']] : []), ['list', 'Rapports'], ['progression', 'Progression'], ...(seeAll ? [['synthese', 'Synthèse groupe']] : [])].map(([k, lbl]) => (
          <button key={k} type="button" onClick={() => setView(k)}
            style={{ border: 'none', cursor: 'pointer', font: 'inherit', fontWeight: 600, fontSize: 13.5, padding: '7px 18px', borderRadius: 9,
              background: view === k ? 'var(--color-primary,#4f46e5)' : 'transparent', color: view === k ? '#fff' : 'var(--color-text-muted,#6b7280)' }}>{lbl}</button>
        ))}
      </div>

      {msg && <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 8, background: msg.type === 'error' ? 'rgba(220,38,38,0.1)' : 'rgba(22,163,74,0.1)', color: msg.type === 'error' ? '#dc2626' : '#16a34a' }}>{msg.text}</div>}

      {view === 'dashboard' ? (
        <DashboardView dash={dash} loading={dashLoading} weeks={dashWeeks} setWeeks={setDashWeeks} />
      ) : view === 'progression' ? (
        <ProgressionView prog={prog} loading={progLoading} seeAll={seeAll} bus={progBus}
          buId={progBu} setBuId={setProgBu} weeks={progWeeks} setWeeks={setProgWeeks} />
      ) : view === 'synthese' ? (
        <SyntheseView synth={synth} loading={synthLoading} week={synthWeek} setWeek={setSynthWeek} onPdf={openSynthesePdf} gabarits={gabarits} />
      ) : (
      <>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        <select value={fStatut} onChange={(e) => setFStatut(e.target.value)} style={selStyle}>
          <option value="">Tous les statuts</option>
          <option value="brouillon">Brouillon</option>
          <option value="soumis">Soumis</option>
          <option value="valide">Validé</option>
        </select>
        {seeAll && (
          <select value={fBu} onChange={(e) => setFBu(e.target.value)} style={selStyle}>
            <option value="">Toutes les BU</option>
            {bus.map((b) => <option key={b.id} value={b.id}>{b.nom}</option>)}
          </select>
        )}
      </div>

      {loading ? <p style={{ color: 'var(--color-text-muted,#6b7280)' }}>Chargement…</p> : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--color-text-muted,#6b7280)', fontSize: 12.5, textTransform: 'uppercase', letterSpacing: 0.3 }}>
                <th style={thStyle}>Business Unit</th>
                <th style={thStyle}>Semaine</th>
                <th style={thStyle}>Gabarit</th>
                <th style={thStyle}>Statut</th>
                <th style={thStyle}>Soumis par</th>
                <th style={thStyle}></th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={6} style={{ padding: 24, textAlign: 'center', color: 'var(--color-text-muted,#6b7280)' }}>Aucun rapport.</td></tr>
              )}
              {rows.map((r) => (
                <tr key={r.id} style={{ borderTop: '1px solid rgba(128,128,128,0.18)', cursor: 'pointer' }}
                  onClick={() => navigate(`/rapports-hebdo/${r.id}`)}>
                  <td style={tdStyle}><strong>{r.bu_nom}</strong> <span style={{ color: 'var(--color-text-muted,#6b7280)' }}>({r.bu_code})</span></td>
                  <td style={tdStyle}>{d10(r.semaine_du)} → {d10(r.semaine_au)}</td>
                  <td style={tdStyle}>{gabarits[r.gabarit]?.label || r.gabarit}</td>
                  <td style={tdStyle}><Badge statut={r.statut} /></td>
                  <td style={tdStyle}>{r.soumis_par_nom || '—'}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: 'var(--color-primary,#4f46e5)', fontWeight: 600 }}>Ouvrir →</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </>
      )}

      {showNew && (
        <NewReportModal
          gabarits={gabarits} writableBus={writableBus}
          onClose={() => setShowNew(false)}
          onCreated={(id) => { setShowNew(false); navigate(`/rapports-hebdo/${id}`); }}
          onError={(text) => setMsg({ type: 'error', text })}
        />
      )}
    </div>
  );
}

function NewReportModal({ gabarits, writableBus, onClose, onCreated, onError }) {
  const monday = () => {
    const d = new Date(); const dow = d.getDay(); const diff = (dow === 0 ? -6 : 1 - dow);
    d.setDate(d.getDate() + diff); return d.toISOString().slice(0, 10);
  };
  const [buId, setBuId] = useState(writableBus[0]?.id || '');
  const [gabarit, setGabarit] = useState('production');
  const [semaine, setSemaine] = useState(monday());
  const [inclutDimanche, setInclutDimanche] = useState(false);
  const [saving, setSaving] = useState(false);

  const submit = () => {
    if (!buId || !gabarit || !semaine) return;
    setSaving(true);
    client.post('/weekly-reports', { business_unit_id: Number(buId), gabarit, semaine_du: semaine, inclut_dimanche: inclutDimanche })
      .then((r) => onCreated(r.data.id))
      .catch((e) => { onError(e.response?.data?.error || 'Création impossible.'); onClose(); })
      .finally(() => setSaving(false));
  };

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--color-surface,#fff)', color: 'var(--color-text,#111)', borderRadius: 14, padding: 24, width: 'min(440px, 92vw)', boxShadow: '0 10px 40px rgba(0,0,0,0.3)' }}>
        <h2 style={{ margin: '0 0 16px', fontSize: 18 }}>Nouveau rapport hebdomadaire</h2>
        <label style={lblStyle}>Business Unit</label>
        <select value={buId} onChange={(e) => setBuId(e.target.value)} style={{ ...selStyle, width: '100%', marginBottom: 14 }}>
          {writableBus.map((b) => <option key={b.id} value={b.id}>{b.nom} ({b.code})</option>)}
        </select>
        <label style={lblStyle}>Gabarit</label>
        <select value={gabarit} onChange={(e) => setGabarit(e.target.value)} style={{ ...selStyle, width: '100%', marginBottom: 14 }}>
          {Object.entries(gabarits).map(([k, g]) => <option key={k} value={k}>{g.label}</option>)}
        </select>
        <label style={lblStyle}>Semaine (un jour de la semaine — le lundi sera retenu)</label>
        <input type="date" value={semaine} onChange={(e) => setSemaine(e.target.value)} style={{ ...selStyle, width: '100%', marginBottom: 14 }} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20, fontSize: 13.5, cursor: 'pointer' }}>
          <input type="checkbox" checked={inclutDimanche} onChange={(e) => setInclutDimanche(e.target.checked)} />
          La BU travaille le dimanche (semaine lundi → dimanche, 7 jours)
        </label>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" onClick={onClose} style={btnGhost}>Annuler</button>
          <button type="button" onClick={submit} disabled={saving} style={btnPrimary}>{saving ? 'Création…' : 'Créer'}</button>
        </div>
      </div>
    </div>
  );
}

const compactNum = (v) => {
  const n = Number(v) || 0; const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(1) + ' Md';
  if (a >= 1e6) return (n / 1e6).toFixed(0) + ' M';
  if (a >= 1e3) return (n / 1e3).toFixed(0) + ' k';
  return String(Math.round(n));
};
const CHART_AXIS = { fontSize: 11, fill: 'var(--color-text-muted,#6b7280)' };
const tooltipStyle = { background: 'var(--color-surface,#fff)', border: '1px solid rgba(128,128,128,0.3)', borderRadius: 8, fontSize: 12.5, color: 'var(--color-text,#111)' };

function ChartCard({ title, hint, children }) {
  return (
    <div style={{ border: '1px solid rgba(128,128,128,0.2)', borderRadius: 12, padding: '14px 10px 6px', background: 'var(--color-surface,#fff)' }}>
      <div style={{ padding: '0 6px 8px' }}>
        <h3 style={{ margin: 0, fontSize: 14 }}>{title}</h3>
        {hint && <p style={{ margin: '2px 0 0', fontSize: 11.5, color: 'var(--color-text-muted,#6b7280)' }}>{hint}</p>}
      </div>
      <ResponsiveContainer width="100%" height={230}>{children}</ResponsiveContainer>
    </div>
  );
}

const BU_PALETTE = ['#2454e0', '#16a34a', '#b45309', '#7c3aed', '#dc2626', '#0891b2', '#ca8a04', '#db2777'];
const pctColorVal = (p) => (p == null ? '#9ca3af' : p >= 100 ? '#16a34a' : p >= 80 ? '#d97706' : '#dc2626');

function HeroKpi({ label, value, sub, subColor }) {
  return (
    <div style={{ background: 'rgba(255,255,255,0.13)', borderRadius: 16, padding: '14px 18px', minWidth: 150, flex: '1 1 150px', backdropFilter: 'blur(4px)' }}>
      <div style={{ fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '.05em', opacity: 0.85 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums', marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, marginTop: 3, color: subColor || 'rgba(255,255,255,0.9)', fontWeight: subColor ? 700 : 400 }}>{sub}</div>}
    </div>
  );
}

function DashboardView({ dash, loading, weeks, setWeeks }) {
  if (loading && !dash) return <p style={{ color: 'var(--color-text-muted,#6b7280)' }}>Chargement…</p>;
  if (!dash) return null;
  const t = dash.totals || {};
  const bus = (dash.bus || []);
  const groupe = (dash.groupe || []);
  const comp = dash.completion || {};
  const groupeData = groupe.map((p) => ({ sem: d10(p.semaine_du), ca: p.ca ?? 0, objectif: p.objectif_ca ?? 0, tresorerie: p.tresorerie ?? 0 }));
  const ranking = [...bus].map((b) => ({ name: b.bu_nom, pct: b.pct_ca ?? 0 })).sort((a, b) => b.pct - a.pct);
  const caParBu = bus.filter((b) => (b.ca || 0) > 0).map((b) => ({ name: b.bu_nom, value: b.ca }));
  const totalCaBu = caParBu.reduce((s, b) => s + b.value, 0) || 1;
  const flagged = bus.filter((b) => (b.alertes || 0) > 0 || (b.pct_ca != null && b.pct_ca < 80));
  const compPct = comp.attendu ? Math.round((comp.saisis / comp.attendu) * 100) : null;

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <span style={{ fontSize: 13.5, color: 'var(--color-text-muted,#6b7280)' }}>
          {dash.semaine_du ? <>Semaine du <strong>{d10(dash.semaine_du)}</strong> au <strong>{d10(dash.semaine_au)}</strong></> : 'Aucune semaine saisie'}
        </span>
        <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} style={{ ...selStyle, marginLeft: 'auto' }}>
          {[4, 8, 12, 26].map((w) => <option key={w} value={w}>{w} dernières semaines</option>)}
        </select>
      </div>

      {/* Bandeau héros */}
      <div style={{ background: 'linear-gradient(130deg, #4338ca 0%, #2454e0 55%, #0e7490 100%)', color: '#fff', borderRadius: 20, padding: '20px 22px', marginBottom: 18, boxShadow: '0 12px 30px -12px rgba(30,40,120,0.5)' }}>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <HeroKpi label="CA groupe (semaine)" value={gnf(t.ca || 0)} sub="GNF" />
          <HeroKpi label="% d'objectif" value={t.pct_ca == null ? '—' : `${t.pct_ca} %`}
            sub={t.pct_ca == null ? '' : t.pct_ca >= 100 ? '✓ objectif atteint' : `objectif ${gnf(t.objectif_ca || 0)}`}
            subColor={t.pct_ca == null ? undefined : t.pct_ca >= 100 ? '#86efac' : t.pct_ca >= 80 ? '#fde68a' : '#fecaca'} />
          <HeroKpi label="Trésorerie groupe" value={gnf(t.tresorerie || 0)} sub="GNF" />
          <HeroKpi label="Gasoil (semaine)" value={gnf(t.gasoil || 0)} sub="litres" />
          <HeroKpi label="Alertes" value={gnf(t.alertes || 0)}
            sub={(t.alertes || 0) > 0 ? '⚠ à traiter' : 'aucune'} subColor={(t.alertes || 0) > 0 ? '#fecaca' : '#86efac'} />
          <HeroKpi label="Complétion BU" value={comp.attendu ? `${comp.saisis}/${comp.attendu}` : '—'}
            sub={compPct == null ? '' : `${compPct}% · ${comp.valides || 0} validé(s)`} />
        </div>
      </div>

      {/* Graphes */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 14, marginBottom: 16 }}>
        <ChartCard title="CA groupe vs objectif" hint="Barres = CA réalisé · ligne = objectif (GNF)">
          <ComposedChart data={groupeData} margin={{ top: 6, right: 10, left: 4, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
            <XAxis dataKey="sem" tick={CHART_AXIS} />
            <YAxis tickFormatter={compactNum} tick={CHART_AXIS} width={46} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => gnf(v) + ' GNF'} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="ca" name="CA réalisé" fill="#4338ca" radius={[3, 3, 0, 0]} maxBarSize={40} />
            <Line type="monotone" dataKey="objectif" name="Objectif" stroke="#f59e0b" strokeWidth={2} dot={false} />
          </ComposedChart>
        </ChartCard>

        <ChartCard title="Classement des BU — % d'objectif" hint="Semaine en cours">
          <BarChart data={ranking} layout="vertical" margin={{ top: 6, right: 24, left: 6, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" horizontal={false} />
            <XAxis type="number" tickFormatter={(v) => `${v}%`} tick={CHART_AXIS} />
            <YAxis type="category" dataKey="name" tick={{ ...CHART_AXIS, fontSize: 11 }} width={120} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${v} %`} />
            <ReferenceLine x={100} stroke="#16a34a" strokeDasharray="4 4" />
            <Bar dataKey="pct" name="% objectif" radius={[0, 4, 4, 0]} maxBarSize={26}>
              {ranking.map((r, i) => <Cell key={i} fill={pctColorVal(r.pct)} />)}
            </Bar>
          </BarChart>
        </ChartCard>

        {caParBu.length > 0 && (
          <ChartCard title="Répartition du CA par BU" hint="Part de chaque BU dans le CA de la semaine">
            <PieChart margin={{ top: 4, right: 4, left: 4, bottom: 4 }}>
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => `${gnf(v)} GNF (${Math.round((v / totalCaBu) * 100)} %)`} />
              <Legend wrapperStyle={{ fontSize: 11.5 }} />
              <Pie data={caParBu} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={48} outerRadius={78} paddingAngle={2}>
                {caParBu.map((e, i) => <Cell key={i} fill={BU_PALETTE[i % BU_PALETTE.length]} />)}
              </Pie>
            </PieChart>
          </ChartCard>
        )}

        <ChartCard title="Trésorerie groupe" hint="Évolution de la trésorerie disponible (GNF)">
          <ComposedChart data={groupeData} margin={{ top: 6, right: 10, left: 4, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
            <XAxis dataKey="sem" tick={CHART_AXIS} />
            <YAxis tickFormatter={compactNum} tick={CHART_AXIS} width={46} />
            <Tooltip contentStyle={tooltipStyle} formatter={(v) => gnf(v) + ' GNF'} />
            <Line type="monotone" dataKey="tresorerie" name="Trésorerie" stroke="#0891b2" strokeWidth={2} dot={{ r: 3 }} />
          </ComposedChart>
        </ChartCard>
      </div>

      {/* Cartes par BU */}
      <h3 style={{ margin: '4px 0 10px', fontSize: 15 }}>Détail par Business Unit — semaine du {d10(dash.semaine_du)}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12, marginBottom: 18 }}>
        {bus.length === 0 && <p style={{ color: 'var(--color-text-muted,#6b7280)' }}>Aucun rapport pour la dernière semaine.</p>}
        {bus.map((b) => (
          <div key={b.report_id} style={{ border: '1px solid rgba(128,128,128,0.2)', borderRadius: 12, padding: 14, background: 'var(--color-surface,#fff)', borderLeft: `4px solid ${pctColorVal(b.pct_ca)}` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
              <strong style={{ fontSize: 14 }}>{b.bu_nom}</strong>
              <Badge statut={b.statut} />
            </div>
            <div style={{ fontSize: 22, fontWeight: 800, marginTop: 8, fontVariantNumeric: 'tabular-nums' }}>{gnf(b.ca)} <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--color-text-muted,#6b7280)' }}>GNF</span></div>
            <div style={{ fontSize: 13, fontWeight: 700, color: pctColorVal(b.pct_ca) }}>{b.pct_ca == null ? '—' : `${b.pct_ca} % de l'objectif`}</div>
            <div style={{ display: 'flex', gap: 14, marginTop: 8, fontSize: 12, color: 'var(--color-text-muted,#6b7280)' }}>
              <span>{b.volume_label || 'Volume'} : <strong style={{ color: 'var(--color-text,#111)' }}>{gnf(b.volume)}</strong></span>
              <span>Alertes : <strong style={{ color: (b.alertes || 0) > 0 ? '#dc2626' : 'var(--color-text,#111)' }}>{b.alertes || 0}</strong></span>
            </div>
          </div>
        ))}
      </div>

      {/* Panneau d'alertes */}
      {flagged.length > 0 && (
        <div style={{ border: '1px solid rgba(220,38,38,0.3)', background: 'rgba(220,38,38,0.06)', borderRadius: 12, padding: '14px 16px' }}>
          <div style={{ fontWeight: 700, color: '#b91c1c', marginBottom: 8 }}>⚠ Points d'attention ({flagged.length})</div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            {flagged.map((b) => (
              <li key={b.report_id} style={{ marginBottom: 4 }}>
                <strong>{b.bu_nom}</strong> — {b.pct_ca != null && b.pct_ca < 80 ? `objectif à ${b.pct_ca} %` : 'objectif OK'}
                {(b.alertes || 0) > 0 ? `, ${b.alertes} alerte(s) stock/couverture` : ''}.
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function ProgressionView({ prog, loading, seeAll, bus, buId, setBuId, weeks, setWeeks }) {
  const selectedBu = buId ? (prog?.bus || []).find((b) => String(b.bu_id) === String(buId)) : null;
  const points = selectedBu ? selectedBu.points : (prog?.groupe || []);
  const title = selectedBu ? `${selectedBu.bu_nom}` : 'Groupe — toutes les BU';

  const data = points.map((p) => ({
    sem: d10(p.semaine_du), ca: p.ca ?? 0, objectif: p.objectif_ca ?? 0, pct: p.pct_ca,
    volume: p.volume ?? 0, tresorerie: p.tresorerie ?? 0, gasoil: p.gasoil ?? 0, alertes: p.alertes ?? 0,
  }));
  const last = selectedBu && points.length ? points[points.length - 1] : null;
  const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  const dailyData = last && Array.isArray(last.daily)
    ? last.daily.slice(0, last.inclut_dimanche ? 7 : 6).map((q, i) => ({ jour: JOURS[i], q: Number(q) || 0 }))
    : [];
  const volLabel = selectedBu ? (points.find((p) => p.volume_label)?.volume_label || 'Volume') : 'Volume';
  const pctColor = (p) => (p == null ? 'inherit' : (p >= 100 ? '#16a34a' : p >= 80 ? '#d97706' : '#dc2626'));

  const openPdf = () => {
    const params = { weeks }; if (buId) params.business_unit_id = buId;
    client.get('/weekly-reports/progression.pdf', { params, responseType: 'blob' })
      .then((r) => { const url = URL.createObjectURL(r.data); window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60000); })
      .catch(() => {});
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-muted,#6b7280)' }}>Business Unit :</label>
        <select value={buId} onChange={(e) => setBuId(e.target.value)} style={selStyle}>
          {seeAll && <option value="">Groupe (toutes les BU)</option>}
          {bus.map((b) => <option key={b.id} value={b.id}>{b.nom}</option>)}
        </select>
        <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-muted,#6b7280)' }}>Période :</label>
        <select value={weeks} onChange={(e) => setWeeks(Number(e.target.value))} style={selStyle}>
          {[4, 8, 12, 26].map((w) => <option key={w} value={w}>{w} dernières semaines</option>)}
        </select>
        <button type="button" onClick={openPdf} disabled={!points.length} style={{ ...btnGhost, marginLeft: 'auto' }}>⭳ Progression PDF</button>
      </div>

      {loading ? <p style={{ color: 'var(--color-text-muted,#6b7280)' }}>Chargement…</p> : !points.length ? (
        <p style={{ color: 'var(--color-text-muted,#6b7280)' }}>Aucune donnée de rapport sur cette période.</p>
      ) : (
        <>
          <h2 style={{ margin: '0 0 12px', fontSize: 17 }}>{title}</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: 14, marginBottom: 16 }}>
            <ChartCard title="CA réalisé vs objectif (par semaine)" hint="Barres = CA réalisé · ligne = objectif (GNF)">
              <ComposedChart data={data} margin={{ top: 6, right: 10, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                <XAxis dataKey="sem" tick={CHART_AXIS} />
                <YAxis tickFormatter={compactNum} tick={CHART_AXIS} width={46} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => gnf(v) + ' GNF'} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="ca" name="CA réalisé" fill="#2454e0" radius={[3, 3, 0, 0]} maxBarSize={40} />
                <Line type="monotone" dataKey="objectif" name="Objectif" stroke="#f59e0b" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ChartCard>

            <ChartCard title="% d'objectif CA (par semaine)" hint="Ligne des 100 % = objectif atteint">
              <ComposedChart data={data} margin={{ top: 6, right: 10, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                <XAxis dataKey="sem" tick={CHART_AXIS} />
                <YAxis tickFormatter={(v) => `${v}%`} tick={CHART_AXIS} width={40} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => (v == null ? '—' : `${v} %`)} />
                <ReferenceLine y={100} stroke="#16a34a" strokeDasharray="4 4" />
                <Line type="monotone" dataKey="pct" name="% objectif" stroke="#7c3aed" strokeWidth={2} dot={{ r: 3 }} connectNulls />
              </ComposedChart>
            </ChartCard>

            <ChartCard title="Trésorerie disponible (fin de semaine)" hint="Évolution de la trésorerie (GNF)">
              <ComposedChart data={data} margin={{ top: 6, right: 10, left: 4, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                <XAxis dataKey="sem" tick={CHART_AXIS} />
                <YAxis tickFormatter={compactNum} tick={CHART_AXIS} width={46} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => gnf(v) + ' GNF'} />
                <Line type="monotone" dataKey="tresorerie" name="Trésorerie" stroke="#0891b2" strokeWidth={2} dot={{ r: 3 }} />
              </ComposedChart>
            </ChartCard>

            {selectedBu && (
              <ChartCard title={`${volLabel} (par semaine)`} hint="Volume produit/vendu par semaine">
                <BarChart data={data} margin={{ top: 6, right: 10, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                  <XAxis dataKey="sem" tick={CHART_AXIS} />
                  <YAxis tickFormatter={compactNum} tick={CHART_AXIS} width={46} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => gnf(v)} />
                  <Bar dataKey="volume" name={volLabel} fill="#16a34a" radius={[3, 3, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ChartCard>
            )}

            {selectedBu && dailyData.length > 0 && (
              <ChartCard title="Profil journalier — dernière semaine" hint={`Production par jour (${d10(last.semaine_du)} → ${d10(last.semaine_au)})`}>
                <BarChart data={dailyData} margin={{ top: 6, right: 10, left: 4, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.15)" />
                  <XAxis dataKey="jour" tick={CHART_AXIS} />
                  <YAxis tickFormatter={compactNum} tick={CHART_AXIS} width={46} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => gnf(v)} />
                  <Bar dataKey="q" name="Production du jour" fill="#2454e0" radius={[3, 3, 0, 0]} maxBarSize={40} />
                </BarChart>
              </ChartCard>
            )}
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--color-text-muted,#6b7280)', fontSize: 12 }}>
                  <th style={thStyle}>Semaine</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>CA</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Objectif</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>% obj.</th>
                  {selectedBu && <th style={{ ...thStyle, textAlign: 'right' }}>{volLabel}</th>}
                  <th style={{ ...thStyle, textAlign: 'right' }}>Trésorerie</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Gasoil (L)</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Alertes</th>
                </tr>
              </thead>
              <tbody style={{ fontVariantNumeric: 'tabular-nums' }}>
                {points.map((p) => (
                  <tr key={p.semaine_du} style={{ borderTop: '1px solid rgba(128,128,128,0.15)' }}>
                    <td style={tdStyle}>{d10(p.semaine_du)} → {d10(p.semaine_au)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(p.ca)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(p.objectif_ca)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right', color: pctColor(p.pct_ca), fontWeight: 600 }}>{p.pct_ca == null ? '—' : `${p.pct_ca} %`}</td>
                    {selectedBu && <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(p.volume)}</td>}
                    <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(p.tresorerie)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(p.gasoil)}</td>
                    <td style={{ ...tdStyle, textAlign: 'right', color: p.alertes ? '#dc2626' : 'inherit', fontWeight: p.alertes ? 700 : 400 }}>{p.alertes || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function SyntheseView({ synth, loading, week, setWeek, onPdf, gabarits }) {
  const t = synth?.totals || {};
  const rows = synth?.rows || [];
  const pctColor = (p) => (p === null || p === undefined ? 'inherit' : (p >= 100 ? '#16a34a' : p >= 80 ? '#d97706' : '#dc2626'));
  return (
    <div>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 16 }}>
        <label style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-muted,#6b7280)' }}>Semaine :</label>
        <input type="date" value={week} onChange={(e) => setWeek(e.target.value)} style={selStyle} />
        {synth?.semaine_au && <span style={{ color: 'var(--color-text-muted,#6b7280)', fontSize: 13.5 }}>du {d10(synth.semaine_du)} au {d10(synth.semaine_au)}</span>}
        <button type="button" onClick={onPdf} disabled={!rows.length} style={{ ...btnGhost, marginLeft: 'auto' }}>⭳ Synthèse PDF</button>
      </div>

      {loading ? <p style={{ color: 'var(--color-text-muted,#6b7280)' }}>Chargement…</p> : rows.length === 0 ? (
        <p style={{ color: 'var(--color-text-muted,#6b7280)' }}>Aucun rapport pour cette semaine.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'var(--color-text-muted,#6b7280)', fontSize: 12 }}>
                <th style={thStyle}>Business Unit</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>CA semaine</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Objectif CA</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>% CA</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Volume</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Trésorerie</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Gasoil (L)</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Alertes</th>
              </tr>
            </thead>
            <tbody style={{ fontVariantNumeric: 'tabular-nums' }}>
              {rows.map((r) => (
                <tr key={r.report_id} style={{ borderTop: '1px solid rgba(128,128,128,0.15)' }}>
                  <td style={tdStyle}><strong>{r.bu_nom}</strong> <span style={{ color: 'var(--color-text-muted,#6b7280)' }}>({r.bu_code})</span></td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(r.ca)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(r.objectif_ca)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: pctColor(r.pct_ca), fontWeight: 600 }}>{r.pct_ca === null ? '—' : `${r.pct_ca} %`}</td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(r.volume)} <span style={{ color: 'var(--color-text-muted,#6b7280)', fontSize: 11 }}>{r.volume_unite}</span></td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(r.tresorerie)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(r.gasoil)}</td>
                  <td style={{ ...tdStyle, textAlign: 'right', color: r.alertes ? '#dc2626' : 'inherit', fontWeight: r.alertes ? 700 : 400 }}>{r.alertes || 0}</td>
                </tr>
              ))}
              <tr style={{ borderTop: '2px solid rgba(128,128,128,0.4)', fontWeight: 700 }}>
                <td style={tdStyle}>TOTAL GROUPE</td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(t.ca)}</td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(t.objectif_ca)}</td>
                <td style={{ ...tdStyle, textAlign: 'right', color: pctColor(t.pct_ca) }}>{t.pct_ca === null || t.pct_ca === undefined ? '—' : `${t.pct_ca} %`}</td>
                <td style={tdStyle}></td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(t.tresorerie)}</td>
                <td style={{ ...tdStyle, textAlign: 'right' }}>{gnf(t.gasoil)}</td>
                <td style={{ ...tdStyle, textAlign: 'right', color: t.alertes ? '#dc2626' : 'inherit' }}>{t.alertes || 0}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const selStyle = { padding: '8px 12px', borderRadius: 8, border: '1px solid rgba(128,128,128,0.35)', background: 'var(--color-surface,#fff)', color: 'var(--color-text,#111)', font: 'inherit', fontSize: 14 };
const thStyle = { padding: '8px 10px' };
const tdStyle = { padding: '10px' };
const lblStyle = { display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 5, color: 'var(--color-text-muted,#6b7280)' };
const btnGhost = { border: '1px solid rgba(128,128,128,0.35)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontWeight: 600, padding: '9px 16px', borderRadius: 9, font: 'inherit' };
const btnPrimary = { border: 'none', background: 'var(--color-primary,#4f46e5)', color: '#fff', cursor: 'pointer', fontWeight: 600, padding: '9px 18px', borderRadius: 9, font: 'inherit' };
