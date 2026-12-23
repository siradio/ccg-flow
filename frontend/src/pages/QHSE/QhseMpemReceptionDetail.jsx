import { useEffect, useState } from 'react';
import { useParams, useNavigate, Navigate, Link } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import SearchableSelect from '../../components/SearchableSelect.jsx';
import QhseSubnav from './QhseSubnav';
import { REC_STATUTS, LOT_DECISIONS, LotStatutBadge, ConfBadge } from './mpemConstants';

const d10 = (v) => (v ? String(v).slice(0, 10) : '');
const CHECKS = [
  ['chk_concordance', 'Concordance commande / BL / quantité'],
  ['chk_identification', 'Identification produit & lot, dates'],
  ['chk_integrite', 'Intégrité des conditionnements'],
  ['chk_proprete', 'Propreté (souillures, nuisibles, corps étrangers)'],
  ['chk_documents', 'Documents exigés présents & valides'],
  ['chk_transport', 'Conditions de transport'],
];
const triVal = (b) => (b === true ? 'true' : b === false ? 'false' : '');

// Fiche de contrôle d'un lot (composant au niveau module : pas de remount à chaque frappe).
function LotCard({ lot, supplierId, articles, canEdit, onSaved, onDeleted }) {
  const [l, setL] = useState(lot);
  const [analyses, setAnalyses] = useState(lot.analyses || []);
  const [qual, setQual] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { setL(lot); setAnalyses(lot.analyses || []); }, [lot]);
  useEffect(() => {
    if (!supplierId || !l.article_id) { setQual(null); return; }
    client.get('/qhse/mpem/receptions/qualification', { params: { supplier_id: supplierId, article_id: l.article_id } })
      .then(r => setQual(r.data)).catch(() => setQual(null));
  }, [supplierId, l.article_id]);

  const set = (patch) => setL(x => ({ ...x, ...patch }));
  const addAnalyse = () => setAnalyses(a => [...a, { parametre: '', resultat: '', observation: '' }]);
  const setAnalyse = (i, patch) => setAnalyses(a => a.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const removeAnalyse = (i) => setAnalyses(a => a.filter((_, j) => j !== i));
  const save = async () => {
    setErr(''); setMsg('');
    try {
      const r = await client.put(`/qhse/mpem/receptions/lots/${l.id}`, {
        article_id: l.article_id, numero_lot_fournisseur: l.numero_lot_fournisseur,
        date_fabrication: l.date_fabrication, date_peremption: l.date_peremption,
        quantite_commandee: l.quantite_commandee, quantite_recue: l.quantite_recue, unite: l.unite,
        chk_concordance: l.chk_concordance, chk_identification: l.chk_identification, chk_integrite: l.chk_integrite,
        chk_proprete: l.chk_proprete, chk_documents: l.chk_documents, chk_transport: l.chk_transport,
        controle_observation: l.controle_observation, decision: l.decision, decision_note: l.decision_note,
        analyses: analyses.map(a => ({ parametre: a.parametre, resultat: a.resultat || null, observation: a.observation })),
      });
      setL(r.data); setAnalyses(r.data.analyses || []); setMsg('Lot enregistré.'); onSaved && onSaved(r.data);
    } catch (e) { setErr(e.response?.data?.error || 'Enregistrement impossible.'); }
  };
  const downloadFiche = async () => {
    setErr('');
    try {
      const r = await client.get(`/qhse/mpem/receptions/${l.reception_id}/lots/${l.id}/fiche.pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url; a.download = `fiche-lot-${l.numero_lot_fournisseur || l.id}.pdf`; a.click();
      URL.revokeObjectURL(url);
    } catch { setErr('Génération de la fiche PDF impossible.'); }
  };
  const del = async () => {
    if (!window.confirm('Supprimer cette fiche de contrôle (lot) ?')) return;
    try { await client.delete(`/qhse/mpem/receptions/lots/${l.id}`); onDeleted && onDeleted(l.id); }
    catch (e) { setErr(e.response?.data?.error || 'Suppression impossible.'); }
  };
  const ro = !canEdit;

  return (
    <div className="card" style={{ padding: 14, marginBottom: 12, borderLeft: '4px solid #0f766e' }}>
      <div className="form-inline" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <strong>Lot {l.numero_lot_fournisseur || `#${l.id}`}</strong>
        <div className="form-inline" style={{ gap: 8, alignItems: 'center' }}>
          <ConfBadge v={l.conformite} /><LotStatutBadge statut={l.statut_lot} />
          <button type="button" className="btn btn-secondary btn-sm" onClick={downloadFiche} title="Télécharger la fiche de contrôle du lot (PDF)">📄 Fiche PDF</button>
        </div>
      </div>
      {err && <div className="alert alert-error" style={{ marginBottom: 8 }}>{err}</div>}
      {msg && <div className="alert alert-success" style={{ marginBottom: 8 }}>{msg}</div>}

      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
        <div><label className="form-label">Référence (article qualifié)</label>
          <SearchableSelect value={l.article_id || ''} disabled={ro} onChange={id => set({ article_id: id || '' })}
            options={articles} getLabel={o => `${o.categorie} — ${o.designation}`} getSearch={o => `${o.designation} ${o.code || ''}`} placeholder="Choisir…" />
          {qual && (qual.qualifie
            ? <div style={{ color: '#16a34a', fontSize: 12, marginTop: 2 }}>✓ Référence qualifiée{qual.statut === 'qualifie_reserve' ? ' (sous réserve)' : ''}</div>
            : <div style={{ color: '#dc2626', fontSize: 12, marginTop: 2 }}>⚠ Référence non qualifiée pour ce fournisseur</div>)}
        </div>
        <div><label className="form-label">N° lot fournisseur</label>
          <input className="form-control" disabled={ro} value={l.numero_lot_fournisseur || ''} onChange={e => set({ numero_lot_fournisseur: e.target.value })} /></div>
        <div><label className="form-label">Date fabrication</label>
          <input type="date" className="form-control" disabled={ro} value={d10(l.date_fabrication)} onChange={e => set({ date_fabrication: e.target.value })} /></div>
        <div><label className="form-label">Date péremption</label>
          <input type="date" className="form-control" disabled={ro} value={d10(l.date_peremption)} onChange={e => set({ date_peremption: e.target.value })} /></div>
        <div><label className="form-label">Qté commandée</label>
          <input type="number" step="any" className="form-control" disabled={ro} value={l.quantite_commandee ?? ''} onChange={e => set({ quantite_commandee: e.target.value })} /></div>
        <div><label className="form-label">Qté reçue</label>
          <input type="number" step="any" className="form-control" disabled={ro} value={l.quantite_recue ?? ''} onChange={e => set({ quantite_recue: e.target.value })} /></div>
        <div><label className="form-label">Unité</label>
          <input className="form-control" disabled={ro} value={l.unite || ''} onChange={e => set({ unite: e.target.value })} /></div>
      </div>

      <div style={{ marginTop: 10 }}>
        <strong style={{ color: '#0f766e' }}>Contrôle à réception</strong>
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 8, marginTop: 6 }}>
          {CHECKS.map(([k, lbl]) => (
            <div key={k} className="form-inline" style={{ justifyContent: 'space-between', gap: 8 }}>
              <label className="form-label" style={{ margin: 0, flex: 1 }}>{lbl}</label>
              <select className="form-control form-control-sm" style={{ width: 90 }} disabled={ro} value={triVal(l[k])}
                onChange={e => set({ [k]: e.target.value === '' ? null : e.target.value === 'true' })}>
                <option value="">—</option><option value="true">Oui</option><option value="false">Non</option>
              </select>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 12 }}>
          <div className="form-inline" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ color: '#0f766e' }}>Contrôle et analyse (OK / NOK)</strong>
            {!ro && <button type="button" className="btn btn-secondary btn-sm" onClick={addAnalyse}>+ Ajouter un point</button>}
          </div>
          {!analyses.length && <p className="muted" style={{ margin: '6px 0 0' }}>Aucun point. Ajoutez les contrôles / analyses à vérifier (OK / NOK).</p>}
          {analyses.map((a, i) => (
            <div key={i} className="form-grid" style={{ gridTemplateColumns: '2fr 100px 2fr auto', gap: 8, marginTop: 6, alignItems: 'end' }}>
              <div><label className="form-label">Point de contrôle / analyse</label>
                <input className="form-control" disabled={ro} value={a.parametre || ''} onChange={e => setAnalyse(i, { parametre: e.target.value })} placeholder="ex. pH, Humidité, Microbiologie…" /></div>
              <div><label className="form-label">Résultat</label>
                <select className="form-control" disabled={ro} value={a.resultat || ''} onChange={e => setAnalyse(i, { resultat: e.target.value || '' })}>
                  <option value="">—</option><option value="ok">OK</option><option value="nok">NOK</option>
                </select></div>
              <div><label className="form-label">Observation</label>
                <input className="form-control" disabled={ro} value={a.observation || ''} onChange={e => setAnalyse(i, { observation: e.target.value })} /></div>
              {!ro && <button type="button" className="btn btn-danger btn-sm" onClick={() => removeAnalyse(i)} title="Retirer ce point">✕</button>}
            </div>
          ))}
        </div>

        <div style={{ marginTop: 10 }}><label className="form-label">Observation de contrôle</label>
          <input className="form-control" disabled={ro} value={l.controle_observation || ''} onChange={e => set({ controle_observation: e.target.value })} /></div>
      </div>

      <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10, marginTop: 10 }}>
        <div><label className="form-label">Décision sur le lot</label>
          <select className="form-control" disabled={ro} value={l.decision || ''} onChange={e => set({ decision: e.target.value })}>
            <option value="">—</option>{LOT_DECISIONS.map(([v, lb]) => <option key={v} value={v}>{lb}</option>)}
          </select></div>
        <div style={{ gridColumn: '2 / -1' }}><label className="form-label">Note de décision</label>
          <input className="form-control" disabled={ro} value={l.decision_note || ''} onChange={e => set({ decision_note: e.target.value })} /></div>
      </div>

      {canEdit && (
        <div className="form-inline" style={{ gap: 8, marginTop: 10 }}>
          <button type="button" className="btn btn-primary btn-sm" onClick={save}>Enregistrer le lot</button>
          <button type="button" className="btn btn-danger btn-sm" onClick={del}>Supprimer</button>
        </div>
      )}
    </div>
  );
}

