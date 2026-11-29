const { all, one, run } = require('../../db');

// Exécuteur par défaut (pool). Les fonctions ci-dessous acceptent un exécuteur optionnel `x` de
// même forme ({ all, one, run }) : passer le `tx` de withTransaction les fait participer à une
// transaction (ex. sélection d'un devis, atomique de bout en bout). Défaut = pool → aucun impact
// sur les appelants existants.
const DB = { all, one, run };

// Tri « file d'attente achats » commun à toutes les listes de demandes : priorité décroissante
// (critique → haute → normale → basse), puis échéance la plus proche d'abord, puis la plus récente.
// Objectif métier : le service achat voit spontanément les demandes les plus urgentes en tête.
const ORDER_BY_PRIORITE =
  `ORDER BY (CASE pr.priorite WHEN 'critique' THEN 4 WHEN 'haute' THEN 3 WHEN 'normale' THEN 2 ELSE 1 END) DESC,
            pr.date_besoin ASC NULLS LAST, pr.created_at DESC`;

async function createDraft({ entityId, workflowTemplateId, requesterId, siteId, objet, justification, devise, businessUnitId, priorite, dateBesoin }) {
  // priorite_demandee = priorité proposée par le demandeur (trace figée) ; priorite = valeur
  // effective (identique à la création, ajustable ensuite par les achats). Défaut 'normale'.
  const prio = priorite || 'normale';
  return one(
    `INSERT INTO purchase_requests
       (numero, entity_id, business_unit_id, workflow_template_id, requester_user_id, site_id, objet, justification, devise, status, priorite, priorite_demandee, date_besoin)
     VALUES ('PENDING', $1,$2,$3,$4,$5,$6,$7,$8,'brouillon',$9,$9,$10)
     RETURNING *`,
    [entityId, businessUnitId || null, workflowTemplateId, requesterId, siteId || null, objet, justification || null, devise || 'GNF', prio, dateBesoin || null]
  );
}

async function setNumero(id, numero) {
  return one('UPDATE purchase_requests SET numero = $1 WHERE id = $2 RETURNING *', [numero, id]);
}

async function getById(id) {
  return one(
    `SELECT pr.*, pr.date_besoin::text AS date_besoin, e.code AS entity_code, e.nom AS entity_nom, bu.nom AS business_unit_nom,
            u.nom AS requester_nom, u.prenom AS requester_prenom,
            su.nom AS solde_by_nom, su.prenom AS solde_by_prenom,
            aj.nom AS priorite_ajustee_nom, aj.prenom AS priorite_ajustee_prenom,
            cs.code AS current_step_code, cs.nom AS current_step_nom, cs.role_code_requis AS current_step_role
     FROM purchase_requests pr
     JOIN entities e ON e.id = pr.entity_id
     JOIN users u ON u.id = pr.requester_user_id
     LEFT JOIN users aj ON aj.id = pr.priorite_ajustee_par
     LEFT JOIN users su ON su.id = pr.reception_soldee_by
     LEFT JOIN business_units bu ON bu.id = pr.business_unit_id
     LEFT JOIN workflow_steps cs ON cs.id = pr.current_step_id
     WHERE pr.id = $1`,
    [id]
  );
}

// `COUNT(*) OVER()` renvoie le total (avant LIMIT) sur chaque ligne, pour paginer sans un
// second aller-retour — évite qu'une liste grossisse indéfiniment sans borne au fil du temps.
function toPage(rows, page, pageSize) {
  const total = rows.length ? Number(rows[0].total_count) : 0;
  return { items: rows.map(({ total_count, ...r }) => r), total, page, pageSize };
}

