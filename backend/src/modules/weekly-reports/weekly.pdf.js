// =============================================================================
// Documents PDF du module Rapport hebdomadaire BU (générés en français) :
//   - generateReportPdf(report)      : rapport détaillé d'une BU (bandeau KPI + sections).
//   - generateSynthesePdf(synthese)  : synthèse groupe d'une semaine (toutes BU + total).
// Réutilise les helpers partagés utils/pdf (en-tête CCG, tableaux zébrés, pagination, montants).
// =============================================================================
const { renderPdf, renderLetterhead, simpleTable, money, BRAND_BLUE, BRAND_NAVY, MUTED_GRAY, PAGE_WIDTH } = require('../../utils/pdf');

const frDate = (v) => {
  if (!v) return '—';
  const d = v instanceof Date ? v : new Date(v);
  if (isNaN(d.getTime())) return String(v);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};
const GABARIT_LBL = { production: 'Production', negoce: 'Négoce', immobilier: 'Immobilier' };
const STATUT_LBL = { brouillon: 'Brouillon', soumis: 'Soumis', valide: 'Validé' };
// Formatte une valeur de cellule : nombre → montant/quantité à la française, sinon tel quel.
const cell = (v) => (v === null || v === undefined || v === '' ? '—' : (typeof v === 'number' ? money(v, 2) : String(v)));
const pct = (v) => (v === null || v === undefined || v === '' ? '—' : `${money(v, 1)} %`);

// Colonnes retenues au PDF pour chaque section répétable (lisibilité A4 portrait).
const REPEAT_COLS = {
  production:        [['reference', 'Référence', 150, 'left'], ['total', 'Total', 70, 'right'], ['objectif', 'Objectif', 70, 'right'], ['pct', '% réal.', 55, 'right'], ['non_conformes', 'NC', 50, 'right'], ['taux_nc', '% NC', 50, 'right']],
  consommations:     [['matiere', 'Matière', 180, 'left'], ['reel', 'Réel', 80, 'right'], ['taux_perte', '% perte', 70, 'right'], ['seuil_tolere', 'Seuil', 60, 'right'], ['alerte', 'Alerte', 50, 'left']],
  stocks:            [['article', 'Article', 170, 'left'], ['entrees', 'Entrées', 70, 'right'], ['sorties', 'Sorties', 70, 'right'], ['fin', 'Stock fin', 70, 'right'], ['couverture', 'Couv. (j)', 60, 'right'], ['alerte', '!', 25, 'left']],
  indicateurs_metier:[['indicateur', 'Indicateur', 250, 'left'], ['valeur', 'Semaine', 90, 'right'], ['cible', 'Cible', 110, 'left']],
  ventes_produit:    [['produit', 'Produit', 300, 'left'], ['total', 'Total semaine', 150, 'right']],
  stocks_rotation_ca:[['produit', 'Produit', 150, 'left'], ['ventes', 'Ventes', 70, 'right'], ['fin', 'Stock fin', 70, 'right'], ['couverture', 'Couv. (j)', 55, 'right'], ['ca_semaine', 'CA', 90, 'right'], ['pct', '% réal.', 50, 'right']],
  appros:            [['commande', 'Commande', 130, 'left'], ['produit', 'Produit', 130, 'left'], ['statut', 'Statut', 110, 'left'], ['date_arrivee', 'Arrivée', 110, 'left']],
  occupation:        [['lot', 'Lot', 110, 'left'], ['locataire', 'Locataire', 130, 'left'], ['statut', 'Statut', 70, 'left'], ['encaisse_mois', 'Encaissé mois', 100, 'right'], ['reste_mois', 'Reste', 80, 'right']],
  alertes:           [['sujet', 'Sujet', 150, 'left'], ['impact', 'Impact', 120, 'left'], ['action', 'Action', 125, 'left'], ['statut', 'Statut', 95, 'left']],
};

// Bandeau de cartes KPI (CA / %obj · Volume · Trésorerie · Gasoil · Alertes).
function kpiBand(doc, k) {
  const cards = [
    { label: 'CA semaine (GNF)', value: money(k.ca || 0, 0), sub: k.pct_ca !== null ? `${money(k.pct_ca, 1)} % obj.` : '' },
    { label: k.volume_label || 'Volume', value: `${money(k.volume || 0, 0)}`, sub: k.volume_unite || '' },
    { label: 'Trésorerie fin sem.', value: money(k.tresorerie || 0, 0), sub: 'GNF' },
    { label: 'Gasoil semaine', value: money(k.gasoil || 0, 0), sub: 'litres' },
    { label: 'Alertes', value: String(k.alertes || 0), sub: k.alertes ? 'à traiter' : 'RAS' },
  ];
  const gap = 8;
  const w = (PAGE_WIDTH - gap * (cards.length - 1)) / cards.length;
  const h = 58;
  const top = doc.y;
  cards.forEach((c, i) => {
    const x = 50 + i * (w + gap);
    const alert = c.label === 'Alertes' && k.alertes;
    doc.roundedRect(x, top, w, h, 6).fill(alert ? '#fef2f2' : '#f3f4f6');
    doc.fillColor(MUTED_GRAY).fontSize(7).font('Helvetica').text(c.label.toUpperCase(), x + 7, top + 7, { width: w - 14 });
    doc.fillColor(alert ? '#dc2626' : BRAND_NAVY).fontSize(13).font('Helvetica-Bold').text(c.value, x + 7, top + 20, { width: w - 14 });
    if (c.sub) doc.fillColor(MUTED_GRAY).fontSize(7.5).font('Helvetica').text(c.sub, x + 7, top + 40, { width: w - 14 });
  });
  doc.y = top + h + 14;
  doc.x = 50;
  doc.fillColor('black');
}

