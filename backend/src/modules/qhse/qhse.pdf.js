// Bulletin d'analyse QHSE (PDF) — réutilise l'en-tête, le tableau et le pied partagés (utils/pdf.js)
// pour hériter de l'identité visuelle CCG. Document en français.
const { renderPdf, renderLetterhead, simpleTable, BRAND_NAVY, MUTED_GRAY, MENTION_ELECTRONIQUE_QHSE } = require('../../utils/pdf');

const CONF = { conforme: 'Conforme', non_conforme: 'Non conforme', en_attente: 'En attente', sans_spec: 'Sans spécification' };
// Natures « sans valeur chiffrée » : on affiche le libellé à la place du résultat. Les natures mesurées
// (quantitatif / semi-quantitatif / qualitatif / numerique legacy) affichent la valeur saisie.
const FLAG = { non_detecte: 'Non détecté', inf_ld: '< LD', inf_lq: '< LQ', invalide: 'Invalide', en_attente: 'En attente' };
const NO_VALUE_FLAGS = new Set(['non_detecte', 'inf_ld', 'inf_lq', 'invalide', 'en_attente']);
// Date au format français JJ/MM/AAAA. Robuste aux objets Date renvoyés par pg (colonnes DATE/
// TIMESTAMP) comme aux chaînes « AAAA-MM-JJ » : sans ça, String(dateObj) donnait « Wed Dec 02 ».
const d = (v) => {
  if (!v) return '—';
  const two = (n) => String(n).padStart(2, '0');
  if (v instanceof Date) return isNaN(v) ? '—' : `${two(v.getDate())}/${two(v.getMonth() + 1)}/${v.getFullYear()}`;
  const iso = String(v).slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso.split('-').reverse().join('/');
  const dt = new Date(v);
  return isNaN(dt) ? String(v) : `${two(dt.getDate())}/${two(dt.getMonth() + 1)}/${dt.getFullYear()}`;
};

const CONCLUSION = {
  conforme: 'Produit CONFORME aux spécifications.',
  non_conforme: 'Produit NON CONFORME aux spécifications.',
  en_attente: 'Analyse en attente de résultats complémentaires.',
  sans_spec: 'Aucune spécification applicable : conformité non statuée.',
};

// Nombre « propre » : retire les zéros de fin (3.7000 → 3.7), pour afficher les seuils (critère).
const numTrim = v => (v == null || v === '' ? null : String(Number(v)));

// Résultat affiché : les métiers veulent 2 décimales par défaut (précision configurable par
// paramètre via `precision_decimales`). Unité accolée. Les drapeaux (non détecté, < LD…) priment.
function fmtResult(r) {
  if (r.result_flag && NO_VALUE_FLAGS.has(r.result_flag)) return FLAG[r.result_flag] || '';
  if (r.valeur_num != null && r.valeur_num !== '') {
    const dec = r.precision_decimales != null ? Number(r.precision_decimales) : 2;
    const val = Number(r.valeur_num).toFixed(dec);
    return r.unite ? `${val} ${r.unite}` : val;
  }
  return r.valeur_text || '—';
}

// PDFKit n'utilise que les polices standard (Helvetica, encodage WinAnsi) qui ne contiennent pas les
// symboles ≤ / ≥ : ils s'affichaient en caractères parasites (« "d » au lieu de « ≤ »). On les
// remplace par leurs équivalents ASCII dans tout texte rendu au PDF (critère saisi, seuils, etc.).
const pdfSafe = s => (s == null ? '' : String(s)).replace(/≤/g, '<=').replace(/≥/g, '>=');

// Critère affiché : critère qualitatif (texte) prioritaire, sinon encadrement numérique des seuils.
function fmtCritere(r) {
  if (r.critere && String(r.critere).trim()) return pdfSafe(String(r.critere).trim());
  const min = numTrim(r.seuil_min);
  const max = numTrim(r.seuil_max);
  const u = r.unite ? ` ${r.unite}` : '';
  if (min != null && max != null) return `${min} – ${max}${u}`;
  if (max != null) return pdfSafe(`≤ ${max}${u}`);
  if (min != null) return pdfSafe(`≥ ${min}${u}`);
  return '—';
}

