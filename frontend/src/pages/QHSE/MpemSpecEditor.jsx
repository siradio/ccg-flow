import { useEffect, useMemo, useState } from 'react';
import client from '../../api/client';
import SearchableSelect from '../../components/SearchableSelect.jsx';

// Éditeur de plan de contrôle / spécification MP-EM : on choisit un article, on gère ses
// spécifications versionnées, et on édite les paramètres (multi-types) avec leur critère
// d'acceptation. S'appuie sur /api/qhse/mpem/specs (en-tête) et /specs/:id/params (remplacement).

const NATURES = [
  ['organoleptique', 'Organoleptique / sensoriel'],
  ['physico_chimique', 'Physico-chimique'],
  ['microbiologique', 'Microbiologique'],
  ['essai_fabrication', 'Essai de fabrication'],
  ['caracteristiques', 'Caractéristiques techniques / dimensionnelles'],
];
const NATURE_LBL = Object.fromEntries(NATURES);

const TYPES = [
  ['numerique', 'Numérique'],
  ['texte', 'Texte / qualitatif'],
  ['presence_absence', 'Présence / absence'],
  ['denombrement', 'Dénombrement (seuil)'],
  ['dimension', 'Dimension (cotes)'],
  ['cinetique', 'Cinétique / temps'],
  ['fonctionnel', 'Fonctionnel'],
];

const COMPARATEURS = [
  ['eq', '= cible'],
  ['le', '≤ max'],
  ['ge', '≥ min'],
  ['range', 'plage min–max'],
  ['presence', 'présence requise'],
  ['absence', 'absence requise'],
  ['na', 'non déterminé'],
];

const STATUTS = [['brouillon', 'Brouillon'], ['actif', 'Actif'], ['obsolete', 'Obsolète']];

const emptyParam = () => ({
  _k: Math.random().toString(36).slice(2),
  nature: 'physico_chimique', parametre: '', unite_id: '', methode_id: '',
  type_resultat: 'numerique', comparateur: 'eq',
  valeur_cible: '', valeur_min: '', valeur_max: '', tolerance: '', valeur_texte: '',
  obligatoire: true,
});

// Champs de critère pertinents selon le type de résultat.
const showsNumeric = (t) => ['numerique', 'denombrement', 'cinetique'].includes(t);
const showsTexte = (t) => ['texte', 'dimension', 'fonctionnel'].includes(t);

