import { useEffect, useMemo, useState } from 'react';
import client from '../../api/client';
import { useI18n } from '../../i18n/I18nContext';
import RhSubnav, { canSeeAllRh } from './RhSubnav';
import { useAuth } from '../../auth/AuthContext';
import { fmtMin, fmtMinRaw } from './pointageUtils';

const MUTED = { color: 'var(--color-text-muted)' };

// Consultation des pointages + édition (rattachement facultatif, tous champs modifiables).
export default function RhPointages() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [statut, setStatut] = useState('');
  const [lien, setLien] = useState('');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 7;

  const load = () => {
    setLoading(true);
    const p = new URLSearchParams();
    if (from) p.set('date_from', from);
    if (to) p.set('date_to', to);
    if (statut) p.set('statut', statut);
    if (lien) p.set('lien', lien);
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
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  useEffect(() => { setPage(1); }, [q, rows, statut, lien]); // revenir page 1 sur changement de filtre
  const pageSafe = Math.min(page, totalPages);
  const pageRows = filtered.slice((pageSafe - 1) * PAGE_SIZE, pageSafe * PAGE_SIZE);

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
            <option value="corrige">{t('rh.pointage.stCorrected')}</option>
          </select>
        </label>
        <label>{t('rh.pointage.link')}<br />
          <select value={lien} onChange={e => setLien(e.target.value)}>
            <option value="">{t('rh.pointage.allLinks')}</option>
            <option value="rattache">{t('rh.pointage.linked')}</option>
            <option value="non_rattache">{t('rh.pointage.unlinked')}</option>
          </select>
        </label>
        <button className="btn btn-primary" onClick={load} disabled={loading}>{loading ? '…' : t('rh.pointage.apply')}</button>
        <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('rh.pointage.search')} style={{ minWidth: 220 }} />
      </div>

      <div style={{ ...MUTED, margin: '10px 2px' }}>
        {filtered.length} {t('rh.pointage.lines')} · {t('rh.pointage.totalRetenues')} : <strong>{fmtMin(totalRetenues)}</strong>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap" style={{ overflowX: 'auto' }}>
          <table className="table" style={{ minWidth: 1180 }}>
            <thead>
              <tr>
                <th>{t('rh.pointage.colEmp')}</th>
                <th>{t('rh.pointage.colDept')}</th>
                <th>{t('rh.pointage.colDate')}</th>
                <th>{t('rh.pointage.colIn')}</th>
                <th>{t('rh.pointage.colOut')}</th>
                <th>{t('rh.pointage.colLate')}</th>
                <th>{t('rh.pointage.colEarly')}</th>
                <th>{t('rh.pointage.colAttended')}</th>
                <th>{t('rh.pointage.colWorked')}</th>
                <th>{t('rh.pointage.colBreak')}</th>
                <th>{t('rh.pointage.colRetenues')}</th>
                <th>{t('rh.pointage.colStatus')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map(r => (
                <tr key={r.id}>
                  <td>
                    {r.employee_id
                      ? <><strong>{r.nom} {r.prenom}</strong>{r.matricule && <div style={{ ...MUTED, fontSize: 12 }}>{r.matricule}</div>}</>
                      : <><strong>{r.nom_pointeuse || '—'}</strong><div style={{ ...MUTED, fontSize: 12 }}>{t('rh.pointage.badge')} {r.badge_pointeuse}</div></>}
                  </td>
                  <td>{r.departement || '—'}</td>
                  <td>{r.date_jour}</td>
                  <td>{r.check_in || '—'}</td>
                  <td>{r.check_out || '—'}</td>
                  <td className="num">{fmtMinRaw(r.late_min)}</td>
                  <td className="num">{fmtMinRaw(r.early_min)}</td>
                  <td className="num">{fmtMin(r.attended_min)}</td>
                  <td className="num">{fmtMin(r.worked_min)}</td>
                  <td className="num">{fmtMinRaw(r.break_min)}</td>
                  <td className="num"><strong>{fmtMin(r.heures_retenues_min)}</strong>{r.heures_manuelles && <span title={t('rh.pointage.manual')}> ✎</span>}</td>
                  <td><StatutBadge statut={r.statut} t={t} /></td>
                  <td><button className="btn btn-sm btn-secondary" onClick={() => setEdit(r)}>{t('rh.pointage.edit')}</button></td>
                </tr>
              ))}
              {!loading && filtered.length === 0 && <tr><td className="empty-row" colSpan={13}>{t('rh.pointage.noData')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {filtered.length > PAGE_SIZE && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 12 }}>
          <button className="btn btn-sm btn-secondary" disabled={pageSafe <= 1} onClick={() => setPage(pageSafe - 1)}>← {t('rh.pointage.prev')}</button>
          <span style={{ ...MUTED }}>{t('rh.pointage.pageOf').replace('{p}', pageSafe).replace('{n}', totalPages)}</span>
          <button className="btn btn-sm btn-secondary" disabled={pageSafe >= totalPages} onClick={() => setPage(pageSafe + 1)}>{t('rh.pointage.next')} →</button>
        </div>
      )}

      {edit && <EditModal row={edit} t={t} onClose={() => setEdit(null)} onSaved={(u) => { setRows(list => list.map(x => x.id === u.id ? { ...x, ...u } : x)); setEdit(null); }} />}
    </div>
  );
}

