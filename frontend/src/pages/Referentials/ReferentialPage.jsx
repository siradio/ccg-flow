import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import client from '../../api/client';
import { useConfirm } from '../../components/ConfirmProvider.jsx';
import { useSort } from '../../components/useSort.jsx';
import Modal from '../../components/Modal.jsx';
import SearchableSelect from '../../components/SearchableSelect.jsx';
import Pagination from '../../components/Pagination.jsx';
import { useI18n } from '../../i18n/I18nContext';
import { exportReferential, downloadTemplate, ReferentialImportModal } from './referentialIO.jsx';

const PAGE_SIZE = 20;
import { normalizeForm, normalizeFieldValue } from '../../utils/casing.js';

// Libellé d'un champ : traduit si le champ porte une `labelKey`, sinon libellé brut (français) —
// laisse les référentiels non encore internationalisés fonctionner tels quels.
const fieldLabel = (f, t) => (f.labelKey ? t(f.labelKey) : f.label);
// Libellé affiché d'une option de select : `optionLabels` mappe valeur→libellé traduit ; la valeur
// stockée reste inchangée (français), seul l'affichage change.
const optLabel = (f, o) => (f.optionLabels && f.optionLabels[o] != null ? f.optionLabels[o] : o);
// Nettoie une valeur numérique issue d'un NUMERIC pg (texte "20.0000") pour l'affichage : retire les
// zéros de fin inutiles ("20.0000"→"20", "2.5000"→"2.5"), conserve 0, laisse vide si absente.
function cleanNumberValue(raw) {
  if (raw === null || raw === undefined || raw === '') return '';
  const n = Number(raw);
  return Number.isNaN(n) ? String(raw) : String(n);
}