export default function QhseMpemReceptionDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const canEdit = hasSubModuleLevel(user, 'qhse.mpem_reception', 'edition');
  const [rec, setRec] = useState(null);
  const [bus, setBus] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [articles, setArticles] = useState([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => client.get(`/qhse/mpem/receptions/${id}`).then(r => setRec(r.data)).catch(() => setErr('Réception introuvable.'));
  useEffect(() => {
    load();
    client.get('/business-units').then(r => setBus(r.data)).catch(() => {});
    client.get('/suppliers').then(r => setSuppliers(r.data)).catch(() => {});
    client.get('/qhse/mpem/articles').then(r => setArticles(r.data)).catch(() => {});
  }, [id]);

  const set = (patch) => setRec(x => ({ ...x, ...patch }));
  const saveHeader = async () => {
    setErr(''); setMsg('');
    try {
      await client.put(`/qhse/mpem/receptions/${id}`, {
        business_unit_id: rec.business_unit_id, supplier_id: rec.supplier_id, numero_commande: rec.numero_commande,
        date_commande: d10(rec.date_commande), date_reception: d10(rec.date_reception),
        documents_recus: rec.documents_recus, etat_reception: rec.etat_reception, observations: rec.observations, statut: rec.statut,
      });
      setMsg('Réception enregistrée.');
    } catch (e) { setErr(e.response?.data?.error || 'Enregistrement impossible.'); }
  };
  const del = async () => {
    if (!window.confirm('Supprimer cette réception et toutes ses fiches de lot ?')) return;
    try { await client.delete(`/qhse/mpem/receptions/${id}`); nav('/qhse/mpem/reception'); }
    catch (e) { setErr(e.response?.data?.error || 'Suppression impossible.'); }
  };
  const addLot = async () => {
    try { await client.post(`/qhse/mpem/receptions/${id}/lots`, {}); load(); }
    catch (e) { setErr(e.response?.data?.error || 'Ajout impossible.'); }
  };
  const downloadRapport = async () => {
    setErr('');
    try {
      const r = await client.get(`/qhse/mpem/receptions/${id}/rapport.pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url; a.download = `rapport-reception-${rec.numero || id}.pdf`; a.click();
      URL.revokeObjectURL(url);
    } catch { setErr('Génération du rapport PDF impossible.'); }
  };

  if (!hasSubModuleLevel(user, 'qhse.mpem_reception')) return <Navigate to="/" replace />;
  if (!rec) return <div><QhseSubnav /><p className="muted" style={{ padding: 16 }}>{err || 'Chargement…'}</p></div>;
  const ro = !canEdit;

  return (
    <div>
      <QhseSubnav />
      <h1 className="page-title" style={{ marginBottom: 8 }}>
        <Link to="/qhse/mpem/reception" className="muted" style={{ textDecoration: 'none' }}>Réceptions</Link>
        {' / '}{rec.numero || `#${id}`}
      </h1>
      {err && <div className="alert alert-error" style={{ marginBottom: 12 }}>{err}</div>}
      {msg && <div className="alert alert-success" style={{ marginBottom: 12 }}>{msg}</div>}

      <div className="card" style={{ padding: 14, marginBottom: 14 }}>
        <h3 style={{ marginTop: 0, color: '#0f766e' }}>Commande & réception</h3>
        <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
          <div><label className="form-label">Business Unit</label>
            <select className="form-control" disabled={ro} value={rec.business_unit_id || ''} onChange={e => set({ business_unit_id: e.target.value })}>
              <option value="">—</option>{bus.map(b => <option key={b.id} value={b.id}>{b.nom}</option>)}
            </select></div>
          <div><label className="form-label">Fournisseur</label>
            <SearchableSelect value={rec.supplier_id || ''} disabled={ro} onChange={sid => set({ supplier_id: sid || '' })}
              options={suppliers} getLabel={o => o.nom} getSearch={o => o.nom} placeholder="Choisir…" /></div>
          <div><label className="form-label">N° de commande</label>
            <input className="form-control" disabled={ro} value={rec.numero_commande || ''} onChange={e => set({ numero_commande: e.target.value })} /></div>
          <div><label className="form-label">Date de commande</label>
            <input type="date" className="form-control" disabled={ro} value={d10(rec.date_commande)} onChange={e => set({ date_commande: e.target.value })} /></div>
          <div><label className="form-label">Date de réception</label>
            <input type="date" className="form-control" disabled={ro} value={d10(rec.date_reception)} onChange={e => set({ date_reception: e.target.value })} /></div>
          <div><label className="form-label">Statut</label>
            <select className="form-control" disabled={ro} value={rec.statut} onChange={e => set({ statut: e.target.value })}>
              {REC_STATUTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select></div>
          <div><label className="form-label">Documents reçus</label>
            <input className="form-control" disabled={ro} value={rec.documents_recus || ''} onChange={e => set({ documents_recus: e.target.value })} /></div>
          <div style={{ gridColumn: '1 / -1' }}><label className="form-label">État à réception / observations</label>
            <input className="form-control" disabled={ro} value={rec.etat_reception || ''} onChange={e => set({ etat_reception: e.target.value })} /></div>
        </div>
        {canEdit && (
          <div className="form-inline" style={{ gap: 8, marginTop: 10 }}>
            <button className="btn btn-primary btn-sm" onClick={saveHeader}>Enregistrer la réception</button>
            <button className="btn btn-danger btn-sm" onClick={del}>Supprimer</button>
          </div>
        )}
      </div>

      <div className="form-inline" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <h3 style={{ margin: 0, color: '#0f766e' }}>Fiches de contrôle par lot</h3>
        <div className="form-inline" style={{ gap: 8 }}>
          <button className="btn btn-secondary btn-sm" onClick={downloadRapport} title="Rapport global de la réception (tous les lots)">📄 Rapport (PDF)</button>
          {canEdit && <button className="btn btn-secondary btn-sm" onClick={addLot}>+ Ajouter un lot</button>}
        </div>
      </div>
      {!rec.lots.length && <p className="muted">Aucun lot. Ajoutez une fiche de contrôle par lot livré.</p>}
      {rec.lots.map(lot => (
        <LotCard key={lot.id} lot={lot} supplierId={rec.supplier_id} articles={articles} canEdit={canEdit}
          onSaved={load} onDeleted={load} />
      ))}
    </div>
  );
}
