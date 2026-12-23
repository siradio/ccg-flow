// Volet B — rapports de contrôle à réception : fiche par lot et rapport global
// d'une réception (tous lots). Documents générés en français.
const { renderPdf, renderLetterhead, simpleTable, BRAND_NAVY, PAGE_WIDTH, MENTION_ELECTRONIQUE_QHSE } = require('../../utils/pdf');

const frDate = (v) => {
  if (!v) return '—';
  const d = v instanceof Date ? v : new Date(v);
  if (isNaN(d.getTime())) return String(v);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

const CHECKS = [
  ['chk_concordance', 'Concordance commande / BL / quantité'],
  ['chk_identification', 'Identification produit & lot, dates'],
  ['chk_integrite', 'Intégrité des conditionnements'],
  ['chk_proprete', 'Propreté (souillures, nuisibles, corps étrangers)'],
  ['chk_documents', 'Documents exigés présents & valides'],
  ['chk_transport', 'Conditions de transport'],
];
const REC_STATUT_LBL = { enregistree: 'Enregistrée', en_controle: 'En contrôle', cloturee: 'Clôturée' };
const LOT_STATUT_LBL = {
  reception_enregistree: 'Réception enregistrée', en_attente_controle: 'En attente de contrôle',
  controle_en_cours: 'Contrôle en cours', bloque: 'Bloqué / en attente', libere: 'Libéré',
  rejete: 'Rejeté', derogation: 'Accepté sous dérogation',
};
const DECISION_LBL = {
  libere: 'Libéré / accepté', bloque: 'Bloqué / en attente', rejete: 'Rejeté', derogation: 'Accepté sous dérogation',
};
const CONF_LBL = { conforme: 'Conforme', non_conforme: 'Non conforme', a_verifier: 'À vérifier' };
const ouiNon = (v) => (v === true ? 'Oui' : v === false ? 'Non' : '—');
const okNok = (v) => (v === 'ok' ? 'OK' : v === 'nok' ? 'NOK' : '—');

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

function subHeader(doc, t) {
  doc.moveDown(0.4).fontSize(10.5).font('Helvetica-Bold').fillColor(BRAND_NAVY).text(t, 50);
  doc.fillColor('black').moveDown(0.2);
}

// Bloc d'une fiche de lot (réutilisé par la fiche seule et par le rapport global).
function drawLot(doc, lot) {
  subHeader(doc, `Lot ${lot.numero_lot_fournisseur || `#${lot.id}`} — ${CONF_LBL[lot.conformite] || 'À vérifier'}`);
  kv(doc, [
    ['Référence', lot.article_designation || '—'],
    ['N° lot fournisseur', lot.numero_lot_fournisseur || '—'],
    ['Date de fabrication', frDate(lot.date_fabrication)],
    ['Date de péremption', frDate(lot.date_peremption)],
    ['Qté commandée', lot.quantite_commandee != null ? `${lot.quantite_commandee} ${lot.unite || ''}`.trim() : '—'],
    ['Qté reçue', lot.quantite_recue != null ? `${lot.quantite_recue} ${lot.unite || ''}`.trim() : '—'],
    ['Statut du lot', LOT_STATUT_LBL[lot.statut_lot] || lot.statut_lot || '—'],
  ]);

  doc.moveDown(0.2);
  simpleTable(doc, [
    { label: 'Contrôle à réception', key: 'p', width: 360 },
    { label: 'Résultat', key: 'r', width: 135 },
  ], CHECKS.map(([k, lbl]) => ({ p: lbl, r: ouiNon(lot[k]) })));

  doc.moveDown(0.3);
  const analyses = lot.analyses || [];
  simpleTable(doc, [
    { label: 'Contrôle et analyse', key: 'p', width: 230 },
    { label: 'Résultat', key: 'r', width: 80 },
    { label: 'Observation', key: 'o', width: 185 },
  ], analyses.length
    ? analyses.map((a) => ({ p: a.parametre || '—', r: okNok(a.resultat), o: a.observation || '' }))
    : [{ p: 'Aucun point de contrôle / analyse', r: '', o: '' }]);

  if (lot.controle_observation) {
    doc.moveDown(0.2).font('Helvetica').fontSize(9).fillColor('black')
      .text(`Observation de contrôle : ${lot.controle_observation}`, 50, doc.y, { width: PAGE_WIDTH });
  }
  doc.moveDown(0.2);
  kv(doc, [
    ['Décision sur le lot', DECISION_LBL[lot.decision] || '—'],
    ['Note de décision', lot.decision_note || '—'],
  ]);
}

function receptionHeader(doc, rec) {
  kv(doc, [
    ['N° réception', rec.numero || `#${rec.id}`],
    ['Fournisseur', rec.supplier_nom || '—'],
    ['Business Unit', rec.bu_nom || '—'],
    ['N° de commande', rec.numero_commande || '—'],
    ['Date de commande', frDate(rec.date_commande)],
    ['Date de réception', frDate(rec.date_reception)],
    ['Statut', REC_STATUT_LBL[rec.statut] || rec.statut || '—'],
    ['Documents reçus', rec.documents_recus || '—'],
  ]);
  if (rec.etat_reception) {
    doc.moveDown(0.2).font('Helvetica').fontSize(9).fillColor('black')
      .text(`État à réception / observations : ${rec.etat_reception}`, 50, doc.y, { width: PAGE_WIDTH });
  }
}

// Fiche de contrôle d'un seul lot.
async function generateLotFichePdf({ rec, lot }) {
  return renderPdf((doc) => {
    renderLetterhead(doc, 'Fiche de contrôle à réception (Volet B)', null);
    sectionTitle(doc, 'Réception');
    receptionHeader(doc, rec);
    sectionTitle(doc, 'Fiche de contrôle du lot');
    drawLot(doc, lot);
  }, { footerNote: 'Contrôle à réception — CCG Flow', electronicNotice: MENTION_ELECTRONIQUE_QHSE });
}

// Rapport global : réception + tous ses lots.
async function generateReceptionRapportPdf({ rec }) {
  return renderPdf((doc) => {
    renderLetterhead(doc, 'Rapport de contrôle à réception (Volet B)', null);
    sectionTitle(doc, 'Réception');
    receptionHeader(doc, rec);

    const lots = rec.lots || [];
    const nc = lots.filter((l) => l.conformite === 'non_conforme').length;
    const synthese = !lots.length ? '—'
      : nc > 0 ? `Non conforme (${nc} lot(s) non conforme(s) sur ${lots.length})`
        : lots.every((l) => l.conformite === 'conforme') ? 'Conforme (tous les lots conformes)'
          : 'En attente (contrôles à terminer)';
    kv(doc, [['Nombre de lots', String(lots.length)], ['Conformité globale', synthese]]);

    sectionTitle(doc, 'Fiches de contrôle par lot');
    if (!lots.length) {
      doc.font('Helvetica').fontSize(9).fillColor('black').text('Aucun lot enregistré.', 50);
    } else {
      lots.forEach((lot, i) => {
        if (i > 0) doc.moveDown(0.4);
        drawLot(doc, lot);
      });
    }
  }, { footerNote: 'Rapport de contrôle à réception — CCG Flow', electronicNotice: MENTION_ELECTRONIQUE_QHSE });
}

module.exports = { generateLotFichePdf, generateReceptionRapportPdf };