// Page CRUD générique pour un référentiel "simple" (une table, champs plats + éventuels entity_ids).
// Évite de dupliquer 7 fois la même page pour sites/entrepôts/machines/produits/fournisseurs/entités.
// canAdd/canEdit reflètent les niveaux ajout/edition du sous-module (§2.3 SPEC.md) — même
// distinction que sur Prix (Prices/HistoryPage.jsx), désormais généralisée à tous les référentiels.
export default function ReferentialPage({ title, endpoint, fields, filters = [], extraFilters = [], entities = [], sites = [], lists = {}, canAdd = false, canEdit = false, duplicable = false, rowLink = null, rowLinkLabel = 'Ouvrir', importUpsertKey = null }) {
  const confirm = useConfirm();
  const { t } = useI18n();
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(() => emptyForm(fields, entities));
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false); // la saisie se fait dans une modale (ajout/édition)
  const [importOpen, setImportOpen] = useState(false); // modale d'import Excel
  const [toast, setToast] = useState(null);         // confirmation flottante (ajout/modif)
  const [search, setSearch] = useState('');
  const [filterValues, setFilterValues] = useState({});
  // Tri par colonne (clic sur l'en-tête) via la primitive partagée useSort (même comportement partout).
  const { sort, by, apply } = useSort();

  // Filtres = sous-ensemble des champs déclaré par référentiel (voir CONFIGS.filters). On récupère
  // la définition complète du champ pour connaître sa source d'options (entités, sites, liste FK,
  // options d'un select, ou valeurs distinctes des items pour un champ texte libre).
  const filterDefs = filters.map(key => fields.find(f => f.key === key)).filter(Boolean);

  function load() {
    client.get(endpoint).then(res => setItems(res.data));
  }
  useEffect(load, [endpoint]);

  // Confirmation flottante (haut-droite) — remplace l'ancien message en ligne sous le formulaire,
  // qui n'était plus visible une fois la saisie passée dans une modale.
  function showToast(message) {
    setToast(message);
    setTimeout(() => setToast(cur => (cur === message ? null : cur)), 3200);
  }

  // Construit les valeurs du formulaire à partir d'un enregistrement existant (édition ou duplication).
  function formFromItem(item) {
    const next = {};
    for (const f of fields) {
      if (f.type === 'multiEntity' || f.type === 'multiCheck' || f.type === 'multiFk') next[f.key] = item[f.key] ?? [];
      // Une DATE revient en ISO ("2020-01-15T00:00:00.000Z") ; on la ramène à YYYY-MM-DD, format
      // attendu par <input type="date"> et par la colonne PG (évite tout décalage de fuseau).
      else if (f.type === 'date') next[f.key] = item[f.key] ? String(item[f.key]).slice(0, 10) : '';
      // Un NUMERIC pg revient en texte avec des zéros de fin ("20.0000") ; on les retire pour
      // réafficher proprement "20" dans le champ (sinon confusion "20,0000" signalée en édition).
      else if (f.type === 'number') next[f.key] = cleanNumberValue(item[f.key]);
      else next[f.key] = item[f.key] ?? '';
    }
    return next;
  }

  // La saisie se fait désormais dans une modale (plus pratique que le formulaire en bas de page).
  function openAdd() {
    setEditingId(null);
    setForm(emptyForm(fields, entities));
    setError('');
    setFormOpen(true);
  }

  function startEdit(item) {
    setEditingId(item.id);
    setForm(formFromItem(item));
    setError('');
    setFormOpen(true);
  }

  // Duplication : pré-remplit le formulaire avec une fiche existante SANS editingId → le submit crée
  // un nouvel enregistrement. Utile pour les missions récurrentes (on reprend tout, on change la date).
  function startDuplicate(item) {
    setEditingId(null);
    setForm(formFromItem(item));
    setError('');
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingId(null);
    setForm(emptyForm(fields, entities));
    setError('');
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (saving) return; // garde-fou anti double-clic
    setError('');
    setSaving(true);
    try {
      const wasEdit = !!editingId;
      // Normalisation de casse (Title Case / unités en minuscule / codes libres) avant envoi.
      const payload = normalizeForm(fields, form);
      if (editingId) await client.put(`${endpoint}/${editingId}`, payload);
      else await client.post(endpoint, payload);
      load();
      closeForm();
      showToast(wasEdit ? t('ref.saved') : t('ref.added'));
    } catch (err) {
      setError(err.response?.data?.error || t('ref.error'));
    } finally {
      setSaving(false);
    }
  }

  async function onDelete(id) {
    if (!(await confirm(t('ref.confirmDelete'), { danger: true, confirmLabel: t('common.delete') }))) return;
    await client.delete(`${endpoint}/${id}`);
    load();
  }

  // Filtrage entièrement côté client (les référentiels sont chargés en entier) : recherche texte
  // sur tous les champs textuels + chaque filtre déroulant actif. `hasActiveFilter` sert à n'afficher
  // le bouton "Réinitialiser" que quand il y a quelque chose à réinitialiser.
  const hasActiveFilter = search.trim() !== '' || Object.values(filterValues).some(v => v !== '' && v != null);
  const visibleItems = items.filter(item =>
    matchesSearch(item, fields, search) &&
    filterDefs.every(f => matchesFilter(f, item, filterValues[f.key])) &&
    // Filtres calculés (non liés à une colonne, ex. statut d'échéance) : un prédicat par item.
    extraFilters.every(ef => { const v = filterValues[ef.key]; return v === '' || v == null || ef.predicate(v, item); })
  );

  function resetFilters() {
    setSearch('');
    setFilterValues({});
  }

  // Colonnes triables : tout sauf photo et listes d'entités (pas d'ordre naturel pertinent).
  const isSortable = (f) => !['photo', 'multiEntity', 'multiCheck', 'multiFk'].includes(f.type);
  // Accesseur de tri : pour un nombre stocké en texte (NUMERIC pg), on force la comparaison numérique
  // (les valeurs vides restent nulles → classées en dernier par useSort).
  const sortGet = (f) => (row) => {
    const v = row[f.key];
    if (f.type === 'number') return (v === '' || v == null) ? null : Number(v);
    return v;
  };
  const sortedItems = apply(visibleItems);
  // Pagination client : 20 par page. On revient à la 1re page quand le filtrage change le total.
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [search, filterValues]);
  const pageStart = (page - 1) * PAGE_SIZE;
  const pageItems = sortedItems.slice(pageStart, pageStart + PAGE_SIZE);

  return (
    <div>
      {toast && (
        <div className="alert alert-success" style={{ position: 'fixed', top: 16, right: 16, zIndex: 3000, boxShadow: '0 4px 16px rgba(0,0,0,0.15)' }}>
          {toast}
        </div>
      )}

      <div className="page-header">
        <h1 className="page-title">{title}</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" disabled={sortedItems.length === 0}
            onClick={() => exportReferential(title, sortedItems, fields, { entities, sites, lists }, t)}>{t('ref.io.exportBtn')}{hasActiveFilter ? ` (${sortedItems.length})` : ''}</button>
          {canAdd && (
            <button type="button" className="btn btn-secondary btn-sm"
              onClick={() => downloadTemplate(title, fields, { entities, sites, lists }, t)}>{t('ref.io.templateBtn')}</button>
          )}
          {canAdd && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setImportOpen(true)}>{t('ref.io.importBtn')}</button>
          )}
          {canAdd && (
            <button type="button" className="btn btn-primary" onClick={openAdd}>{t('common.add')}</button>
          )}
        </div>
      </div>

      {importOpen && (
        <ReferentialImportModal endpoint={endpoint} fields={fields} ctx={{ entities, sites, lists }}
          title={title} onClose={() => setImportOpen(false)} onDone={load}
          upsertKey={importUpsertKey} canEdit={canEdit} />
      )}

      {items.length > 0 && (
        <div className="form-inline" style={{ marginBottom: 16 }}>
          <input
            type="search"
            placeholder={`${t('common.search')}…`}
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ minWidth: 200 }}
          />
          {filterDefs.map(f => (
            <select
              key={f.key}
              value={filterValues[f.key] ?? ''}
              onChange={e => setFilterValues(fv => ({ ...fv, [f.key]: e.target.value }))}
            >
              <option value="">{fieldLabel(f, t)} : {t('ref.all')}</option>
              {filterOptions(f, items, entities, sites, lists, t).map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          ))}
          {extraFilters.map(ef => (
            <select
              key={ef.key}
              value={filterValues[ef.key] ?? ''}
              onChange={e => setFilterValues(fv => ({ ...fv, [ef.key]: e.target.value }))}
            >
              <option value="">{ef.label} : {t('ref.all')}</option>
              {ef.options.map(o => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          ))}
          {hasActiveFilter && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>{t('ref.reset')}</button>
          )}
          <span style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>
            {visibleItems.length} / {items.length}
          </span>
        </div>
      )}

      <div className="card" style={{ padding: 0, marginBottom: 20 }}>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                {fields.map(f => (
                  <th key={f.key}
                    onClick={() => isSortable(f) && by(f.key, sortGet(f))}
                    style={{ cursor: isSortable(f) ? 'pointer' : 'default', whiteSpace: 'nowrap', userSelect: 'none' }}
                    title={isSortable(f) ? t('ref.sortHint') : undefined}>
                    {fieldLabel(f, t)}
                    {sort.key === f.key && <span style={{ marginLeft: 4 }}>{sort.dir === 'asc' ? '▲' : '▼'}</span>}
                  </th>
                ))}
                {(canEdit || (canAdd && duplicable) || rowLink) && <th className="sticky-col" />}
              </tr>
            </thead>
            <tbody>
              {pageItems.map(item => (
                <tr key={item.id}>
                  {fields.map(f => <td key={f.key}>{renderValue(f, item, entities, sites, lists, endpoint, t)}</td>)}
                  {(canEdit || (canAdd && duplicable) || rowLink) && (
                    <td className="sticky-col" style={{ whiteSpace: 'nowrap' }}>
                      {rowLink && <Link to={rowLink(item)} className="btn btn-secondary btn-sm" style={{ marginRight: 6 }}>{rowLinkLabel}</Link>}
                      {canAdd && duplicable && <button onClick={() => startDuplicate(item)} className="btn btn-secondary btn-sm" style={{ marginRight: 6 }}>{t('ref.duplicate')}</button>}
                      {canEdit && <button onClick={() => startEdit(item)} className="btn btn-secondary btn-sm" style={{ marginRight: 6 }}>{t('common.edit')}</button>}
                      {canEdit && <button onClick={() => onDelete(item.id)} className="btn btn-danger btn-sm">{t('common.delete')}</button>}
                    </td>
                  )}
                </tr>
              ))}
              {visibleItems.length === 0 && (
                <tr><td className="empty-row" colSpan={fields.length + 1}>
                  {items.length === 0 ? t('ref.empty') : t('ref.emptyFiltered')}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Pagination page={page} total={sortedItems.length} pageSize={PAGE_SIZE} onPage={setPage} />

      {formOpen && (
        <Modal title={editingId ? t('ref.modify') : t('common.add')} onClose={closeForm} wide>
          <form onSubmit={onSubmit} className="form-inline" style={{ maxWidth: 'none' }}>
            {(() => {
              const vis = fields.filter(f => fieldVisible(f, form, lists));
              return vis.map((f, idx) => {
                // En-tête de section : affiché dès qu'un champ ouvre un nouveau `group` (opt-in —
                // les référentiels sans `group` sur leurs champs n'affichent aucun en-tête). Le div
                // plein largeur force un retour à la ligne dans le conteneur flex, créant la section.
                const showHeader = f.group && (idx === 0 || vis[idx - 1].group !== f.group);
                const header = showHeader ? (
                  <div key={`grp-${f.group}`} style={{ width: '100%', margin: idx === 0 ? '0 0 2px' : '12px 0 2px',
                    fontSize: 11, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: 'var(--color-text-muted)',
                    borderTop: idx === 0 ? 'none' : '1px solid var(--color-border)', paddingTop: idx === 0 ? 0 : 10 }}>
                    {t(f.group)}
                  </div>
                ) : null;
                let node;
                if (f.type === 'photo') {
                  node = <PhotoField key={f.key} endpoint={endpoint} editingId={editingId}
                    hasPhoto={!!items.find(i => i.id === editingId)?.has_photo} onChanged={load} />;
                } else {
                  const input = <FieldInput field={f} value={form[f.key]} form={form}
                    onChange={v => setForm(prev => applyFieldChange(prev, f, v, lists))}
                    entities={entities} sites={sites} lists={lists} />;
                  // La case à cocher porte déjà son propre libellé à côté d'elle.
                  if (f.type === 'checkbox') node = <span key={f.key} style={{ alignSelf: 'flex-end', paddingBottom: 6 }}>{input}</span>;
                  // Un libellé au-dessus de chaque champ : sans ça, les placeholders (tronqués sur les
                  // menus, absents sur un select facultatif « — ») ne disent pas ce que le champ attend.
                  else node = (
                    <label key={f.key} style={{ display: 'inline-flex', flexDirection: 'column', gap: 3, fontSize: 11, color: 'var(--color-text-muted)' }}>
                      {fieldLabel(f, t)}{f.required ? ' *' : ''}
                      {input}
                    </label>
                  );
                }
                return header ? <Fragment key={f.key}>{header}{node}</Fragment> : node;
              });
            })()}
            {error && <div className="alert alert-danger" style={{ width: '100%' }}>{error}</div>}
            <div style={{ width: '100%', display: 'flex', gap: 8, marginTop: 4 }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? t('common.saving') : (editingId ? t('common.save') : t('common.add'))}</button>
              <button type="button" onClick={closeForm} className="btn btn-secondary">{t('common.cancel')}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

// Affichage conditionnel d'un champ du formulaire : `showIf { field, equals }` ou `{ field, in:[…] }`
// n'affiche le champ que si la valeur d'un autre champ correspond (ex. « Société » seulement pour un
// conducteur de type Prestataire). `showIf` peut aussi être une FONCTION `(form, lists) => bool`
// pour des conditions plus riches (ex. selon le code de la catégorie choisie). Sans showIf, toujours visible.
function fieldVisible(field, form, lists = {}) {
  const c = field.showIf;
  if (!c) return true;
  if (typeof c === 'function') return c(form, lists);
  const v = form[c.field];
  if (Array.isArray(c.in)) return c.in.includes(v);
  return v === c.equals;
}

// Applique un changement de champ, avec auto-remplissage optionnel : un champ `fkSelect` porteur
// d'un `autofill { champCible: propOption }` recopie, à la sélection, des propriétés de l'option
// choisie vers d'autres champs (ex. choisir un employé pré-remplit nom/prénom/téléphone du
// conducteur). Les valeurs restent modifiables ; désélectionner ne réécrase pas la saisie manuelle.
function applyFieldChange(prev, field, value, lists = {}) {
  const next = { ...prev, [field.key]: value };
  if (field.autofill && value !== '' && value != null) {
    const opt = (lists[field.listKey] || []).find(o => String(o.id) === String(value));
    if (opt) for (const [target, src] of Object.entries(field.autofill)) next[target] = opt[src] ?? '';
  }
  return next;
}

export function emptyForm(fields, entities = []) {
  const f = {};
  for (const field of fields) {
    // multiEntity : vide par défaut, SAUF si `defaultAll` (ex. fournisseur) -> toutes les entités
    // pré-cochées à la création, pour qu'un nouveau fournisseur soit d'emblée disponible partout.
    f[field.key] = field.type === 'multiEntity' ? (field.defaultAll ? entities.map(e => e.id) : [])
      : field.type === 'multiFk' ? (field.default || [])
      : field.type === 'multiCheck' ? (field.default || [])
      : field.type === 'checkbox' ? !!field.default
      : (field.default ?? ''); // honore une valeur par défaut (ex. statut = 'actif' sur un select)
  }
  return f;
}

// Recherche texte : vrai si la requête (insensible à la casse) est incluse dans n'importe quel
// champ dont la valeur est une chaîne (code, nom, désignation, ville…). Les champs numériques,
// cases à cocher et listes d'entités sont ignorés par la recherche libre (ils ont leurs filtres).
function matchesSearch(item, fields, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some(f => {
    const v = item[f.key];
    return typeof v === 'string' && v.toLowerCase().includes(q);
  });
}

// Un filtre déroulant actif : l'item doit correspondre à la valeur sélectionnée. Les FK (entité,
// site, liste) comparent en numérique ; multiEntity teste l'appartenance à entity_ids ; le reste
// compare en chaîne.
function matchesFilter(field, item, selected) {
  if (selected === '' || selected == null) return true;
  if (field.type === 'multiEntity') return (item.entity_ids || []).includes(Number(selected));
  const value = item[field.key];
  if (field.type === 'entitySelect' || field.type === 'siteSelect' || field.type === 'fkSelect') {
    return Number(value) === Number(selected);
  }
  if (field.type === 'checkbox') return String(!!value) === String(selected);
  return String(value) === String(selected);
}

// Options d'un filtre selon le type du champ : entités/sites/liste FK depuis les données de
// référence chargées, options figées pour un select, sinon les valeurs distinctes présentes dans
// les items (utile pour un champ texte libre comme la catégorie d'une machine ou le pays d'un
// fournisseur).
function filterOptions(field, items, entities, sites, lists = {}, t = (k) => k) {
  if (field.type === 'entitySelect' || field.type === 'multiEntity') {
    return entities.map(e => ({ value: e.id, label: e.code || e.nom }));
  }
  if (field.type === 'siteSelect') return sites.map(s => ({ value: s.id, label: s.nom }));
  if (field.type === 'fkSelect') return (lists[field.listKey] || []).map(o => ({ value: o.id, label: o.nom }));
  if (field.type === 'select') return field.options.map(o => ({ value: o, label: optLabel(field, o) }));
  if (field.type === 'checkbox') return [{ value: 'true', label: t('ref.yes') }, { value: 'false', label: t('ref.no') }];
  const seen = [...new Set(items.map(i => i[field.key]).filter(v => v !== null && v !== undefined && v !== ''))];
  return seen.sort((a, b) => String(a).localeCompare(String(b))).map(v => ({ value: v, label: String(v) }));
}

function renderValue(field, item, entities, sites, lists = {}, endpoint = '', t = (k) => k) {
  const value = item[field.key];
  if (field.type === 'entitySelect') return entities.find(e => e.id === value)?.code || value;
  if (field.type === 'siteSelect') return sites.find(s => s.id === value)?.nom || value;
  if (field.type === 'fkSelect') return (lists[field.listKey] || []).find(o => o.id === value)?.nom || (value ? value : '—');
  if (field.type === 'multiEntity') return (item.entity_ids || []).map(id => entities.find(e => e.id === id)?.code).filter(Boolean).join(', ');
  if (field.type === 'multiFk') return (value || []).map(id => (lists[field.listKey] || []).find(o => o.id === id)?.nom).filter(Boolean).join(', ') || '—';
  if (field.type === 'multiCheck') return (value || []).map(v => optLabel(field, v)).join(', ') || '—';
  if (field.type === 'select') return value ? optLabel(field, value) : value;
  if (field.type === 'computed') {
    const v = value != null && value !== '' ? value : (field.compute ? field.compute(item) : null);
    return (v == null || v === '' || Number.isNaN(Number(v))) ? '—' : `${Number(v).toLocaleString('fr-FR')}${field.suffix || ''}`;
  }
  if (field.type === 'checkbox') return value ? t('ref.yes') : t('ref.no');
  // Affichage localisé JJ/MM/AAAA depuis la portion date (sans reparser en Date → pas de décalage TZ).
  if (field.type === 'date') return value ? String(value).slice(0, 10).split('-').reverse().join('/') : '—';
  if (field.type === 'photo') {
    return item.has_photo
      ? <AuthImage src={`${endpoint}/${item.id}/photo`} alt="Photo" style={{ height: 34, borderRadius: 4, border: '1px solid var(--color-border)', display: 'block' }} />
      : <span style={{ color: 'var(--color-text-faint)' }}>—</span>;
  }
  // Nombre : on retire les zéros de fin du NUMERIC pg pour un affichage propre ("20" et non "20.0000").
  if (field.type === 'number') return cleanNumberValue(value) || '—';
  return value;
}

// Affiche une image protégée par authentification : <img src="/api/…"> ne porterait pas le token,
// donc on récupère les octets en blob puis on crée une URL d'objet (révoquée au démontage).
// `refreshKey` force un rechargement après remplacement/suppression.
function AuthImage({ src, alt, style, refreshKey }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let objUrl;
    let cancelled = false;
    client.get(src, { responseType: 'blob' })
      .then(res => { if (!cancelled) { objUrl = URL.createObjectURL(res.data); setUrl(objUrl); } })
      .catch(() => { if (!cancelled) setUrl(null); });
    return () => { cancelled = true; if (objUrl) URL.revokeObjectURL(objUrl); };
  }, [src, refreshKey]);
  if (!url) return null;
  return <img src={url} alt={alt || ''} style={style} />;
}

// Contrôle photo (référentiel machines) : upload / remplacement / suppression via l'endpoint dédié
// multipart. L'upload cible /:id/photo, donc n'est possible qu'en édition d'une machine existante.
function PhotoField({ endpoint, editingId, hasPhoto, onChanged }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [key, setKey] = useState(0);

  if (!editingId) {
    return (
      <span style={{ fontSize: 12, color: 'var(--color-text-muted)', width: '100%' }}>
        {t('ref.photoSaveFirst')}
      </span>
    );
  }

  async function upload(file) {
    if (!file) return;
    setErr(''); setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      await client.put(`${endpoint}/${editingId}/photo`, fd);
      setKey(k => k + 1);
      if (onChanged) onChanged();
    } catch (e) { setErr(e.response?.data?.error || t('ref.uploadFailed')); }
    finally { setBusy(false); }
  }

  async function remove() {
    setErr(''); setBusy(true);
    try {
      await client.delete(`${endpoint}/${editingId}/photo`);
      setKey(k => k + 1);
      if (onChanged) onChanged();
    } catch (e) { setErr(e.response?.data?.error || t('ref.deleteFailed')); }
    finally { setBusy(false); }
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      {hasPhoto && (
        <AuthImage src={`${endpoint}/${editingId}/photo`} refreshKey={key} alt="Photo machine"
          style={{ height: 48, borderRadius: 6, border: '1px solid var(--color-border)' }} />
      )}
      <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
        {busy ? '…' : (hasPhoto ? t('ref.replacePhoto') : t('ref.addPhoto'))}
        <input type="file" accept="image/png,image/jpeg" style={{ display: 'none' }}
          onChange={e => upload(e.target.files?.[0])} />
      </label>
      {hasPhoto && <button type="button" className="btn btn-danger btn-sm" onClick={remove} disabled={busy}>{t('ref.removePhoto')}</button>}
      {err && <span style={{ color: 'var(--color-danger, #dc2626)', fontSize: 12 }}>{err}</span>}
    </span>
  );
}

export function FieldInput({ field, value, onChange, entities, sites, lists = {}, form = {} }) {
  const { t } = useI18n();
  const [optFilterOn, setOptFilterOn] = useState(false); // case à cocher optionnelle (voir optionFilterToggle)
  const label = fieldLabel(field, t);
  // Champ calculé (lecture seule) : valeur dérivée des autres champs via field.compute(form).
  if (field.type === 'computed') {
    const v = field.compute ? field.compute(form) : value;
    const show = (v == null || v === '' || Number.isNaN(Number(v))) ? '—' : `${Number(v).toLocaleString('fr-FR')}${field.suffix || ''}`;
    return <input type="text" value={show} readOnly tabIndex={-1}
      style={{ background: 'var(--color-bg-muted, #f3f4f6)', color: 'var(--color-text-muted)', fontWeight: 600 }} />;
  }
  if (field.type === 'entitySelect') {
    return (
      <select required={field.required} value={value || ''} onChange={e => onChange(Number(e.target.value))}>
        <option value="" disabled>{label}…</option>
        {entities.map(e => <option key={e.id} value={e.id}>{e.nom}</option>)}
      </select>
    );
  }
  if (field.type === 'siteSelect') {
    return (
      <select required={field.required} value={value || ''} onChange={e => onChange(Number(e.target.value))}>
        <option value="" disabled>{label}…</option>
        {sites.map(s => <option key={s.id} value={s.id}>{s.nom}</option>)}
      </select>
    );
  }
  if (field.type === 'fkSelect') {
    const opts = lists[field.listKey] || [];
    // Variante recherchable (grandes listes : employés…) — combobox qui filtre à la frappe.
    if (field.searchable) {
      // Case à cocher optionnelle pour restreindre les options (ex. n'afficher que les employés
      // commerciaux) : cochée → on ne garde que les options qui passent `match` ; décochée → tout.
      const tog = field.optionFilterToggle;
      const shownOpts = tog && optFilterOn ? opts.filter(tog.match) : opts;
      const select = (
        <SearchableSelect value={value} onChange={v => onChange(v ?? null)} options={shownOpts}
          getLabel={o => o.nom} getSearch={o => o.search || o.nom}
          placeholder={`${label}…`} noneLabel={field.required ? `${label}…` : '—'} />
      );
      if (!tog) return select;
      return (
        <span style={{ display: 'inline-flex', flexDirection: 'column', gap: 4 }}>
          {select}
          <label style={{ fontSize: 12, color: 'var(--color-text-muted)', display: 'inline-flex', gap: 6, alignItems: 'center', fontWeight: 400 }}>
            <input type="checkbox" checked={optFilterOn} onChange={e => setOptFilterOn(e.target.checked)} />
            {tog.labelKey ? t(tog.labelKey) : tog.label}
          </label>
        </span>
      );
    }
    // Groupement par `optgroup` si les options portent un `group` (ex. produits rangés par BU).
    if (opts.some(o => o.group)) {
      const groups = {};
      for (const o of opts) (groups[o.group || '—'] ||= []).push(o);
      return (
        <select required={field.required} value={value || ''} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{field.required ? `${label}…` : '—'}</option>
          {Object.entries(groups).map(([g, arr]) => (
            <optgroup key={g} label={g}>
              {arr.map(o => <option key={o.id} value={o.id}>{o.nom}</option>)}
            </optgroup>
          ))}
        </select>
      );
    }
    return (
      <select required={field.required} value={value || ''} onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}>
        <option value="">{field.required ? `${label}…` : '—'}</option>
        {opts.map(o => <option key={o.id} value={o.id}>{o.nom}</option>)}
      </select>
    );
  }
  if (field.type === 'multiEntity') {
    return (
      <span>
        {entities.map(e => (
          <label key={e.id} style={{ marginRight: 10, fontSize: 13 }}>
            <input type="checkbox" checked={(value || []).includes(e.id)}
              onChange={ev => onChange(ev.target.checked ? [...(value || []), e.id] : (value || []).filter(id => id !== e.id))} />
            {' '}{e.code}
          </label>
        ))}
      </span>
    );
  }
  if (field.type === 'select') {
    return (
      <select required={field.required} value={value || ''} onChange={e => onChange(e.target.value)}>
        <option value="" disabled>{label}…</option>
        {field.options.map(o => <option key={o} value={o}>{optLabel(field, o)}</option>)}
      </select>
    );
  }
  if (field.type === 'multiFk') {
    const opts = lists[field.listKey] || [];
    const arr = value || [];
    return (
      <span style={{ display: 'inline-flex', gap: 12, flexWrap: 'wrap', paddingTop: 4 }}>
        {opts.map(o => (
          <label key={o.id} style={{ fontSize: 13, whiteSpace: 'nowrap' }}>
            <input type="checkbox" checked={arr.map(Number).includes(Number(o.id))}
              onChange={ev => onChange(ev.target.checked ? [...arr, o.id] : arr.filter(x => Number(x) !== Number(o.id)))} />
            {' '}{o.nom}
          </label>
        ))}
      </span>
    );
  }
  if (field.type === 'multiCheck') {
    const arr = value || [];
    return (
      <span style={{ display: 'inline-flex', gap: 12, flexWrap: 'wrap', paddingTop: 4 }}>
        {field.options.map(o => (
          <label key={o} style={{ fontSize: 13, whiteSpace: 'nowrap' }}>
            <input type="checkbox" checked={arr.includes(o)}
              onChange={ev => onChange(ev.target.checked ? [...arr, o] : arr.filter(x => x !== o))} />
            {' '}{optLabel(field, o)}
          </label>
        ))}
      </span>
    );
  }
  if (field.type === 'checkbox') {
    return <label style={{ fontSize: 13 }}><input type="checkbox" checked={!!value} onChange={e => onChange(e.target.checked)} /> {label}</label>;
  }
  // Normalisation de casse à la sortie du champ (Title Case / unités en minuscule ; no-op sinon).
  const onBlurNormalize = e => { const nv = normalizeFieldValue(field, e.target.value); if (nv !== (value || '')) onChange(nv); };
  if (field.type === 'textarea') {
    return (
      <textarea placeholder={label} required={field.required} rows={2} style={{ minWidth: 220 }}
        value={value || ''} onChange={e => onChange(e.target.value)} onBlur={onBlurNormalize} />
    );
  }
  return (
    <input placeholder={field.placeholderKey ? t(field.placeholderKey) : label} required={field.required && !field.readOnly}
      type={field.type || 'text'} value={value || ''} readOnly={field.readOnly}
      onChange={e => onChange(e.target.value)} onBlur={field.readOnly ? undefined : onBlurNormalize}
      style={field.readOnly ? { background: 'var(--color-hover)', color: 'var(--color-text-muted)' } : undefined} />
  );
}
