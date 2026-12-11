import { useEffect, useMemo, useState } from 'react';
import client from '../../api/client';
import { useAuth, hasSubModuleLevel } from '../../auth/AuthContext';
import Loading from '../../components/Loading';
import Pagination from '../../components/Pagination.jsx';
import DsiSubnav from './DsiSubnav';

const PAGE_SIZE = 20;
const STATUTS = [
  { v: 'actif', l: 'Actif', c: '#15803d' },
  { v: 'desactive', l: 'Désactivé', c: '#6b7280' },
  { v: 'suspendu', l: 'Suspendu', c: '#b45309' },
  { v: 'resilie', l: 'Résilié', c: '#b91c1c' },
];
const statutMeta = (v) => STATUTS.find(s => s.v === v) || { l: v || '—', c: 'var(--color-text)' };
const fgFmt = (n) => (n == null || n === '' ? '—' : Number(n).toLocaleString('fr-FR') + ' FG');
const eurFmt = (n) => (n == null || n === '' ? '—' : Number(n).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) + ' €');
const fmtDate = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');

function Overlay({ title, onClose, children, width = 560 }) {
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.4)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', zIndex: 1000, padding: 24, overflow: 'auto' }}>
      <div onClick={e => e.stopPropagation()} className="card" style={{ width, maxWidth: '100%', marginTop: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{title}</h2>
          <button className="btn btn-secondary btn-sm" onClick={onClose}>Fermer</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function StatCard({ label, value, sub, accent }) {
  return (
    <div className="card" style={{ minWidth: 130, flex: '1 1 150px' }}>
      <div style={{ fontSize: 12, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: '.03em' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: accent || 'var(--color-text)' }}>{value ?? '—'}</div>
      {sub && <div style={{ fontSize: 13, color: 'var(--color-text-muted)', marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

export default function LicensesList() {
  const { user } = useAuth();
  const canEdit = hasSubModuleLevel(user, 'dsi.licences', 'edition');
  const canCreate = hasSubModuleLevel(user, 'dsi.licences', 'ajout');

  const [rows, setRows] = useState(null);
  const [stats, setStats] = useState(null);
  const [types, setTypes] = useState([]);
  const [entities, setEntities] = useState([]);
  const [error, setError] = useState('');
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ q: '', statut: '', license_type_id: '', entity_id: '' });
  const [modal, setModal] = useState(null); // 'form' | 'types' | 'alert' | 'import'
  const [editing, setEditing] = useState(null);
  const [displayCur, setDisplayCur] = useState(() => localStorage.getItem('dsi_lic_cur') || 'FG'); // devise d'affichage des coûts
  const setCur = (c) => { setDisplayCur(c); try { localStorage.setItem('dsi_lic_cur', c); } catch (_) { /* ignore */ } };

  const setF = (k, v) => { setFilters(f => ({ ...f, [k]: v })); setPage(1); };

  const loadRefs = () => {
    client.get('/dsi/licenses/types').then(r => setTypes(r.data || [])).catch(() => {});
    client.get('/entities').then(r => setEntities(r.data || [])).catch(() => {});
  };
  const loadData = () => {
    setError('');
    const params = {};
    Object.entries(filters).forEach(([k, v]) => { if (v) params[k] = v; });
    client.get('/dsi/licenses', { params }).then(r => setRows(r.data || [])).catch(e => setError(e.response?.data?.error || 'Erreur de chargement.'));
    client.get('/dsi/licenses/stats').then(r => setStats(r.data)).catch(() => {});
  };

  useEffect(() => { loadRefs(); }, []);
  useEffect(() => { const t = setTimeout(loadData, 200); return () => clearTimeout(t); }, [filters]);

  const pageRows = useMemo(() => (rows || []).slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), [rows, page]);

  async function removeLicense(l) {
    if (!window.confirm(`Supprimer la licence de ${l.display_name || l.upn} ?`)) return;
    try { await client.delete(`/dsi/licenses/${l.id}`); loadData(); loadRefs(); }
    catch (e) { alert(e.response?.data?.error || 'Suppression impossible.'); }
  }

  const refreshAll = () => { loadData(); loadRefs(); };

  async function exportReport() {
    try {
      const r = await client.get('/dsi/licenses/report.pdf', { responseType: 'blob' });
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a');
      a.href = url; a.download = 'rapport-licences.pdf'; document.body.appendChild(a); a.click();
      a.remove(); URL.revokeObjectURL(url);
    } catch (e) { alert(e.response?.data?.error || 'Export du rapport impossible.'); }
  }

  return (
    <div>
      <DsiSubnav />
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <h1 className="page-title" style={{ margin: 0 }}>Gestion des licences</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'inline-flex', border: '1px solid var(--color-border)', borderRadius: 6, overflow: 'hidden' }} title="Devise d'affichage des coûts">
            {['FG', 'EUR'].map(c => (
              <button key={c} type="button" onClick={() => setCur(c)}
                style={{ border: 0, padding: '6px 12px', cursor: 'pointer', fontWeight: 600,
                  background: displayCur === c ? 'var(--color-primary, #2563eb)' : 'transparent',
                  color: displayCur === c ? '#fff' : 'var(--color-text)' }}>
                {c === 'FG' ? 'FG' : '€'}
              </button>
            ))}
          </div>
          <button className="btn btn-secondary" onClick={exportReport}>Exporter le rapport (PDF)</button>
          {canEdit && <button className="btn btn-secondary" onClick={() => setModal('types')}>Types & prix</button>}
          {canEdit && <button className="btn btn-secondary" onClick={() => setModal('alert')}>Alerte d'expiration</button>}
          {canEdit && <button className="btn btn-secondary" onClick={() => setModal('import')}>Importer</button>}
          {canCreate && <button className="btn btn-primary" onClick={() => { setEditing(null); setModal('form'); }}>Nouvelle licence</button>}
        </div>
      </div>

      {stats && (
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', margin: '14px 0' }}>
          <StatCard label="Licences actives" value={stats.actives} accent="#15803d" />
          <StatCard label="Coût annuel"
            value={displayCur === 'EUR' ? eurFmt(stats.cout_annuel_eur) : fgFmt(stats.cout_annuel_gnf)}
            sub={displayCur === 'EUR' ? fgFmt(stats.cout_annuel_gnf) : eurFmt(stats.cout_annuel_eur)} />
          <StatCard label="Coût mensuel"
            value={displayCur === 'EUR' ? eurFmt(stats.cout_mensuel_eur) : fgFmt(stats.cout_mensuel_gnf)}
            sub={displayCur === 'EUR' ? fgFmt(stats.cout_mensuel_gnf) : eurFmt(stats.cout_mensuel_eur)} />
          <StatCard label={`À renouveler (${stats.jours_alerte} j)`} value={stats.a_renouveler} accent={stats.a_renouveler > 0 ? '#b45309' : undefined} />
          <StatCard label="Expirées" value={stats.expirees} accent={stats.expirees > 0 ? '#b91c1c' : undefined} />
          <StatCard label="Non utilisées" value={stats.non_utilisees} accent={stats.non_utilisees > 0 ? '#b45309' : undefined} />
        </div>
      )}
      {stats && stats.sans_prix > 0 && (
        <div className="alert alert-warning" style={{ maxWidth: 760 }}>
          {stats.sans_prix} licence(s) active(s) sans prix défini sur leur type — le coût est sous-estimé. Renseignez le prix dans « Types & prix ».
        </div>
      )}

      <div className="form-inline" style={{ marginBottom: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <input type="search" value={filters.q} onChange={e => setF('q', e.target.value)} placeholder="Rechercher (nom, e-mail)…" style={{ minWidth: 240 }} />
        <select value={filters.statut} onChange={e => setF('statut', e.target.value)}>
          <option value="">Tous statuts</option>
          {STATUTS.map(s => <option key={s.v} value={s.v}>{s.l}</option>)}
        </select>
        <select value={filters.license_type_id} onChange={e => setF('license_type_id', e.target.value)}>
          <option value="">Toutes licences</option>
          {types.map(t => <option key={t.id} value={t.id}>{t.nom}</option>)}
        </select>
        <select value={filters.entity_id} onChange={e => setF('entity_id', e.target.value)}>
          <option value="">Toutes entités</option>
          {entities.map(en => <option key={en.id} value={en.id}>{en.code || en.nom}</option>)}
        </select>
        {(filters.q || filters.statut || filters.license_type_id || filters.entity_id) &&
          <button className="btn btn-secondary" onClick={() => setFilters({ q: '', statut: '', license_type_id: '', entity_id: '' })}>Réinitialiser</button>}
      </div>

      {error && <div className="alert alert-danger" style={{ maxWidth: 720 }}>{error}</div>}

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          {!rows ? <Loading /> : (
            <table>
              <thead><tr>
                <th>Utilisateur</th><th>E-mail (UPN)</th><th>Licence</th><th>Entité</th>
                <th>Expiration</th><th>Statut</th>{canEdit && <th />}
              </tr></thead>
              <tbody>
                {pageRows.map(l => {
                  const jr = l.jours_restants;
                  const expColor = l.expiree ? '#b91c1c' : (jr != null && jr <= (stats?.jours_alerte ?? 30) ? '#b45309' : 'var(--color-text)');
                  const sm = statutMeta(l.statut);
                  return (
                    <tr key={l.id}>
                      <td><strong>{l.display_name || '—'}</strong></td>
                      <td>{l.upn}</td>
                      <td>{l.type_nom || <span style={{ color: '#b45309' }}>Sans licence</span>}</td>
                      <td>{l.entity_code || '—'}</td>
                      <td style={{ color: expColor, whiteSpace: 'nowrap' }}>
                        {fmtDate(l.date_expiration)}{jr != null && (l.expiree ? ` (expirée ${-jr} j)` : jr <= (stats?.jours_alerte ?? 30) ? ` (${jr} j)` : '')}
                      </td>
                      <td><span style={{ color: sm.c, fontWeight: 600 }}>{sm.l}</span></td>
                      {canEdit && (
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button className="btn btn-secondary btn-sm" onClick={() => { setEditing(l); setModal('form'); }}>Éditer</button>{' '}
                          <button className="btn btn-secondary btn-sm" onClick={() => removeLicense(l)} style={{ color: '#b91c1c' }}>Suppr.</button>
                        </td>
                      )}
                    </tr>
                  );
                })}
                {pageRows.length === 0 && <tr><td className="empty-row" colSpan={canEdit ? 7 : 6}>Aucune licence.</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </div>
      {rows && <Pagination page={page} total={rows.length} pageSize={PAGE_SIZE} onPage={setPage} />}

      {modal === 'form' && <LicenseForm license={editing} types={types} entities={entities} onClose={() => setModal(null)} onSaved={() => { setModal(null); refreshAll(); }} />}
      {modal === 'types' && <TypesPanel types={types} onClose={() => setModal(null)} onChanged={refreshAll} />}
      {modal === 'alert' && <AlertPanel onClose={() => setModal(null)} />}
      {modal === 'import' && <ImportPanel onClose={() => setModal(null)} onDone={() => { setModal(null); refreshAll(); }} />}
    </div>
  );
}

function LicenseForm({ license, types, entities, onClose, onSaved }) {
  const [f, setF] = useState(() => ({
    display_name: license?.display_name || '', upn: license?.upn || '', prenom: license?.prenom || '', nom: license?.nom || '',
    license_type_id: license?.license_type_id || '', date_expiration: license?.date_expiration ? String(license.date_expiration).slice(0, 10) : '',
    statut: license?.statut || 'actif', entity_id: license?.entity_id || '', observations: license?.observations || '',
  }));
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setF(s => ({ ...s, [k]: v }));

  async function save() {
    setErr(''); setSaving(true);
    try {
      if (license) await client.put(`/dsi/licenses/${license.id}`, f);
      else await client.post('/dsi/licenses', f);
      onSaved();
    } catch (e) { setErr(e.response?.data?.error || 'Enregistrement impossible.'); setSaving(false); }
  }

  return (
    <Overlay title={license ? 'Modifier la licence' : 'Nouvelle licence'} onClose={onClose}>
      {err && <div className="alert alert-danger">{err}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label className="field" style={{ gridColumn: '1 / -1' }}><span>Nom affiché</span>
          <input value={f.display_name} onChange={e => set('display_name', e.target.value)} /></label>
        <label className="field" style={{ gridColumn: '1 / -1' }}><span>E-mail (UPN) *</span>
          <input value={f.upn} onChange={e => set('upn', e.target.value)} placeholder="prenom.nom@ccggroupe.com" /></label>
        <label className="field"><span>Prénom</span><input value={f.prenom} onChange={e => set('prenom', e.target.value)} /></label>
        <label className="field"><span>Nom</span><input value={f.nom} onChange={e => set('nom', e.target.value)} /></label>
        <label className="field"><span>Type de licence</span>
          <select value={f.license_type_id} onChange={e => set('license_type_id', e.target.value)}>
            <option value="">— Sans licence —</option>
            {types.map(t => <option key={t.id} value={t.id}>{t.nom}</option>)}
          </select></label>
        <label className="field"><span>Statut</span>
          <select value={f.statut} onChange={e => set('statut', e.target.value)}>
            {STATUTS.map(s => <option key={s.v} value={s.v}>{s.l}</option>)}
          </select></label>
        <label className="field"><span>Date d'expiration</span>
          <input type="date" value={f.date_expiration} onChange={e => set('date_expiration', e.target.value)} /></label>
        <label className="field"><span>Entité</span>
          <select value={f.entity_id} onChange={e => set('entity_id', e.target.value)}>
            <option value="">— Auto (selon e-mail) —</option>
            {entities.map(en => <option key={en.id} value={en.id}>{en.code || en.nom}</option>)}
          </select></label>
        <label className="field" style={{ gridColumn: '1 / -1' }}><span>Observations</span>
          <textarea value={f.observations} onChange={e => set('observations', e.target.value)} rows={2} /></label>
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
        <button className="btn btn-secondary" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" onClick={save} disabled={saving}>{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
      </div>
    </Overlay>
  );
}

function TypesPanel({ types, onClose, onChanged }) {
  const [list, setList] = useState(types);
  const [nouveau, setNouveau] = useState({ nom: '', editeur: '', prix_unitaire_annuel: '', devise: 'GNF' });
  const [err, setErr] = useState('');
  const [rate, setRate] = useState('');
  const [rateMsg, setRateMsg] = useState('');

  useEffect(() => { client.get('/dsi/licenses/settings').then(r => setRate(r.data.eur_gnf_rate ?? '')).catch(() => {}); }, []);
  const reload = () => client.get('/dsi/licenses/types').then(r => { setList(r.data || []); onChanged(); }).catch(() => {});

  async function saveRate() {
    setRateMsg('');
    try { const r = await client.put('/dsi/licenses/settings', { eur_gnf_rate: rate }); setRate(r.data.eur_gnf_rate ?? ''); setRateMsg('Taux enregistré.'); onChanged(); }
    catch (e) { setErr(e.response?.data?.error || 'Erreur.'); }
  }
  async function saveRow(t) {
    setErr('');
    try { await client.put(`/dsi/licenses/types/${t.id}`, { nom: t.nom, editeur: t.editeur, prix_unitaire_annuel: t.prix_unitaire_annuel, devise: t.devise || 'GNF', actif: t.actif }); reload(); }
    catch (e) { setErr(e.response?.data?.error || 'Erreur.'); }
  }
  async function addType() {
    setErr('');
    if (!nouveau.nom.trim()) { setErr('Le nom est obligatoire.'); return; }
    try { await client.post('/dsi/licenses/types', { ...nouveau, actif: true }); setNouveau({ nom: '', editeur: '', prix_unitaire_annuel: '', devise: 'GNF' }); reload(); }
    catch (e) { setErr(e.response?.data?.error || 'Erreur.'); }
  }
  async function delType(t) {
    if (!window.confirm(`Supprimer le type « ${t.nom} » ?`)) return;
    try { await client.delete(`/dsi/licenses/types/${t.id}`); reload(); }
    catch (e) { setErr(e.response?.data?.error || 'Suppression impossible (type utilisé ?).'); }
  }
  const upd = (id, k, v) => setList(l => l.map(x => x.id === id ? { ...x, [k]: v } : x));

  return (
    <Overlay title="Types de licence, prix & devise" onClose={onClose} width={720}>
      {err && <div className="alert alert-danger">{err}</div>}
      <div className="card" style={{ marginBottom: 12, background: 'var(--color-hover)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap' }}>
          <label className="field" style={{ margin: 0 }}><span>Taux de change : 1 € = ? FG</span>
            <input type="number" value={rate} onChange={e => setRate(e.target.value)} placeholder="ex. 9500" style={{ width: 160 }} /></label>
          <button className="btn btn-secondary btn-sm" onClick={saveRate}>Enregistrer le taux</button>
          {rateMsg && <span style={{ color: '#15803d', fontSize: 13 }}>{rateMsg}</span>}
        </div>
        <div className="muted" style={{ fontSize: 12, marginTop: 6 }}>Sert à convertir les prix saisis en € pour afficher les coûts en FG (et inversement).</div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Nom</th><th>Éditeur</th><th>Prix annuel</th><th>Devise</th><th /></tr></thead>
          <tbody>
            {list.map(t => (
              <tr key={t.id}>
                <td><input value={t.nom || ''} onChange={e => upd(t.id, 'nom', e.target.value)} style={{ width: '100%' }} /></td>
                <td><input value={t.editeur || ''} onChange={e => upd(t.id, 'editeur', e.target.value)} style={{ width: 110 }} /></td>
                <td><input type="number" value={t.prix_unitaire_annuel ?? ''} onChange={e => upd(t.id, 'prix_unitaire_annuel', e.target.value)} style={{ width: 120 }} /></td>
                <td><select value={t.devise || 'GNF'} onChange={e => upd(t.id, 'devise', e.target.value)}><option value="GNF">FG</option><option value="EUR">€</option></select></td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <button className="btn btn-primary btn-sm" onClick={() => saveRow(t)}>OK</button>{' '}
                  <button className="btn btn-secondary btn-sm" onClick={() => delType(t)} style={{ color: '#b91c1c' }}>×</button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td><input value={nouveau.nom} onChange={e => setNouveau(n => ({ ...n, nom: e.target.value }))} placeholder="Nouveau type…" style={{ width: '100%' }} /></td>
              <td><input value={nouveau.editeur} onChange={e => setNouveau(n => ({ ...n, editeur: e.target.value }))} style={{ width: 110 }} /></td>
              <td><input type="number" value={nouveau.prix_unitaire_annuel} onChange={e => setNouveau(n => ({ ...n, prix_unitaire_annuel: e.target.value }))} style={{ width: 120 }} /></td>
              <td><select value={nouveau.devise} onChange={e => setNouveau(n => ({ ...n, devise: e.target.value }))}><option value="GNF">FG</option><option value="EUR">€</option></select></td>
              <td><button className="btn btn-primary btn-sm" onClick={addType}>Ajouter</button></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Overlay>
  );
}

function AlertPanel({ onClose }) {
  const [cfg, setCfg] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { client.get('/dsi/licenses/alert-config').then(r => setCfg({ ...r.data, emails: (r.data.emails || []).join(', ') })).catch(() => setErr('Erreur de chargement.')); }, []);

  async function save() {
    setErr(''); setMsg('');
    try { const r = await client.put('/dsi/licenses/alert-config', { actif: cfg.actif, jours: cfg.jours, emails: cfg.emails }); setCfg({ ...r.data, emails: (r.data.emails || []).join(', ') }); setMsg('Enregistré.'); }
    catch (e) { setErr(e.response?.data?.error || 'Erreur.'); }
  }
  async function sendNow() {
    setErr(''); setMsg('');
    try { const r = await client.post('/dsi/licenses/alert-config/send-now', {}); setMsg(r.data.sent ? `Alerte envoyée (${r.data.count} licence(s)).` : 'Aucune licence à signaler actuellement.'); }
    catch (e) { setErr(e.response?.data?.error || "Échec de l'envoi."); }
  }

  if (!cfg) return <Overlay title="Alerte d'expiration" onClose={onClose}><Loading /></Overlay>;
  return (
    <Overlay title="Alerte d'expiration des licences" onClose={onClose}>
      {err && <div className="alert alert-danger">{err}</div>}
      {msg && <div className="alert alert-success">{msg}</div>}
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <input type="checkbox" checked={!!cfg.actif} onChange={e => setCfg(c => ({ ...c, actif: e.target.checked }))} />
        <span>Activer l'alerte e-mail (vérification quotidienne)</span>
      </label>
      <label className="field"><span>Alerter combien de jours avant expiration ?</span>
        <input type="number" value={cfg.jours} onChange={e => setCfg(c => ({ ...c, jours: e.target.value }))} style={{ width: 120 }} /></label>
      <label className="field" style={{ marginTop: 10 }}><span>Destinataires (séparés par virgule)</span>
        <input value={cfg.emails} onChange={e => setCfg(c => ({ ...c, emails: e.target.value }))} placeholder="dsi@ccggroupe.com, …" /></label>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 14 }}>
        <button className="btn btn-secondary" onClick={sendNow}>Envoyer maintenant</button>
        <button className="btn btn-primary" onClick={save}>Enregistrer</button>
      </div>
    </Overlay>
  );
}

// Import CSV simple : en-têtes attendus (souples) display name / user principal name / first name /
// last name / date expiration / statut / licenses. Séparateur ; ou ,. Upsert par UPN côté serveur.
function ImportPanel({ onClose, onDone }) {
  const [text, setText] = useState('');
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  function parse(raw) {
    const lines = raw.split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 2) return [];
    const sep = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ',';
    const norm = s => String(s || '').trim().toLowerCase();
    const head = lines[0].split(sep).map(norm);
    const idx = (names) => head.findIndex(h => names.some(n => h.includes(n)));
    const iDisp = idx(['display']), iUpn = idx(['principal', 'upn', 'mail', 'email']), iPre = idx(['first', 'prénom', 'prenom']),
      iNom = idx(['last', 'nom']), iExp = idx(['expir']), iStat = idx(['statut', 'status']), iLic = idx(['licens']);
    const toIso = (d) => {
      const s = String(d || '').trim(); if (!s) return '';
      let m = s.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
      m = s.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/); if (m) return `${m[3]}-${m[2]}-${m[1]}`;
      return '';
    };
    return lines.slice(1).map(line => {
      const c = line.split(sep);
      const g = i => (i >= 0 ? (c[i] || '').trim() : '');
      return { display_name: g(iDisp), upn: g(iUpn), prenom: g(iPre), nom: g(iNom), date_expiration: toIso(g(iExp)), statut: g(iStat), type: g(iLic) };
    }).filter(r => r.upn);
  }

  async function run() {
    setErr(''); setRes(null);
    const rows = parse(text);
    if (!rows.length) { setErr('Aucune ligne valide détectée (il faut une colonne e-mail/UPN).'); return; }
    setBusy(true);
    try { const r = await client.post('/dsi/licenses/import', { rows }); setRes(r.data); }
    catch (e) { setErr(e.response?.data?.error || "Échec de l'import."); }
    setBusy(false);
  }

  function onFile(e) {
    const file = e.target.files?.[0]; if (!file) return;
    const reader = new FileReader(); reader.onload = () => setText(String(reader.result || '')); reader.readAsText(file);
  }

  return (
    <Overlay title="Importer des licences (CSV)" onClose={onClose} width={640}>
      {err && <div className="alert alert-danger">{err}</div>}
      <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>
        Collez le CSV (ou choisissez un fichier .csv) exporté depuis Excel. Colonnes reconnues : Display name, User principal name, First name, Last name, Date Expiration, Statut, Licenses. Les lignes existantes sont mises à jour par e-mail.
      </p>
      <input type="file" accept=".csv,text/csv" onChange={onFile} style={{ marginBottom: 8 }} />
      <textarea value={text} onChange={e => setText(e.target.value)} rows={8} placeholder="Display name;User principal name;First name;Last name;Date Expiration;Statut;Licenses" style={{ width: '100%', fontFamily: 'monospace', fontSize: 12 }} />
      {res && (
        <div className="alert alert-success" style={{ marginTop: 10 }}>
          Import terminé : {res.created} créée(s), {res.updated} mise(s) à jour, {res.skipped} ignorée(s).
          {res.errors?.length ? ` ${res.errors.length} erreur(s).` : ''}
        </div>
      )}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
        <button className="btn btn-secondary" onClick={res ? onDone : onClose}>{res ? 'Terminer' : 'Annuler'}</button>
        <button className="btn btn-primary" onClick={run} disabled={busy}>{busy ? 'Import…' : 'Lancer l\'import'}</button>
      </div>
    </Overlay>
  );
}
