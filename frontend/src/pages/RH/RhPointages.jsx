import { useEffect, useMemo, useState } from 'react';
import client from '../../api/client';
import { useI18n } from '../../i18n/I18nContext';
import { canSeeAllRh } from './RhSubnav';
import { useAuth } from '../../auth/AuthContext';
import { fmtMin } from './pointageUtils';

const MUTED = { color: 'var(--color-text-muted)' };

// Lot 1 — Consultation des pointages importés (filtres période / statut / recherche).
export default function RhPointages() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [statut, setStatut] = useState('');
  const [q, setQ] = useState('');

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

  const totalWorked = filtered.reduce((acc, r) => acc + (r.worked_min || 0), 0);

  if (!canSeeAllRh(user)) return <div className="card">{t('rh.pointage.denied')}</div>;

  return (
    <div>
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
        {filtered.length} {t('rh.pointage.lines')} · {t('rh.pointage.totalWorked')} : <strong>{fmtMin(totalWorked)}</strong>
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
                <th>{t('rh.pointage.colStatus')}</th>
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
                  <td><StatutBadge statut={r.statut} t={t} /></td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && <tr><td className="empty-row" colSpan={6}>{t('rh.pointage.noData')}</td></tr>}
            </tbody>
          </table>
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