function EditModal({ row, t, onClose, onSaved }) {
  const hhmm = (v) => (v || '').slice(0, 5);
  const [f, setF] = useState({
    check_in: hhmm(row.check_in),
    check_out: hhmm(row.check_out),
    late_min: row.late_min ?? '',
    early_min: row.early_min ?? '',
    worked_min: row.worked_min ?? '',
    break_min: row.break_min ?? '',
    observation: row.observation || '',
  });
  const [manual, setManual] = useState(!!row.heures_manuelles);
  const [retenues, setRetenues] = useState(row.heures_retenues_min ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF(s => ({ ...s, [k]: e.target.value }));
  const nom = row.employee_id ? `${row.nom} ${row.prenom}` : (row.nom_pointeuse || `${t('rh.pointage.badge')} ${row.badge_pointeuse}`);

  const save = async () => {
    setErr(''); setBusy(true);
    try {
      const payload = { ...f };
      // Heures retenues : envoyées seulement si saisie manuelle cochée ; sinon '' = recalcul auto.
      payload.heures_retenues_min = manual ? retenues : '';
      const r = await client.put(`/rh/pointage/${row.id}/correction`, payload);
      onSaved(r.data);
    } catch (e) {
      setErr(e?.response?.data?.error || t('rh.pointage.saveErr'));
    } finally { setBusy(false); }
  };

  const Num = ({ k, label }) => (
    <label>{label}<br /><input type="number" min="0" value={f[k]} onChange={set(k)} style={{ width: 90 }} /></label>
  );

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
      <div className="card" onClick={e => e.stopPropagation()} style={{ maxWidth: 520, width: '100%', maxHeight: '90vh', overflow: 'auto' }}>
        <h3 style={{ marginTop: 0 }}>{t('rh.pointage.editTitle')}</h3>
        <p style={{ ...MUTED, marginTop: 0 }}>{nom} — {row.date_jour}</p>
        {err && <div className="alert alert-danger">{err}</div>}

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <label>{t('rh.pointage.colIn')}<br /><input type="time" value={f.check_in} onChange={set('check_in')} /></label>
          <label>{t('rh.pointage.colOut')}<br /><input type="time" value={f.check_out} onChange={set('check_out')} /></label>
        </div>

        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
          <Num k="late_min" label={t('rh.pointage.fLate')} />
          <Num k="early_min" label={t('rh.pointage.fEarly')} />
          <Num k="worked_min" label={t('rh.pointage.fWorked')} />
          <Num k="break_min" label={t('rh.pointage.fBreak')} />
        </div>

        <div style={{ marginTop: 12, padding: 10, background: 'var(--color-bg-subtle, #f8fafc)', borderRadius: 8 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input type="checkbox" checked={manual} onChange={e => setManual(e.target.checked)} />
            {t('rh.pointage.manualRetenues')}
          </label>
          {manual && (
            <div style={{ marginTop: 8 }}>
              <input type="number" min="0" value={retenues} onChange={e => setRetenues(e.target.value)} style={{ width: 120 }} />
              <span style={{ ...MUTED, marginLeft: 8, fontSize: 12 }}>{t('rh.pointage.minutes')}</span>
            </div>
          )}
          {!manual && <div style={{ ...MUTED, fontSize: 12, marginTop: 4 }}>{t('rh.pointage.autoRetenues')}</div>}
        </div>

        <label style={{ display: 'block', marginTop: 12 }}>{t('rh.pointage.obs')}<br />
          <textarea value={f.observation} onChange={set('observation')} rows={2} style={{ width: '100%' }} placeholder={t('rh.pointage.obsPh')} />
        </label>

        <div style={{ marginTop: 16, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>{t('common.cancel')}</button>
          <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? '…' : t('rh.pointage.save')}</button>
        </div>
      </div>
    </div>
  );
}

function StatutBadge({ statut, t }) {
  const map = {
    ok: { bg: 'var(--color-success-bg, #e6f4ea)', key: 'rh.pointage.stOk' },
    incomplet: { bg: 'var(--color-warning-bg, #fff4e5)', key: 'rh.pointage.stIncomplete' },
    corrige: { bg: 'var(--color-info-bg, #e8f0fe)', key: 'rh.pointage.stCorrected' },
  };
  const c = map[statut] || map.ok;
  return <span className="badge" style={{ background: c.bg }}>{t(c.key)}</span>;
}
