const express = require('express');
const multer = require('multer');
const { requireAuth } = require('../../middleware/auth');
const { requireSubModule, isSuperAdmin, hasSubModuleLevel } = require('../../middleware/permissions');
const { all, one, run } = require('../../db');

// Accès à l'export : réservé aux membres de la chaîne de validation du workflow achats
// (valideurs), pas aux simples demandeurs. Super_admin inclus.
const EXPORT_ROLES = ['service_achat', 'validateur_besoin', 'controle_gestion', 'finances'];
function canExport(user) {
  return isSuperAdmin(user) || (user.roles || []).some(r => EXPORT_ROLES.includes(r.role_code));
}
const service = require('./purchase-requests.service');
const auditService = require('../audit/audit.service');
const attachmentsService = require('../attachments/attachments.service');

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const router = express.Router();
router.use(requireAuth);
router.use(requireSubModule('achats'));

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { entityId, siteId, objet, justification, devise, businessUnitId, priorite, dateBesoin } = req.body || {};
    res.status(201).json(await service.createDraft(req.user, { entityId, siteId, objet, justification, devise, businessUnitId, priorite, dateBesoin }));
  } catch (e) { next(e); }
});

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const { entityId, status, mine, pendingAction, page, pageSize } = req.query;
    res.json(await service.listForUser(req.user, {
      entityId, status, mine: mine === 'true', pendingAction: pendingAction === 'true',
      page: page ? Number(page) : 1, pageSize: pageSize ? Number(pageSize) : 20,
    }));
  } catch (e) { next(e); }
});

// Export analytique des demandes d'achat (Excel généré côté client) — filtre de dates optionnel.
router.get('/export', requireAuth, async (req, res, next) => {
  try {
    if (!canExport(req.user)) return res.status(403).json({ error: "Export réservé aux membres de la chaîne de validation des achats." });
    res.json(await service.exportRows(req.user, { from: req.query.from || null, to: req.query.to || null }));
  } catch (e) { next(e); }
});

// Suivi des charges (Lot 3) : bons de commande émis avec montant commandé / réceptionné (à facturer) /
// écart et statut de réception. Même accès que l'export (valideurs). Filtre de période côté client.
router.get('/charges-tracking', requireAuth, async (req, res, next) => {
  try {
    if (!canExport(req.user)) return res.status(403).json({ error: "Suivi des charges réservé aux membres de la chaîne de validation des achats." });
    res.json(await service.chargesTracking(req.user));
  } catch (e) { next(e); }
});

