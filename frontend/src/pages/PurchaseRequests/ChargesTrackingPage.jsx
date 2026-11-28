import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import client from '../../api/client';
import { useAuth, isSuperAdmin } from '../../auth/AuthContext';
import Loading from '../../components/Loading';
import { useSort, SortTh } from '../../components/useSort.jsx';
import Pagination from '../../components/Pagination.jsx';
import { useAchatFormat } from './useAchatFormat';

const PAGE_SIZE = 20;
// Conteneur de tableau défilant (barres verticale + horizontale) avec en-tête figé.
const scrollWrapStyle = { maxHeight: '58vh', overflow: 'auto' };

// Suivi des charges (Achats — Lot 3) : liste des bons de commande émis, répartis en « Engagements en
// cours » (non réceptionnés / partiels) et « Charges réceptionnées » (complètes / soldées), avec le
// montant commandé, le montant réceptionné (= à facturer) et l'écart. Sert au rapprochement avec la
// comptabilité. Période = date de réception (décision métier), appliquée au tableau des réceptionnées.
// Même accès que l'export (valideurs). Page et impression en français (documents toujours en français).
const REPORT_ROLES = ['service_achat', 'validateur_besoin', 'controle_gestion', 'finances'];
const canSeeCharges = (user) => isSuperAdmin(user) || (user?.roles || []).some(r => REPORT_ROLES.includes(r.role_code));

const EN_COURS = ['non_receptionnee', 'partielle'];
const RECU = ['complete', 'soldee'];
const STATUT_LABEL = {
  non_receptionnee: 'Non réceptionnée',
  partielle: 'Partielle',
  complete: 'Complète',
  soldee: 'Soldée',
};
const STATUT_COLOR = {
  non_receptionnee: { bg: '#f1f5f9', fg: '#475569' },
  partielle: { bg: '#fef3c7', fg: '#92400e' },
  complete: { bg: '#dcfce7', fg: '#166534' },
  soldee: { bg: '#e0e7ff', fg: '#3730a3' },
};

const pad2 = (n) => String(n).padStart(2, '0');
function currentMonthRange() {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  return { from: `${y}-${pad2(m + 1)}-01`, to: `${y}-${pad2(m + 1)}-${pad2(new Date(y, m + 1, 0).getDate())}` };
}
// Date de réception = chaîne 'YYYY-MM-DD' (castée côté serveur, insensible au fuseau) ; les timestamps
// (date de solde, date BC) sont formatés via Date. dateStr gère les deux formes.
const isYmd = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
const dateStr = (d) => (!d ? '—' : isYmd(d) ? d.split('-').reverse().join('/') : new Date(d).toLocaleDateString('fr-FR'));
// 'YYYY-MM-DD' local d'un timestamp (date de solde), pour comparaison de période sans décalage de fuseau.
const localYmd = (d) => { if (!d) return null; const t = new Date(d); return `${t.getFullYear()}-${pad2(t.getMonth() + 1)}-${pad2(t.getDate())}`; };
// Date de réception de référence : dernière réception, ou date de solde si soldée sans réception.
const recDate = (r) => r.date_derniere_reception || (r.reception_statut === 'soldee' ? r.reception_soldee_at : null);
// Même date normalisée en 'YYYY-MM-DD' pour le filtre de période.
const recYmd = (r) => r.date_derniere_reception || (r.reception_statut === 'soldee' ? localYmd(r.reception_soldee_at) : null);
const num = (v) => Number(v) || 0;
const ecartOf = (r) => num(r.montant_commande) - num(r.montant_recu);

