// Alertes & notifications du module Contrôle MP/EM (cahier §alertes).
// Chaque fonction est « best-effort » : une erreur d'envoi ne doit jamais interrompre l'action
// métier. Les destinataires sont les porteurs du sous-module concerné (hors auteur de l'action).
const { notifySubModule } = require('../notifications/notifications.service');

const SUB_QUALIF = 'qhse.mpem_qualif';
const SUB_RECEPTION = 'qhse.mpem_reception';

const artLabel = (x) => x.article_designation || x.designation || x.code_article || `réf. ${x.article_id || '?'}`;
const quiet = (p) => Promise.resolve(p).catch((e) => console.error('[mpem.notify]', e && e.message));

// A1 — Nouvelle demande de qualification (Volet A).
function dossierCree(dossier, actorId) {
  if (!dossier) return Promise.resolve();
  const msg = `Nouvelle demande de qualification ${dossier.numero || ''} — ${artLabel(dossier)}`
    + (dossier.supplier_nom ? ` (fournisseur : ${dossier.supplier_nom})` : '') + '.';
  return quiet(notifySubModule(SUB_QUALIF, 'MP/EM — Nouvelle demande de qualification', msg,
    `/qhse/mpem/qualif/${dossier.id}`, { exceptUserId: actorId }));
}

// A2 — Analyses laboratoire non conformes (au moins un paramètre obligatoire non conforme).
function analysesNonConformes(dossier, actorId) {
  if (!dossier) return Promise.resolve();
  const msg = `Analyses non conformes sur le dossier ${dossier.numero || ''} — ${artLabel(dossier)}`
    + (dossier.supplier_nom ? ` (fournisseur : ${dossier.supplier_nom})` : '')
    + ' : au moins un paramètre obligatoire est non conforme. Un complément est attendu.';
  return quiet(notifySubModule(SUB_QUALIF, 'MP/EM — Analyses non conformes', msg,
    `/qhse/mpem/qualif/${dossier.id}`, { exceptUserId: actorId }));
}

// A3 — Décision de qualification posée (qualifié / sous réserve / refusé).
function decisionQualification(dossier, actorId) {
  if (!dossier || !dossier.decision_finale) return Promise.resolve();
  const d = dossier.decision_finale;
  const human = d === 'qualifie' ? 'qualifiée' : d === 'qualifie_reserve' ? 'qualifiée sous réserve'
    : d === 'refuse' ? 'refusée' : d;
  const msg = `Décision de qualification sur ${dossier.numero || ''} — ${artLabel(dossier)}`
    + (dossier.supplier_nom ? ` (fournisseur : ${dossier.supplier_nom})` : '') + ` : ${human}.`;
  return quiet(notifySubModule(SUB_QUALIF, 'MP/EM — Décision de qualification', msg,
    `/qhse/mpem/qualif/${dossier.id}`, { exceptUserId: actorId }));
}

// B1 — Enregistrement d'un lot d'une référence NON qualifiée pour ce fournisseur (Volet B).
function lotNonQualifie(reception, lot, actorId) {
  if (!reception || !lot) return Promise.resolve();
  const msg = `Réception ${reception.numero || ''} : lot d'une référence NON qualifiée — ${artLabel(lot)}`
    + (reception.supplier_nom ? ` (fournisseur : ${reception.supplier_nom})` : '')
    + (lot.numero_lot_fournisseur ? `, lot ${lot.numero_lot_fournisseur}` : '')
    + '. À qualifier (Volet A) ou à traiter en dérogation.';
  return quiet(notifySubModule(SUB_RECEPTION, 'MP/EM — Référence non qualifiée', msg,
    `/qhse/mpem/reception/${reception.id}`, { exceptUserId: actorId }));
}

// B2 — Lot bloqué ou rejeté (décision défavorable sur un lot).
function lotDecision(reception, lot, actorId) {
  if (!reception || !lot || (lot.decision !== 'bloque' && lot.decision !== 'rejete')) return Promise.resolve();
  const human = lot.decision === 'bloque' ? 'bloqué' : 'rejeté';
  const msg = `Réception ${reception.numero || ''} : lot ${human} — ${artLabel(lot)}`
    + (lot.numero_lot_fournisseur ? ` (lot ${lot.numero_lot_fournisseur})` : '')
    + (reception.supplier_nom ? `, fournisseur ${reception.supplier_nom}` : '') + '.';
  return quiet(notifySubModule(SUB_RECEPTION, lot.decision === 'bloque' ? 'MP/EM — Lot bloqué' : 'MP/EM — Lot rejeté',
    msg, `/qhse/mpem/reception/${reception.id}`, { exceptUserId: actorId }));
}

module.exports = { dossierCree, analysesNonConformes, decisionQualification, lotNonQualifie, lotDecision };
