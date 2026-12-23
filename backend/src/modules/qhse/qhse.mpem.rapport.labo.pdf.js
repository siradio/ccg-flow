// Rapport de test laboratoire (échantillon préalable) — Volet A, phase 1.
// Généré lorsque l'échantillon « petite quantité » transmis par le fournisseur est déclaré
// CONFORME au laboratoire. Document destiné à être transmis au fournisseur : il reprend
// l'identité du dossier, l'échantillon reçu, les résultats d'analyses et la conclusion, puis
// précise la poursuite par un échantillon industriel (grande quantité) et l'établissement
// ultérieur d'un rapport global de conformité. Document généré en français.
const { renderPdf, renderLetterhead, simpleTable, BRAND_NAVY, MUTED_GRAY, PAGE_WIDTH, MENTION_ELECTRONIQUE_QHSE } = require('../../utils/pdf');
const { frDate, critereLabel, CONF_LBL } = require('./qhse.mpem.fiche.pdf');

const CONCLUSION_LBL = { conforme: 'Conforme', non_conforme: 'Non conforme' };
const TYPE_ECH_LBL = { petite: 'Petite quantité (test labo)', grande: 'Grande quantité (test industriel)' };

function kv(doc, pairs) {
  doc.fontSize(9);
  for (const [k, v] of pairs) {
    const y = doc.y;
    doc.font('Helvetica-Bold').fillColor('#374151').text(k, 50, y, { width: 150 });
    doc.font('Helvetica').fillColor('black').text(String(v ?? '—'), 205, y, { width: PAGE_WIDTH - 155 });
    doc.x = 50; doc.y = Math.max(doc.y, y + 14);
  }
}

function sectionTitle(doc, t) {
  doc.moveDown(0.6).fontSize(12).font('Helvetica-Bold').fillColor(BRAND_NAVY).text(t, 50);
  doc.fillColor('black').moveDown(0.3);
}

async function generateRapportLaboPdf({ dossier, resultats }) {
  return renderPdf((doc) => {
    renderLetterhead(doc, 'Rapport d\'analyse — échantillon préalable', null);

    doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text(`Dossier ${dossier.numero || ''}`, 50);
    doc.fillColor('black').moveDown(0.2);
    doc.fontSize(9).font('Helvetica').fillColor(MUTED_GRAY)
      .text(`À l'attention de : ${dossier.supplier_nom || '—'}`, 50, doc.y, { width: PAGE_WIDTH });
    doc.fillColor('black').moveDown(0.3);

    kv(doc, [
      ['Fournisseur', dossier.supplier_nom || '—'],
      ['Fabricant réel', dossier.fabricant_reel || '—'],
      ['Pays d\'origine', dossier.pays_origine || '—'],
      ['Catégorie', dossier.categorie === 'EM' ? 'Emballage / conditionnement' : 'Matière première'],
      ['Référence du produit', dossier.reference_produit || dossier.designation || '—'],
      ['Business Unit', dossier.bu_nom || '—'],
      ['Date de demande', frDate(dossier.date_demande)],
    ]);

    sectionTitle(doc, 'Échantillon reçu');
    kv(doc, [
      ['Type d\'échantillon', TYPE_ECH_LBL[dossier.type_echantillon] || 'Petite quantité (test labo)'],
      ['Date de réception', frDate(dossier.date_reception)],
      ['Date de production', frDate(dossier.date_production)],
      ['Date d\'expiration', frDate(dossier.date_expiration)],
      ['N° lot échantillon', dossier.numero_lot_echantillon || '—'],
      ['Quantité reçue', dossier.quantite_recue != null ? `${dossier.quantite_recue} ${dossier.unite_echantillon || ''}`.trim() : '—'],
    ]);

    sectionTitle(doc, 'Résultats d\'analyses');
    const cols = [
      { label: 'Paramètre', key: 'p', width: 150 },
      { label: 'Unité', key: 'u', width: 55 },
      { label: 'Critère', key: 'c', width: 90 },
      { label: 'Résultat', key: 'r', width: 95 },
      { label: 'Conformité', key: 'cf', width: 105 },
    ];
    const rows = (resultats || []).map((r) => ({
      p: r.parametre || '—', u: r.unite || '', c: critereLabel(r),
      r: r.resultat_valeur != null ? String(r.resultat_valeur) : (r.resultat_texte || '—'),
      cf: CONF_LBL[r.conformite] || '—',
    }));
    simpleTable(doc, cols, rows);

    sectionTitle(doc, 'Conclusion');
    kv(doc, [['Conclusion du test labo', CONCLUSION_LBL[dossier.conclusion] || '—']]);
    if (dossier.conclusion_commentaire) {
      doc.moveDown(0.2).font('Helvetica').fontSize(9).fillColor('black')
        .text(`Commentaire : ${dossier.conclusion_commentaire}`, 50, doc.y, { width: PAGE_WIDTH });
    }

    doc.moveDown(0.6).font('Helvetica').fontSize(9.5).fillColor('black').text(
      'L\'échantillon préalable (petite quantité) transmis a été analysé au laboratoire et déclaré '
      + 'conforme aux critères de contrôle. Pour la poursuite de la qualification, un échantillon '
      + 'industriel (grande quantité) doit être prévu ; un rapport global de conformité sera établi '
      + 'à l\'issue de l\'essai industriel.',
      50, doc.y, { width: PAGE_WIDTH, align: 'justify' });
  }, { footerNote: 'Rapport d\'analyse — CCG Flow', electronicNotice: MENTION_ELECTRONIQUE_QHSE });
}

module.exports = { generateRapportLaboPdf };
