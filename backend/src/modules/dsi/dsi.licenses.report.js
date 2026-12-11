// Rapport PDF des licences logicielles (DSI) — KPI, graphiques (expirations par mois, licences
// par type) et tableau des prochaines expirations. Document en français. Réutilise le scaffold
// pdfkit (utils/pdf) et le rendu de graphique canvas (module Reporting).
const { renderPdf, renderLetterhead, simpleTable, BRAND_NAVY, MUTED_GRAY } = require('../../utils/pdf');
const { chartBarPng } = require('../reporting/report-chart-img');

const fgFmt = (n) => (n == null ? '—' : Number(n).toLocaleString('fr-FR') + ' FG');
const eurFmt = (n) => (n == null ? '—' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' €');
const dstr = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');

async function generateLicenseReportPdf({ stats, expByMonth, upcoming }) {
  const chartMonth = (expByMonth && expByMonth.length)
    ? await chartBarPng({ items: expByMonth.map(m => ({ label: m.label, value: m.count })), width: 495, height: 230 })
    : null;
  const typeItems = (stats.par_type || []).filter(x => x.actives > 0).map(x => ({ label: x.type_nom, value: x.actives }));
  const chartType = typeItems.length
    ? await chartBarPng({ items: typeItems, width: 495, height: 230 })
    : null;

  return renderPdf((doc) => {
    renderLetterhead(doc, 'Rapport des licences logicielles');
    doc.fontSize(9).fillColor(MUTED_GRAY)
      .text('Édité le ' + new Date().toLocaleDateString('fr-FR'), { align: 'right' });
    doc.moveDown(0.6);

    // Synthèse (KPI)
    doc.fontSize(12).fillColor(BRAND_NAVY).text('Synthèse', { underline: false });
    doc.moveDown(0.3);
    const rateTxt = stats.eur_gnf_rate ? `1 € = ${Number(stats.eur_gnf_rate).toLocaleString('fr-FR')} FG` : 'taux € → FG non défini';
    const kpis = [
      ['Licences actives', String(stats.actives ?? 0)],
      ['Total licences', String(stats.total ?? 0)],
      ['Non utilisées', String(stats.non_utilisees ?? 0)],
      ['Expirées', String(stats.expirees ?? 0)],
      [`À renouveler (${stats.jours_alerte ?? 30} j)`, String(stats.a_renouveler ?? 0)],
      ['Coût annuel', `${fgFmt(stats.cout_annuel_gnf)}  ·  ${eurFmt(stats.cout_annuel_eur)}`],
      ['Coût mensuel', `${fgFmt(stats.cout_mensuel_gnf)}  ·  ${eurFmt(stats.cout_mensuel_eur)}`],
      ['Taux de change', rateTxt],
    ];
    doc.fontSize(10).fillColor('black');
    kpis.forEach(([k, v]) => {
      const y = doc.y;
      doc.font('Helvetica').fillColor(MUTED_GRAY).text(k, 50, y, { width: 180, continued: false });
      doc.font('Helvetica-Bold').fillColor('black').text(v, 235, y, { width: 310 });
      doc.moveDown(0.15);
    });
    doc.moveDown(0.6);

    if (chartMonth) {
      doc.fontSize(12).fillColor(BRAND_NAVY).text('Expirations par mois (licences actives)');
      doc.moveDown(0.3);
      doc.image(chartMonth, { fit: [495, 230] });
      doc.moveDown(0.5);
    }
    if (chartType) {
      if (doc.y > doc.page.height - 300) doc.addPage();
      doc.fontSize(12).fillColor(BRAND_NAVY).text('Licences actives par type');
      doc.moveDown(0.3);
      doc.image(chartType, { fit: [495, 230] });
      doc.moveDown(0.5);
    }

    // Prochaines expirations
    if (upcoming && upcoming.length) {
      if (doc.y > doc.page.height - 160) doc.addPage();
      doc.fontSize(12).fillColor(BRAND_NAVY).text('Prochaines expirations');
      doc.moveDown(0.3);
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
        j: r.jours_restants < 0 ? `expirée` : `${r.jours_restants} j`,
      })));
    }
  });
}

module.exports = { generateLicenseReportPdf };
