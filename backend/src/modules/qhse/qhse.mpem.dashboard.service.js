// Tableau de bord MP/EM (cahier §11) : indicateurs sur les dossiers de qualification (Volet A)
// et les réceptions / lots (Volet B). Filtres : période (du/au), entité, Business Unit — alignés
// sur le tableau de bord QHSE (Produit fini).
const { all, one } = require('../../db');

// Construit la clause WHERE commune (BU / entité / période) pour une table donnée.
// `alias` = alias SQL de la table ; `dateCol` = colonne de date à filtrer sur la période.
function buildWhere(alias, dateCol, { bu, ent, from, to }) {
  const conds = [];
  const vals = [];
  if (bu) { vals.push(bu); conds.push(`${alias}.business_unit_id = $${vals.length}`); }
  if (ent) { vals.push(ent); conds.push(`${alias}.business_unit_id IN (SELECT id FROM business_units WHERE entity_id = $${vals.length})`); }
  if (from) { vals.push(from); conds.push(`${alias}.${dateCol}::date >= $${vals.length}`); }
  if (to) { vals.push(to); conds.push(`${alias}.${dateCol}::date <= $${vals.length}`); }
  return { where: conds.length ? 'WHERE ' + conds.join(' AND ') : '', vals };
}

async function stats({ date_from, date_to, entity_id, business_unit_id } = {}) {
  const f = {
    bu: business_unit_id ? Number(business_unit_id) : null,
    ent: entity_id ? Number(entity_id) : null,
    from: date_from || null,
    to: date_to || null,
  };

  // Dossiers de qualification (Volet A) — période sur la date de création du dossier.
  const d = buildWhere('q', 'created_at', f);
  const dossiers = await one(`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE statut NOT IN ('qualifie','qualifie_reserve','refuse','cloture'))::int AS en_cours,
      COUNT(*) FILTER (WHERE statut IN ('qualifie','qualifie_reserve'))::int AS qualifies,
      COUNT(*) FILTER (WHERE statut = 'refuse')::int AS refuses,
      COUNT(*) FILTER (WHERE essai_requis = true AND COALESCE(essai_conclusion,'') <> 'favorable'
                        AND statut NOT IN ('refuse','cloture'))::int AS essais_en_attente
    FROM qhse_mpem_dossiers q ${d.where}`, d.vals);

  const dossiersParStatut = await all(
    `SELECT statut, COUNT(*)::int AS n FROM qhse_mpem_dossiers q ${d.where} GROUP BY statut ORDER BY n DESC`, d.vals);

  // Réceptions / lots (Volet B) — période sur la date de réception.
  const r = buildWhere('r', 'date_reception', f);
  const receptions = await one(`SELECT COUNT(*)::int AS total FROM qhse_mpem_receptions r ${r.where}`, r.vals);

  const lotsBase = `FROM qhse_mpem_reception_lots l JOIN qhse_mpem_receptions r ON r.id = l.reception_id ${r.where}`;
  const lots = await one(`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE l.statut_lot = 'libere')::int AS liberes,
      COUNT(*) FILTER (WHERE l.statut_lot = 'bloque')::int AS bloques,
      COUNT(*) FILTER (WHERE l.statut_lot = 'rejete')::int AS rejetes,
      COUNT(*) FILTER (WHERE l.statut_lot = 'derogation')::int AS derogations,
      COUNT(*) FILTER (WHERE l.conformite = 'conforme')::int AS conformes,
      COUNT(*) FILTER (WHERE l.conformite = 'non_conforme')::int AS non_conformes
    ${lotsBase}`, r.vals);

  const lotsParStatut = await all(
    `SELECT l.statut_lot AS statut, COUNT(*)::int AS n ${lotsBase} GROUP BY l.statut_lot ORDER BY n DESC`, r.vals);

  // Taux de conformité des lots contrôlés (dénominateur = conformes + non conformes). Null = non calculable.
  const denom = (lots.conformes || 0) + (lots.non_conformes || 0);
  const taux_conformite = denom > 0 ? Math.round((lots.conformes / denom) * 1000) / 10 : null;

  return { dossiers, dossiersParStatut, receptions, lots, lotsParStatut, taux_conformite };
}

module.exports = { stats };
