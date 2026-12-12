import { useEffect, useMemo, useState } from 'react';
import client from '../../api/client';
import { useI18n } from '../../i18n/I18nContext';
import RhSubnav, { canSeeAllRh } from './RhSubnav';
import { useAuth } from '../../auth/AuthContext';
import { fmtMin } from './pointageUtils';
import { ExportButtons } from '../../utils/exportData';

const MUTED = { color: 'var(--color-text-muted)' };

// Début/fin du mois courant (YYYY-MM-DD).
function monthRange(d = new Date()) {
  const y = d.getFullYear(), m = d.getMonth();
  const p = (n) => String(n).padStart(2, '0');
  const last = new Date(y, m + 1, 0).getDate();
  return { from: `${y}-${p(m + 1)}-01`, to: `${y}-${p(m + 1)}-${p(last)}` };
}

// Lot 3 — Restitution : récap mensuel des heures par employé + exports.
export default function RhPointageRecap() {
  const { t } = useI18n();
  const { user } = useAuth();
  const init = monthRange();
  const [from, setFrom] = useState(init.from);
  const [to, setTo] = useState(init.to);
  const [data, setData] = useState({ lignes: [], non_rapproches: 0 });
  const [loading, setLoading] = useState(false);

  const load = () => {
    setLoading(true);
    const p = new URLSearchParams();
    if (from) p.set('date_from', from);
    if (to) p.set('date_to', to);
    client.get(`/rh/pointage/recap?${p}`)
      .then(r => setData(r.data || { lignes: [], non_rapproches: 0 }))
      .catch(() => setData({ lignes: [], non_rapproches: 0 }))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(); }, []); // mois courant au départ

  const lignes = data.lignes;
  const totalRet = lignes.reduce((a, l) => a + Number(l.total_retenues_min || 0), 0);
  const totalJours = lignes.reduce((a, l) => a + Number(l.jours || 0), 0);

  // Nom affiché : fiche employé si rattaché, sinon nom lu dans le fichier.
  const nomOf = (l) => l.employee_id ? `${l.nom} ${l.prenom}` : (l.nom_pointeuse || `${t('rh.pointage.badge')} ${l.badge}`);

  // Lignes « plates » pour l'export (heures en décimal + lisible).
  const exportRows = useMemo(() => lignes.map(l => ({
    matricule: l.matricule || l.badge || '',
    employe: nomOf(l),
    departement: l.departement || '',
    jours: Number(l.jours),
    heures_retenues: Math.round(Number(l.total_retenues_min) / 60 * 100) / 100,
    heures_lisible: fmtMin(Number(l.total_retenues_min)),
    incomplets: Number(l.incomplets),
    corriges: Number(l.corriges),
  })), [lignes]);

  const exportCols = [
    { key: 'matricule', label: 'Matricule / Badge' },
    { key: 'employe', label: 'Agent' },
    { key: 'departement', label: 'Département' },
    { key: 'jours', label: 'Jours travaillés', type: 'number' },
    { key: 'heures_retenues', label: 'Heures retenues', type: 'number' },
    { key: 'heures_lisible', label: 'Heures (h:mm)' },
    { key: 'incomplets', label: 'Incomplets', type: 'number' },
    { key: 'corriges', label: 'Corrigés', type: 'number' },
  ];
  const fileBase = `recap-heures-${from}-${to}`;

  const exportPdf = async () => {
    try {
      const p = new URLSearchParams();
      if (from) p.set('date_from', from);
      if (to) p.set('date_to', to);
      const res = await client.get(`/rh/pointage/recap/pdf?${p}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch { /* silencieux */ }
  };

  if (!canSeeAllRh(user)) return <div className="card">{t('rh.pointage.denied')}</div>;

  return (
    <div>
      <RhSubnav />
      <div className="page-header">
        <h1 className="page-title">{t('rh.pointage.recapTitle')}</h1>
      </div>

      <div className="card" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label>{t('rh.pointage.from')}<br /><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label>{t('rh.pointage.to')}<br /><input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
        <button className="btn btn-primary" onClick={load} disabled={loading}>{loading ? '…' : t('rh.pointage.apply')}</button>
        <span style={{ flex: 1 }} />
        <ExportButtons filename={fileBase} columns={exportCols} rows={exportRows} disabled={!lignes.length} />
        <button className="btn btn-secondary btn-sm" onClick={exportPdf} disabled={!lignes.length}>⬇ PDF</button>
      </div>

      {data.non_rapproches > 0 && (
        <div className="alert alert-info" style={{ marginTop: 12 }}>
          {t('rh.pointage.recapNr').replace('{n}', data.non_rapproches)}
        </div>
      )}

      <div style={{ ...MUTED, margin: '10px 2px' }}>
        {lignes.length} {t('rh.pointage.agents')} · {totalJours} {t('rh.pointage.daysTotal')} · {t('rh.pointage.totalRetenues')} : <strong>{fmtMin(totalRet)}</strong>
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t('rh.pointage.colEmp')}</th>
                <th>{t('rh.pointage.colDept')}</th>
                <th>{t('rh.pointage.colDays')}</th>
                <th>{t('rh.pointage.colRetenues')}</th>
                <th>{t('rh.pointage.stIncomplete')}</th>
                <th>{t('rh.pointage.stCorrected')}</th>
              </tr>
            </thead>
            <tbody>
              {lignes.map(l => (
                <tr key={l.cle}>
                  <td><strong>{nomOf(l)}</strong><div style={{ ...MUTED, fontSize: 12 }}>{l.employee_id ? (l.matricule || '') : `${t('rh.pointage.badge')} ${l.badge}`}</div></td>
                  <td>{l.departement || '—'}</td>
                  <td className="num">{l.jours}</td>
                  <td className="num"><strong>{fmtMin(Number(l.total_retenues_min))}</strong></td>
                  <td className="num">{Number(l.incomplets) || '—'}</td>
                  <td className="num">{Number(l.corriges) || '—'}</td>
                </tr>
              ))}
              {!loading && lignes.length === 0 && <tr><td className="empty-row" colSpan={6}>{t('rh.pointage.noData')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