function drawSection(doc, section) {
  if (doc.y > doc.page.height - 140) doc.addPage();
  // Bandeau d'en-tête de section coloré (comme dans le classeur).
  doc.moveDown(0.4);
  const bandY = doc.y;
  doc.rect(50, bandY, PAGE_WIDTH, 20).fill(BRAND_BLUE);
  doc.fillColor('white').fontSize(11).font('Helvetica-Bold').text(section.titre, 56, bandY + 5, { width: PAGE_WIDTH - 12 });
  doc.y = bandY + 24;
  doc.x = 50;
  doc.fillColor('black');
  if (section.type === 'fixed') {
    const cols = [
      { key: 'ind', label: 'Indicateur', width: 215 },
      { key: 'val', label: 'Valeur', width: 100, align: 'right' },
      { key: 'obj', label: 'Objectif', width: 95, align: 'right' },
      { key: 'pct', label: '% réal.', width: 85, align: 'right' },
    ];
    const rows = section.lines.map((l) => ({
      ind: l.libelle + (l.unite ? ` (${l.unite})` : ''),
      val: cell(l.data?.valeur), obj: cell(l.data?.objectif), pct: pct(l.data?.pct),
    }));
    simpleTable(doc, cols, rows);
  } else {
    const spec = REPEAT_COLS[section.key] || section.columns.slice(0, 5).map((c) => [c.key, c.label, Math.floor(PAGE_WIDTH / Math.min(5, section.columns.length)), 'left']);
    const cols = spec.map(([key, label, width, align]) => ({ key, label, width, align: align || 'left' }));
    const rows = section.lines.map((l) => {
      const r = {};
      for (const c of cols) r[c.key] = cell(l.data?.[c.key]);
      return r;
    });
    simpleTable(doc, cols, rows);
  }
}

async function generateReportPdf(report, kpis) {
  return renderPdf((doc) => {
    renderLetterhead(doc, `Rapport hebdomadaire — ${report.bu_nom}`, null);
    doc.fontSize(10).font('Helvetica').fillColor('black');
    doc.text(`Semaine du ${frDate(report.semaine_du)} au ${frDate(report.semaine_au)}  ·  ${report.jours_travailles} jours travaillés  ·  ${GABARIT_LBL[report.gabarit] || report.gabarit}`);
    doc.text(`Directeur de BU : ${report.directeur || '—'}     Statut : ${STATUT_LBL[report.statut] || report.statut}`);
    doc.moveDown(0.6);
    kpiBand(doc, kpis);
    for (const section of report.sections) drawSection(doc, section);
  }, { footerNote: '' });
}

async function generateSynthesePdf({ semaine_du, semaine_au, rows, totals }) {
  return renderPdf((doc) => {
    renderLetterhead(doc, 'Synthèse hebdomadaire — Groupe CCG', null);
    doc.fontSize(10).font('Helvetica').fillColor('black');
    doc.text(`Semaine du ${frDate(semaine_du)} au ${frDate(semaine_au)}`);
    doc.moveDown(0.6);
    const cols = [
      { key: 'bu', label: 'Business Unit', width: 110 },
      { key: 'ca', label: 'CA semaine', width: 85, align: 'right' },
      { key: 'obj', label: 'Objectif CA', width: 85, align: 'right' },
      { key: 'pct', label: '% CA', width: 45, align: 'right' },
      { key: 'treso', label: 'Trésorerie', width: 85, align: 'right' },
      { key: 'gasoil', label: 'Gasoil (L)', width: 50, align: 'right' },
      { key: 'al', label: 'Alertes', width: 35, align: 'right' },
    ];
    const body = rows.map((r) => ({
      bu: `${r.bu_nom}`, ca: money(r.ca || 0, 0), obj: money(r.objectif_ca || 0, 0),
      pct: r.pct_ca !== null ? money(r.pct_ca, 0) : '—', treso: money(r.tresorerie || 0, 0),
      gasoil: money(r.gasoil || 0, 0), al: String(r.alertes || 0),
    }));
    body.push({
      bu: 'TOTAL GROUPE', ca: money(totals.ca || 0, 0), obj: money(totals.objectif_ca || 0, 0),
      pct: totals.pct_ca !== null ? money(totals.pct_ca, 0) : '—', treso: money(totals.tresorerie || 0, 0),
      gasoil: money(totals.gasoil || 0, 0), al: String(totals.alertes || 0),
    });
    simpleTable(doc, cols, body);
    doc.moveDown(0.5).fontSize(8.5).font('Helvetica').fillColor(MUTED_GRAY)
      .text('Montants en GNF. CA : production/négoce = CA facturé ; immobilier = loyers encaissés du mois. Alertes : articles sous stock mini / produits à faible couverture / lots vacants.', { width: PAGE_WIDTH });
    doc.fillColor('black');
  }, { footerNote: '' });
}

