// Rapport de test industriel (conformité globale) — Volet A, phase 2.
// Produit après le test labo validé (phase 1) et la réalisation de l'essai industriel sur un
// échantillon « grande quantité ». C'est le rapport GLOBAL de conformité de la qualification :
// il reprend l'identité du dossier, l'échantillon, les résultats labo + la conclusion labo,
// l'essai industriel (statut / conclusion / note) et la décision finale. Généré en français.
const { renderPdf, renderLetterhead, simpleTable, BRAND_NAVY, MUTED_GRAY, PAGE_WIDTH, MENTION_ELECTRONIQUE_QHSE } = require('../../utils/pdf');
const { frDate, critereLabel, CONF_LBL } = require('./qhse.mpem.fiche.pdf');

const CONCLUSION_LBL = { conforme: 'Conforme', non_conforme: 'Non conforme' };
const TYPE_ECH_LBL = { petite: 'Petite quantité (test labo)', grande: 'Grande quantité (test industriel)' };
const ESSAI_STATUT_LBL = { demande: 'Demandé', planifie: 'Planifié', realise: 'Réalisé' };
const ESSAI_CONCL_LBL = { favorable: 'Favorable', defavorable: 'Défavorable', a_reprendre: 'À reprendre' };
const DECISION_LBL = {
  accepte: 'Accepté — référence qualifiée', accepte_reserve: 'Accepté sous réserve',
  refuse: 'Refusé', complement: 'Évaluation complémentaire',
};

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

async function generateRapportIndustrielPdf({ dossier, resultats }) {
  return renderPdf((doc) => {
    renderLetterhead(doc, 'Rapport de conformité — test industriel', null);

    doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text(`Dossier ${dossier.numero || ''}`, 50);
    doc.fillColor('black').moveDown(0.3);

    kv(doc, [
      ['Fournisseur', dossier.supplier_nom || '—'],
      ['Fabricant réel', dossier.fabricant_reel || '—'],
      ['Pays d\'origine', dossier.pays_origine || '—'],
      ['Catégorie', dossier.categorie === 'EM' ? 'Emballage / conditionnement' : 'Matière première'],
      ['Référence du produit', dossier.reference_produit || dossier.designation || '—'],
      ['Business Unit', dossier.bu_nom || '—'],
      ['Criticité', dossier.criticite_libelle || '—'],
      ['Date de demande', frDate(dossier.date_demande)],
    ]);

    sectionTitle(doc, 'Échantillon');
    kv(doc, [
      ['Type d\'échantillon', TYPE_ECH_LBL[dossier.type_echantillon] || '—'],
      ['Date de réception', frDate(dossier.date_reception)],
      ['Date de production', frDate(dossier.date_production)],
      ['Date d\'expiration', frDate(dossier.date_expiration)],
      ['N° lot échantillon', dossier.numero_lot_echantillon || '—'],
      ['Quantité reçue', dossier.quantite_recue != null ? `${dossier.quantite_recue} ${dossier.unite_echantillon || ''}`.trim() : '—'],
    ]);

    sectionTitle(doc, 'Résultats d\'analyses (laboratoire)');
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

    sectionTitle(doc, 'Conclusion du test labo');
    kv(doc, [['Conclusion', CONCLUSION_LBL[dossier.conclusion] || '—']]);
    if (dossier.conclusion_commentaire) {
      doc.moveDown(0.2).font('Helvetica').fontSize(9).fillColor('black')
        .text(`Commentaire : ${dossier.conclusion_commentaire}`, 50, doc.y, { width: PAGE_WIDTH });
    }

    sectionTitle(doc, 'Essai industriel');
    kv(doc, [
      ['Essai requis', dossier.essai_requis === true ? 'Oui' : dossier.essai_requis === false ? 'Non' : '—'],
      ['Statut de l\'essai', ESSAI_STATUT_LBL[dossier.essai_statut] || '—'],
      ['Conclusion de l\'essai', ESSAI_CONCL_LBL[dossier.essai_conclusion] || '—'],
    ]);
    if (dossier.essai_note) {
      doc.moveDown(0.2).font('Helvetica').fontSize(9).fillColor('black')
        .text(`Note d'essai : ${dossier.essai_note}`, 50, doc.y, { width: PAGE_WIDTH });
    }

    sectionTitle(doc, 'Décision finale');
    kv(doc, [['Décision', DECISION_LBL[dossier.decision_finale] || '—']]);
    if (dossier.decision_note) {
      doc.moveDown(0.2).font('Helvetica').fontSize(9).fillColor('black')
        .text(`Note de décision : ${dossier.decision_note}`, 50, doc.y, { width: PAGE_WIDTH });
    }

    doc.moveDown(0.6).font('Helvetica').fontSize(9.5).fillColor('black').text(
      'Ce rapport global de conformité fait suite au test laboratoire (échantillon préalable) et à '
      + 'l\'essai industriel réalisé sur un échantillon de grande quantité. Il consolide l\'ensemble '
      + 'des contrôles de qualification de la référence pour ce fournisseur.',
      50, doc.y, { width: PAGE_WIDTH, align: 'justify' });
  }, { footerNote: 'Rapport de conformité — CCG Flow', electronicNotice: MENTION_ELECTRONIQUE_QHSE });
}

module.exports = { generateRapportIndustrielPdf };
