import { Fragment, useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import client from '../../api/client';
import { useAuth, hasRoleOnEntity, isSuperAdmin } from '../../auth/AuthContext';
import WorkflowTimeline from '../../components/WorkflowTimeline';
import { StatusBadge, PriorityBadge, PRIORITY_ORDER } from './statusLabels.jsx';
import { SUPPLIER_FIELDS } from '../Referentials/ReferentialsIndex.jsx';
import { FieldInput, emptyForm } from '../Referentials/ReferentialPage.jsx';
import { useI18n } from '../../i18n/I18nContext';
import { useConfirm } from '../../components/ConfirmProvider.jsx';
import { CURRENCIES } from '../../config/currencies';
import { useAchatFormat } from './useAchatFormat';

// Les téléchargements passent par l'API JWT : un <a href> direct n'enverrait pas le header
// d'autorisation, d'où un fetch authentifié suivi de l'ouverture d'une blob URL.
async function openAuthenticatedFile(path) {
  const res = await client.get(path, { responseType: 'blob' });
  const url = URL.createObjectURL(res.data);
  window.open(url, '_blank');
}

// Quantité : entier affiché en entier (pas de « 1.00000000 » issu du NUMERIC en base), décimales
// seulement si la valeur en a réellement. N'a rien à voir avec les décimales des MONTANTS (useAchatFormat).
const fmtQty = n => (n == null || n === '' ? '' : Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 4 }));