// --- PDF de PROGRESSION (séries multi-semaines) ------------------------------
const { drawLineChart, drawBarChart } = require('../reporting/report-chart');

// points = [{ semaine_du, semaine_au, ca, objectif_ca, pct_ca, volume, tresorerie, gasoil, alertes, daily }]
// opts : { title, isBu, volLabel, inclutDimanche, dailyLabels }
async function generateProgressionPdf(points, opts = {}) {
  const { title = 'Progression', isBu = false, volLabel = 'Volume' } = opts;
  const labels = points.map((p) => frDate(p.semaine_du));
  const last = points.length ? points[points.length - 1] : null;
  const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  return renderPdf((doc) => {
    renderLetterhead(doc, 'Rapport de progression — Rapport hebdomadaire BU', null);
    doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text(title);
    doc.fontSize(9).font('Helvetica').fillColor(MUTED_GRAY)
      .text(`${points.length} semaine(s) — du ${frDate(points[0]?.semaine_du)} au ${frDate(last?.semaine_au)}`);
    doc.moveDown(0.5).fillColor('black');

    // 1) CA réalisé vs objectif
    doc.fontSize(10).font('Helvetica-Bold').fillColor(BRAND_NAVY).text('CA réalisé vs objectif (GNF)'); doc.moveDown(0.2).fillColor('black');
    drawLineChart(doc, { labels, series: [
      { name: 'CA réalisé', points: points.map((p) => p.ca || 0) },
      { name: 'Objectif', points: points.map((p) => p.objectif_ca || 0) },
    ] });

    // 2) % objectif
    if (doc.y > doc.page.height - 260) doc.addPage();
    doc.moveDown(0.3).fontSize(10).font('Helvetica-Bold').fillColor(BRAND_NAVY).text("% d'objectif CA"); doc.moveDown(0.2).fillColor('black');
    drawLineChart(doc, { labels, series: [{ name: '% objectif', points: points.map((p) => p.pct_ca || 0) }] });

    // 3) Trésorerie
    if (doc.y > doc.page.height - 260) doc.addPage();
    doc.moveDown(0.3).fontSize(10).font('Helvetica-Bold').fillColor(BRAND_NAVY).text('Trésorerie disponible (GNF)'); doc.moveDown(0.2).fillColor('black');
    drawLineChart(doc, { labels, series: [{ name: 'Trésorerie', points: points.map((p) => p.tresorerie || 0) }] });

    // 4) Profil journalier de la dernière semaine (BU uniquement)
    if (isBu && last && Array.isArray(last.daily)) {
      const nb = last.inclut_dimanche ? 7 : 6;
      const items = last.daily.slice(0, nb).map((q, i) => ({ label: JOURS[i], value: Number(q) || 0 }));
      if (items.some((it) => it.value)) {
        if (doc.y > doc.page.height - 240) doc.addPage();
        doc.moveDown(0.3).fontSize(10).font('Helvetica-Bold').fillColor(BRAND_NAVY)
          .text(`Profil journalier — semaine du ${frDate(last.semaine_du)}`); doc.moveDown(0.2).fillColor('black');
        drawBarChart(doc, { items });
      }
    }

    // 5) Tableau récapitulatif
    if (doc.y > doc.page.height - 200) doc.addPage();
    doc.moveDown(0.4).fontSize(10).font('Helvetica-Bold').fillColor(BRAND_NAVY).text('Détail par semaine'); doc.moveDown(0.3).fillColor('black');
    const cols = [
      { key: 'sem', label: 'Semaine', width: 95 },
      { key: 'ca', label: 'CA', width: 80, align: 'right' },
      { key: 'obj', label: 'Objectif', width: 80, align: 'right' },
      { key: 'pct', label: '% obj.', width: 45, align: 'right' },
      ...(isBu ? [{ key: 'vol', label: volLabel, width: 65, align: 'right' }] : []),
      { key: 'treso', label: 'Trésorerie', width: 80, align: 'right' },
      { key: 'al', label: 'Alertes', width: isBu ? 40 : 95, align: 'right' },
    ];
    simpleTable(doc, cols, points.map((p) => ({
      sem: frDate(p.semaine_du), ca: money(p.ca || 0, 0), obj: money(p.objectif_ca || 0, 0),
      pct: p.pct_ca != null ? money(p.pct_ca, 0) : '—', vol: money(p.volume || 0, 0),
      treso: money(p.tresorerie || 0, 0), al: String(p.alertes || 0),
    })));
  }, { footerNote: '' });
}

module.exports = { generateReportPdf, generateSynthesePdf, generateProgressionPdf };
