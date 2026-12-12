// Tableau de bord MP/EM (cahier §11) : indicateurs sur les dossiers de qualification (Volet A)
// et les réceptions / lots (Volet B). Filtre optionnel par Business Unit.
const { all, one } = require('../../db');

async function stats({ business_unit_id } = {}) {
  const bu = business_unit_id ? Number(business_unit_id) : null;
  const dWhere = bu ? 'WHERE business_unit_id = $1' : '';
  const dVals = bu ? [bu] : [];

  const dossiers = await one(`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE statut NOT IN ('qualifie','qualifie_reserve','refuse','cloture'))::int AS en_cours,
      COUNT(*) FILTER (WHERE statut IN ('qualifie','qualifie_reserve'))::int AS qualifies,
      COUNT(*) FILTER (WHERE statut = 'refuse')::int AS refuses,
      COUNT(*) FILTER (WHERE essai_requis = true AND COALESCE(essai_conclusion,'') <> 'favorable'
                        AND statut NOT IN ('refuse','cloture'))::int AS essais_en_attente
    FROM qhse_mpem_dossiers ${dWhere}`, dVals);

  const dossiersParStatut = await all(
    `SELECT statut, COUNT(*)::int AS n FROM qhse_mpem_dossiers ${dWhere} GROUP BY statut ORDER BY n DESC`, dVals);

  const rWhere = bu ? 'WHERE r.business_unit_id = $1' : '';
  const receptions = await one(`SELECT COUNT(*)::int AS total FROM qhse_mpem_receptions r ${rWhere}`, dVals);

  const lotsBase = `FROM qhse_mpem_reception_lots l JOIN qhse_mpem_receptions r ON r.id = l.reception_id ${rWhere}`;
  const lots = await one(`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE l.statut_lot = 'libere')::int AS liberes,
      COUNT(*) FILTER (WHERE l.statut_lot = 'bloque')::int AS bloques,
      COUNT(*) FILTER (WHERE l.statut_lot = 'rejete')::int AS rejetes,
      COUNT(*) FILTER (WHERE l.statut_lot = 'derogation')::int AS derogations,
      COUNT(*) FILTER (WHERE l.conformite = 'conforme')::int AS conformes,
      COUNT(*) FILTER (WHERE l.conformite = 'non_conforme')::int AS non_conformes
    ${lotsBase}`, dVals);

  const lotsParStatut = await all(
    `SELECT l.statut_lot AS statut, COUNT(*)::int AS n ${lotsBase} GROUP BY l.statut_lot ORDER BY n DESC`, dVals);

  // Taux de conformité des lots contrôlés (dénominateur = conformes + non conformes). Null = non calculable.
  const denom = (lots.conformes || 0) + (lots.non_conformes || 0);
  const taux_conformite = denom > 0 ? Math.round((lots.conformes / denom) * 1000) / 10 : null;

  return { dossiers, dossiersParStatut, receptions, lots, lotsParStatut, taux_conformite };
}

module.exports = { stats };