async function generateAnalysisBulletinPdf({ analysis, sample, results, techNom, validatorNom, logoBuffer }) {
  return renderPdf(doc => {
    renderLetterhead(doc, "Bulletin d'analyse", logoBuffer || null);

    doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text('Informations générales');
    doc.fillColor('black').font('Helvetica').fontSize(9).moveDown(0.2);
    [
      ['N° échantillon', sample.numero || '—'],
      ['Produit', sample.product_nom || sample.nature || '—'],
      ['Format', sample.format_libelle || '—'],
      ['N° de lot', sample.numero_lot || '—'],
      ['Date de production', d(sample.dp)],
      ["Date d'expiration", d(sample.de)],
      ['Motif', sample.motif || '—'],
      ["Type d'analyse", analysis.type_libelle || '—'],
      ['Technicien', techNom || '—'],
      ["Date d'analyse", d(analysis.date_analyse || analysis.validated_at || analysis.created_at)],
    ].forEach(([k, v]) => doc.text(`${k} : ${v}`));

    doc.moveDown(0.6);
    doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY)
      .text(`Conformité globale : ${CONF[analysis.conformite] || '—'}`);
    doc.fillColor('black').font('Helvetica').moveDown(0.4);

    simpleTable(doc, RESULT_COLS, results.map(resultRow));

    // Conclusion (retour métier) : saisie du laboratoire, ou valeur par défaut selon le verdict.
    const conclusion = (analysis.conclusion && String(analysis.conclusion).trim())
      ? String(analysis.conclusion).trim()
      : (CONCLUSION[analysis.conformite] || CONCLUSION.sans_spec);
    doc.moveDown(0.6);
    doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text('Conclusion');
    doc.fillColor('black').font('Helvetica').fontSize(10).moveDown(0.2).text(pdfSafe(conclusion));

    doc.moveDown(0.6).fontSize(9);
    if (analysis.statut === 'valide') {
      doc.fillColor(MUTED_GRAY).text(`Validé par ${validatorNom || '—'} le ${d(analysis.validated_at)}`);
    } else {
      doc.fillColor('#b5760a').text('Document provisoire — analyse non validée.');
    }
    doc.fillColor('black');
  }, { footerNote: "Bulletin d'analyse — généré automatiquement", electronicNotice: MENTION_ELECTRONIQUE_QHSE });
}

// Colonnes partagées des tableaux de résultats (bulletin unitaire + certificat consolidé).
const RESULT_COLS = [
  { label: 'Paramètre', key: 'param', width: 135 },
  { label: 'Résultat', key: 'valeur', width: 85 },
  { label: 'Critère', key: 'critere', width: 95 },
  { label: 'Méthode', key: 'methode', width: 90 },
  { label: 'Conformité', key: 'conf', width: 90, align: 'center' },
];
const resultRow = r => ({
  param: r.param_libelle,
  valeur: fmtResult(r),
  critere: fmtCritere(r),
  methode: r.methode || '—',
  conf: CONF[r.conformite] || '—',
});

// Certificat d'analyse CONSOLIDÉ par échantillon : informations générales (une fois) + un tableau
// par type d'analyse validé + conformité globale et conclusion du lot. Document en français.
async function generateSampleCertificatePdf({ sample, sections, globalConformite, conclusion, techNom, validatorNom, validatedAt, logoBuffer }) {
  return renderPdf(doc => {
    renderLetterhead(doc, "Certificat d'analyse", logoBuffer || null);

    doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text('Informations générales');
    doc.fillColor('black').font('Helvetica').fontSize(9).moveDown(0.2);
    [
      ['N° échantillon', sample.numero || '—'],
      ['Produit', sample.product_nom || sample.nature || '—'],
      ['Format', sample.format_libelle || '—'],
      ['N° de lot', sample.numero_lot || '—'],
      ['Date de production', d(sample.dp)],
      ["Date d'expiration", d(sample.de)],
      ['Motif', sample.motif || '—'],
      ['Technicien(s)', techNom || '—'],
    ].forEach(([k, v]) => doc.text(`${k} : ${v}`));

    doc.moveDown(0.5);
    (sections || []).forEach(sec => {
      doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text(sec.titre || 'Analyse');
      doc.fillColor('black').font('Helvetica').moveDown(0.2);
      simpleTable(doc, RESULT_COLS, (sec.results || []).map(resultRow));
      doc.moveDown(0.5);
    });

    doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY)
      .text(`Conformité globale du lot : ${CONF[globalConformite] || '—'}`);
    doc.fillColor('black').font('Helvetica').moveDown(0.3);
    doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text('Conclusion');
    doc.fillColor('black').font('Helvetica').fontSize(10).moveDown(0.2)
      .text((conclusion && String(conclusion).trim()) ? pdfSafe(String(conclusion).trim()) : '—');

    doc.moveDown(0.6).fontSize(9).fillColor(MUTED_GRAY)
      .text(`Validé par ${validatorNom || '—'}${validatedAt ? ' le ' + d(validatedAt) : ''}`);
    doc.fillColor('black');
  }, { footerNote: "Certificat d'analyse — généré automatiquement", electronicNotice: MENTION_ELECTRONIQUE_QHSE });
}

