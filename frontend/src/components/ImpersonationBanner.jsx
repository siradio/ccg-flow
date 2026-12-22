import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n/I18nContext';

// Bandeau permanent affiché quand un super_admin agit « en tant que » un autre utilisateur.
// Rappelle visiblement le contexte et offre le retour à son propre compte.
export default function ImpersonationBanner() {
  const { user, stopImpersonation } = useAuth();
  const { t } = useI18n();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  if (!user?.impersonated) return null;

  const back = async () => {
    setBusy(true);
    try {
      await stopImpersonation();
      navigate('/');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="status"
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
        flexWrap: 'wrap', padding: '8px 16px',
        background: 'var(--color-warning-bg, #fff4e5)', color: 'var(--color-warning-fg, #7a4a00)',
        borderBottom: '2px solid var(--color-warning-fg, #d98300)', fontSize: 13.5, fontWeight: 600,
      }}
    >
      <span>⚠️ {t('imp.banner', { name: `${user.prenom} ${user.nom}` })}</span>
      <button onClick={back} disabled={busy} className="btn btn-sm btn-secondary" style={{ flexShrink: 0 }}>
        {busy ? '…' : t('imp.back')}
      </button>
    </div>
  );
}