export default function DetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { t, lang } = useI18n();
  const confirm = useConfirm();
  const { money } = useAchatFormat();
  const [pr, setPr] = useState(null);
  const [reopenReason, setReopenReason] = useState('');
  const [steps, setSteps] = useState([]);
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [entities, setEntities] = useState([]);
  const [businessUnits, setBusinessUnits] = useState([]);
  const [minSuppliers, setMinSuppliers] = useState(2);
  // Édition de l'en-tête (objet/justification/BU) par l'auteur tant que la demande est en brouillon.
  const [editHeader, setEditHeader] = useState(false);
  const [hdr, setHdr] = useState({ objet: '', justification: '', businessUnitId: '' });
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [toast, setToast] = useState(null);

  const reload = useCallback(() => {
    return client.get(`/purchase-requests/${id}`).then(res => setPr(res.data));
  }, [id]);

  // Recharge la demande ET rafraîchit l'historique (clé `version`) — utilisé par les sections qui
  // gèrent elles-mêmes leur retour visuel (ex. ValidationSection).
  const refresh = useCallback(async () => {
    await reload();
    setVersion(v => v + 1);
  }, [reload]);

  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    client.get('/settings').then(res => setMinSuppliers(Number(res.data.min_suppliers_devis) || 1));
    client.get('/entities').then(res => setEntities(res.data));
    client.get('/business-units').then(res => setBusinessUnits(res.data)).catch(() => setBusinessUnits([]));
  }, []);
  useEffect(() => {
    if (!pr) return;
    client.get('/products', { params: { entity_id: pr.entity_id } }).then(res => setProducts(res.data));
    client.get('/suppliers', { params: { entity_id: pr.entity_id } }).then(res => setSuppliers(res.data));
  }, [pr?.entity_id]);
  // Le circuit affiché est celui réellement suivi par CETTE demande (workflow_template_id), pas
  // forcément le circuit actif aujourd'hui — une demande en cours doit continuer à afficher son
  // propre circuit même après qu'une étape a été supprimée et versionnée pour les nouvelles (§3.2).
  useEffect(() => {
    if (!pr) return;
    client.get(`/workflows/by-id/${pr.workflow_template_id}`).then(res => setSteps(res.data.steps));
  }, [pr?.workflow_template_id]);

  // Confirmation visible immédiatement, peu importe où sur la page l'action a été déclenchée — le
  // statut change dans l'en-tête tout en haut, ce qui n'est pas visible sans remonter la page si on
  // vient de cliquer un bouton de validation plus bas (ex. ValidationSection, QuotesSection).
  function showToast(message) {
    setToast(message);
    setTimeout(() => setToast(cur => (cur === message ? null : cur)), 3500);
  }

  // Retourne true/false selon le résultat — les appelants qui enchaînent une remise à zéro de
  // formulaire après l'appel (ex. QuotesSection, LinesSection) doivent le faire seulement si ok,
  // sinon un échec (ex. "montant requis") effacerait silencieusement ce que l'utilisateur a saisi.
  async function guarded(action, successMessage) {
    setError('');
    try {
      await action();
      await reload();
      setVersion(v => v + 1);
      if (successMessage) showToast(successMessage);
      return true;
    } catch (err) {
      setError(err.response?.data?.error || t('prd.genericError'));
      return false;
    }
  }

  // Le service achat peut créer un fournisseur à la volée pendant le traitement de la demande
  // (voir QuoteRequestSection) — ajouté directement à la liste locale, pas de rechargement complet.
  async function addSupplier(fields) {
    const res = await client.post(`/purchase-requests/${pr.id}/quick-supplier`, fields);
    setSuppliers(s => [...s, res.data]);
    return res.data;
  }

  if (!pr) return <p>{t('prd.loading')}</p>;

  // Le service achat peut ajuster la devise du bon de commande (reprise du devis, modifiable) tant que
  // le BC n'est pas généré (statuts devis_selectionne / en_validation).
  const canEditDevise = hasRoleOnEntity(user, 'service_achat', pr.entity_id) && ['devis_selectionne', 'en_validation'].includes(pr.status);
  const isRequester = pr.requester_user_id === user.id;
  // Édition des lignes : réservée au demandeur (auteur) tant que la demande est en brouillon.
  // Pour revenir sur un devis déjà retenu, le service achat utilise « Rouvrir la consultation ».
  const canEditLines = pr.status === 'brouillon' && isRequester;
  const canEditHeader = pr.status === 'brouillon' && isRequester;
  const isSoguipal = pr.entity_code === 'SOGUIPAL';
  // Reclassement de priorité : achats / contrôle de gestion de l'entité (ou super_admin), tant que
  // la demande n'est pas clôturée (miroir du backend).
  const canReclassPriorite = (isSuperAdmin(user)
    || hasRoleOnEntity(user, 'service_achat', pr.entity_id)
    || hasRoleOnEntity(user, 'controle_gestion', pr.entity_id))
    && !['bon_commande_genere', 'rejetee', 'annulee'].includes(pr.status);
  const besoinStr = pr.date_besoin ? String(pr.date_besoin).slice(0, 10).split('-').reverse().join('/') : null;
  const prioAdjusted = pr.priorite_ajustee_par && pr.priorite_demandee && pr.priorite_demandee !== pr.priorite;

  function openHeaderEdit() {
    setHdr({
      objet: pr.objet || '', justification: pr.justification || '', businessUnitId: pr.business_unit_id || '',
      priorite: pr.priorite || 'normale', dateBesoin: pr.date_besoin ? String(pr.date_besoin).slice(0, 10) : '',
    });
    setEditHeader(true);
  }
  async function saveHeader() {
    if (!hdr.objet.trim()) return;
    const payload = { objet: hdr.objet.trim(), justification: hdr.justification, priorite: hdr.priorite, dateBesoin: hdr.dateBesoin || null };
    if (isSoguipal) payload.businessUnitId = hdr.businessUnitId ? Number(hdr.businessUnitId) : null;
    const ok = await guarded(() => client.put(`/purchase-requests/${pr.id}`, payload), t('prd.headerUpdated'));
    if (ok) setEditHeader(false);
  }

  return (
    <div>
      {toast && (
        <div className="alert alert-success" style={{ position: 'fixed', top: 16, right: 16, zIndex: 1000, boxShadow: '0 4px 16px rgba(0,0,0,0.15)' }}>
          {toast}
        </div>
      )}
      <div className="page-header">
        <div>
          <h1 className="page-title">{pr.numero}</h1>
          <p className="page-subtitle">{pr.objet}</p>
        </div>
        <StatusBadge status={pr.status} />
      </div>

      {error && <div className="alert alert-danger">{error}</div>}

      <section className="card">
        <h2>{t('prd.workflowTracking')}</h2>
        <WorkflowTimeline pr={pr} steps={steps} />
      </section>

      <section className="card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <h2 style={{ margin: 0 }}>{t('prd.info')}</h2>
          {canEditHeader && !editHeader && (
            <button className="btn btn-secondary btn-sm" onClick={openHeaderEdit}>{t('prd.editRequest')}</button>
          )}
        </div>
        <p style={{ marginTop: 12 }}><strong>{t('prc.entity')} :</strong> {pr.entity_nom}</p>
        {editHeader ? (
          <div className="form-grid" style={{ maxWidth: 'none', marginTop: 4 }}>
            {isSoguipal && (
              <label className="field">
                {t('stockreleve.bu')}
                <select value={hdr.businessUnitId} onChange={e => setHdr({ ...hdr, businessUnitId: e.target.value })}>
                  <option value="">{t('cockpit.allBu')}</option>
                  {businessUnits.map(b => <option key={b.id} value={b.id}>{b.nom}</option>)}
                </select>
              </label>
            )}
            <label className="field">
              {t('prc.subject')}
              <input value={hdr.objet} onChange={e => setHdr({ ...hdr, objet: e.target.value })} required />
            </label>
            <label className="field">
              {t('prc.justification')}
              <textarea value={hdr.justification} onChange={e => setHdr({ ...hdr, justification: e.target.value })} style={{ minHeight: 90 }} />
            </label>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <label className="field" style={{ flex: '1 1 150px', minWidth: 0 }}>
                {t('prd.priority')}
                <select value={hdr.priorite} onChange={e => setHdr({ ...hdr, priorite: e.target.value })}>
                  {PRIORITY_ORDER.map(p => <option key={p} value={p}>{t('ppriority.' + p)}</option>)}
                </select>
              </label>
              <label className="field" style={{ flex: '1 1 150px', minWidth: 0 }}>
                {t('prd.needBy')}
                <input type="date" value={hdr.dateBesoin} onChange={e => setHdr({ ...hdr, dateBesoin: e.target.value })} />
              </label>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary btn-sm" disabled={!hdr.objet.trim()} onClick={saveHeader}>{t('common.save')}</button>
              <button className="btn btn-secondary btn-sm" onClick={() => setEditHeader(false)}>{t('common.cancel')}</button>
            </div>
          </div>
        ) : (
          <>
            {isSoguipal && (
              <p><strong>{t('stockreleve.bu')} :</strong> {pr.business_unit_nom || t('cockpit.allBu')}</p>
            )}
            <p><strong>{t('prd.requester')} :</strong> {pr.requester_prenom} {pr.requester_nom}</p>
            {pr.justification && <p><strong>{t('prc.justification')} :</strong> {pr.justification}</p>}
          </>
        )}
        <p style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <strong>{t('prd.priority')} :</strong>
          <PriorityBadge priorite={pr.priorite} />
          {canReclassPriorite && (
            <select value={pr.priorite} style={{ padding: '2px 6px' }} title={t('prd.reclassHint')}
              onChange={e => guarded(() => client.put(`/purchase-requests/${pr.id}/priorite`, { priorite: e.target.value }), t('prd.reclassSaved'))}>
              {PRIORITY_ORDER.map(p => <option key={p} value={p}>{t('ppriority.' + p)}</option>)}
            </select>
          )}
          {prioAdjusted && (
            <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
              ({t('ppriority.' + pr.priorite_demandee)} {t('prd.priorityProposed')} → {t('prd.priorityAdjustedBy', { who: `${pr.priorite_ajustee_prenom || ''} ${pr.priorite_ajustee_nom || ''}`.trim() })})
            </span>
          )}
        </p>
        {besoinStr && (
          <p><strong>{t('prd.needBy')} :</strong> {besoinStr}</p>
        )}
        <p style={{ marginBottom: 0, marginTop: editHeader ? 14 : undefined }}><strong>{t('prd.finalAmount')} :</strong>{' '}
          {pr.montant_final ? (
            <>
              {money(pr.montant_final)}{' '}
              {canEditDevise ? (
                <select value={pr.devise} style={{ padding: '2px 6px' }}
                  onChange={e => guarded(() => client.put(`/purchase-requests/${pr.id}/devise`, { devise: e.target.value }), t('prd.deviseUpdated'))}>
                  {CURRENCIES.map(c => <option key={c.code} value={c.code}>{c.label}</option>)}
                </select>
              ) : pr.devise}
            </>
          ) : '—'}
        </p>
      </section>

      {pr.attachments?.length > 0 && (
        <section className="card">
          <h2>{t('prd.attachments')}</h2>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {pr.attachments.map(a => (
              <li key={a.id} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button type="button" className="btn btn-secondary btn-sm"
                  onClick={() => openAuthenticatedFile(`/attachments/${a.id}`)}>
                  {a.filename}
                </button>
                {a.taille != null && (
                  <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
                    {Math.max(1, Math.round(a.taille / 1024))} {t('prd.kb')}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <LinesSection pr={pr} products={products} isRequester={isRequester} canEditLines={canEditLines} guarded={guarded} />

      {pr.status === 'brouillon' && isRequester && (
        <section className="card">
          <button className="btn btn-primary" disabled={pr.lines.length === 0}
            onClick={() => guarded(() => client.post(`/purchase-requests/${pr.id}/submit`), t('prd.submitNeedToast'))}>
            {t('prd.submitNeed')}
          </button>
        </section>
      )}

      <CancellationSection pr={pr} user={user} guarded={guarded} confirm={confirm} />

      <QuoteRequestSection pr={pr} suppliers={suppliers} guarded={guarded} minSuppliers={minSuppliers} addSupplier={addSupplier} entities={entities} />
      <QuotesSection pr={pr} guarded={guarded} suppliers={suppliers} />
      <ValidationSection pr={pr} refresh={refresh} showToast={showToast} steps={steps} />

      {pr.purchase_order && (
        <PurchaseOrderSection po={pr.purchase_order} fees={pr.fees} canSend={hasRoleOnEntity(user, 'service_achat', pr.entity_id)} />
      )}

      {pr.status === 'bon_commande_genere' && (
        <ReceptionSection pr={pr} user={user} canReceive={isRequester || hasRoleOnEntity(user, 'service_achat', pr.entity_id)} guarded={guarded} confirm={confirm} />
      )}

      {['devis_selectionne', 'en_validation', 'bon_commande_genere'].includes(pr.status) && hasRoleOnEntity(user, 'service_achat', pr.entity_id) && (
        <section className="card">
          <h2>{t('prd.reopenTitle')}</h2>
          <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 0 }}>{t('prd.reopenHint')}</p>
          <textarea value={reopenReason} onChange={e => setReopenReason(e.target.value)} placeholder={t('prd.reopenReasonPlaceholder')}
            style={{ display: 'block', width: '100%', marginBottom: 10, minHeight: 60 }} />
          <button className="btn btn-secondary" disabled={!reopenReason.trim()} onClick={async () => {
            if (await confirm(t('prd.reopenConfirm'), { danger: true, confirmLabel: t('prd.reopen') })) {
              const ok = await guarded(() => client.post(`/purchase-requests/${pr.id}/reopen-consultation`, { comment: reopenReason.trim() }), t('prd.reopenToast'));
              if (ok) setReopenReason('');
            }
          }}>{t('prd.reopen')}</button>
        </section>
      )}

      <HistorySection key={version} prId={pr.id} />
    </div>
  );
}

// Statuts « dans le circuit » depuis lesquels l'auteur peut demander l'annulation (miroir du backend).
const CANCELLABLE_IN_CIRCUIT = [
  'en_attente_validation_besoin', 'soumise', 'en_analyse_achat',
  'devis_en_cours', 'devis_selectionne', 'en_validation', 'en_validation_dga',
];

// Rôle du validateur qui « a la DA à son niveau » selon le statut (miroir du backend) — sert à savoir
// si l'utilisateur courant peut trancher une demande d'annulation.
function approverRoleForStatus(pr) {
  if (pr.status === 'en_attente_validation_besoin' || pr.status === 'en_validation_dga') return 'validateur_besoin';
  if (['soumise', 'en_analyse_achat', 'devis_en_cours', 'devis_selectionne'].includes(pr.status)) return 'service_achat';
  if (pr.status === 'en_validation') return pr.current_step_role || null;
  return null;
}

// Annulation d'une demande d'achat : brouillon (annulation directe par l'auteur), circuit (demande
// d'annulation + décision du validateur courant), et bannière de demande en attente.
function CancellationSection({ pr, user, guarded, confirm }) {
  const { t } = useI18n();
  const [motif, setMotif] = useState('');
  const [refuseComment, setRefuseComment] = useState('');
  const isRequester = pr.requester_user_id === user.id;

  // 1) Brouillon : l'auteur annule directement.
  if (pr.status === 'brouillon' && isRequester) {
    return (
      <section className="card">
        <h2>{t('prd.cancel.title')}</h2>
        <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 0 }}>{t('prd.cancel.draftHint')}</p>
        <button className="btn btn-danger" onClick={async () => {
          if (await confirm(t('prd.cancel.draftConfirm'), { danger: true, confirmLabel: t('prd.cancel.action') })) {
            await guarded(() => client.post(`/purchase-requests/${pr.id}/cancel`), t('prd.cancel.doneToast'));
          }
        }}>{t('prd.cancel.action')}</button>
      </section>
    );
  }

  // 2) Demande d'annulation en attente : bannière + décision (validateur courant / super_admin) ou retrait (auteur).
  if (pr.annulation_demandee) {
    const role = approverRoleForStatus(pr);
    const canDecide = isSuperAdmin(user) || (role && hasRoleOnEntity(user, role, pr.entity_id));
    return (
      <section className="card" style={{ borderLeft: '4px solid var(--status-red-fg, #b42318)' }}>
        <h2>{t('prd.cancel.pendingTitle')}</h2>
        <p style={{ marginTop: 0 }}>{t('prd.cancel.motifLabel')} : <strong>{pr.annulation_motif}</strong></p>
        {canDecide && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <p style={{ fontSize: 13, color: 'var(--color-text-muted)', margin: 0 }}>{t('prd.cancel.decideHint')}</p>
            <input value={refuseComment} onChange={e => setRefuseComment(e.target.value)}
              placeholder={t('prd.cancel.refuseCommentPlaceholder')} style={{ maxWidth: 440 }} />
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-danger" onClick={async () => {
                if (await confirm(t('prd.cancel.acceptConfirm'), { danger: true, confirmLabel: t('prd.cancel.accept') })) {
                  await guarded(() => client.post(`/purchase-requests/${pr.id}/decide-cancellation`, { approve: true }), t('prd.cancel.acceptedToast'));
                }
              }}>{t('prd.cancel.accept')}</button>
              <button className="btn btn-secondary" onClick={() => guarded(() => client.post(`/purchase-requests/${pr.id}/decide-cancellation`, { approve: false, comment: refuseComment.trim() || undefined }), t('prd.cancel.refusedToast'))}>
                {t('prd.cancel.refuse')}
              </button>
            </div>
          </div>
        )}
        {isRequester && (
          <button className="btn btn-secondary" style={{ marginTop: canDecide ? 12 : 0 }}
            onClick={() => guarded(() => client.post(`/purchase-requests/${pr.id}/withdraw-cancellation`), t('prd.cancel.withdrawnToast'))}>
            {t('prd.cancel.withdraw')}
          </button>
        )}
      </section>
    );
  }

  // 3) Dans le circuit, aucune demande en attente : l'auteur peut demander l'annulation (motif obligatoire).
  if (CANCELLABLE_IN_CIRCUIT.includes(pr.status) && isRequester) {
    return (
      <section className="card">
        <h2>{t('prd.cancel.requestTitle')}</h2>
        <p style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 0 }}>{t('prd.cancel.requestHint')}</p>
        <textarea value={motif} onChange={e => setMotif(e.target.value)} placeholder={t('prd.cancel.motifPlaceholder')}
          style={{ display: 'block', width: '100%', marginBottom: 10, minHeight: 60 }} />
        <button className="btn btn-secondary" disabled={!motif.trim()} onClick={async () => {
          const ok = await guarded(() => client.post(`/purchase-requests/${pr.id}/request-cancellation`, { motif: motif.trim() }), t('prd.cancel.requestedToast'));
          if (ok) setMotif('');
        }}>{t('prd.cancel.requestAction')}</button>
      </section>
    );
  }

  return null;
}

