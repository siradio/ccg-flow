import { useEffect, useState } from 'react';
import client from '../../api/client';
import { useI18n } from '../../i18n/I18nContext';
import RhSubnav, { canSeeAllRh } from './RhSubnav';
import { useAuth } from '../../auth/AuthContext';

const MUTED = { color: 'var(--color-text-muted)' };

// Lot 2 — Paramètres de calcul des « heures retenues » + recalcul d'une période.
export default function RhPointageParams() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [p, setP] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  useEffect(() => { client.get('/rh/pointage/params').then(r => setP(r.data)).catch(() => setErr(t('rh.pointage.loadErr'))); }, []);

  const field = (k) => (e) => setP(s => ({ ...s, [k]: e.target.value }));

  const save = async () => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      const r = await client.put('/rh/pointage/params', p);
      setP(r.data);
      setMsg(t('rh.pointage.paramsSaved'));
      setTimeout(() => setMsg(''), 2500);
    } catch (e) { setErr(e?.response?.data?.error || t('rh.pointage.saveErr')); }
    finally { setBusy(false); }
  };

  const recompute = async () => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      const r = await client.post('/rh/pointage/recalcul', { date_from: from || undefined, date_to: to || undefined });
      setMsg(t('rh.pointage.recomputed').replace('{n}', r.data.recalcules).replace('{t}', r.data.total));
    } catch (e) { setErr(e?.response?.data?.error || t('rh.pointage.saveErr')); }
    finally { setBusy(false); }
  };

  if (!canSeeAllRh(user)) return <div className="card">{t('rh.pointage.denied')}</div>;
  if (!p) return <div className="card">…</div>;

  const Row = ({ k, label, help }) => (
    <label style={{ display: 'block', marginBottom: 12 }}>
      <span>{label}</span>
      {help && <span style={{ ...MUTED, display: 'block', fontSize: 12 }}>{help}</span>}
      <input type="number" min="0" value={p[k] ?? 0} onChange={field(k)} style={{ width: 120, marginTop: 4 }} />
    </label>
  );

  return (
    <div>
      <RhSubnav />
      <div className="page-header">
        <h1 className="page-title">{t('rh.pointage.paramsTitle')}</h1>
      </div>
      <p style={{ ...MUTED, marginTop: 0 }}>{t('rh.pointage.paramsHelp')}</p>

      {err && <div className="alert alert-danger" style={{ maxWidth: 560 }}>{err}</div>}
      {msg && <div className="alert alert-success" style={{ maxWidth: 560 }}>{msg}</div>}

      <div className="card" style={{ maxWidth: 560 }}>
        <Row k="pause_min" label={t('rh.pointage.pPause')} help={t('rh.pointage.pPauseH')} />
        <Row k="duree_poste_min" label={t('rh.pointage.pPoste')} help={t('rh.pointage.pPosteH')} />
        <Row k="tolerance_retard_min" label={t('rh.pointage.pTol')} help={t('rh.pointage.pTolH')} />
        <Row k="arrondi_min" label={t('rh.pointage.pArrondi')} help={t('rh.pointage.pArrondiH')} />
        <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? '…' : t('rh.pointage.save')}</button>
      </div>

      <h3 style={{ marginTop: 24 }}>{t('rh.pointage.recomputeTitle')}</h3>
      <div className="card" style={{ maxWidth: 560, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label>{t('rh.pointage.from')}<br /><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label>{t('rh.pointage.to')}<br /><input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
        <button className="btn btn-secondary" onClick={recompute} disabled={busy}>{busy ? '…' : t('rh.pointage.recompute')}</button>
      </div>
      <p style={{ ...MUTED, maxWidth: 560 }}>{t('rh.pointage.recomputeHint')}</p>
    </div>
  );
}