export default function ChargesTrackingPage() {
  const { user } = useAuth();
  const { money } = useAchatFormat();
  const { sort, by, apply } = useSort();
  const [from, setFrom] = useState(() => currentMonthRange().from);
  const [to, setTo] = useState(() => currentMonthRange().to);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [bu, setBu] = useState('');
  const [entite, setEntite] = useState('');
  const [q, setQ] = useState('');

  function load() {
    setLoading(true);
    client.get('/purchase-requests/charges-tracking')
      .then(res => setRows(res.data || []))
      .finally(() => setLoading(false));
  }
  useEffect(load, []);

  const buOptions = useMemo(() => [...new Set(rows.map(r => r.business_unit).filter(Boolean))].sort(), [rows]);
  const entiteOptions = useMemo(() => [...new Set(rows.map(r => r.entite).filter(Boolean))].sort(), [rows]);

  const term = q.trim().toLowerCase();
  const base = useMemo(() => rows.filter(r =>
    (!bu || r.business_unit === bu) &&
    (!entite || r.entite === entite) &&
    (!term || [r.numero, r.objet, r.demandeur, r.fournisseur, r.bon_commande].some(v => String(v || '').toLowerCase().includes(term)))
  ), [rows, bu, entite, term]);

  // Engagements en cours : toutes les commandes ouvertes (non réceptionnées / partielles), vue à date,
  // indépendante de la période. Charges réceptionnées : filtrées sur la date de réception (période).
  const enCours = useMemo(() => base.filter(r => EN_COURS.includes(r.reception_statut)), [base]);
  const recus = useMemo(() => base.filter(r => {
    if (!RECU.includes(r.reception_statut)) return false;
    const d = recYmd(r);
    if (from && (!d || d < from)) return false;
    if (to && (!d || d > to)) return false;
    return true;
  }), [base, from, to]);

  // KPIs
  const engageMontant = useMemo(() => enCours.reduce((s, r) => s + num(r.montant_commande), 0), [enCours]);
  const engageReste = useMemo(() => enCours.reduce((s, r) => s + ecartOf(r), 0), [enCours]);
  const recuMontant = useMemo(() => recus.reduce((s, r) => s + num(r.montant_recu), 0), [recus]);
  const recuEcart = useMemo(() => recus.reduce((s, r) => s + ecartOf(r), 0), [recus]);

  const sortedEnCours = apply(enCours);
  const sortedRecus = apply(recus);

  if (!canSeeCharges(user)) return <Navigate to="/purchase-requests" replace />;

  function resetFilters() { setBu(''); setEntite(''); setQ(''); }
  const hasClientFilter = bu || entite || term;
  const periodeLabel = `${from ? dateStr(from) : '…'} au ${to ? dateStr(to) : '…'}`;

  function exportExcel() {
    const mapRow = (r, section) => ({
      'Section': section,
      'N° demande': r.numero, 'Entité': r.entite, 'Business Unit': r.business_unit || '',
      'Objet': r.objet || '', 'Fournisseur': r.fournisseur || '',
      'Bon de commande': r.bon_commande || '', 'Date BC': dateStr(r.date_bon_commande),
      'Statut réception': STATUT_LABEL[r.reception_statut] || r.reception_statut,
      'Nb réceptions': num(r.nb_receptions),
      'Dernière réception': dateStr(recDate(r)),
      'Montant commandé': num(r.montant_commande),
      'Montant à facturer': num(r.montant_recu),
      'Écart': ecartOf(r),
      'Devise': r.devise || '',
    });
    const data = [
      ...sortedEnCours.map(r => mapRow(r, 'Engagement en cours')),
      ...sortedRecus.map(r => mapRow(r, 'Charge réceptionnée')),
    ];
    const ws = XLSX.utils.json_to_sheet(data);
    ws['!cols'] = [{ wch: 20 }, { wch: 18 }, { wch: 10 }, { wch: 16 }, { wch: 30 }, { wch: 24 }, { wch: 18 }, { wch: 12 }, { wch: 16 }, { wch: 12 }, { wch: 14 }, { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 8 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Suivi des charges');
    XLSX.writeFile(wb, `Suivi_charges_${[from, to].filter(Boolean).join('_') || 'tout'}.xlsx`);
  }

  // Impression : document autonome en français (évite le chrome de l'application), à enregistrer en PDF.
  function printSuivi() {
    const esc = (s) => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const tbl = (list, withDate) => `
      <table>
        <thead><tr>
          <th>N°</th><th>Entité</th><th>BU</th><th>Objet</th><th>Fournisseur</th><th>BC</th>
          <th>Statut</th>${withDate ? '<th>Dern. réception</th>' : ''}
          <th class="n">Commandé</th><th class="n">À facturer</th><th class="n">Écart</th>
        </tr></thead>
        <tbody>
          ${list.length === 0 ? `<tr><td colspan="${withDate ? 11 : 10}" class="empty">Aucune ligne.</td></tr>` : list.map(r => `
            <tr>
              <td>${esc(r.numero)}</td><td>${esc(r.entite)}</td><td>${esc(r.business_unit || '—')}</td>
              <td>${esc(r.objet || '')}</td><td>${esc(r.fournisseur || '—')}</td><td>${esc(r.bon_commande || '—')}</td>
              <td>${esc(STATUT_LABEL[r.reception_statut] || r.reception_statut)}</td>
              ${withDate ? `<td>${esc(dateStr(recDate(r)))}</td>` : ''}
              <td class="n">${esc(money(r.montant_commande))} ${esc(r.devise || '')}</td>
              <td class="n">${esc(money(r.montant_recu))} ${esc(r.devise || '')}</td>
              <td class="n">${esc(money(ecartOf(r)))} ${esc(r.devise || '')}</td>
            </tr>`).join('')}
        </tbody>
      </table>`;
    const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Suivi des charges</title>
      <style>
        * { font-family: Arial, Helvetica, sans-serif; }
        body { margin: 24px; color: #111; }
        h1 { font-size: 18px; margin: 0 0 2px; }
        h2 { font-size: 14px; margin: 22px 0 6px; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; }
        .meta { font-size: 11px; color: #555; margin-bottom: 8px; }
        .kpis { display: flex; gap: 10px; flex-wrap: wrap; margin: 10px 0 4px; }
        .kpi { border: 1px solid #e2e8f0; border-radius: 6px; padding: 6px 10px; font-size: 11px; }
        .kpi b { display: block; font-size: 15px; margin-top: 2px; }
        table { width: 100%; border-collapse: collapse; font-size: 10.5px; }
        th, td { border: 1px solid #e2e8f0; padding: 4px 6px; text-align: left; vertical-align: top; }
        th { background: #f8fafc; }
        td.n, th.n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
        .empty { text-align: center; color: #777; font-style: italic; }
        @media print { body { margin: 10mm; } h2 { page-break-after: avoid; } }
      </style></head><body>
      <h1>Suivi des charges — Achats</h1>
      <div class="meta">Groupe CCG · Édité le ${esc(dateStr(new Date()))} · Période de réception : ${esc(periodeLabel)}${entite ? ` · Entité : ${esc(entite)}` : ''}${bu ? ` · BU : ${esc(bu)}` : ''}</div>
      <div class="kpis">
        <div class="kpi">Engagements en cours<b>${esc(enCours.length)} commande(s)</b></div>
        <div class="kpi">Reste à réceptionner (engagé)<b>${esc(money(engageReste))}</b></div>
        <div class="kpi">Réceptionné sur la période<b>${esc(money(recuMontant))}</b></div>
        <div class="kpi">Charges réceptionnées<b>${esc(recus.length)} commande(s)</b></div>
      </div>
      <h2>Engagements en cours (commandes non soldées, à date)</h2>
      ${tbl(sortedEnCours, false)}
      <h2>Charges réceptionnées sur la période (${esc(periodeLabel)})</h2>
      ${tbl(sortedRecus, true)}
      </body></html>`;
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(html);
    w.document.close();
    w.focus();
    setTimeout(() => w.print(), 300);
  }

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">Suivi des charges</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link to="/purchase-requests" className="btn btn-secondary">← Liste des demandes</Link>
          <button className="btn btn-secondary" disabled={sortedEnCours.length + sortedRecus.length === 0} onClick={exportExcel}>Exporter Excel</button>
          <button className="btn btn-secondary" disabled={sortedEnCours.length + sortedRecus.length === 0} onClick={printSuivi}>Imprimer / PDF</button>
        </div>
      </div>

      {/* Période (date de réception) */}
      <div className="card" style={{ marginBottom: 12, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label className="field">Du<input type="date" value={from} onChange={e => setFrom(e.target.value)} /></label>
        <label className="field">Au<input type="date" value={to} onChange={e => setTo(e.target.value)} /></label>
        <button className="btn btn-secondary btn-sm" onClick={load}>Rafraîchir</button>
        <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>
          La période s'applique à la <b>date de réception</b> (tableau des charges réceptionnées). Les engagements en cours sont affichés à date.
        </span>
      </div>

      {loading ? <Loading /> : (
        <>
          {/* KPIs */}
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 14 }}>
            <Kpi label="Engagements en cours" value={enCours.length} sub="commandes non soldées" />
            <Kpi label="Reste à réceptionner" value={money(engageReste)} sub={`sur ${money(engageMontant)} engagé`} />
            <Kpi label="Réceptionné sur la période" value={money(recuMontant)} sub="montant à facturer" />
            <Kpi label="Écart réceptionnées" value={money(recuEcart)} sub="commandé − reçu (soldes)" />
          </div>

          {/* Filtres client */}
          <div className="card" style={{ marginBottom: 12, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Rechercher (n°, objet, fournisseur, BC…)" style={{ minWidth: 240 }} />
            {entiteOptions.length > 1 && (
              <label className="field">Entité
                <select value={entite} onChange={e => setEntite(e.target.value)}><option value="">Toutes</option>{entiteOptions.map(o => <option key={o} value={o}>{o}</option>)}</select>
              </label>
            )}
            {buOptions.length > 0 && (
              <label className="field" style={{ minWidth: 180 }}>Business Unit
                <select value={bu} onChange={e => setBu(e.target.value)}><option value="">Toutes</option>{buOptions.map(o => <option key={o} value={o}>{o}</option>)}</select>
              </label>
            )}
            {hasClientFilter && <button className="btn btn-secondary btn-sm" onClick={resetFilters}>Réinitialiser</button>}
          </div>

          {/* Engagements en cours */}
          <SectionTable
            title="Engagements en cours"
            hint="Commandes émises non encore soldées (non réceptionnées ou partielles) — vue à date."
            rows={sortedEnCours} sort={sort} by={by} money={money} withDate={false}
          />

          {/* Charges réceptionnées */}
          <SectionTable
            title={`Charges réceptionnées · ${periodeLabel}`}
            hint="Commandes complètes ou soldées dont la réception tombe dans la période. Montant à facturer = quantités reçues × prix retenu."
            rows={sortedRecus} sort={sort} by={by} money={money} withDate
          />
        </>
      )}
    </div>
  );
}

function SectionTable({ title, hint, rows, sort, by, money, withDate }) {
  const num0 = (v) => Number(v) || 0;
  const ecart = (r) => num0(r.montant_commande) - num0(r.montant_recu);
  const colCount = withDate ? 11 : 10;
  const [page, setPage] = useState(1);
  // Revenir à la 1ʳᵉ page quand les lignes changent (période, filtres, tri).
  useEffect(() => { setPage(1); }, [rows]);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const curPage = Math.min(page, pageCount);
  const pageRows = rows.slice((curPage - 1) * PAGE_SIZE, curPage * PAGE_SIZE);
  return (
    <div style={{ marginBottom: 18 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 4 }}>
        <h2 style={{ fontSize: 16, margin: 0 }}>{title}</h2>
        <span style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>{rows.length} commande(s)</span>
      </div>
      <p style={{ fontSize: 12, color: 'var(--color-text-muted)', margin: '0 0 8px' }}>{hint}</p>
      <div className="card" style={{ padding: 0 }}>
        <div className="table-wrap table-scroll" style={scrollWrapStyle}>
          <table>
            <thead><tr>
              <SortTh label="N°" colKey="numero" get={r => r.numero} sort={sort} by={by} />
              <SortTh label="Entité" colKey="entite" get={r => r.entite} sort={sort} by={by} />
              <SortTh label="BU" colKey="bu" get={r => r.business_unit} sort={sort} by={by} />
              <SortTh label="Objet" colKey="objet" get={r => r.objet} sort={sort} by={by} />
              <SortTh label="Fournisseur" colKey="fournisseur" get={r => r.fournisseur} sort={sort} by={by} />
              <SortTh label="BC" colKey="bc" get={r => r.bon_commande} sort={sort} by={by} />
              <SortTh label="Statut" colKey="statut" get={r => r.reception_statut} sort={sort} by={by} />
              {withDate && <SortTh label="Dern. réception" colKey="drec" get={r => new Date(recDate(r) || 0).getTime()} sort={sort} by={by} />}
              <SortTh label="Commandé" colKey="cmd" get={r => num0(r.montant_commande)} sort={sort} by={by} className="num" />
              <SortTh label="À facturer" colKey="fact" get={r => num0(r.montant_recu)} sort={sort} by={by} className="num" />
              <SortTh label="Écart" colKey="ecart" get={r => ecart(r)} sort={sort} by={by} className="num" />
            </tr></thead>
            <tbody>
              {pageRows.map((r, i) => {
                const c = STATUT_COLOR[r.reception_statut] || STATUT_COLOR.non_receptionnee;
                return (
                  <tr key={r.numero + '_' + i}>
                    <td>{r.numero}</td>
                    <td>{r.entite}</td>
                    <td>{r.business_unit || '—'}</td>
                    <td>{r.objet}</td>
                    <td>{r.fournisseur || '—'}</td>
                    <td>{r.bon_commande || '—'}</td>
                    <td><span style={{ background: c.bg, color: c.fg, borderRadius: 10, padding: '2px 8px', fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>{STATUT_LABEL[r.reception_statut] || r.reception_statut}</span></td>
                    {withDate && <td>{dateStr(recDate(r))}</td>}
                    <td className="num" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{money(r.montant_commande)} {r.devise || ''}</td>
                    <td className="num" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontWeight: 700 }}>{money(r.montant_recu)} {r.devise || ''}</td>
                    <td className="num" style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: ecart(r) > 0 ? '#b45309' : 'inherit' }}>{money(ecart(r))} {r.devise || ''}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td className="empty-row" colSpan={colCount}>Aucune commande.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      <Pagination page={curPage} total={rows.length} pageSize={PAGE_SIZE} onPage={setPage} />
    </div>
  );
}

function Kpi({ label, value, sub }) {
  return (
    <div className="card" style={{ flex: '1 1 170px', minWidth: 170 }}>
      <div style={{ fontSize: 12, color: 'var(--color-text-muted)', textTransform: 'uppercase', letterSpacing: 0.3 }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 800, marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: 'var(--color-text-muted)', marginTop: 2 }}>{sub}</div>}
    </div>
  );
}
