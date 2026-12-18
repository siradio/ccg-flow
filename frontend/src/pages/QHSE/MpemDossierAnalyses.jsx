import { useEffect, useMemo, useState } from 'react';
import client from '../../api/client';

// Saisie des résultats d'analyses d'un dossier de qualification (Volet A), rattachés aux
// paramètres du plan de contrôle. La conformité est recalculée côté serveur à l'enregistrement.
const NATURE_LBL = {
  organoleptique: 'Organoleptique / sensoriel', physico_chimique: 'Physico-chimique',
  microbiologique: 'Microbiologique', essai_fabrication: 'Essai de fabrication',
  caracteristiques: 'Caractéristiques techniques / dimensionnelles',
};
const CONF = {
  conforme: ['Conforme', '#16a34a'], non_conforme: ['Non conforme', '#dc2626'],
  a_verifier: ['À vérifier', '#d97706'], non_realise: ['Non réalisé', '#9ca3af'],
};
const isNumeric = (t) => ['numerique', 'denombrement', 'cinetique'].includes(t);

function critereLabel(r) {
  const n = (x) => (x === null || x === undefined || x === '' ? null : Number(x));
  if (isNumeric(r.type_resultat)) {
    const tol = r.tolerance ? ` ± ${r.tolerance}` : '';
    switch (r.comparateur) {
      case 'le': return r.valeur_max != null ? `≤ ${r.valeur_max}` : '—';
      case 'ge': return r.valeur_min != null ? `≥ ${r.valeur_min}` : '—';
      case 'range': return `${n(r.valeur_min) ?? ''}–${n(r.valeur_max) ?? ''}`;
      case 'eq': return r.valeur_cible != null ? `= ${r.valeur_cible}${tol}` : '—';
      default:
        // Comparateur non défini ('na') mais valeur d'acceptation saisie : on l'affiche quand même.
        if (n(r.valeur_cible) != null) return `= ${n(r.valeur_cible)}${tol}`;
        if (n(r.valeur_min) != null && n(r.valeur_max) != null) return `${n(r.valeur_min)}–${n(r.valeur_max)}`;
        if (n(r.valeur_min) != null) return `≥ ${n(r.valeur_min)}`;
        if (n(r.valeur_max) != null) return `≤ ${n(r.valeur_max)}`;
        return '—';
    }
  }
  if (r.type_resultat === 'presence_absence') return r.comparateur === 'presence' ? 'présence requise' : 'absence requise';
  return r.valeur_texte_attendue || '—';
}

function ConfBadge({ v }) {
  const [lbl, c] = CONF[v] || ['—', '#9ca3af'];
  return <span style={{ color: c, fontWeight: 600, fontSize: 12 }}>{lbl}</span>;
}

