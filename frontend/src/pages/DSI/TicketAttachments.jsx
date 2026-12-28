import { useRef, useState } from 'react';
import client from '../../api/client';
import { useI18n } from '../../i18n/I18nContext';

// Pièces jointes d'un ticket DSI (requête). Réutilisé côté DSI (/dsi/tickets/:id) et côté espace
// salarié (/dsi/my/tickets/:id) : le chemin de base de l'API est passé en prop `base`.
// `canEdit` autorise l'ajout et la suppression ; sinon la liste reste consultable/téléchargeable.
function fmtSize(n) {
  const b = Number(n) || 0;
  if (b < 1024) return `${b} o`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} Ko`;
  return `${(b / 1024 / 1024).toFixed(1)} Mo`;
}

const MAX = 15 * 1024 * 1024;

export default function TicketAttachments({ base, attachments = [], canEdit = false, onChange }) {
  const { t, lang } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef(null);
  const dtfmt = (d) => (d ? new Date(d).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR') : '—');

  async function onPick(e) {
    const file = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = ''; // permet de re-sélectionner le même fichier
    if (!file) return;
    if (file.size > MAX) { setError(t('dsi.tk.fileTooBig')); return; }
    setBusy(true); setError('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      await client.post(`${base}/attachments`, fd);
      onChange && (await onChange());
    } catch (err) { setError(err.response?.data?.error || 'Erreur.'); }
    finally { setBusy(false); }
  }

  async function download(att) {
    setError('');
    try {
      const res = await client.get(`${base}/attachments/${att.id}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url; a.download = att.filename || 'piece-jointe';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch { setError('Erreur.'); }
  }

  async function remove(att) {
    if (!window.confirm(t('dsi.tk.confirmDeleteFile'))) return;
    setBusy(true); setError('');
    try { await client.delete(`${base}/attachments/${att.id}`); onChange && (await onChange()); }
    catch (err) { setError(err.response?.data?.error || 'Erreur.'); }
    finally { setBusy(false); }
  }

  return (
    <section className="card" style={{ marginTop: 14 }}>
      <h2 style={{ marginTop: 0, fontSize: 15 }}>{t('dsi.tk.attachments')}{attachments.length ? ` (${attachments.length})` : ''}</h2>
      {error && <div className="alert alert-danger" style={{ marginBottom: 8 }}>{error}</div>}
      {attachments.length === 0
        ? <p style={{ color: 'var(--color-text-muted)', fontSize: 14, margin: '4px 0' }}>{t('dsi.tk.noFile')}</p>
        : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {attachments.map(att => (
              <li key={att.id} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, flexWrap: 'wrap' }}>
                <button type="button" onClick={() => download(att)} style={{ padding: 0, border: 'none', background: 'none', color: 'var(--color-primary)', cursor: 'pointer', textAlign: 'left', fontSize: 14 }}>📎 {att.filename}</button>
                <span style={{ color: 'var(--color-text-muted)', fontSize: 12 }}>
                  {fmtSize(att.taille)}{att.uploaded_by_nom ? ` · ${att.uploaded_by_nom}` : ''} · {dtfmt(att.uploaded_at)}
                </span>
                {canEdit && <button type="button" className="btn btn-danger btn-sm" disabled={busy} onClick={() => remove(att)} style={{ marginLeft: 'auto' }}>✕</button>}
              </li>
            ))}
          </ul>
        )}
      {canEdit && (
        <div style={{ marginTop: 10 }}>
          <input ref={fileRef} type="file" onChange={onPick} disabled={busy} style={{ display: 'none' }} />
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? t('dsi.tk.uploading') : `＋ ${t('dsi.tk.addFile')}`}
          </button>
        </div>
      )}
    </section>
  );
}
