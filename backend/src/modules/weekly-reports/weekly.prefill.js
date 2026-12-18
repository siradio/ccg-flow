// =============================================================================
// Pré-remplissage du rapport hebdomadaire depuis les données existantes de l'app.
// Sources fortes (lien BU direct) : Production (production_entries × products) et
// Stock (stock_ledger / stock_ledger_lines / sens du type de mouvement).
//
// Le pré-remplissage alimente les SECTIONS RÉPÉTABLES (lignes par produit/article) :
//   - gabarit production : section 'production' (quantités produites) + 'stocks'
//   - gabarit negoce     : section 'ventes_produit' + 'stocks_rotation_ca'
// Idempotent : les lignes auto sont repérées par data.product_id et mises à jour au
// lieu d'être dupliquées. Les colonnes NON issues d'une source (capacité/jour, objectif,
// stock mini, non conformes, commentaire…) sont préservées.
//
// Non pré-rempli (sources sans lien BU fiable) : carburant (vehicles.entity_id, pas de BU ;
// pas de groupes électrogènes) et CA/ventes en valeur (module Commerce) — restent manuels.
// =============================================================================
const { all } = require('../../db');

const CATEGORIE_LABEL = {
  matiere_premiere: 'Matière première',
  consommable: 'Consommable',
  materiel_informatique: 'Matériel informatique',
  piece_detachee: 'Pièce de rechange',
  produit_fini: 'Produit fini',
  emballage: 'Emballage',
  autre: 'Autre',
};

// Quantités produites par produit (produit fini) de la BU, VENTILÉES PAR JOUR de la semaine
// (indice 0 = lundi … 6 = dimanche), pour alimenter les colonnes journalières → Total = somme.
async function productionRows(buId, from, to) {
  const rows = await all(
    `SELECT p.id AS product_id, p.designation AS reference, p.unite,
            (pe.date_production - $2::date) AS jidx, SUM(pe.quantite) AS q
       FROM production_entries pe
       JOIN products p ON p.id = pe.product_id
      WHERE p.business_unit_id = $1 AND pe.date_production BETWEEN $2 AND $3
      GROUP BY p.id, p.designation, p.unite, jidx
      ORDER BY p.designation`,
    [buId, from, to]);
  // Regroupe par produit : { product_id, reference, unite, total_j0..total_j6 }
  const byProduct = new Map();
  for (const r of rows) {
    const idx = Number(r.jidx);
    if (idx < 0 || idx > 6) continue;
    let o = byProduct.get(r.product_id);
    if (!o) { o = { product_id: r.product_id, reference: r.reference, unite: r.unite }; byProduct.set(r.product_id, o); }
    o[`total_j${idx}`] = (o[`total_j${idx}`] || 0) + Number(r.q);
  }
  // Ne garde que les produits ayant au moins un jour produit.
  return [...byProduct.values()].filter((o) => Object.keys(o).some((k) => k.startsWith('total_j')));
}

// Mouvements de stock par produit de la BU : stock début (cumul avant lundi), entrées et
// sorties de la semaine. Un produit est inclus s'il a de l'activité la semaine ou un stock
// d'ouverture non nul.
async function stockRows(buId, from, to) {
  const rows = await all(
    `WITH mv AS (
        SELECT sll.product_id, smt.sens, sl.date_mouvement, sll.quantite
          FROM stock_ledger sl
          JOIN stock_ledger_lines sll ON sll.movement_id = sl.id
          JOIN stock_movement_types smt ON smt.id = sl.type_id
         WHERE sl.business_unit_id = $1 AND sl.statut = 'valide'
     )
     SELECT p.id AS product_id, p.designation AS article, p.unite, p.categorie,
            COALESCE(SUM(mv.quantite) FILTER (WHERE mv.sens = 'entree' AND mv.date_mouvement < $2), 0)
          - COALESCE(SUM(mv.quantite) FILTER (WHERE mv.sens = 'sortie' AND mv.date_mouvement < $2), 0) AS debut,
            COALESCE(SUM(mv.quantite) FILTER (WHERE mv.sens = 'entree' AND mv.date_mouvement BETWEEN $2 AND $3), 0) AS entrees,
            COALESCE(SUM(mv.quantite) FILTER (WHERE mv.sens = 'sortie' AND mv.date_mouvement BETWEEN $2 AND $3), 0) AS sorties
       FROM mv JOIN products p ON p.id = mv.product_id
      GROUP BY p.id, p.designation, p.unite, p.categorie
      ORDER BY p.designation`,
    [buId, from, to]);
  return rows
    .map((r) => ({ ...r, categorie: CATEGORIE_LABEL[r.categorie] || r.categorie }))
    .filter((r) => Number(r.entrees) || Number(r.sorties) || Number(r.debut));
}

// Renvoie, par section répétable concernée, la liste des lignes {product_id, cols...} à poser.
// Les clés de colonnes correspondent exactement à celles du gabarit.
async function buildPrefill(gabarit, buId, from, to) {
  const out = {}; // section_key -> [{ product_id, ...cols }]
  if (gabarit === 'production') {
    out.production = await productionRows(buId, from, to); // déjà { product_id, reference, unite, total_jN }
    const st = await stockRows(buId, from, to);
    out.stocks = st.map((r) => ({ product_id: r.product_id, article: r.article, categorie: r.categorie, unite: r.unite, debut: Number(r.debut), entrees: Number(r.entrees), sorties: Number(r.sorties) }));
  } else if (gabarit === 'negoce') {
    const st = await stockRows(buId, from, to);
    out.ventes_produit = st
      .filter((r) => Number(r.sorties))
      .map((r) => ({ product_id: r.product_id, produit: r.article, unite: r.unite, total: Number(r.sorties) }));
    out.stocks_rotation_ca = st.map((r) => ({ product_id: r.product_id, produit: r.article, debut: Number(r.debut), arrivages: Number(r.entrees), ventes: Number(r.sorties) }));
  }
  // gabarit 'immobilier' : pas de source auto pour l'occupation (baux) — reste manuel.
  return out;
}

module.exports = { buildPrefill };
