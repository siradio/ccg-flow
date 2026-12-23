// Volet B — réceptions (livraisons) des fournisseurs réguliers + fiches de contrôle par lot.
const { all, one, run, withTransaction } = require('../../db');

const REC_COLS = ['business_unit_id', 'supplier_id', 'numero_commande', 'date_commande',
  'date_reception', 'documents_recus', 'etat_reception', 'observations', 'statut'];

const LOT_CHECKS = ['chk_concordance', 'chk_identification', 'chk_integrite', 'chk_proprete', 'chk_documents', 'chk_transport'];
const LOT_COLS = ['article_id', 'numero_lot_fournisseur', 'date_fabrication', 'date_peremption',
  'quantite_commandee', 'quantite_recue', 'unite', ...LOT_CHECKS, 'controle_observation', 'decision', 'decision_note'];

const nn = (v) => (v === '' || v === undefined ? null : v);
const nb = (v) => (v === '' || v === undefined || v === null ? null : (v === true || v === 'true'));
const tri = (v) => (v === '' || v === undefined || v === null ? null : (v === true || v === 'true'));

// Conformité d'un lot = agrégat des 6 contrôles à réception (Oui/Non) ET des points
// « Contrôle et analyse » libres (OK/NOK). Un seul NON/NOK rend le lot non conforme.
function lotConformite(l, analyses = []) {
  const checks = LOT_CHECKS.map((c) => tri(l[c]));
  const ana = (analyses || []).map((a) => (a.resultat === 'ok' ? true : a.resultat === 'nok' ? false : null));
  const all = [...checks, ...ana];
  if (all.some((c) => c === false)) return 'non_conforme';
  if (checks.every((c) => c === true) && ana.every((c) => c === true)) return 'conforme';
  return 'a_verifier';
}

// Normalise la liste des points d'analyse reçue du client (filtre les lignes vides).
function normAnalyses(arr) {
  return (Array.isArray(arr) ? arr : [])
    .map((a, i) => ({
      parametre: String(a.parametre || '').trim(),
      resultat: a.resultat === 'ok' || a.resultat === 'nok' ? a.resultat : null,
      observation: nn(a.observation),
      ordre: i,
    }))
    .filter((a) => a.parametre);
}

const SELECT_REC = `
  SELECT r.*, s.nom AS supplier_nom, b.nom AS bu_nom,
         (SELECT COUNT(*) FROM qhse_mpem_reception_lots l WHERE l.reception_id = r.id)::int AS nb_lots,
         (SELECT CASE
             WHEN COUNT(*) = 0 THEN NULL
             WHEN COUNT(*) FILTER (WHERE l.conformite = 'non_conforme') > 0 THEN 'non_conforme'
             WHEN COUNT(*) FILTER (WHERE l.conformite = 'conforme') = COUNT(*) THEN 'conforme'
             ELSE 'en_attente'
           END
           FROM qhse_mpem_reception_lots l WHERE l.reception_id = r.id) AS conformite
    FROM qhse_mpem_receptions r
    LEFT JOIN suppliers s ON s.id = r.supplier_id
    LEFT JOIN business_units b ON b.id = r.business_unit_id`;

async function list({ statut, business_unit_id } = {}) {
  const where = []; const vals = [];
  if (statut) { vals.push(statut); where.push(`r.statut = $${vals.length}`); }
  if (business_unit_id) { vals.push(Number(business_unit_id)); where.push(`r.business_unit_id = $${vals.length}`); }
  const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  return all(`${SELECT_REC}${clause} ORDER BY r.created_at DESC, r.id DESC`, vals);
}

async function get(id) {
  const rec = await one(`${SELECT_REC} WHERE r.id = $1`, [Number(id)]);
  if (!rec) return null;
  rec.lots = await all(
    `SELECT l.*, a.designation AS article_designation, a.categorie AS article_categorie
       FROM qhse_mpem_reception_lots l
       LEFT JOIN qhse_mpem_articles a ON a.id = l.article_id
      WHERE l.reception_id = $1 ORDER BY l.id`, [Number(id)]);
  if (rec.lots.length) {
    const ids = rec.lots.map((l) => l.id);
    const analyses = await all(
      `SELECT * FROM qhse_mpem_reception_lot_analyses WHERE lot_id = ANY($1::int[]) ORDER BY lot_id, ordre, id`, [ids]);
    const byLot = {};
    for (const a of analyses) (byLot[a.lot_id] = byLot[a.lot_id] || []).push(a);
    rec.lots.forEach((l) => { l.analyses = byLot[l.id] || []; });
  }
  return rec;
}

async function create(body, userId) {
  return withTransaction(async (tx) => {
    const cols = REC_COLS.filter((c) => body[c] !== undefined);
    const vals = cols.map((c) => nn(body[c]));
    const allCols = [...cols, 'created_by']; const allVals = [...vals, userId || null];
    const ph = allVals.map((_, i) => `$${i + 1}`).join(', ');
    const row = await tx.one(`INSERT INTO qhse_mpem_receptions (${allCols.join(', ')}) VALUES (${ph}) RETURNING *`, allVals);
    return tx.one(`UPDATE qhse_mpem_receptions SET numero = 'REC-' || LPAD(id::text, 5, '0') WHERE id = $1 RETURNING *`, [row.id]);
  });
}

