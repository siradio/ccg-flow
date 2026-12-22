// Module QHSE — Lot 3. Non-conformités / CAPA (diagramme IN-CQ06). Fiche NC + analyse des causes
// (5M) + actions correctives/préventives + vérification + clôture. Aucune règle inventée : la
// gravité vient du référentiel, les statuts sont explicites, la clôture est manuelle.
const { all, one, run, withTransaction } = require('../../db');

function httpError(status, message) { const e = new Error(message); e.status = status; return e; }

async function listNC() {
  return all(
    `SELECT n.*, sv.libelle AS severity_libelle, p.designation AS product_nom, bu.nom AS bu_nom, ent.code AS entite_code,
            (SELECT COUNT(*)::int FROM qhse_nc_actions a WHERE a.nc_id = n.id) AS nb_actions,
            (SELECT COUNT(*)::int FROM qhse_nc_actions a WHERE a.nc_id = n.id AND a.statut <> 'faite') AS nb_actions_ouvertes
       FROM qhse_nonconformities n
       LEFT JOIN qhse_nc_severities sv ON sv.id = n.severity_id
       LEFT JOIN products p ON p.id = n.product_id
       LEFT JOIN business_units bu ON bu.id = n.business_unit_id
       LEFT JOIN entities ent ON ent.id = n.entity_id
      ORDER BY n.created_at DESC`
  );
}

// Coerce un montant éventuellement vide ('' / null / undefined) en NULL, sinon en nombre.
const money = (v) => (v === '' || v === null || v === undefined ? null : Number(v));

async function createNC(user, b) {
  const n = await one(
    `INSERT INTO qhse_nonconformities
       (date_detection, detecteur, source, severity_id, business_unit_id, entity_id, product_id, format_id,
        numero_lot, sample_id, analysis_id, stock_lot_id, description, origine, created_by,
        departement, zone, ligne, famille_produit, processus, type_nc, criticite, cout,
        client_concerne, fournisseur_concerne, commentaires)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,
             $16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26) RETURNING *`,
    [b.date_detection || null, b.detecteur || null, b.source || null, b.severity_id || null,
      b.business_unit_id || null, b.entity_id || null, b.product_id || null, b.format_id || null, b.numero_lot || null,
      b.sample_id || null, b.analysis_id || null, b.stock_lot_id || null, b.description || null,
      b.origine === 'auto' ? 'auto' : 'manuel', user.id,
      b.departement || null, b.zone || null, b.ligne || null, b.famille_produit || null, b.processus || null,
      b.type_nc || null, b.criticite || null, money(b.cout),
      b.client_concerne || null, b.fournisseur_concerne || null, b.commentaires || null]
  );
  const numero = 'NC-' + String(n.id).padStart(5, '0');
  await run('UPDATE qhse_nonconformities SET numero = $1 WHERE id = $2', [numero, n.id]);
  return { ...n, numero };
}

async function getNCDetail(id) {
  const nc = await one(
    `SELECT n.*, sv.libelle AS severity_libelle, p.designation AS product_nom, f.libelle AS format_libelle,
            bu.nom AS bu_nom, ent.code AS entite_code
       FROM qhse_nonconformities n
       LEFT JOIN qhse_nc_severities sv ON sv.id = n.severity_id
       LEFT JOIN products p ON p.id = n.product_id
       LEFT JOIN qhse_formats f ON f.id = n.format_id
       LEFT JOIN business_units bu ON bu.id = n.business_unit_id
       LEFT JOIN entities ent ON ent.id = n.entity_id
      WHERE n.id = $1`, [id]);
  if (!nc) return null;
  const causes = await all('SELECT * FROM qhse_nc_causes WHERE nc_id = $1 ORDER BY ordre, id', [id]);
  const actions = await all('SELECT * FROM qhse_nc_actions WHERE nc_id = $1 ORDER BY ordre, id', [id]);
  return { ...nc, causes, actions };
}

const STATUTS = ['ouverte', 'analyse', 'action', 'verification', 'cloturee'];

