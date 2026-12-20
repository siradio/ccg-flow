// =============================================================================
// Réconciliation des libellés de référence (seed « comme dans Excel ») avec le
// RÉFÉRENTIEL PRODUIT de la BU. Pour chaque ligne de référence d'une section
// répétable, on cherche le produit correspondant :
//   - 'lie'      : correspondance exacte (normalisée) → on adopte le libellé + code du référentiel.
//   - 'approx'   : correspondance forte mais nom différent (ex. « 125 g × 4 » ↔ « 125g*4 ») →
//                  lié au produit, mais à confirmer (on garde le libellé Excel d'origine).
//   - 'manquant' : aucun produit → on conserve le libellé Excel et on signale « à créer au référentiel »
//                  (avec la meilleure suggestion si elle existe).
// Le lien se fait par data.product_id ; data.ref_* porte le statut pour l'affichage.
// =============================================================================
const { all } = require('../../db');

const norm = (s) => (s || '').toString().toLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/×/g, 'x').replace(/[^a-z0-9]+/g, '');
// Nombres significatifs (tailles/formats) ; « 2,5 » → 2.5, « 125 g × 4 » → [125,4].
const nums = (s) => {
  const t = (s || '').toString().replace(/(\d)[.,](\d)/g, '$1.$2');
  return (t.match(/\d+(?:\.\d+)?/g) || []).map(Number);
};
const bigrams = (s) => { const g = new Set(); for (let i = 0; i < s.length - 1; i++) g.add(s.slice(i, i + 2)); return g; };
const sim = (a, b) => {
  const A = bigrams(a), B = bigrams(b); if (!A.size || !B.size) return 0;
  let inter = 0; for (const k of A) if (B.has(k)) inter++;
  return inter / (A.size + B.size - inter);
};

// Colonne portant le libellé produit par section répétable.
const LABEL_COL = { production: 'reference', stocks: 'article', ventes_produit: 'produit', stocks_rotation_ca: 'produit' };
// Sections où l'on ne considère que les produits finis (évite d'apparier un emballage/une MP).
const PF_ONLY = new Set(['production', 'ventes_produit', 'stocks_rotation_ca']);

async function loadBuProducts(buId) {
  const rows = await all(
    `SELECT id, code, designation, type_article FROM products WHERE business_unit_id = $1 AND actif = true`, [buId]);
  return rows.map((p) => ({ ...p, _n: norm(p.designation), _nums: nums(p.designation) }));
}

// Charge les alias mémorisés d'une BU : Map(label_norm -> product_id). Consultés en priorité
// par annotateSectionRows (un choix « gardé » gagne sur l'appariement flou).
async function loadAliases(buId) {
  const rows = await all(
    `SELECT label_norm, product_id FROM weekly_report_ref_aliases WHERE business_unit_id = $1`, [buId]);
  return new Map(rows.map((r) => [r.label_norm, r.product_id]));
}

// Apparie un libellé à la meilleure fiche produit parmi `candidates` (déjà filtrées/pré-normalisées).
function matchLabel(label, candidates) {
  const n = norm(label); const en = nums(label);
  const exact = candidates.find((c) => c._n === n);
  if (exact) return { status: 'lie', product: exact, score: 100 };
  let best = null, bs = 0;
  for (const c of candidates) { const s = sim(n, c._n); if (s > bs) { bs = s; best = c; } }
  if (best && bs >= 0.6) {
    // Garde-fou : tous les nombres du référentiel doivent figurer dans le libellé Excel
    // (le référentiel omet souvent le « pack × », ex. « 2 × 5 L » ↔ « 5L »), ce qui évite
    // d'apparier deux formats différents (170 g ↔ 350 g, 20 kg ↔ 2,5 kg).
    const subset = best._nums.every((x) => en.some((y) => Math.abs(y - x) < 1e-9));
    if (subset) return { status: 'approx', product: best, score: Math.round(bs * 100) };
  }
  return { status: 'manquant', product: null, suggestion: best && bs >= 0.4 ? best : null, score: Math.round(bs * 100) };
}

// Annote (en place) les lignes de référence d'une section avec le lien au référentiel.
// `products` = sortie de loadBuProducts(buId) ; `aliases` = Map(label_norm -> product_id) optionnelle
// (choix mémorisés, prioritaires sur l'appariement flou). Retourne un récap par statut.
function annotateSectionRows(sectionKey, rows, products, aliases = null) {
  const labelCol = LABEL_COL[sectionKey];
  const tally = { lie: 0, approx: 0, manquant: 0 };
  if (!labelCol || !Array.isArray(rows)) return tally;
  const cands = PF_ONLY.has(sectionKey) ? products.filter((p) => p.type_article === 'produit_fini') : products;
  const pool = cands.length ? cands : products; // repli si la BU n'a aucun produit fini
  const byId = new Map(products.map((p) => [p.id, p])); // alias résolu sur TOUS les produits de la BU
  for (const row of rows) {
    const label = row[labelCol];
    if (!label) continue;
    row.ref_excel = label;                         // libellé Excel d'origine (traçabilité/affichage)
    // 1) Alias mémorisé : un choix « gardé » l'emporte sur l'appariement automatique.
    const aliasPid = aliases ? aliases.get(norm(label)) : undefined;
    const aliasProd = aliasPid != null ? byId.get(aliasPid) : undefined;
    if (aliasProd) {
      row.product_id = aliasProd.id;
      row.ref_code = aliasProd.code;
      row.ref_status = 'lie';
      row.ref_alias = true;                        // lien issu d'un choix mémorisé
      row[labelCol] = aliasProd.designation;       // adopte le nom du référentiel
      tally.lie++;
      continue;
    }
    const m = matchLabel(label, pool);
    if (m.status === 'lie' || m.status === 'approx') {
      row.product_id = m.product.id;
      row.ref_code = m.product.code;
      row.ref_status = m.status;
      if (m.status === 'lie') row[labelCol] = m.product.designation; // adopte le nom du référentiel
      else { row.ref_ref = m.product.designation; row.ref_score = m.score; } // approx : propose le nom, à confirmer
      tally[m.status]++;
    } else {
      row.ref_status = 'manquant';
      row.ref_todo = true;                          // → « à créer au référentiel »
      if (m.suggestion) { row.ref_suggestion = m.suggestion.designation; row.ref_suggestion_code = m.suggestion.code; row.ref_score = m.score; }
      tally.manquant++;
    }
  }
  return tally;
}

module.exports = { loadBuProducts, loadAliases, annotateSectionRows, matchLabel, LABEL_COL, norm };
