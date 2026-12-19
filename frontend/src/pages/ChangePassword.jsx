import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n/I18nContext';

// Écran de changement de mot de passe. Deux usages :
//   - `forced` : imposé à la connexion (rendu plein écran par ProtectedRoute tant que
//     must_change_password est vrai) — l'utilisateur ne peut rien faire d'autre que changer son
//     mot de passe ou se déconnecter.
//   - volontaire : accessible depuis le menu utilisateur (route /mon-mot-de-passe), dans le Layout.
export function ChangePasswordForm({ forced = false, onDone }) {
  const { changePassword } = useAuth();
  const { t } = useI18n();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError(''); setOk(false);
    if (next.length < 8) { setError(t('pwd.err.tooShort')); return; }
    if (next !== confirm) { setError(t('pwd.err.mismatch')); return; }
    if (next === current) { setError(t('pwd.err.same')); return; }
    setBusy(true);
    try {
      await changePassword(current, next);
      setOk(true);
      setCurrent(''); setNext(''); setConfirm('');
      if (onDone) onDone();
    } catch (err) {
      setError(err.response?.data?.error || t('pwd.err.generic'));
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
        {t('pwd.current')}
        <input type="password" autoComplete="current-password" required value={current}
          onChange={e => setCurrent(e.target.value)} />
      </label>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
        {t('pwd.new')}
        <input type="password" autoComplete="new-password" required value={next}
          onChange={e => setNext(e.target.value)} />
      </label>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13 }}>
        {t('pwd.confirm')}
        <input type="password" autoComplete="new-password" required value={confirm}
          onChange={e => setConfirm(e.target.value)} />
      </label>
      <p style={{ margin: 0, fontSize: 12, color: 'var(--color-text-muted)' }}>{t('pwd.hint')}</p>
      {error && <div className="alert alert-danger" style={{ margin: 0 }}>{error}</div>}
      {ok && !forced && <div className="alert alert-success" style={{ margin: 0 }}>{t('pwd.success')}</div>}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? '…' : t('pwd.submit')}
      </button>
    </form>
  );
}

// Écran plein page imposé à la connexion.
export function ForcePasswordChange() {
  const { logout, user } = useAuth();
  const { t } = useI18n();
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, background: 'var(--color-bg, #f5f6f8)' }}>
      <div className="card" style={{ maxWidth: 440, width: '100%' }}>
        <h1 className="page-title" style={{ marginTop: 0 }}>{t('pwd.forced.title')}</h1>
        <p style={{ fontSize: 14, color: 'var(--color-text-muted)' }}>
          {t('pwd.forced.intro', { name: user ? `${user.prenom} ${user.nom}` : '' })}
        </p>
        <ChangePasswordForm forced />
        <button type="button" onClick={logout} className="btn btn-secondary btn-sm" style={{ marginTop: 14 }}>
          {t('pwd.forced.logout')}
        </button>
      </div>
    </div>
  );
}

// Route volontaire (dans le Layout).
export default function ChangePasswordPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  return (
    <div style={{ maxWidth: 440 }}>
      <h1 className="page-title">{t('pwd.page.title')}</h1>
      <div className="card">
        <ChangePasswordForm onDone={() => setTimeout(() => navigate('/'), 1200)} />
      </div>
    </div>
  );
}