export default function MpemDossierAnalyses({ dossierId, articleId, canEdit, onDossierChange }) {
  const [specs, setSpecs] = useState([]);
  const [specId, setSpecId] = useState('');
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const loadRows = () => client.get(`/qhse/mpem/dossiers/${dossierId}/resultats`).then(r => setRows(r.data)).catch(() => {});
  useEffect(() => { loadRows(); }, [dossierId]);
  useEffect(() => {
    if (!articleId) { setSpecs([]); return; }
    client.get('/qhse/mpem/specs', { params: { article_id: articleId } }).then(r => setSpecs(r.data)).catch(() => {});
  }, [articleId]);

  const grouped = useMemo(() => {
    const g = {};
    for (const r of rows) (g[r.nature] = g[r.nature] || []).push(r);
    return g;
  }, [rows]);

  const setR = (id, patch) => setRows(rs => rs.map(r => (r.id === id ? { ...r, ...patch } : r)));

  const generate = async () => {
    setErr(''); setMsg('');
    if (!specId) { setErr('Choisissez une spécification à charger.'); return; }
    if (rows.length && !window.confirm('Remplacer les résultats actuels par le plan choisi ?')) return;
    try {
      const r = await client.post(`/qhse/mpem/dossiers/${dossierId}/generate-plan`, { spec_id: specId });
      setRows(r.data); setMsg('Plan de contrôle chargé.'); onDossierChange && onDossierChange();
    } catch (e) { setErr(e.response?.data?.error || 'Chargement du plan impossible.'); }
  };

  const save = async () => {
    setErr(''); setMsg('');
    try {
      const payload = rows.map(r => ({
        id: r.id, resultat_valeur: r.resultat_valeur, resultat_texte: r.resultat_texte,
        conformite: r.conformite, analyste: r.analyste, date_resultat: r.date_resultat, observation: r.observation,
      }));
      const res = await client.put(`/qhse/mpem/dossiers/${dossierId}/resultats`, { rows: payload });
      setRows(res.data); setMsg('Résultats enregistrés (conformité recalculée).');
    } catch (e) { setErr(e.response?.data?.error || 'Enregistrement impossible.'); }
  };

  const valider = async () => {
    setErr(''); setMsg('');
    try {
      const r = await client.post(`/qhse/mpem/dossiers/${dossierId}/valider-analyses`);
      const v = { conforme: 'Conforme laboratoire', non_conforme: 'Non conforme — complément requis', incomplet: 'Analyses incomplètes' }[r.data.verdict];
      setMsg(`Verdict : ${v}. Statut → ${r.data.statut}.${r.data.essai_obligatoire ? ' Essai industriel obligatoire (critique).' : ''}`);
      onDossierChange && onDossierChange();
    } catch (e) { setErr(e.response?.data?.error || 'Validation impossible.'); }
  };

  return (
    <div className="card" style={{ padding: 14, marginBottom: 14 }}>
      <h3 style={{ marginTop: 0, color: '#0f766e' }}>Analyses laboratoire</h3>

      {canEdit && (
        <div className="form-inline" style={{ gap: 8, alignItems: 'flex-end', marginBottom: 10, flexWrap: 'wrap' }}>
          <div>
            <label className="form-label">Plan de contrôle (spécification de l'article)</label>
            <select className="form-control" value={specId} onChange={e => setSpecId(e.target.value)} disabled={!articleId}>
              <option value="">— Choisir —</option>
              {specs.map(s => <option key={s.id} value={s.id}>v{s.version} · {s.statut} · {s.nb_params} param.</option>)}
            </select>
          </div>
          <button type="button" className="btn btn-secondary" onClick={generate} disabled={!articleId || !specId}>Charger le plan</button>
          {!articleId && <span className="muted">Renseignez une « référence existante » dans la section Demande pour charger un plan.</span>}
        </div>
      )}

      {err && <div className="alert alert-error" style={{ marginBottom: 10 }}>{err}</div>}
      {msg && <div className="alert alert-success" style={{ marginBottom: 10 }}>{msg}</div>}

      {!rows.length ? (
        <p className="muted">Aucun paramètre chargé. Chargez le plan de contrôle de l'article pour saisir les résultats.</p>
      ) : (
        <>
          {Object.keys(grouped).map(nat => (
            <div key={nat} style={{ marginBottom: 14 }}>
              <strong style={{ color: '#0f766e' }}>{NATURE_LBL[nat] || nat}</strong>
              <div className="table-wrap" style={{ marginTop: 6 }}>
                <table className="table table-sm">
                  <thead><tr>
                    <th style={{ minWidth: 150 }}>Paramètre</th><th>Unité</th><th>Critère</th>
                    <th style={{ minWidth: 120 }}>Résultat</th><th>Conformité</th><th>Analyste</th><th>Obs.</th>
                  </tr></thead>
                  <tbody>
                    {grouped[nat].map(r => (
                      <tr key={r.id}>
                        <td>{r.parametre}{r.obligatoire === false && <span className="muted"> (fac.)</span>}</td>
                        <td>{r.unite || '—'}</td>
                        <td>{critereLabel(r)}</td>
                        <td>
                          {r.type_resultat === 'presence_absence' ? (
                            <select className="form-control form-control-sm" value={r.resultat_texte || ''} disabled={!canEdit}
                              onChange={e => setR(r.id, { resultat_texte: e.target.value })}>
                              <option value="">—</option><option value="absence">Absence</option><option value="presence">Présence</option>
                            </select>
                          ) : isNumeric(r.type_resultat) ? (
                            <input type="number" step="any" className="form-control form-control-sm" value={r.resultat_valeur ?? ''} disabled={!canEdit}
                              onChange={e => setR(r.id, { resultat_valeur: e.target.value })} />
                          ) : (
                            <input className="form-control form-control-sm" value={r.resultat_texte || ''} disabled={!canEdit}
                              onChange={e => setR(r.id, { resultat_texte: e.target.value })} />
                          )}
                        </td>
                        <td>
                          {/* Qualitatif : verdict manuel ; sinon calculé au serveur (affiché) */}
                          {!isNumeric(r.type_resultat) && r.type_resultat !== 'presence_absence' ? (
                            <select className="form-control form-control-sm" value={r.conformite || ''} disabled={!canEdit}
                              onChange={e => setR(r.id, { conformite: e.target.value })}>
                              <option value="non_realise">Non réalisé</option>
                              <option value="conforme">Conforme</option>
                              <option value="non_conforme">Non conforme</option>
                              <option value="a_verifier">À vérifier</option>
                            </select>
                          ) : <ConfBadge v={r.conformite} />}
                        </td>
                        <td><input className="form-control form-control-sm" style={{ width: 90 }} value={r.analyste || ''} disabled={!canEdit}
                          onChange={e => setR(r.id, { analyste: e.target.value })} /></td>
                        <td><input className="form-control form-control-sm" value={r.observation || ''} disabled={!canEdit}
                          onChange={e => setR(r.id, { observation: e.target.value })} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          {canEdit && (
            <div className="form-inline" style={{ gap: 8 }}>
              <button type="button" className="btn btn-primary" onClick={save}>Enregistrer les résultats</button>
              <button type="button" className="btn btn-secondary" onClick={valider}>Valider les analyses</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
