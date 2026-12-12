import { useEffect, useMemo, useState } from 'react';
import client from '../../api/client';
import { useI18n } from '../../i18n/I18nContext';
import RhSubnav, { canSeeAllRh } from './RhSubnav';
import { useAuth } from '../../auth/AuthContext';
import { fmtMin } from './pointageUtils';

const MUTED = { color: 'var(--color-text-muted)' };

// Lot 1/2 — Consultation des pointages + correction des pointages incomplets.
export default function RhPointages() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [statut, setStatut] = useState('');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null); // pointage en cours de correction

  const load = () => {
    setLoading(true);
    const p = new URLSearchParams();
    if (from) p.set('date_from', from);
    if (to) p.set('date_to', to);
    if (statut) p.set('statut', statut);
    client.get(`/rh/pointage${p.toString() ? `?${p}` : ''}`)
      .then(r => setRows(r.data || []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []); // chargement initial

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return rows;
    return rows.filter(r =>
      [r.nom, r.prenom, r.matricule, r.nom_pointeuse, r.badge_pointeuse].filter(Boolean)
        .some(v => String(v).toLowerCase().includes(s)));
  }, [rows, q]);

  const totalRetenues = filtered.reduce((acc, r) => acc + (r.heures_retenues_min || 0), 0);

  if (!canSeeAllRh(user)) return <div className="card">{t('rh.pointage.denied')}</div>;

  return (
    <div>
      <RhSubnav />
      <div className="page-header">
        <h1 className="page-title">{t('rh.pointage.listTitle')}</h1>
      </div>

      <div className="card" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label>{t('rh.pointage.from')}<br /><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label>{t('rh.pointage.to')}<br /><input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
        <label>{t('rh.pointage.colStatus')}<br />
          <select value={statut} onChange={e => setStatut(e.target.value)}>
            <option value="">{t('rh.pointage.allStatuses')}</option>
            <option value="ok">{t('rh.pointage.stOk')}</option>
            <option value="incomplet">{t('rh.pointage.stIncomplete')}</option>
            <option value="non_rapproche">{t('rh.pointage.stUnmatched')}</option>
            <option value="corrige">{t('rh.pointage.stCorrected')}</option>
          </select>
        </label>
        <button className="btn btn-primary" onClick={load} disabled={loading}>{loading ? '…' : t('rh.pointage.apply')}</button>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('rh.pointage.search')} style={{ minWidth: 220 }} />
      </div>

      <div style={{ ...MUTED, margin: '10px 2px' }}>
        {filtered.length} {t('rh.pointage.lines')} · {t('rh.pointage.totalRetenues')} : <strong>{fmtMin(totalRetenues)}</strong>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t('rh.pointage.colEmp')}</th>
                <th>{t('rh.pointage.colDate')}</th>
                <th>{t('rh.pointage.colIn')}</th>
                <th>{t('rh.pointage.colOut')}</th>
                <th>{t('rh.pointage.colWorked')}</th>
                <th>{t('rh.pointage.colRetenues')}</th>
                <th>{t('rh.pointage.colStatus')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(r => (
                <tr key={r.id}>
                  <td>
                    {r.employee_id
                      ? <><strong>{r.nom} {r.prenom}</strong>{r.matricule && <div style={{ ...MUTED, fontSize: 12 }}>{r.matricule}</div>}</>
                      : <span style={MUTED}>#{r.badge_pointeuse} {r.nom_pointeuse}</span>}
                  </td>
                  <td>{r.date_jour}</td>
                  <td>{r.check_in || '—'}</td>
                  <td>{r.check_out || '—'}</td>
                  <td className="num">{fmtMin(r.worked_min)}</td>
                  <td className="num"><strong>{fmtMin(r.heures_retenues_min)}</strong></td>
                  <td><StatutBadge statut={r.statut} t={t} /></td>
                  <td>
                    {(r.statut === 'incomplet' || r.statut === 'corrige') && r.employee_id && (
                      <button className="btn btn-sm btn-secondary" onClick={() => setEdit(r)}>{t('rh.pointage.correct')}</button>
                    )}
                  </td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && <tr><td className="empty-row" colSpan={8}>{t('rh.pointage.noData')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {edit && <CorrectionModal row={edit} t={t} onClose={() => setEdit(null)} onSaved={(u) => { setRows(list => list.map(x => x.id === u.id ? { ...x, ...u } : x)); setEdit(null); }} />}
    </div>
  );
}

function CorrectionModal({ row, t, onClose, onSaved }) {
  const [checkIn, setCheckIn] = useState((row.check_in || '').slice(0, 5));
  const [checkOut, setCheckOut] = useState((row.check_out || '').slice(0, 5));
  const [obs, setObs] = useState(row.observation || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setErr(''); setBusy(true);
    try {
      const r = await client.put(`/rh/pointage/${row.id}/correction`, {
        check_in: checkIn, check_out: checkOut, observation: obs,
      });
      onSaved(r.data);
    } catch (e) {
      setErr(e?.response?.data?.error || t('rh.pointage.saveErr'));
    } finally { setBusy(false); }
  };

  return (
    <div className="modal-overlay" onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000 }}>
      <div className="card" onClick={e => e.stopPropagation()} style={{ maxWidth: 420, width: '90%' }}>
        <h3 style={{ marginTop: 0 }}>{t('rh.pointage.correctTitle')}</h3>
        <p style={{ ...MUTED, marginTop: 0 }}>
          {row.nom} {row.prenom} — {row.date_jour}
        </p>
        {err && <div className="alert alert-danger">{err}</div>}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <label>{t('rh.pointage.colIn')}<br /><input type="time" value={checkIn} onChange={e => setCheckIn(e.target.value)} /></label>
          <label>{t('rh.pointage.colOut')}<br /><input type="time" value={checkOut} onChange={e => setCheckOut(e.target.value)} /></label>
        </div>
        <label style={{ display: 'block', marginTop: 12 }}>{t('rh.pointage.obs')}<br />
          <textarea value={obs} onChange={e => setObs(e.target.value)} rows={2} style={{ width: '100%' }} placeholder={t('rh.pointage.obsPh')} />
        </label>
        <div style={{ marginTop: 16, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>{t('common.cancel')}</button>
          <button className="btn btn-primary" onClick={save} disabled={busy || !checkIn || !checkOut}>{busy ? '…' : t('rh.pointage.save')}</button>
        </div>
      </div>
    </div>
  );
}

function StatutBadge({ statut, t }) {
  const map = {
    ok: { bg: 'var(--color-success-bg, #e6f4ea)', key: 'rh.pointage.stOk' },
    incomplet: { bg: 'var(--color-warning-bg, #fff4e5)', key: 'rh.pointage.stIncomplete' },
    non_rapproche: { bg: 'var(--color-danger-bg, #fde8e8)', key: 'rh.pointage.stUnmatched' },
    corrige: { bg: 'var(--color-info-bg, #e8f0fe)', key: 'rh.pointage.stCorrected' },
  };
  const c = map[statut] || map.ok;
  return <span className="badge" style={{ background: c.bg }}>{t(c.key)}</span>;
}