// Fiche de réclamation FOURNISSEUR (PDF) — jointe à l'e-mail envoyé au fournisseur. Document en
// français. `c` = réclamation enrichie (voir qhse.supplier_complaints.service.getDetail).
const CATEGORIE = { matiere_premiere: 'Matière première', emballage: 'Emballage', autre: 'Autre' };
async function generateSupplierComplaintPdf({ c, actions, logoBuffer }) {
  return renderPdf(doc => {
    renderLetterhead(doc, 'Réclamation fournisseur', logoBuffer || null);

    doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text('Informations générales');
    doc.fillColor('black').font('Helvetica').fontSize(9).moveDown(0.2);
    [
      ['N° réclamation', c.numero || '—'],
      ['Date', d(c.date_reclamation)],
      ['Fournisseur', c.supplier_nom || '—'],
      ['Catégorie', CATEGORIE[c.categorie] || '—'],
      ['Produit / article', c.product_nom || '—'],
      ['N° de lot', c.numero_lot || '—'],
      ['Quantité concernée', c.quantite_concernee || '—'],
      ['Type de réclamation', c.type_reclamation || '—'],
      ['Gravité', c.severity_libelle || '—'],
    ].forEach(([k, v]) => doc.text(`${k} : ${v}`));

    doc.moveDown(0.5);
    doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text('Description de la réclamation');
    doc.fillColor('black').font('Helvetica').fontSize(10).moveDown(0.2).text(pdfSafe(c.description) || '—');

    if (c.investigation && String(c.investigation).trim()) {
      doc.moveDown(0.5);
      doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text('Investigation');
      doc.fillColor('black').font('Helvetica').fontSize(10).moveDown(0.2).text(pdfSafe(String(c.investigation).trim()));
    }

    if ((actions || []).length) {
      doc.moveDown(0.6);
      doc.fontSize(11).font('Helvetica-Bold').fillColor(BRAND_NAVY).text('Actions attendues / de traitement');
      doc.fillColor('black').font('Helvetica').moveDown(0.2);
      simpleTable(doc, SUP_ACTION_COLS, (actions || []).map(a => ({
        type: a.type_action === 'preventive' ? 'Préventive' : 'Corrective',
        description: pdfSafe(a.description) || '—',
        responsable: a.responsable || '—',
        echeance: d(a.echeance),
      })));
    }

    doc.moveDown(0.8).fontSize(9).fillColor(MUTED_GRAY)
      .text('Merci de nous retourner votre analyse et les actions correctives envisagées dans les meilleurs délais.');
    doc.fillColor('black');
  }, { footerNote: 'Réclamation fournisseur — générée automatiquement', electronicNotice: MENTION_ELECTRONIQUE_QHSE });
}
const SUP_ACTION_COLS = [
  { label: 'Type', key: 'type', width: 75 },
  { label: 'Action', key: 'description', width: 215 },
  { label: 'Responsable', key: 'responsable', width: 110 },
  { label: 'Échéance', key: 'echeance', width: 95, align: 'center' },
];

// --- Fiche de déclaration d'accident / incident / exposition (CQ-ER 001) ----------------------
const SST_NATURE = {
  accident_travail: "Accident du travail", incident_sans_blessure: 'Incident sans blessure',
  exposition_produit: 'Exposition à un produit dangereux', presqu_accident: "Presqu'accident", autre: 'Autre',
};
const SST_CLASS = {
  accident_arret: 'Accident avec arrêt', accident_sans_arret: 'Accident sans arrêt',
  presque_accident: "Presqu'accident", situation_dangereuse: 'Situation dangereuse',
};
const oui = v => (v === true ? 'Oui' : v === false ? 'Non' : '—');
const txt = v => (v != null && String(v).trim() ? pdfSafe(String(v).trim()) : '—');

