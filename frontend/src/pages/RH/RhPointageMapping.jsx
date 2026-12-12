import { useEffect, useMemo, useState } from 'react';
import client from '../../api/client';
import { useI18n } from '../../i18n/I18nContext';
import RhSubnav, { canSeeAllRh } from './RhSubnav';
import { useAuth } from '../../auth/AuthContext';

const MUTED = { color: 'var(--color-text-muted)' };

// Lot 0 — Rapprochement « badge pointeuse ↔ employé ».
// Pose l'identifiant « Person ID » de la badgeuse sur chaque fiche employé, pour que l'import
// des pointages (lot suivant) sache à qui rattacher chaque ligne. Réservé au RH.
export default function RhPointageMapping() {
  const { t } = useI18n();
  const { user } = useAuth();
  const [employes, setEmployes] = useState([]);
  const [orphelins, setOrphelins] = useState([]);
  const [draft, setDraft] = useState({});     // id -> badge en cours de saisie
  const [savingId, setSavingId] = useState(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    client.get('/rh/pointage/employes')
      .then(r => { setEmployes(r.data.employes || []); setOrphelins(r.data.orphelins || []); })
      .catch(() => setErr(t('rh.pointage.loadErr')))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []);

  const save = async (id) => {
    setErr(''); setOk(''); setSavingId(id);
    try {
      const badge = (draft[id] ?? '').trim();
      const r = await client.put(`/rh/pointage/employes/${id}/badge`, { badge_pointeuse: badge });
      setEmployes(list => list.map(e => e.id === id ? { ...e, badge_pointeuse: r.data.badge_pointeuse } : e));
      setDraft(d => { const n = { ...d }; delete n[id]; return n; });
      setOk(t('rh.pointage.saved'));
      setTimeout(() => setOk(''), 2500);
    } catch (e) {
      setErr(e?.response?.data?.error || t('rh.pointage.saveErr'));
    } finally { setSavingId(null); }
  };

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return employes;
    return employes.filter(e =>
      [e.nom, e.prenom, e.matricule, e.badge_pointeuse, e.departement].filter(Boolean)
        .some(v => String(v).toLowerCase().includes(s)));
  }, [employes, q]);

  const nbRapproches = employes.filter(e => e.badge_pointeuse).length;

  if (!canSeeAllRh(user)) return <div className="card">{t('rh.pointage.denied')}</div>;

  return (
    <div>
      <RhSubnav />
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h1 className="page-title" style={{ margin: 0 }}>{t('rh.pointage.mapTitle')}</h1>
          <p style={{ ...MUTED, margin: '4px 0 0' }}>{t('rh.pointage.mapHelp')}</p>
        </div>
        <span className="badge">{nbRapproches} / {employes.length} {t('rh.pointage.mapped')}</span>
      </div>

      {err && <div className="alert alert-danger" style={{ maxWidth: 720 }}>{err}</div>}
      {ok && <div className="alert alert-success" style={{ maxWidth: 720 }}>{ok}</div>}

      {orphelins.length > 0 && (
        <div className="card" style={{ marginTop: 12 }}>
          <strong>{t('rh.pointage.orphansTitle')}</strong>
          <p style={{ ...MUTED, margin: '4px 0 8px' }}>{t('rh.pointage.orphansHelp')}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {orphelins.map(o => (
              <span key={o.badge_pointeuse} className="badge" title={`${o.nb} pointage(s)`}>
                #{o.badge_pointeuse}{o.nom ? ` — ${o.nom}` : ''} ({o.nb})
              </span>
            ))}
          </div>
        </div>
      )}

      <div style={{ margin: '12px 0' }}>
        <input
          type="search"
          placeholder={t('rh.pointage.search')}
          value={q}
          onChange={e => setQ(e.target.value)}
          style={{ minWidth: 280 }}
        />
      </div>

      <div className="card" style={{ padding: 0 }}>
        {loading ? <p style={{ ...MUTED, padding: 16 }}>…</p> : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t('rh.pointage.colEmp')}</th>
                  <th>{t('rh.pointage.colDept')}</th>
                  <th>{t('rh.pointage.colEntity')}</th>
                  <th style={{ width: 220 }}>{t('rh.pointage.colBadge')}</th>
                  <th style={{ width: 120 }}></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(e => {
                  const current = e.badge_pointeuse || '';
                  const value = draft[e.id] ?? current;
                  const dirty = value.trim() !== current;
                  return (
                    <tr key={e.id}>
                      <td>
                        <strong>{e.nom} {e.prenom}</strong>
                        {e.matricule && <div style={{ ...MUTED, fontSize: 12 }}>{e.matricule}</div>}
                      </td>
                      <td>{e.departement || '—'}</td>
                      <td>{e.entite || '—'}</td>
                      <td>
                        <input
                          value={value}
                          placeholder={t('rh.pointage.badgePh')}
                          onChange={ev => setDraft(d => ({ ...d, [e.id]: ev.target.value }))}
                          onKeyDown={ev => { if (ev.key === 'Enter' && dirty) save(e.id); }}
                          style={{ width: '100%' }}
                        />
                      </td>
                      <td>
                        <button
                          className="btn btn-sm btn-primary"
                          disabled={!dirty || savingId === e.id}
                          onClick={() => save(e.id)}
                        >
                          {savingId === e.id ? '…' : t('rh.pointage.save')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr><td className="empty-row" colSpan={5}>{t('rh.pointage.empty')}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