// Met à jour les champs d'en-tête (risque, action immédiate, efficacité, conclusion, statut…).
// Bloqué si déjà clôturée. La clôture passe par closeNC (trace closed_by/at).
async function updateNC(user, id, b) {
  const nc = await one('SELECT statut FROM qhse_nonconformities WHERE id = $1', [id]);
  if (!nc) throw httpError(404, 'Non-conformité introuvable.');
  if (nc.statut === 'cloturee') throw httpError(409, 'Non-conformité clôturée : non modifiable.');
  const statut = b.statut && STATUTS.includes(b.statut) && b.statut !== 'cloturee' ? b.statut : nc.statut;
  await run(
    `UPDATE qhse_nonconformities SET
       date_detection = $1, detecteur = $2, source = $3, severity_id = $4, business_unit_id = $5, entity_id = $6,
       product_id = $7, format_id = $8, numero_lot = $9, description = $10, risque = $11,
       action_immediate = $12, efficacite = $13, conclusion = $14, statut = $15,
       departement = $16, zone = $17, ligne = $18, famille_produit = $19, processus = $20, type_nc = $21,
       criticite = $22, cout = $23, client_concerne = $24, fournisseur_concerne = $25, commentaires = $26
     WHERE id = $27`,
    [b.date_detection || null, b.detecteur || null, b.source || null, b.severity_id || null,
      b.business_unit_id || null, b.entity_id || null, b.product_id || null, b.format_id || null, b.numero_lot || null,
      b.description || null, b.risque || null, b.action_immediate || null, b.efficacite || null,
      b.conclusion || null, statut,
      b.departement || null, b.zone || null, b.ligne || null, b.famille_produit || null, b.processus || null,
      b.type_nc || null, b.criticite || null, money(b.cout),
      b.client_concerne || null, b.fournisseur_concerne || null, b.commentaires || null, id]
  );
  return getNCDetail(id);
}

async function saveCauses(user, id, rows) {
  const nc = await one('SELECT statut FROM qhse_nonconformities WHERE id = $1', [id]);
  if (!nc) throw httpError(404, 'Non-conformité introuvable.');
  if (nc.statut === 'cloturee') throw httpError(409, 'Non-conformité clôturée : non modifiable.');
  await run('DELETE FROM qhse_nc_causes WHERE nc_id = $1', [id]);
  let i = 0;
  for (const c of rows || []) {
    await run('INSERT INTO qhse_nc_causes (nc_id, categorie, description, ordre) VALUES ($1,$2,$3,$4)',
      [id, c.categorie || null, c.description || null, i++]);
  }
  return getNCDetail(id);
}

async function saveActions(user, id, rows) {
  const nc = await one('SELECT statut FROM qhse_nonconformities WHERE id = $1', [id]);
  if (!nc) throw httpError(404, 'Non-conformité introuvable.');
  if (nc.statut === 'cloturee') throw httpError(409, 'Non-conformité clôturée : non modifiable.');
  await run('DELETE FROM qhse_nc_actions WHERE nc_id = $1', [id]);
  let i = 0;
  for (const a of rows || []) {
    await run(
      `INSERT INTO qhse_nc_actions (nc_id, type_action, description, responsable, echeance, statut, date_realisation, ordre)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [id, a.type_action || null, a.description || null, a.responsable || null, a.echeance || null,
        a.statut || 'a_faire', a.date_realisation || null, i++]
    );
  }
  return getNCDetail(id);
}

// Clôture (verrou). Réservée au niveau édition (voir routes).
async function closeNC(user, id) {
  const nc = await one('SELECT statut FROM qhse_nonconformities WHERE id = $1', [id]);
  if (!nc) throw httpError(404, 'Non-conformité introuvable.');
  if (nc.statut === 'cloturee') throw httpError(409, 'Non-conformité déjà clôturée.');
  await run(`UPDATE qhse_nonconformities SET statut = 'cloturee', closed_by = $1, closed_at = now() WHERE id = $2`,
    [user.id, id]);
  return getNCDetail(id);
}

// Suppression en cascade : causes et actions (qhse_nc_causes / qhse_nc_actions) partent via ON
// DELETE CASCADE. Les réclamations client/fournisseur qui référencent cette NC voient simplement
// leur lien (nc_id) remis à NULL (elles ne sont jamais supprimées avec la NC).
async function deleteNC(id) {
  return withTransaction(async (tx) => {
    await tx.run('UPDATE qhse_complaints SET nc_id = NULL WHERE nc_id = $1', [id]);
    await tx.run('UPDATE qhse_supplier_complaints SET nc_id = NULL WHERE nc_id = $1', [id]);
    await tx.run('DELETE FROM qhse_nonconformities WHERE id = $1', [id]);
    return { ok: true };
  });
}

module.exports = { listNC, createNC, getNCDetail, updateNC, saveCauses, saveActions, closeNC, deleteNC };
