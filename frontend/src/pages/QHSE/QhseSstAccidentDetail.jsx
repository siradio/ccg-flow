import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import client from '../../api/client';
import QhseSubnav from './QhseSubnav';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import { useI18n } from '../../i18n/I18nContext';

const TYPES = ['accident_arret', 'accident_sans_arret', 'presque_accident', 'situation_dangereuse'];
const NATURES = ['accident_travail', 'incident_sans_blessure', 'exposition_produit', 'presqu_accident', 'autre'];
const WF = ['declare', 'enquete'];
const ACT_STATUTS = ['a_faire', 'en_cours', 'faite'];
const dstr = v => (v ? String(v).slice(0, 10) : '');
const bstr = v => (v === true ? 'true' : v === false ? 'false' : '');

async function openAuthenticatedFile(path) {
  const res = await client.get(path, { responseType: 'blob' });
  const url = URL.createObjectURL(res.data);
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export default function QhseSstAccidentDetail() {
  const { id } = useParams();
  const { t } = useI18n();
  const { user } = useAuth();
  const canClose = hasSubModuleLevel(user, 'qhse.sst_accidents', 'edition');
  const [a, setA] = useState(null);
  const [bus, setBus] = useState([]);
  const [hdr, setHdr] = useState({});
  const [actions, setActions] = useState([]);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const apply = d => {
    setA(d);
    setHdr({
      // En-tête & événement
      date_emission: dstr(d.date_emission), date_evenement: dstr(d.date_evenement), heure_evenement: d.heure_evenement || '',
      type_evenement: d.type_evenement || 'presque_accident', nature_evenement: d.nature_evenement || '', nature_autre: d.nature_autre || '',
      business_unit_id: d.business_unit_id || '', unite_travail: d.unite_travail || '', lieu: d.lieu || '', statut: d.statut || 'declare',
      // 1. Identification
      personne_nom: d.personne_nom || '', personne_fonction: d.personne_fonction || '', personne_matricule: d.personne_matricule || '', personne_sexe: d.personne_sexe || '',
      // 3. Description
      description: d.description || '', tache_en_cours: d.tache_en_cours || '', equipement_implique: d.equipement_implique || '',
      // 4. Conséquences
      blessure: bstr(d.blessure), partie_corps: d.partie_corps || '', type_lesion: d.type_lesion || '',
      exposition_chimique: bstr(d.exposition_chimique), produit_expose: d.produit_expose || '',
      dommage_materiel: bstr(d.dommage_materiel), dommage_description: d.dommage_description || '',
      // 5. Premiers secours
      mesures_immediates: d.mesures_immediates || '', premiers_soins_par: d.premiers_soins_par || '',
      transfert_medical: bstr(d.transfert_medical), transfert_lieu: d.transfert_lieu || '',
      repos_guerison: bstr(d.repos_guerison), jours_perdus: d.jours_perdus ?? '',
      // 6. Causes
      cause_directe: d.cause_directe || '', cause_racine: d.cause_racine || '', enquete: d.enquete || '', causes: d.causes || '',
      // 7. Validation (nom + date + e-mail pour l'envoi du rapport)
      declarant_nom: d.declarant_nom || '', declarant_date: dstr(d.declarant_date), declarant_email: d.declarant_email || '',
      chef_service_nom: d.chef_service_nom || '', chef_service_date: dstr(d.chef_service_date), chef_service_email: d.chef_service_email || '',
      responsable_hse_nom: d.responsable_hse_nom || '', responsable_hse_date: dstr(d.responsable_hse_date), responsable_hse_email: d.responsable_hse_email || '',
      direction_rh_nom: d.direction_rh_nom || '', direction_rh_date: dstr(d.direction_rh_date), direction_rh_email: d.direction_rh_email || '',
    });
    setActions((d.actions || []).map(x => ({ ...x, echeance: dstr(x.echeance), date_realisation: dstr(x.date_realisation) })));
  };
  useEffect(() => {
    client.get(`/qhse/sst/accidents/${id}`).then(r => apply(r.data)).catch(() => {});
    client.get('/business-units').then(r => setBus(r.data)).catch(() => {});
  }, [id]);

  const locked = a?.statut === 'cloture';
  const setH = (k, v) => setHdr(p => ({ ...p, [k]: v }));
  const setAc = (i, k, v) => setActions(rs => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const addAction = () => setActions(rs => [...rs, { type_action: '', description: '', responsable: '', echeance: '', statut: 'a_faire', date_realisation: '' }]);
  const flash = m => { setMsg(m); setErr(''); };
  const fail = e => { setErr(e.response?.data?.error || t('rh.saveError')); setMsg(''); };

  const saveHeader = () => client.put(`/qhse/sst/accidents/${id}`, hdr).then(r => { apply(r.data); flash(t('qhse.ana.saved')); }).catch(fail);

  // Envoi du rapport (PDF CQ-ER 001) par e-mail aux responsables renseignés. On enregistre d'abord la
  // fiche pour garantir que les e-mails saisis sont bien persistés côté serveur avant l'envoi.
  async function sendReport() {
    const emails = [hdr.declarant_email, hdr.chef_service_email, hdr.responsable_hse_email, hdr.direction_rh_email].map(e => (e || '').trim()).filter(Boolean);
    if (!emails.length) { setErr(t('qhse.ssta.reportNoEmail')); setMsg(''); return; }
    if (!window.confirm(t('qhse.ssta.reportConfirm'))) return;
    try {
      if (!locked) await client.put(`/qhse/sst/accidents/${id}`, hdr);
      const r = await client.post(`/qhse/sst/accidents/${id}/report`);
      apply((await client.get(`/qhse/sst/accidents/${id}`)).data);
      flash(`${t('qhse.ssta.reportSent')} ${(r.data.recipients || []).join(', ')}`);
    } catch (e) { fail(e); }
  }
  const saveActions = () => client.put(`/qhse/sst/accidents/${id}/actions`, { actions }).then(r => { apply(r.data); flash(t('qhse.ana.saved')); }).catch(fail);
  const close = () => client.post(`/qhse/sst/accidents/${id}/close`).then(r => { apply(r.data); flash(t('qhse.ssta.closed')); }).catch(fail);

  // Champs communs
  const field = (key, label, { type = 'text', flex = '1 1 180px', rows } = {}) => (
    <label className="field" style={{ flex }}>{label}
      {rows
        ? <textarea rows={rows} value={hdr[key] ?? ''} disabled={locked} onChange={e => setH(key, e.target.value)} />
        : <input type={type} value={hdr[key] ?? ''} disabled={locked} onChange={e => setH(key, e.target.value)} />}
    </label>
  );
  const ouiNon = (key, label, flex = '1 1 180px') => (
    <label className="field" style={{ flex }}>{label}
      <select value={hdr[key] ?? ''} disabled={locked} onChange={e => setH(key, e.target.value)}>
        <option value="">—</option><option value="true">{t('common.yes') || 'Oui'}</option><option value="false">{t('common.no') || 'Non'}</option>
      </select>
    </label>
  );

  if (!a) return <div><QhseSubnav /><p style={{ padding: 16 }}>{t('common.loading') || '…'}</p></div>;
  const row = { display: 'flex', gap: 12, flexWrap: 'wrap' };
  return (
    <div>
      <QhseSubnav />
      <h1 className="page-title">{a.numero} · {t('qhse.ssttype.' + a.type_evenement)}</h1>
      <div style={{ marginBottom: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <span className="muted">{t('qhse.sstastatut.' + a.statut)}</span>{a.entite_code ? <span className="muted">· {a.entite_code}</span> : null}
        <button className="btn btn-secondary btn-sm" onClick={() => openAuthenticatedFile(`/qhse/sst/accidents/${id}/pdf`)}>{t('qhse.ssta.pdf')}</button>
        <button className="btn btn-primary btn-sm" onClick={sendReport}>{t('qhse.ssta.sendReport')}</button>
        {a.rapport_envoye_at && <span className="muted" style={{ fontSize: 12 }}>{t('qhse.ssta.reportLast')} {dstr(a.rapport_envoye_at)}</span>}
      </div>
      <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>{t('qhse.ssta.confidHint')}</p>
      {err && <div className="alert alert-danger" style={{ maxWidth: 820 }}>{err}</div>}
      {msg && <div className="alert" style={{ maxWidth: 820 }}>{msg}</div>}

      <div className="card" style={{ maxWidth: 820, marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>{t('qhse.ssta.secInfo')}</h3>
        <div style={row}>
          {field('date_emission', t('qhse.ssta.dateEmission'), { type: 'date', flex: '1 1 150px' })}
          {field('date_evenement', t('qhse.ssta.date'), { type: 'date', flex: '1 1 150px' })}
          {field('heure_evenement', t('qhse.ssta.heure'), { flex: '1 1 110px' })}
        </div>
        <div style={row}>
          <label className="field" style={{ flex: '1 1 140px' }}>BU<select value={hdr.business_unit_id} disabled={locked} onChange={e => setH('business_unit_id', e.target.value)}><option value="">—</option>{bus.map(x => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></label>
          {field('unite_travail', t('qhse.sstr.unite'), { flex: '1 1 160px' })}
          {field('lieu', t('qhse.ssta.lieu'), { flex: '1 1 200px' })}
        </div>

        <h4 style={{ margin: '12px 0 4px' }}>{t('qhse.ssta.sec1')}</h4>
        <div style={row}>
          {field('personne_nom', t('qhse.ssta.personneNom'), { flex: '2 1 240px' })}
          {field('personne_fonction', t('qhse.ssta.fonction'), { flex: '1 1 180px' })}
        </div>
        <div style={row}>
          {field('personne_matricule', t('qhse.ssta.matricule'), { flex: '1 1 140px' })}
          <label className="field" style={{ flex: '1 1 120px' }}>{t('qhse.ssta.sexe')}
            <select value={hdr.personne_sexe} disabled={locked} onChange={e => setH('personne_sexe', e.target.value)}><option value="">—</option><option value="M">M</option><option value="F">F</option></select>
          </label>
        </div>

        <h4 style={{ margin: '12px 0 4px' }}>{t('qhse.ssta.sec2')}</h4>
        <div style={row}>
          <label className="field" style={{ flex: '2 1 240px' }}>{t('qhse.ssta.nature')}
            <select value={hdr.nature_evenement} disabled={locked} onChange={e => setH('nature_evenement', e.target.value)}><option value="">—</option>{NATURES.map(x => <option key={x} value={x}>{t('qhse.sstnature.' + x)}</option>)}</select>
          </label>
          {hdr.nature_evenement === 'autre' && field('nature_autre', t('qhse.ssta.natureAutre'), { flex: '2 1 200px' })}
          <label className="field" style={{ flex: '2 1 220px' }}>{t('qhse.ssta.classif')}
            <select value={hdr.type_evenement} disabled={locked} onChange={e => setH('type_evenement', e.target.value)}>{TYPES.map(x => <option key={x} value={x}>{t('qhse.ssttype.' + x)}</option>)}</select>
          </label>
          <label className="field" style={{ flex: '1 1 150px' }}>{t('qhse.ana.statut')}
            <select value={hdr.statut} disabled={locked} onChange={e => setH('statut', e.target.value)}>{WF.map(s => <option key={s} value={s}>{t('qhse.sstastatut.' + s)}</option>)}</select>
          </label>
        </div>
        {!locked && <div style={{ marginTop: 8 }}><button className="btn btn-primary" onClick={saveHeader}>{t('qhse.ana.save')}</button></div>}
      </div>

      <div className="card" style={{ maxWidth: 820, marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>{t('qhse.ssta.sec3')}</h3>
        {field('description', t('qhse.ssta.circonstances'), { rows: 2 })}
        {field('tache_en_cours', t('qhse.ssta.tache'), { rows: 2 })}
        {field('equipement_implique', t('qhse.ssta.equipement'), { flex: '1 1 100%' })}
        {!locked && <div style={{ marginTop: 8 }}><button className="btn btn-primary" onClick={saveHeader}>{t('qhse.ana.save')}</button></div>}
      </div>

      <div className="card" style={{ maxWidth: 820, marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>{t('qhse.ssta.sec4')}</h3>
        <div style={row}>{ouiNon('blessure', t('qhse.ssta.blessure'))}{field('partie_corps', t('qhse.ssta.partieCorps'), { flex: '2 1 220px' })}</div>
        {field('type_lesion', t('qhse.ssta.typeLesion'), { flex: '1 1 100%' })}
        <div style={row}>{ouiNon('exposition_chimique', t('qhse.ssta.expoChim'))}{field('produit_expose', t('qhse.ssta.produitExpose'), { flex: '2 1 220px' })}</div>
        <div style={row}>{ouiNon('dommage_materiel', t('qhse.ssta.dommage'))}{field('dommage_description', t('qhse.ssta.dommageDesc'), { flex: '2 1 240px' })}</div>
        {!locked && <div style={{ marginTop: 8 }}><button className="btn btn-primary" onClick={saveHeader}>{t('qhse.ana.save')}</button></div>}
      </div>

      <div className="card" style={{ maxWidth: 820, marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>{t('qhse.ssta.sec5')}</h3>
        {field('mesures_immediates', t('qhse.ssta.mesures'), { rows: 2 })}
        {field('premiers_soins_par', t('qhse.ssta.soinsPar'), { flex: '1 1 100%' })}
        <div style={row}>{ouiNon('transfert_medical', t('qhse.ssta.transfert'))}{field('transfert_lieu', t('qhse.ssta.transfertLieu'), { flex: '2 1 220px' })}</div>
        <div style={row}>{ouiNon('repos_guerison', t('qhse.ssta.repos'))}{field('jours_perdus', t('qhse.ssta.jours'), { type: 'number', flex: '1 1 140px' })}</div>
        {!locked && <div style={{ marginTop: 8 }}><button className="btn btn-primary" onClick={saveHeader}>{t('qhse.ana.save')}</button></div>}
      </div>

      <div className="card" style={{ maxWidth: 820, marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>{t('qhse.ssta.sec6')}</h3>
        {field('cause_directe', t('qhse.ssta.causeDirecte'), { rows: 2 })}
        {field('cause_racine', t('qhse.ssta.causeRacine'), { rows: 2 })}
        {field('enquete', t('qhse.ssta.enquete'), { rows: 2 })}
        {field('causes', t('qhse.ssta.causes'), { rows: 2 })}
        {!locked && <div style={{ marginTop: 8 }}><button className="btn btn-primary" onClick={saveHeader}>{t('qhse.ana.save')}</button></div>}
      </div>

      <div className="card" style={{ maxWidth: 820, marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>{t('qhse.ssta.sec7')}</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: 12 }}>{t('qhse.ssta.emailHint')}</p>
        <div style={row}>{field('declarant_nom', t('qhse.ssta.declarant'), { flex: '2 1 220px' })}{field('declarant_email', t('qhse.ssta.email'), { type: 'email', flex: '2 1 220px' })}{field('declarant_date', t('qhse.nc.date'), { type: 'date', flex: '1 1 140px' })}</div>
        <div style={row}>{field('chef_service_nom', t('qhse.ssta.chefService'), { flex: '2 1 220px' })}{field('chef_service_email', t('qhse.ssta.email'), { type: 'email', flex: '2 1 220px' })}{field('chef_service_date', t('qhse.nc.date'), { type: 'date', flex: '1 1 140px' })}</div>
        <div style={row}>{field('responsable_hse_nom', t('qhse.ssta.respHse'), { flex: '2 1 220px' })}{field('responsable_hse_email', t('qhse.ssta.email'), { type: 'email', flex: '2 1 220px' })}{field('responsable_hse_date', t('qhse.nc.date'), { type: 'date', flex: '1 1 140px' })}</div>
        <div style={row}>{field('direction_rh_nom', t('qhse.ssta.directionRh'), { flex: '2 1 220px' })}{field('direction_rh_email', t('qhse.ssta.email'), { type: 'email', flex: '2 1 220px' })}{field('direction_rh_date', t('qhse.nc.date'), { type: 'date', flex: '1 1 140px' })}</div>
        {!locked && <div style={{ marginTop: 8 }}><button className="btn btn-primary" onClick={saveHeader}>{t('qhse.ana.save')}</button></div>}
      </div>

      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>{t('qhse.ssta.secActions')}</h3>
        <div className="table-wrap"><table><thead><tr>
          <th>{t('qhse.ssta.actType')}</th><th>{t('qhse.ssta.actDesc')}</th><th>{t('qhse.nc.responsable')}</th>
          <th>{t('qhse.nc.echeance')}</th><th>{t('qhse.ana.statut')}</th><th>{t('qhse.ssta.actDone')}</th><th></th>
        </tr></thead><tbody>
          {actions.map((x, i) => (
            <tr key={i}>
              <td><input style={{ width: 130 }} value={x.type_action || ''} disabled={locked} onChange={e => setAc(i, 'type_action', e.target.value)} /></td>
              <td><input style={{ width: '100%', minWidth: 200 }} value={x.description || ''} disabled={locked} onChange={e => setAc(i, 'description', e.target.value)} /></td>
              <td><input style={{ width: 110 }} value={x.responsable || ''} disabled={locked} onChange={e => setAc(i, 'responsable', e.target.value)} /></td>
              <td><input type="date" value={x.echeance || ''} disabled={locked} onChange={e => setAc(i, 'echeance', e.target.value)} /></td>
              <td><select value={x.statut || 'a_faire'} disabled={locked} onChange={e => setAc(i, 'statut', e.target.value)}>{ACT_STATUTS.map(s => <option key={s} value={s}>{t('qhse.actstatut.' + s)}</option>)}</select></td>
              <td><input type="date" value={x.date_realisation || ''} disabled={locked} onChange={e => setAc(i, 'date_realisation', e.target.value)} /></td>
              <td>{!locked && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setActions(rs => rs.filter((_, j) => j !== i))}>✕</button>}</td>
            </tr>
          ))}
          {actions.length === 0 && <tr><td colSpan={7} className="empty-row">{t('qhse.ssta.noAction')}</td></tr>}
        </tbody></table></div>
        {!locked && <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={addAction}>+ {t('qhse.ssta.addAction')}</button>
          <button type="button" className="btn btn-primary btn-sm" onClick={saveActions}>{t('qhse.ana.save')}</button>
        </div>}
      </div>

      {!locked && canClose && <button className="btn btn-secondary" onClick={close}>{t('qhse.ssta.close')}</button>}
      <p style={{ marginTop: 14 }}><Link to="/qhse/sst/accidents">← {t('qhse.ana.backList')}</Link></p>
    </div>
  );
}
