// Module QHSE — Lot 3. Libération des lots. Décision Qualité tracée (historique) et appliquée
// transactionnellement sur stock_lots.statut_qualite. Jamais automatique : chaque décision est
// explicite et horodatée. Transverse BU (la Qualité statue sur tous les lots).
const { all, one, run, withTransaction } = require('../../db');

function httpError(status, message) { const e = new Error(message); e.status = status; return e; }

// Décision → valeur écrite dans stock_lots.statut_qualite.
const DECISION_STATUT = {
  libere: 'libere',
  bloque: 'bloque',
  rebut: 'rebut',
  derogation: 'derogation',
};

// Recherche de lots (par produit et/ou texte libre sur le n° de lot ou la désignation).
async function listLots(q, productId) {
  const where = []; const p = [];
  if (productId) { p.push(Number(productId)); where.push(`l.product_id = $${p.length}`); }
  if (q) { p.push(`%${q}%`); where.push(`(l.numero_lot ILIKE $${p.length} OR p.designation ILIKE $${p.length})`); }
  return all(
    `SELECT l.id, l.numero_lot, l.statut_qualite, l.date_fabrication, l.date_peremption,
            p.designation AS product_nom, bu.nom AS bu_nom
       FROM stock_lots l
       JOIN products p ON p.id = l.product_id
       LEFT JOIN business_units bu ON bu.id = p.business_unit_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY l.created_at DESC LIMIT 100`, p);
}

async function getLotDetail(lotId) {
  const lot = await one(
    `SELECT l.*, p.designation AS product_nom, bu.nom AS bu_nom
       FROM stock_lots l
       JOIN products p ON p.id = l.product_id
       LEFT JOIN business_units bu ON bu.id = p.business_unit_id
      WHERE l.id = $1`, [lotId]);
  if (!lot) return null;
  const history = await all(
    `SELECT r.*, n.numero AS nc_numero, u.prenom AS by_prenom, u.nom AS by_nom
       FROM qhse_lot_releases r
       LEFT JOIN qhse_nonconformities n ON n.id = r.nc_id
       LEFT JOIN users u ON u.id = r.created_by
      WHERE r.stock_lot_id = $1 ORDER BY r.created_at DESC`, [lotId]);
  return { ...lot, history };
}

// Décisions récentes (toutes lots confondus). Le lot peut provenir du Stock (stock_lots) ou, pour
// un lot analysé hors stock, être porté directement par la décision (product_id / numero_lot).
async function listReleases() {
  return all(
    `SELECT r.*,
            COALESCE(l.numero_lot, r.numero_lot) AS numero_lot,
            COALESCE(lp.designation, rp.designation) AS product_nom,
            (r.stock_lot_id IS NULL) AS hors_stock,
            n.numero AS nc_numero
       FROM qhse_lot_releases r
       LEFT JOIN stock_lots l ON l.id = r.stock_lot_id
       LEFT JOIN products lp ON lp.id = l.product_id
       LEFT JOIN products rp ON rp.id = r.product_id
       LEFT JOIN qhse_nonconformities n ON n.id = r.nc_id
      ORDER BY r.created_at DESC LIMIT 200`);
}

// Enregistre une décision et met à jour le statut qualité du lot dans la même transaction.
// Lot adossé au Stock (stock_lot_id) OU lot analysé hors stock (product_id + numero_lot).
async function createRelease(user, b) {
  const statut = DECISION_STATUT[b.decision];
  if (!statut) throw httpError(400, 'Décision invalide.');
  if (!b.stock_lot_id && !(b.product_id && b.numero_lot)) {
    throw httpError(400, 'Lot requis (lot de stock, ou produit + n° de lot).');
  }
  return withTransaction(async tx => {
    if (b.stock_lot_id) {
      const lot = await tx.one('SELECT id FROM stock_lots WHERE id = $1', [b.stock_lot_id]);
      if (!lot) throw httpError(404, 'Lot introuvable.');
    }
    const rel = await tx.one(
      `INSERT INTO qhse_lot_releases
         (stock_lot_id, product_id, numero_lot, sample_id, decision, statut_qualite_applique, motif, decideur, date_decision, nc_id, analysis_id, origine, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [b.stock_lot_id || null, b.product_id || null, b.numero_lot || null, b.sample_id || null,
        b.decision, statut, b.motif || null, b.decideur || null, b.date_decision || null,
        b.nc_id || null, b.analysis_id || null, b.origine === 'auto' ? 'auto' : 'manuel', user.id]
    );
    // Le statut qualité n'est appliqué qu'aux lots présents dans le Stock.
    if (b.stock_lot_id) {
      await tx.run('UPDATE stock_lots SET statut_qualite = $1 WHERE id = $2', [statut, b.stock_lot_id]);
    }
    return rel;
  });
}

// Suppression d'un enregistrement de libération (qhse_lot_releases). N'altère pas le statut déjà
// appliqué au lot de stock : supprime seulement la trace de décision.
async function deleteRelease(id) { await run('DELETE FROM qhse_lot_releases WHERE id = $1', [id]); return { ok: true }; }

module.exports = { listLots, getLotDetail, listReleases, createRelease, deleteRelease, DECISION_STATUT };
