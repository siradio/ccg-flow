import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';

// Bouton de suppression (en cascade) d'un enregistrement QHSE. Visible uniquement pour qui a le
// niveau « édition » sur le sous-module concerné. Confirme, supprime via l'API, puis renvoie à la
// liste. La suppression efface aussi le contenu rattaché (lignes, actions, constats, résultats…).
export default function QhseDeleteButton({ sub, path, backTo, label = 'Supprimer', confirmText }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  if (!hasSubModuleLevel(user, sub, 'edition')) return null;

  async function run() {
    if (!window.confirm(confirmText || 'Supprimer définitivement cet élément et tout son contenu lié ? Cette action est irréversible.')) return;
    setBusy(true);
    try { await client.delete(path); if (backTo) navigate(backTo); }
    catch (e) { setBusy(false); alert(e.response?.data?.error || 'Suppression impossible.'); }
  }

  return (
    <button type="button" className="btn btn-sm" onClick={run} disabled={busy}
      style={{ background: '#b91c1c', borderColor: '#b91c1c', color: '#fff' }}>
      {busy ? '…' : label}
    </button>
  );
}