async function generateAccidentDeclarationPdf({ a, logoBuffer }) {
  return renderPdf(doc => {
    renderLetterhead(doc, "Fiche de déclaration d'accident / incident / exposition", logoBuffer || null);

    const section = (title) => {
      doc.moveDown(0.5).fontSize(10.5).font('Helvetica-Bold').fillColor(BRAND_NAVY).text(title);
      doc.fillColor('black').font('Helvetica').fontSize(9).moveDown(0.15);
    };
    const line = (pairs) => doc.text(pairs.map(([k, v]) => `${k} : ${v}`).join('      '));
    const para = (k, v) => doc.font('Helvetica-Bold').text(`${k} : `, { continued: true }).font('Helvetica').text(txt(v));

    doc.fontSize(9).font('Helvetica').fillColor('black');
    line([['Référence', txt(a.numero)], ["Date d'émission", d(a.date_emission)]]);

    section('1. Identification de la personne concernée');
    para('Nom et prénom', a.personne_nom);
    line([['Fonction / Service', txt(a.personne_fonction)], ['Matricule', txt(a.personne_matricule)], ['Sexe', txt(a.personne_sexe)]]);
    line([["Date de l'événement", d(a.date_evenement)], ['Heure', txt(a.heure_evenement)]]);
    para('Lieu exact', a.lieu);

    section("2. Type d'événement");
    para("Type (fiche)", a.nature_evenement === 'autre' ? `Autre — ${txt(a.nature_autre)}` : (SST_NATURE[a.nature_evenement] || '—'));
    para('Classification (SST / TF-TG)', SST_CLASS[a.type_evenement] || '—');

    section("3. Description de l'événement");
    para('Circonstances détaillées', a.description);
    para("Tâche en cours au moment de l'événement", a.tache_en_cours);
    para('Produit / équipement / machine impliqué(e)', a.equipement_implique);

    section('4. Conséquences immédiates');
    line([['Blessure / dommage corporel', oui(a.blessure)], ['Partie du corps atteinte', txt(a.partie_corps)]]);
    para('Type de lésion', a.type_lesion);
    line([['Exposition chimique / biologique', oui(a.exposition_chimique)], ['Produit concerné', txt(a.produit_expose)]]);
    line([['Dommage matériel / environnemental', oui(a.dommage_materiel)]]);
    if (a.dommage_description) para('Description du dommage', a.dommage_description);

    section('5. Premiers secours et actions immédiates');
    para('Mesures prises immédiatement', a.mesures_immediates);
    para('Premiers soins prodigués par', a.premiers_soins_par);
    line([['Transfert médical / consultation', oui(a.transfert_medical)], ['Lieu', txt(a.transfert_lieu)]]);
    line([['Accident avec repos de guérison', oui(a.repos_guerison)], ['Durée estimée (jours)', a.jours_perdus != null ? String(a.jours_perdus) : '—']]);

    section('6. Analyse et causes probables');
    para('Cause directe', a.cause_directe);
    para('Cause racine', a.cause_racine);
    if (a.enquete) para('Enquête', a.enquete);

    section('7. Validation');
    doc.moveDown(0.2);
    [
      ['Déclarant', a.declarant_nom, a.declarant_date],
      ['Chef de service', a.chef_service_nom, a.chef_service_date],
      ['Responsable HSE / Qualité', a.responsable_hse_nom, a.responsable_hse_date],
      ['Direction RH', a.direction_rh_nom, a.direction_rh_date],
    ].forEach(([role, nom, date]) => {
      doc.font('Helvetica').fontSize(9)
        .text(`${role} : ${txt(nom)}`, { continued: true })
        .fillColor(MUTED_GRAY).text(`     Signature : ______________     Date : ${d(date)}`).fillColor('black');
      doc.moveDown(0.15);
    });

    doc.moveDown(0.4).fontSize(8).fillColor(MUTED_GRAY)
      .text('Document confidentiel — données personnelles. Diffusion restreinte (SST / HSE / RH).');
    doc.fillColor('black');
  }, { footerNote: 'CQ-ER 001 — Fiche de déclaration (générée automatiquement)', electronicNotice: MENTION_ELECTRONIQUE_QHSE });
}

module.exports = { generateAnalysisBulletinPdf, generateSampleCertificatePdf, generateSupplierComplaintPdf, generateAccidentDeclarationPdf };
