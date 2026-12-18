import { useEffect, useState } from 'react';
import { useParams, useNavigate, Navigate, Link } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import SearchableSelect from '../../components/SearchableSelect.jsx';
import QhseSubnav from './QhseSubnav';
import MpemDossierAnalyses from './MpemDossierAnalyses';
import { STATUTS, MOTIFS, DECISIONS, StatutBadge } from './mpemConstants';

const d10 = (v) => (v ? String(v).slice(0, 10) : '');

// Définis au niveau module (et non dans le rendu) pour ne pas remonter les champs à chaque frappe.
const Section = ({ title, children }) => (
  <div className="card" style={{ padding: 14, marginBottom: 14 }}>
    <h3 style={{ marginTop: 0, color: '#0f766e' }}>{title}</h3>
    <div className="form-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>{children}</div>
  </div>
);
const F = ({ label, children, full }) => (
  <div style={full ? { gridColumn: '1 / -1' } : undefined}><label className="form-label">{label}</label>{children}</div>
);

export default function QhseMpemQualifDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const canEdit = hasSubModuleLevel(user, 'qhse.mpem_qualif', 'edition');
  const [form, setForm] = useState(null);
  const [bus, setBus] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [articles, setArticles] = useState([]);
  const [criticite, setCriticite] = useState([]);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    client.get('/business-units').then(r => setBus(r.data)).catch(() => {});
    client.get('/suppliers').then(r => setSuppliers(r.data)).catch(() => {});
    client.get('/qhse/mpem/articles').then(r => setArticles(r.data)).catch(() => {});
    client.get('/qhse/mpem/criticite').then(r => setCriticite(r.data)).catch(() => {});
  }, []);

  const normDates = (d) => ({
    ...d, date_demande: d10(d.date_demande), date_reception: d10(d.date_reception),
    date_production: d10(d.date_production), date_expiration: d10(d.date_expiration),
  });
  const loadDossier = () => client.get(`/qhse/mpem/dossiers/${id}`).then(r => {
    setForm(normDates(r.data));
  }).catch(() => setErr('Dossier introuvable.'));
  useEffect(() => { loadDossier(); }, [id]);

  const set = (patch) => setForm(f => ({ ...f, ...patch }));

  const save = async () => {
    setErr(''); setMsg('');
    try {
      const r = await client.put(`/qhse/mpem/dossiers/${id}`, form);
      setForm(normDates(r.data));
      setMsg('Dossier enregistré.');
    } catch (e) { setErr(e.response?.data?.error || 'Enregistrement impossible.'); }
  };

  const exportFiche = async () => {
    try {
      const r = await client.get(`/qhse/mpem/dossiers/${id}/fiche.pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url; a.download = `fiche-qualification-${form.numero || id}.pdf`; a.click();
      URL.revokeObjectURL(url);
    } catch { setErr('Génération de la fiche PDF impossible.'); }
  };

  const exportRapportLabo = async () => {
    setErr('');
    try {
      const r = await client.get(`/qhse/mpem/dossiers/${id}/rapport-labo.pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url; a.download = `rapport-test-labo-${form.numero || id}.pdf`; a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      // Le corps d'erreur est un blob JSON (responseType blob) → on le lit pour afficher le message.
      let txt = 'Génération du rapport de test labo impossible.';
      try { txt = JSON.parse(await e.response?.data?.text?.())?.error || txt; } catch { /* message par défaut */ }
      setErr(txt);
    }
  };

  const exportRapportIndustriel = async () => {
    setErr('');
    try {
      const r = await client.get(`/qhse/mpem/dossiers/${id}/rapport-industriel.pdf`, { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url; a.download = `rapport-test-industriel-${form.numero || id}.pdf`; a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      let txt = 'Génération du rapport de test industriel impossible.';
      try { txt = JSON.parse(await e.response?.data?.text?.())?.error || txt; } catch { /* message par défaut */ }
      setErr(txt);
    }
  };

  const remove = async () => {
    if (!window.confirm('Supprimer ce dossier de qualification ?')) return;
    try { await client.delete(`/qhse/mpem/dossiers/${id}`); nav('/qhse/mpem/qualif'); }
    catch (e) { setErr(e.response?.data?.error || 'Suppression impossible.'); }
  };

  if (!hasSubModuleLevel(user, 'qhse.mpem_qualif')) return <Navigate to="/" replace />;
  if (!form) return <div><QhseSubnav /><p className="muted" style={{ padding: 16 }}>{err || 'Chargement…'}</p></div>;

  const ro = !canEdit;

  return (
    <div>
      <QhseSubnav />
      <div className="form-inline" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <h1 className="page-title" style={{ margin: 0 }}>
          <Link to="/qhse/mpem/qualif" className="muted" style={{ textDecoration: 'none' }}>Qualification</Link>
          {' / '}{form.numero || `#${id}`}
        </h1>
        <StatutBadge statut={form.statut} />
      </div>

      {err && <div className="alert alert-error" style={{ marginBottom: 12 }}>{err}</div>}
      {msg && <div className="alert alert-success" style={{ marginBottom: 12 }}>{msg}</div>}

      <Section title="Demande">
        <F label="Business Unit">
          <select className="form-control" disabled={ro} value={form.business_unit_id || ''}
            onChange={e => set({ business_unit_id: e.target.value })}>
            <option value="">—</option>{bus.map(b => <option key={b.id} value={b.id}>{b.nom}</option>)}
          </select></F>
        <F label="Fournisseur">
          <SearchableSelect value={form.supplier_id || ''} disabled={ro}
            onChange={id2 => set({ supplier_id: id2 || '' })} options={suppliers}
            getLabel={o => o.nom} getSearch={o => o.nom} placeholder="Choisir…" /></F>
        <F label="Fabricant réel"><input className="form-control" disabled={ro} value={form.fabricant_reel || ''}
          onChange={e => set({ fabricant_reel: e.target.value })} /></F>
        <F label="Pays d'origine"><input className="form-control" disabled={ro} value={form.pays_origine || ''}
          onChange={e => set({ pays_origine: e.target.value })} /></F>
        <F label="Catégorie">
          <select className="form-control" disabled={ro} value={form.categorie}
            onChange={e => set({ categorie: e.target.value })}>
            <option value="MP">Matière première</option><option value="EM">Emballage</option>
          </select></F>
        <F label="Référence existante (si qualifiée)">
          <SearchableSelect value={form.article_id || ''} disabled={ro}
            onChange={id2 => set({ article_id: id2 || '' })} options={articles}
            getLabel={o => `${o.categorie} — ${o.designation}`} getSearch={o => `${o.designation} ${o.code || ''}`}
            placeholder="— aucune —" /></F>
        <F label="Désignation / référence proposée"><input className="form-control" disabled={ro} value={form.designation || ''}
          onChange={e => set({ designation: e.target.value })} /></F>
        <F label="Code article"><input className="form-control" disabled={ro} value={form.code_article || ''}
          onChange={e => set({ code_article: e.target.value })} /></F>
        <F label="Motif">
          <select className="form-control" disabled={ro} value={form.motif || ''} onChange={e => set({ motif: e.target.value })}>
            <option value="">—</option>{MOTIFS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></F>
        <F label="Date de demande"><input type="date" className="form-control" disabled={ro} value={form.date_demande || ''}
          onChange={e => set({ date_demande: e.target.value })} /></F>
        <F label="Criticité">
          <select className="form-control" disabled={ro} value={form.criticite_id || ''} onChange={e => set({ criticite_id: e.target.value })}>
            <option value="">—</option>{criticite.map(c => <option key={c.id} value={c.id}>{c.libelle}</option>)}
          </select></F>
        <F label="Observations" full><textarea className="form-control" rows={2} disabled={ro} value={form.observations || ''}
          onChange={e => set({ observations: e.target.value })} /></F>
      </Section>

      <Section title="Réception de l'échantillon">
        <F label="Date de réception"><input type="date" className="form-control" disabled={ro} value={form.date_reception || ''}
          onChange={e => set({ date_reception: e.target.value })} /></F>
        <F label="Reçu par"><input className="form-control" disabled={ro} value={form.recu_par || ''}
          onChange={e => set({ recu_par: e.target.value })} /></F>
        <F label="Quantité reçue"><input type="number" step="any" className="form-control" disabled={ro} value={form.quantite_recue ?? ''}
          onChange={e => set({ quantite_recue: e.target.value })} /></F>
        <F label="Unité"><input className="form-control" disabled={ro} value={form.unite_echantillon || ''}
          onChange={e => set({ unite_echantillon: e.target.value })} /></F>
        <F label="N° lot échantillon"><input className="form-control" disabled={ro} value={form.numero_lot_echantillon || ''}
          onChange={e => set({ numero_lot_echantillon: e.target.value })} /></F>
        <F label="Code interne échantillon"><input className="form-control" disabled={ro} value={form.code_echantillon || ''}
          onChange={e => set({ code_echantillon: e.target.value })} /></F>
        <F label="Référence du produit"><input className="form-control" disabled={ro} value={form.reference_produit || ''}
          onChange={e => set({ reference_produit: e.target.value })} /></F>
        <F label="Date de production"><input type="date" className="form-control" disabled={ro} value={form.date_production || ''}
          onChange={e => set({ date_production: e.target.value })} /></F>
        <F label="Date d'expiration"><input type="date" className="form-control" disabled={ro} value={form.date_expiration || ''}
          onChange={e => set({ date_expiration: e.target.value })} /></F>
        <F label="Type d'échantillon">
          <select className="form-control" disabled={ro} value={form.type_echantillon || ''} onChange={e => set({ type_echantillon: e.target.value })}>
            <option value="">—</option>
            <option value="petite">Petite quantité (test labo)</option>
            <option value="grande">Grande quantité (test industriel)</option>
          </select></F>
        <F label="État à réception" full><input className="form-control" disabled={ro} value={form.etat_echantillon || ''}
          onChange={e => set({ etat_echantillon: e.target.value })} placeholder="intégrité, propreté, emballage, identification…" /></F>
      </Section>

      <MpemDossierAnalyses dossierId={id} articleId={form.article_id} canEdit={canEdit} onDossierChange={loadDossier} />

      <Section title="Conclusion (test laboratoire)">
        <F label="Conclusion">
          <select className="form-control" disabled={ro} value={form.conclusion || ''} onChange={e => set({ conclusion: e.target.value })}>
            <option value="">—</option><option value="conforme">Conforme</option><option value="non_conforme">Non conforme</option>
          </select></F>
        <F label="Commentaire" full><textarea className="form-control" rows={2} disabled={ro} value={form.conclusion_commentaire || ''}
          onChange={e => set({ conclusion_commentaire: e.target.value })}
          placeholder="Commentaire du test labo (ex. poursuite avec un échantillon industriel)…" /></F>
      </Section>

      {(form.conclusion === 'conforme' || form.type_echantillon === 'grande' || form.essai_requis != null) && (
        <Section title="Test industriel — phase 2 (échantillon grande quantité)">
          <F label="Essai requis">
            <select className="form-control" disabled={ro} value={form.essai_requis === true ? '1' : form.essai_requis === false ? '0' : ''}
              onChange={e => set({ essai_requis: e.target.value === '' ? '' : e.target.value === '1' })}>
              <option value="">—</option><option value="1">Oui</option><option value="0">Non</option>
            </select></F>
          <F label="Statut de l'essai">
            <select className="form-control" disabled={ro} value={form.essai_statut || ''} onChange={e => set({ essai_statut: e.target.value })}>
              <option value="">—</option><option value="demande">Demandé</option>
              <option value="planifie">Planifié</option><option value="realise">Réalisé</option>
            </select></F>
          <F label="Conclusion de l'essai">
            <select className="form-control" disabled={ro} value={form.essai_conclusion || ''} onChange={e => set({ essai_conclusion: e.target.value })}>
              <option value="">—</option><option value="favorable">Favorable</option>
              <option value="defavorable">Défavorable</option><option value="a_reprendre">À reprendre</option>
            </select></F>
          <F label="Note d'essai" full><textarea className="form-control" rows={2} disabled={ro} value={form.essai_note || ''}
            onChange={e => set({ essai_note: e.target.value })}
            placeholder="Observations de l'essai industriel (production sur l'échantillon grande quantité)…" /></F>
        </Section>
      )}

      <Section title="Décision & statut">
        <F label="Décision finale">
          <select className="form-control" disabled={ro} value={form.decision_finale || ''} onChange={e => set({ decision_finale: e.target.value })}>
            <option value="">—</option>{DECISIONS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></F>
        <F label="Statut du dossier">
          <select className="form-control" disabled={ro} value={form.statut} onChange={e => set({ statut: e.target.value })}>
            {STATUTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></F>
        <F label="Note de décision" full><textarea className="form-control" rows={2} disabled={ro} value={form.decision_note || ''}
          onChange={e => set({ decision_note: e.target.value })} /></F>
      </Section>

      <div className="form-inline" style={{ gap: 8 }}>
        {canEdit && <button className="btn btn-primary" onClick={save}>Enregistrer</button>}
        <button className="btn btn-secondary" onClick={exportFiche}>Télécharger la fiche (PDF)</button>
        {form.conclusion === 'conforme' && (
          <button className="btn btn-secondary" onClick={exportRapportLabo}>Rapport Test labo (préalable)</button>
        )}
        {form.essai_statut === 'realise' && (
          <button className="btn btn-secondary" onClick={exportRapportIndustriel}>Rapport Test industriel (global)</button>
        )}
        {canEdit && <button className="btn btn-danger" onClick={remove}>Supprimer</button>}
      </div>
    </div>
  );
}