function LinesSection({ pr, products, isRequester, canEditLines, guarded }) {
  const { t } = useI18n();
  const [form, setForm] = useState({ productId: '', descriptionLibre: '', quantite: '', unite: '' });
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ productId: '', descriptionLibre: '', quantite: '', unite: '' });
  // Compat : canEditLines est calculé par le parent ; repli sur la règle brouillon si non fourni.
  const editable = canEditLines != null ? canEditLines : (pr.status === 'brouillon' && isRequester);
  const showPrices = (pr.lines || []).some(l => l.prix_unitaire_final != null);
  const { money, step } = useAchatFormat();

  async function addLine(e) {
    e.preventDefault();
    const ok = await guarded(() => client.post(`/purchase-requests/${pr.id}/lines`, {
      productId: form.productId || null, descriptionLibre: form.descriptionLibre || null,
      quantite: Number(form.quantite), unite: form.unite,
    }));
    if (ok) setForm({ productId: '', descriptionLibre: '', quantite: '', unite: '' });
  }

  function startEdit(l) {
    setEditingId(l.id);
    setEditForm({
      productId: l.product_id ? String(l.product_id) : '',
      descriptionLibre: l.description_libre || '',
      quantite: l.quantite != null ? String(Number(l.quantite)) : '', unite: l.unite || '',
    });
  }
  async function saveEdit(l) {
    if (!editForm.quantite) return;
    const ok = await guarded(() => client.put(`/purchase-requests/${pr.id}/lines/${l.id}`, {
      productId: editForm.productId || null,
      descriptionLibre: editForm.productId ? null : (editForm.descriptionLibre || null),
      quantite: Number(editForm.quantite), unite: editForm.unite,
    }));
    if (ok) setEditingId(null);
  }

  return (
    <section className="card">
      <h2>{t('prd.lines')}</h2>
      <div className="table-wrap" style={{ marginBottom: editable ? 12 : 0 }}>
        <table>
          <thead><tr>
            <th>{t('prd.designation')}</th><th>{t('prd.quantity')}</th><th>{t('prd.unit')}</th>
            {showPrices && <><th className="num">{t('prd.unitPrice')}</th><th className="num">{t('prd.lineTotal')}</th></>}
            <th>{t('prd.selectedSupplier')}</th>{editable && <th />}
          </tr></thead>
          <tbody>
            {pr.lines.map(l => (editingId === l.id ? (
              <tr key={l.id}>
                <td>
                  <select value={editForm.productId} onChange={e => setEditForm({ ...editForm, productId: e.target.value })} style={{ maxWidth: 180 }}>
                    <option value="">{t('prd.freeItem')}</option>
                    {products.map(p => <option key={p.id} value={p.id}>{p.designation}</option>)}
                  </select>
                  {!editForm.productId && (
                    <input placeholder={t('prd.description')} value={editForm.descriptionLibre}
                      onChange={e => setEditForm({ ...editForm, descriptionLibre: e.target.value })} style={{ display: 'block', marginTop: 4, minWidth: 180 }} />
                  )}
                </td>
                <td><input type="number" min="0" step={step} value={editForm.quantite} onChange={e => setEditForm({ ...editForm, quantite: e.target.value })} style={{ width: 80 }} /></td>
                <td><input value={editForm.unite} onChange={e => setEditForm({ ...editForm, unite: e.target.value })} style={{ width: 80 }} /></td>
                {showPrices && <><td /><td /></>}
                <td>{l.fournisseur_retenu_id ? '✓' : '—'}</td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn btn-primary btn-sm" style={{ marginRight: 6 }} onClick={() => saveEdit(l)}>{t('common.save')}</button>
                  <button className="btn btn-secondary btn-sm" onClick={() => setEditingId(null)}>{t('common.cancel')}</button>
                </td>
              </tr>
            ) : (
              <tr key={l.id}>
                <td>{l.designation || l.description_libre}</td>
                <td>{fmtQty(l.quantite)}</td>
                <td>{l.unite}</td>
                {showPrices && <>
                  <td className="num" style={{ fontVariantNumeric: 'tabular-nums' }}>{l.prix_unitaire_final != null ? `${money(l.prix_unitaire_final)} ${pr.devise}` : '—'}</td>
                  <td className="num" style={{ fontVariantNumeric: 'tabular-nums' }}>{l.prix_unitaire_final != null ? `${money(Number(l.prix_unitaire_final) * Number(l.quantite))} ${pr.devise}` : '—'}</td>
                </>}
                <td>{l.fournisseur_retenu_id ? '✓' : '—'}</td>
                {editable && (
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn btn-secondary btn-sm" style={{ marginRight: 6 }} onClick={() => startEdit(l)}>{t('common.edit')}</button>
                    <button className="btn btn-danger btn-sm"
                      onClick={() => guarded(() => client.delete(`/purchase-requests/${pr.id}/lines/${l.id}`))}>
                      {t('common.delete')}
                    </button>
                  </td>
                )}
              </tr>
            )))}
            {pr.lines.length === 0 && <tr><td className="empty-row" colSpan={(editable ? 5 : 4) + (showPrices ? 2 : 0)}>{t('prd.noLines')}</td></tr>}
          </tbody>
        </table>
      </div>
      {editable && (
        <form onSubmit={addLine} className="form-inline">
          <select value={form.productId} onChange={e => setForm({ ...form, productId: e.target.value })}>
            <option value="">{t('prd.freeItem')}</option>
            {products.map(p => <option key={p.id} value={p.id}>{p.designation}</option>)}
          </select>
          {!form.productId && (
            <input placeholder={t('prd.description')} value={form.descriptionLibre}
              onChange={e => setForm({ ...form, descriptionLibre: e.target.value })} />
          )}
          <input placeholder={t('prd.quantity')} type="number" min="0" step={step} required value={form.quantite}
            onChange={e => setForm({ ...form, quantite: e.target.value })} style={{ width: 100 }} />
          <input placeholder={t('prd.unit')} value={form.unite} onChange={e => setForm({ ...form, unite: e.target.value })} style={{ width: 100 }} />
          <button type="submit" className="btn btn-primary">{t('common.add')}</button>
        </form>
      )}
    </section>
  );
}

// Formulaire d'ajout rapide de fournisseur pré-rempli avec l'entité de la demande déjà cochée —
// modifiable comme n'importe quel autre champ, ce n'est qu'une valeur de départ pratique.
function defaultNewSupplier(entityId) {
  return { ...emptyForm(SUPPLIER_FIELDS), entity_ids: [entityId] };
}

// Même texte par défaut que sendQuoteRequest() côté serveur (purchase-requests.service.js) — pour
// que "Copier le texte" affiche toujours exactement ce qui serait/a été réellement envoyé.
function defaultQuoteRequestBody(numero) {
  return `Bonjour,\n\nVeuillez trouver ci-joint notre demande de devis ${numero}.\n\nCordialement.`;
}

