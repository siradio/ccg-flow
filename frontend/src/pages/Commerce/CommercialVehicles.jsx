import { useEffect, useMemo, useState } from 'react';
import client from '../../api/client';
import CommerceSubnav from './CommerceSubnav';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';

// Affectation d'un véhicule à chaque commercial. Règle : un véhicule ne peut être affecté qu'à UN
// seul commercial (contrôlé côté serveur + index unique). Le bon de commande reprend automatiquement
// le véhicule du commercial sélectionné (lecture seule là-bas) : tout changement se fait ici.
export default function CommercialVehicles() {
  const { user } = useAuth();
  const canEdit = hasSubModuleLevel(user, 'commerce.commerciaux', 'edition');
  const [commerciaux, setCommerciaux] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [error, setError] = useState('');
  const [okMsg, setOkMsg] = useState('');
  const [savingId, setSavingId] = useState(null);

  function load() {
    client.get('/commerce/commerciaux').then(r => setCommerciaux(r.data)).catch(() => {});
    client.get('/vehicles').then(r => setVehicles(r.data)).catch(() => {});
  }
  useEffect(load, []);

  // Véhicule -> commercial qui le détient (pour signaler les conflits et griser les options prises).
  const holderByVehicle = useMemo(() => {
    const m = {};
    for (const c of commerciaux) if (c.vehicle_id) m[c.vehicle_id] = c;
    return m;
  }, [commerciaux]);

  const nom = c => `${c.prenom_affiche || ''} ${c.nom_affiche || ''}`.trim();
  const vLabel = v => `${v.immatriculation}${v.marque ? ' — ' + v.marque : ''}`;

  async function assign(commercial, vehicleId) {
    setError(''); setOkMsg(''); setSavingId(commercial.id);
    try {
      const r = await client.put(`/commerce/commerciaux/${commercial.id}`, { vehicle_id: vehicleId || '' });
      setCommerciaux(cs => cs.map(c => (c.id === commercial.id ? r.data : c)));
      setOkMsg(`Véhicule ${vehicleId ? 'affecté' : 'retiré'} pour ${commercial.code}.`);
    } catch (e) {
      setError(e?.response?.data?.error || "Erreur lors de l'affectation du véhicule.");
      load(); // resynchronise l'affichage après un refus (ex. véhicule déjà pris)
    } finally { setSavingId(null); }
  }

  const nbNonAffectes = commerciaux.filter(c => !c.vehicle_id).length;

  return (
    <div>
      <CommerceSubnav />
      <div style={{ padding: 16 }}>
        <h2 style={{ marginTop: 0 }}>Affectation des véhicules</h2>
        <p style={{ color: 'var(--color-text-muted)', fontSize: 13, marginTop: -4, maxWidth: 760 }}>
          Associez un véhicule à chaque commercial. Un véhicule ne peut être affecté qu'à <strong>un seul</strong>{' '}
          commercial. Le bon de commande reprend ensuite automatiquement ce véhicule (pour le changer, revenez ici).
        </p>

        {!canEdit && <p style={{ color: 'var(--color-text-muted)' }}>Consultation uniquement (droit d'édition requis pour modifier).</p>}
        {error && <p style={{ color: 'var(--color-danger)', fontWeight: 500 }}>{error}</p>}
        {okMsg && <p style={{ color: '#128a54', fontWeight: 500 }}>{okMsg}</p>}
        {nbNonAffectes > 0 && (
          <p style={{ fontSize: 13, color: 'var(--color-warning-fg)' }}>
            {nbNonAffectes} commercial(aux) sans véhicule affecté.
          </p>
        )}

        <div className="table-wrap">
          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr><th>Commercial</th><th>Business Unit</th><th style={{ width: 340 }}>Véhicule affecté</th></tr>
            </thead>
            <tbody>
              {commerciaux.map(c => (
                <tr key={c.id}>
                  <td><strong>{c.code}</strong>{nom(c) ? ' — ' + nom(c) : ''}</td>
                  <td>{c.business_unit_nom || '—'}</td>
                  <td>
                    <select value={c.vehicle_id || ''} disabled={!canEdit || savingId === c.id}
                      onChange={e => assign(c, e.target.value)} style={{ width: '100%' }}>
                      <option value="">— aucun —</option>
                      {vehicles.map(v => {
                        const holder = holderByVehicle[v.id];
                        const takenByOther = holder && holder.id !== c.id;
                        return (
                          <option key={v.id} value={v.id} disabled={takenByOther}>
                            {vLabel(v)}{takenByOther ? ` — déjà affecté (${holder.code})` : ''}
                          </option>
                        );
                      })}
                    </select>
                  </td>
                </tr>
              ))}
              {commerciaux.length === 0 && <tr><td colSpan={3} style={{ color: 'var(--color-text-muted)' }}>Aucun commercial.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
