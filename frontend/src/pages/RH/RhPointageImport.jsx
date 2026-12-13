import { useEffect, useRef, useState } from 'react';
import client from '../../api/client';
import { useI18n } from '../../i18n/I18nContext';
import RhSubnav, { canSeeAllRh } from './RhSubnav';
import { useAuth } from '../../auth/AuthContext';
import { fmtMin } from './pointageUtils';

const MUTED = { color: 'var(--color-text-muted)' };

// Lot 1 — Import des pointages : upload → aperçu (rapprochement) → validation idempotente.
export default function RhPointageImport() {
  const { t } = useI18n();
  const { user } = useAuth();
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);
  const [apercu, setApercu] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [imports, setImports] = useState([]);

  const loadImports = () => client.get('/rh/pointage/imports').then(r => setImports(r.data || [])).catch(() => {});
  useEffect(() => { loadImports(); }, []);

  const reset = () => {
    setApercu(null); setFile(null); setErr(''); setOk('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const onPreview = async (f) => {
    setErr(''); setOk(''); setApercu(null); setBusy(true);
    try {
      const fd = new FormData();
      fd.append('fichier', f);
      const r = await client.post('/rh/pointage/imports/preview', fd);
      setApercu(r.data);
    } catch (e) {
      setErr(e?.response?.data?.error || t('rh.pointage.importErr'));
    } finally { setBusy(false); }
  };

  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setFile(f);
    onPreview(f);
  };

  const onCommit = async () => {
    if (!file) return;
    setErr(''); setOk(''); setBusy(true);
    try {
      const fd = new FormData();
      fd.append('fichier', file);
      const r = await client.post('/rh/pointage/imports/commit', fd);
      setOk(t('rh.pointage.committed').replace('{n}', r.data.enregistres));
      reset();
      loadImports();
    } catch (e) {
      setErr(e?.response?.data?.error || t('rh.pointage.importErr'));
    } finally { setBusy(false); }
  };

  if (!canSeeAllRh(user)) return <div className="card">{t('rh.pointage.denied')}</div>;

  const m = apercu?.meta;

  return (
    <div>
      <RhSubnav />
      <div className="page-header">
        <h1 className="page-title">{t('rh.pointage.importTitle')}</h1>
      </div>
      <p style={{ ...MUTED, marginTop: 0 }}>{t('rh.pointage.importHelp')}</p>

      {err && <div className="alert alert-danger" style={{ maxWidth: 720 }}>{err}</div>}
      {ok && <div className="alert alert-success" style={{ maxWidth: 720 }}>{ok}</div>}

      <div className="card">
        <label className="btn btn-primary" style={{ cursor: 'pointer' }}>
          {busy ? '…' : t('rh.pointage.chooseFile')}
          <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={onFile} style={{ display: 'none' }} disabled={busy} />
        </label>
        {file && <span style={{ marginLeft: 12 }}>{file.name}</span>}
      </div>

      {m && (
        <div className="card" style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <span className="badge">{m.periode_debut} → {m.periode_fin}</span>
            <span className="badge">{m.nb_lignes} {t('rh.pointage.lines')}</span>
            <span className="badge" style={{ background: 'var(--color-success-bg, #e6f4ea)' }}>{m.nb_rapproches} {t('rh.pointage.matched')}</span>
            {m.nb_non_rapproches > 0 && <span className="badge" style={{ background: 'var(--color-info-bg, #e8f0fe)' }}>{m.nb_non_rapproches} {t('rh.pointage.unmatched')}</span>}
            {m.nb_incomplets > 0 && <span className="badge" style={{ background: 'var(--color-warning-bg, #fff4e5)' }}>{m.nb_incomplets} {t('rh.pointage.incomplete')}</span>}
          </div>

          {apercu.inconnus.length > 0 && (
            <div className="alert alert-info">
              {t('rh.pointage.unknownBadges')} : {apercu.inconnus.map(b => `${b.nom || 'badge'} (${b.badge})`).join(', ')}.
              <br />{t('rh.pointage.unknownHint')}
            </div>
          )}

          <div className="table-wrap" style={{ maxHeight: 360, overflow: 'auto' }}>
            <table className="table">
              <thead>
                <tr>
                  <th>{t('rh.pointage.colEmp')}</th>
                  <th>{t('rh.pointage.colDept')}</th>
                  <th>{t('rh.pointage.colDate')}</th>
                  <th>{t('rh.pointage.colIn')}</th>
                  <th>{t('rh.pointage.colOut')}</th>
                  <th>{t('rh.pointage.colWorked')}</th>
                  <th>{t('rh.pointage.colStatus')}</th>
                </tr>
              </thead>
              <tbody>
                {apercu.lignes.slice(0, 300).map((l, i) => (
                  <tr key={i}>
                    <td>{l.employee ? `${l.employee.nom} ${l.employee.prenom}` : <span>{l.nom_pointeuse || `${t('rh.pointage.badge')} ${l.badge_pointeuse}`}</span>}</td>
                    <td>{l.departement || '—'}</td>
                    <td>{l.date_jour}</td>
                    <td>{l.check_in || '—'}</td>
                    <td>{l.check_out || '—'}</td>
                    <td className="num">{fmtMin(l.worked_min)}</td>
                    <td><StatutBadge statut={l.statut} t={t} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {apercu.lignes.length > 300 && <p style={{ ...MUTED, marginTop: 8 }}>{t('rh.pointage.previewTrunc').replace('{n}', apercu.lignes.length)}</p>}

          <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
            <button className="btn btn-primary" onClick={onCommit} disabled={busy}>{busy ? '…' : t('rh.pointage.validate')}</button>
            <button className="btn btn-secondary" onClick={reset} disabled={busy}>{t('common.cancel')}</button>
          </div>
        </div>
      )}

      <h3 style={{ marginTop: 24 }}>{t('rh.pointage.historyTitle')}</h3>
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t('rh.pointage.colDate')}</th>
                <th>{t('rh.pointage.colFile')}</th>
                <th>{t('rh.pointage.colPeriod')}</th>
                <th>{t('rh.pointage.lines')}</th>
                <th>{t('rh.pointage.matched')}</th>
                <th>{t('rh.pointage.colAuthor')}</th>
              </tr>
            </thead>
            <tbody>
              {imports.map(im => (
                <tr key={im.id}>
                  <td>{new Date(im.created_at).toLocaleString('fr-FR')}</td>
                  <td>{im.fichier}</td>
                  <td>{im.periode_debut} → {im.periode_fin}</td>
                  <td className="num">{im.nb_lignes}</td>
                  <td className="num">{im.nb_rapproches}</td>
                  <td>{`${im.auteur_prenom || ''} ${im.auteur_nom || ''}`.trim() || '—'}</td>
                </tr>
              ))}
              {imports.length === 0 && <tr><td className="empty-row" colSpan={6}>{t('rh.pointage.noImport')}</td></tr>}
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