function QuoteRequestSection({ pr, suppliers, guarded, minSuppliers, addSupplier, entities }) {
  const { user } = useAuth();
  const { t, lang } = useI18n();
  const canAct = hasRoleOnEntity(user, 'service_achat', pr.entity_id);
  const [selected, setSelected] = useState([]);
  const [message, setMessage] = useState('');
  const [showAddSupplier, setShowAddSupplier] = useState(false);
  const [newSupplier, setNewSupplier] = useState(() => defaultNewSupplier(pr.entity_id));
  const [addError, setAddError] = useState('');
  const [adding, setAdding] = useState(false);
  const [sendResults, setSendResults] = useState({}); // { [quoteRequestSupplierId]: { sent, error } }
  const [copiedId, setCopiedId] = useState(null);
  const [emailFor, setEmailFor] = useState({});   // { [qrsId]: email saisi } — quand le fournisseur n'a pas d'email
  const [needEmail, setNeedEmail] = useState({}); // { [qrsId]: true } — afficher le champ de saisie
  const [sendingOne, setSendingOne] = useState(null); // qrsId en cours d'envoi
  // Copie (CC) des e-mails envoyés aux fournisseurs — mémorisée comme préférence de l'utilisateur.
  const [ccSelf, setCcSelf] = useState(() => localStorage.getItem('ccg-flow-devis-cc-self') !== 'false');
  const [ccOthers, setCcOthers] = useState(() => localStorage.getItem('ccg-flow-devis-cc-others') || '');
  function updateCcSelf(v) { setCcSelf(v); localStorage.setItem('ccg-flow-devis-cc-self', v ? 'true' : 'false'); }
  function updateCcOthers(v) { setCcOthers(v); localStorage.setItem('ccg-flow-devis-cc-others', v); }
  function buildCc() {
    return [ccSelf ? user?.email : null, ...ccOthers.split(',')].map(s => (s || '').trim()).filter(Boolean).join(',');
  }

  function copyEmailText(qr, s) {
    const subject = `Demande de devis — ${pr.numero}`;
    const body = qr.message?.trim() || defaultQuoteRequestBody(pr.numero);
    navigator.clipboard.writeText(`Objet : ${subject}\n\n${body}`).then(() => {
      setCopiedId(s.id);
      setTimeout(() => setCopiedId(id => (id === s.id ? null : id)), 2000);
    });
  }

  async function sendQuoteRequestBatch(qrId) {
    const res = await client.post(`/purchase-requests/${pr.id}/quote-requests/${qrId}/send`, { cc: buildCc() });
    setSendResults(r => ({ ...r, ...Object.fromEntries(res.data.map(x => [x.supplierId, x])) }));
  }

  // Envoi ciblé à un fournisseur. S'il n'a pas d'email et qu'aucun n'a été saisi, on affiche le
  // champ de saisie au lieu d'envoyer.
  async function sendToSupplier(s) {
    const email = (emailFor[s.id] || '').trim();
    if (!s.supplier_email && !email) { setNeedEmail(n => ({ ...n, [s.id]: true })); return; }
    setSendingOne(s.id);
    const ok = await guarded(async () => {
      await client.post(`/purchase-requests/${pr.id}/quote-requests/suppliers/${s.id}/send`, { ...(email ? { email } : {}), cc: buildCc() });
      setSendResults(r => ({ ...r, [s.supplier_id]: { sent: true } }));
      setNeedEmail(n => ({ ...n, [s.id]: false }));
    }, t('prd.sentToSupplier', { nom: s.supplier_nom }));
    setSendingOne(null);
    if (!ok) setSendResults(r => ({ ...r, [s.supplier_id]: { sent: false, error: t('prd.sendFailed') } }));
  }

  const canCreate = canAct && ['soumise', 'en_analyse_achat', 'devis_en_cours'].includes(pr.status);

  if (!canAct && pr.quote_requests.length === 0) return null;

  async function submitNewSupplier(e) {
    e.preventDefault();
    if (!newSupplier.nom?.trim()) return;
    setAddError('');
    setAdding(true);
    try {
      const created = await addSupplier(newSupplier);
      setSelected(sel => [...sel, created.id]);
      setNewSupplier(defaultNewSupplier(pr.entity_id));
      setShowAddSupplier(false);
    } catch (err) {
      setAddError(err.response?.data?.error || t('prd.addSupplierError'));
    } finally {
      setAdding(false);
    }
  }

  return (
    <section className="card">
      <h2>{t('prd.quoteRequest')}</h2>
      {canCreate && (
        <div style={{ marginBottom: 16 }}>
          <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>
            {t('prd.selectAtLeast', { n: minSuppliers })}
          </p>
          {suppliers.map(s => (
            <label key={s.id} style={{ display: 'block', fontSize: 14, marginBottom: 2 }}>
              <input type="checkbox" checked={selected.includes(s.id)}
                onChange={e => setSelected(e.target.checked ? [...selected, s.id] : selected.filter(id => id !== s.id))} />
              {' '}{s.nom}
            </label>
          ))}
          {suppliers.length < minSuppliers && (
            <p className="alert alert-danger" style={{ marginTop: 8 }}>
              {t('prd.notEnoughSuppliers', { n: suppliers.length, min: minSuppliers })}
            </p>
          )}

          {!showAddSupplier ? (
            <button type="button" className="btn btn-secondary btn-sm" style={{ marginTop: 8 }} onClick={() => setShowAddSupplier(true)}>
              {t('prd.addSupplier')}
            </button>
          ) : (
            <form onSubmit={submitNewSupplier} className="form-inline" style={{ marginTop: 10, padding: 10, background: 'var(--color-bg)', borderRadius: 'var(--radius-sm)' }}>
              <strong style={{ width: '100%', fontSize: 13 }}>{t('prd.newSupplierTitle')}</strong>
              {SUPPLIER_FIELDS.map(f => (
                <FieldInput key={f.key} field={f} value={newSupplier[f.key]} onChange={v => setNewSupplier({ ...newSupplier, [f.key]: v })} entities={entities} />
              ))}
              <button type="submit" className="btn btn-primary btn-sm" disabled={adding}>{adding ? '…' : t('common.add')}</button>
              <button type="button" className="btn btn-secondary btn-sm"
                onClick={() => { setShowAddSupplier(false); setAddError(''); }}>{t('common.cancel')}</button>
              {addError && <div className="alert alert-danger" style={{ width: '100%' }}>{addError}</div>}
            </form>
          )}

          <textarea placeholder={t('prd.messagePlaceholder')} value={message} onChange={e => setMessage(e.target.value)}
            style={{ display: 'block', width: '100%', marginTop: 8 }} />
          <p style={{ fontSize: 12, color: 'var(--color-text-muted)', margin: '4px 0 0' }}>
            {t('prd.messageHint')}
          </p>
          <button className="btn btn-primary" style={{ marginTop: 10 }} disabled={selected.length < minSuppliers}
            onClick={() => guarded(() => client.post(`/purchase-requests/${pr.id}/quote-requests`, { supplierIds: selected, message }), t('prd.launchConsultToast'))}>
            {t('prd.launchConsult')}
          </button>
        </div>
      )}

      {canAct && pr.quote_requests.length > 0 && (
        <div style={{ marginBottom: 12, padding: 10, background: 'var(--color-bg)', borderRadius: 'var(--radius-sm)' }}>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
            <input type="checkbox" checked={ccSelf} onChange={e => updateCcSelf(e.target.checked)} />
            {t('prd.ccSelf', { email: user?.email || '' })}
          </label>
          <input value={ccOthers} onChange={e => updateCcOthers(e.target.value)} placeholder={t('prd.ccOthers')}
            style={{ display: 'block', width: '100%', marginTop: 6, fontSize: 13 }} />
          <p style={{ fontSize: 11.5, color: 'var(--color-text-muted)', margin: '4px 0 0' }}>{t('prd.ccHint')}</p>
        </div>
      )}

      {pr.quote_requests.map(qr => (
        <div key={qr.id} style={{ marginBottom: 12 }}>
          <p style={{ fontSize: 13, color: 'var(--color-text-muted)', margin: '4px 0' }}>{t('prd.consultOf', { date: new Date(qr.created_at).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR') })}</p>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {qr.suppliers.map(s => {
              const result = sendResults[s.supplier_id];
              return (
                <li key={s.id} style={{ marginBottom: 4 }}>
                  {s.supplier_nom} — {t('qrstatut.' + s.statut)}
                  {result?.sent === false && (
                    <span style={{ color: 'var(--color-danger)' }}> — {result.error}</span>
                  )}
                  {' '}
                  <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '1px 8px', fontSize: 11 }}
                    onClick={() => openAuthenticatedFile(`/purchase-requests/${pr.id}/quote-requests/suppliers/${s.id}/pdf`)}>
                    PDF
                  </button>
                  {' '}
                  <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '1px 8px', fontSize: 11 }}
                    onClick={() => copyEmailText(qr, s)}>
                    {copiedId === s.id ? t('prd.copied') : t('prd.copyText')}
                  </button>
                  {canAct && (
                    <>
                      {' '}
                      <button type="button" className="btn btn-primary btn-sm" style={{ padding: '1px 8px', fontSize: 11 }}
                        disabled={sendingOne === s.id}
                        onClick={() => sendToSupplier(s)}>
                        {sendingOne === s.id ? t('prd.sending') : (s.statut === 'envoye' ? t('prd.resendEmail') : t('prd.sendEmail'))}
                      </button>
                      {needEmail[s.id] && (
                        <span style={{ display: 'inline-flex', gap: 4, marginLeft: 6, verticalAlign: 'middle' }}>
                          <input type="email" placeholder={t('prd.supplierEmail')} value={emailFor[s.id] || ''}
                            onChange={e => setEmailFor(f => ({ ...f, [s.id]: e.target.value }))}
                            style={{ fontSize: 12, padding: '2px 6px', width: 190 }} />
                          <button type="button" className="btn btn-primary btn-sm" style={{ padding: '1px 8px', fontSize: 11 }}
                            disabled={sendingOne === s.id || !(emailFor[s.id] || '').trim()}
                            onClick={() => sendToSupplier(s)}>{t('prd.send')}</button>
                        </span>
                      )}
                      {s.statut === 'a_envoyer' && (
                        <>
                          {' '}
                          <button type="button" className="btn btn-secondary btn-sm" style={{ padding: '1px 8px', fontSize: 11 }}
                            title={t('prd.markConsultedHint')}
                            onClick={() => guarded(() => client.post(`/purchase-requests/${pr.id}/quote-requests/suppliers/${s.id}/mark-sent`), t('prd.markConsultedToast'))}>
                            {t('prd.markConsulted')}
                          </button>
                        </>
                      )}
                      {result?.sent === true && <span style={{ color: 'var(--color-success-fg)' }}> — {t('prd.sentOk')}</span>}
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          {canAct && qr.suppliers.some(s => s.statut === 'a_envoyer') && (
            <>
              <button className="btn btn-secondary" style={{ marginTop: 8 }}
                onClick={() => guarded(() => sendQuoteRequestBatch(qr.id), t('prd.sentAllQuotes'))}>
                {t('prd.sendAllQuotes')}
              </button>
              <p style={{ fontSize: 12, color: 'var(--color-text-muted)', margin: '6px 0 0' }}>
                {t('prd.sendFallbackHint')}
              </p>
            </>
          )}
        </div>
      ))}
    </section>
  );
}

// Compteur de clés stables pour les lignes de frais (évite Math.random / index).
let _feeKey = 0;
const newFee = () => ({ key: ++_feeKey, feeTypeId: '', montant: '' });
const feesToRows = (frais) => (frais || []).filter(f => (f.feeTypeId || f.libelle) && Number(f.montant) > 0)
  .map(f => ({ feeTypeId: f.feeTypeId ? Number(f.feeTypeId) : null, montant: Number(f.montant) || 0 }));
const feesTotal = (frais) => (frais || []).reduce((s, f) => s + (Number(f.montant) || 0), 0);

// Éditeur de frais annexes (TVA, Freight, Mise à FOB, Transport, Autres…) — partagé saisie/édition.
function FeesEditor({ value, onChange, feeTypes, devise, money, t }) {
  const setRow = (key, patch) => onChange(value.map(r => (r.key === key ? { ...r, ...patch } : r)));
  const add = () => onChange([...value, newFee()]);
  const remove = (key) => onChange(value.filter(r => r.key !== key));
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 600, margin: '4px 0 6px' }}>{t('prd.fees.title')}</div>
      {value.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>{t('prd.fees.type')}</th><th className="num">{t('prd.amount')}</th><th style={{ width: 40 }} /></tr></thead>
            <tbody>
              {value.map(r => (
                <tr key={r.key}>
                  <td>
                    <select value={r.feeTypeId} onChange={e => setRow(r.key, { feeTypeId: e.target.value })} style={{ minWidth: 200 }}>
                      <option value="">{t('prd.fees.typeDots')}</option>
                      {feeTypes.map(ft => <option key={ft.id} value={ft.id}>{ft.libelle}</option>)}
                    </select>
                  </td>
                  <td className="num"><input type="number" min="0" step="0.01" value={r.montant} onChange={e => setRow(r.key, { montant: e.target.value })} style={{ width: 140, textAlign: 'right' }} /> {devise}</td>
                  <td><button type="button" className="btn btn-secondary btn-sm" onClick={() => remove(r.key)} title={t('prd.fees.remove')}>✕</button></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td style={{ fontWeight: 700, textAlign: 'right' }}>{t('prd.fees.subtotal')}</td><td className="num" style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{money(feesTotal(value))} {devise}</td><td /></tr></tfoot>
          </table>
        </div>
      )}
      <button type="button" className="btn btn-secondary btn-sm" onClick={add} style={{ marginTop: 6 }}>{t('prd.fees.add')}</button>
    </div>
  );
}

function QuotesSection({ pr, guarded, suppliers = [] }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const canAct = hasRoleOnEntity(user, 'service_achat', pr.entity_id);
  const emptyQuoteForm = { quoteRequestSupplierId: '', devise: 'GNF', notes: '', file: null, prices: {}, frais: [] };
  const [form, setForm] = useState(emptyQuoteForm);
  const { money, step } = useAchatFormat();
  const [feeTypes, setFeeTypes] = useState([]);
  useEffect(() => { client.get('/purchase-requests/fee-types?actifs=true').then(r => setFeeTypes(r.data)).catch(() => {}); }, []);
  // Édition d'un devis déjà saisi : prix, frais, et/ou ajout du PDF oublié (service achat, phase devis).
  const [editId, setEditId] = useState(null);
  const [editDevise, setEditDevise] = useState('');
  const [editPrices, setEditPrices] = useState({});
  const [editFrais, setEditFrais] = useState([]);
  const [editFile, setEditFile] = useState(null);

  const sentSuppliers = pr.quote_requests.flatMap(qr => qr.suppliers.filter(s => s.statut !== 'a_envoyer'));
  const withoutQuote = sentSuppliers.filter(s => !pr.quotes.some(q => q.supplier_id === s.supplier_id));
  // Saisir un devis reste possible même après qu'un devis est retenu ('devis_selectionne') : le
  // service achat peut ainsi ajouter/comparer un autre fournisseur et re-sélectionner, sans avoir à
  // « rouvrir la consultation » (tant que la demande n'est pas partie en validation aval).
  const canAddQuote = canAct && ['devis_en_cours', 'devis_selectionne'].includes(pr.status);
  // Modifier les prix d'un devis existant : même fenêtre (phase devis) que l'ajout/la sélection.
  const canEditQuote = canAct && ['devis_en_cours', 'devis_selectionne'].includes(pr.status);
  const canSelect = canAct && ['devis_en_cours', 'devis_selectionne'].includes(pr.status);
  const lines = pr.lines || [];

  // Devises proposées : celles déclarées par le fournisseur choisi (référentiel), sinon les 4 par
  // défaut. GNF reste la valeur par défaut de la liste.
  const chosen = withoutQuote.find(s => String(s.id) === String(form.quoteRequestSupplierId));
  const chosenSupplier = chosen && suppliers.find(x => x.id === chosen.supplier_id);
  const deviseOptions = (chosenSupplier?.devises?.length ? chosenSupplier.devises : CURRENCIES.map(c => c.code));

  const quoteTotal = lines.reduce((s, l) => s + (Number(form.prices[l.id]) || 0) * Number(l.quantite || 0), 0);
  const editTotal = lines.reduce((s, l) => s + (Number(editPrices[l.id]) || 0) * Number(l.quantite || 0), 0);

  function startEditQuote(q) {
    setEditId(q.id);
    setEditDevise(q.devise || pr.devise || 'GNF');
    const m = {};
    (q.lignes || []).forEach(l => { m[l.lineId] = String(l.prixUnitaire ?? ''); });
    setEditPrices(m);
    setEditFrais((q.frais || []).map(f => ({ key: ++_feeKey, feeTypeId: f.feeTypeId ? String(f.feeTypeId) : '', montant: String(f.montant ?? '') })));
    setEditFile(null);
  }
  function saveEditQuote() {
    const lignes = lines.map(l => ({ lineId: l.id, prixUnitaire: Number(editPrices[l.id]) || 0 }));
    const data = new FormData();
    data.append('devise', editDevise || 'GNF');
    data.append('lignes', JSON.stringify(lignes));
    data.append('frais', JSON.stringify(feesToRows(editFrais)));
    if (editFile) data.append('file', editFile);
    guarded(() => client.put(`/purchase-requests/${pr.id}/quotes/${editId}`, data, { headers: { 'Content-Type': 'multipart/form-data' } }), t('prd.quoteUpdatedToast'))
      .then(ok => { if (ok) { setEditId(null); setEditFile(null); } });
  }

  if (pr.quotes.length === 0 && withoutQuote.length === 0) return null;

  function submitQuote(e) {
    e.preventDefault();
    const lignes = lines.map(l => ({ lineId: l.id, prixUnitaire: Number(form.prices[l.id]) || 0 }));
    const data = new FormData();
    data.append('quoteRequestSupplierId', form.quoteRequestSupplierId);
    data.append('devise', form.devise || 'GNF');
    data.append('lignes', JSON.stringify(lignes));
    data.append('frais', JSON.stringify(feesToRows(form.frais)));
    if (form.file) data.append('file', form.file);
    guarded(() => client.post(`/purchase-requests/${pr.id}/quotes`, data, { headers: { 'Content-Type': 'multipart/form-data' } }), t('prd.quoteSavedToast'))
      .then(ok => { if (ok) setForm(emptyQuoteForm); });
  }

  return (
    <section className="card">
      <h2>{t('prd.quotesReceived')}</h2>
      <div className="table-wrap" style={{ marginBottom: 12 }}>
        <table>
          <thead><tr><th>{t('prd.supplier')}</th><th className="num">{t('prd.fees.articles')}</th><th className="num">{t('prd.fees.feesCol')}</th><th className="num">{t('prd.fees.total')}</th><th>{t('prd.currency')}</th><th>{t('prd.quotePdf')}</th><th>{t('prd.selected')}</th>{(canSelect || canEditQuote) && <th />}</tr></thead>
          <tbody>
            {pr.quotes.map(q => (
              <Fragment key={q.id}>
              <tr>
                <td>{q.supplier_nom}</td>
                <td className="num" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{money(q.montant)}</td>
                <td className="num" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{money(q.montant_frais || 0)}</td>
                <td className="num" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontWeight: 700 }}>{money(q.total ?? q.montant)}</td>
                <td>{q.devise}</td>
                <td>
                  {q.attachment_id ? (
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => openAuthenticatedFile(`/attachments/${q.attachment_id}`)}>
                      {t('prd.view')}
                    </button>
                  ) : '—'}
                </td>
                <td>{q.selectionne ? '✓' : ''}</td>
                {(canSelect || canEditQuote) && (
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {canSelect && !q.selectionne && (
                      <button className="btn btn-primary btn-sm" style={{ marginRight: 6 }}
                        onClick={() => guarded(() => client.post(`/purchase-requests/${pr.id}/quotes/${q.id}/select`), t('prd.quoteSelectedToast'))}>
                        {t('prd.selectBtn')}
                      </button>
                    )}
                    {canEditQuote && (
                      <button className="btn btn-secondary btn-sm" onClick={() => (editId === q.id ? setEditId(null) : startEditQuote(q))}>
                        {editId === q.id ? t('common.cancel') : t('common.edit')}
                      </button>
                    )}
                  </td>
                )}
              </tr>
              {editId === q.id && (
                <tr>
                  <td colSpan={7 + ((canSelect || canEditQuote) ? 1 : 0)} style={{ background: 'var(--color-bg)' }}>
                    <div style={{ padding: '6px 2px' }}>
                      <div style={{ fontSize: 13, color: 'var(--color-text-muted)', marginBottom: 8 }}>{t('prd.editQuoteHint')}</div>
                      <div className="table-wrap">
                        <table>
                          <thead><tr><th>{t('prd.designation')}</th><th className="num">{t('prd.quantity')}</th><th className="num">{t('prd.unitPrice')}</th><th className="num">{t('prd.lineTotal')}</th></tr></thead>
                          <tbody>
                            {lines.map(l => (
                              <tr key={l.id}>
                                <td>{l.designation || l.description_libre}</td>
                                <td className="num">{fmtQty(l.quantite)} {l.unite || ''}</td>
                                <td className="num">
                                  <input type="number" min="0" step={step} style={{ width: 140, textAlign: 'right' }}
                                    value={editPrices[l.id] ?? ''} onChange={e => setEditPrices(p => ({ ...p, [l.id]: e.target.value }))} />
                                </td>
                                <td className="num" style={{ fontVariantNumeric: 'tabular-nums' }}>{money((Number(editPrices[l.id]) || 0) * Number(l.quantite || 0))} {editDevise}</td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot><tr><td colSpan={3} style={{ fontWeight: 700, textAlign: 'right' }}>{t('prd.fees.articles')}</td><td className="num" style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{money(editTotal)} {editDevise}</td></tr></tfoot>
                        </table>
                      </div>
                      <FeesEditor value={editFrais} onChange={setEditFrais} feeTypes={feeTypes} devise={editDevise} money={money} t={t} />
                      <div style={{ textAlign: 'right', fontWeight: 800, fontSize: 14 }}>{t('prd.fees.grandTotal')} : {money(editTotal + feesTotal(editFrais))} {editDevise}</div>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', marginTop: 12 }}>
                        <label style={{ fontSize: 13, fontWeight: 600 }}>
                          {t('prd.quoteFileLabel')}{' '}
                          <input type="file" accept="application/pdf,image/*" onChange={e => setEditFile(e.target.files[0] || null)} />
                        </label>
                        {q.attachment_id && (
                          <span style={{ fontSize: 12, color: 'var(--color-text-muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                            {t('prd.quoteHasPdf')}
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => openAuthenticatedFile(`/attachments/${q.attachment_id}`)}>{t('prd.view')}</button>
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                        <button className="btn btn-primary btn-sm" disabled={editTotal <= 0 && !editFile && feesTotal(editFrais) <= 0} onClick={saveEditQuote}>{t('common.save')}</button>
                        <button className="btn btn-secondary btn-sm" onClick={() => { setEditId(null); setEditFile(null); }}>{t('common.cancel')}</button>
                      </div>
                    </div>
                  </td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {/* Récapitulatif du coût complet de la demande (devis retenu) : articles + frais détaillés + total général. */}
      {pr.montant_final != null && (
        <div className="card" style={{ background: 'var(--color-bg)', marginBottom: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>{t('prd.fees.recapTitle')}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
            <span>{t('prd.fees.articles')}</span><strong style={{ fontVariantNumeric: 'tabular-nums' }}>{money(pr.montant_final)} {pr.devise}</strong>
          </div>
          {(pr.fees || []).map((f, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0', color: 'var(--color-text-muted)' }}>
              <span style={{ paddingLeft: 12 }}>{f.libelle}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{money(f.montant)} {pr.devise}</span>
            </div>
          ))}
          {Number(pr.montant_frais) > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '2px 0' }}>
              <span>{t('prd.fees.subtotal')}</span><strong style={{ fontVariantNumeric: 'tabular-nums' }}>{money(pr.montant_frais)} {pr.devise}</strong>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 15, padding: '6px 0 0', marginTop: 4, borderTop: '1px solid var(--color-border)' }}>
            <strong>{t('prd.fees.grandTotal')}</strong>
            <strong style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--status-blue-fg)' }}>{money(Number(pr.montant_final) + Number(pr.montant_frais || 0))} {pr.devise}</strong>
          </div>
        </div>
      )}

      {canAddQuote && withoutQuote.length > 0 && (
        <form onSubmit={submitQuote}>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 12 }}>
            <label className="field" style={{ minWidth: 200 }}>{t('prd.supplier')}
              <select required value={form.quoteRequestSupplierId} onChange={e => { const s = withoutQuote.find(x => String(x.id) === e.target.value); const sup = s && suppliers.find(y => y.id === s.supplier_id); const opts = sup?.devises?.length ? sup.devises : CURRENCIES.map(c => c.code); setForm({ ...form, quoteRequestSupplierId: e.target.value, devise: opts.includes('GNF') ? 'GNF' : opts[0] }); }}>
                <option value="">{t('prd.supplierDots')}</option>
                {withoutQuote.map(s => <option key={s.id} value={s.id}>{s.supplier_nom}</option>)}
              </select>
            </label>
            <label className="field" style={{ minWidth: 130 }}>{t('prd.currency')}
              <select value={form.devise} onChange={e => setForm({ ...form, devise: e.target.value })}>
                {deviseOptions.map(code => { const c = CURRENCIES.find(x => x.code === code); return <option key={code} value={code}>{c ? c.label : code}</option>; })}
              </select>
            </label>
            <label className="field" style={{ minWidth: 220 }}>{t('prd.quoteFileLabel')}
              <input type="file" onChange={e => setForm({ ...form, file: e.target.files[0] })} />
            </label>
          </div>
          {form.quoteRequestSupplierId && (
            <div className="table-wrap" style={{ marginBottom: 12 }}>
              <table>
                <thead><tr><th>{t('prd.designation')}</th><th className="num">{t('prd.quantity')}</th><th className="num">{t('prd.unitPrice')}</th><th className="num">{t('prd.lineTotal')}</th></tr></thead>
                <tbody>
                  {lines.map(l => (
                    <tr key={l.id}>
                      <td>{l.designation || l.description_libre}</td>
                      <td className="num">{fmtQty(l.quantite)} {l.unite || ''}</td>
                      <td className="num">
                        <input type="number" min="0" step={step} style={{ width: 130, textAlign: 'right' }}
                          value={form.prices[l.id] ?? ''} onChange={e => setForm(f => ({ ...f, prices: { ...f.prices, [l.id]: e.target.value } }))} />
                      </td>
                      <td className="num" style={{ fontVariantNumeric: 'tabular-nums' }}>{money((Number(form.prices[l.id]) || 0) * Number(l.quantite || 0))} {form.devise}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td colSpan={3} style={{ fontWeight: 700, textAlign: 'right' }}>{t('prd.fees.articles')}</td><td className="num" style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{money(quoteTotal)} {form.devise}</td></tr></tfoot>
              </table>
            </div>
          )}
          {form.quoteRequestSupplierId && (
            <>
              <FeesEditor value={form.frais} onChange={(frais) => setForm(f => ({ ...f, frais }))} feeTypes={feeTypes} devise={form.devise} money={money} t={t} />
              <div style={{ textAlign: 'right', fontWeight: 800, fontSize: 14, marginBottom: 10 }}>{t('prd.fees.grandTotal')} : {money(quoteTotal + feesTotal(form.frais))} {form.devise}</div>
            </>
          )}
          <button type="submit" className="btn btn-primary" disabled={!form.quoteRequestSupplierId || quoteTotal <= 0}>{t('prd.saveQuote')}</button>
        </form>
      )}
    </section>
  );
}

// Couleurs par statut de réception (non reçue / partielle / complète / soldée).
const RECEPTION_STATUT_COLORS = {
  non_receptionnee: { bg: 'var(--color-hover)', fg: 'var(--color-text-muted)' },
  partielle: { bg: 'var(--status-amber-bg,#fef3c7)', fg: 'var(--status-amber-fg,#b45309)' },
  complete: { bg: 'var(--status-green-bg,#dcfce7)', fg: 'var(--status-green-fg,#15803d)' },
  soldee: { bg: 'var(--status-blue-bg,#dbeafe)', fg: 'var(--status-blue-fg,#1d4ed8)' },
};

function Recap({ label, value, strong, warn }) {
  return (
    <div style={{ minWidth: 120 }}>
      <div className="muted" style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '.03em' }}>{label}</div>
      <div style={{ fontSize: 16, fontWeight: strong ? 800 : 600, color: warn ? 'var(--status-amber-fg,#b45309)' : undefined }}>{value}</div>
    </div>
  );
}

// Réception partielle : registre de livraisons. On ne modifie jamais le bon de commande ; on trace
// les quantités réellement reçues par ligne (avec motif d'écart), d'où se déduit le montant à
// facturer (Σ quantité reçue × prix du BC). Saisie par le demandeur ou le service achat.
function ReceptionSection({ pr, canReceive, guarded, confirm }) {
  const { t, lang } = useI18n();
  const { money, step } = useAchatFormat();
  const rec = pr.reception || { lignes: [], receptions: [], statut: 'non_receptionnee', devise: pr.devise };
  const [motifs, setMotifs] = useState([]);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [comment, setComment] = useState('');
  const [qte, setQte] = useState({});
  const [motif, setMotif] = useState({});
  const [saving, setSaving] = useState(false);
  const [solderOpen, setSolderOpen] = useState(false);
  const [soldeMotif, setSoldeMotif] = useState('');
  const dtfmt = (d) => (d ? new Date(d).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR') : '');

  useEffect(() => { client.get('/purchase-requests/reception-motifs?actifs=true').then(r => setMotifs(r.data)).catch(() => {}); }, []);

  const c = RECEPTION_STATUT_COLORS[rec.statut] || {};
  const anyReste = rec.lignes.some(l => l.reste > 0);
  // Réception excédentaire autorisée mais justifiée : si une ligne saisie dépasse la quantité
  // commandée (cumul), un motif d'écart est requis (même règle que le serveur).
  const surplusNeedsMotif = rec.lignes.some(l => {
    const saisi = Number(qte[l.line_id]) || 0;
    if (saisi <= 0) return false;
    return (l.quantite_recue + saisi) > l.quantite_commandee + 1e-6 && !motif[l.line_id];
  });

  async function save() {
    const lignes = rec.lignes
      .filter(l => Number(qte[l.line_id]) > 0)
      .map(l => ({ purchase_request_line_id: l.line_id, quantite_recue: Number(qte[l.line_id]), motif_id: motif[l.line_id] || null }));
    if (lignes.length === 0) return;
    setSaving(true);
    const ok = await guarded(() => client.post(`/purchase-requests/${pr.id}/receptions`, { date_reception: date, commentaire: comment, lignes }), t('prd.reception.saved'));
    setSaving(false);
    if (ok) { setOpen(false); setQte({}); setMotif({}); setComment(''); }
  }

  async function removeReception(id) {
    if (!(await confirm(t('prd.reception.deleteConfirm'), { danger: true }))) return;
    await guarded(() => client.delete(`/purchase-requests/${pr.id}/receptions/${id}`), t('prd.reception.deleted'));
  }

  async function solder() {
    if (!soldeMotif.trim()) return;
    const ok = await guarded(() => client.post(`/purchase-requests/${pr.id}/reception/solder`, { motif: soldeMotif.trim() }), t('prd.reception.soldeeToast'));
    if (ok) { setSolderOpen(false); setSoldeMotif(''); }
  }

  async function reopen() {
    if (!(await confirm(t('prd.reception.reopenConfirm')))) return;
    await guarded(() => client.post(`/purchase-requests/${pr.id}/reception/reopen`), t('prd.reception.reopenedToast'));
  }

  return (
    <section className="card">
      <h2>{t('prd.reception.title')}</h2>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <span className="badge" style={{ background: c.bg, color: c.fg }}>{t('prd.reception.statut.' + rec.statut)}</span>
        <Recap label={t('prd.reception.montantCommande')} value={`${money(rec.montant_commande)} ${rec.devise}`} />
        <Recap label={t('prd.reception.montantFacturer')} value={`${money(rec.montant_recu)} ${rec.devise}`} strong />
        {rec.ecart > 0 && <Recap label={t('prd.reception.ecart')} value={`${money(rec.ecart)} ${rec.devise}`} warn />}
        {rec.exces > 0 && <Recap label={t('prd.reception.exces')} value={`${money(rec.exces)} ${rec.devise}`} warn />}
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr>
            <th>{t('prd.reception.article')}</th>
            <th style={{ textAlign: 'right' }}>{t('prd.reception.commande')}</th>
            <th style={{ textAlign: 'right' }}>{t('prd.reception.recu')}</th>
            <th style={{ textAlign: 'right' }}>{t('prd.reception.reste')}</th>
            <th style={{ textAlign: 'right' }}>{t('prd.reception.puFacturer')}</th>
            <th style={{ textAlign: 'right' }}>{t('prd.reception.montantFacturer')}</th>
          </tr></thead>
          <tbody>
            {rec.lignes.map(l => (
              <tr key={l.line_id}>
                <td>{l.designation}</td>
                <td style={{ textAlign: 'right' }}>{fmtQty(l.quantite_commandee)} {l.unite}</td>
                <td style={{ textAlign: 'right', color: l.quantite_exces > 0 ? 'var(--status-red-fg,#b4232e)' : undefined }}>
                  {fmtQty(l.quantite_recue)} {l.unite}{l.quantite_exces > 0 ? ` (+${fmtQty(l.quantite_exces)})` : ''}
                </td>
                <td style={{ textAlign: 'right', color: l.reste > 0 ? 'var(--status-amber-fg,#b45309)' : undefined }}>{fmtQty(l.reste)} {l.unite}</td>
                <td style={{ textAlign: 'right' }}>{money(l.prix_unitaire)}</td>
                <td style={{ textAlign: 'right' }}>{money(l.montant_recu)}</td>
              </tr>
            ))}
            {rec.lignes.length === 0 && <tr><td colSpan={6} className="empty-row">{t('prd.reception.noLines')}</td></tr>}
          </tbody>
        </table>
      </div>

      {rec.statut === 'soldee' && (
        <div className="alert" style={{ marginTop: 12, background: 'var(--status-blue-bg,#dbeafe)', color: 'var(--status-blue-fg,#1d4ed8)', display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <span>
            <strong>{t('prd.reception.statut.soldee')}</strong> — {dtfmt(rec.soldee_at)}{rec.soldee_by_nom ? ` · ${rec.soldee_by_nom}` : ''}
            {rec.solde_motif ? ` — ${rec.solde_motif}` : ''}. {t('prd.reception.soldeeFinal', { montant: `${money(rec.montant_recu)} ${rec.devise}` })}
          </span>
          {canReceive && <button className="btn btn-secondary btn-sm" onClick={reopen}>{t('prd.reception.reopen')}</button>}
        </div>
      )}

      {canReceive && rec.statut !== 'soldee' && (
        <div style={{ marginTop: 12 }}>
          {!open && !solderOpen && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-primary" onClick={() => setOpen(true)}>{t('prd.reception.add')}</button>
              {anyReste && <button className="btn btn-secondary" onClick={() => setSolderOpen(true)}>{t('prd.reception.solder')}</button>}
            </div>
          )}
          {solderOpen && (
            <div className="card" style={{ background: 'var(--color-hover)' }}>
              <label className="field">{t('prd.reception.soldeMotif')}
                <input value={soldeMotif} onChange={e => setSoldeMotif(e.target.value)} placeholder={t('prd.reception.soldeMotifPlaceholder')} />
              </label>
              <p className="muted" style={{ fontSize: 12 }}>{t('prd.reception.soldeHint', { montant: `${money(rec.montant_recu)} ${rec.devise}` })}</p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-primary" disabled={!soldeMotif.trim()} onClick={solder}>{t('prd.reception.solderConfirm')}</button>
                <button className="btn btn-secondary" onClick={() => { setSolderOpen(false); setSoldeMotif(''); }}>{t('common.cancel')}</button>
              </div>
            </div>
          )}
          {open && (
            <div className="card" style={{ background: 'var(--color-hover)' }}>
              <label className="field" style={{ maxWidth: 200 }}>{t('prd.reception.date')}
                <input type="date" value={date} onChange={e => setDate(e.target.value)} />
              </label>
              <div className="table-wrap" style={{ marginTop: 10 }}>
                <table>
                  <thead><tr>
                    <th>{t('prd.reception.article')}</th>
                    <th style={{ textAlign: 'right' }}>{t('prd.reception.commande')}</th>
                    <th style={{ width: 140 }}>{t('prd.reception.qteRecue')}</th>
                    <th style={{ textAlign: 'right' }}>{t('prd.reception.ecart')}</th>
                    <th style={{ width: 210 }}>{t('prd.reception.motif')}</th>
                  </tr></thead>
                  <tbody>
                    {rec.lignes.map(l => {
                      const saisi = Number(qte[l.line_id]) || 0;
                      const ecartLigne = Number((l.reste - saisi).toFixed(2));
                      const enExces = (l.quantite_recue + saisi) > l.quantite_commandee + 1e-6;
                      const motifManquant = enExces && !motif[l.line_id];
                      return (
                      <tr key={l.line_id}>
                        <td>{l.designation}</td>
                        <td style={{ textAlign: 'right' }}>{fmtQty(l.quantite_commandee)} {l.unite}</td>
                        <td><input type="number" min="0" step={step} value={qte[l.line_id] ?? ''} onChange={e => setQte(p => ({ ...p, [l.line_id]: e.target.value }))} style={{ width: 120 }} /></td>
                        <td style={{ textAlign: 'right', fontWeight: 600, color: ecartLigne < 0 ? 'var(--status-red-fg,#b4232e)' : ecartLigne > 0 ? 'var(--status-amber-fg,#b45309)' : 'var(--status-green-fg,#15803d)' }}>{fmtQty(ecartLigne)} {l.unite}</td>
                        <td>
                          <select value={motif[l.line_id] || ''} onChange={e => setMotif(p => ({ ...p, [l.line_id]: e.target.value }))} style={motifManquant ? { borderColor: 'var(--status-red-fg,#b4232e)' } : undefined}>
                            <option value="">{t('prd.reception.motifNone')}</option>
                            {motifs.map(m => <option key={m.id} value={m.id}>{m.libelle}</option>)}
                          </select>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <textarea placeholder={t('prd.reception.commentPlaceholder')} value={comment} onChange={e => setComment(e.target.value)} style={{ display: 'block', width: '100%', margin: '10px 0' }} />
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-primary" disabled={saving || surplusNeedsMotif} onClick={save}>{saving ? t('common.saving') : t('prd.reception.record')}</button>
                <button className="btn btn-secondary" onClick={() => { setOpen(false); setQte({}); setMotif({}); }}>{t('common.cancel')}</button>
              </div>
              {surplusNeedsMotif && <p style={{ fontSize: 12, marginTop: 8, color: 'var(--status-red-fg,#b4232e)' }}>{t('prd.reception.excesMotifHint')}</p>}
              <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>{t('prd.reception.hint')}</p>
            </div>
          )}
        </div>
      )}

      {rec.receptions.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <h3 style={{ marginBottom: 6, fontSize: 15 }}>{t('prd.reception.history')}</h3>
          {rec.receptions.map(r => (
            <div key={r.id} className="card" style={{ padding: '10px 14px', marginBottom: 8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong>{dtfmt(r.date_reception)}</strong>
                <span className="muted" style={{ fontSize: 12, marginLeft: 'auto' }}>{r.created_by_nom || ''}</span>
                {canReceive && rec.statut !== 'soldee' && <button className="btn btn-danger btn-sm" onClick={() => removeReception(r.id)}>✕</button>}
              </div>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13 }}>
                {r.lignes.map((x, i) => (<li key={i}>{x.designation} : <strong>{fmtQty(x.quantite_recue)}</strong>{x.motif ? ` — ${x.motif}` : ''}{x.commentaire ? ` (${x.commentaire})` : ''}</li>))}
              </ul>
              {r.commentaire && <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>{r.commentaire}</div>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function PurchaseOrderSection({ po, fees = [], canSend }) {
  const { t } = useI18n();
  const { money } = useAchatFormat();
  const montantFrais = Number(po.montant_frais || 0);
  const grandTotal = Number(po.montant || 0) + montantFrais;
  const [sending, setSending] = useState(false);
  const [needEmail, setNeedEmail] = useState(false);
  const [email, setEmail] = useState('');
  const [result, setResult] = useState(null); // { ok, message }

  async function send() {
    const e = email.trim();
    setSending(true);
    setResult(null);
    try {
      const res = await client.post(`/purchase-orders/${po.id}/send`, e ? { email: e } : {});
      setResult({ ok: true, message: t('prd.poSentTo', { to: res.data.to }) });
      setNeedEmail(false);
    } catch (err) {
      // 400 = le fournisseur n'a pas d'email : on propose la saisie.
      if (err.response?.status === 400) setNeedEmail(true);
      setResult({ ok: false, message: err.response?.data?.error || t('prd.sendFailed') });
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="card">
      <h2>{t('prd.po')}</h2>
      <p style={{ marginBottom: 6 }}><strong>{po.numero}</strong></p>
      {montantFrais > 0 ? (
        <div style={{ maxWidth: 420, marginBottom: 10, fontSize: 13 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0' }}><span>{t('prd.fees.articles')}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{money(po.montant)} {po.devise}</span></div>
          {fees.map((f, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', color: 'var(--color-text-muted)' }}><span style={{ paddingLeft: 12 }}>{f.libelle}</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{money(f.montant)} {po.devise}</span></div>
          ))}
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0 0', marginTop: 4, borderTop: '1px solid var(--color-border)', fontWeight: 800 }}>
            <span>{t('prd.fees.grandTotal')}</span><span style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--status-blue-fg)' }}>{money(grandTotal)} {po.devise}</span>
          </div>
        </div>
      ) : (
        <p style={{ marginTop: 0 }}>{money(po.montant)} {po.devise}</p>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn btn-secondary" onClick={() => openAuthenticatedFile(`/purchase-orders/${po.id}/pdf`)}>
          {t('prd.viewPdf')}
        </button>
        {canSend && (
          <button className="btn btn-primary" disabled={sending} onClick={send}>
            {sending ? t('prd.sending') : t('prd.sendToSupplier')}
          </button>
        )}
      </div>
      {needEmail && (
        <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="email" placeholder={t('prd.supplierEmail')} value={email} onChange={e => setEmail(e.target.value)}
            style={{ flex: '1 1 240px', maxWidth: 320 }} />
          <button className="btn btn-primary btn-sm" disabled={sending || !email.trim()} onClick={send}>{t('prd.send')}</button>
        </div>
      )}
      {result && (
        <div className={`alert ${result.ok ? 'alert-success' : 'alert-danger'}`} style={{ marginTop: 12, marginBottom: 0 }}>
          {result.message}
        </div>
      )}
    </section>
  );
}

function ValidationSection({ pr, refresh, showToast, steps = [] }) {
  const { user } = useAuth();
  const { t } = useI18n();
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(null); // 'validate' | 'reject' | 'complement' | null
  const [msg, setMsg] = useState(null);   // { type, text } — retour affiché sous les boutons
  const [complement, setComplement] = useState(false); // panneau « renvoyer pour complément »
  const [targetStep, setTargetStep] = useState('');

  // Le rôle requis vient de la configuration réelle de l'étape (pr.current_step_role, renvoyée par
  // l'API), jamais d'une copie figée côté front — sinon éditer le workflow n'aurait aucun effet visible ici.
  // Phase de traitement achat AVANT sélection d'un devis : pas de validation ici, mais le service
  // achat peut renvoyer pour complément une demande incomplète.
  // 'devis_en_cours' AVEC un devis déjà retenu = état piégé : on propose la validation directe de
  // l'étape achat (le serveur normalise la sélection avant d'avancer). Sans devis retenu, on reste en
  // phase de traitement (seul le renvoi pour complément est proposé, après avoir retenu un devis).
  const hasSelectedQuote = (pr.quotes || []).some(q => q.selectionne);
  const isProcessing = ['soumise', 'en_analyse_achat'].includes(pr.status) || (pr.status === 'devis_en_cours' && !hasSelectedQuote);
  let requiredRole = null;
  if (pr.status === 'en_attente_validation_besoin') requiredRole = 'validateur_besoin';
  else if (pr.status === 'devis_selectionne') requiredRole = 'service_achat';
  else if (pr.status === 'en_validation') requiredRole = pr.current_step_role;
  else if (pr.status === 'en_validation_dga') requiredRole = 'validateur_besoin';
  else if (['soumise', 'en_analyse_achat', 'devis_en_cours'].includes(pr.status)) requiredRole = 'service_achat';

  if (!requiredRole || !hasRoleOnEntity(user, requiredRole, pr.entity_id)) return null;
  const canReject = pr.status === 'en_validation' || pr.status === 'en_attente_validation_besoin' || pr.status === 'en_validation_dga';

  // Étapes AMONT sélectionnables pour un renvoi pour complément (ordre inférieur à l'étape courante,
  // hors étapes système/BC). L'ordre courant dépend du statut (le circuit est semi-codé en dur).
  const byCode = (c) => steps.find(s => s.code === c);
  let currentOrdre = null;
  if (pr.status === 'en_validation') currentOrdre = steps.find(s => s.code === pr.current_step_code)?.ordre ?? null;
  else if (pr.status === 'en_validation_dga') currentOrdre = byCode('validation_dga')?.ordre ?? Infinity;
  else if (pr.status === 'devis_selectionne') currentOrdre = byCode('validation_achat')?.ordre ?? null;
  else if (pr.status === 'en_attente_validation_besoin') currentOrdre = byCode('expression_besoin')?.ordre ?? null;
  else if (['soumise', 'en_analyse_achat'].includes(pr.status)) currentOrdre = byCode('analyse_achat')?.ordre ?? null;
  else if (pr.status === 'devis_en_cours') currentOrdre = byCode('devis')?.ordre ?? null;
  const targets = (currentOrdre == null) ? []
    : steps.filter(s => s.ordre < currentOrdre && s.role_code_requis && !['generation_bc', 'validation_dga'].includes(s.code))
      .sort((a, b) => a.ordre - b.ordre);
  const canRequestChanges = targets.length > 0;

  // Retour visuel local + anti double-clic : les boutons sont désactivés pendant l'appel.
  async function act(kind) {
    if (busy) return;
    if (kind === 'complement' && (!targetStep || !comment.trim())) {
      setMsg({ type: 'error', text: t('prd.complementNeed') });
      return;
    }
    const path = kind === 'reject' ? 'reject-step' : kind === 'complement' ? 'request-changes' : 'validate-step';
    const successText = kind === 'reject' ? t('prd.requestRejected') : kind === 'complement' ? t('prd.complementSent') : t('prd.stepValidated');
    setBusy(kind);
    setMsg(null);
    try {
      const body = kind === 'complement' ? { comment, targetStepCode: targetStep } : { comment };
      await client.post(`/purchase-requests/${pr.id}/${path}`, body);
      setMsg({ type: 'success', text: successText });
      showToast(successText);
      await refresh(); // le statut change : cette section peut alors disparaître (plus notre tour)
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.error || t('prd.genericError') });
    } finally {
      setBusy(null);
    }
  }

  const showComment = canReject || complement;
  return (
    <section className="card">
      <h2>{isProcessing ? t('prd.complementSectionTitle') : t('prd.validation')}</h2>
      {showComment && (
        <textarea placeholder={complement ? t('prd.complementPlaceholder') : t('prd.commentPlaceholder')} value={comment} onChange={e => setComment(e.target.value)}
          disabled={!!busy}
          style={{ display: 'block', width: '100%', marginBottom: 10 }} />
      )}
      {complement && (
        <label className="field" style={{ display: 'block', marginBottom: 10, maxWidth: 420 }}>
          {t('prd.complementTarget')}
          <select value={targetStep} onChange={e => setTargetStep(e.target.value)}>
            <option value="">{t('prd.complementTargetDots')}</option>
            {targets.map(s => <option key={s.code} value={s.code}>{s.nom}</option>)}
          </select>
        </label>
      )}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {complement ? (
          <>
            <button className="btn btn-primary" disabled={!!busy || !targetStep || !comment.trim()} onClick={() => act('complement')}>
              {busy === 'complement' ? t('prd.sending') : t('prd.complementSend')}
            </button>
            <button className="btn btn-secondary" disabled={!!busy} onClick={() => { setComplement(false); setTargetStep(''); }}>{t('common.cancel')}</button>
          </>
        ) : (
          <>
            {!isProcessing && (
              <button className="btn btn-primary" disabled={!!busy} onClick={() => act('validate')}>
                {busy === 'validate' ? t('prd.validating') : t('prd.validate')}
              </button>
            )}
            {canReject && (
              <button className="btn btn-danger" disabled={!!busy} onClick={() => act('reject')}>
                {busy === 'reject' ? t('prd.rejecting') : t('prd.reject')}
              </button>
            )}
            {canRequestChanges && (
              <button className="btn btn-secondary" disabled={!!busy} onClick={() => { setComplement(true); setMsg(null); }}>
                {t('prd.requestChanges')}
              </button>
            )}
          </>
        )}
      </div>
      {msg && (
        <div className={`alert ${msg.type === 'success' ? 'alert-success' : 'alert-danger'}`} style={{ marginTop: 12, marginBottom: 0 }}>
          {msg.text}
        </div>
      )}
    </section>
  );
}

function HistorySection({ prId }) {
  const { t, lang } = useI18n();
  const [history, setHistory] = useState([]);
  useEffect(() => { client.get(`/purchase-requests/${prId}/history`).then(res => setHistory(res.data)); }, [prId]);

  return (
    <section className="card">
      <h2>{t('prd.history')}</h2>
      <ul style={{ margin: 0, paddingLeft: 18 }}>
        {history.map(h => (
          <li key={h.id} style={{ fontSize: 13, marginBottom: 4 }}>
            <span style={{ color: 'var(--color-text-muted)' }}>{new Date(h.created_at).toLocaleString(lang === 'en' ? 'en-US' : 'fr-FR')}</span>
            {' — '}<strong>{h.action}</strong>
            {h.user_nom && ` ${t('prd.by')} ${h.user_prenom} ${h.user_nom}`}
            {h.details?.commentaire && ` : "${h.details.commentaire}"`}
          </li>
        ))}
        {history.length === 0 && <li className="empty-row" style={{ listStyle: 'none', marginLeft: -18 }}>{t('prd.noHistory')}</li>}
      </ul>
    </section>
  );
}
