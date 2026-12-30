// Module QHSE — Tableau de bord. Agrège l'existant (analyses, contrôles production & expéditions,
// non-conformités / CAPA, libération des lots, réclamations, audits, métrologie, SST, GED, actions)
// + volet HYGIÈNE (inspections). Lecture seule, simples comptages sur des données déjà saisies.
//
// Filtres (optionnels) : période (du/au sur created_at), entité et business unit.
//  • Les métriques de FLUX (volumes créés sur la période, répartitions, tendance) respectent la
//    période ; les métriques d'ÉTAT (ouvertes, en retard, à vérifier…) ignorent la période mais
//    respectent entité + BU. Entité et BU s'appliquent partout où les colonnes existent.
const { all, one } = require('../../db');
const mpemDashboard = require('./qhse.mpem.dashboard.service');

// Construit le fragment WHERE + params pour une requête mono-table (alias optionnel).
//  opts.date   = true → ajoute la période (created_at).
//  opts.hasBu  = false → table sans colonne business_unit_id (ex. qhse_analyses) : on n'applique
//                        pas le filtre BU dessus (l'entité et la période s'appliquent quand même).
function cond(filters, alias, opts = {}) {
  const { date = false, hasBu = true, hasEntity = true } = opts;
  const a = alias ? alias + '.' : '';
  const parts = [];
  const params = [];
  if (hasEntity && filters.entityId != null) { params.push(filters.entityId); parts.push(`${a}entity_id = $${params.length}`); }
  if (hasBu && filters.businessUnitId != null) { params.push(filters.businessUnitId); parts.push(`${a}business_unit_id = $${params.length}`); }
  if (date && filters.from) { params.push(filters.from); parts.push(`${a}created_at >= $${params.length}`); }
  if (date && filters.to) { params.push(filters.to); parts.push(`${a}created_at < ($${params.length}::date + 1)`); }
  return { where: parts.join(' AND '), params };
}

// Variante pour la tendance (plusieurs sous-requêtes dans UNE requête) : entité + BU uniquement,
// avec des placeholders réutilisés ($1/$2) partagés par toutes les sous-requêtes.
function teamScope(filters) {
  const params = [];
  let eIdx = 0, bIdx = 0;
  if (filters.entityId != null) { params.push(filters.entityId); eIdx = params.length; }
  if (filters.businessUnitId != null) { params.push(filters.businessUnitId); bIdx = params.length; }
  const frag = (alias, opts = {}) => {
    const { hasBu = true } = opts;
    const a = alias ? alias + '.' : '';
    let s = '';
    if (eIdx) s += ` AND ${a}entity_id = $${eIdx}`;
    if (hasBu && bIdx) s += ` AND ${a}business_unit_id = $${bIdx}`;
    return s;
  };
  return { params, frag };
}

// Combine une condition statique (ex. "statut <> 'cloturee'") avec le filtre entité/BU/période.
function whereOf(staticCond, c) {
  const parts = [staticCond, c.where].filter(Boolean);
  return parts.length ? 'WHERE ' + parts.join(' AND ') : '';
}

// Répartition {valeur: compte} d'une colonne (NULL ignorés), avec filtre.
async function countBy(table, column, c) {
  const conds = [`${column} IS NOT NULL`];
  if (c && c.where) conds.push(c.where);
  const rows = await all(
    `SELECT ${column} AS k, COUNT(*)::int AS n FROM ${table} WHERE ${conds.join(' AND ')} GROUP BY ${column}`,
    (c && c.params) || []);
  const out = {};
  for (const r of rows) out[r.k] = r.n;
  return out;
}