async function list({ entityId, status, requesterId }, { page = 1, pageSize = 20 } = {}) {
  const clauses = [];
  const params = [];
  if (entityId) { params.push(entityId); clauses.push(`pr.entity_id = $${params.length}`); }
  if (status) { params.push(status); clauses.push(`pr.status = $${params.length}`); }
  if (requesterId) { params.push(requesterId); clauses.push(`pr.requester_user_id = $${params.length}`); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  params.push(pageSize, (page - 1) * pageSize);
  const rows = await all(
    `SELECT pr.*, pr.date_besoin::text AS date_besoin, e.code AS entity_code, u.nom AS requester_nom, u.prenom AS requester_prenom,
            COUNT(*) OVER() AS total_count
     FROM purchase_requests pr
     JOIN entities e ON e.id = pr.entity_id
     JOIN users u ON u.id = pr.requester_user_id
     ${where}
     ${ORDER_BY_PRIORITE}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return toPage(rows, page, pageSize);
}

// Demandes attendant concrètement une action de l'utilisateur, selon les rôles de
// validation qu'il détient (par entité) — même logique que dashboard.service.js.
async function listPendingAction(roleEntityPairs, { page = 1, pageSize = 20 } = {}) {
  if (!roleEntityPairs || roleEntityPairs.length === 0) return toPage([], page, pageSize);
  const clauses = [];
  const params = [];
  for (const { roleCode, entityId } of roleEntityPairs) {
    if (roleCode === 'service_achat') {
      params.push(entityId);
      clauses.push(`(pr.entity_id = $${params.length} AND pr.status IN ('soumise', 'en_analyse_achat', 'devis_en_cours', 'devis_selectionne'))`);
    } else if (roleCode === 'validateur_besoin') {
      // Un validateur_besoin a deux points d'action possibles : l'expression de besoin en amont
      // (nouveau statut, pas piloté par current_step_id) et, si elle existe encore dans le circuit
      // configuré, l'étape de validation finale — voir submit()/validateStep().
      params.push(entityId, roleCode);
      clauses.push(`(pr.entity_id = $${params.length - 1} AND (pr.status = 'en_attente_validation_besoin' OR pr.status = 'en_validation_dga' OR (pr.status = 'en_validation' AND ws.role_code_requis = $${params.length})))`);
    } else {
      params.push(entityId, roleCode);
      clauses.push(`(pr.entity_id = $${params.length - 1} AND pr.status = 'en_validation' AND ws.role_code_requis = $${params.length})`);
    }
  }
  params.push(pageSize, (page - 1) * pageSize);
  const rows = await all(
    `SELECT pr.*, pr.date_besoin::text AS date_besoin, e.code AS entity_code, u.nom AS requester_nom, u.prenom AS requester_prenom,
            COUNT(*) OVER() AS total_count
     FROM purchase_requests pr
     JOIN entities e ON e.id = pr.entity_id
     JOIN users u ON u.id = pr.requester_user_id
     LEFT JOIN workflow_steps ws ON ws.id = pr.current_step_id
     WHERE ${clauses.join(' OR ')}
     ${ORDER_BY_PRIORITE}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return toPage(rows, page, pageSize);
}

// Visibilité par défaut (aucun filtre mine/entityId explicite) : mes propres demandes,
// où que ce soit, PLUS toutes les demandes des entités où l'utilisateur détient un rôle
// de validation (entityIds ne contient que ces entités-là, jamais les entités "demandeur seul").
async function listVisibleTo({ status, requesterId, entityIds }, { page = 1, pageSize = 20 } = {}) {
  const params = [requesterId];
  let visibilityClause = `pr.requester_user_id = $1`;
  if (entityIds && entityIds.length > 0) {
    params.push(entityIds);
    visibilityClause = `(${visibilityClause} OR pr.entity_id = ANY($${params.length}))`;
  }
  const clauses = [visibilityClause];
  if (status) { params.push(status); clauses.push(`pr.status = $${params.length}`); }
  params.push(pageSize, (page - 1) * pageSize);
  const rows = await all(
    `SELECT pr.*, pr.date_besoin::text AS date_besoin, e.code AS entity_code, u.nom AS requester_nom, u.prenom AS requester_prenom,
            COUNT(*) OVER() AS total_count
     FROM purchase_requests pr
     JOIN entities e ON e.id = pr.entity_id
     JOIN users u ON u.id = pr.requester_user_id
     WHERE ${clauses.join(' AND ')}
     ${ORDER_BY_PRIORITE}
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return toPage(rows, page, pageSize);
}

async function updateStatusAndStep(id, status, currentStepId, x = DB) {
  return x.one(
    'UPDATE purchase_requests SET status = $1, current_step_id = $2, updated_at = now() WHERE id = $3 RETURNING *',
    [status, currentStepId, id]
  );
}

// Modifie l'en-tête d'une demande en brouillon (objet, justification, BU). L'entité et le numéro ne
// changent jamais (le numéro encode déjà l'entité). Le gating de statut/propriétaire est fait en amont.
async function updateDraftHeader(id, { objet, justification, businessUnitId, priorite, dateBesoin }) {
  // En brouillon, le demandeur peut aussi revoir la priorité qu'il PROPOSE (priorite + priorite_demandee
  // suivent) et la date de besoin. Priorité : COALESCE pour ne pas l'écraser si non fournie ; date de
  // besoin : $6 autoritatif (NULL = le demandeur a retiré l'échéance).
  return one(
    `UPDATE purchase_requests
        SET objet = $2, justification = $3, business_unit_id = $4,
            priorite = COALESCE($5, priorite), priorite_demandee = COALESCE($5, priorite_demandee),
            date_besoin = $6, updated_at = now()
      WHERE id = $1 RETURNING *`,
    [id, objet, justification || null, businessUnitId || null, priorite || null, dateBesoin || null]
  );
}

// Reclassement de la priorité EFFECTIVE par les achats / le contrôle de gestion (la priorité proposée
// par le demandeur, priorite_demandee, reste intacte). Trace qui + quand.
async function setPriorite(id, priorite, userId) {
  return one(
    `UPDATE purchase_requests
        SET priorite = $2, priorite_ajustee_par = $3, priorite_ajustee_at = now(), updated_at = now()
      WHERE id = $1 RETURNING *`,
    [id, priorite, userId || null]
  );
}

// Lignes plates pour l'export Excel (analyse hors application). Une ligne par demande d'achat, avec
// entité, BU, demandeur, statut, montant, et le bon de commande / fournisseur retenus s'ils existent.
async function exportRows({ from, to, entityIds }) {
  const params = [];
  const where = [];
  if (from) { params.push(from); where.push(`pr.created_at >= $${params.length}`); }
  if (to) { params.push(to); where.push(`pr.created_at < ($${params.length}::date + INTERVAL '1 day')`); }
  if (entityIds) { params.push(entityIds); where.push(`pr.entity_id = ANY($${params.length})`); }
  return all(
    `SELECT pr.numero, e.code AS entite, bu.nom AS business_unit, pr.objet, pr.justification,
            TRIM(CONCAT(u.prenom, ' ', u.nom)) AS demandeur, pr.status AS statut, pr.devise,
            pr.priorite, pr.date_besoin::text AS date_besoin,
            pr.montant_final, pr.montant_frais,
            (COALESCE(pr.montant_final,0) + COALESCE(pr.montant_frais,0)) AS montant_total_general,
            pr.created_at, pr.updated_at, pr.receptionnee,
            po.numero AS bon_commande, po.montant AS montant_bon_commande,
            po.montant_frais AS frais_bon_commande,
            (COALESCE(po.montant,0) + COALESCE(po.montant_frais,0)) AS total_bon_commande,
            po.generated_at AS date_bon_commande,
            s.nom AS fournisseur
     FROM purchase_requests pr
     JOIN entities e ON e.id = pr.entity_id
     LEFT JOIN business_units bu ON bu.id = pr.business_unit_id
     LEFT JOIN users u ON u.id = pr.requester_user_id
     LEFT JOIN purchase_orders po ON po.purchase_request_id = pr.id
     LEFT JOIN suppliers s ON s.id = po.supplier_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY pr.created_at DESC`,
    params
  );
}

// Suivi des charges (Lot 3) : une ligne par bon de commande émis, avec le montant commandé (lignes de
// la DA × prix retenu), le montant déjà réceptionné (= à facturer : Σ quantité reçue × prix retenu de
// la ligne), le statut de réception et les dates de réception (min/max). Le filtre de période se fait
// côté client sur la date de réception (décision métier), d'où l'absence de filtre de dates ici.
async function chargesTrackingRows({ entityIds }) {
  const params = [];
  let entityClause = '';
  if (entityIds) { params.push(entityIds); entityClause = `AND pr.entity_id = ANY($${params.length})`; }
  return all(
    `SELECT pr.numero, e.code AS entite, bu.nom AS business_unit, pr.objet,
            TRIM(CONCAT(u.prenom, ' ', u.nom)) AS demandeur, pr.devise,
            pr.reception_statut, pr.reception_soldee_at, pr.reception_solde_motif,
            po.numero AS bon_commande, po.generated_at AS date_bon_commande,
            s.nom AS fournisseur,
            COALESCE(cmd.montant_commande, 0) AS montant_commande,
            COALESCE(rec.montant_recu, 0) AS montant_recu,
            rec.date_premiere_reception, rec.date_derniere_reception,
            COALESCE(rec.nb_receptions, 0) AS nb_receptions
     FROM purchase_requests pr
     JOIN entities e ON e.id = pr.entity_id
     LEFT JOIN business_units bu ON bu.id = pr.business_unit_id
     LEFT JOIN users u ON u.id = pr.requester_user_id
     LEFT JOIN purchase_orders po ON po.purchase_request_id = pr.id
     LEFT JOIN suppliers s ON s.id = po.supplier_id
     LEFT JOIN LATERAL (
       SELECT SUM(l.quantite * COALESCE(l.prix_unitaire_final, l.prix_unitaire_estime, 0)) AS montant_commande
       FROM purchase_request_lines l WHERE l.purchase_request_id = pr.id
     ) cmd ON true
     LEFT JOIN LATERAL (
       SELECT SUM(rl.quantite_recue * COALESCE(l.prix_unitaire_final, l.prix_unitaire_estime, 0)) AS montant_recu,
              MIN(r.date_reception)::text AS date_premiere_reception,
              MAX(r.date_reception)::text AS date_derniere_reception,
              COUNT(DISTINCT r.id) AS nb_receptions
       FROM purchase_receptions r
       JOIN purchase_reception_lines rl ON rl.reception_id = r.id
       JOIN purchase_request_lines l ON l.id = rl.purchase_request_line_id
       WHERE r.purchase_request_id = pr.id
     ) rec ON true
     WHERE pr.status = 'bon_commande_genere' ${entityClause}
     ORDER BY po.generated_at DESC NULLS LAST, pr.numero`,
    params
  );
}

async function setMontantFinal(id, montant, devise, x = DB) {
  return x.one('UPDATE purchase_requests SET montant_final = $1, devise = $2, updated_at = now() WHERE id = $3 RETURNING *', [montant, devise, id]);
}

// ─── Lignes ──────────────────────────────────────────────────────────────

async function addLine(prId, { productId, descriptionLibre, quantite, unite, prixUnitaireEstime }) {
  return one(
    `INSERT INTO purchase_request_lines (purchase_request_id, product_id, description_libre, quantite, unite, prix_unitaire_estime)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [prId, productId || null, descriptionLibre || null, quantite, unite || null, prixUnitaireEstime || null]
  );
}

async function getLines(prId, x = DB) {
  return x.all(
    `SELECT l.*, p.designation FROM purchase_request_lines l
     LEFT JOIN products p ON p.id = l.product_id
     WHERE l.purchase_request_id = $1 ORDER BY l.id`,
    [prId]
  );
}

async function getLine(id) {
  return one('SELECT * FROM purchase_request_lines WHERE id = $1', [id]);
}

async function updateLine(id, fields) {
  const existing = await getLine(id);
  if (!existing) return null;
  return one(
    `UPDATE purchase_request_lines SET
       product_id = $1, description_libre = $2, quantite = $3, unite = $4, prix_unitaire_estime = $5
     WHERE id = $6 RETURNING *`,
    [
      fields.productId ?? existing.product_id,
      fields.descriptionLibre ?? existing.description_libre,
      fields.quantite ?? existing.quantite,
      fields.unite ?? existing.unite,
      fields.prixUnitaireEstime ?? existing.prix_unitaire_estime,
      id,
    ]
  );
}

async function deleteLine(id) {
  await run('DELETE FROM purchase_request_lines WHERE id = $1', [id]);
}

async function setLinesFournisseurRetenu(prId, supplierId, x = DB) {
  await x.run('UPDATE purchase_request_lines SET fournisseur_retenu_id = $1 WHERE purchase_request_id = $2', [supplierId, prId]);
}

// Le devis retenu ne porte qu'un montant global par fournisseur (table `quotes`, pas de détail
// ligne par ligne côté fournisseur) : on répartit ce montant sur les lignes au prorata de leur
// estimation initiale (prix_unitaire_estime * quantite), ou à parts égales par quantité si aucune
// estimation n'existe. Résultat : prix_unitaire_final toujours renseigné après sélection d'un
// devis, et la somme des montants de ligne correspond exactement au montant du devis retenu.
async function setLinesPrixUnitaireFinal(prId, montantTotal, x = DB) {
  const lines = await getLines(prId, x);
  if (lines.length === 0) return;

  const poidsEstimes = lines.map(l => Number(l.prix_unitaire_estime || 0) * Number(l.quantite));
  const sommePoids = poidsEstimes.reduce((a, b) => a + b, 0);
  const sommeQuantites = lines.reduce((a, l) => a + Number(l.quantite), 0);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const quantite = Number(line.quantite);
    let montantLigne;
    if (sommePoids > 0) {
      montantLigne = montantTotal * (poidsEstimes[i] / sommePoids);
    } else {
      montantLigne = montantTotal * (quantite / sommeQuantites);
    }
    const prixUnitaire = quantite > 0 ? montantLigne / quantite : 0;
    await x.run('UPDATE purchase_request_lines SET prix_unitaire_final = $1 WHERE id = $2', [prixUnitaire, line.id]);
  }
}

// ─── Demandes de devis ───────────────────────────────────────────────────

async function createQuoteRequest(prId, userId, message) {
  return one(
    'INSERT INTO quote_requests (purchase_request_id, created_by, message) VALUES ($1,$2,$3) RETURNING *',
    [prId, userId, message || null]
  );
}

async function addQuoteRequestSupplier(quoteRequestId, supplierId) {
  return one(
    'INSERT INTO quote_request_suppliers (quote_request_id, supplier_id) VALUES ($1,$2) RETURNING *',
    [quoteRequestId, supplierId]
  );
}

async function getQuoteRequest(id) {
  return one('SELECT * FROM quote_requests WHERE id = $1', [id]);
}

async function getQuoteRequestSuppliers(quoteRequestId) {
  return all(
    `SELECT qrs.*, s.nom AS supplier_nom, s.contact_email AS supplier_email
     FROM quote_request_suppliers qrs JOIN suppliers s ON s.id = qrs.supplier_id
     WHERE qrs.quote_request_id = $1`,
    [quoteRequestId]
  );
}

async function getQuoteRequestSupplier(id) {
  return one(
    `SELECT qrs.*, s.nom AS supplier_nom, s.contact_email AS supplier_email
     FROM quote_request_suppliers qrs JOIN suppliers s ON s.id = qrs.supplier_id
     WHERE qrs.id = $1`,
    [id]
  );
}

async function markQuoteRequestSupplierSent(id) {
  return one("UPDATE quote_request_suppliers SET statut = 'envoye', sent_at = now() WHERE id = $1 RETURNING *", [id]);
}

async function getQuoteRequestsForPR(prId) {
  return all('SELECT * FROM quote_requests WHERE purchase_request_id = $1 ORDER BY created_at', [prId]);
}

// ─── Devis reçus ─────────────────────────────────────────────────────────

async function createQuote(quoteRequestSupplierId, montant, devise, notes) {
  await run("UPDATE quote_request_suppliers SET statut = 'devis_recu' WHERE id = $1", [quoteRequestSupplierId]);
  return one(
    'INSERT INTO quotes (quote_request_supplier_id, montant, devise, notes) VALUES ($1,$2,$3,$4) RETURNING *',
    [quoteRequestSupplierId, montant, devise, notes || null]
  );
}

// Prix par ligne d'un devis (nouveau modèle : un prix unitaire par article de la demande).
async function createQuoteLines(quoteId, rows, x = DB) {
  for (const r of rows) {
    await x.run(
      `INSERT INTO quote_lines (quote_id, purchase_request_line_id, prix_unitaire) VALUES ($1,$2,$3)
       ON CONFLICT (quote_id, purchase_request_line_id) DO UPDATE SET prix_unitaire = EXCLUDED.prix_unitaire`,
      [quoteId, r.lineId, r.prixUnitaire]
    );
  }
}

// Met à jour le montant et la devise d'un devis (après édition des prix par le service achat).
async function updateQuoteAmount(quoteId, montant, devise, x = DB) {
  return x.one('UPDATE quotes SET montant = $2, devise = $3 WHERE id = $1 RETURNING *', [quoteId, montant, devise]);
}

async function getQuoteLines(quoteId, x = DB) {
  return x.all('SELECT purchase_request_line_id, prix_unitaire FROM quote_lines WHERE quote_id = $1', [quoteId]);
}

// Applique les prix par ligne du devis retenu sur les lignes de la demande (prix_unitaire_final)
// et renvoie le montant final = somme(quantité × prix unitaire).
async function applyQuoteLinesToPrLines(prId, quoteLines, x = DB) {
  const lines = await getLines(prId, x);
  const priceByLine = new Map(quoteLines.map(q => [Number(q.purchase_request_line_id), Number(q.prix_unitaire)]));
  let total = 0;
  for (const line of lines) {
    const pu = priceByLine.has(line.id) ? priceByLine.get(line.id) : 0;
    total += pu * Number(line.quantite);
    await x.run('UPDATE purchase_request_lines SET prix_unitaire_final = $1 WHERE id = $2', [pu, line.id]);
  }
  return total;
}

async function getQuote(id, x = DB) {
  return x.one(
    `SELECT q.*, qrs.quote_request_id, qrs.supplier_id, s.nom AS supplier_nom
     FROM quotes q
     JOIN quote_request_suppliers qrs ON qrs.id = q.quote_request_supplier_id
     JOIN suppliers s ON s.id = qrs.supplier_id
     WHERE q.id = $1`,
    [id]
  );
}

async function getQuotesForPR(prId) {
  return all(
    `SELECT q.*, qrs.supplier_id, s.nom AS supplier_nom,
       a.id AS attachment_id, a.filename AS attachment_filename
     FROM quotes q
     JOIN quote_request_suppliers qrs ON qrs.id = q.quote_request_supplier_id
     JOIN quote_requests qr ON qr.id = qrs.quote_request_id
     JOIN suppliers s ON s.id = qrs.supplier_id
     LEFT JOIN LATERAL (
       SELECT id, filename FROM attachments WHERE quote_id = q.id ORDER BY uploaded_at DESC LIMIT 1
     ) a ON true
     WHERE qr.purchase_request_id = $1
     ORDER BY q.recu_le`,
    [prId]
  );
}

async function getAttachments(prId) {
  return all(
    `SELECT id, filename, mimetype, taille, uploaded_by, uploaded_at
     FROM attachments WHERE purchase_request_id = $1 ORDER BY uploaded_at`,
    [prId]
  );
}

async function selectQuote(quoteId, prId, x = DB) {
  // Un seul devis sélectionné pour toute la demande.
  await x.run(
    `UPDATE quotes SET selectionne = false
     WHERE quote_request_supplier_id IN (
       SELECT qrs.id FROM quote_request_suppliers qrs
       JOIN quote_requests qr ON qr.id = qrs.quote_request_id
       WHERE qr.purchase_request_id = $1
     )`,
    [prId]
  );
  return x.one('UPDATE quotes SET selectionne = true WHERE id = $1 RETURNING *', [quoteId]);
}

// ─── Validations (approvals) ─────────────────────────────────────────────

async function createApproval(prId, workflowStepId) {
  return one(
    "INSERT INTO approvals (purchase_request_id, workflow_step_id, statut) VALUES ($1,$2,'en_attente') RETURNING *",
    [prId, workflowStepId]
  );
}

async function getPendingApproval(prId, workflowStepId) {
  return one(
    "SELECT * FROM approvals WHERE purchase_request_id = $1 AND workflow_step_id = $2 AND statut = 'en_attente' ORDER BY id DESC LIMIT 1",
    [prId, workflowStepId]
  );
}

async function decideApproval(approvalId, statut, userId, commentaire) {
  return one(
    'UPDATE approvals SET statut = $1, validated_by = $2, commentaire = $3, decided_at = now() WHERE id = $4 RETURNING *',
    [statut, userId, commentaire || null, approvalId]
  );
}

async function getApprovalsForPR(prId) {
  return all(
    `SELECT a.*, ws.code AS step_code, ws.nom AS step_nom, u.nom AS validated_by_nom, u.prenom AS validated_by_prenom
     FROM approvals a
     JOIN workflow_steps ws ON ws.id = a.workflow_step_id
     LEFT JOIN users u ON u.id = a.validated_by
     WHERE a.purchase_request_id = $1
     ORDER BY a.id`,
    [prId]
  );
}

// ─── Réouverture de consultation : remise à zéro de la sélection ──────────
async function unselectAllQuotes(prId) {
  await run(
    `UPDATE quotes SET selectionne = false
     WHERE quote_request_supplier_id IN (
       SELECT qrs.id FROM quote_request_suppliers qrs
       JOIN quote_requests qr ON qr.id = qrs.quote_request_id
       WHERE qr.purchase_request_id = $1
     )`,
    [prId]
  );
}

async function clearLinesSelection(prId) {
  await run('UPDATE purchase_request_lines SET fournisseur_retenu_id = NULL, prix_unitaire_final = NULL WHERE purchase_request_id = $1', [prId]);
}

async function clearMontantFinal(prId) {
  await run('UPDATE purchase_requests SET montant_final = NULL, updated_at = now() WHERE id = $1', [prId]);
}

async function deletePendingApprovals(prId) {
  await run("DELETE FROM approvals WHERE purchase_request_id = $1 AND statut = 'en_attente'", [prId]);
}

// Pose le drapeau « demande d'annulation en attente » (DA déjà dans le circuit) : le statut ne change
// pas, le circuit reste intact tant que le validateur courant n'a pas tranché.
async function setCancellationRequest(id, { motif, byUserId }) {
  await run(
    `UPDATE purchase_requests
        SET annulation_demandee = true, annulation_motif = $2, annulation_by = $3,
            annulation_at = now(), updated_at = now()
      WHERE id = $1`,
    [id, motif, byUserId]
  );
}
// Retire le drapeau (annulation retirée par l'auteur, ou tranchée accept/refus).
async function clearCancellationRequest(id, x = DB) {
  await x.run(
    `UPDATE purchase_requests
        SET annulation_demandee = false, annulation_motif = NULL, annulation_by = NULL,
            annulation_at = NULL, updated_at = now()
      WHERE id = $1`,
    [id]
  );
}

// ─── Frais annexes des devis (TVA, freight, FOB, transport, autres) ──────────
// Référentiel paramétrable.
async function listFeeTypes(activeOnly = false) {
  return all(`SELECT id, libelle, ordre, actif FROM quote_fee_types ${activeOnly ? 'WHERE actif = true' : ''} ORDER BY ordre, libelle`);
}

// Frais d'un devis : on remplace l'ensemble (brouillon de saisie simple). libelle figé = instantané.
async function setQuoteFees(quoteId, rows, x = DB) {
  await x.run('DELETE FROM quote_fees WHERE quote_id = $1', [quoteId]);
  let ordre = 0;
  for (const r of rows) {
    await x.run(
      'INSERT INTO quote_fees (quote_id, fee_type_id, libelle_fige, montant, ordre) VALUES ($1,$2,$3,$4,$5)',
      [quoteId, r.feeTypeId || null, r.libelle, Number(r.montant) || 0, ordre++]
    );
  }
}
async function getQuoteFees(quoteId, x = DB) {
  return x.all('SELECT fee_type_id, libelle_fige AS libelle, montant FROM quote_fees WHERE quote_id = $1 ORDER BY ordre, id', [quoteId]);
}

// Report des frais du devis retenu sur la demande (+ sous-total mémorisé). Renvoie le sous-total.
async function setPurchaseRequestFees(prId, rows, x = DB) {
  await x.run('DELETE FROM purchase_request_fees WHERE purchase_request_id = $1', [prId]);
  let ordre = 0, total = 0;
  for (const r of rows) {
    const m = Number(r.montant) || 0; total += m;
    await x.run(
      'INSERT INTO purchase_request_fees (purchase_request_id, fee_type_id, libelle_fige, montant, ordre) VALUES ($1,$2,$3,$4,$5)',
      [prId, r.fee_type_id ?? r.feeTypeId ?? null, r.libelle, m, ordre++]
    );
  }
  await x.run('UPDATE purchase_requests SET montant_frais = $2, updated_at = now() WHERE id = $1', [prId, total]);
  return total;
}
async function getPurchaseRequestFees(prId, x = DB) {
  return x.all('SELECT fee_type_id, libelle_fige AS libelle, montant FROM purchase_request_fees WHERE purchase_request_id = $1 ORDER BY ordre, id', [prId]);
}
async function clearPurchaseRequestFees(prId, x = DB) {
  await x.run('DELETE FROM purchase_request_fees WHERE purchase_request_id = $1', [prId]);
  await x.run('UPDATE purchase_requests SET montant_frais = 0, updated_at = now() WHERE id = $1', [prId]);
}

// ─── Réception partielle (registre de livraisons) ──────────────────────────
async function createReception(prId, { dateReception, commentaire, createdBy }, x = DB) {
  return x.one(
    `INSERT INTO purchase_receptions (purchase_request_id, date_reception, commentaire, created_by)
     VALUES ($1, COALESCE($2::date, CURRENT_DATE), $3, $4) RETURNING *`,
    [prId, dateReception || null, commentaire || null, createdBy || null]
  );
}

async function createReceptionLine(receptionId, { lineId, quantiteRecue, motifId, motifFige, commentaire }, x = DB) {
  return x.one(
    `INSERT INTO purchase_reception_lines (reception_id, purchase_request_line_id, quantite_recue, motif_id, motif_fige, commentaire)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [receptionId, lineId, quantiteRecue, motifId || null, motifFige || null, commentaire || null]
  );
}

// Quantité reçue cumulée par ligne de la demande (toutes réceptions confondues).
async function getReceivedByLine(prId, x = DB) {
  return x.all(
    `SELECT rl.purchase_request_line_id AS line_id, SUM(rl.quantite_recue) AS recue
       FROM purchase_reception_lines rl
       JOIN purchase_receptions r ON r.id = rl.reception_id
      WHERE r.purchase_request_id = $1
      GROUP BY rl.purchase_request_line_id`,
    [prId]
  );
}

// En-têtes de réception + leurs lignes (historique affiché sur la fiche).
async function getReceptions(prId, x = DB) {
  const headers = await x.all(
    `SELECT r.*, u.nom AS created_by_nom, u.prenom AS created_by_prenom
       FROM purchase_receptions r
       LEFT JOIN users u ON u.id = r.created_by
      WHERE r.purchase_request_id = $1
      ORDER BY r.date_reception, r.id`,
    [prId]
  );
  for (const h of headers) {
    h.lignes = await x.all(
      `SELECT rl.*, COALESCE(p.designation, l.description_libre) AS designation
         FROM purchase_reception_lines rl
         JOIN purchase_request_lines l ON l.id = rl.purchase_request_line_id
         LEFT JOIN products p ON p.id = l.product_id
        WHERE rl.reception_id = $1 ORDER BY rl.id`,
      [h.id]
    );
  }
  return headers;
}

async function getReception(id, x = DB) {
  return x.one('SELECT * FROM purchase_receptions WHERE id = $1', [id]);
}

async function deleteReception(id, x = DB) {
  return x.run('DELETE FROM purchase_receptions WHERE id = $1', [id]);
}

// Statut de réception dérivé + synchronisation du booléen receptionnee (compat KPI migration 076).
async function setReceptionStatut(prId, { statut, receptionnee, receptionAt }, x = DB) {
  return x.run(
    `UPDATE purchase_requests
        SET reception_statut = $2, receptionnee = $3,
            reception_at = COALESCE(reception_at, $4), updated_at = now()
      WHERE id = $1`,
    [prId, statut, receptionnee, receptionnee ? (receptionAt || new Date()) : null]
  );
}

// Clôture (« solder ») : fige la réception incomplète. Le montant à facturer est naturellement figé
// puisque plus aucune réception n'est acceptée tant que le statut est 'soldee'. receptionnee=true
// pour sortir la demande des en-cours côté KPI.
async function soldeReception(prId, { motif, byUserId }, x = DB) {
  return x.run(
    `UPDATE purchase_requests
        SET reception_statut = 'soldee', reception_soldee_at = now(), reception_soldee_by = $2,
            reception_solde_motif = $3, receptionnee = true,
            reception_at = COALESCE(reception_at, now()), updated_at = now()
      WHERE id = $1`,
    [prId, byUserId || null, motif || null]
  );
}

// Dé-solder : efface les champs de clôture ; le statut est ensuite recalculé d'après les quantités.
async function reopenReception(prId, x = DB) {
  return x.run(
    `UPDATE purchase_requests
        SET reception_soldee_at = NULL, reception_soldee_by = NULL, reception_solde_motif = NULL, updated_at = now()
      WHERE id = $1`,
    [prId]
  );
}

module.exports = {
  createReception, createReceptionLine, getReceivedByLine, getReceptions, getReception, deleteReception, setReceptionStatut,
  soldeReception, reopenReception,
  createDraft, setNumero, getById, list, listVisibleTo, listPendingAction, updateStatusAndStep, updateDraftHeader, setPriorite, setMontantFinal, exportRows, chargesTrackingRows,
  addLine, getLines, getLine, updateLine, deleteLine, setLinesFournisseurRetenu, setLinesPrixUnitaireFinal,
  createQuoteRequest, addQuoteRequestSupplier, getQuoteRequest, getQuoteRequestSuppliers,
  getQuoteRequestSupplier, markQuoteRequestSupplierSent, getQuoteRequestsForPR,
  createQuote, getQuote, getQuotesForPR, selectQuote, getAttachments,
  createQuoteLines, updateQuoteAmount, getQuoteLines, applyQuoteLinesToPrLines,
  createApproval, getPendingApproval, decideApproval, getApprovalsForPR,
  unselectAllQuotes, clearLinesSelection, clearMontantFinal, deletePendingApprovals,
  setCancellationRequest, clearCancellationRequest,
  listFeeTypes, setQuoteFees, getQuoteFees, setPurchaseRequestFees, getPurchaseRequestFees, clearPurchaseRequestFees,
};
