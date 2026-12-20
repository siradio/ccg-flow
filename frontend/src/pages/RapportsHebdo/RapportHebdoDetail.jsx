import { useEffect, useState, useCallback, Fragment } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel, isSuperAdmin, canWriteBusinessUnit } from '../../auth/AuthContext';

// En-têtes des colonnes journalières (lun 07/12 … sam 12/12, + dim si la BU travaille le dimanche).
const JOURS_ABBR = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
function dayHeaders(semaineDu, inclutDimanche) {
  const nb = inclutDimanche ? 7 : 6;
  const base = semaineDu ? new Date(String(semaineDu).slice(0, 10) + 'T00:00:00Z') : null;
  return Array.from({ length: nb }, (_, i) => {
    let label = JOURS_ABBR[i];
    if (base) {
      const d = new Date(base); d.setUTCDate(d.getUTCDate() + i);
      label = `${JOURS_ABBR[i]} ${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    }
    return { key: `j${i}`, label };
  });
}

// Écran de saisie d'un rapport hebdomadaire — rendu générique piloté par les sections du gabarit
// renvoyées par l'API (champs saisis « jaunes » vs calculés « blancs » du classeur Excel).
const SAISIE = 'rapports_hebdo.saisie';
const SYNTHESE = 'rapports_hebdo.synthese';

const d10 = (v) => (v ? String(v).slice(0, 10).split('-').reverse().join('/') : '—');
const fmt = (v) => (v === null || v === undefined || v === '' ? '—' : (typeof v === 'number' ? v.toLocaleString('fr-FR', { maximumFractionDigits: 2 }) : v));

// Colonnes éditables d'une section (saisies) vs calculées (lecture seule).
const isCalc = (col) => col.kind === 'calc';
const isEditable = (col) => col.kind === 'input' || col.kind === 'const' || col.kind === 'label';
// Une colonne est-elle numérique (pour l'alignement et la coercition) ?
const TEXT_KEYS = new Set(['commentaire', 'matiere', 'article', 'categorie', 'unite', 'reference', 'produit', 'locataire', 'statut', 'lot', 'fin_bail', 'indicateur', 'mode_calcul', 'cible', 'sujet', 'impact', 'action', 'responsable', 'echeance', 'decision_dg', 'commande', 'fournisseur', 'date_arrivee', 'alerte']);
const isNumericCol = (col) => !TEXT_KEYS.has(col.key);

const STATUTS = {
  brouillon: { label: 'Brouillon', bg: 'rgba(107,114,128,0.15)', fg: '#6b7280' },
  soumis:    { label: 'Soumis',    bg: 'rgba(37,99,235,0.15)',   fg: '#2563eb' },
  valide:    { label: 'Validé',    bg: 'rgba(22,163,74,0.15)',   fg: '#16a34a' },
};

export default function RapportHebdoDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirmDlg, setConfirmDlg] = useState(null); // { text, onOk } — modale de confirmation in-app
  const askConfirm = (text, onOk) => setConfirmDlg({ text, onOk });
  const [products, setProducts] = useState([]);       // référentiel produit de la BU (sélecteur)
  const [picker, setPicker] = useState(null);         // { line, section } — modale de choix produit

  const load = useCallback(() => {
    setLoading(true);
    client.get(`/weekly-reports/${id}`)
      .then((r) => setReport(r.data))
      .catch((e) => setMsg({ type: 'error', text: e.response?.data?.error || 'Chargement impossible.' }))
      .finally(() => setLoading(false));
  }, [id]);
  useEffect(load, [load]);
  // Produits du référentiel de la BU (pour remplacer une référence par un produit du référentiel).
  useEffect(() => {
    if (!id) return;
    client.get(`/weekly-reports/${id}/products`).then((r) => setProducts(r.data || [])).catch(() => {});
  }, [id]);

  if (loading) return <p style={{ padding: 16, color: 'var(--color-text-muted,#6b7280)' }}>Chargement…</p>;
  if (!report) return <p style={{ padding: 16 }}>{msg?.text || 'Rapport introuvable.'}</p>;

  const canEditBase = (isSuperAdmin(user) || hasSubModuleLevel(user, SAISIE, 'edition')) && canWriteBusinessUnit(user, report.business_unit_id);
  const editable = canEditBase && report.statut !== 'valide';
  const canValidate = isSuperAdmin(user) || hasSubModuleLevel(user, SYNTHESE, 'edition');

  const act = (path, method = 'post', body) => {
    setBusy(true);
    const req = method === 'delete' ? client.delete(path) : client[method](path, body);
    req.then((r) => { if (r.data?.id) setReport(r.data); else navigate('/rapports-hebdo'); setMsg(null); })
      .catch((e) => setMsg({ type: 'error', text: e.response?.data?.error || 'Action impossible.' }))
      .finally(() => setBusy(false));
  };

  const prefill = () => askConfirm(
    'Pré-remplir les sections Production et Stock depuis les données de la semaine ? Les colonnes issues des données seront mises à jour ; vos autres saisies sont conservées.',
    () => runPrefill());
  const runPrefill = () => {
    setBusy(true);
    client.post(`/weekly-reports/${id}/prefill`)
      .then((r) => {
        setReport(r.data.report);
        const parts = Object.entries(r.data.summary || {}).map(([k, v]) => `${k} : ${v} ligne(s)`);
        setMsg({ type: 'success', text: parts.length ? `Pré-rempli — ${parts.join(' · ')}.` : 'Aucune donnée à pré-remplir sur cette semaine.' });
      })
      .catch((e) => setMsg({ type: 'error', text: e.response?.data?.error || 'Pré-remplissage impossible.' }))
      .finally(() => setBusy(false));
  };

  const seedRefs = () => {
    setBusy(true);
    client.post(`/weekly-reports/${id}/seed-references`)
      .then((r) => {
        setReport(r.data.report);
        const added = Object.values(r.data.summary || {}).reduce((a, v) => a + (Number(v) || 0), 0);
        setMsg({ type: 'success', text: added ? `Lignes de référence chargées (${added}).` : 'Les lignes de référence sont déjà présentes (ou aucun modèle pour cette BU).' });
      })
      .catch((e) => setMsg({ type: 'error', text: e.response?.data?.error || 'Chargement des références impossible.' }))
      .finally(() => setBusy(false));
  };

  const reconcile = () => {
    setBusy(true);
    client.post(`/weekly-reports/${id}/reconcile-references`)
      .then((r) => {
        setReport(r.data.report);
        const t = r.data.tally || {};
        setMsg({ type: 'success', text: `Référentiel vérifié — ${t.lie || 0} lié(s), ${t.approx || 0} à confirmer, ${t.manquant || 0} à créer.` });
      })
      .catch((e) => setMsg({ type: 'error', text: e.response?.data?.error || 'Vérification du référentiel impossible.' }))
      .finally(() => setBusy(false));
  };

  const openPdf = () => {
    setBusy(true);
    client.get(`/weekly-reports/${id}/rapport.pdf`, { responseType: 'blob' })
      .then((r) => { const url = URL.createObjectURL(r.data); window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60000); })
      .catch(() => setMsg({ type: 'error', text: 'Génération du PDF impossible.' }))
      .finally(() => setBusy(false));
  };

  // Remplace la référence d'une ligne par un produit du référentiel (+ mémorisation optionnelle).
  const linkProduct = (lineId, productId, remember) =>
    act(`/weekly-reports/${id}/rows/${lineId}/link-product`, 'post', { product_id: productId, remember });

  const saveFixed = (section_key, line_key, data) => act(`/weekly-reports/${id}/lines/fixed`, 'put', { section_key, line_key, data });
  const saveRow = (lineId, data, libelle) => act(`/weekly-reports/${id}/rows/${lineId}`, 'put', { data, libelle });
  const addRow = (section_key) => act(`/weekly-reports/${id}/rows`, 'post', { section_key, data: {} });
  const delRow = (lineId) => act(`/weekly-reports/${id}/rows/${lineId}`, 'delete');

  const st = STATUTS[report.statut] || STATUTS.brouillon;
  const dayCols = dayHeaders(report.semaine_du, report.inclut_dimanche);

  return (
    <div style={{ padding: '8px 4px', maxWidth: 1200 }}>
      <button type="button" onClick={() => navigate('/rapports-hebdo')} style={{ ...btnGhost, marginBottom: 12 }}>← Retour</button>

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22 }}>{report.bu_nom} <span style={{ color: 'var(--color-text-muted,#6b7280)', fontWeight: 400 }}>· {report.gabarit_def?.label}</span></h1>
          <p style={{ margin: '4px 0 0', color: 'var(--color-text-muted,#6b7280)', fontSize: 14 }}>
            Semaine du {d10(report.semaine_du)} au {d10(report.semaine_au)} · {report.jours_travailles} jours travaillés
          </p>
        </div>
        <span style={{ background: st.bg, color: st.fg, fontWeight: 600, fontSize: 13, padding: '5px 14px', borderRadius: 20 }}>{st.label}</span>
      </div>

      {msg && <div style={{ margin: '12px 0', padding: '10px 14px', borderRadius: 8, background: msg.type === 'error' ? 'rgba(220,38,38,0.1)' : 'rgba(22,163,74,0.1)', color: msg.type === 'error' ? '#dc2626' : '#16a34a' }}>{msg.text}</div>}

      {/* Barre d'actions */}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '14px 0 20px' }}>
        {editable && <button type="button" disabled={busy} onClick={seedRefs} style={{ ...btnGhost, borderColor: '#1d4ed8', color: '#1d4ed8' }} title="Produits, matières, articles, lots… comme dans le classeur">⊕ Charger les références</button>}
        {editable && report.gabarit !== 'immobilier' && <button type="button" disabled={busy} onClick={prefill} style={{ ...btnGhost, borderColor: 'var(--color-primary,#4f46e5)', color: 'var(--color-primary,#4f46e5)' }} title="Production & Stock de la semaine">⟳ Pré-remplir depuis les données</button>}
        {editable && <button type="button" disabled={busy} onClick={reconcile} style={{ ...btnGhost, borderColor: '#b45309', color: '#b45309' }} title="Confronter les références au référentiel produit (lié / à confirmer / à créer)">🔎 Vérifier le référentiel</button>}
        {editable && report.statut === 'brouillon' && <button type="button" disabled={busy} onClick={() => act(`/weekly-reports/${id}/submit`)} style={btnPrimary}>Soumettre</button>}
        {editable && report.statut === 'soumis' && <button type="button" disabled={busy} onClick={() => act(`/weekly-reports/${id}/reopen`)} style={btnGhost}>Rouvrir (brouillon)</button>}
        {canValidate && report.statut === 'soumis' && <button type="button" disabled={busy} onClick={() => act(`/weekly-reports/${id}/validate`)} style={{ ...btnPrimary, background: '#16a34a' }}>Valider</button>}
        <button type="button" disabled={busy} onClick={openPdf} style={btnGhost}>⭳ PDF</button>
        {editable && report.statut === 'brouillon' && (isSuperAdmin(user) || hasSubModuleLevel(user, SAISIE, 'edition')) &&
          <button type="button" disabled={busy} onClick={() => askConfirm('Supprimer ce brouillon ?', () => act(`/weekly-reports/${id}`, 'delete'))} style={{ ...btnGhost, color: '#dc2626', marginLeft: 'auto' }}>Supprimer</button>}
      </div>

      {confirmDlg && (
        <div onClick={() => setConfirmDlg(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(15,27,51,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
          <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" style={{ background: 'var(--color-surface,#fff)', color: 'var(--color-text,#111)', borderRadius: 12, maxWidth: 440, width: '100%', boxShadow: '0 12px 40px rgba(0,0,0,0.25)', padding: 22 }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 17 }}>Confirmation</h3>
            <p style={{ margin: '0 0 20px', fontSize: 14, lineHeight: 1.5, color: 'var(--color-text-muted,#4b5563)' }}>{confirmDlg.text}</p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button type="button" onClick={() => setConfirmDlg(null)} style={btnGhost}>Annuler</button>
              <button type="button" autoFocus onClick={() => { const fn = confirmDlg.onOk; setConfirmDlg(null); fn && fn(); }} style={btnPrimary}>Confirmer</button>
            </div>
          </div>
        </div>
      )}

      <RefReconBanner sections={report.sections} />

      {report.sections.map((section) => (
        <Section key={section.key} section={section} editable={editable} dayCols={dayCols}
          onSaveFixed={saveFixed} onSaveRow={saveRow} onAddRow={addRow} onDelRow={delRow}
          onPickProduct={(line) => setPicker({ line, section })} busy={busy} />
      ))}

      {picker && (
        <ProductPicker
          products={products}
          line={picker.line}
          section={picker.section}
          busy={busy}
          onClose={() => setPicker(null)}
          onConfirm={(productId, remember) => { linkProduct(picker.line.id, productId, remember); setPicker(null); }}
        />
      )}
    </div>
  );
}

// Modale : remplacer la référence « fichier » d'une ligne par un produit du référentiel de la BU.
function ProductPicker({ products, line, section, busy, onClose, onConfirm }) {
  const labelCol = (section.columns.find((c) => c.kind === 'label') || {}).key;
  const current = (line.data && (line.data.ref_excel || line.data[labelCol])) || '';
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(line.data?.product_id || null);
  const [remember, setRemember] = useState(true);
  const nq = q.trim().toLowerCase();
  const list = nq
    ? products.filter((p) => `${p.designation} ${p.code || ''}`.toLowerCase().includes(nq))
    : products;
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(15,27,51,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" style={{ background: 'var(--color-surface,#fff)', color: 'var(--color-text,#111)', borderRadius: 12, maxWidth: 560, width: '100%', boxShadow: '0 12px 40px rgba(0,0,0,0.25)', padding: 22, display: 'flex', flexDirection: 'column', maxHeight: '85vh' }}>
        <h3 style={{ margin: '0 0 4px', fontSize: 17 }}>Choisir le produit au référentiel</h3>
        <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--color-text-muted,#4b5563)' }}>
          Référence du fichier : <strong>{current || '—'}</strong>. Sélectionnez le produit correspondant pour remplacer son nom.
        </p>
        <input autoFocus type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un produit (nom ou code)…"
          style={{ width: '100%', padding: '9px 12px', borderRadius: 8, border: '1px solid rgba(128,128,128,0.4)', font: 'inherit', fontSize: 14, marginBottom: 10 }} />
        <div style={{ overflowY: 'auto', border: '1px solid rgba(128,128,128,0.2)', borderRadius: 8, flex: 1, minHeight: 120 }}>
          {list.length === 0 && <p style={{ padding: 14, margin: 0, color: 'var(--color-text-muted,#6b7280)', fontSize: 13 }}>Aucun produit {nq ? 'ne correspond' : 'dans le référentiel de cette BU'}.</p>}
          {list.map((p) => (
            <button key={p.id} type="button" onClick={() => setSel(p.id)}
              style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', borderBottom: '1px solid rgba(128,128,128,0.12)', cursor: 'pointer', padding: '9px 12px', font: 'inherit', fontSize: 13.5,
                background: sel === p.id ? 'rgba(37,99,235,0.14)' : 'transparent', fontWeight: sel === p.id ? 700 : 400 }}>
              {p.designation}{p.code ? <span style={{ color: 'var(--color-text-muted,#6b7280)', fontWeight: 400 }}> · {p.code}</span> : ''}
              {p.unite ? <span style={{ color: 'var(--color-text-muted,#9ca3af)', fontWeight: 400 }}> ({p.unite})</span> : ''}
            </button>
          ))}
        </div>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '12px 0 16px', fontSize: 13.5, cursor: 'pointer' }}>
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Garder ce choix pour les prochaines saisies de cette BU
        </label>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onClose} style={btnGhost}>Annuler</button>
          <button type="button" disabled={!sel || busy} onClick={() => onConfirm(sel, remember)}
            style={{ ...btnPrimary, opacity: (!sel || busy) ? 0.5 : 1 }}>Remplacer</button>
        </div>
      </div>
    </div>
  );
}

function Section({ section, editable, dayCols, onSaveFixed, onSaveRow, onAddRow, onDelRow, onPickProduct, busy }) {
  const isRepeat = section.type === 'repeat';
  const nbDaily = section.columns.some((c) => c.daily) ? dayCols.length : 0;
  return (
    <section style={{ marginBottom: 26, border: '1px solid rgba(128,128,128,0.2)', borderRadius: 12, overflow: 'hidden' }}>
      <header style={{ padding: '12px 16px', background: HEADER_BG }}>
        <h2 style={{ margin: 0, fontSize: 16, color: '#fff' }}>{section.titre}</h2>
        {section.note && <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'rgba(255,255,255,0.8)' }}>{section.note}</p>}
      </header>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
          <thead>
            <tr style={{ textAlign: 'left', color: 'var(--color-text,#0f1b33)', fontSize: 12.5, fontWeight: 700, background: COLHEAD_BG, borderBottom: '2px solid rgba(29,78,216,0.55)' }}>
              {!isRepeat && <th style={thCell}>Indicateur</th>}
              {section.columns.map((c) => (
                <Fragment key={c.key}>
                  {c.daily && dayCols.map((dc) => (
                    <th key={dc.key} style={{ ...thCell, textAlign: 'right', whiteSpace: 'nowrap', background: 'rgba(29,78,216,0.10)' }}>{dc.label}</th>
                  ))}
                  <th style={{ ...thCell, textAlign: isNumericCol(c) ? 'right' : 'left' }}>
                    {c.label}{c.unit ? ` (${c.unit})` : ''}{isCalc(c) ? ' *' : ''}
                  </th>
                </Fragment>
              ))}
              {isRepeat && editable && <th style={thCell}></th>}
            </tr>
          </thead>
          <tbody>
            {section.lines.map((line) => (
              <Row key={line.id} section={section} line={line} isRepeat={isRepeat} editable={editable} dayCols={dayCols}
                onSaveFixed={onSaveFixed} onSaveRow={onSaveRow} onDelRow={onDelRow} onPickProduct={onPickProduct} busy={busy} />
            ))}
            {isRepeat && section.lines.length === 0 && (
              <tr><td colSpan={section.columns.length + nbDaily + 1} style={{ padding: 16, color: 'var(--color-text-muted,#6b7280)', textAlign: 'center' }}>Aucune ligne.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      {isRepeat && editable && (
        <div style={{ padding: 10 }}>
          <button type="button" disabled={busy} onClick={() => onAddRow(section.key)} style={{ ...btnGhost, fontSize: 13 }}>+ Ajouter une ligne</button>
        </div>
      )}
      {section.columns.some(isCalc) && <p style={{ margin: 0, padding: '6px 16px', fontSize: 11.5, color: 'var(--color-text-muted,#6b7280)' }}>* champ calculé automatiquement</p>}
    </section>
  );
}

const refChip = (fg, bg) => ({ display: 'inline-block', marginLeft: 8, fontSize: 10.5, fontWeight: 700, padding: '1px 7px', borderRadius: 999, color: fg, background: bg, whiteSpace: 'nowrap', verticalAlign: 'middle' });
// Indication de lien au référentiel produit (posée par la réconciliation à la création du rapport).
function RefBadge({ d }) {
  if (!d || !d.ref_status) return null;
  if (d.ref_status === 'manquant') {
    const tip = d.ref_suggestion ? `Proche au référentiel : ${d.ref_suggestion}${d.ref_suggestion_code ? ` (${d.ref_suggestion_code})` : ''} — à créer ou vérifier.` : 'Aucun produit correspondant au référentiel — à créer.';
    return <span title={tip} style={refChip('#b91c1c', 'rgba(220,38,38,0.12)')}>⚠ à créer au référentiel</span>;
  }
  if (d.ref_status === 'approx') {
    return <span title={`Référentiel : ${d.ref_ref || ''} — à confirmer (Excel : ${d.ref_excel || ''}).`} style={refChip('#b45309', 'rgba(217,119,6,0.14)')}>≈ réf. à confirmer</span>;
  }
  if (d.ref_status === 'lie') {
    const memo = d.ref_alias ? ' · choix mémorisé' : (d.ref_manual ? ' · choix manuel' : '');
    const tip = `Lié au référentiel${d.ref_code ? ` (${d.ref_code})` : ''}${memo}.`;
    return <span title={tip} style={refChip('#15803d', 'rgba(22,163,74,0.12)')}>✓ réf.{d.ref_alias ? ' ★' : ''}</span>;
  }
  return null;
}

// Bandeau récapitulatif des références non liées au référentiel produit.
function RefReconBanner({ sections }) {
  const manquants = [], approx = [];
  for (const s of (sections || [])) for (const l of (s.lines || [])) {
    const d = l.data || {};
    if (d.ref_status === 'manquant') manquants.push({ sec: s.titre, label: d.ref_excel, sug: d.ref_suggestion });
    else if (d.ref_status === 'approx') approx.push({ sec: s.titre, label: d.ref_excel, ref: d.ref_ref });
  }
  if (!manquants.length && !approx.length) return null;
  return (
    <div style={{ border: '1px solid rgba(217,119,6,0.35)', background: 'rgba(217,119,6,0.07)', borderRadius: 10, padding: '12px 16px', marginBottom: 16, fontSize: 13.5 }}>
      <div style={{ fontWeight: 700, color: '#b45309', marginBottom: manquants.length || approx.length ? 6 : 0 }}>
        Référentiel produit : {manquants.length} à créer · {approx.length} à confirmer
      </div>
      {manquants.length > 0 && (
        <div style={{ marginBottom: approx.length ? 6 : 0 }}>
          <span style={{ color: '#b91c1c', fontWeight: 600 }}>À créer au référentiel :</span>{' '}
          {manquants.map((m, i) => <span key={i}>{i ? ' · ' : ''}{m.label}{m.sug ? <span style={{ color: 'var(--color-text-muted,#6b7280)' }}> (proche : {m.sug})</span> : ''}</span>)}
        </div>
      )}
      {approx.length > 0 && (
        <div>
          <span style={{ color: '#b45309', fontWeight: 600 }}>À confirmer (nom différent) :</span>{' '}
          {approx.map((m, i) => <span key={i}>{i ? ' · ' : ''}{m.label} → {m.ref}</span>)}
        </div>
      )}
    </div>
  );
}

function Row({ section, line, isRepeat, editable, dayCols, onSaveFixed, onSaveRow, onDelRow, onPickProduct, busy }) {
  const [buf, setBuf] = useState(line.data || {});
  useEffect(() => { setBuf(line.data || {}); }, [line.data]);

  const commit = (nextBuf) => {
    if (isRepeat) {
      onSaveRow(line.id, nextBuf);
    } else {
      // Ne persister que les colonnes saisissables (valeur / objectif / commentaire).
      const data = {};
      for (const c of section.columns) if (isEditable(c)) data[c.key] = nextBuf[c.key];
      onSaveFixed(section.key, line.line_key, data);
    }
  };
  const onChange = (key, val) => setBuf((b) => ({ ...b, [key]: val }));
  const onBlur = () => commit(buf);

  return (
    <tr style={{ borderTop: '1px solid rgba(128,128,128,0.15)' }}>
      {!isRepeat && <td style={{ ...tdCell, fontWeight: 500 }}>{line.libelle}</td>}
      {section.columns.map((c) => {
        const calc = isCalc(c);
        const numeric = isNumericCol(c);
        const val = buf[c.key];
        // Colonne journalière : 6 (ou 7) cases de saisie datées, puis le Total (calculé) à droite.
        const dayCells = c.daily ? dayCols.map((dc) => {
          const fk = `${c.key}_${dc.key}`;
          return (
            <td key={fk} style={{ ...tdCell, textAlign: 'right', background: editable ? YELLOW_BG : undefined }}>
              {editable ? (
                <input type="number" value={buf[fk] ?? ''} disabled={busy}
                  onChange={(e) => onChange(fk, e.target.value === '' ? '' : Number(e.target.value))} onBlur={onBlur}
                  style={{ width: 66, padding: '6px 6px', borderRadius: 6, border: '1px solid #e5c200', background: '#fffdf0', color: '#1a1a1a', font: 'inherit', fontSize: 13, textAlign: 'right' }} />
              ) : fmt(buf[fk])}
            </td>
          );
        }) : null;
        // Libellé (référence / article / produit…) : texte complet, non tronqué. Saisissable
        // seulement si vide (ligne ajoutée manuellement) ; les références seedées s'affichent en toutes lettres.
        if (c.kind === 'label') {
          const hasVal = val !== undefined && val !== null && val !== '';
          // Bouton de remplacement par un produit du référentiel (sections réconciliables, en édition).
          const canPick = editable && isRepeat && !!onPickProduct;
          return (
            <td key={c.key} style={{ ...tdCell, minWidth: 170, maxWidth: 300, fontWeight: hasVal ? 500 : undefined, whiteSpace: 'normal', wordBreak: 'break-word' }}>
              {hasVal || !editable ? (<>{val || '—'}<RefBadge d={line.data} /></>) : (
                <input type="text" value={val ?? ''} disabled={busy} placeholder="Libellé…"
                  onChange={(e) => onChange(c.key, e.target.value)} onBlur={onBlur}
                  style={{ width: '100%', minWidth: 150, padding: '6px 8px', borderRadius: 6, border: '1px solid #e5c200', background: '#fffdf0', color: '#1a1a1a', font: 'inherit', fontSize: 13 }} />
              )}
              {canPick && (
                <div style={{ marginTop: 4 }}>
                  <button type="button" disabled={busy} onClick={() => onPickProduct(line)}
                    title="Remplacer par un produit du référentiel"
                    style={{ border: '1px solid rgba(37,99,235,0.4)', background: 'rgba(37,99,235,0.06)', color: '#1d4ed8', cursor: 'pointer', fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 999 }}>
                    🔗 {line.data?.product_id ? 'Changer' : 'Choisir au référentiel'}
                  </button>
                </div>
              )}
            </td>
          );
        }
        if (calc || !editable || !isEditable(c)) {
          // Cellule calculée = « blanc » du classeur (gris clair, lecture seule) ; libellé figé = neutre.
          return (
            <Fragment key={c.key}>
              {dayCells}
              <td style={{ ...tdCell, textAlign: numeric ? 'right' : 'left', background: calc ? CALC_BG : undefined, color: calc ? 'var(--color-text-muted,#6b7280)' : 'inherit', fontVariantNumeric: 'tabular-nums', fontWeight: c.daily ? 700 : undefined }}>{fmt(val)}</td>
            </Fragment>
          );
        }
        // Cellule saisie = « jaune » du classeur.
        return (
          <Fragment key={c.key}>
            {dayCells}
            <td style={{ ...tdCell, textAlign: numeric ? 'right' : 'left', background: YELLOW_BG }}>
              <input
                type={numeric ? 'number' : 'text'}
                value={val ?? ''}
                onChange={(e) => onChange(c.key, numeric ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)}
                onBlur={onBlur}
                disabled={busy}
                style={{ width: numeric ? 110 : '100%', minWidth: numeric ? 90 : 120, padding: '6px 8px', borderRadius: 6, border: '1px solid #e5c200', background: '#fffdf0', color: '#1a1a1a', font: 'inherit', fontSize: 13, textAlign: numeric ? 'right' : 'left' }}
              />
            </td>
          </Fragment>
        );
      })}
      {isRepeat && editable && (
        <td style={{ ...tdCell, textAlign: 'right' }}>
          <button type="button" disabled={busy} onClick={() => onDelRow(line.id)} title="Supprimer" style={{ border: 'none', background: 'transparent', color: '#dc2626', cursor: 'pointer', fontSize: 16 }}>×</button>
        </td>
      )}
    </tr>
  );
}

// Couleurs reprises du classeur Excel : bandeau d'en-tête bleu, cases saisies jaunes, calculées grises.
const HEADER_BG = '#1d4ed8';
const COLHEAD_BG = 'rgba(29,78,216,0.18)';
const YELLOW_BG = '#fef9c3';
const CALC_BG = 'rgba(128,128,128,0.06)';
const thCell = { padding: '9px 10px' };
const tdCell = { padding: '7px 10px' };
const btnGhost = { border: '1px solid rgba(128,128,128,0.35)', background: 'transparent', color: 'inherit', cursor: 'pointer', fontWeight: 600, padding: '9px 16px', borderRadius: 9, font: 'inherit' };
const btnPrimary = { border: 'none', background: 'var(--color-primary,#4f46e5)', color: '#fff', cursor: 'pointer', fontWeight: 600, padding: '9px 18px', borderRadius: 9, font: 'inherit' };
