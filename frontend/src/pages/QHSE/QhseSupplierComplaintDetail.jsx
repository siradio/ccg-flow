import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import QhseDeleteButton from './QhseDeleteButton';
import client from '../../api/client';
import QhseSubnav from './QhseSubnav';
import QhseSupplierSubnav from './QhseSupplierSubnav';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import { useConfirm } from '../../components/ConfirmProvider.jsx';
import { useI18n } from '../../i18n/I18nContext';

const WF = ['ouverte', 'investigation', 'reponse'];
const CATEGORIES = ['matiere_premiere', 'emballage', 'autre'];
const ACT_TYPES = ['corrective', 'preventive'];
const ACT_STATUTS = ['a_faire', 'en_cours', 'faite'];
const dstr = v => (v ? String(v).slice(0, 10) : '');

// Fiche réclamation fournisseur : en-tête (investigation, réponse fournisseur, statut) + actions +
// envoi au fournisseur par e-mail + clôture.
export default function QhseSupplierComplaintDetail() {
  const { id } = useParams();
  const { t } = useI18n();
  const { user } = useAuth();
  const confirm = useConfirm();
  const canEdit = hasSubModuleLevel(user, 'qhse.supplier_complaints', 'ajout');
  const canClose = hasSubModuleLevel(user, 'qhse.supplier_complaints', 'edition');
  const [c, setC] = useState(null);
  const [suppliers, setSuppliers] = useState([]);
  const [severities, setSeverities] = useState([]);
  const [hdr, setHdr] = useState({});
  const [actions, setActions] = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [sending, setSending] = useState(false);

  const apply = d => {
    setC(d);
    setHdr({
      date_reclamation: dstr(d.date_reclamation), supplier_id: d.supplier_id || '', categorie: d.categorie || 'matiere_premiere',
      canal: d.canal || '', type_reclamation: d.type_reclamation || '', severity_id: d.severity_id || '',
      numero_lot: d.numero_lot || '', quantite_concernee: d.quantite_concernee || '', description: d.description || '',
      investigation: d.investigation || '', reponse_fournisseur: d.reponse_fournisseur || '', statut: d.statut || 'ouverte',
    });
    setActions((d.actions || []).map(a => ({ ...a, echeance: dstr(a.echeance), date_realisation: dstr(a.date_realisation) })));
  };
  useEffect(() => {
    client.get(`/qhse/supplier-complaints/${id}`).then(r => apply(r.data)).catch(() => {});
    client.get('/suppliers').then(r => setSuppliers(r.data)).catch(() => {});
    client.get('/qhse/referentials/nc-severities').then(r => setSeverities(r.data)).catch(() => {});
  }, [id]);

  const locked = c?.statut === 'cloturee';
  const setH = (k, v) => setHdr(p => ({ ...p, [k]: v }));
  const setA = (i, k, v) => setActions(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const addAction = () => setActions(rs => [...rs, { type_action: 'corrective', description: '', responsable: '', echeance: '', statut: 'a_faire', date_realisation: '' }]);
  const flash = m => { setMsg(m); setErr(''); };
  const fail = e => { setErr(e.response?.data?.error || t('rh.saveError')); setMsg(''); };

  const saveHeader = () => client.put(`/qhse/supplier-complaints/${id}`, hdr).then(r => { apply(r.data); flash(t('qhse.ana.saved')); }).catch(fail);
  const saveActions = () => client.put(`/qhse/supplier-complaints/${id}/actions`, { actions }).then(r => { apply(r.data); flash(t('qhse.ana.saved')); }).catch(fail);
  const close = () => client.post(`/qhse/supplier-complaints/${id}/close`).then(r => { apply(r.data); flash(t('qhse.cmp.closed')); }).catch(fail);

  const email = (c?.contact_email || '').trim();
  async function sendEmail() {
    setErr(''); setMsg('');
    if (!email) { setErr(t('qhse.scmp.noEmail')); return; }
    if (!(await confirm(t('qhse.scmp.sendConfirm', { email }), { confirmLabel: t('qhse.scmp.sendBtn') }))) return;
    setSending(true);
    try { const r = await client.post(`/qhse/supplier-complaints/${id}/send-email`); apply(r.data); flash(t('qhse.scmp.sent', { email })); }
    catch (e) { fail(e); }
    finally { setSending(false); }
  }

  if (!c) return <div><QhseSubnav /><QhseSupplierSubnav /><p style={{ padding: 16 }}>{t('common.loading') || '…'}</p></div>;
  return (
    <div>
      <QhseSubnav />
      <QhseSupplierSubnav />
      <h1 className="page-title">{c.numero} · {c.supplier_nom || ''}</h1>
      <div style={{ margin: '-6px 0 10px' }}><QhseDeleteButton sub="qhse.supplier_complaints" path={`/qhse/supplier-complaints/${id}`} backTo="/qhse/fournisseurs/reclamations" label="Supprimer la réclamation" /></div>
      <div style={{ marginBottom: 12 }}>
        <span className="muted">{t('qhse.cmpstatut.' + c.statut)}</span>
        {c.entite_code ? <span className="muted"> · {c.entite_code}</span> : null}
        {c.nc_numero ? <span className="muted"> · NC {c.nc_numero}</span> : null}
        {c.email_envoye_at ? <span className="muted"> · {t('qhse.scmp.sentOn', { email: c.email_to || '', when: dstr(c.email_envoye_at) })}</span> : null}
      </div>
      {err && <div className="alert alert-danger" style={{ maxWidth: 780 }}>{err}</div>}
      {msg && <div className="alert" style={{ maxWidth: 780 }}>{msg}</div>}

      <div className="card" style={{ maxWidth: 780, marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>{t('qhse.cmp.secEnreg')}</h3>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <label className="field" style={{ flex: '2 1 220px' }}>{t('qhse.scmp.supplier')}
            <select value={hdr.supplier_id} disabled={locked} onChange={e => setH('supplier_id', e.target.value)}>
              <option value="">—</option>{suppliers.map(s => <option key={s.id} value={s.id}>{s.nom}</option>)}
            </select></label>
          <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.cmp.date')}<input type="date" value={hdr.date_reclamation} disabled={locked} onChange={e => setH('date_reclamation', e.target.value)} /></label>
          <label className="field" style={{ flex: '1 1 160px' }}>{t('qhse.scmp.categorie')}
            <select value={hdr.categorie} disabled={locked} onChange={e => setH('categorie', e.target.value)}>
              {CATEGORIES.map(x => <option key={x} value={x}>{t('qhse.scmpcat.' + x)}</option>)}
            </select></label>
        </div>
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
          <label className="field" style={{ flex: '1 1 180px' }}>{t('qhse.cmp.type')}<input value={hdr.type_reclamation} disabled={locked} onChange={e => setH('type_reclamation', e.target.value)} /></label>
          <label className="field" style={{ flex: '1 1 140px' }}>{t('qhse.nc.gravite')}
            <select value={hdr.severity_id} disabled={locked} onChange={e => setH('severity_id', e.target.value)}>
              <option value="">—</option>{severities.map(x => <option key={x.id} value={x.id}>{x.libelle}</option>)}
            </select></label>
          <label className="field" style={{ flex: '1 1 130px' }}>{t('qhse.ana.lot')}<input value={hdr.numero_lot} disabled={locked} onChange={e => setH('numero_lot', e.target.value)} /></label>
          <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.ana.statut')}
            <select value={hdr.statut} disabled={locked} onChange={e => setH('statut', e.target.value)}>
              {WF.map(s => <option key={s} value={s}>{t('qhse.cmpstatut.' + s)}</option>)}
            </select></label>
        </div>
        <label className="field">{t('qhse.cmp.quantite')}<input value={hdr.quantite_concernee} disabled={locked} onChange={e => setH('quantite_concernee', e.target.value)} /></label>
        <label className="field">{t('qhse.cmp.description')}<textarea rows={2} value={hdr.description} disabled={locked} onChange={e => setH('description', e.target.value)} /></label>
        <label className="field">{t('qhse.cmp.investigation')}<textarea rows={3} value={hdr.investigation} disabled={locked} onChange={e => setH('investigation', e.target.value)} /></label>
        <label className="field">{t('qhse.scmp.reponse')}<textarea rows={3} value={hdr.reponse_fournisseur} disabled={locked} onChange={e => setH('reponse_fournisseur', e.target.value)} /></label>
        {!locked && canEdit && <div><button className="btn btn-primary" onClick={saveHeader}>{t('qhse.ana.save')}</button></div>}
      </div>

      {/* Envoi au fournisseur */}
      {canEdit && (
        <div className="card" style={{ maxWidth: 780, marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>{t('qhse.scmp.secEmail')}</h3>
          {email
            ? <p className="muted" style={{ marginTop: 0 }}>{t('qhse.scmp.emailTo', { email })}</p>
            : <div className="alert alert-danger" style={{ marginTop: 0 }}>{t('qhse.scmp.noEmail')}</div>}
          <button className="btn btn-primary" disabled={!email || sending} onClick={sendEmail}>
            {sending ? t('qhse.scmp.sending') : (c.email_envoye_at ? t('qhse.scmp.resend') : t('qhse.scmp.sendBtn'))}
          </button>
        </div>
      )}

      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>{t('qhse.cmp.secActions')}</h3>
        <div className="table-wrap"><table><thead><tr>
          <th>{t('qhse.nc.type')}</th><th>{t('qhse.nc.action')}</th><th>{t('qhse.nc.responsable')}</th>
          <th>{t('qhse.nc.echeance')}</th><th>{t('qhse.ana.statut')}</th><th>{t('qhse.nc.realisation')}</th><th></th>
        </tr></thead><tbody>
          {actions.map((a, i) => (
            <tr key={i}>
              <td><select value={a.type_action || ''} disabled={locked} onChange={e => setA(i, 'type_action', e.target.value)}>
                {ACT_TYPES.map(x => <option key={x} value={x}>{t('qhse.acttype.' + x)}</option>)}</select></td>
              <td><input style={{ width: '100%', minWidth: 220 }} value={a.description || ''} disabled={locked} onChange={e => setA(i, 'description', e.target.value)} /></td>
              <td><input style={{ width: 110 }} value={a.responsable || ''} disabled={locked} onChange={e => setA(i, 'responsable', e.target.value)} /></td>
              <td><input type="date" value={a.echeance || ''} disabled={locked} onChange={e => setA(i, 'echeance', e.target.value)} /></td>
              <td><select value={a.statut || 'a_faire'} disabled={locked} onChange={e => setA(i, 'statut', e.target.value)}>
                {ACT_STATUTS.map(x => <option key={x} value={x}>{t('qhse.actstatut.' + x)}</option>)}</select></td>
              <td><input type="date" value={a.date_realisation || ''} disabled={locked} onChange={e => setA(i, 'date_realisation', e.target.value)} /></td>
              <td>{!locked && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActions(rs => rs.filter((_, j) => j !== i))}>✕</button>}</td>
            </tr>
          ))}
          {actions.length === 0 && <tr><td colSpan={7} className="empty-row">{t('qhse.nc.noAction')}</td></tr>}
        </tbody></table></div>
        {!locked && canEdit && <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={addAction}>+ {t('qhse.nc.addAction')}</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={saveActions}>{t('qhse.ana.save')}</button>
        </div>}
      </div>

      {!locked && canClose && <button className="btn btn-secondary" onClick={close}>{t('qhse.cmp.close')}</button>}
      <p style={{ marginTop: 14 }}><Link to="/qhse/fournisseurs/reclamations">← {t('qhse.ana.backList')}</Link></p>
    </div>
  );
}