async function getDashboard(filters = {}) {
  const scalar = async (sql, params) => (await one(sql, params)).n;

  // ── Analyses / contrôles (FLUX : période appliquée) ──────────────────────────────────────────
  // qhse_analyses n'a pas de business_unit_id → filtre BU non applicable (entité + période OK).
  const fAna = cond(filters, '', { date: true, hasBu: false });
  // Nombre de LOTS analysés (distinct numero_lot) plutôt que le nombre total d'analyses : un lot
  // peut faire l'objet de plusieurs analyses. qhse_analyses n'a pas de business_unit_id, mais
  // l'ÉCHANTILLON porte l'entité ET la BU : on filtre donc entité/BU sur l'échantillon (s), et la
  // période sur la date d'analyse (a) — ainsi la carte réagit bien aux filtres Entité et BU.
  const lotsParts = [];
  const lotsParams = [];
  if (filters.entityId != null) { lotsParams.push(filters.entityId); lotsParts.push(`s.entity_id = $${lotsParams.length}`); }
  if (filters.businessUnitId != null) { lotsParams.push(filters.businessUnitId); lotsParts.push(`s.business_unit_id = $${lotsParams.length}`); }
  if (filters.from) { lotsParams.push(filters.from); lotsParts.push(`a.created_at >= $${lotsParams.length}`); }
  if (filters.to) { lotsParams.push(filters.to); lotsParts.push(`a.created_at < ($${lotsParams.length}::date + 1)`); }
  const lotsWhere = lotsParts.length ? 'WHERE ' + lotsParts.join(' AND ') : '';
  const analyses = {
    total: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_analyses ${fAna.where ? 'WHERE ' + fAna.where : ''}`, fAna.params),
    // Un LOT physique est identifié par (produit + numéro de lot + date) — règle métier : deux lots
    // qui partagent un même numéro mais diffèrent par le produit OU la date sont bien distincts
    // (sinon le compteur « sature » dès qu'un numéro de lot est réutilisé). La date du lot = celle
    // figurant sur le document (dp, à défaut de), avec repli sur la date d'analyse pour ne jamais
    // regrouper à tort faute de date. Un échantillon sans numéro de lot reste compté à l'unité.
    lots: await scalar(
      `SELECT COUNT(DISTINCT (
           COALESCE(s.product_id::text, '?') || '|' ||
           COALESCE(NULLIF(s.numero_lot, ''), 'ech:' || s.id::text) || '|' ||
           COALESCE(s.dp::text, s.de::text, a.date_analyse::text, a.created_at::date::text)
         ))::int AS n
         FROM qhse_analyses a JOIN qhse_samples s ON s.id = a.sample_id ${lotsWhere}`, lotsParams),
    parStatut: await countBy('qhse_analyses', 'statut', fAna),
    parConformite: await countBy('qhse_analyses', 'conformite', fAna),
  };
  const fProd = cond(filters, '', { date: true });
  const prodWhere = fProd.where ? 'WHERE ' + fProd.where : '';
  // Agrégation PAR LOT (produit + n° de lot, comme la liste « Contrôles de production ») : la tuile
  // du tableau de bord compte des LOTS contrôlés (pas des saisies/paramètres) et le taux se calcule
  // sur les lots. Un lot est (non) conforme selon la PIRE conformité de ses saisies
  // (non_conforme > en_attente > conforme > sans_spec). Les saisies sans n° de lot d'un même produit
  // sont regroupées (bucket « sans lot »), comme dans la liste.
  const prodLots = await one(
    `WITH lot_conf AS (
       SELECT MAX(CASE conformite WHEN 'non_conforme' THEN 3 WHEN 'en_attente' THEN 2
                                  WHEN 'conforme' THEN 1 WHEN 'sans_spec' THEN 0 ELSE -1 END) AS rnk
         FROM qhse_production_controls
         ${prodWhere}
        GROUP BY product_id, COALESCE(NULLIF(btrim(numero_lot), ''), '__nolot__')
     )
     SELECT COUNT(*)::int AS lots,
            COUNT(*) FILTER (WHERE rnk = 1)::int AS conformes,
            COUNT(*) FILTER (WHERE rnk = 3)::int AS non_conformes
       FROM lot_conf`, fProd.params);
  const production = {
    total: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_production_controls ${prodWhere}`, fProd.params),
    lots: prodLots.lots,
    parConformite: await countBy('qhse_production_controls', 'conformite', fProd),
    parConformiteLots: { conforme: prodLots.conformes, non_conforme: prodLots.non_conformes },
  };
  const fExp = cond(filters, '', { date: true });
  const expeditions = {
    total: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_shipment_controls ${fExp.where ? 'WHERE ' + fExp.where : ''}`, fExp.params),
    parConformite: await countBy('qhse_shipment_controls', 'conformite', fExp),
  };

  // ── Non-conformités (total = flux ; ouvertes/gravité = état) ──────────────────────────────────
  const fNcFlux = cond(filters, '', { date: true });
  const fNcEtat = cond(filters, '', { date: false });
  const nc = {
    total: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_nonconformities ${fNcFlux.where ? 'WHERE ' + fNcFlux.where : ''}`, fNcFlux.params),
    ouvertes: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_nonconformities ${whereOf(`statut <> 'cloturee'`, fNcEtat)}`, fNcEtat.params),
    parStatut: await countBy('qhse_nonconformities', 'statut', fNcFlux),
    parGravite: await all(
      `SELECT COALESCE(sv.libelle, '—') AS k, COUNT(*)::int AS n
         FROM qhse_nonconformities n LEFT JOIN qhse_nc_severities sv ON sv.id = n.severity_id
        ${whereOf(`n.statut <> 'cloturee'`, cond(filters, 'n', { date: false }))} GROUP BY sv.libelle`,
      cond(filters, 'n', { date: false }).params),
  };
  // Actions CAPA en retard (état) — filtre porté par la NC parente.
  const fCapa = cond(filters, 'n', { date: false });
  const capaRetard = await all(
    `SELECT a.id, a.description, a.responsable, a.echeance, n.id AS nc_id, n.numero AS nc_numero
       FROM qhse_nc_actions a JOIN qhse_nonconformities n ON n.id = a.nc_id
      WHERE a.statut <> 'faite' AND a.echeance IS NOT NULL AND a.echeance < CURRENT_DATE${fCapa.where ? ' AND ' + fCapa.where : ''}
      ORDER BY a.echeance LIMIT 50`, fCapa.params);
  const fNcList = cond(filters, 'nn', { date: false });
  const ncOuvertes = await all(
    `SELECT n.id, n.numero, n.date_detection, n.statut, n.product_nom, sv.libelle AS severity_libelle
       FROM (SELECT nn.*, p.designation AS product_nom FROM qhse_nonconformities nn
               LEFT JOIN products p ON p.id = nn.product_id
              WHERE nn.statut <> 'cloturee'${fNcList.where ? ' AND ' + fNcList.where : ''}) n
       LEFT JOIN qhse_nc_severities sv ON sv.id = n.severity_id
      ORDER BY n.created_at DESC LIMIT 20`, fNcList.params);

  // Lots sous statut qualité : état instantané du stock. stock_lots ne porte ni entité ni BU ; on les
  // rattache via le produit (product_entities pour l'entité, products.business_unit_id pour la BU),
  // afin que la carte réponde aux filtres Entité et BU comme le reste du tableau de bord.
  const lotsStatutParts = ['l.statut_qualite IS NOT NULL'];
  const lotsStatutParams = [];
  let lotsStatutJoin = '';
  if (filters.entityId != null) {
    lotsStatutParams.push(filters.entityId);
    lotsStatutJoin += ' JOIN product_entities pe ON pe.product_id = l.product_id';
    lotsStatutParts.push(`pe.entity_id = $${lotsStatutParams.length}`);
  }
  if (filters.businessUnitId != null) {
    lotsStatutParams.push(filters.businessUnitId);
    lotsStatutJoin += ' JOIN products p ON p.id = l.product_id';
    lotsStatutParts.push(`p.business_unit_id = $${lotsStatutParams.length}`);
  }
  const lots = {};
  for (const r of await all(
    `SELECT l.statut_qualite AS k, COUNT(*)::int AS n FROM stock_lots l${lotsStatutJoin}
      WHERE ${lotsStatutParts.join(' AND ')} GROUP BY l.statut_qualite`, lotsStatutParams)) {
    lots[r.k] = r.n;
  }

  // Taux de libération des lots : agrège DEUX populations de lots statués.
  //  • Produit fini (PF) : les DÉCISIONS de libération (qhse_lot_releases) — même population que
  //    l'écran « Libération des lots », lots de stock ET lots analysés HORS STOCK
  //    (product_id + numero_lot) ; on prend la DERNIÈRE décision par lot.
  //  • Matières premières / emballages (MP/EM) : les lots de réception (qhse_mpem_reception_lots)
  //    dont le statut est décidé (libere | bloque | rejete | derogation).
  // Transverse : ces tables ne portent pas d'entité/BU exploitable ici (comme le module Libération
  // et les cartes TF/TG), donc non filtré par entité/BU/période. Chaque sous-calcul best-effort.
  let liberation = { total: 0, liberes: 0, pf: { total: 0, liberes: 0 }, mpem: { total: 0, liberes: 0 } };
  try {
    const pf = await one(
      `WITH keyed AS (
         SELECT decision, created_at, id,
                COALESCE('s' || stock_lot_id::text,
                         'p' || COALESCE(product_id::text, '?') || '|' || COALESCE(numero_lot, '')) AS lot_key
           FROM qhse_lot_releases
       ), latest AS (
         SELECT DISTINCT ON (lot_key) decision FROM keyed ORDER BY lot_key, created_at DESC, id DESC
       )
       SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE decision = 'libere')::int AS liberes
         FROM latest`);
    let mpem = { total: 0, liberes: 0 };
    try {
      mpem = await one(
        `SELECT COUNT(*) FILTER (WHERE statut_lot IN ('libere','bloque','rejete','derogation'))::int AS total,
                COUNT(*) FILTER (WHERE statut_lot = 'libere')::int AS liberes
           FROM qhse_mpem_reception_lots`);
    } catch (e) { console.error('[qhse.dashboard] lots MP/EM indisponibles:', e.message); }
    liberation = {
      total: (pf.total || 0) + (mpem.total || 0),
      liberes: (pf.liberes || 0) + (mpem.liberes || 0),
      pf: { total: pf.total || 0, liberes: pf.liberes || 0 },
      mpem: { total: mpem.total || 0, liberes: mpem.liberes || 0 },
    };
  } catch (e) { console.error('[qhse.dashboard] taux de libération indisponible:', e.message); }

  // ── Volet HYGIÈNE (inspections) — indicateurs complets ───────────────────────────────────────
  const fHyFlux = cond(filters, '', { date: true });
  const fHyFluxI = cond(filters, 'i', { date: true });
  const fHyEtat = cond(filters, '', { date: false });
  const fHyEtatI = cond(filters, 'i', { date: false });
  const hygiene = {
    total: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_inspections ${fHyFlux.where ? 'WHERE ' + fHyFlux.where : ''}`, fHyFlux.params),
    parConformite: await countBy('qhse_inspections', 'conformite', fHyFlux),
    parStatut: await countBy('qhse_inspections', 'statut', fHyFlux),
    brouillons: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_inspections ${whereOf(`statut = 'brouillon'`, fHyEtat)}`, fHyEtat.params),
    // Conformité par type d'inspection (sur la période).
    parType: await all(
      `SELECT COALESCE(it.libelle, '—') AS type, COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE i.conformite = 'conforme')::int AS conformes,
              COUNT(*) FILTER (WHERE i.conformite = 'non_conforme')::int AS non_conformes
         FROM qhse_inspections i LEFT JOIN qhse_inspection_types it ON it.id = i.inspection_type_id
        ${fHyFluxI.where ? 'WHERE ' + fHyFluxI.where : ''}
        GROUP BY it.libelle ORDER BY total DESC`, fHyFluxI.params),
    // Conformité par zone (sur la période).
    parZone: await all(
      `SELECT COALESCE(NULLIF(i.zone, ''), '—') AS zone, COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE i.conformite = 'conforme')::int AS conformes,
              COUNT(*) FILTER (WHERE i.conformite = 'non_conforme')::int AS non_conformes
         FROM qhse_inspections i ${fHyFluxI.where ? 'WHERE ' + fHyFluxI.where : ''}
        GROUP BY NULLIF(i.zone, '') ORDER BY total DESC LIMIT 12`, fHyFluxI.params),
    // Dernières inspections non conformes (état).
    nonConformes: await all(
      `SELECT i.id, i.date_inspection::text AS date_inspection, i.zone, it.libelle AS type_libelle, bu.nom AS bu_nom, e.code AS entite
         FROM qhse_inspections i
         LEFT JOIN qhse_inspection_types it ON it.id = i.inspection_type_id
         LEFT JOIN business_units bu ON bu.id = i.business_unit_id
         LEFT JOIN entities e ON e.id = i.entity_id
        ${whereOf(`i.conformite = 'non_conforme'`, fHyEtatI)}
        ORDER BY i.date_inspection DESC NULLS LAST, i.id DESC LIMIT 20`, fHyEtatI.params),
  };

  // ── Autres modules (réclamations, audits, métrologie, SST, GED, actions) ─────────────────────
  const fFlux = cond(filters, '', { date: true });
  const fEtat = cond(filters, '', { date: false });
  const complaints = {
    total: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_complaints ${fFlux.where ? 'WHERE ' + fFlux.where : ''}`, fFlux.params),
    ouvertes: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_complaints ${whereOf(`statut <> 'cloturee'`, fEtat)}`, fEtat.params),
  };
  const audits = {
    total: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_audits ${fFlux.where ? 'WHERE ' + fFlux.where : ''}`, fFlux.params),
    planifies: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_audits ${whereOf(`statut = 'planifie'`, fEtat)}`, fEtat.params),
  };
  const metrologie = {
    total: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_equipment ${whereOf(`statut = 'en_service'`, fEtat)}`, fEtat.params),
    aVerifier: await scalar(
      `SELECT COUNT(*)::int AS n FROM qhse_equipment ${whereOf(`statut = 'en_service' AND prochaine_verif IS NOT NULL AND prochaine_verif < CURRENT_DATE`, fEtat)}`, fEtat.params),
  };
  const sstRisks = {
    total: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_sst_risks ${fFlux.where ? 'WHERE ' + fFlux.where : ''}`, fFlux.params),
    eleveCritique: await scalar(
      `SELECT COUNT(*)::int AS n FROM qhse_sst_risks ${whereOf(`statut = 'ouvert' AND niveau IN ('eleve', 'critique')`, fEtat)}`, fEtat.params),
    parNiveau: await countBy('qhse_sst_risks', 'niveau', cond(filters, '', { date: false }).where
      ? { where: `statut = 'ouvert' AND ` + cond(filters, '', { date: false }).where, params: cond(filters, '', { date: false }).params }
      : { where: `statut = 'ouvert'`, params: [] }),
  };
  const sstAccidents = {
    total: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_sst_accidents ${fFlux.where ? 'WHERE ' + fFlux.where : ''}`, fFlux.params),
    avecArret: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_sst_accidents ${whereOf(`type_evenement = 'accident_arret'`, fEtat)}`, fEtat.params),
    parType: await countBy('qhse_sst_accidents', 'type_evenement', fFlux),
  };
  // TF/TG : indice annuel de sinistralité, filtré par entité/BU (heures = Σ des heures des BU de
  // l'entité via business_units.entity_id ; accidents filtrés directement). Voir indicators().
  const sstIndicateurs = await require('./qhse.sst_accidents.service').indicators(new Date().getFullYear(), filters);
  const documents = {
    total: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_documents ${fFlux.where ? 'WHERE ' + fFlux.where : ''}`, fFlux.params),
    aReviser: await scalar(
      `SELECT COUNT(*)::int AS n FROM qhse_documents ${whereOf(`statut = 'en_vigueur' AND date_revision IS NOT NULL AND date_revision < CURRENT_DATE`, fEtat)}`, fEtat.params),
  };
  const actions = {
    total: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_actions ${fFlux.where ? 'WHERE ' + fFlux.where : ''}`, fFlux.params),
    ouvertes: await scalar(`SELECT COUNT(*)::int AS n FROM qhse_actions ${whereOf(`statut IN ('a_faire', 'en_cours')`, fEtat)}`, fEtat.params),
    enRetard: await scalar(
      `SELECT COUNT(*)::int AS n FROM qhse_actions ${whereOf(`statut IN ('a_faire', 'en_cours') AND echeance IS NOT NULL AND echeance < CURRENT_DATE`, fEtat)}`, fEtat.params),
  };

  // Listes de suivi (état) — filtrées entité/BU.
  const fEq = cond(filters, '', { date: false });
  const equipementsAVerifier = await all(
    `SELECT id, code, libelle, prochaine_verif FROM qhse_equipment
      ${whereOf(`statut = 'en_service' AND prochaine_verif IS NOT NULL AND prochaine_verif < CURRENT_DATE`, fEq)}
      ORDER BY prochaine_verif LIMIT 20`, fEq.params);
  const fAct = cond(filters, 'a', { date: false });
  const actionsRetard = await all(
    `SELECT a.id, a.numero, a.description, a.responsable, a.echeance, a.origine, bu.nom AS bu_nom
       FROM qhse_actions a LEFT JOIN business_units bu ON bu.id = a.business_unit_id
      ${whereOf(`a.statut IN ('a_faire', 'en_cours') AND a.echeance IS NOT NULL AND a.echeance < CURRENT_DATE`, fAct)}
      ORDER BY a.echeance LIMIT 20`, fAct.params);
  const fDoc = cond(filters, '', { date: false });
  const documentsAReviser = await all(
    `SELECT id, reference, titre, version, date_revision FROM qhse_documents
      ${whereOf(`statut = 'en_vigueur' AND date_revision IS NOT NULL AND date_revision < CURRENT_DATE`, fDoc)}
      ORDER BY date_revision LIMIT 20`, fDoc.params);

  // ── Tendance 6 mois (mois vides inclus) : volumes par domaine + hygiène ──────────────────────
  const scope = teamScope(filters);
  const tendance = await all(
    `SELECT to_char(m, 'YYYY-MM') AS mois,
       (SELECT COUNT(*)::int FROM qhse_analyses a
          WHERE date_trunc('month', a.created_at)::date = m::date${scope.frag('a', { hasBu: false })}) AS analyses,
       (SELECT COUNT(*)::int FROM qhse_analyses a
          WHERE date_trunc('month', a.created_at)::date = m::date AND a.conformite = 'non_conforme'${scope.frag('a', { hasBu: false })}) AS analyses_nc,
       (SELECT COUNT(*)::int FROM qhse_nonconformities n
          WHERE date_trunc('month', n.created_at)::date = m::date${scope.frag('n')}) AS nc,
       (SELECT COUNT(*)::int FROM qhse_production_controls c
          WHERE date_trunc('month', c.created_at)::date = m::date${scope.frag('c')}) AS production,
       (SELECT COUNT(*)::int FROM qhse_shipment_controls s
          WHERE date_trunc('month', s.created_at)::date = m::date${scope.frag('s')}) AS expeditions,
       (SELECT COUNT(*)::int FROM qhse_inspections i
          WHERE date_trunc('month', i.created_at)::date = m::date${scope.frag('i')}) AS inspections
     FROM generate_series(date_trunc('month', CURRENT_DATE) - interval '5 months',
                          date_trunc('month', CURRENT_DATE), interval '1 month') AS m
     ORDER BY m`, scope.params);

  // ── Contrôle MP/EM (matières premières & emballages) — mêmes chiffres que le tableau MP/EM
  // dédié, calculés avec les mêmes filtres (réutilise le service MP/EM). Best-effort : si le
  // module n'est pas disponible, on n'empêche pas le reste du tableau de bord de se charger.
  let mpem = null;
  try {
    mpem = await mpemDashboard.stats({
      date_from: filters.from, date_to: filters.to,
      entity_id: filters.entityId, business_unit_id: filters.businessUnitId,
    });
  } catch (e) { console.error('[qhse.dashboard] MP/EM indisponible:', e.message); }

  return {
    filters: {
      from: filters.from || null, to: filters.to || null,
      entityId: filters.entityId || null, businessUnitId: filters.businessUnitId || null,
    },
    analyses, production, expeditions, nc, capaRetard, ncOuvertes, lots, liberation, hygiene, tendance,
    complaints, audits, metrologie, sstRisks, sstAccidents, sstIndicateurs, documents, actions,
    equipementsAVerifier, actionsRetard, documentsAReviser, mpem,
  };
}

module.exports = { getDashboard };
