// Rapport PDF des licences logicielles (DSI) — KPI, graphiques (expirations par mois, licences
// par type) et tableau des prochaines expirations. Document en français. Réutilise le scaffold
// pdfkit (utils/pdf) et le rendu de graphique canvas (module Reporting).
const { renderPdf, renderLetterhead, simpleTable, BRAND_NAVY, MUTED_GRAY } = require('../../utils/pdf');
const { chartBarPng } = require('../reporting/report-chart-img');

const LEFT = 50;           // marge gauche
const CONTENT_W = 495;     // largeur utile (A4 595pt - 2×50)
// Espace fine insécable / insécable non rendus par Helvetica → espace normale.
const spaces = (s) => String(s).replace(/[  ]/g, ' ');
const fgFmt = (n) => (n == null ? '—' : spaces(Number(n).toLocaleString('fr-FR')) + ' FG');
const eurFmt = (n) => (n == null ? '—' : spaces(Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })) + ' €');
// date_expiration est déjà formatée « JJ/MM/AAAA » côté SQL ; garde-fou si on reçoit une Date/ISO.
const dstr = (d) => {
  if (!d) return '—';
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(String(d))) return String(d);
  const dt = d instanceof Date ? d : new Date(d);
  if (isNaN(dt.getTime())) return '—';
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`;
};

async function generateLicenseReportPdf({ stats, expByMonth, upcoming }) {
  const chartMonth = (expByMonth && expByMonth.length)
    ? await chartBarPng({ items: expByMonth.map(m => ({ label: m.label, value: m.count })), width: CONTENT_W, height: 210 })
    : null;
  const typeItems = (stats.par_type || []).filter(x => x.actives > 0).map(x => ({ label: x.type_nom, value: x.actives }));
  const chartType = typeItems.length
    ? await chartBarPng({ items: typeItems, width: CONTENT_W, height: 210 })
    : null;

  return renderPdf((doc) => {
    const bottom = () => doc.page.height - 60; // limite basse avant pied de page
    const ensure = (h) => { if (doc.y + h > bottom()) doc.addPage(); };

    renderLetterhead(doc, 'Rapport des licences logicielles');
    doc.fontSize(9).font('Helvetica-Oblique').fillColor(MUTED_GRAY)
      .text('Édité le ' + new Date().toLocaleDateString('fr-FR'), LEFT, doc.y, { width: CONTENT_W, align: 'right' });
    doc.moveDown(0.8);

    // ---- Synthèse (KPI) ----
    doc.font('Helvetica-Bold').fontSize(13).fillColor(BRAND_NAVY).text('Synthèse', LEFT, doc.y);
    doc.moveDown(0.4);
    const rateTxt = stats.eur_gnf_rate ? `1 € = ${fgFmt(stats.eur_gnf_rate)}` : 'taux € → FG non défini';
    const kpis = [
      ['Licences actives', String(stats.actives ?? 0)],
      ['Total licences', String(stats.total ?? 0)],
      ['Non utilisées', String(stats.non_utilisees ?? 0)],
      ['Expirées', String(stats.expirees ?? 0)],
      [`À renouveler (${stats.jours_alerte ?? 30} j)`, String(stats.a_renouveler ?? 0)],
      ['Coût annuel', `${fgFmt(stats.cout_annuel_gnf)}   ·   ${eurFmt(stats.cout_annuel_eur)}`],
      ['Coût mensuel', `${fgFmt(stats.cout_mensuel_gnf)}   ·   ${eurFmt(stats.cout_mensuel_eur)}`],
      ['Taux de change', rateTxt],
    ];
    const ROW_H = 17;
    doc.fontSize(10);
    kpis.forEach(([k, v]) => {
      const y = doc.y;
      doc.font('Helvetica').fillColor(MUTED_GRAY).text(k, LEFT, y, { width: 170 });
      doc.font('Helvetica-Bold').fillColor('black').text(v, LEFT + 180, y, { width: CONTENT_W - 180 });
      doc.x = LEFT; doc.y = y + ROW_H; // réancrage à gauche pour ne pas décaler la suite
    });
    doc.moveDown(0.6);

    // ---- Graphiques ----
    const chartBlock = (title, png) => {
      if (!png) return;
      ensure(24 + 210 + 16);
      doc.font('Helvetica-Bold').fontSize(12).fillColor(BRAND_NAVY).text(title, LEFT, doc.y, { width: CONTENT_W });
      doc.moveDown(0.3);
      const y = doc.y;
      doc.image(png, LEFT, y, { fit: [CONTENT_W, 210] });
      doc.x = LEFT; doc.y = y + 210 + 12;
    };
    chartBlock('Expirations par mois (licences actives)', chartMonth);
    chartBlock('Licences actives par type', chartType);

    // ---- Prochaines expirations ----
    if (upcoming && upcoming.length) {
      ensure(24 + 40);
      doc.font('Helvetica-Bold').fontSize(12).fillColor(BRAND_NAVY).text('Prochaines expirations', LEFT, doc.y, { width: CONTENT_W });
      doc.moveDown(0.3);
      doc.x = LEFT;
      simpleTable(doc, [
        { label: 'Utilisateur', key: 'u', width: 150 },
        { label: 'Licence', key: 't', width: 150 },
        { label: 'Entité', key: 'e', width: 55 },
        { label: 'Expiration', key: 'd', width: 75, align: 'center' },
        { label: 'Reste', key: 'j', width: 65, align: 'right' },
      ], upcoming.map(r => ({
        u: r.display_name || r.upn,
        t: r.type_nom || '—',
        e: r.entity_code || '—',
        d: dstr(r.date_expiration),
        j: r.jours_restants < 0 ? 'expirée' : `${r.jours_restants} j`,
      })));
    }
  });
}

module.exports = { generateLicenseReportPdf };
