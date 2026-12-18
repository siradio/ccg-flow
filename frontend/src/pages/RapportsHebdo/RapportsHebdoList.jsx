import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel, isSuperAdmin, canWriteBusinessUnit } from '../../auth/AuthContext';

// Module « Rapport hebdomadaire BU » — liste cloisonnée + création.
// Chaque BU ne voit que ses rapports (cloisonnement serveur) ; la Direction (sous-module
// rapports_hebdo.synthese) voit toutes les BU.
const SAISIE = 'rapports_hebdo.saisie';
const SYNTHESE = 'rapports_hebdo.synthese';

const STATUTS = {
  brouillon: { label: 'Brouillon', bg: 'rgba(107,114,128,0.15)', fg: '#6b7280' },
  soumis:    { label: 'Soumis',    bg: 'rgba(37,99,235,0.15)',   fg: '#2563eb' },
  valide:    { label: 'Validé',    bg: 'rgba(22,163,74,0.15)',   fg: '#16a34a' },
};
const d10 = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—');

function Badge({ statut }) {
  const s = STATUTS[statut] || STATUTS.brouillon;
  return <span style={{ background: s.bg, color: s.fg, fontWeight: 600, fontSize: 12, padding: '3px 10px', borderRadius: 20 }}>{s.label}</span>;
}

export default function RapportsHebdoList() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const canCreate = hasSubModuleLevel(user, SAISIE, 'ajout');
  const seeAll = isSuperAdmin(user) || hasSubModuleLevel(user, SYNTHESE);

  const [bus, setBus] = useState([]);
  const [gabarits, setGabarits] = useState({});
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fStatut, setFStatut] = useState('');
  const [fBu, setFBu] = useState('');
  const [msg, setMsg] = useState(null);
  const [showNew, setShowNew] = useState(false);

  const load = () => {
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

      {msg && <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 8, background: msg.type === 'error' ? 'rgba(220,38,38,0.1)' : 'rgba(22,163,74,0.1)', color: msg.type === 'error' ? '#dc2626' : '#16a34a' }}>{msg.text}</div>}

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
  const [saving, setSaving] = useState(false);

  const submit = () => {
    if (!buId || !gabarit || !semaine) return;
    setSaving(true);
    client.post('/weekly-reports', { business_unit_id: Number(buId), gabarit, semaine_du: semaine })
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
        <input type="date" value={semaine} onChange={(e) => setSemaine(e.target.value)} style={{ ...selStyle, width: '100%', marginBottom: 20 }} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" onClick={onClose} style={btnGhost}>Annuler</button>
          <button type="button" onClick={submit} disabled={saving} style={btnPrimary}>{saving ? 'Création…' : 'Créer'}</button>
        </div>
      </div>
    </div>
  );
}

const selStyle = { padding: '8px 12px', borderRadius: 8, border: '1px solid rgba(128,128,128,0.35)', background: 'var(--color-surface,#fff)', color: 'var(--color-text,#111)', font: 'inherit', fontSize: 14 };
const thStyle = { padding: '8px 10px' };
const tdStyle = { padding: '10px' };
const lblStyle = { display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 5, color: 'var(--color-text-muted,#6b7280)' };
const btnGhost = { border: '1px solid rgba(128,128,128,0.35)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontWeight: 600, padding: '9px 16px', borderRadius: 9, font: 'inherit' };
const btnPrimary = { border: 'none', background: 'var(--color-primary,#4f46e5)', color: '#fff', cursor: 'pointer', fontWeight: 600, padding: '9px 18px', borderRadius: 9, font: 'inherit' };