// ─── Référentiel « Types de frais » (TVA, Freight, Mise à FOB, Transport, Autres…) ─────────────
// Défini AVANT GET /:id pour ne pas être capté par la route paramétrée. Lecture : tout accès au
// module achats (gate requireSubModule('achats') au niveau du routeur). Écriture : super_admin ou
// niveau 'edition' sur le sous-module achats.
function canManageFees(req, res, next) {
  if (isSuperAdmin(req.user) || hasSubModuleLevel(req.user, 'achats', 'edition')) return next();
  return res.status(403).json({ error: 'Gestion des types de frais réservée aux administrateurs du module achats.' });
}
router.get('/fee-types', async (req, res, next) => {
  try {
    const activeOnly = req.query.actifs === 'true';
    res.json(await all(`SELECT id, libelle, ordre, actif FROM quote_fee_types ${activeOnly ? 'WHERE actif = true' : ''} ORDER BY ordre, libelle`));
  } catch (e) { next(e); }
});
router.post('/fee-types', canManageFees, async (req, res, next) => {
  try {
    const libelle = (req.body.libelle || '').trim();
    if (!libelle) return res.status(400).json({ error: 'Le libellé est obligatoire.' });
    const ordre = Number.isFinite(Number(req.body.ordre)) ? Number(req.body.ordre) : 0;
    res.status(201).json(await one('INSERT INTO quote_fee_types (libelle, ordre) VALUES ($1,$2) RETURNING id, libelle, ordre, actif', [libelle, ordre]));
  } catch (e) { next(e); }
});
router.put('/fee-types/:id', canManageFees, async (req, res, next) => {
  try {
    const { libelle, ordre, actif } = req.body || {};
    const row = await one(
      `UPDATE quote_fee_types SET libelle = COALESCE($2, libelle), ordre = COALESCE($3, ordre),
         actif = COALESCE($4, actif), updated_at = now() WHERE id = $1 RETURNING id, libelle, ordre, actif`,
      [Number(req.params.id), libelle !== undefined ? String(libelle).trim() : null,
       ordre !== undefined ? Number(ordre) : null, actif !== undefined ? !!actif : null]);
    if (!row) return res.status(404).json({ error: 'Type introuvable.' });
    res.json(row);
  } catch (e) { next(e); }
});
router.delete('/fee-types/:id', canManageFees, async (req, res, next) => {
  try {
    // Si le type est déjà utilisé (devis ou demande), on le désactive proprement plutôt que d'échouer.
    const used = await one('SELECT 1 FROM quote_fees WHERE fee_type_id = $1 UNION ALL SELECT 1 FROM purchase_request_fees WHERE fee_type_id = $1 LIMIT 1', [Number(req.params.id)]);
    if (used) {
      await run('UPDATE quote_fee_types SET actif = false, updated_at = now() WHERE id = $1', [Number(req.params.id)]);
      return res.json({ ok: true, deactivated: true });
    }
    await run('DELETE FROM quote_fee_types WHERE id = $1', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// ─── Référentiel « Motifs d'écart de réception » (non conforme, rupture fournisseur, retard…) ───
// Même règle d'accès que les types de frais : lecture pour tout accès au module achats, écriture
// pour super_admin ou niveau 'edition' sur le sous-module achats. Défini AVANT GET /:id.
router.get('/reception-motifs', async (req, res, next) => {
  try {
    const activeOnly = req.query.actifs === 'true';
    res.json(await all(`SELECT id, libelle, ordre, actif FROM pr_reception_motifs ${activeOnly ? 'WHERE actif = true' : ''} ORDER BY ordre, libelle`));
  } catch (e) { next(e); }
});
router.post('/reception-motifs', canManageFees, async (req, res, next) => {
  try {
    const libelle = (req.body.libelle || '').trim();
    if (!libelle) return res.status(400).json({ error: 'Le libellé est obligatoire.' });
    const ordre = Number.isFinite(Number(req.body.ordre)) ? Number(req.body.ordre) : 0;
    res.status(201).json(await one('INSERT INTO pr_reception_motifs (libelle, ordre) VALUES ($1,$2) RETURNING id, libelle, ordre, actif', [libelle, ordre]));
  } catch (e) { next(e); }
});
router.put('/reception-motifs/:id', canManageFees, async (req, res, next) => {
  try {
    const { libelle, ordre, actif } = req.body || {};
    const row = await one(
      `UPDATE pr_reception_motifs SET libelle = COALESCE($2, libelle), ordre = COALESCE($3, ordre),
         actif = COALESCE($4, actif), updated_at = now() WHERE id = $1 RETURNING id, libelle, ordre, actif`,
      [Number(req.params.id), libelle !== undefined ? String(libelle).trim() : null,
       ordre !== undefined ? Number(ordre) : null, actif !== undefined ? !!actif : null]);
    if (!row) return res.status(404).json({ error: 'Motif introuvable.' });
    res.json(row);
  } catch (e) { next(e); }
});
router.delete('/reception-motifs/:id', canManageFees, async (req, res, next) => {
  try {
    // Si le motif est déjà utilisé dans une réception, on le désactive plutôt que d'échouer.
    const used = await one('SELECT 1 FROM purchase_reception_lines WHERE motif_id = $1 LIMIT 1', [Number(req.params.id)]);
    if (used) {
      await run('UPDATE pr_reception_motifs SET actif = false, updated_at = now() WHERE id = $1', [Number(req.params.id)]);
      return res.json({ ok: true, deactivated: true });
    }
    await run('DELETE FROM pr_reception_motifs WHERE id = $1', [Number(req.params.id)]);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const pr = await service.getFullDetailForUser(req.user, Number(req.params.id));
    if (!pr) return res.status(404).json({ error: 'Demande introuvable.' });
    res.json(pr);
  } catch (e) { next(e); }
});

// Modification de l'en-tête d'une demande en brouillon (objet, justification, BU) — réservé à l'auteur.
// Permet de compléter/corriger une DA renvoyée pour complément, au-delà des seules lignes.
router.put('/:id', requireAuth, async (req, res, next) => {
  try {
    const { objet, justification, businessUnitId, priorite, dateBesoin } = req.body || {};
    res.json(await service.updateDraft(req.user, Number(req.params.id), { objet, justification, businessUnitId, priorite, dateBesoin }));
  } catch (e) { next(e); }
});

// Reclassement de la priorité effective par les achats / le contrôle de gestion (gouvernance :
// le demandeur propose, les achats ajustent). Autorisation fine gérée dans le service.
router.put('/:id/priorite', requireAuth, async (req, res, next) => {
  try { res.json(await service.reclassPriorite(req.user, Number(req.params.id), (req.body || {}).priorite)); }
  catch (e) { next(e); }
});

router.post('/:id/submit', requireAuth, async (req, res, next) => {
  try { res.json(await service.submit(req.user, Number(req.params.id))); }
  catch (e) { next(e); }
});

// Réception de commande (demandeur) — au statut « bon de commande généré ».
router.post('/:id/reception', requireAuth, async (req, res, next) => {
  try { res.json(await service.markReception(req.user, Number(req.params.id), req.body || {})); }
  catch (e) { next(e); }
});

// Réception partielle (registre de livraisons) : saisie d'une réception (quantités reçues par ligne
// + motifs d'écart) et suppression d'une réception erronée. Autorisation gérée dans le service
// (demandeur de la DA ou service_achat de l'entité).
router.post('/:id/receptions', requireAuth, async (req, res, next) => {
  try { res.status(201).json(await service.createReception(req.user, Number(req.params.id), req.body || {})); }
  catch (e) { next(e); }
});
router.delete('/:id/receptions/:receptionId', requireAuth, async (req, res, next) => {
  try { res.json(await service.deleteReception(req.user, Number(req.params.id), Number(req.params.receptionId))); }
  catch (e) { next(e); }
});
// Clôture (« solder ») d'une réception incomplète + dé-solder (correction).
router.post('/:id/reception/solder', requireAuth, async (req, res, next) => {
  try { res.json(await service.soldeReception(req.user, Number(req.params.id), req.body || {})); }
  catch (e) { next(e); }
});
router.post('/:id/reception/reopen', requireAuth, async (req, res, next) => {
  try { res.json(await service.reopenReception(req.user, Number(req.params.id))); }
  catch (e) { next(e); }
});

router.post('/:id/lines', requireAuth, async (req, res, next) => {
  try {
    const { productId, descriptionLibre, quantite, unite, prixUnitaireEstime } = req.body || {};
    res.status(201).json(await service.addLine(req.user, Number(req.params.id), { productId, descriptionLibre, quantite, unite, prixUnitaireEstime }));
  } catch (e) { next(e); }
});

router.put('/:id/lines/:lineId', requireAuth, async (req, res, next) => {
  try { res.json(await service.updateLine(req.user, Number(req.params.id), Number(req.params.lineId), req.body || {})); }
  catch (e) { next(e); }
});

router.delete('/:id/lines/:lineId', requireAuth, async (req, res, next) => {
  try {
    await service.deleteLine(req.user, Number(req.params.id), Number(req.params.lineId));
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Mêmes clés (snake_case) que le formulaire du référentiel Fournisseurs — voir
// suppliersService.createSupplier() et frontend/.../ReferentialsIndex.jsx (config `suppliers`).
router.post('/:id/quick-supplier', requireAuth, async (req, res, next) => {
  try {
    res.status(201).json(await service.quickAddSupplier(req.user, Number(req.params.id), req.body || {}));
  } catch (e) { next(e); }
});

router.post('/:id/quote-requests', requireAuth, async (req, res, next) => {
  try {
    const { supplierIds, message } = req.body || {};
    res.status(201).json(await service.createQuoteRequest(req.user, Number(req.params.id), { supplierIds, message }));
  } catch (e) { next(e); }
});

router.post('/:id/quote-requests/:qrId/send', requireAuth, async (req, res, next) => {
  try { res.json(await service.sendQuoteRequest(req.user, Number(req.params.id), Number(req.params.qrId), (req.body || {}).cc)); }
  catch (e) { next(e); }
});

// Envoi ciblé de la demande de devis à UN fournisseur, avec une adresse email optionnelle dans le
// corps (`email`) quand le fournisseur n'en a pas de renseignée dans le référentiel.
router.post('/:id/quote-requests/suppliers/:qrsId/send', requireAuth, async (req, res, next) => {
  try { res.json(await service.sendQuoteRequestToSupplier(req.user, Number(req.params.id), Number(req.params.qrsId), req.body && req.body.email, req.body && req.body.cc)); }
  catch (e) { next(e); }
});

// Marque un fournisseur comme consulté SANS e-mail (fournisseur sans adresse, consulté autrement).
router.post('/:id/quote-requests/suppliers/:qrsId/mark-sent', requireAuth, async (req, res, next) => {
  try { res.json(await service.markSupplierConsulted(req.user, Number(req.params.id), Number(req.params.qrsId))); }
  catch (e) { next(e); }
});

// Repli manuel quand l'envoi automatique échoue (ex. SMTP tenant bloqué) : le PDF seul, à envoyer
// soi-même depuis sa messagerie habituelle avec le texte copié depuis l'écran.
router.get('/:id/quote-requests/suppliers/:qrsId/pdf', requireAuth, async (req, res, next) => {
  try {
    const buffer = await service.getQuoteRequestSupplierPdf(req.user, Number(req.params.id), Number(req.params.qrsId));
    res.setHeader('Content-Type', 'application/pdf');
    res.send(buffer);
  } catch (e) { next(e); }
});

// upload.single('file') n'exige pas de fichier (contrairement à /:id/attachments) : le devis peut
// être saisi sans PDF joint, le fichier n'est que optionnel ici.
router.post('/:id/quotes', requireAuth, upload.single('file'), async (req, res, next) => {
  try {
    const { quoteRequestSupplierId, montant, devise, notes } = req.body || {};
    let lignes = null, frais = null;
    try { lignes = req.body.lignes ? JSON.parse(req.body.lignes) : null; } catch { lignes = null; }
    try { frais = req.body.frais ? JSON.parse(req.body.frais) : null; } catch { frais = null; }
    res.status(201).json(await service.addQuote(req.user, Number(req.params.id), { quoteRequestSupplierId, montant, devise, notes, lignes, frais }, req.file));
  } catch (e) { next(e); }
});

router.post('/:id/quotes/:quoteId/select', requireAuth, async (req, res, next) => {
  try { res.json(await service.selectQuote(req.user, Number(req.params.id), Number(req.params.quoteId))); }
  catch (e) { next(e); }
});

// Édition d'un devis déjà saisi (prix par ligne et/ou ajout du PDF oublié) — service achat, phase devis.
router.put('/:id/quotes/:quoteId', requireAuth, upload.single('file'), async (req, res, next) => {
  try {
    const { devise } = req.body || {};
    let lignes = null, frais = null;
    try { lignes = req.body.lignes ? JSON.parse(req.body.lignes) : null; } catch { lignes = null; }
    try { frais = req.body.frais ? JSON.parse(req.body.frais) : null; } catch { frais = null; }
    res.json(await service.updateQuote(req.user, Number(req.params.id), Number(req.params.quoteId), { devise, lignes, frais }, req.file));
  } catch (e) { next(e); }
});

// Devise du bon de commande : reprise du devis retenu, modifiable par le service achat avant génération.
router.put('/:id/devise', requireAuth, async (req, res, next) => {
  try { res.json(await service.updateDevise(req.user, Number(req.params.id), (req.body || {}).devise)); }
  catch (e) { next(e); }
});

router.post('/:id/validate-step', requireAuth, async (req, res, next) => {
  try { res.json(await service.validateStep(req.user, Number(req.params.id), (req.body || {}).comment)); }
  catch (e) { next(e); }
});

router.post('/:id/reject-step', requireAuth, async (req, res, next) => {
  try { res.json(await service.rejectStep(req.user, Number(req.params.id), (req.body || {}).comment)); }
  catch (e) { next(e); }
});

// Renvoyer pour complément à une étape amont choisie (demande de modification non bloquante, avec
// commentaire obligatoire et notification des titulaires de l'étape cible).
router.post('/:id/request-changes', requireAuth, async (req, res, next) => {
  try {
    const { comment, targetStepCode } = req.body || {};
    res.json(await service.requestChanges(req.user, Number(req.params.id), { targetStepCode, comment }));
  } catch (e) { next(e); }
});

// Rouvre la consultation (annule le bon de commande / la sélection) pour poursuivre le choix du fournisseur.
router.post('/:id/reopen-consultation', requireAuth, async (req, res, next) => {
  try { res.json(await service.reopenConsultation(req.user, Number(req.params.id), (req.body || {}).comment)); }
  catch (e) { next(e); }
});

// Annulation d'une demande d'achat.
//  • /cancel : brouillon → l'auteur annule directement (statut 'annulee').
//  • /request-cancellation : DA dans le circuit → l'auteur dépose une demande d'annulation (motif).
//  • /withdraw-cancellation : l'auteur retire sa demande d'annulation en attente.
//  • /decide-cancellation : le validateur courant (ou super_admin) accepte/refuse l'annulation.
router.post('/:id/cancel', requireAuth, async (req, res, next) => {
  try { res.json(await service.cancelDraft(req.user, Number(req.params.id))); }
  catch (e) { next(e); }
});
router.post('/:id/request-cancellation', requireAuth, async (req, res, next) => {
  try { res.json(await service.requestCancellation(req.user, Number(req.params.id), (req.body || {}).motif)); }
  catch (e) { next(e); }
});
router.post('/:id/withdraw-cancellation', requireAuth, async (req, res, next) => {
  try { res.json(await service.withdrawCancellation(req.user, Number(req.params.id))); }
  catch (e) { next(e); }
});
router.post('/:id/decide-cancellation', requireAuth, async (req, res, next) => {
  try { res.json(await service.decideCancellation(req.user, Number(req.params.id), !!(req.body || {}).approve, (req.body || {}).comment)); }
  catch (e) { next(e); }
});

router.get('/:id/history', requireAuth, async (req, res, next) => {
  try { res.json(await auditService.getHistory(Number(req.params.id))); }
  catch (e) { next(e); }
});

router.post('/:id/attachments', requireAuth, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Fichier requis (champ "file").' });
    const attachment = await attachmentsService.uploadForPurchaseRequest(req.user, Number(req.params.id), req.file);
    res.status(201).json(attachment);
  } catch (e) { next(e); }
});

module.exports = router;
