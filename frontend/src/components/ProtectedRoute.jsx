import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { ForcePasswordChange } from '../pages/ChangePassword';

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const { t } = useI18n();
  if (loading) return <div style={{ padding: 24 }}>{t('common.loading')}</div>;
  if (!user) return <Navigate to="/login" replace />;
  // Changement de mot de passe imposé par un administrateur : tant qu'il n'est pas effectué,
  // aucune page de l'application n'est accessible (seul le changement ou la déconnexion le sont).
  if (user.must_change_password) return <ForcePasswordChange />;
  return children;
}
