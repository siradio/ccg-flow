// Fiche de qualification fournisseur / référence (Volet A, cahier §5.7) : identité du dossier,
// réception, résultats d'analyses et décision — document généré en français.
const { renderPdf, renderLetterhead, simpleTable, BRAND_NAVY, PAGE_WIDTH } = require('../../utils/pdf');

const frDate = (v) => {
  if (!v) return '—';
  const d = v instanceof Date ? v : new Date(v);
  if (isNaN(d.getTime())) return String(v);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

const STATUT_LBL = {
  brouillon: 'Brouillon', en_attente_reception: 'En attente de réception', echantillon_recu: 'Échantillon reçu',
  en_cours_analyse: 'En cours d\'analyse', en_attente_complement: 'En attente de complément',
  conforme_labo: 'Conforme laboratoire', essai_demande: 'Essai industriel demandé',
  essai_planifie: 'Essai industriel planifié', essai_realise: 'Essai industriel réalisé',
  en_attente_decision: 'En attente de décision', qualifie: 'Qualifié', qualifie_reserve: 'Qualifié sous réserve',
  refuse: 'Refusé', cloture: 'Clôturé',
};
const DECISION_LBL = {
  accepte: 'Accepté — référence qualifiée', accepte_reserve: 'Accepté sous réserve',
  refuse: 'Refusé', complement: 'Évaluation complémentaire',
};
const CONF_LBL = { conforme: 'Conforme', non_conforme: 'Non conforme', a_verifier: 'À vérifier', non_realise: 'Non réalisé' };
const CONCLUSION_LBL = { conforme: 'Conforme', non_conforme: 'Non conforme' };

function critereLabel(r) {
  const num = (x) => (x === null || x === undefined || x === '' ? null : Number(x));
  if (['numerique', 'denombrement', 'cinetique'].includes(r.type_resultat)) {
    const tol = r.tolerance ? ` ± ${r.tolerance}` : '';
    switch (r.comparateur) {
      case 'le': return r.valeur_max != null ? `<= ${r.valeur_max}` : '—';
      case 'ge': return r.valeur_min != null ? `>= ${r.valeur_min}` : '—';
      case 'range': return `${num(r.valeur_min) ?? ''}-${num(r.valeur_max) ?? ''}`;
      case 'eq': return r.valeur_cible != null ? `= ${r.valeur_cible}${tol}` : '—';
      default:
        // Comparateur non défini ('na') mais valeur d'acceptation saisie : on l'affiche quand même.
        if (num(r.valeur_cible) != null) return `= ${num(r.valeur_cible)}${tol}`;
        if (num(r.valeur_min) != null && num(r.valeur_max) != null) return `${num(r.valeur_min)}-${num(r.valeur_max)}`;
        if (num(r.valeur_min) != null) return `>= ${num(r.valeur_min)}`;
        if (num(r.valeur_max) != null) return `<= ${num(r.valeur_max)}`;
        return '—';
    }
  }
  if (r.type_resultat === 'presence_absence') return r.comparateur === 'presence' ? 'présence requise' : 'absence requise';
  return r.valeur_texte_attendue || '—';
}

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

async function generateFicheQualificationPdf({ dossier, resultats }) {
  return renderPdf((doc) => {
    renderLetterhead(doc, 'Fiche de qualification fournisseur / référence', null);
    doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text(`Dossier ${dossier.numero || ''}`, 50);
    doc.fillColor('black').moveDown(0.3);
    kv(doc, [
      ['Fournisseur', dossier.supplier_nom || '—'],
      ['Fabricant réel', dossier.fabricant_reel || '—'],
      ['Pays d\'origine', dossier.pays_origine || '—'],
      ['Catégorie', dossier.categorie === 'EM' ? 'Emballage / conditionnement' : 'Matière première'],
      ['Désignation / référence', dossier.designation || '—'],
      ['Business Unit', dossier.bu_nom || '—'],
      ['Criticité', dossier.criticite_libelle || '—'],
      ['Date de demande', frDate(dossier.date_demande)],
      ['Statut', STATUT_LBL[dossier.statut] || dossier.statut],
    ]);

    // Réception = champs de saisie manuelle : on indique explicitement « Non renseigné » quand ils
    // sont vides (plus parlant qu'un « — » pour un volet qui reste à compléter à la réception).
    const NR = 'Non renseigné';
    const dOrNR = (v) => (v ? frDate(v) : NR);
    sectionTitle(doc, 'Réception de l\'échantillon');
    kv(doc, [
      ['Date de réception', dOrNR(dossier.date_reception)],
      ['Reçu par', dossier.recu_par || NR],
      ['Référence du produit', dossier.reference_produit || NR],
      ['Date de production', dOrNR(dossier.date_production)],
      ['Date d\'expiration', dOrNR(dossier.date_expiration)],
      ['Quantité reçue', dossier.quantite_recue != null ? `${dossier.quantite_recue} ${dossier.unite_echantillon || ''}`.trim() : NR],
      ['N° lot échantillon', dossier.numero_lot_echantillon || NR],
      ['Code interne', dossier.code_echantillon || NR],
      ['État à réception', dossier.etat_echantillon || NR],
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

    sectionTitle(doc, 'Conclusion & décision');
    kv(doc, [
      ['Conclusion (test labo)', CONCLUSION_LBL[dossier.conclusion] || '—'],
      ['Décision finale', DECISION_LBL[dossier.decision_finale] || '—'],
    ]);
    if (dossier.conclusion_commentaire) {
      doc.moveDown(0.3).font('Helvetica').fontSize(9).fillColor('black').text(`Commentaire : ${dossier.conclusion_commentaire}`, 50, doc.y, { width: PAGE_WIDTH });
    }
    if (dossier.decision_note) {
      doc.moveDown(0.3).font('Helvetica').fontSize(9).fillColor('black').text(`Note de décision : ${dossier.decision_note}`, 50, doc.y, { width: PAGE_WIDTH });
    }
  }, { footerNote: 'Fiche de qualification — CCG Flow' });
}

module.exports = { generateFicheQualificationPdf, frDate, critereLabel, CONF_LBL };