async function update(id, body) {
  const existing = await one('SELECT * FROM qhse_mpem_receptions WHERE id = $1', [Number(id)]);
  if (!existing) return null;
  const cols = REC_COLS.filter((c) => body[c] !== undefined);
  if (!cols.length) return existing;
  const sets = cols.map((c, i) => `${c} = $${i + 1}`);
  const vals = cols.map((c) => nn(body[c]));
  sets.push('updated_at = now()');
  return one(`UPDATE qhse_mpem_receptions SET ${sets.join(', ')} WHERE id = $${vals.length + 1} RETURNING *`, [...vals, Number(id)]);
}

async function remove(id) {
  await run('DELETE FROM qhse_mpem_receptions WHERE id = $1', [Number(id)]);
}

// Qualification d'une référence pour un fournisseur = dossier Volet A qualifié (ou sous réserve).
async function qualification(supplierId, articleId) {
  if (!supplierId || !articleId) return { qualifie: false, raison: 'incomplet' };
  const d = await one(
    `SELECT statut FROM qhse_mpem_dossiers
      WHERE supplier_id = $1 AND article_id = $2 AND statut IN ('qualifie','qualifie_reserve')
      ORDER BY updated_at DESC LIMIT 1`, [Number(supplierId), Number(articleId)]);
  return { qualifie: !!d, statut: d && d.statut };
}

async function addLot(receptionId, body) {
  const cols = LOT_COLS.filter((c) => body[c] !== undefined);
  const vals = cols.map((c) => (LOT_CHECKS.includes(c) ? nb(body[c]) : nn(body[c])));
  const allCols = ['reception_id', ...cols, 'conformite', 'statut_lot'];
  const conf = lotConformite(body);
  const allVals = [Number(receptionId), ...vals, conf, 'reception_enregistree'];
  const ph = allVals.map((_, i) => `$${i + 1}`).join(', ');
  return one(`INSERT INTO qhse_mpem_reception_lots (${allCols.join(', ')}) VALUES (${ph}) RETURNING *`, allVals);
}

async function updateLot(lotId, body, userId) {
  return withTransaction(async (tx) => {
    const lot = await tx.one('SELECT * FROM qhse_mpem_reception_lots WHERE id = $1', [Number(lotId)]);
    if (!lot) return null;
    const rec = await tx.one('SELECT supplier_id FROM qhse_mpem_receptions WHERE id = $1', [lot.reception_id]);
    const merged = { ...lot, ...body };

    // Points « Contrôle et analyse » : si fournis, ils remplacent l'ensemble ; sinon on garde l'existant.
    const replaceAnalyses = Array.isArray(body.analyses);
    const analyses = replaceAnalyses
      ? normAnalyses(body.analyses)
      : await tx.all('SELECT * FROM qhse_mpem_reception_lot_analyses WHERE lot_id = $1 ORDER BY ordre, id', [Number(lotId)]);

    const conf = lotConformite(merged, analyses);
    const decision = body.decision !== undefined ? nn(body.decision) : lot.decision;

    // Garde-fou : une libération exige une référence qualifiée pour ce fournisseur et un contrôle conforme.
    if (decision === 'libere') {
      const q = await qualification(rec && rec.supplier_id, merged.article_id);
      if (!q.qualifie) {
        const err = new Error('Référence non qualifiée pour ce fournisseur : qualifiez-la (Volet A) ou utilisez une dérogation.');
        err.status = 409; throw err;
      }
      if (conf !== 'conforme') {
        const err = new Error('Libération impossible : les contrôles ne sont pas tous conformes. Utilisez blocage, rejet ou dérogation.');
        err.status = 409; throw err;
      }
    }

    const statutByDecision = { libere: 'libere', bloque: 'bloque', rejete: 'rejete', derogation: 'derogation' };
    const anyCheck = LOT_CHECKS.some((c) => merged[c] === true || merged[c] === false || merged[c] === 'true' || merged[c] === 'false') || analyses.length > 0;
    const statut_lot = decision ? statutByDecision[decision] : (anyCheck ? 'controle_en_cours' : 'reception_enregistree');

    const cols = LOT_COLS.filter((c) => body[c] !== undefined);
    const sets = cols.map((c, i) => `${c} = $${i + 1}`);
    const vals = cols.map((c) => (LOT_CHECKS.includes(c) ? nb(body[c]) : nn(body[c])));
    sets.push(`conformite = $${vals.length + 1}`); vals.push(conf);
    sets.push(`statut_lot = $${vals.length + 1}`); vals.push(statut_lot);
    if (body.decision !== undefined && body.decision) {
      sets.push(`decision_par = $${vals.length + 1}`); vals.push(userId || null);
      sets.push('decision_at = now()');
    }
    const updated = await tx.one(
      `UPDATE qhse_mpem_reception_lots SET ${sets.join(', ')} WHERE id = $${vals.length + 1} RETURNING *`, [...vals, Number(lotId)]);

    if (replaceAnalyses) {
      await tx.run('DELETE FROM qhse_mpem_reception_lot_analyses WHERE lot_id = $1', [Number(lotId)]);
      for (const a of analyses) {
        await tx.run(
          'INSERT INTO qhse_mpem_reception_lot_analyses (lot_id, ordre, parametre, resultat, observation) VALUES ($1,$2,$3,$4,$5)',
          [Number(lotId), a.ordre, a.parametre, a.resultat, a.observation]);
      }
    }
    updated.analyses = await tx.all('SELECT * FROM qhse_mpem_reception_lot_analyses WHERE lot_id = $1 ORDER BY ordre, id', [Number(lotId)]);
    return updated;
  });
}

async function removeLot(lotId) {
  await run('DELETE FROM qhse_mpem_reception_lots WHERE id = $1', [Number(lotId)]);
}

module.exports = { list, get, create, update, remove, qualification, addLot, updateLot, removeLot, lotConformite };
