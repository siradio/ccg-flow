import { useEffect, useState, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import client from '../../api/client';
import * as XLSX from 'xlsx';
import { useAuth, isSuperAdmin, hasSubModuleLevel } from '../../auth/AuthContext';
import Loading from '../../components/Loading';
import { StatusBadge, STATUS_LABELS, STATUS_ORDER, PriorityBadge, PRIORITY_ORDER, PRIORITY_RANK } from './statusLabels.jsx';
import { useSort, SortTh } from '../../components/useSort.jsx';
import { useI18n } from '../../i18n/I18nContext';
import SupplierFormModal from '../Referentials/SupplierFormModal.jsx';
import Pagination from '../../components/Pagination.jsx';

// Rôles de la chaîne de validation du workflow achats : seuls eux (ou super_admin) peuvent exporter.
const EXPORT_ROLES = ['service_achat', 'validateur_besoin', 'controle_gestion', 'finances'];
const canExportAchats = (user) => isSuperAdmin(user) || (user?.roles || []).some(r => EXPORT_ROLES.includes(r.role_code));

const UI_PAGE_SIZE = 20;
const pad2 = (n) => String(n).padStart(2, '0');

// Statuts « clôturés » : plus rien à traiter côté achats → exclus des compteurs d'urgence/retard.
const TERMINAL_STATUSES = ['bon_commande_genere', 'rejetee', 'annulee'];
const todayYmd = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
// date_besoin renvoyée par l'API = texte 'YYYY-MM-DD' (cast serveur, sans décalage de fuseau).
const besoinYmd = (pr) => (typeof pr.date_besoin === 'string' && pr.date_besoin ? pr.date_besoin.slice(0, 10) : null);
const besoinStr = (pr) => { const d = besoinYmd(pr); return d ? d.split('-').reverse().join('/') : '—'; };
const isLate = (pr) => { const d = besoinYmd(pr); return !!d && !TERMINAL_STATUSES.includes(pr.status) && d < todayYmd(); };
const isUrgentOpen = (pr) => !TERMINAL_STATUSES.includes(pr.status) && (pr.priorite === 'critique' || pr.priorite === 'haute');
// Bornes du mois en cours (valeurs par défaut du filtre d'export).
function currentMonthRange() {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  return {
    from: `${y}-${pad2(m + 1)}-01`,
    to: `${y}-${pad2(m + 1)}-${pad2(new Date(y, m + 1, 0).getDate())}`,
  };
}

// On charge l'ensemble des demandes visibles (volume modéré) puis recherche + tri par colonne
// entièrement côté client — même mécanique que les référentiels.
const PAGE_SIZE = 500;

export default function ListPage() {
  const { user } = useAuth();
  const { t, lang } = useI18n();
  const { sort, by, apply } = useSort();
  const [searchParams] = useSearchParams();
  const [prs, setPrs] = useState([]);
  const [total, setTotal] = useState(0);
  const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true);
  // null = pas encore choisi explicitement par l'utilisateur : on déduit alors un défaut
  // sensé de son rôle (un valideur doit voir les demandes des autres par défaut, pas
  // seulement les siennes — sinon "En attente de mon action" au tableau de bord mène à
  // une liste vide en apparence).
  const [mineOnly, setMineOnly] = useState(null);
  // Peut être activé d'entrée via ?pending=true (lien "Voir les demandes" du tableau de bord).
  const [pendingOnly, setPendingOnly] = useState(searchParams.get('pending') === 'true');
  const [addSupplierOpen, setAddSupplierOpen] = useState(false);
  const [toast, setToast] = useState(null);
  // Filtres Entité / BU (côté client — toutes les demandes visibles sont déjà chargées).
  const [entities, setEntities] = useState([]);
  const [businessUnits, setBusinessUnits] = useState([]);
  const [entityFilter, setEntityFilter] = useState('');
  const [buFilter, setBuFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [prioFilter, setPrioFilter] = useState('');
  useEffect(() => {
    client.get('/entities').then(r => setEntities(r.data)).catch(() => {});
    client.get('/business-units').then(r => setBusinessUnits(r.data)).catch(() => setBusinessUnits([]));
  }, []);
  const canAddSupplier = hasSubModuleLevel(user, 'referentiels.suppliers', 'ajout');
  const canManageFees = isSuperAdmin(user) || hasSubModuleLevel(user, 'achats', 'edition');
  function showToast(m) { setToast(m); setTimeout(() => setToast(c => (c === m ? null : c)), 3200); }

  // Export Excel (analyse hors application) — réservé aux valideurs.
  const canExport = canExportAchats(user);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportFrom, setExportFrom] = useState(() => currentMonthRange().from);
  const [exportTo, setExportTo] = useState(() => currentMonthRange().to);
  const [exporting, setExporting] = useState(false);
  async function exportExcel() {
    setExporting(true);
    try {
      const params = {};
      if (exportFrom) params.from = exportFrom;
      if (exportTo) params.to = exportTo;
      const { data } = await client.get('/purchase-requests/export', { params });
      const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR') : '');
      const rows = data.map(r => ({
        'N°': r.numero,
        'Entité': r.entite,
        'Business Unit': r.business_unit || '',
        'Objet': r.objet || '',
        'Demandeur': r.demandeur || '',
        'Priorité': ({ basse: 'Basse', normale: 'Normale', haute: 'Haute', critique: 'Critique' })[r.priorite] || r.priorite || '',
        'Date de besoin': r.date_besoin ? String(r.date_besoin).slice(0, 10).split('-').reverse().join('/') : '',
        'Statut': STATUS_LABELS[r.statut] || r.statut,
        'Montant articles': r.montant_final != null ? Number(r.montant_final) : (r.montant_bon_commande != null ? Number(r.montant_bon_commande) : ''),
        'Frais': r.montant_frais != null ? Number(r.montant_frais) : '',
        'Total général': r.montant_total_general != null ? Number(r.montant_total_general) : (r.montant_final != null ? Number(r.montant_final) : ''),
        'Devise': r.devise || '',
        'Fournisseur retenu': r.fournisseur || '',
        'Bon de commande': r.bon_commande || '',
        'Date BC': fmtDate(r.date_bon_commande),
        'Justification': r.justification || '',
        'Date création': fmtDate(r.created_at),
      }));
      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [{ wch: 18 }, { wch: 10 }, { wch: 16 }, { wch: 30 }, { wch: 22 }, { wch: 12 }, { wch: 14 }, { wch: 24 }, { wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 8 }, { wch: 24 }, { wch: 18 }, { wch: 12 }, { wch: 30 }, { wch: 12 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Achats');
      const suffix = [exportFrom, exportTo].filter(Boolean).join('_') || 'tout';
      XLSX.writeFile(wb, `Achats_${suffix}.xlsx`);
      showToast(t('pr.export.done', { n: rows.length }));
      setExportOpen(false);
    } catch (err) {
      showToast(err.response?.data?.error || t('pr.export.error'));
    } finally {
      setExporting(false);
    }
  }

  const nonDemandeurEntities = useMemo(() => {
    if (!user) return [];
    if (isSuperAdmin(user)) return 'all';
    const ids = user.roles.filter(r => r.role_code !== 'demandeur').map(r => r.entity_id);
    return [...new Set(ids)];
  }, [user]);

  const canSeeEntityWide = nonDemandeurEntities === 'all' || nonDemandeurEntities.length > 0;
  const effectiveMineOnly = pendingOnly ? false : (mineOnly === null ? !canSeeEntityWide : mineOnly);

  function toggleMineOnly(checked) {
    setMineOnly(checked);
    if (checked) setPendingOnly(false);
  }

  function togglePendingOnly(checked) {
    setPendingOnly(checked);
    if (checked) setMineOnly(false);
  }

  useEffect(() => {
    setLoading(true);
    let params = { page: 1, pageSize: PAGE_SIZE };
    if (pendingOnly) params = { ...params, pendingAction: 'true' };
    else if (effectiveMineOnly || !canSeeEntityWide) params = { ...params, mine: 'true' };
    client.get('/purchase-requests', { params })
      .then(res => { setPrs(res.data.items); setTotal(res.data.total); })
      .finally(() => setLoading(false));
  }, [effectiveMineOnly, pendingOnly, canSeeEntityWide]);

  // La BU n'a de sens que pour SOGUIPAL → le filtre BU n'apparaît que si cette entité est sélectionnée.
  const soguipalEntity = entities.find(e => e.code === 'SOGUIPAL');
  const isSoguipalSelected = soguipalEntity && Number(entityFilter) === Number(soguipalEntity.id);

  // Recherche libre : numéro, entité, objet, demandeur, ou date (JJ/MM/AAAA).
  const dateStr = (d) => new Date(d).toLocaleDateString(lang === 'en' ? 'en-US' : 'fr-FR');
  const term = q.trim().toLowerCase();
  const byEntity = entityFilter ? prs.filter(pr => Number(pr.entity_id) === Number(entityFilter)) : prs;
  const byBu = (isSoguipalSelected && buFilter) ? byEntity.filter(pr => Number(pr.business_unit_id) === Number(buFilter)) : byEntity;
  const byStatus = statusFilter ? byBu.filter(pr => pr.status === statusFilter) : byBu;
  const byPrio = prioFilter ? byStatus.filter(pr => (pr.priorite || 'normale') === prioFilter) : byStatus;
  const filtered = !term ? byPrio : byPrio.filter(pr =>
    [pr.numero, pr.entity_code, pr.objet, `${pr.requester_prenom || ''} ${pr.requester_nom || ''}`, dateStr(pr.created_at)]
      .some(v => String(v || '').toLowerCase().includes(term))
  );
  const rows = apply(filtered);
  // Pagination client : 20 par page ; retour page 1 quand la recherche/les filtres changent le total.
  const [page, setPage] = useState(1);
  useEffect(() => { setPage(1); }, [q, effectiveMineOnly, pendingOnly, entityFilter, buFilter, statusFilter, prioFilter]);
  // Compteurs de backlog (sur l'ensemble visible, hors recherche) : urgentes à traiter + en retard.
  const urgentCount = prs.filter(isUrgentOpen).length;
  const lateCount = prs.filter(isLate).length;
  const pageRows = rows.slice((page - 1) * UI_PAGE_SIZE, page * UI_PAGE_SIZE);

  return (
    <div>
      {toast && (
        <div className="alert alert-success" style={{ position: 'fixed', top: 16, right: 16, zIndex: 3000, boxShadow: '0 4px 16px rgba(0,0,0,0.15)' }}>
          {toast}
        </div>
      )}
      <div className="page-header">
        <h1 className="page-title">{t('nav.purchases')}</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <nav className="subnav" style={{ margin: 0 }}>
            {canExport && (
              <Link to="/purchase-requests/rapport" style={{ '--tab': '#6366f1' }}>{t('pr.reportBtn')}</Link>
            )}
            {canExport && (
              <Link to="/purchase-requests/suivi-charges" style={{ '--tab': '#0d9488' }}>{t('pr.chargesBtn')}</Link>
            )}
            {canExport && (
              <button type="button" className="subnav-group" style={{ '--tab': '#f59e0b' }} onClick={() => setExportOpen(o => !o)}>{t('pr.export.btn')}</button>
            )}
            {canAddSupplier && (
              <button type="button" className="subnav-group" style={{ '--tab': '#0ea5e9' }} onClick={() => setAddSupplierOpen(true)}>{t('refx.addSupplierBtn')}</button>
            )}
            {canManageFees && (
              <Link to="/purchase-requests/frais" style={{ '--tab': '#8b5cf6' }}>{t('pr.feeTypesBtn')}</Link>
            )}
            {canManageFees && (
              <Link to="/purchase-requests/motifs-reception" style={{ '--tab': '#22c55e' }}>{t('pr.receptionMotifsBtn')}</Link>
            )}
          </nav>
          <Link to="/purchase-requests/new" className="btn btn-primary">{t('pr.newBtn')}</Link>
        </div>
      </div>

      {canExport && exportOpen && (
        <div className="card" style={{ marginBottom: 16, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="field">{t('pr.export.from')}
            <input type="date" value={exportFrom} onChange={e => setExportFrom(e.target.value)} />
          </label>
          <label className="field">{t('pr.export.to')}
            <input type="date" value={exportTo} onChange={e => setExportTo(e.target.value)} />
          </label>
          <button type="button" className="btn btn-primary" disabled={exporting} onClick={exportExcel}>
            {exporting ? t('pr.export.running') : t('pr.export.download')}
          </button>
          <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{t('pr.export.hint')}</span>
        </div>
      )}

      {addSupplierOpen && (
        <SupplierFormModal
          onClose={() => setAddSupplierOpen(false)}
          onCreated={() => { setAddSupplierOpen(false); showToast(t('refx.supplierAdded')); }}
        />
      )}

      {(urgentCount > 0 || lateCount > 0) && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
          {urgentCount > 0 && (
            <span className="badge" style={{ background: 'var(--status-amber-bg)', color: 'var(--status-amber-fg)', fontWeight: 600 }}>
              ⚡ {t('pr.urgentBanner', { n: urgentCount })}
            </span>
          )}
          {lateCount > 0 && (
            <span className="badge" style={{ background: 'var(--status-red-bg)', color: 'var(--status-red-fg)', fontWeight: 600 }}>
              ⏰ {t('pr.lateBanner', { n: lateCount })}
            </span>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 20, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <input type="search" value={q} onChange={e => setQ(e.target.value)}
          placeholder={t('pr.searchPlaceholder')} style={{ minWidth: 280, flex: '0 1 340px' }} />
        <select value={entityFilter} aria-label={t('prc.entity')} style={{ minWidth: 150 }}
          onChange={e => { const v = e.target.value; setEntityFilter(v); if (!(soguipalEntity && Number(v) === Number(soguipalEntity.id))) setBuFilter(''); }}>
          <option value="">{t('pr.allEntities')}</option>
          {entities.map(en => <option key={en.id} value={en.id}>{en.code}</option>)}
        </select>
        {isSoguipalSelected && (
          <select value={buFilter} aria-label={t('stockreleve.bu')} style={{ minWidth: 150 }}
            onChange={e => setBuFilter(e.target.value)}>
            <option value="">{t('cockpit.allBu')}</option>
            {businessUnits.map(b => <option key={b.id} value={b.id}>{b.nom}</option>)}
          </select>
        )}
        <select value={statusFilter} aria-label={t('pr.th.status')} style={{ minWidth: 160 }}
          onChange={e => setStatusFilter(e.target.value)}>
          <option value="">{t('pr.allStatuses')}</option>
          {STATUS_ORDER.map(s => <option key={s} value={s}>{t(`pstatus.${s}`)}</option>)}
        </select>
        <select value={prioFilter} aria-label={t('pr.th.priority')} style={{ minWidth: 140 }}
          onChange={e => setPrioFilter(e.target.value)}>
          <option value="">{t('pr.allPriorities')}</option>
          {PRIORITY_ORDER.map(p => <option key={p} value={p}>{t('ppriority.' + p)}</option>)}
        </select>
        {canSeeEntityWide && (
          <>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={effectiveMineOnly} onChange={e => toggleMineOnly(e.target.checked)} /> {t('pr.mineOnly')}
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <input type="checkbox" checked={pendingOnly} onChange={e => togglePendingOnly(e.target.checked)} /> {t('pr.needsAction')}
            </label>
          </>
        )}
      </div>

      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap">
          {loading ? <Loading /> : (
            <table>
              <thead>
                <tr>
                  <SortTh label={t('pr.th.number')} colKey="numero" get={r => r.numero} sort={sort} by={by} />
                  <SortTh label={t('pr.th.priority')} colKey="priority" get={r => PRIORITY_RANK[r.priorite] || 0} sort={sort} by={by} />
                  <SortTh label={t('pr.th.needBy')} colKey="needBy" get={r => besoinYmd(r)} sort={sort} by={by} />
                  <SortTh label={t('pr.th.entity')} colKey="entity" get={r => r.entity_code} sort={sort} by={by} />
                  <SortTh label={t('pr.th.subject')} colKey="objet" get={r => r.objet} sort={sort} by={by} />
                  <SortTh label={t('pr.th.requester')} colKey="requester" get={r => `${r.requester_prenom || ''} ${r.requester_nom || ''}`.trim()} sort={sort} by={by} />
                  <SortTh label={t('pr.th.status')} colKey="status" get={r => r.status} sort={sort} by={by} />
                  <SortTh label={t('pr.th.reception')} colKey="reception" get={r => r.status === 'bon_commande_genere' ? (r.receptionnee ? 2 : 1) : 0} sort={sort} by={by} />
                  <SortTh label={t('pr.th.createdAt')} colKey="created_at" get={r => new Date(r.created_at).getTime()} sort={sort} by={by} />
                </tr>
              </thead>
              <tbody>
                {pageRows.map(pr => (
                  <tr key={pr.id}>
                    <td><Link to={`/purchase-requests/${pr.id}`}>{pr.numero}</Link></td>
                    <td><PriorityBadge priorite={pr.priorite} /></td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {pr.date_besoin ? (
                        <span style={isLate(pr) ? { color: 'var(--status-red-fg)', fontWeight: 600 } : undefined}>
                          {besoinStr(pr)}{isLate(pr) && ' ⏰'}
                        </span>
                      ) : <span style={{ color: 'var(--color-text-muted)' }}>—</span>}
                    </td>
                    <td>{pr.entity_code}</td>
                    <td>{pr.objet}</td>
                    <td>{pr.requester_prenom} {pr.requester_nom}</td>
                    <td><StatusBadge status={pr.status} /></td>
                    <td>
                      {pr.status === 'bon_commande_genere' ? (
                        <span className="badge" style={pr.receptionnee
                          ? { background: 'var(--status-green-bg)', color: 'var(--status-green-fg)' }
                          : { background: 'var(--status-amber-bg, #fef3c7)', color: 'var(--status-amber-fg, #b45309)' }}>
                          {pr.receptionnee ? t('pr.reception.received') : t('pr.reception.pending')}
                        </span>
                      ) : <span style={{ color: 'var(--color-text-muted)' }}>—</span>}
                    </td>
                    <td>{dateStr(pr.created_at)}</td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <tr><td className="empty-row" colSpan={9}>
                    {term ? t('pr.emptySearch') : pendingOnly ? t('pr.emptyPending') : t('pr.empty')}
                  </td></tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {!loading && <Pagination page={page} total={rows.length} pageSize={UI_PAGE_SIZE} onPage={setPage} />}

      {!loading && total > 0 && (
        <div style={{ marginTop: 12, fontSize: 13, color: 'var(--color-text-muted)' }}>
          <span>{term ? `${rows.length} / ${total}` : t('pr.totalCount', { n: total })}</span>
          {total >= PAGE_SIZE && <span> — {t('pr.truncated', { n: PAGE_SIZE })}</span>}
        </div>
      )}
    </div>
  );
}
