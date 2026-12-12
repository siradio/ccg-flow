// Spécifications / plans de contrôle MP-EM : en-tête (qhse_mpem_specs) + lignes de
// paramètres (qhse_mpem_spec_params). L'écran de détail envoie l'en-tête et la liste
// complète des paramètres ; `saveParams` remplace l'ensemble des lignes en transaction.
const { all, one, run, withTransaction } = require('../../db');

const HEADER_COLS = ['article_id', 'version', 'date_effet', 'statut', 'reference_doc', 'note'];
const PARAM_COLS = [
  'nature', 'ordre', 'parametre', 'unite_id', 'methode_id', 'type_resultat',
  'comparateur', 'valeur_cible', 'valeur_min', 'valeur_max', 'tolerance',
  'valeur_texte', 'obligatoire',
];

const nn = (v) => (v === '' || v === undefined ? null : v);

// Liste des spécifications d'un article (en-tête + nombre de paramètres).
async function listByArticle(articleId) {
  return all(
    `SELECT s.*, (SELECT COUNT(*) FROM qhse_mpem_spec_params p WHERE p.spec_id = s.id)::int AS nb_params
       FROM qhse_mpem_specs s
      WHERE s.article_id = $1
      ORDER BY s.date_effet DESC NULLS LAST, s.id DESC`,
    [Number(articleId)]
  );
}

// Détail d'une spécification avec ses paramètres ordonnés.
async function get(id) {
  const spec = await one('SELECT * FROM qhse_mpem_specs WHERE id = $1', [Number(id)]);
  if (!spec) return null;
  spec.params = await all(
    'SELECT * FROM qhse_mpem_spec_params WHERE spec_id = $1 ORDER BY nature, ordre, id',
    [Number(id)]
  );
  return spec;
}

async function create(body) {
  const vals = HEADER_COLS.map((c) => nn(body[c]));
  const ph = HEADER_COLS.map((_, i) => `$${i + 1}`).join(', ');
  return one(
    `INSERT INTO qhse_mpem_specs (${HEADER_COLS.join(', ')}) VALUES (${ph}) RETURNING *`,
    vals
  );
}

async function update(id, body) {
  const existing = await one('SELECT * FROM qhse_mpem_specs WHERE id = $1', [Number(id)]);
  if (!existing) return null;
  const vals = HEADER_COLS.map((c) => (body[c] === undefined ? existing[c] : nn(body[c])));
  const set = HEADER_COLS.map((c, i) => `${c} = $${i + 1}`).join(', ');
  return one(
    `UPDATE qhse_mpem_specs SET ${set} WHERE id = $${HEADER_COLS.length + 1} RETURNING *`,
    [...vals, Number(id)]
  );
}

async function remove(id) {
  await run('DELETE FROM qhse_mpem_specs WHERE id = $1', [Number(id)]); // params en cascade
}

// Remplace l'ensemble des paramètres d'une spécification (en transaction).
async function saveParams(specId, params) {
  const list = Array.isArray(params) ? params : [];
  return withTransaction(async (tx) => {
    await tx.run('DELETE FROM qhse_mpem_spec_params WHERE spec_id = $1', [Number(specId)]);
    let ordre = 0;
    for (const p of list) {
      const row = { ...p, ordre: p.ordre != null ? p.ordre : ordre++ };
      const vals = PARAM_COLS.map((c) => {
        if (c === 'obligatoire') return row[c] === true || row[c] === 'true';
        return nn(row[c]);
      });
      const ph = PARAM_COLS.map((_, i) => `$${i + 2}`).join(', ');
      await tx.run(
        `INSERT INTO qhse_mpem_spec_params (spec_id, ${PARAM_COLS.join(', ')}) VALUES ($1, ${ph})`,
        [Number(specId), ...vals]
      );
    }
    return tx.all(
      'SELECT * FROM qhse_mpem_spec_params WHERE spec_id = $1 ORDER BY nature, ordre, id',
      [Number(specId)]
    );
  });
}

module.exports = { listByArticle, get, create, update, remove, saveParams };
