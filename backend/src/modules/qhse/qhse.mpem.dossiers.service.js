// Volet A — dossiers de qualification des nouveaux fournisseurs / références.
const { all, one, withTransaction } = require('../../db');

const EDITABLE = [
  'business_unit_id', 'supplier_id', 'fabricant_reel', 'pays_origine', 'categorie',
  'article_id', 'designation', 'code_article', 'motif', 'date_demande', 'observations',
  'criticite_id', 'date_reception', 'recu_par', 'quantite_recue', 'unite_echantillon',
  'numero_lot_echantillon', 'etat_echantillon', 'code_echantillon',
  'essai_requis', 'essai_statut', 'essai_conclusion', 'essai_note',
  'decision_finale', 'decision_note', 'statut',
];

const nn = (v) => (v === '' || v === undefined ? null : v);

const SELECT_LIST = `
  SELECT d.*, s.nom AS supplier_nom, b.nom AS bu_nom,
         a.designation AS article_designation, c.libelle AS criticite_libelle
    FROM qhse_mpem_dossiers d
    LEFT JOIN suppliers s ON s.id = d.supplier_id
    LEFT JOIN business_units b ON b.id = d.business_unit_id
    LEFT JOIN qhse_mpem_articles a ON a.id = d.article_id
    LEFT JOIN qhse_mpem_criticite c ON c.id = d.criticite_id`;

async function list({ statut, business_unit_id } = {}) {
  const where = [];
  const vals = [];
  if (statut) { vals.push(statut); where.push(`d.statut = $${vals.length}`); }
  if (business_unit_id) { vals.push(Number(business_unit_id)); where.push(`d.business_unit_id = $${vals.length}`); }
  const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  return all(`${SELECT_LIST}${clause} ORDER BY d.created_at DESC, d.id DESC`, vals);
}

async function get(id) {
  return one(`${SELECT_LIST} WHERE d.id = $1`, [Number(id)]);
}

async function create(body, userId) {
  return withTransaction(async (tx) => {
    const cols = EDITABLE.filter((c) => body[c] !== undefined);
    const vals = cols.map((c) => nn(body[c]));
    const allCols = [...cols, 'created_by'];
    const allVals = [...vals, userId || null];
    const ph = allVals.map((_, i) => `$${i + 1}`).join(', ');
    const row = await tx.one(
      `INSERT INTO qhse_mpem_dossiers (${allCols.join(', ')}) VALUES (${ph}) RETURNING *`,
      allVals
    );
    const upd = await tx.one(
      `UPDATE qhse_mpem_dossiers SET numero = 'QF-' || LPAD(id::text, 5, '0') WHERE id = $1 RETURNING *`,
      [row.id]
    );
    return upd;
  });
}

async function update(id, body, userId) {
  const existing = await one('SELECT * FROM qhse_mpem_dossiers WHERE id = $1', [Number(id)]);
  if (!existing) return null;
  const cols = EDITABLE.filter((c) => body[c] !== undefined);
  const sets = cols.map((c, i) => `${c} = $${i + 1}`);
  const vals = cols.map((c) => nn(body[c]));
  // Horodatage de la décision si une décision finale est posée/modifiée.
  if (body.decision_finale !== undefined && body.decision_finale) {
    sets.push(`decision_par = $${vals.length + 1}`); vals.push(userId || null);
    sets.push('decision_at = now()');
  }
  sets.push('updated_at = now()');
  const row = await one(
    `UPDATE qhse_mpem_dossiers SET ${sets.join(', ')} WHERE id = $${vals.length + 1} RETURNING *`,
    [...vals, Number(id)]
  );
  return row;
}

async function remove(id) {
  await one('DELETE FROM qhse_mpem_dossiers WHERE id = $1 RETURNING id', [Number(id)]);
}

module.exports = { list, get, create, update, remove };