export default function MpemSpecEditor({ canAdd, canEdit }) {
  const [articles, setArticles] = useState([]);
  const [methodes, setMethodes] = useState([]);
  const [unites, setUnites] = useState([]);
  const [articleId, setArticleId] = useState('');
  const [specs, setSpecs] = useState([]);
  const [specId, setSpecId] = useState('');
  const [header, setHeader] = useState(null);
  const [params, setParams] = useState([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    client.get('/qhse/mpem/articles').then(r => setArticles(r.data)).catch(() => {});
    client.get('/qhse/mpem/methodes').then(r => setMethodes(r.data)).catch(() => {});
    client.get('/qhse/mpem/unites').then(r => setUnites(r.data)).catch(() => {});
  }, []);

  const loadSpecs = (aid) => {
    if (!aid) { setSpecs([]); return; }
    client.get('/qhse/mpem/specs', { params: { article_id: aid } }).then(r => setSpecs(r.data)).catch(() => {});
  };

  useEffect(() => { setSpecId(''); setHeader(null); setParams([]); loadSpecs(articleId); }, [articleId]);

  const loadSpec = (id) => {
    setErr(''); setMsg('');
    if (!id) { setHeader(null); setParams([]); return; }
    client.get(`/qhse/mpem/specs/${id}`).then(r => {
      setHeader({
        version: r.data.version || '', date_effet: (r.data.date_effet || '').slice(0, 10),
        statut: r.data.statut || 'actif', reference_doc: r.data.reference_doc || '', note: r.data.note || '',
      });
      setParams((r.data.params || []).map(p => ({
        _k: Math.random().toString(36).slice(2),
        nature: p.nature, parametre: p.parametre || '', unite_id: p.unite_id || '', methode_id: p.methode_id || '',
        type_resultat: p.type_resultat || 'numerique', comparateur: p.comparateur || '',
        valeur_cible: p.valeur_cible ?? '', valeur_min: p.valeur_min ?? '', valeur_max: p.valeur_max ?? '',
        tolerance: p.tolerance ?? '', valeur_texte: p.valeur_texte || '', obligatoire: p.obligatoire !== false,
      })));
    }).catch(() => setErr('Impossible de charger la spécification.'));
  };

  useEffect(() => { loadSpec(specId); }, [specId]);

  const newSpec = async () => {
    setErr(''); setMsg('');
    try {
      const r = await client.post('/qhse/mpem/specs', { article_id: articleId, version: '01', statut: 'actif' });
      loadSpecs(articleId); setSpecId(String(r.data.id));
    } catch (e) { setErr(e.response?.data?.error || 'Création impossible.'); }
  };

  const saveHeader = async () => {
    setErr(''); setMsg('');
    try {
      await client.put(`/qhse/mpem/specs/${specId}`, header);
      loadSpecs(articleId); setMsg('En-tête enregistré.');
    } catch (e) { setErr(e.response?.data?.error || 'Enregistrement impossible.'); }
  };

  const deleteSpec = async () => {
    if (!window.confirm('Supprimer cette spécification et tous ses paramètres ?')) return;
    try {
      await client.delete(`/qhse/mpem/specs/${specId}`);
      setSpecId(''); loadSpecs(articleId);
    } catch (e) { setErr(e.response?.data?.error || 'Suppression impossible.'); }
  };

  const saveParams = async () => {
    setErr(''); setMsg('');
    try {
      const payload = params.map(({ _k, ...p }) => p); // eslint-disable-line no-unused-vars
      await client.put(`/qhse/mpem/specs/${specId}/params`, { params: payload });
      setMsg(`${params.length} paramètre(s) enregistré(s).`);
    } catch (e) { setErr(e.response?.data?.error || 'Enregistrement des paramètres impossible.'); }
  };

  const setP = (k, patch) => setParams(ps => ps.map(p => (p._k === k ? { ...p, ...patch } : p)));
  const addP = (nature) => setParams(ps => [...ps, { ...emptyParam(), nature: nature || 'physico_chimique' }]);
  const delP = (k) => setParams(ps => ps.filter(p => p._k !== k));

  const grouped = useMemo(() => {
    const g = {};
    for (const p of params) (g[p.nature] = g[p.nature] || []).push(p);
    return g;
  }, [params]);

  const uniOpts = unites.map(u => ({ id: u.id, nom: u.libelle }));
  const metOpts = methodes.map(m => ({ id: m.id, nom: m.libelle }));

  return (
    <div>
      <div className="card" style={{ padding: 14, marginBottom: 14 }}>
        <label className="form-label">Article MP / EM</label>
        <SearchableSelect
          value={articleId}
          onChange={(id) => setArticleId(id || '')}
          options={articles}
          getLabel={(o) => `${o.categorie} — ${o.designation}${o.code ? ` (${o.code})` : ''}`}
          getSearch={(o) => `${o.designation} ${o.code || ''} ${o.famille || ''}`}
          placeholder="Choisir un article…"
        />
      </div>

      {articleId && (
        <div className="card" style={{ padding: 14, marginBottom: 14 }}>
          <div className="form-inline" style={{ gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <div>
              <label className="form-label">Spécification (version)</label>
              <select className="form-control" value={specId} onChange={e => setSpecId(e.target.value)}>
                <option value="">— Choisir —</option>
                {specs.map(s => (
                  <option key={s.id} value={s.id}>
                    v{s.version}{s.date_effet ? ` · ${String(s.date_effet).slice(0, 10)}` : ''} · {s.statut} · {s.nb_params} param.
                  </option>
                ))}
              </select>
            </div>
            {canAdd && <button type="button" className="btn btn-secondary btn-sm" onClick={newSpec}>+ Nouvelle spécification</button>}
          </div>
        </div>
      )}

      {err && <div className="alert alert-error" style={{ marginBottom: 12 }}>{err}</div>}
      {msg && <div className="alert alert-success" style={{ marginBottom: 12 }}>{msg}</div>}

      {header && (
        <div className="card" style={{ padding: 14, marginBottom: 14 }}>
          <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 10 }}>
            <div><label className="form-label">Version</label>
              <input className="form-control" value={header.version} onChange={e => setHeader(h => ({ ...h, version: e.target.value }))} /></div>
            <div><label className="form-label">Date d'effet</label>
              <input type="date" className="form-control" value={header.date_effet} onChange={e => setHeader(h => ({ ...h, date_effet: e.target.value }))} /></div>
            <div><label className="form-label">Statut</label>
              <select className="form-control" value={header.statut} onChange={e => setHeader(h => ({ ...h, statut: e.target.value }))}>
                {STATUTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></div>
            <div><label className="form-label">Référence doc.</label>
              <input className="form-control" value={header.reference_doc} onChange={e => setHeader(h => ({ ...h, reference_doc: e.target.value }))} placeholder="ex. F-EMS-MJ" /></div>
            <div style={{ gridColumn: '1 / -1' }}><label className="form-label">Note</label>
              <input className="form-control" value={header.note} onChange={e => setHeader(h => ({ ...h, note: e.target.value }))} /></div>
          </div>
          {canEdit && (
            <div className="form-inline" style={{ gap: 8, marginTop: 10 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={saveHeader}>Enregistrer l'en-tête</button>
              <button type="button" className="btn btn-danger btn-sm" onClick={deleteSpec}>Supprimer la spécification</button>
            </div>
          )}
        </div>
      )}

      {header && (
        <div className="card" style={{ padding: 14 }}>
          <h3 style={{ marginTop: 0 }}>Paramètres du plan de contrôle</h3>
          {NATURES.map(([natKey, natLbl]) => (
            <div key={natKey} style={{ marginBottom: 16 }}>
              <div className="form-inline" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ color: '#0f766e' }}>{natLbl}</strong>
                {canEdit && <button type="button" className="btn btn-secondary btn-xs" onClick={() => addP(natKey)}>+ Paramètre</button>}
              </div>
              <div className="table-wrap" style={{ marginTop: 6 }}>
                <table className="table table-sm">
                  <thead>
                    <tr>
                      <th style={{ minWidth: 160 }}>Paramètre</th>
                      <th>Unité</th><th>Méthode</th><th>Type</th><th style={{ minWidth: 220 }}>Critère d'acceptation</th>
                      <th>Oblig.</th>{canEdit && <th></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {(grouped[natKey] || []).map(p => (
                      <tr key={p._k}>
                        <td><input className="form-control form-control-sm" value={p.parametre} disabled={!canEdit}
                          onChange={e => setP(p._k, { parametre: e.target.value })} /></td>
                        <td><select className="form-control form-control-sm" value={p.unite_id || ''} disabled={!canEdit}
                          onChange={e => setP(p._k, { unite_id: e.target.value })}>
                          <option value="">—</option>
                          {uniOpts.map(u => <option key={u.id} value={u.id}>{u.nom}</option>)}
                        </select></td>
                        <td><select className="form-control form-control-sm" value={p.methode_id || ''} disabled={!canEdit}
                          onChange={e => setP(p._k, { methode_id: e.target.value })}>
                          <option value="">—</option>
                          {metOpts.map(m => <option key={m.id} value={m.id}>{m.nom}</option>)}
                        </select></td>
                        <td><select className="form-control form-control-sm" value={p.type_resultat} disabled={!canEdit}
                          onChange={e => setP(p._k, { type_resultat: e.target.value })}>
                          {TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                        </select></td>
                        <td>
                          {p.type_resultat === 'presence_absence' ? (
                            <select className="form-control form-control-sm" value={p.comparateur || 'absence'} disabled={!canEdit}
                              onChange={e => setP(p._k, { comparateur: e.target.value })}>
                              <option value="absence">absence requise</option>
                              <option value="presence">présence requise</option>
                            </select>
                          ) : showsTexte(p.type_resultat) ? (
                            <input className="form-control form-control-sm" value={p.valeur_texte} disabled={!canEdit}
                              placeholder="valeur attendue (ex. Kaki, 445×235×200)"
                              onChange={e => setP(p._k, { valeur_texte: e.target.value })} />
                          ) : showsNumeric(p.type_resultat) ? (
                            <div className="form-inline" style={{ gap: 4, flexWrap: 'nowrap' }}>
                              <select className="form-control form-control-sm" style={{ width: 92 }} value={p.comparateur || 'eq'} disabled={!canEdit}
                                onChange={e => setP(p._k, { comparateur: e.target.value })}>
                                {COMPARATEURS.filter(([v]) => ['eq', 'le', 'ge', 'range'].includes(v)).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                              </select>
                              {p.comparateur === 'range' ? (
                                <>
                                  <input className="form-control form-control-sm" style={{ width: 64 }} placeholder="min" value={p.valeur_min} disabled={!canEdit}
                                    onChange={e => setP(p._k, { valeur_min: e.target.value })} />
                                  <input className="form-control form-control-sm" style={{ width: 64 }} placeholder="max" value={p.valeur_max} disabled={!canEdit}
                                    onChange={e => setP(p._k, { valeur_max: e.target.value })} />
                                </>
                              ) : (
                                <input className="form-control form-control-sm" style={{ width: 70 }} placeholder="valeur" value={p.valeur_cible} disabled={!canEdit}
                                  onChange={e => setP(p._k, { valeur_cible: e.target.value })} />
                              )}
                              <input className="form-control form-control-sm" style={{ width: 56 }} placeholder="± tol." value={p.tolerance} disabled={!canEdit}
                                onChange={e => setP(p._k, { tolerance: e.target.value })} />
                            </div>
                          ) : <span className="muted">—</span>}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <input type="checkbox" checked={p.obligatoire} disabled={!canEdit}
                            onChange={e => setP(p._k, { obligatoire: e.target.checked })} />
                        </td>
                        {canEdit && <td><button type="button" className="btn btn-danger btn-xs" onClick={() => delP(p._k)}>×</button></td>}
                      </tr>
                    ))}
                    {!(grouped[natKey] || []).length && (
                      <tr><td colSpan={canEdit ? 7 : 6} className="muted" style={{ textAlign: 'center' }}>Aucun paramètre</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          {canEdit && (
            <div className="form-inline" style={{ gap: 8, marginTop: 4 }}>
              <button type="button" className="btn btn-primary" onClick={saveParams}>Enregistrer les paramètres</button>
              <span className="muted">{params.length} paramètre(s) au total</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
